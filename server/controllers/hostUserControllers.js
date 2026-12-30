const mongoose = require("mongoose");
const axios = require("axios");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
const HostCompany = require("../models/hostCompany/hostCompany");
const HostLeadCompany = require("../models/hostCompany/hostLeadCompany");
const HostUser = require("../models/hostCompany/hostUser");
const TestHostUser = require("../models/hostCompany/TestHostUser");
const HostInviteStatus = require("../models/hostCompany/HostInviteStatus");
const HostInviteSettings = require("../models/hostCompany/HostInviteSettings");
const BookingPaymentLink = require("../models/hostCompany/BookingPaymentLink");
const PlanPaymentLink = require("../models/PlanPaymentLink");
const {
  handleVerificationPaymentWebhookEvent,
} = require("./companyVerificationPaymentsControllers");
const {
  isVerificationAutopayEvent,
  handleVerificationAutopayEvent,
} = require("./verificationAutopayControllers");
const {
  handleVisaQuotePaymentWebhookEvent,
} = require("./visaQuotePaymentsControllers");
const VisaQuotePaymentLink = require("../models/VisaQuotePaymentLink");
const {
  handlePlanPaymentWebhookEvent,
  handleTrialSubscriptionCheckoutCompleted,
  handleSubscriptionInvoicePaid,
  handleSubscriptionCanceled,
  handleSubscriptionUpdated,
  handleSubscriptionPaymentFailed,
} = require("./planPaymentControllers");
const {
  handlePartnerPlanCheckoutCompleted,
  handlePartnerPlanSubscriptionDeleted,
} = require("./partnerBillingControllers");
const { getBasicPlanPriceUsd } = require("../services/modulePricingService");
const Workspace = require("../models/hostCompany/Workspace");
const WorkspaceMember = require("../models/hostCompany/WorkspaceMember");
const { sendMail } = require("../config/nodemailerConfig");
const { randomUUID } = require("crypto");
const jwt = require("jsonwebtoken");
const {
  createModuleAccessLog,
  getActorFromRequest,
  resolveSourcePanel,
} = require("../utils/moduleAccessLogs");
const idGenerator = require("../utils/idGenerator");
const { generateInvoicePdf } = require("../utils/generateInvoicePdf");
const {
  renderNotificationEmail,
  referenceDateStamp,
  formatLongDate,
} = require("../utils/emailTemplates");
const { uploadFileToS3 } = require("../config/s3config");
const { generateBookingId } = require("../utils/generateBookingId");
const { generateRegistrationId } = require("../utils/generateRegistrationId");
const {
  getWorkspaceVerticalKeys,
  getVerticalModuleIds,
} = require("../config/hostWorkspaceModuleCatalog");

const normalizeBaseUrl = (url) => (url || "").replace(/\/+$/, "");

const resolveHostPanelFrontendUrl = () => {
  const isProd = process.env.NODE_ENV === "production";

  if (isProd) {
    return normalizeBaseUrl(
      process.env.HOST_PANEL_FRONTEND_URL || "https://hostpanel.wono.co",
    );
  }

  return normalizeBaseUrl(
    process.env.HOST_PANEL_FRONTEND_URL_DEV ||
      process.env.HOST_PANEL_FRONTEND_URL_LOCAL ||
      "http://localhost:3006",
  );
};

const escapeRegex = (value = "") =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buildCompanyIdPrefixRegex = (companyId = "") => {
  const normalized = String(companyId || "").trim();
  if (!normalized) return null;

  return new RegExp(`^${escapeRegex(normalized)}(?:$|-)`, "i");
};

const buildExactCaseInsensitiveRegex = (value = "") => {
  const normalized = String(value || "").trim();
  if (!normalized) return null;

  return new RegExp(`^${escapeRegex(normalized)}$`, "i");
};

const normalizeInviteStatus = (status) => {
  const normalized = String(status || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");

  if (normalized === "invite_sent") return "invite_sent";
  if (normalized === "registered") return "registered";
  if (normalized === "joined") return "joined";
  return "not_invited";
};

const normalizeVerticalType = (verticalType) => {
  if (Array.isArray(verticalType)) {
    return verticalType
      .map((item) => String(item || "").trim())
      .filter(Boolean);
  }

  const value = String(verticalType || "").trim();
  return value ? [value] : [];
};

const deriveInviteStatus = (hostUser) => {
  if (hostUser?.joinedAt || hostUser?.refreshToken) {
    return "joined";
  }

  if (hostUser?.registeredAt || hostUser?.password) {
    return "registered";
  }

  if (hostUser?.inviteSentAt || hostUser?.inviteStatus === "invite_sent") {
    return "invite_sent";
  }

  return normalizeInviteStatus(hostUser?.inviteStatus);
};

const inviteStatusPriority = {
  not_invited: 0,
  invite_sent: 1,
  registered: 2,
  joined: 3,
};

const mergeInviteRecords = (base = {}, incoming = {}) => {
  const baseStatus = deriveInviteStatus(base);
  const incomingStatus = deriveInviteStatus(incoming);

  const chosen =
    (inviteStatusPriority[incomingStatus] || 0) >=
    (inviteStatusPriority[baseStatus] || 0)
      ? { ...base, ...incoming }
      : { ...incoming, ...base };

  return {
    ...chosen,
    inviteStatus:
      (inviteStatusPriority[incomingStatus] || 0) >=
      (inviteStatusPriority[baseStatus] || 0)
        ? incomingStatus
        : baseStatus,
  };
};

const syncInviteLifecycle = async (hostUser) => {
  if (!hostUser) return "not_invited";

  const derivedStatus = deriveInviteStatus(hostUser);
  const updates = {};

  if (derivedStatus !== normalizeInviteStatus(hostUser.inviteStatus)) {
    updates.inviteStatus = derivedStatus;
  }

  if (derivedStatus === "registered" && !hostUser.registeredAt) {
    updates.registeredAt = hostUser.updatedAt || new Date();
  }

  if (derivedStatus === "joined" && !hostUser.joinedAt) {
    updates.joinedAt = hostUser.updatedAt || new Date();
  }

  if (Object.keys(updates).length) {
    await HostUser.updateOne({ _id: hostUser._id }, { $set: updates });
    Object.assign(hostUser, updates);
  }

  return deriveInviteStatus(hostUser);
};

const getMailButton = (href, label) => `
  <a
    href="${href}"
    style="display: inline-block; padding: 10px 18px; background: #2563eb; color: #ffffff; text-decoration: none; border-radius: 6px;"
  >
    ${label}
  </a>
`;

const buildSignupInviteEmail = ({
  name,
  companyName,
  inviteLink,
  requestId,
  agreementName,
}) => ({
  subject: "You're Invited to WONO",
  html: renderNotificationEmail({
    heroTitle: "You're Invited to WONO",
    heroSubtitle: "Great news! Your signup request has been approved.",
    greetingHtml: `
      <p style="margin:0 0 4px;">Hello ${name},</p>
      <p class="email-text" style="margin:0;">Your signup request for <b class="email-heading">${companyName || "your company"}</b> has been reviewed and approved by the WONO team. You can now complete your signup and activate your WONO account.</p>
    `,
    detailsTitle: "Approval Details",
    detailRows: [
      ["Company / Brand", companyName || "-"],
      ["Request Status", "Approved &#10003;"],
      ["Request ID", requestId],
      ...(agreementName ? [["Agreement", "Attached to this email"]] : []),
    ],
    ctaButton: {
      label: "Complete Your Signup",
      href: inviteLink,
      caption: "Complete your account setup to get started on WONO.",
    },
    whatNextTitle: "What Happens Next?",
    whatNextItems: [
      "Complete your signup",
      ...(agreementName
        ? [
            "Read and fill in the attached agreement",
            "Upload it, along with any business document, when you create your business location",
          ]
        : []),
      "Set up your account details",
      "Access the WONO platform",
      "Start using your available services and features",
    ],
    noteHtml:
      "This signup invitation is intended only for you.<br/>For your security, do not share this invitation link with anyone.",
  }),
});

const PLAN_INFO = {
  basic: {
    label: "Basic",
    priceLabel: "Free",
    billingCycle: "-",
    amount: null,
  },
  professional: {
    label: "Professional",
    priceLabel: "$199/month",
    annualPriceLabel: "$1,999/year billed annually",
    billingCycle: "Monthly",
    amount: 199,
  },
  customise: {
    label: "Customise",
    priceLabel: "Personalised",
    billingCycle: "Custom",
    amount: null,
  },
};

function planInfo(plan, billingCycle = "monthly") {
  const key = String(plan || "")
    .trim()
    .toLowerCase();
  const base = PLAN_INFO[key] || {
    label: plan || "-",
    priceLabel: "-",
    billingCycle: "-",
    amount: null,
  };
  if (String(billingCycle || "").trim().toLowerCase() === "annual") {
    return {
      ...base,
      priceLabel: base.annualPriceLabel || base.priceLabel,
      billingCycle: "Annual",
    };
  }
  return base;
}

const buildUpgradeSummaryBody = ({
  currentPlanLabel,
  newPlanLabel,
  newPlanPriceLabel,
  companyName,
  billingCycle,
  requestId,
  amountDueLabel,
  paymentLinkUrl,
}) => `
  <tr>
    <td style="padding:24px 32px 0;">
      <p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;text-align:center;">Upgrade Summary</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;">
        <tr>
          <td style="padding:20px 24px 16px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td style="width:40%;text-align:center;">
                  <p class="email-label" style="margin:0 0 4px;font-size:11px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase;">Current Plan</p>
                  <p class="email-text" style="margin:0;font-size:16px;font-weight:600;">${currentPlanLabel}</p>
                </td>
                <td style="width:20%;text-align:center;color:#0BA9EF;font-size:18px;">&#8594;</td>
                <td style="width:40%;text-align:center;">
                  <p class="email-label" style="margin:0 0 4px;font-size:11px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase;">New Plan</p>
                  <p class="email-heading" style="margin:0;font-size:16px;font-weight:700;">${newPlanLabel}</p>
                  <p class="email-subtext" style="margin:2px 0 0;font-size:12px;">${newPlanPriceLabel}</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr><td class="email-divider" style="padding:0;"></td></tr>
        <tr>
          <td style="padding:14px 24px 18px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-text" style="font-size:14px;">
              <tr><td class="email-label" style="padding:8px 0;width:45%;">Business</td><td class="email-value" style="padding:8px 0;font-weight:500;text-align:right;">${companyName}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Billing Cycle</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${billingCycle}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Request ID</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${requestId}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Status</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">&#9679; Payment Pending</td></tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:24px 32px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;">
        <tr>
          <td style="padding:18px 24px;text-align:center;">
            <p class="email-subtext" style="margin:0 0 10px;font-size:11px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase;">Amount Due</p>
            <p class="email-heading" style="margin:0;font-size:28px;font-weight:700;">${amountDueLabel}</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:28px 32px 4px;text-align:center;">
      <a href="${paymentLinkUrl}" style="display:inline-block;background:#0BA9EF;color:#ffffff;font-weight:600;font-size:14px;text-decoration:none;padding:13px 32px;border-radius:8px;">Complete Upgrade Payment</a>
      <p class="email-subtext" style="margin:12px 0 0;font-size:12px;">Securely complete your upgrade payment.</p>
    </td>
  </tr>
  <tr>
    <td style="padding:28px 32px 4px;">
      <p style="margin:0 0 16px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;text-align:center;">What Happens Next?</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr>
          <td style="width:22%;text-align:center;">
            <span style="display:inline-block;width:22px;height:22px;line-height:22px;border-radius:50%;background:#e5f4fd;color:#0BA9EF;font-size:12px;font-weight:600;">1</span>
            <p class="email-text" style="margin:6px 0 0;font-size:12px;font-weight:600;">Payment</p>
          </td>
          <td style="width:4%;text-align:center;color:#8a93a3;font-size:13px;">&#8594;</td>
          <td style="width:22%;text-align:center;">
            <span style="display:inline-block;width:22px;height:22px;line-height:22px;border-radius:50%;background:#e5f4fd;color:#0BA9EF;font-size:12px;font-weight:600;">2</span>
            <p class="email-text" style="margin:6px 0 0;font-size:12px;font-weight:600;">Verification</p>
          </td>
          <td style="width:4%;text-align:center;color:#8a93a3;font-size:13px;">&#8594;</td>
          <td style="width:22%;text-align:center;">
            <span style="display:inline-block;width:22px;height:22px;line-height:22px;border-radius:50%;background:#e5f4fd;color:#0BA9EF;font-size:12px;font-weight:600;">3</span>
            <p class="email-text" style="margin:6px 0 0;font-size:12px;font-weight:600;">Plan Active</p>
          </td>
          <td style="width:4%;text-align:center;color:#8a93a3;font-size:13px;">&#8594;</td>
          <td style="width:22%;text-align:center;">
            <span style="display:inline-block;width:22px;height:22px;line-height:22px;border-radius:50%;background:#e5f4fd;color:#0BA9EF;font-size:12px;font-weight:600;">4</span>
            <p class="email-text" style="margin:6px 0 0;font-size:12px;font-weight:600;">Confirmation Email</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:28px 32px 4px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;">
        <tr>
          <td style="padding:14px 18px;">
            <p class="email-heading" style="margin:0 0 6px;font-size:13px;font-weight:600;">&#10003; Already Paid?</p>
            <p class="email-subtext" style="margin:0;font-size:12px;line-height:1.6;">No further action is required. We'll notify you when your ${newPlanLabel} plan becomes active.</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>`;

const buildUpgradePaymentEmail = ({
  name,
  companyName,
  currentPlan,
  selectedPlan,
  billingCycle = "monthly",
  paymentLinkUrl,
  requestId,
}) => {
  const currentPlanData = planInfo(currentPlan, billingCycle);
  const newPlanData = planInfo(selectedPlan, billingCycle);
  const amountDueLabel =
    newPlanData.amount != null ? `$${newPlanData.amount.toFixed(2)} USD` : "-";

  return {
    subject: "Complete Your Plan Upgrade",
    html: renderNotificationEmail({
      heroTitle: "Complete Your Plan Upgrade",
      heroSubtitle: "Your upgrade request is ready for payment.",
      greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${name},</p>
        <p class="email-text" style="margin:0;">Your request to upgrade <b class="email-heading">${companyName || "your company"}</b> has been approved. Review your details and complete payment below.</p>
      `,
      bodyHtml: buildUpgradeSummaryBody({
        currentPlanLabel: currentPlanData.label,
        newPlanLabel: newPlanData.label,
        newPlanPriceLabel: newPlanData.priceLabel,
        companyName: companyName || "-",
        billingCycle: newPlanData.billingCycle,
        requestId,
        amountDueLabel,
        paymentLinkUrl,
      }),
    }),
  };
};

const buildUpgradeSummarySuccessBody = ({
  previousPlanLabel,
  newPlanLabel,
  companyName,
  effectiveDateLabel,
  billingCycle,
  dashboardUrl,
}) => `
  <tr>
    <td style="padding:24px 32px 0;">
      <p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;text-align:center;">Upgrade Summary</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;">
        <tr>
          <td style="padding:20px 24px 16px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td style="width:40%;text-align:center;">
                  <p class="email-label" style="margin:0 0 4px;font-size:11px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase;">Previous Plan</p>
                  <p class="email-text" style="margin:0;font-size:16px;font-weight:600;">${previousPlanLabel}</p>
                </td>
                <td style="width:20%;text-align:center;color:#0BA9EF;font-size:18px;">&#8594;</td>
                <td style="width:40%;text-align:center;">
                  <p class="email-label" style="margin:0 0 4px;font-size:11px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase;">New Plan</p>
                  <p class="email-heading" style="margin:0;font-size:16px;font-weight:700;">${newPlanLabel}</p>
                  <p style="margin:2px 0 0;font-size:12px;color:#0BA9EF;font-weight:600;">&#10003; ACTIVE</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr><td class="email-divider" style="padding:0;"></td></tr>
        <tr>
          <td style="padding:14px 24px 18px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-text" style="font-size:14px;">
              <tr><td class="email-label" style="padding:8px 0;width:45%;">Account</td><td class="email-value" style="padding:8px 0;font-weight:500;text-align:right;">${companyName}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Effective Date</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${effectiveDateLabel}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Billing Cycle</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${billingCycle}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Status</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">&#10003; Active</td></tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:28px 32px 4px;">
      <p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;text-align:center;">You're All Set</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-text" style="font-size:14px;">
        <tr>
          <td style="padding:6px 0;width:26px;vertical-align:top;">
            <span class="email-badge" style="display:inline-block;width:18px;height:18px;line-height:18px;border-radius:50%;font-size:11px;text-align:center;">&#10003;</span>
          </td>
          <td style="padding:6px 0;">Upgrade completed</td>
        </tr>
        <tr>
          <td style="padding:6px 0;width:26px;vertical-align:top;">
            <span class="email-badge" style="display:inline-block;width:18px;height:18px;line-height:18px;border-radius:50%;font-size:11px;text-align:center;">&#10003;</span>
          </td>
          <td style="padding:6px 0;">${newPlanLabel} Plan active</td>
        </tr>
        <tr>
          <td style="padding:6px 0;width:26px;vertical-align:top;">
            <span class="email-badge" style="display:inline-block;width:18px;height:18px;line-height:18px;border-radius:50%;font-size:11px;text-align:center;">&#10003;</span>
          </td>
          <td style="padding:6px 0;">Features available</td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:20px 32px 4px;text-align:center;">
      <a href="${dashboardUrl}" style="display:inline-block;background:#0BA9EF;color:#ffffff;font-weight:600;font-size:14px;text-decoration:none;padding:13px 32px;border-radius:8px;">Go to Dashboard &#8594;</a>
      <p class="email-subtext" style="margin:12px 0 0;font-size:11px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase;">Welcome to ${newPlanLabel} Plan</p>
    </td>
  </tr>`;

const buildUpgradeSuccessEmail = ({
  name,
  companyName,
  previousPlan,
  selectedPlan,
  billingCycle = "monthly",
  effectiveDate,
  dashboardUrl,
}) => {
  const previousPlanData = planInfo(previousPlan, billingCycle);
  const newPlanData = planInfo(selectedPlan, billingCycle);
  const effectiveDateLabel = formatLongDate(effectiveDate || new Date());

  return {
    subject: "Upgrade Successful!",
    html: renderNotificationEmail({
      heroTitle: "Upgrade Successful!",
      heroSubtitle: `<span style="font-weight:700;color:#123a75;">Your ${newPlanData.label} Plan Is Now Active</span><br/>Your upgraded features are ready for you to use.`,
      greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${name},</p>
        <p class="email-text" style="margin:0;">Great news! Your <b class="email-heading">${companyName || "account"}</b> account has been successfully upgraded to the ${newPlanData.label} Plan.</p>
      `,
      bodyHtml: buildUpgradeSummarySuccessBody({
        previousPlanLabel: previousPlanData.label,
        newPlanLabel: newPlanData.label,
        companyName: companyName || "-",
        effectiveDateLabel,
        billingCycle: newPlanData.billingCycle,
        dashboardUrl,
      }),
    }),
  };
};

const buildBookingPaymentEmail = ({
  customerName,
  companyName,
  productType,
  startDate,
  endDate,
  noOfPeople,
  paymentLinkUrl,
  amount,
  currency,
}) => {
  const formattedAmount =
    amount === undefined || amount === null
      ? "-"
      : `${String(currency || "USD").toUpperCase()} ${Number(amount).toFixed(2)}`;

  return {
    subject: "Your Booking Payment",
    html: renderNotificationEmail({
      heroTitle: "Your Booking Payment",
      heroSubtitle: "Complete your payment to confirm your booking.",
      greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">Thank you for choosing WONO. We have received your booking request. Please complete the payment below to confirm your booking.</p>
      `,
      detailsTitle: "Booking Summary",
      detailRows: [
        ["Workspace", companyName || "-"],
        ["Booking Type", productType || "-"],
        ["Guests", noOfPeople ? `${noOfPeople} People` : "-"],
        ["Start Date", formatLongDate(startDate)],
        ["End Date", formatLongDate(endDate)],
        ["Booking Status", "Awaiting Payment"],
      ],
      totalPayable: { label: "Total Payable", value: formattedAmount },
      ctaButton: {
        label: "Complete Payment",
        href: paymentLinkUrl,
        caption: "Securely complete your payment to confirm your booking.",
      },
      whatNextTitle: "What Happens Next?",
      whatNextItems: [
        "Complete your payment",
        "Your payment will be verified",
        "Your booking will be confirmed",
        "You will receive a booking confirmation email",
      ],
      noteTitle: "Payment Security",
      noteHtml:
        "For your security, payments are processed through our secure payment partner.",
    }),
  };
};

// Sent when a payment link is first created for a Signup Leads plan
// (Professional/Custom) — no booking dates or headcount involved here, this
// person is subscribing to the HostPanel SaaS platform, not booking a space.
function planKeyFromLabel(label) {
  const normalized = String(label || "")
    .replace(/\s*plan$/i, "")
    .trim()
    .toLowerCase();
  if (
    ["custom", "customise", "customised", "customized"].includes(normalized)
  ) {
    return "customise";
  }
  return normalized;
}

const buildSubscriptionSummaryBody = ({
  companyName,
  planDisplayName,
  billingCycle,
  requestId,
  planPriceLabel,
  amountDueValue,
  amountDueCurrency,
  paymentLinkUrl,
}) => `
  <tr>
    <td style="padding:24px 32px 0;">
      <p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;text-align:center;">Subscription Summary</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;">
        <tr>
          <td style="padding:16px 24px 6px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-text" style="font-size:14px;">
              <tr><td class="email-label" style="padding:8px 0;width:45%;">Company</td><td class="email-value" style="padding:8px 0;font-weight:500;text-align:right;">${companyName}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Selected Plan</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${planDisplayName}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Billing Cycle</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${billingCycle}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Request ID</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${requestId}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Status</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">Payment Pending</td></tr>
            </table>
          </td>
        </tr>
        <tr><td class="email-divider" style="padding:0;"></td></tr>
        <tr>
          <td style="padding:12px 24px 16px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-text" style="font-size:14px;">
              <tr><td class="email-label" style="padding:0;font-weight:600;">Plan Price</td><td class="email-heading" style="padding:0;font-weight:700;text-align:right;">${planPriceLabel}</td></tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:24px 32px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;">
        <tr>
          <td style="padding:18px 24px;text-align:center;">
            <p class="email-subtext" style="margin:0 0 10px;font-size:11px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase;">Amount Due</p>
            <p class="email-heading" style="margin:0;font-size:28px;font-weight:700;">${amountDueValue}</p>
            <p class="email-subtext" style="margin:2px 0 0;font-size:12px;font-weight:600;letter-spacing:0.5px;">${amountDueCurrency}</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:28px 32px 4px;text-align:center;">
      <a href="${paymentLinkUrl}" style="display:inline-block;background:#0BA9EF;color:#ffffff;font-weight:600;font-size:14px;text-decoration:none;padding:13px 32px;border-radius:8px;">Complete Payment &#8594;</a>
      <p class="email-subtext" style="margin:12px 0 0;font-size:12px;">Securely complete your payment to activate your ${planDisplayName} Plan.</p>
    </td>
  </tr>
  <tr>
    <td style="padding:28px 32px 4px;">
      <p style="margin:0 0 16px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;text-align:center;">What Happens Next?</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr>
          <td style="width:22%;text-align:center;">
            <span style="display:inline-block;width:22px;height:22px;line-height:22px;border-radius:50%;background:#e5f4fd;color:#0BA9EF;font-size:12px;font-weight:600;">1</span>
            <p class="email-text" style="margin:6px 0 0;font-size:12px;font-weight:600;">Payment</p>
          </td>
          <td style="width:4%;text-align:center;color:#8a93a3;font-size:13px;">&#8594;</td>
          <td style="width:22%;text-align:center;">
            <span style="display:inline-block;width:22px;height:22px;line-height:22px;border-radius:50%;background:#e5f4fd;color:#0BA9EF;font-size:12px;font-weight:600;">2</span>
            <p class="email-text" style="margin:6px 0 0;font-size:12px;font-weight:600;">Confirmation</p>
          </td>
          <td style="width:4%;text-align:center;color:#8a93a3;font-size:13px;">&#8594;</td>
          <td style="width:22%;text-align:center;">
            <span style="display:inline-block;width:22px;height:22px;line-height:22px;border-radius:50%;background:#e5f4fd;color:#0BA9EF;font-size:12px;font-weight:600;">3</span>
            <p class="email-text" style="margin:6px 0 0;font-size:12px;font-weight:600;">Plan Active</p>
          </td>
          <td style="width:4%;text-align:center;color:#8a93a3;font-size:13px;">&#8594;</td>
          <td style="width:22%;text-align:center;">
            <span style="display:inline-block;width:22px;height:22px;line-height:22px;border-radius:50%;background:#e5f4fd;color:#0BA9EF;font-size:12px;font-weight:600;">4</span>
            <p class="email-text" style="margin:6px 0 0;font-size:12px;font-weight:600;">Get Started</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:28px 32px 4px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;">
        <tr>
          <td style="padding:14px 18px;">
            <p class="email-heading" style="margin:0 0 6px;font-size:13px;font-weight:600;">&#128274; Secure Payment</p>
            <p class="email-subtext" style="margin:0 0 4px;font-size:12px;line-height:1.6;">Your payment is processed securely through our authorized payment partner.</p>
            <p class="email-subtext" style="margin:0;font-size:12px;line-height:1.6;">Never share your OTP, password, CVV, or PIN.</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>`;

const buildPlanSubscriptionPaymentEmail = ({
  customerName,
  companyName,
  planLabel,
  paymentLinkUrl,
  amount,
  currency,
  requestId,
}) => {
  const planData = planInfo(planKeyFromLabel(planLabel));
  const amountDueValue =
    amount === undefined || amount === null
      ? "-"
      : `$${Number(amount).toFixed(2)}`;
  const amountDueCurrency = String(currency || "usd").toUpperCase();

  return {
    subject: "Complete Your Payment",
    html: renderNotificationEmail({
      heroTitle: "Complete Your Payment",
      heroSubtitle: `<span style="font-weight:700;color:#123a75;">Activate Your ${planData.label} Plan</span><br/>Your plan is ready. Complete your payment to activate your access.`,
      greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">Thank you for choosing WONO. Your <b class="email-heading">${planData.label} Plan</b> request has been received and is ready for payment.</p>
      `,
      bodyHtml: buildSubscriptionSummaryBody({
        companyName: companyName || "-",
        planDisplayName: planData.label.toUpperCase(),
        billingCycle: planData.billingCycle,
        requestId,
        planPriceLabel: planData.priceLabel,
        amountDueValue,
        amountDueCurrency,
        paymentLinkUrl,
      }),
    }),
  };
};

const buildBookingConfirmationBody = ({
  bookingId,
  companyName,
  productType,
  location,
  startDateLabel,
  endDateLabel,
  noOfPeople,
  formattedAmount,
  paymentDateLabel,
  invoiceNumber,
  paymentMethod,
}) => `
  <tr>
    <td style="padding:24px 32px 0;">
      <p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;text-align:center;">Booking Details</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;">
        <tr>
          <td style="padding:16px 24px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-text" style="font-size:14px;">
              <tr><td class="email-label" style="padding:8px 0;width:45%;">Booking ID</td><td class="email-value" style="padding:8px 0;font-weight:500;text-align:right;">${bookingId}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Workspace</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${companyName}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Booking Type</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${productType}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Location</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${location}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Start Date</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${startDateLabel}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">End Date</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${endDateLabel}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Guests</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${noOfPeople}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Booking Status</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">&#10003; Confirmed</td></tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:24px 32px 0;">
      <p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;text-align:center;">Payment Summary</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;">
        <tr>
          <td style="padding:16px 24px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-text" style="font-size:14px;">
              <tr><td class="email-label" style="padding:8px 0;width:45%;">Payment Status</td><td class="email-value" style="padding:8px 0;font-weight:500;text-align:right;">&#10003; Paid</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Amount Paid</td><td class="email-heading email-divider" style="padding:8px 0;font-weight:700;text-align:right;">${formattedAmount}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Payment Date</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${paymentDateLabel}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Invoice Number</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${invoiceNumber}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Payment Method</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${paymentMethod}</td></tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:28px 32px 4px;">
      <p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;text-align:center;">What Happens Next?</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-text" style="font-size:13px;">
        <tr>
          <td style="padding:6px 0;width:26px;vertical-align:top;">
            <span style="display:inline-block;width:20px;height:20px;line-height:20px;border-radius:50%;background:#e5f4fd;color:#0BA9EF;font-size:11px;font-weight:600;text-align:center;">1</span>
          </td>
          <td style="padding:6px 0;font-weight:600;">Booking Confirmed &#10003;</td>
        </tr>
        <tr>
          <td style="padding:6px 0;width:26px;vertical-align:top;">
            <span style="display:inline-block;width:20px;height:20px;line-height:20px;border-radius:50%;background:#e5f4fd;color:#0BA9EF;font-size:11px;font-weight:600;text-align:center;">2</span>
          </td>
          <td style="padding:6px 0;font-weight:600;">Keep Your Booking ID Handy</td>
        </tr>
        <tr>
          <td style="padding:6px 0;width:26px;vertical-align:top;">
            <span style="display:inline-block;width:20px;height:20px;line-height:20px;border-radius:50%;background:#e5f4fd;color:#0BA9EF;font-size:11px;font-weight:600;text-align:center;">3</span>
          </td>
          <td style="padding:6px 0;font-weight:600;">Get Ready For Your Visit</td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:28px 32px 4px;">
      <p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;text-align:center;">Your Invoice</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;">
        <tr>
          <td style="padding:14px 18px;text-align:center;">
            <p class="email-subtext" style="margin:0;font-size:12px;line-height:1.6;">Your payment invoice is attached to this email as a PDF for your records.</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>`;

const buildBookingPaymentReceivedEmail = ({
  customerName,
  companyName,
  productType,
  bookingId,
  location,
  startDate,
  endDate,
  startTime,
  endTime,
  noOfPeople,
  amount,
  currency,
  unitRate,
  duration,
  durationUnit,
  subtotalAmount,
  discountAmount,
  baseAmount,
  platformFeePercent,
  platformFeeAmount,
  taxAmount,
  paidAt,
  invoiceNumber,
  paymentMethod,
  transactionId,
  serviceType,
}) => {
  const moneyFormatter = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: String(currency || "INR").toUpperCase(),
    maximumFractionDigits: 2,
  });
  const formatMoney = (value) => moneyFormatter.format(Number(value) || 0);
  const formattedAmount = formatMoney(amount);
  const formatClock = (value) => {
    const match = String(value || "").trim().match(/^(\d{1,2}):(\d{2})/);
    if (!match) return String(value || "").trim();
    const hour = Number(match[1]);
    return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? "PM" : "AM"}`;
  };

  const stayType = serviceType === "hostel" || serviceType === "co-living";
  const bookingLabel = serviceType === "hostel" ? "hostel stay" : serviceType === "co-living" ? "co-living stay" : "meeting-room booking";
  // Must match the prefix HostPanel actually issues, or the client is told to
  // quote an ID that will never arrive: MRB- (meeting room), CL- (co-living
  // room) and HS- (hostel bed) — see createBookingWithUniqueCode /
  // createRoomStayWithUniqueCode in HostPanel.
  const finalCode = serviceType === "hostel" ? "HS" : serviceType === "co-living" ? "CL" : "MRB";
  const bookingIdLabel = `${finalCode}-<number>`;
  const resolvedFeePercent = Number(platformFeePercent) || 7;
  const resolvedBase = Number(baseAmount) || Number(subtotalAmount) || Math.round((Number(amount) / (1 + resolvedFeePercent / 100)) * 100) / 100;
  const resolvedPlatformFee = Number(platformFeeAmount) || Math.max(0, Math.round((Number(amount) - resolvedBase) * 100) / 100);
  const requestRows = [
    ["Workspace", companyName || "-"],
    ["Service", serviceType === "hostel" ? "Hostel" : serviceType === "co-living" ? "Co-living" : "Meeting Room"],
    [stayType ? "Room" : "Meeting Room", productType || "-"],
    ["Location", location || "-"],
    [stayType ? "Check-in" : "Date", formatLongDate(startDate)],
    ...(stayType && endDate ? [["Check-out", formatLongDate(endDate)]] : []),
    ...(!stayType && (startTime || endTime)
      ? [["Time", `${formatClock(startTime) || "-"} – ${formatClock(endTime) || "-"}`]]
      : []),
    ...(Number(duration) > 0
      ? [["Duration", `${Number(duration)} ${durationUnit || (stayType ? "nights" : "hours")}`]]
      : []),
    [serviceType === "hostel" ? "Beds" : "Guests", noOfPeople ? `${noOfPeople} ${serviceType === "hostel" ? "Beds" : "People"}` : "-"],
  ];
  const paymentRows = [
    ...(Number(unitRate) > 0
      ? [[stayType ? "Nightly rate" : "Hourly rate", `${formatMoney(unitRate)} / ${stayType ? "night" : "hour"}`]]
      : []),
    ...(Number(subtotalAmount) > 0 && Number(discountAmount) > 0
      ? [["Original subtotal", formatMoney(subtotalAmount)], ["Discount", `− ${formatMoney(discountAmount)}`]]
      : []),
    ["Booking subtotal", formatMoney(resolvedBase)],
    ["WONO platform fee", `${resolvedFeePercent}% — ${formatMoney(resolvedPlatformFee)}`],
    ...(Number(taxAmount) > 0 ? [["Taxes", formatMoney(taxAmount)]] : []),
    ["Total paid", `<b>${formattedAmount}</b>`],
    ["Payment Status", "Paid"],
    ["Payment Date", formatLongDate(paidAt || new Date())],
    ["Payment Method", paymentMethod || "-"],
    ["Invoice Number", invoiceNumber || "-"],
    ["Transaction ID", transactionId || "-"],
  ];
  return {
    subject: "Payment Received — Booking Confirmation Pending",
    html: renderNotificationEmail({
      heroTitle: "Payment Received!",
      heroSubtitle: `<span style="font-weight:700;color:#123a75;">Payment received — booking confirmation pending</span><br/>The host will now finalize your ${bookingLabel}.`,
      greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">We received your payment of <b class="email-heading">${formattedAmount}</b> for <b class="email-heading">${productType || "your booking request"}</b> at <b class="email-heading">${companyName || "WONO"}</b>.</p>
        <p class="email-text" style="margin:8px 0 0;">Your payment is complete, but the reservation will be confirmed after the host creates the booking. You will then receive a separate confirmation email containing your <b>booking ID (${bookingIdLabel})</b>.</p>
      `,
      detailsTitle: "Request Details",
      detailRows: requestRows,
      secondaryDetailsTitle: "Payment Breakdown",
      secondaryDetailRows: paymentRows,
      whatNextTitle: "What Happens Next?",
      whatNextItems: [
        "Payment received &#10003;",
        `The host creates and confirms the ${bookingLabel}`,
        `You receive your booking ID (${bookingIdLabel})`,
        `Show that booking ID at the front desk when you arrive`,
      ],
      whatNextNumbered: true,
      noteTitle: "Your Invoice",
      noteHtml: "Your payment invoice is attached to this email as a PDF for your records.",
    }),
  };
};

// For Signup Leads plan payments (Professional/Custom) — the payer is
// subscribing to the HostPanel SaaS platform, not booking a physical
// coworking service, so this must not use "booking" language.
const buildPlanSubscriptionConfirmationBody = ({
  companyName,
  planLabel,
  formattedAmount,
  paymentDateLabel,
  invoiceNumber,
  paymentMethod,
  requestId,
}) => `
  <tr>
    <td style="padding:24px 32px 0;">
      <p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;text-align:center;">Payment Summary</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;">
        <tr>
          <td style="padding:16px 24px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-text" style="font-size:14px;">
              <tr><td class="email-label" style="padding:8px 0;width:45%;">Company</td><td class="email-value" style="padding:8px 0;font-weight:500;text-align:right;">${companyName}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Plan</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${planLabel}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Request ID</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${requestId}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Payment Status</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">&#10003; Paid</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Amount Paid</td><td class="email-heading email-divider" style="padding:8px 0;font-weight:700;text-align:right;">${formattedAmount}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Payment Date</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${paymentDateLabel}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Invoice Number</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${invoiceNumber}</td></tr>
              <tr><td class="email-label email-divider" style="padding:8px 0;">Payment Method</td><td class="email-value email-divider" style="padding:8px 0;font-weight:500;text-align:right;">${paymentMethod}</td></tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:28px 32px 4px;">
      <p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;text-align:center;">Your Invoice</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;">
        <tr>
          <td style="padding:14px 18px;text-align:center;">
            <p class="email-subtext" style="margin:0;font-size:12px;line-height:1.6;">Your payment invoice is attached to this email as a PDF for your records.</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>`;

const buildPlanSubscriptionConfirmationEmail = ({
  customerName,
  companyName,
  planLabel,
  amount,
  currency,
  paidAt,
  invoiceNumber,
  paymentMethod,
  requestId,
}) => {
  const planData = planInfo(planKeyFromLabel(planLabel));
  const formattedAmount = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: String(currency || "USD").toUpperCase(),
    maximumFractionDigits: 2,
  }).format(amount || 0);

  return {
    subject: "Payment Successful!",
    html: renderNotificationEmail({
      heroTitle: "Payment Successful!",
      heroSubtitle: `<span style="font-weight:700;color:#123a75;">Your ${planData.label} Plan Payment Is Confirmed</span><br/>Thank you for your payment.`,
      greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">We've received your payment for the <b class="email-heading">${planData.label} Plan</b>${companyName ? ` for <b class="email-heading">${companyName}</b>` : ""}. Our team will be in touch shortly with your setup.</p>
      `,
      bodyHtml: buildPlanSubscriptionConfirmationBody({
        companyName: companyName || "-",
        planLabel: planData.label,
        formattedAmount,
        paymentDateLabel: formatLongDate(paidAt || new Date()),
        invoiceNumber,
        paymentMethod: paymentMethod || "-",
        requestId: requestId || "-",
      }),
    }),
  };
};

const DEFAULT_WORKSPACE_ID = "default-workspace";

const normalizeWorkspaceName = (workspaceName = "") => {
  const normalized = String(workspaceName || "").trim();
  return normalized || "Main Workspace";
};

const normalizeWorkspaceId = (workspaceId = "") => {
  const normalized = String(workspaceId || "").trim();
  return normalized || DEFAULT_WORKSPACE_ID;
};

// Canonical ids/labels below are hand-synced from HostPanel's real catalog
// (Host Panel/HostPanel/server/config/workspaceModuleCatalog.ts MODULE_GROUPS,
// excluding its "add-ons" section which is just a flattened duplicate used
// only for HostPanel's sidebar upsell tray, not a real category). Keeping
// these ids identical to HostPanel's is what lets a workspace's stored
// modules snapshot actually match what HostPanel enforces.
const DEPARTMENT_ACCESS_CATEGORY = "DEPARTMENT ACCESSES";
const DEPARTMENT_ACCESS_BLUEPRINT = [
  {
    id: "hr-department",
    name: "HR Department",
    children: [
      { id: "employee-management", name: "Company Management" },
      { id: "hr-documents", name: "Documents" },
      { id: "recruitment", name: "Recruitment" },
      { id: "attendance-review", name: "Attendance Review" },
      { id: "leave-request-processing", name: "Leave Request Processing" },
      { id: "payroll-management", name: "Payroll Management" },
      { id: "exit-management", name: "Exit Management" },
    ],
  },
  {
    id: "administration-department",
    name: "Administration Department",
    children: [
      { id: "tenant-companies-admin", name: "Tenant Companies" },
      { id: "bookings", name: "Bookings" },
      { id: "visitors-management", name: "Visitors Management" },
      { id: "resource-management", name: "Resource Management" },
      { id: "house-keeping", name: "House Keeping" },
      { id: "printout-management", name: "Printout Management" },
    ],
  },
  {
    id: "sales-department",
    name: "Sales Department",
    children: [
      { id: "leads-management", name: "Leads Management" },
      { id: "tenant-companies-sales", name: "Tenant Companies" },
      { id: "virtual-office-sales", name: "Virtual Offices" },
      { id: "resource-pricing", name: "Resource & Pricing" },
      { id: "sales-architecture", name: "Sales Architecture" },
      // mirrorFromId (self-referencing) carries each workspace's existing
      // enabled/disabled state over from wherever this id used to live (Key
      // Apps, before this move) instead of resetting it — see buildBlueprintNode.
      { id: "cafe-management", name: "Cafe Management", mirrorFromId: "cafe-management" },
      { id: "hostel-management", name: "Hostel Management", mirrorFromId: "hostel-management" },
      { id: "co-living-management", name: "Co-living Management", mirrorFromId: "co-living-management" },
      { id: "co-working-management", name: "Co-working Management", mirrorFromId: "co-working-management" },
      { id: "meeting-room-management", name: "Meeting Room Management", mirrorFromId: "meeting-room-management" },
    ],
  },
  {
    id: "finance-department",
    name: "Finance Department",
    children: [
      { id: "finance-budget", name: "Finance & Budget" },
      { id: "billing-payments", name: "Billing & Payments" },
      { id: "accounting", name: "Accounting" },
      // Custom-plan-only finance add-ons — kept in sync with HostPanel's
      // workspaceModuleCatalog.ts finance-department tabs.
      { id: "landlord-payables", name: "Landlord Payables" },
      { id: "statutory-payments", name: "Statutory Payments" },
      { id: "cashflow", name: "Cashflow & Calendar" },
      { id: "vendors", name: "Vendors & Payables" },
      { id: "client-invoices", name: "Client Invoices" },
      { id: "insights", name: "Finance Insights" },
    ],
  },
  {
    id: "maintenance-department",
    name: "Maintenance Department",
    children: [
      { id: "maintenance-repair-logs", name: "Maintenance Repair Logs" },
      { id: "amc-maintenance-scheduler", name: "AMC Maintenance Scheduler" },
    ],
  },
  {
    id: "tech-department",
    name: "Tech Department",
    children: [
      {
        id: "tech-website-builder",
        name: "Website Builder",
        mirrorFromId: "website-builder",
      },
    ],
  },
  {
    id: "it-department",
    name: "IT Department",
    children: [{ id: "it-repair-logs", name: "IT Repair Logs" }],
  },
];

const COMMON_MODULES_BLUEPRINT = {
  category: "COMMON MODULES",
  items: [
    { id: "dashboard", name: "Dashboard" },
    { id: "customer-support", name: "Customer Support" },
    { id: "attendance", name: "Attendance" },
    { id: "tasks", name: "Tasks" },
    { id: "tickets", name: "Tickets" },
    { id: "leave-requests", name: "Leave Requests" },
    { id: "meeting-room-system", name: "Meeting Room Booking" },
    { id: "printouts", name: "Printouts" },
    { id: "calendar", name: "Calendar" },
    { id: "cafe-orders", name: "Cafe Orders" },
    { id: "hostel-booking", name: "Hostel Booking" },
    { id: "room-booking", name: "Room Booking" },
  ],
};

const EXTRA_COMMON_MODULES_BLUEPRINT = {
  category: "EXTRA COMMON MODULES",
  items: [
    { id: "assets", name: "Assets" },
    { id: "inventory", name: "Inventory" },
    { id: "finance-management", name: "Finance Management" },
    { id: "team-management", name: "Team Management" },
    { id: "reports", name: "Reports" },
  ],
};

const KEY_APPS_BLUEPRINT = {
  category: "KEY APPS",
  items: [
    {
      id: "visitor-management",
      name: "Visitor Management",
      children: [
        {
          id: "visitors_manage_internal_visitors",
          name: "Standard/Internal Visitors (Manage Visitors)",
        },
        {
          id: "visitors_manage_external_clients",
          name: "External Clients (Manage Visitors)",
        },
        { id: "visitors_tab_daily", name: "Daily Visitors Tab" },
        { id: "visitors_tab_history", name: "Visitor History Tab" },
        { id: "visitors_tab_bookings", name: "Bookings Tab" },
        { id: "visitors_tab_clients", name: "Clients Tab" },
        {
          id: "visitors_mode_standard",
          name: "New Frontdesk Action — Standard Visitor",
          children: [
            { id: "visitors_standard_type_standard", name: "Standard Subtab" },
            {
              id: "visitors_standard_type_department",
              name: "Department Subtab",
            },
            { id: "visitors_standard_type_tenant", name: "Tenant Subtab" },
          ],
        },
        {
          id: "visitors_mode_workspace_tour",
          name: "New Frontdesk Action — Unit Tour",
        },
        {
          id: "visitors_mode_walkin_booking",
          name: "New Frontdesk Action — Walk-in Booking",
        },
        {
          id: "visitors_mode_verify_booking",
          name: "New Frontdesk Action — Verify Booking",
        },
      ],
    },
    { id: "website-builder", name: "Website Builder" },
    { id: "wono-nomad", name: "Wono Nomad" },
    { id: "website-leads", name: "Website Leads" },
  ],
};

const FOUNDER_CORE_MODULES_BLUEPRINT = {
  category: "FOUNDER CORE MODULES",
  items: [
    {
      id: "organization-management",
      name: "Organization Management",
      children: [
        {
          id: "org_tab_users",
          name: "Users",
          children: [
            { id: "org_users_invite_member", name: "Invite Member" },
            { id: "org_users_change_role", name: "Change Role" },
            { id: "org_users_toggle_access", name: "Toggle Access" },
          ],
        },
        {
          id: "org_tab_departments",
          name: "Departments",
          children: [
            { id: "org_departments_create", name: "Create Department" },
            { id: "org_departments_edit", name: "Edit Department" },
            { id: "org_departments_assign_manager", name: "Assign Manager" },
            {
              id: "org_departments_assign_acting_manager",
              name: "Assign Acting Manager",
            },
            {
              id: "org_departments_remove_acting_manager",
              name: "Remove Acting Manager",
            },
          ],
        },
      ],
    },
    { id: "access-grants", name: "Access Grants" },
    { id: "workspace-settings", name: "Unit Settings" },
    { id: "workspace-management", name: "Unit Management" },
    { id: "analytics", name: "Analytics" },
  ],
};

// One entry per real HostPanel section — the single source every workspace's
// stored `modules` snapshot gets reconciled against (see
// mergeCanonicalModulesIntoWorkspace below). Add a module here once, in one
// place, and every workspace self-heals to include it on its next read/save.
const CANONICAL_SECTION_BLUEPRINTS = [
  {
    category: COMMON_MODULES_BLUEPRINT.category,
    items: COMMON_MODULES_BLUEPRINT.items,
  },
  {
    category: EXTRA_COMMON_MODULES_BLUEPRINT.category,
    items: EXTRA_COMMON_MODULES_BLUEPRINT.items,
  },
  { category: KEY_APPS_BLUEPRINT.category, items: KEY_APPS_BLUEPRINT.items },
  {
    category: FOUNDER_CORE_MODULES_BLUEPRINT.category,
    items: FOUNDER_CORE_MODULES_BLUEPRINT.items,
  },
  { category: DEPARTMENT_ACCESS_CATEGORY, items: DEPARTMENT_ACCESS_BLUEPRINT },
];

const buildFallbackWorkspace = () => ({
  workspaceId: DEFAULT_WORKSPACE_ID,
  workspaceName: "Main Workspace",
  selectedPlan: "basic",
});

const flattenGrantedModulesFromTreeState = (treeState = {}) =>
  Object.entries(treeState || {})
    .filter(([, enabled]) => Boolean(enabled))
    .map(([key]) => String(key || "").trim())
    .filter(Boolean);

const normalizeMemberWorkspaceAccess = (member, options = {}) => {
  const { allowFallback = true } = options;
  const workspaceAccess = Array.isArray(member?.workspaceAccess)
    ? member.workspaceAccess
    : [];

  if (!workspaceAccess.length) {
    if (!allowFallback) {
      return [];
    }

    return [
      {
        workspaceId: DEFAULT_WORKSPACE_ID,
        workspaceName: "Main Workspace",
        moduleAccess: member?.moduleAccess || {},
        grantedModules: Array.isArray(member?.grantedModules)
          ? member.grantedModules
          : [],
      },
    ];
  }

  return workspaceAccess.map((workspace) => ({
    workspaceId: normalizeWorkspaceId(workspace?.workspaceId),
    workspaceName: normalizeWorkspaceName(workspace?.workspaceName),
    moduleAccess: workspace?.moduleAccess || {},
    grantedModules: Array.isArray(workspace?.grantedModules)
      ? workspace.grantedModules
      : [],
  }));
};

const normalizeWorkspaceModules = (rawModules = []) => {
  const source = Array.isArray(rawModules)
    ? rawModules
    : rawModules && typeof rawModules === "object"
      ? Object.values(rawModules)
      : [];

  return source
    .map((entry) => ({
      category: String(entry?.category || entry?.name || "").trim(),
      items: (Array.isArray(entry?.items) ? entry.items : []).map((item) => ({
        id: String(item?.id || item?.moduleId || "").trim(),
      })),
    }))
    .filter((entry) => entry.category || entry.items.length);
};

const indexWorkspaceModuleIds = (rawModules = []) => {
  const modules = Array.isArray(rawModules)
    ? rawModules
    : rawModules && typeof rawModules === "object"
      ? Object.values(rawModules)
      : [];

  const pathToId = new Map();
  const idToPath = new Map();
  const idSet = new Set();

  const visit = (nodes = [], path = []) => {
    const list = Array.isArray(nodes) ? nodes : [];
    list.forEach((node) => {
      const name = String(
        node?.name ||
          node?.title ||
          node?.dropdownTitle ||
          node?.label ||
          node?.moduleName ||
          node?.submoduleName ||
          "",
      ).trim();
      if (!name) return;

      const currentPath = [...path, name];
      const pathKey = currentPath.join("::");
      const moduleId = String(node?.id || node?.moduleId || "").trim();
      if (moduleId) {
        pathToId.set(pathKey, moduleId);
        idToPath.set(moduleId, pathKey);
        idSet.add(moduleId);
      }

      visit(getNodeChildren(node), currentPath);
    });
  };

  modules.forEach((category) => {
    const categoryName = String(
      category?.category || category?.name || "",
    ).trim();
    const startPath = categoryName ? [categoryName] : [];
    visit(getNodeChildren(category), startPath);
  });

  return { pathToId, idToPath, idSet };
};

const collectWorkspaceModuleIds = (rawModules = []) => {
  const modules = Array.isArray(rawModules)
    ? rawModules
    : rawModules && typeof rawModules === "object"
      ? Object.values(rawModules)
      : [];
  const ids = new Set();

  const visit = (nodes = []) => {
    const list = Array.isArray(nodes) ? nodes : [];
    list.forEach((node) => {
      const children = getNodeChildren(node);
      const moduleId = String(node?.id || node?.moduleId || "").trim();
      if (moduleId && !moduleId.startsWith("idx::")) {
        ids.add(moduleId);
      }
      if (children.length) {
        visit(children);
      }
    });
  };

  modules.forEach((category) => visit(getNodeChildren(category)));
  return Array.from(ids);
};

const sanitizeEnabledModuleIds = (enabledIds = [], workspaceModules = []) => {
  // Allow any real module id regardless of whether it's a leaf or a group
  // in master panel's own tree (e.g. "organization-management" is a group
  // here, wrapping its Users/Departments sub-permissions, but it's still a
  // genuine standalone module id HostPanel checks directly — filtering it
  // out because it happens to have children was silently stripping it from
  // enabledModuleIds on every save).
  const allowed = new Set(collectWorkspaceModuleIds(workspaceModules));
  return (Array.isArray(enabledIds) ? enabledIds : [])
    .map((id) => String(id || "").trim())
    .filter((id) => id && allowed.has(id));
};

// Previously linked ["visitor-management", "visitors-management"] so
// toggling either kept both in sync (they're the same underlying
// /visitors/visitor-management page). Removed: "visitors-management" is now
// deliberately Custom-only (Administration Department), while
// "visitor-management" (Key Apps) stays on at every plan — linking them
// meant enabling the always-on Key Apps entry silently re-enabled the
// Administration Department tab on every read/save, undoing that
// restriction. Empty for now; add groups back here only for ids that should
// genuinely always move together.
const LINKED_MODULE_ID_GROUPS = [];

// Hand-synced with HostPanel's server/config/workspaceModuleCatalog.ts
// (visitors_manage_* ids), server/config/visitorPermissionMap.ts (module +
// manage-visitors tabs), and constants/permissions.ts VISITORS_TAB_*/
// VISITORS_MODE_*/VISITORS_STANDARD_TYPE_* (the separate VisitorManagement.tsx
// start-page + New Frontdesk Action permission scheme). Same
// module/tabs/actions split as ORGANIZATION_PERMISSION_MAP below, so it gets
// the same "only usable while the parent module is enabled" gating.
const VISITOR_PERMISSION_MAP = {
  module: "visitor-management",
  tabs: [
    "visitors_manage_internal_visitors",
    "visitors_manage_external_clients",
    "visitors_tab_daily",
    "visitors_tab_history",
    "visitors_tab_bookings",
    "visitors_tab_clients",
  ],
  actions: [
    "visitors_mode_standard",
    "visitors_mode_workspace_tour",
    "visitors_mode_walkin_booking",
    "visitors_mode_verify_booking",
    "visitors_standard_type_standard",
    "visitors_standard_type_department",
    "visitors_standard_type_tenant",
  ],
};

const VISITOR_ACCESS_KEYS = new Set([
  "visitor-management",
  "visitors-management",
  ...VISITOR_PERMISSION_MAP.tabs,
  ...VISITOR_PERMISSION_MAP.actions,
]);

const ORGANIZATION_PERMISSION_MAP = {
  module: "organization-management",
  tabs: ["org_tab_users", "org_tab_departments"],
  actions: [
    "org_users_invite_member",
    "org_users_change_role",
    "org_users_toggle_access",
    "org_departments_create",
    "org_departments_edit",
    "org_departments_assign_manager",
    "org_departments_assign_acting_manager",
    "org_departments_remove_acting_manager",
  ],
};

const ORGANIZATION_ACCESS_KEYS = new Set([
  ORGANIZATION_PERMISSION_MAP.module,
  ...ORGANIZATION_PERMISSION_MAP.tabs,
  ...ORGANIZATION_PERMISSION_MAP.actions,
]);

const expandLinkedModuleIds = (enabledIds = [], workspaceModules = []) => {
  const allowed = new Set(collectWorkspaceModuleIds(workspaceModules));
  const enabled = new Set(
    (Array.isArray(enabledIds) ? enabledIds : [])
      .map((id) => String(id || "").trim())
      .filter((id) => id && allowed.has(id)),
  );

  LINKED_MODULE_ID_GROUPS.forEach((group) => {
    const hasAny = group.some((id) => enabled.has(id));
    if (!hasAny) return;
    group.forEach((id) => {
      if (allowed.has(id)) enabled.add(id);
    });
  });

  return Array.from(enabled);
};

const getChildrenRef = (node = {}) => {
  if (Array.isArray(node?.items)) return "items";
  if (Array.isArray(node?.children)) return "children";
  if (Array.isArray(node?.modules)) return "modules";
  if (Array.isArray(node?.submodules)) return "submodules";
  return "children";
};

const deepCloneJson = (value) => JSON.parse(JSON.stringify(value));

const resolveGrantedModuleIdsFromTreeState = ({
  moduleAccess = {},
  workspaceModules = [],
  workspaceEnabledIds = [],
}) => {
  const enabledSet = new Set(
    (Array.isArray(workspaceEnabledIds) ? workspaceEnabledIds : [])
      .map((id) => String(id || "").trim())
      .filter(Boolean),
  );
  const { pathToId, idSet } = indexWorkspaceModuleIds(workspaceModules);
  const granted = new Set();

  Object.entries(moduleAccess || {}).forEach(([rawKey, isEnabled]) => {
    if (!isEnabled) return;
    const key = String(rawKey || "").trim();
    if (!key) return;

    const fromPath = pathToId.get(key);
    if (fromPath && enabledSet.has(fromPath)) {
      granted.add(fromPath);
      return;
    }

    if (idSet.has(key) && enabledSet.has(key)) {
      granted.add(key);
    }
  });

  return Array.from(granted);
};

const clampModuleAccessStateToWorkspace = ({
  moduleAccess = {},
  workspaceModules = [],
  workspaceEnabledIds = [],
}) => {
  const enabledSet = new Set(
    (Array.isArray(workspaceEnabledIds) ? workspaceEnabledIds : [])
      .map((id) => String(id || "").trim())
      .filter(Boolean),
  );
  const { pathToId, idSet } = indexWorkspaceModuleIds(workspaceModules);
  const clamped = {};

  Object.entries(moduleAccess || {}).forEach(([rawKey, isEnabled]) => {
    const key = String(rawKey || "").trim();
    if (!key) return;
    if (!isEnabled) {
      clamped[key] = false;
      return;
    }

    if (idSet.has(key)) {
      clamped[key] = enabledSet.has(key);
      return;
    }

    const mappedId = pathToId.get(key);
    if (!mappedId) {
      clamped[key] = false;
      return;
    }
    clamped[key] = enabledSet.has(mappedId);
  });

  return clamped;
};

// WorkspaceMember.role is an ObjectId into the shared `roles` collection
// (HostPanel's Role model), not a plain string — see the schema comment in
// WorkspaceMember.js for why we deliberately query the raw collection
// instead of going through any Mongoose model.
const isObjectIdLike = (value) => {
  if (!value) return false;
  if (typeof value === "object") return true;
  return typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);
};

let cachedFounderRoleId = null;
const resolveFounderRoleId = async () => {
  if (cachedFounderRoleId) return cachedFounderRoleId;

  const rolesCollection = mongoose.connection.db.collection("roles");
  let founderRole = await rolesCollection.findOne({
    name: "founder",
    isSystemRole: true,
  });
  if (!founderRole) {
    const insertResult = await rolesCollection.insertOne({
      name: "founder",
      workspaceId: null,
      permissions: ["*"],
      isSystemRole: true,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    cachedFounderRoleId = insertResult.insertedId;
    return cachedFounderRoleId;
  }

  cachedFounderRoleId = founderRole._id;
  return cachedFounderRoleId;
};

// Batch-resolves a list of raw `role` values (ObjectId or legacy plain
// string) to their real role names in one query, keyed by the raw value's
// string form — avoids one `roles` lookup per member in a list endpoint.
const resolveMemberRoleNames = async (rawRoles = []) => {
  const objectIdKeys = new Set();
  rawRoles.forEach((raw) => {
    if (isObjectIdLike(raw)) objectIdKeys.add(String(raw?._id || raw));
  });
  if (!objectIdKeys.size) return new Map();

  const roleDocs = await mongoose.connection.db
    .collection("roles")
    .find({
      _id: {
        $in: Array.from(objectIdKeys).map(
          (id) => new mongoose.Types.ObjectId(id),
        ),
      },
    })
    .project({ name: 1 })
    .toArray();

  const map = new Map();
  roleDocs.forEach((doc) =>
    map.set(String(doc._id), String(doc?.name || "").trim()),
  );
  return map;
};

const resolveMemberRoleName = (rawRole, roleNameMap) => {
  if (!isObjectIdLike(rawRole)) return String(rawRole || "").trim();
  return roleNameMap?.get(String(rawRole?._id || rawRole)) || "";
};

const upsertFounderWorkspaceMembership = async ({
  workspaceId,
  founderUserId,
  enabledModuleIds = [],
}) => {
  if (!workspaceId || !founderUserId) return null;

  const normalizedEnabled = (
    Array.isArray(enabledModuleIds) ? enabledModuleIds : []
  )
    .map((id) => String(id || "").trim())
    .filter(Boolean);
  const founderRoleId = await resolveFounderRoleId();

  return WorkspaceMember.findOneAndUpdate(
    {
      workspace: workspaceId,
      user: founderUserId,
    },
    {
      $set: {
        role: founderRoleId,
        status: "active",
        isPrimary: true,
        isActive: true,
        grantedModules: normalizedEnabled,
        enabledModules: normalizedEnabled,
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );
};

const deepClone = (value) => JSON.parse(JSON.stringify(value));

const normalizeNodeName = (node = {}) =>
  String(
    node?.name ||
      node?.title ||
      node?.dropdownTitle ||
      node?.label ||
      node?.moduleName ||
      node?.submoduleName ||
      "",
  )
    .trim()
    .toLowerCase();

const getNodeChildren = (node = {}) => {
  if (Array.isArray(node?.children)) return node.children;
  if (Array.isArray(node?.items)) return node.items;
  if (Array.isArray(node?.modules)) return node.modules;
  if (Array.isArray(node?.submodules)) return node.submodules;
  return [];
};

const findNodeByModuleId = (nodes = [], moduleId = "") => {
  const target = String(moduleId || "")
    .trim()
    .toLowerCase();
  if (!target || !Array.isArray(nodes)) return null;

  for (const node of nodes) {
    const currentId = String(node?.id || node?.moduleId || "")
      .trim()
      .toLowerCase();
    if (currentId && currentId === target) return node;
    const inChildren = findNodeByModuleId(getNodeChildren(node), target);
    if (inChildren) return inChildren;
  }
  return null;
};

// Builds one blueprint node (recursively, so it covers Organization
// Management's 3-level nesting as well as flat leaves) against whatever
// mirror source already exists in the workspace's current raw modules.
const buildBlueprintNode = (entry, allRootNodes) => {
  if (entry.mirrorFromId) {
    const mirroredNode = findNodeByModuleId(allRootNodes, entry.mirrorFromId);
    if (mirroredNode) {
      return {
        ...deepClone(mirroredNode),
        id: entry.id,
        moduleId: entry.id,
        name: entry.name,
      };
    }
  }
  return {
    id: entry.id,
    moduleId: entry.id,
    name: entry.name,
    children: (entry.children || []).map((child) =>
      buildBlueprintNode(child, allRootNodes),
    ),
  };
};

// Recursively reconciles a blueprint's nodes against whatever's already
// stored for that branch — keeps existing node data (so manual per-node
// edits aren't clobbered) but corrects id/name and appends any blueprint
// node missing from the existing set, at any depth.
const mergeBlueprintNodes = (blueprintNodes = [], existingNodes = []) => {
  const itemMapByName = new Map(
    (existingNodes || [])
      .map((item) => [normalizeNodeName(item), item])
      .filter(([key]) => key),
  );

  let changed = existingNodes.length !== blueprintNodes.length;
  const mergedNodes = blueprintNodes.map((blueprintNode) => {
    const existingItem = itemMapByName.get(normalizeNodeName(blueprintNode));
    if (!existingItem) {
      changed = true;
      return blueprintNode;
    }

    const hasBlueprintChildren =
      Array.isArray(blueprintNode.children) && blueprintNode.children.length;
    if (!hasBlueprintChildren) {
      return {
        ...deepClone(existingItem),
        id: blueprintNode.id,
        moduleId: blueprintNode.id,
        name: blueprintNode.name,
      };
    }

    const existingChildren = getNodeChildren(existingItem);
    const { mergedNodes: mergedChildren, changed: childrenChanged } =
      mergeBlueprintNodes(blueprintNode.children, existingChildren);
    if (childrenChanged) changed = true;

    return {
      ...deepClone(existingItem),
      id: blueprintNode.id,
      moduleId: blueprintNode.id,
      name: blueprintNode.name,
      children: mergedChildren,
    };
  });

  return { mergedNodes, changed };
};

// Reconciles a workspace's stored `modules` snapshot against
// CANONICAL_SECTION_BLUEPRINTS (the single copy of HostPanel's real catalog
// kept in this file) — adds any section/module/tab missing from the stored
// snapshot, at any depth, and corrects ids/labels that drifted. Replaces the
// old department-only merge plus the separate visitor/organization patch
// functions, which duplicated this same reconciliation three different ways.
const mergeCanonicalModulesIntoWorkspace = (rawModules = []) => {
  const sourceModules = Array.isArray(rawModules)
    ? deepClone(rawModules)
    : rawModules && typeof rawModules === "object"
      ? deepClone(Object.values(rawModules))
      : [];

  const allRootNodes = sourceModules.flatMap((category) =>
    getNodeChildren(category),
  );
  let changed = false;

  // Rebuilds the modules array from scratch as exactly the 5 real canonical
  // sections — this both adds anything missing AND drops anything that
  // shouldn't be there (e.g. an "Add-ons" category some workspaces were
  // written with at creation time: HostPanel's own catalog still includes
  // an "add-ons" section that's just a flattened duplicate of every other
  // section, used only for its sidebar's locked-items upsell tray — never a
  // real category here).
  const nextModules = CANONICAL_SECTION_BLUEPRINTS.map(
    ({ category, items }) => {
      const blueprintItems = items.map((entry) =>
        buildBlueprintNode(entry, allRootNodes),
      );

      const existingCategory = sourceModules.find((candidate) => {
        const name = String(candidate?.category || candidate?.name || "")
          .trim()
          .toLowerCase();
        return name === category.toLowerCase();
      });

      if (!existingCategory) {
        changed = true;
        return { category, items: blueprintItems };
      }

      const existingItems = getNodeChildren(existingCategory);
      const { mergedNodes: mergedItems, changed: categoryChanged } =
        mergeBlueprintNodes(blueprintItems, existingItems);
      if (categoryChanged) changed = true;

      return {
        ...existingCategory,
        category,
        items: mergedItems,
      };
    },
  );

  if (sourceModules.length !== nextModules.length) changed = true;

  return { modules: nextModules, changed };
};

const getEnabledCommonModuleIds = (workspace = {}) => {
  const enabledIds = new Set(
    Array.isArray(workspace?.enabledModuleIds)
      ? workspace.enabledModuleIds
          .map((id) => String(id || "").trim())
          .filter(Boolean)
      : [],
  );

  const commonGroups = normalizeWorkspaceModules(workspace?.modules).filter(
    (group) =>
      String(group.category || "")
        .toLowerCase()
        .includes("common"),
  );

  if (!commonGroups.length) return Array.from(enabledIds);

  return commonGroups
    .flatMap((group) => group.items || [])
    .map((item) => String(item?.id || "").trim())
    .filter((id) => id && enabledIds.has(id));
};

const getDefaultMemberEnabledModules = ({
  workspace = {},
  designation = "",
}) => {
  const role = String(designation || "")
    .trim()
    .toLowerCase();
  const enabledIds = Array.isArray(workspace?.enabledModuleIds)
    ? workspace.enabledModuleIds
        .map((id) => String(id || "").trim())
        .filter(Boolean)
    : [];

  if (!enabledIds.length) return [];
  if (role.includes("founder")) return enabledIds;
  return getEnabledCommonModuleIds(workspace);
};

const toModuleAccessState = (moduleIds = []) =>
  (Array.isArray(moduleIds) ? moduleIds : []).reduce((acc, id) => {
    const key = String(id || "").trim();
    if (key) acc[key] = true;
    return acc;
  }, {});

const buildModuleAccessTreeStateFromIds = ({
  workspaceModules = [],
  enabledModuleIds = [],
}) => {
  const enabledSet = new Set(
    (Array.isArray(enabledModuleIds) ? enabledModuleIds : [])
      .map((id) => String(id || "").trim())
      .filter(Boolean),
  );
  const state = {};
  const modules = Array.isArray(workspaceModules)
    ? workspaceModules
    : workspaceModules && typeof workspaceModules === "object"
      ? Object.values(workspaceModules)
      : [];

  const markPath = (parts = []) => {
    for (let i = 1; i <= parts.length; i += 1) {
      const key = parts.slice(0, i).join("::");
      if (key) state[key] = true;
    }
  };

  const visit = (nodes = [], path = []) => {
    const list = Array.isArray(nodes) ? nodes : [];
    list.forEach((node) => {
      const name = String(
        node?.name ||
          node?.title ||
          node?.dropdownTitle ||
          node?.label ||
          node?.moduleName ||
          node?.submoduleName ||
          "",
      ).trim();
      if (!name) return;
      const currentPath = [...path, name];
      const moduleId = String(node?.id || node?.moduleId || "").trim();
      if (moduleId && enabledSet.has(moduleId)) {
        markPath(currentPath);
      }
      visit(getNodeChildren(node), currentPath);
    });
  };

  modules.forEach((category) => {
    const categoryName = String(
      category?.category || category?.name || "",
    ).trim();
    const rootPath = categoryName ? [categoryName] : [];
    visit(getNodeChildren(category), rootPath);
  });

  return state;
};

const extractNormalizedRoleTokens = (rolesInput = []) => {
  const list = Array.isArray(rolesInput) ? rolesInput : [rolesInput];
  const tokens = new Set();

  list.forEach((role) => {
    if (role === undefined || role === null) return;
    if (typeof role === "string") {
      const normalized = role.trim().toLowerCase();
      if (normalized) tokens.add(normalized);
      return;
    }
    if (typeof role === "object") {
      [
        role.roleID,
        role.roleId,
        role.roleTitle,
        role.roleName,
        role.name,
        role.value,
      ].forEach((value) => {
        const normalized = String(value || "")
          .trim()
          .toLowerCase();
        if (normalized) tokens.add(normalized);
      });
    }
  });

  return tokens;
};

const hasOrganizationAccess = async ({
  actorUserId,
  actorRoles = [],
  companyId,
  workspaceId,
  requiredKey,
}) => {
  const roleSet = extractNormalizedRoleTokens(actorRoles);
  const privilegedRoleTokens = new Set([
    "super admin",
    "master admin",
    "founder",
    "role_super_admin",
    "role_master_admin",
    "role_founder",
  ]);
  if ([...privilegedRoleTokens].some((token) => roleSet.has(token))) {
    return true;
  }

  const required = String(requiredKey || "").trim();
  if (!required || !ORGANIZATION_ACCESS_KEYS.has(required)) return false;
  if (!actorUserId) return false;

  const actor = await HostUser.findById(actorUserId)
    .select("designation")
    .lean();
  const designation = String(actor?.designation || "")
    .trim()
    .toLowerCase();
  if (
    designation.includes("founder") ||
    designation.includes("super admin") ||
    designation.includes("master admin")
  ) {
    return true;
  }

  const requestedWorkspaceId = String(workspaceId || "").trim();
  if (requestedWorkspaceId) {
    const membership = await WorkspaceMember.findOne({
      user: actorUserId,
      workspace: requestedWorkspaceId,
      isActive: true,
    })
      .select("grantedModules enabledModules role isPrimary")
      .lean();
    if (membership?.isPrimary === true) {
      return true;
    }
    if (isObjectIdLike(membership?.role)) {
      const roleNameMap = await resolveMemberRoleNames([membership.role]);
      if (
        resolveMemberRoleName(membership.role, roleNameMap).toLowerCase() ===
        "founder"
      ) {
        return true;
      }
    } else if (
      String(membership?.role || "")
        .trim()
        .toLowerCase() === "founder"
    ) {
      return true;
    }
    const granted = Array.isArray(membership?.grantedModules)
      ? membership.grantedModules
      : Array.isArray(membership?.enabledModules)
        ? membership.enabledModules
        : [];
    return granted.map((id) => String(id || "").trim()).includes(required);
  }

  const normalizedCompanyId = String(companyId || "").trim();
  if (!normalizedCompanyId) return false;

  const companyRegex = buildCompanyIdPrefixRegex(normalizedCompanyId);
  const workspaces = await Workspace.find({
    companyId: companyRegex ? { $regex: companyRegex } : normalizedCompanyId,
    isActive: true,
  })
    .select("_id")
    .lean();
  const workspaceIds = workspaces
    .map((workspace) => workspace?._id)
    .filter(Boolean);
  if (!workspaceIds.length) return false;

  const memberships = await WorkspaceMember.find({
    user: actorUserId,
    workspace: { $in: workspaceIds },
    isActive: true,
  })
    .select("grantedModules enabledModules")
    .lean();

  return memberships.some((membership) => {
    const granted = Array.isArray(membership?.grantedModules)
      ? membership.grantedModules
      : Array.isArray(membership?.enabledModules)
        ? membership.enabledModules
        : [];
    return granted.map((id) => String(id || "").trim()).includes(required);
  });
};

const bulkInsertPoc = async (req, res, next) => {
  try {
    const { pocs } = req.body;

    if (!Array.isArray(pocs) || pocs.length === 0) {
      return res.status(400).json({
        message: "Please provide a valid array of POCs",
        receivedType: typeof pocs,
        receivedValue: pocs,
      });
    }

    const companyIds = [
      ...new Set(pocs.map((poc) => poc?.companyId?.trim()).filter(Boolean)),
    ];

    // Fetch only companies referenced by this upload.
    const companies = await HostCompany.find({
      companyId: { $in: companyIds },
    }).lean();
    const companyMap = new Map(
      companies.map((item) => [item.companyId?.trim(), item._id]),
    );

    const missingCompanyRows = [];
    const finalPocs = [];

    for (const poc of pocs) {
      const companyId = poc.companyId?.trim();
      const companyMongoId = companyMap.get(companyId);

      if (!companyMongoId) {
        missingCompanyRows.push({
          name: poc.name?.trim(),
          email: poc.email?.trim(),
          companyId,
          reason: "No matching HostCompany found",
        });
        continue;
      }

      finalPocs.push({
        company: companyMongoId,
        companyId,
        name: poc.name?.trim() || "",
        designation: poc.designation || "",
        email: poc.email?.trim()?.toLowerCase() || "",
        phone: poc.phone || "",
        linkedInProfile: poc.linkedInProfile || "",
        languagesSpoken: poc.languagesSpoken || [],
        address: poc.address || "",
        profileImage: poc.profileImage || "",
        country: poc.country || "",
        state: poc.state || "",
        city: poc.city || "",
        verticalType: normalizeVerticalType(poc.verticalType),
        inviteStatus: "not_invited",
        isActive: true,
      });
    }

    // Insert EVERYTHING that reached this line
    let inserted = [];
    let failedDocs = [];

    try {
      inserted = await HostUser.insertMany(finalPocs, { ordered: false });

      const successfulKeys = new Set(
        inserted.map((i) => `${i.email}|${i.companyId}`),
      );

      failedDocs = finalPocs.filter(
        (doc) => !successfulKeys.has(`${doc.email}|${doc.companyId}`),
      );
    } catch (err) {
      console.error("Insert error:", err);
      return res.status(500).json({
        message: "Insertion failed for some records.",
        error: err.message,
      });
    }

    return res.status(201).json({
      message: `${inserted.length} POCs inserted successfully.`,
      totalIncoming: pocs.length,
      attemptedInsert: finalPocs.length,
      inserted: inserted.length,
      failedInsertCount: failedDocs.length,
      failedInsertLogs: failedDocs,
      missingCompanyCount: missingCompanyRows.length,
      missingCompanyRows,
    });
  } catch (error) {
    console.error("bulkInsertPoc error:", error);
    next(error);
  }
};

const getInviteStatuses = async (req, res, next) => {
  try {
    const emails = String(req.query.emails || "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);

    const query = emails.length
      ? {
          $or: emails.map((email) => ({
            email: { $regex: `^${escapeRegex(email)}$`, $options: "i" },
          })),
        }
      : {};

    const hostUsers = await HostUser.find(query)
      .select(
        "email inviteStatus inviteSentAt registeredAt joinedAt password refreshToken updatedAt",
      )
      .lean();

    const inviteStatusDocs = await HostInviteStatus.find(query)
      .select(
        "email inviteStatus inviteSentAt registeredAt joinedAt updatedAt inviteCount lastInviteSentAt",
      )
      .lean();

    const inviteMeta = new Map(
      inviteStatusDocs.map((doc) => [
        String(doc.email || "").trim().toLowerCase(),
        { inviteCount: doc.inviteCount || 0, lastInviteSentAt: doc.lastInviteSentAt || null },
      ]),
    );

    const statusSource = new Map();

    for (const hostUser of hostUsers) {
      const derivedStatus = deriveInviteStatus(hostUser);
      const updates = {};

      if (derivedStatus !== normalizeInviteStatus(hostUser.inviteStatus)) {
        updates.inviteStatus = derivedStatus;
      }

      if (derivedStatus === "registered" && !hostUser.registeredAt) {
        updates.registeredAt = hostUser.updatedAt || new Date();
      }

      if (derivedStatus === "joined" && !hostUser.joinedAt) {
        updates.joinedAt = hostUser.updatedAt || new Date();
      }

      if (Object.keys(updates).length) {
        await HostUser.updateOne({ _id: hostUser._id }, { $set: updates });
        Object.assign(hostUser, updates);
      }

      const key = String(hostUser.email || "")
        .trim()
        .toLowerCase();
      statusSource.set(key, {
        inviteStatus: deriveInviteStatus(hostUser),
        inviteSentAt: hostUser.inviteSentAt,
        registeredAt: hostUser.registeredAt,
        joinedAt: hostUser.joinedAt,
      });
    }

    for (const doc of inviteStatusDocs) {
      const key = String(doc.email || "")
        .trim()
        .toLowerCase();
      const existing = statusSource.get(key);
      statusSource.set(key, mergeInviteRecords(existing, doc));
    }

    const agreementByEmail = new Map();
    const leadCompanies = await HostLeadCompany.find(
      emails.length
        ? { pocEmail: { $in: emails } }
        : { "agreementDocument.url": { $ne: "" } },
    )
      .select("pocEmail agreementDocument agreementAcceptance updatedAt")
      .sort({ updatedAt: -1 })
      .lean();
    for (const company of leadCompanies) {
      const key = String(company.pocEmail || "").trim().toLowerCase();
      // Newest row wins when the same POC email has several lead companies.
      if (!key || agreementByEmail.has(key)) continue;
      agreementByEmail.set(key, {
        sent: company.agreementDocument?.url
          ? {
              url: company.agreementDocument.url,
              name: company.agreementDocument.name || "Agreement",
              sentAt: company.agreementDocument.sentAt || null,
            }
          : null,
        accepted: Boolean(company.agreementAcceptance?.accepted),
        acceptedAt: company.agreementAcceptance?.acceptedAt || null,
        signedDocument: company.agreementAcceptance?.signedDocument?.url
          ? company.agreementAcceptance.signedDocument
          : null,
        businessDocuments: company.agreementAcceptance?.businessDocuments || [],
      });
    }

    const statuses = {};
    for (const [email, data] of statusSource.entries()) {
      statuses[email] = {
        inviteStatus: deriveInviteStatus(data),
        inviteSentAt: data.inviteSentAt || null,
        registeredAt: data.registeredAt || null,
        joinedAt: data.joinedAt || null,
        agreement: agreementByEmail.get(email) || null,
        inviteCount: inviteMeta.get(email)?.inviteCount || 0,
        lastInviteSentAt: inviteMeta.get(email)?.lastInviteSentAt || null,
      };
    }

    return res.status(200).json({ data: statuses });
  } catch (error) {
    next(error);
  }
};

// Upserts/reuses a HostLeadCompany row, mints a signed HostPanel invite
// link, emails it, and syncs HostUser/HostInviteStatus lifecycle bookkeeping.
// Shared by sendInviteEmail (the CRM "invite this closed lead" action) and
// the verification-payment success path (companyVerificationPaymentsControllers.js),
// which calls this directly — not over HTTP — to avoid a circular require
// between the two controller files (that file requires this one lazily
// inside its own function body for the same reason).
const createHostInvite = async ({
  leadId,
  email,
  name,
  mobile,
  companyName,
  status,
  fullName,
  selectedPlan,
  country,
  state,
  city,
  verticalType,
  source,
  goals,
  comment,
  isUpgradeRequest,
  nomadsCompanyId,
  suggestedNomadsCompanyId,
  agreementFile,
  useDefaultAgreement,
}) => {
  const normalizeMultiValue = (value) => {
    if (Array.isArray(value)) {
      return value
        .map((item) => {
          if (typeof item === "string") return item.trim();
          if (item && typeof item === "object") {
            return String(item.label || item.value || item.name || "").trim();
          }
          return "";
        })
        .filter(Boolean)
        .join(", ");
    }

      if (typeof value === "string") {
        return value.trim();
      }

      if (value && typeof value === "object") {
        return String(value.label || value.value || value.name || "").trim();
      }

    return "";
  };

  const normalizedEmailForLookup = String(email || "")
    .trim()
    .toLowerCase();
  const normalizedCompanyNameForLookup = String(companyName || "").trim();
  const normalizedCityForLookup = String(city || "").trim();
  const normalizedStateForLookup = String(state || "").trim();
  const normalizedCountryForLookup = String(country || "").trim();
  // A CRM lead can get re-submitted/duplicated upstream (each with its own
  // _id) — sometimes under the same POC email (a repeat invite), sometimes
  // under a different one (the same business resubmitted with a different
  // contact). Keying purely on leadId would create a second HostLeadCompany
  // row in either case, so reuse the existing row instead of minting a new
  // companyId: first try matching by POC email, then fall back to an exact
  // company name + city/state/country match (all four together, to avoid
  // merging unrelated companies that just happen to share a common name).
  const existingLeadCompany = normalizedEmailForLookup
    ? await HostLeadCompany.findOne({
        pocEmail: normalizedEmailForLookup,
      }).lean()
    : null;
  const existingLeadCompanyByLocation =
    !existingLeadCompany &&
    normalizedCompanyNameForLookup &&
    normalizedCityForLookup &&
    normalizedStateForLookup &&
    normalizedCountryForLookup
      ? await HostLeadCompany.findOne({
          companyName: {
            $regex: `^${escapeRegex(normalizedCompanyNameForLookup)}$`,
            $options: "i",
          },
          companyCity: {
            $regex: `^${escapeRegex(normalizedCityForLookup)}$`,
            $options: "i",
          },
          companyState: {
            $regex: `^${escapeRegex(normalizedStateForLookup)}$`,
            $options: "i",
          },
          companyCountry: {
            $regex: `^${escapeRegex(normalizedCountryForLookup)}$`,
            $options: "i",
          },
        }).lean()
      : null;
  const companyId =
    existingLeadCompany?.companyId ||
    existingLeadCompanyByLocation?.companyId ||
    leadId?.trim() ||
    `lead-${randomUUID()}`;
  const normalizedVerticals = normalizeVerticalType(verticalType);

  // Agreement PDF for the host to fill in. Stored on the lead row so HostPanel
  // can show it (and its "I agree" checkbox) at Create Business Location, and
  // attached to the invite email itself. It is either a file uploaded with this
  // one invite, or — the usual case — the saved default agreement.
  let agreementDocument = null;
  let agreementBuffer = null;
  let agreementMime = "application/pdf";
  if (agreementFile?.buffer) {
    const safeName =
      String(agreementFile.originalname || "agreement.pdf")
        .replace(/[^A-Za-z0-9._-]+/g, "_")
        .replace(/^_+|_+$/g, "") || "agreement.pdf";
    const uploaded = await uploadFileToS3(
      `host-agreements/${companyId}/${Date.now()}_${safeName}`,
      agreementFile,
    );
    agreementDocument = {
      url: uploaded.url,
      id: uploaded.id,
      name: safeName,
      sentAt: new Date(),
    };
    agreementBuffer = agreementFile.buffer;
    agreementMime = agreementFile.mimetype || agreementMime;
  } else if (useDefaultAgreement) {
    const settings = await HostInviteSettings.findOne({ key: "default" }).lean();
    const saved = settings?.agreement;
    if (saved?.url) {
      const download = await axios.get(saved.url, {
        responseType: "arraybuffer",
        timeout: 20000,
      });
      agreementBuffer = Buffer.from(download.data);
      agreementDocument = {
        url: saved.url,
        id: saved.id,
        name: saved.name || "Agreement.pdf",
        sentAt: new Date(),
      };
    }
  }
  // The DB row (once it exists) is the authoritative record of what was
  // actually paid for — it's what the plan-payment webhook writes to. The
  // caller-supplied selectedPlan/goals is only a fallback for a brand-new
  // lead's very first invite, when no HostLeadCompany row exists yet to read
  // from. Trusting the caller's value even when a DB row exists let a stale
  // or missing selectedPlan in the invite request silently downgrade an
  // already-paid Professional/Custom lead back to "basic" the moment the
  // invite was sent — exactly the bug where a paid host ends up on Basic
  // after registering.
  const normalizedPlan = String(
    existingLeadCompany?.plan || existingLeadCompanyByLocation?.plan || selectedPlan || goals || "basic",
  )
    .trim()
    .toLowerCase();

  await HostLeadCompany.findOneAndUpdate(
    { companyId },
    {
      $set: {
        leadId: leadId?.trim() || undefined,
        companyId,
        companyName: companyName?.trim() || "Unknown Company",
        industry: normalizeMultiValue(verticalType),
        companyCountry: country?.trim() || "",
        companyState: state?.trim() || "",
        companyCity: city?.trim() || "",
        isRegistered: true,
        status: status?.trim()?.toLowerCase() || "closed",
        plan: normalizedPlan,
        comment: comment?.trim() || "",
        source: source?.trim() || "signup-lead",
        pocName: name?.trim() || "",
        pocEmail: email?.trim()?.toLowerCase() || "",
        pocPhone: mobile?.trim() || "",
        invitedAt: new Date(),
        ...(agreementDocument ? { agreementDocument } : {}),
        // Not a link — just the company the lead clicked "Verify Business" on,
        // so HostPanel can pre-select it when they request their listings.
        ...(suggestedNomadsCompanyId
          ? { suggestedNomadsCompanyId: String(suggestedNomadsCompanyId).trim() }
          : {}),
        ...(isUpgradeRequest
          ? {
              upgradeInviteSentAt: new Date(),
              upgradeStatus: "payment_link_sent",
            }
          : {}),
        // Cross-references this HostLeadCompany row to the Nomads directory
        // company it came from, so HostPanel's existing
        // effectiveNomadsCompanyId resolution automatically pulls the right
        // Nomad Listings once the invite is completed — see Part E.
        ...(nomadsCompanyId ? { linkedNomadsCompanyId: nomadsCompanyId } : {}),
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );

  const invitePayload = {
    fullName: fullName || name,
    name: fullName || name,
    email,
    // Without this, HostPanel registration has no way to link back to the
    // lead row upserted above and mints its own companyId on setup —
    // leaving this row orphaned and creating a second, duplicate company
    // for the same host (visible in Host Companies with mismatched plans).
    companyId,
    leadId: companyId,
    selectedPlan: normalizedPlan,
    goals: normalizedPlan,
    // Same DB-first precedence as normalizedPlan above — the finalize-setup
    // page needs this to show the annual price/label for a host who paid
    // annually, instead of always assuming monthly.
    billingCycle: existingLeadCompany?.billingCycle || existingLeadCompanyByLocation?.billingCycle || "monthly",
    companyName: companyName || "",
    businessName: companyName || "",
    country: country || "",
    state: state || "",
    city: city || "",
    verticalType: normalizedVerticals,
    businessType: normalizedVerticals,
  };

    const inviteToken = jwt.sign(
      invitePayload,
      process.env.HOST_INVITE_TOKEN_SECRET || process.env.ACCESS_TOKEN_SECRET,
      { expiresIn: process.env.HOST_INVITE_TOKEN_EXPIRY || "7d" },
    );

  const hostPanelBaseUrl = resolveHostPanelFrontendUrl();
  const inviteLink = `${hostPanelBaseUrl}/register/${inviteToken}`;
  const totalInvites = await HostLeadCompany.countDocuments({});
  const requestId = `WN-ACT-${referenceDateStamp()}-${String(
    totalInvites,
  ).padStart(5, "0")}`;
  const signupMail = buildSignupInviteEmail({
    name,
    companyName,
    inviteLink,
    requestId,
    agreementName: agreementDocument?.name,
  });
  await sendMail({
    to: email,
    ...signupMail,
    ...(agreementDocument
      ? {
          attachments: [
            {
              filename: agreementDocument.name,
              content: agreementBuffer,
              contentType: agreementMime,
            },
          ],
        }
      : {}),
  });

    const normalizedEmail = String(email).trim().toLowerCase();
    const hostUser = await HostUser.findOne({
      email: { $regex: `^${escapeRegex(normalizedEmail)}$`, $options: "i" },
    });

    if (hostUser) {
      const currentStatus = await syncInviteLifecycle(hostUser);

      hostUser.country = country || hostUser.country || "";
      hostUser.state = state || hostUser.state || "";
      hostUser.city = city || hostUser.city || "";
      hostUser.verticalType = normalizedVerticals.length
        ? normalizedVerticals
        : hostUser.verticalType || [];

      if (!["registered", "joined"].includes(currentStatus)) {
        hostUser.inviteStatus = "invite_sent";
        hostUser.inviteSentAt = new Date();
      }

      await hostUser.save();
    }

    const inviteStatusDoc = await HostInviteStatus.findOne({
      email: normalizedEmail,
    }).lean();
    const docStatus = normalizeInviteStatus(inviteStatusDoc?.inviteStatus);
    const shouldKeepHigherStatus =
      docStatus === "registered" || docStatus === "joined";

  await HostInviteStatus.updateOne(
    { email: normalizedEmail },
    {
      $set: {
        email: normalizedEmail,
        inviteStatus: shouldKeepHigherStatus ? docStatus : "invite_sent",
        inviteSentAt:
          inviteStatusDoc?.inviteSentAt || inviteStatusDoc?.joinedAt
            ? inviteStatusDoc?.inviteSentAt || new Date()
            : new Date(),
        lastInviteSentAt: new Date(),
      },
      $inc: { inviteCount: 1 },
    },
    { upsert: true },
  );

  return { inviteLink, companyId };
};

const sendInviteEmail = async (req, res, next) => {
  try {
    const { email, name, status } = req.body;

    if (!email || !name) {
      return res
        .status(400)
        .json({ message: "Lead email and name are required" });
    }

    if ((status || "").toLowerCase() !== "closed") {
      return res.status(400).json({
        message: "Invite can only be sent when the lead is approved (status: closed)",
      });
    }

    // Payment gate: Basic skips this entirely while it's free (price $0 —
    // approval alone is enough). The moment staff set a real Basic price on
    // Plan Pricing settings, Basic is gated exactly like Professional/Custom
    // — inviteUnlockedAt is set by the plan-payment webhook the moment
    // handlePlanPaymentWebhookEvent applies a paid PlanPaymentLink (see
    // planPaymentControllers.js), never by the client.
    const normalizedEmail = String(email).trim().toLowerCase();
    const lead = await HostLeadCompany.findOne({ pocEmail: normalizedEmail })
      .sort({ updatedAt: -1 })
      .lean();
    const rawPlan = String(lead?.plan || req.body.selectedPlan || req.body.goals || "basic")
      .trim()
      .toLowerCase();
    const normalizedPlan = ["custom", "customise", "customize", "customised", "customized"].includes(rawPlan)
      ? "custom"
      : rawPlan === "professional"
        ? "professional"
        : "basic";

    const requiresPlanPayment =
      normalizedPlan === "basic" ? (await getBasicPlanPriceUsd()) > 0 : true;

    if (requiresPlanPayment && !lead?.inviteUnlockedAt) {
      return res.status(400).json({
        message: "Invite can only be sent after the plan payment has been confirmed",
      });
    }

    // Multipart bodies (invite sent with an agreement PDF) arrive as strings,
    // so structured fields come JSON-encoded.
    const body = { ...req.body };
    if (typeof body.verticalType === "string") {
      try {
        const parsed = JSON.parse(body.verticalType);
        if (Array.isArray(parsed)) body.verticalType = parsed;
      } catch {
        /* plain string value — leave as is */
      }
    }

    if (req.file && req.file.mimetype !== "application/pdf") {
      return res
        .status(400)
        .json({ message: "The agreement must be a PDF file" });
    }

    // The agreement is compulsory: every invite carries one — the saved default
    // unless a file is uploaded with this request.
    if (!req.file) {
      const settings = await HostInviteSettings.findOne({ key: "default" }).lean();
      if (!settings?.agreement?.url) {
        return res.status(400).json({
          message: "Attach the agreement before sending an invite.",
        });
      }
    }
    await createHostInvite({
      ...body,
      agreementFile: req.file,
      useDefaultAgreement: true,
    });

    return res.status(200).json({ message: "Invite email sent successfully" });
  } catch (error) {
    next(error);
  }
};

// GET /api/host-user/verify-clicks — interest from wono.co listings' "Verify
// Business" button, relayed from Nomads (which holds the click records).
const getVerifyBusinessClicks = async (req, res, next) => {
  try {
    const base = String(process.env.NOMADS_BASE_URL || "http://localhost:3000/api").replace(
      /\/+$/,
      "",
    );
    const { data } = await axios.get(`${base}/admin/verify-business-clicks`, {
      headers: { "x-admin-api-key": process.env.NOMADS_ADMIN_API_KEY },
      timeout: 15000,
    });
    return res.status(200).json(data);
  } catch (error) {
    return res
      .status(error.response?.status || 502)
      .json({ message: error.response?.data?.message || "Failed to load click data" });
  }
};

// GET /api/host-user/invite-agreement — the saved default agreement, if any.
const getDefaultInviteAgreement = async (req, res, next) => {
  try {
    const settings = await HostInviteSettings.findOne({ key: "default" }).lean();
    const agreement = settings?.agreement?.url
      ? {
          url: settings.agreement.url,
          name: settings.agreement.name || "Agreement.pdf",
          updatedAt: settings.agreement.updatedAt || null,
        }
      : null;
    return res.status(200).json({ agreement });
  } catch (error) {
    next(error);
  }
};

// PUT /api/host-user/invite-agreement (multipart "agreement", PDF) — sets or
// replaces the default. Earlier files are kept in storage: hosts who were
// invited with them still open their copy from HostPanel.
const setDefaultInviteAgreement = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "Choose a PDF to upload" });
    }
    if (req.file.mimetype !== "application/pdf") {
      return res.status(400).json({ message: "The agreement must be a PDF file" });
    }
    const safeName =
      String(req.file.originalname || "agreement.pdf")
        .replace(/[^A-Za-z0-9._-]+/g, "_")
        .replace(/^_+|_+$/g, "") || "agreement.pdf";
    const uploaded = await uploadFileToS3(
      `host-agreements/default/${Date.now()}_${safeName}`,
      req.file,
    );
    const settings = await HostInviteSettings.findOneAndUpdate(
      { key: "default" },
      {
        $set: {
          agreement: {
            url: uploaded.url,
            id: uploaded.id,
            name: safeName,
            updatedAt: new Date(),
          },
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();
    return res.status(200).json({
      message: "Default agreement saved",
      agreement: {
        url: settings.agreement.url,
        name: settings.agreement.name,
        updatedAt: settings.agreement.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/host-user/invite-agreement — stop attaching a default.
const removeDefaultInviteAgreement = async (req, res, next) => {
  try {
    await HostInviteSettings.findOneAndUpdate(
      { key: "default" },
      { $set: { agreement: { url: "", id: "", name: "", updatedAt: null } } },
    );
    return res.status(200).json({ message: "Default agreement removed" });
  } catch (error) {
    next(error);
  }
};

const getCompanyMembers = async (req, res, next) => {
  try {
    const companyId = String(req.query.companyId || "").trim();
    const requestedCompanyName = String(req.query.companyName || "").trim();

    if (!companyId) {
      return res.status(400).json({ message: "companyId is required" });
    }

    const companyIdRegex = buildCompanyIdPrefixRegex(companyId);
    const fallbackCompany =
      (await HostCompany.findOne({ companyId }).lean()) ||
      (await HostLeadCompany.findOne({ companyId }).lean());
    const scopedCompanyName =
      requestedCompanyName || String(fallbackCompany?.companyName || "").trim();
    const companyNameRegex = buildExactCaseInsensitiveRegex(scopedCompanyName);

    const [members, directWorkspaces, nameMatchedWorkspaces] =
      await Promise.all([
        HostUser.find({
          companyId: companyIdRegex ? { $regex: companyIdRegex } : companyId,
        })
          .select(
            "name email phone designation companyId isActive isDeleted deletedAt workspaceAccess createdAt updatedAt",
          )
          .lean(),
        Workspace.find({
          companyId: companyIdRegex ? { $regex: companyIdRegex } : companyId,
          isActive: true,
        })
          .select(
            "_id workspaceName companyId owner businessTypes modules enabledModuleIds selectedPlan",
          )
          .lean(),
        companyNameRegex
          ? Workspace.find({
              businessName: { $regex: companyNameRegex },
              isActive: true,
            })
              .select(
                "_id workspaceName companyId owner businessName businessTypes modules enabledModuleIds selectedPlan",
              )
              .lean()
          : Promise.resolve([]),
      ]);

    const memberIds = members.map((member) => member?._id).filter(Boolean);

    const workspaceDocs = [
      ...directWorkspaces,
      ...nameMatchedWorkspaces.filter(
        (workspace) =>
          !directWorkspaces.some(
            (directWorkspace) =>
              String(directWorkspace?._id) === String(workspace?._id),
          ),
      ),
    ];

    const workspaceIds = workspaceDocs
      .map((workspace) => workspace?._id)
      .filter(Boolean);

    // Deliberately not filtering by isActive here — a deactivated/deleted
    // member should still surface in this list (with the Deleted/Inactive
    // status badge), not vanish from the table entirely. The {workspace,
    // user} unique index means this can't return duplicate rows per member.
    const memberships = workspaceIds.length
      ? await WorkspaceMember.find({
          workspace: { $in: workspaceIds },
        })
          .populate(
            "user",
            "name email phone designation companyId isActive isDeleted deletedAt createdAt updatedAt",
          )
          .lean()
      : [];

    const membershipWorkspaceIds = memberships
      .map((membership) => membership?.workspace)
      .filter(Boolean);

    const membershipWorkspaces = membershipWorkspaceIds.length
      ? await Workspace.find({
          _id: { $in: membershipWorkspaceIds },
          isActive: true,
        })
          .select(
            "_id workspaceName companyId owner businessName businessTypes modules enabledModuleIds selectedPlan",
          )
          .lean()
      : [];

    const allWorkspaceDocs = [
      ...workspaceDocs,
      ...membershipWorkspaces.filter(
        (workspace) =>
          !workspaceDocs.some(
            (existingWorkspace) =>
              String(existingWorkspace?._id) === String(workspace?._id),
          ),
      ),
    ];

    const workspaceDocsWithDepartmentAccess = allWorkspaceDocs.map(
      (workspace) => {
        const merged = mergeCanonicalModulesIntoWorkspace(
          workspace?.modules || [],
        );
        return {
          ...workspace,
          modules: merged.modules,
          __departmentModulesChanged: merged.changed,
        };
      },
    );

    const workspaceModuleUpdates = workspaceDocsWithDepartmentAccess
      .filter(
        (workspace) => workspace?.__departmentModulesChanged && workspace?._id,
      )
      .map((workspace) => ({
        updateOne: {
          filter: { _id: workspace._id },
          update: { $set: { modules: workspace.modules } },
        },
      }));

    if (workspaceModuleUpdates.length) {
      await Workspace.bulkWrite(workspaceModuleUpdates);
    }

    const workspaceMap = new Map();
    const memberMap = new Map();
    const hasRealWorkspaces = workspaceDocsWithDepartmentAccess.length > 0;

    const ensureMemberRecord = (member = {}) => {
      const key =
        String(member?._id || "").trim() ||
        String(member?.email || "")
          .trim()
          .toLowerCase();

      if (!key) return null;

      const existing = memberMap.get(key) || {};
      const merged = {
        ...existing,
        ...member,
        _id: member?._id || existing?._id,
        designation: member?.designation || existing?.designation || "",
        isActive:
          typeof member?.isActive === "boolean"
            ? member.isActive
            : typeof existing?.isActive === "boolean"
              ? existing.isActive
              : true,
        isDeleted:
          typeof member?.isDeleted === "boolean"
            ? member.isDeleted
            : typeof existing?.isDeleted === "boolean"
              ? existing.isDeleted
              : false,
        deletedAt: member?.deletedAt ?? existing?.deletedAt ?? null,
        workspaceAccess: normalizeMemberWorkspaceAccess(
          {
            ...existing,
            ...member,
            workspaceAccess: [
              ...(Array.isArray(existing?.workspaceAccess)
                ? existing.workspaceAccess
                : []),
              ...(Array.isArray(member?.workspaceAccess)
                ? member.workspaceAccess
                : []),
            ],
          },
          { allowFallback: !hasRealWorkspaces },
        ),
      };

      memberMap.set(key, merged);
      return merged;
    };

    members.forEach((member) => {
      ensureMemberRecord(member);
    });

    // Which workspace is this founder's "Main" unit — read HostPanel's own
    // flag (WorkspaceMember.isMainUnit on the workspace OWNER's membership
    // row) instead of guessing from companyId/name, so both panels agree.
    const ownerByWorkspaceId = new Map(
      workspaceDocsWithDepartmentAccess.map((workspace) => [
        String(workspace?._id || ""),
        String(workspace?.owner || ""),
      ]),
    );
    const isMainUnitByWorkspaceId = new Map();
    memberships.forEach((membership) => {
      const wsId = String(membership?.workspace || "");
      const ownerId = ownerByWorkspaceId.get(wsId);
      const membershipUserId = String(membership?.user?._id || membership?.user || "");
      if (ownerId && membershipUserId === ownerId) {
        isMainUnitByWorkspaceId.set(wsId, Boolean(membership?.isMainUnit));
      }
    });

    workspaceDocsWithDepartmentAccess.forEach((workspace) => {
      const workspaceId = normalizeWorkspaceId(workspace?._id?.toString());
      const sanitizedEnabled = expandLinkedModuleIds(
        sanitizeEnabledModuleIds(
          Array.isArray(workspace?.enabledModuleIds)
            ? workspace.enabledModuleIds
            : [],
          workspace?.modules || [],
        ),
        workspace?.modules || [],
      );
      workspaceMap.set(workspaceId, {
        workspaceId,
        workspaceName: normalizeWorkspaceName(workspace?.workspaceName),
        companyId: String(workspace?.companyId || "").trim(),
        isMainUnit: isMainUnitByWorkspaceId.get(workspaceId) || false,
        businessTypes: Array.isArray(workspace?.businessTypes) ? workspace.businessTypes : [],
        modules: workspace?.modules || [],
        enabledModuleIds: sanitizedEnabled,
        selectedPlan: String(workspace?.selectedPlan || "basic")
          .trim()
          .toLowerCase(),
      });
    });

    const membershipRoleNameMap = await resolveMemberRoleNames(
      memberships.map((membership) => membership?.role),
    );

    memberships.forEach((membership) => {
      const workspaceDoc = workspaceDocsWithDepartmentAccess.find(
        (workspace) => String(workspace._id) === String(membership?.workspace),
      );
      const workspaceId = normalizeWorkspaceId(
        workspaceDoc?._id?.toString() || membership?.workspace?.toString(),
      );
      const workspaceName = normalizeWorkspaceName(workspaceDoc?.workspaceName);
      const sanitizedEnabled = expandLinkedModuleIds(
        sanitizeEnabledModuleIds(
          Array.isArray(workspaceDoc?.enabledModuleIds)
            ? workspaceDoc.enabledModuleIds
            : [],
          workspaceDoc?.modules || [],
        ),
        workspaceDoc?.modules || [],
      );

      workspaceMap.set(workspaceId, {
        workspaceId,
        workspaceName,
        companyId: String(workspaceDoc?.companyId || "").trim(),
        isMainUnit: isMainUnitByWorkspaceId.get(workspaceId) || false,
        businessTypes: Array.isArray(workspaceDoc?.businessTypes) ? workspaceDoc.businessTypes : [],
        modules: workspaceDoc?.modules || [],
        enabledModuleIds: sanitizedEnabled,
        selectedPlan: String(workspaceDoc?.selectedPlan || "basic")
          .trim()
          .toLowerCase(),
      });

      const populatedUser = membership?.user || {};
      const member = ensureMemberRecord({
        ...populatedUser,
        designation:
          populatedUser?.designation ||
          resolveMemberRoleName(membership?.role, membershipRoleNameMap) ||
          "",
      });

      if (!member) return;

      const currentAccess = Array.isArray(member.workspaceAccess)
        ? member.workspaceAccess.filter(
            (item) => normalizeWorkspaceId(item?.workspaceId) !== workspaceId,
          )
        : [];

      const workspaceEnabledIds = expandLinkedModuleIds(
        sanitizeEnabledModuleIds(
          Array.isArray(workspaceDoc?.enabledModuleIds)
            ? workspaceDoc.enabledModuleIds
            : [],
          workspaceDoc?.modules || [],
        ),
        workspaceDoc?.modules || [],
      );
      const memberGrantedIds = Array.isArray(membership?.grantedModules)
        ? membership.grantedModules
        : [];
      const filteredMemberGrantedIds = memberGrantedIds
        .map((id) => String(id || "").trim())
        .filter((id) => id && workspaceEnabledIds.includes(id));
      // Founders (isPrimary) never get explicit per-member grants — their
      // real access is "everything this workspace has enabled" (HostPanel's
      // sidebar bypasses the grant check for them). Without this, their
      // normally-empty grantedModules would synthesize an empty "saved
      // access" entry below, which the frontend then shows instead of
      // falling back to the founder preset — i.e. every toggle looks off
      // even though the founder actually has full workspace access.
      const effectiveMemberGrantedIds =
        membership?.isPrimary === true
          ? workspaceEnabledIds
          : filteredMemberGrantedIds;
      const grantedModules = buildModuleAccessTreeStateFromIds({
        workspaceModules: workspaceDoc?.modules || [],
        enabledModuleIds: effectiveMemberGrantedIds,
      });

      member.workspaceAccess = normalizeMemberWorkspaceAccess({
        ...member,
        workspaceAccess: [
          ...currentAccess,
          {
            workspaceId,
            workspaceName,
            moduleAccess: grantedModules,
            grantedModules: effectiveMemberGrantedIds,
          },
        ],
      });
    });

    const normalizedMembers = Array.from(memberMap.values()).map((member) => {
      const normalizedWorkspaces = normalizeMemberWorkspaceAccess(member, {
        allowFallback: !hasRealWorkspaces,
      });

      normalizedWorkspaces.forEach((workspace) => {
        const workspaceKey = normalizeWorkspaceId(workspace.workspaceId);
        if (!workspaceMap.has(workspaceKey)) {
          workspaceMap.set(workspaceKey, {
            workspaceId: workspaceKey,
            workspaceName: normalizeWorkspaceName(workspace.workspaceName),
            isMainUnit: isMainUnitByWorkspaceId.get(workspaceKey) || false,
            modules: workspace?.modules || [],
            enabledModuleIds: Array.isArray(workspace?.enabledModuleIds)
              ? workspace.enabledModuleIds
              : [],
            selectedPlan: "basic",
          });
        }
      });

      const activeWorkspace =
        normalizedWorkspaces[0] || buildFallbackWorkspace();

      return {
        ...member,
        workspaceAccess: normalizedWorkspaces,
        activeWorkspaceId: activeWorkspace.workspaceId,
        activeWorkspaceName: activeWorkspace.workspaceName,
        moduleAccess: activeWorkspace.moduleAccess || {},
      };
    });

    if (!workspaceMap.size) {
      workspaceMap.set(DEFAULT_WORKSPACE_ID, buildFallbackWorkspace());
    }

    return res.status(200).json({
      data: {
        company: fallbackCompany || null,
        members: normalizedMembers,
        workspaces: Array.from(workspaceMap.values()),
      },
    });
  } catch (error) {
    next(error);
  }
};

const updateWorkspaceAccountStatus = async (req, res, next) => {
  try {
    const { workspaceId } = req.params;
    const { isDeleted } = req.body || {};

    if (!workspaceId || !mongoose.Types.ObjectId.isValid(workspaceId)) {
      return res
        .status(400)
        .json({ message: "A valid workspaceId is required" });
    }

    if (typeof isDeleted !== "boolean") {
      return res
        .status(400)
        .json({ message: "isDeleted must be true or false" });
    }

    // Scoped strictly to this one real workspace _id — deliberately not
    // re-deriving "company" via the companyId prefix-regex used elsewhere
    // in this file. That prefix is shared across multiple unrelated
    // dev/test workspaces here (they all descend from one reused base id
    // with different "-dev-xxxxx" suffixes), so a company-wide bulk WRITE
    // via regex could silently touch other companies' accounts. Matching
    // on the exact workspace _id keeps the blast radius to exactly the
    // members shown in this page's Employee List.
    const memberships = await WorkspaceMember.find({ workspace: workspaceId })
      .select("user")
      .lean();
    const memberIds = memberships
      .map((membership) => membership.user)
      .filter(Boolean);

    if (!memberIds.length) {
      return res
        .status(404)
        .json({ message: "No employees found for this workspace" });
    }

    const now = new Date();
    const userUpdate = isDeleted
      ? { isDeleted: true, deletedAt: now, refreshToken: "" }
      : { isDeleted: false, deletedAt: null };

    await HostUser.updateMany({ _id: { $in: memberIds } }, userUpdate);
    await WorkspaceMember.updateMany(
      { workspace: workspaceId },
      { isActive: !isDeleted },
    );

    return res.status(200).json({
      message: isDeleted
        ? `Deleted ${memberIds.length} host user account(s) for this workspace.`
        : `Reactivated ${memberIds.length} host user account(s) for this workspace.`,
      data: { affectedCount: memberIds.length },
    });
  } catch (error) {
    next(error);
  }
};

const updateHostUserAccountStatus = async (req, res, next) => {
  try {
    const { memberId } = req.params;
    const { isDeleted } = req.body || {};

    if (!memberId) {
      return res.status(400).json({ message: "memberId is required" });
    }

    if (typeof isDeleted !== "boolean") {
      return res
        .status(400)
        .json({ message: "isDeleted must be true or false" });
    }

    const member = await HostUser.findById(memberId);

    if (!member) {
      return res.status(404).json({ message: "Host user not found" });
    }

    member.isDeleted = isDeleted;
    member.deletedAt = isDeleted ? new Date() : null;

    if (isDeleted) {
      member.refreshToken = "";
    }

    await member.save();

    return res.status(200).json({
      message: isDeleted
        ? "Host user account deleted."
        : "Host user account reactivated.",
      data: {
        _id: member._id,
        isDeleted: member.isDeleted,
        deletedAt: member.deletedAt,
      },
    });
  } catch (error) {
    next(error);
  }
};

const updateMemberWorkspaceAccess = async (req, res, next) => {
  try {
    const { memberId } = req.params;
    const {
      workspaceId,
      workspaceName,
      moduleAccess,
      accessModules,
      accessSource,
    } = req.body || {};
    const requestedAccessModules = Array.isArray(accessModules)
      ? accessModules.map((id) => String(id || "").trim()).filter(Boolean)
      : [];
    const organizationActionKey =
      requestedAccessModules.find((key) =>
        ORGANIZATION_PERMISSION_MAP.actions.includes(key),
      ) || "org_users_toggle_access";

    if (!memberId) {
      return res.status(400).json({ message: "memberId is required" });
    }

    if (!workspaceName || typeof moduleAccess !== "object") {
      return res.status(400).json({
        message: "workspaceName and moduleAccess are required",
      });
    }

    const member = await HostUser.findById(memberId);

    if (!member) {
      return res.status(404).json({ message: "Host user not found" });
    }

    const nextWorkspaceId = normalizeWorkspaceId(workspaceId);
    const requestedTreeState =
      moduleAccess && typeof moduleAccess === "object" ? moduleAccess : {};
    let workspaceDocRaw = await Workspace.findById(nextWorkspaceId)
      .select("_id workspaceName companyId modules enabledModuleIds")
      .lean();

    if (!workspaceDocRaw?._id) {
      const memberCompanyId = String(member?.companyId || "").trim();
      const companyRegex = buildCompanyIdPrefixRegex(memberCompanyId);
      const workspaceNameRegex = buildExactCaseInsensitiveRegex(workspaceName);

      if (workspaceNameRegex) {
        workspaceDocRaw = await Workspace.findOne({
          isActive: true,
          ...(memberCompanyId
            ? {
                companyId: companyRegex
                  ? { $regex: companyRegex }
                  : memberCompanyId,
              }
            : {}),
          workspaceName: { $regex: workspaceNameRegex },
        })
          .select("_id workspaceName companyId modules enabledModuleIds")
          .lean();
      }

      if (!workspaceDocRaw?._id && memberCompanyId) {
        workspaceDocRaw = await Workspace.findOne({
          isActive: true,
          companyId: companyRegex ? { $regex: companyRegex } : memberCompanyId,
        })
          .sort({ createdAt: 1 })
          .select("_id workspaceName companyId modules enabledModuleIds")
          .lean();
      }
    }

    const effectiveWorkspaceId = normalizeWorkspaceId(
      workspaceDocRaw?._id?.toString() || nextWorkspaceId,
    );
    const nextWorkspaceName = normalizeWorkspaceName(
      workspaceDocRaw?.workspaceName || workspaceName,
    );
    const previousWorkspaceAccess = normalizeMemberWorkspaceAccess(member, {
      allowFallback: true,
    }).find((entry) => {
      const entryWorkspaceId = normalizeWorkspaceId(entry?.workspaceId);
      const entryWorkspaceName = normalizeWorkspaceName(entry?.workspaceName);
      return (
        entryWorkspaceId === effectiveWorkspaceId ||
        entryWorkspaceName === nextWorkspaceName
      );
    });
    let previousGrantedModules = Array.isArray(
      previousWorkspaceAccess?.grantedModules,
    )
      ? previousWorkspaceAccess.grantedModules
          .map((id) => String(id || "").trim())
          .filter(Boolean)
      : [];
    if (
      !previousGrantedModules.length &&
      previousWorkspaceAccess?.moduleAccess &&
      typeof previousWorkspaceAccess.moduleAccess === "object"
    ) {
      previousGrantedModules = Object.entries(
        previousWorkspaceAccess.moduleAccess,
      )
        .filter(([, isEnabled]) => Boolean(isEnabled))
        .map(([moduleKey]) => String(moduleKey || "").trim())
        .filter(Boolean);
    }
    const hasWorkspaceDoc = Boolean(workspaceDocRaw?._id);
    const ensuredCanonical = mergeCanonicalModulesIntoWorkspace(
      workspaceDocRaw?.modules || [],
    );
    const workspaceDoc = {
      ...workspaceDocRaw,
      modules: ensuredCanonical.modules,
    };
    const workspaceEnabledIds = hasWorkspaceDoc
      ? expandLinkedModuleIds(
          sanitizeEnabledModuleIds(
            Array.isArray(workspaceDoc?.enabledModuleIds)
              ? workspaceDoc.enabledModuleIds
              : [],
            workspaceDoc?.modules || [],
          ),
          workspaceDoc?.modules || [],
        )
      : [];
    const clampedModuleAccess = hasWorkspaceDoc
      ? clampModuleAccessStateToWorkspace({
          moduleAccess: requestedTreeState,
          workspaceModules: workspaceDoc?.modules || [],
          workspaceEnabledIds: workspaceEnabledIds,
        })
      : requestedTreeState;
    const derivedGrantedModules = hasWorkspaceDoc
      ? resolveGrantedModuleIdsFromTreeState({
          moduleAccess: clampedModuleAccess,
          workspaceModules: workspaceDoc?.modules || [],
          workspaceEnabledIds: workspaceEnabledIds,
        })
      : flattenGrantedModulesFromTreeState(clampedModuleAccess);
    const hasVisitorModuleEnabled =
      !hasWorkspaceDoc ||
      workspaceEnabledIds.includes(VISITOR_PERMISSION_MAP.module) ||
      workspaceEnabledIds.includes("visitors-management") ||
      VISITOR_PERMISSION_MAP.tabs.some((key) =>
        workspaceEnabledIds.includes(key),
      ) ||
      VISITOR_PERMISSION_MAP.actions.some((key) =>
        workspaceEnabledIds.includes(key),
      );
    const hasOrganizationModuleEnabled =
      !hasWorkspaceDoc ||
      workspaceEnabledIds.includes(ORGANIZATION_PERMISSION_MAP.module) ||
      ORGANIZATION_PERMISSION_MAP.tabs.some((key) =>
        workspaceEnabledIds.includes(key),
      ) ||
      ORGANIZATION_PERMISSION_MAP.actions.some((key) =>
        workspaceEnabledIds.includes(key),
      );

    const explicitAccessModules = requestedAccessModules.length
      ? requestedAccessModules
      : null;
    const grantedModulesRaw =
      explicitAccessModules && explicitAccessModules.length
        ? Array.from(
            new Set(
              explicitAccessModules
                .filter((key) => {
                  if (!VISITOR_ACCESS_KEYS.has(key)) return true;
                  if (!hasVisitorModuleEnabled) return false;
                  return true;
                })
                .filter((key) => {
                  if (!ORGANIZATION_ACCESS_KEYS.has(key)) return true;
                  if (!hasOrganizationModuleEnabled) return false;
                  return true;
                }),
            ),
          )
        : derivedGrantedModules;
    const workspaceEnabledSet = new Set(
      (Array.isArray(workspaceEnabledIds) ? workspaceEnabledIds : [])
        .map((id) => String(id || "").trim())
        .filter(Boolean),
    );
    const grantedModules = hasWorkspaceDoc
      ? grantedModulesRaw.filter((key) =>
          workspaceEnabledSet.has(String(key || "").trim()),
        )
      : grantedModulesRaw;
    const currentAccess = Array.isArray(member.workspaceAccess)
      ? member.workspaceAccess.filter(
          (item) =>
            normalizeWorkspaceId(item?.workspaceId) !== effectiveWorkspaceId,
        )
      : [];

    currentAccess.push({
      workspaceId: effectiveWorkspaceId,
      workspaceName: nextWorkspaceName,
      moduleAccess: clampedModuleAccess,
      grantedModules: grantedModules,
      accessSource:
        String(accessSource || "").trim() === "plan_role_preset"
          ? "plan_role_preset"
          : "custom_workspace_grant",
    });

    member.workspaceAccess = currentAccess;
    await member.save();

    const filteredGrantedModules = grantedModules;

    if (workspaceDoc?._id) {
      const existingWorkspaceMember = await WorkspaceMember.findOne({
        user: member._id,
        workspace: workspaceDoc._id,
      })
        .select("grantedModules")
        .lean();
      if (Array.isArray(existingWorkspaceMember?.grantedModules)) {
        previousGrantedModules = existingWorkspaceMember.grantedModules
          .map((id) => String(id || "").trim())
          .filter(Boolean);
      }

      await WorkspaceMember.findOneAndUpdate(
        {
          user: member._id,
          workspace: workspaceDoc._id,
        },
        {
          $set: {
            grantedModules: filteredGrantedModules,
            enabledModules: workspaceEnabledIds,
          },
        },
        { new: true, upsert: true, setDefaultsOnInsert: true },
      );
    }

    const actor = getActorFromRequest(req);
    const previousGrantedSet = new Set(previousGrantedModules);
    const nextGrantedSet = new Set(filteredGrantedModules);
    const enabledModules = filteredGrantedModules.filter(
      (id) => !previousGrantedSet.has(id),
    );
    const disabledModules = previousGrantedModules.filter(
      (id) => !nextGrantedSet.has(id),
    );
    await createModuleAccessLog({
      ...actor,
      sourcePanel: resolveSourcePanel(req, "host_panel"),
      action: "host_member_workspace_access_updated",
      targetType: "user",
      targetId: String(member._id || ""),
      targetName: String(member?.name || member?.email || "").trim(),
      companyId: String(member?.companyId || workspaceDoc?.companyId || ""),
      workspaceId: String(effectiveWorkspaceId || ""),
      workspaceName: String(nextWorkspaceName || ""),
      enabledModules,
      disabledModules,
      enabledCount: enabledModules.length,
      disabledCount: disabledModules.length,
      changes: {
        previousGrantedModules,
        grantedModules: filteredGrantedModules,
        enabledModules,
        disabledModules,
        enabledCount: enabledModules.length,
        disabledCount: disabledModules.length,
        accessSource:
          String(accessSource || "").trim() === "plan_role_preset"
            ? "plan_role_preset"
            : "custom_workspace_grant",
      },
      ipAddress: req.ip || "",
    });

    return res.status(200).json({
      message: "Workspace access updated successfully",
      data: {
        member,
        workspaceId: effectiveWorkspaceId,
        workspaceName: nextWorkspaceName,
        grantedModules: filteredGrantedModules,
      },
    });
  } catch (error) {
    next(error);
  }
};

const updateWorkspaceEnabledModules = async (req, res, next) => {
  try {
    const { workspaceId } = req.params;
    const { enabledModuleIds } = req.body || {};

    if (!workspaceId) {
      return res.status(400).json({ message: "workspaceId is required" });
    }

    const requestedEnabled = Array.isArray(enabledModuleIds)
      ? enabledModuleIds
      : [];

    const currentWorkspaceRaw = await Workspace.findById(workspaceId)
      .select("_id workspaceName companyId modules enabledModuleIds")
      .lean();
    if (!currentWorkspaceRaw?._id) {
      return res.status(404).json({ message: "Workspace not found" });
    }
    const ensuredCanonical = mergeCanonicalModulesIntoWorkspace(
      currentWorkspaceRaw?.modules || [],
    );
    const currentWorkspace = {
      ...currentWorkspaceRaw,
      modules: ensuredCanonical.modules,
    };

    const sanitizedRequested = sanitizeEnabledModuleIds(
      requestedEnabled,
      currentWorkspace?.modules || [],
    );
    const previousEnabled = expandLinkedModuleIds(
      sanitizeEnabledModuleIds(
        Array.isArray(currentWorkspaceRaw?.enabledModuleIds)
          ? currentWorkspaceRaw.enabledModuleIds
          : [],
        currentWorkspace?.modules || [],
      ),
      currentWorkspace?.modules || [],
    );
    const nextEnabled = expandLinkedModuleIds(
      sanitizedRequested,
      currentWorkspace?.modules || [],
    );

    const workspace = await Workspace.findByIdAndUpdate(
      workspaceId,
      {
        $set: {
          modules: currentWorkspace.modules,
          enabledModuleIds: nextEnabled,
        },
        $unset: { enabledModules: 1 },
      },
      { new: true },
    ).lean();

    await upsertFounderWorkspaceMembership({
      workspaceId: workspace._id,
      founderUserId: workspace?.owner,
      enabledModuleIds: nextEnabled,
    });

    const workspaceEnabledSet = new Set(
      nextEnabled.map((id) => String(id || "").trim()).filter(Boolean),
    );

    const members = await WorkspaceMember.find({
      workspace: workspace._id,
      isActive: true,
    })
      .select("_id user grantedModules enabledModules")
      .lean();

    if (members.length) {
      const memberOps = members.map((membership) => {
        const current = Array.isArray(membership?.grantedModules)
          ? membership.grantedModules
          : [];
        const filtered = current
          .map((id) => String(id || "").trim())
          .filter((id) => id && workspaceEnabledSet.has(id));

        return {
          updateOne: {
            filter: { _id: membership._id },
            update: {
              $set: {
                grantedModules: filtered,
                enabledModules: nextEnabled,
              },
            },
          },
        };
      });

      if (memberOps.length) {
        await WorkspaceMember.bulkWrite(memberOps);
      }

      const users = await HostUser.find({
        _id: { $in: members.map((m) => m.user).filter(Boolean) },
      })
        .select("_id workspaceAccess")
        .lean();

      const userOps = users.map((userDoc) => {
        const access = Array.isArray(userDoc?.workspaceAccess)
          ? userDoc.workspaceAccess
          : [];
        const updatedAccess = access.map((entry) => {
          if (
            normalizeWorkspaceId(entry?.workspaceId) !==
            normalizeWorkspaceId(workspaceId)
          ) {
            return entry;
          }
          return {
            ...entry,
            moduleAccess: clampModuleAccessStateToWorkspace({
              moduleAccess: entry?.moduleAccess || {},
              workspaceModules: workspace?.modules || [],
              workspaceEnabledIds: nextEnabled,
            }),
          };
        });
        return {
          updateOne: {
            filter: { _id: userDoc._id },
            update: { $set: { workspaceAccess: updatedAccess } },
          },
        };
      });

      if (userOps.length) {
        await HostUser.bulkWrite(userOps);
      }
    }

    const actor = getActorFromRequest(req);
    const previousSet = new Set(previousEnabled);
    const nextSet = new Set(nextEnabled);
    const enabledModules = nextEnabled.filter((id) => !previousSet.has(id));
    const disabledModules = previousEnabled.filter((id) => !nextSet.has(id));
    await createModuleAccessLog({
      ...actor,
      sourcePanel: resolveSourcePanel(req, "host_panel"),
      action: "host_workspace_enabled_modules_updated",
      targetType: "workspace",
      targetId: String(workspace?._id || workspaceId || ""),
      targetName: String(workspace?.workspaceName || "").trim(),
      companyId: String(workspace?.companyId || ""),
      workspaceId: String(workspace?._id || workspaceId || ""),
      workspaceName: String(workspace?.workspaceName || ""),
      enabledModules,
      disabledModules,
      enabledCount: enabledModules.length,
      disabledCount: disabledModules.length,
      changes: {
        previousEnabledModuleIds: previousEnabled,
        enabledModuleIds: Array.isArray(nextEnabled) ? nextEnabled : [],
        enabledModules,
        disabledModules,
        enabledCount: enabledModules.length,
        disabledCount: disabledModules.length,
      },
      ipAddress: req.ip || "",
    });

    return res.status(200).json({
      message: "Workspace enabled modules updated successfully",
      data: workspace,
    });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/host-user/workspace/:workspaceId/verticals
//
// Staff edits a workspace's business verticals from the Module Access page.
// Modules unlocked by newly-added verticals are MERGED into enabledModuleIds;
// modules unlocked ONLY by verticals that got unticked are REMOVED. A module
// still unlocked by a vertical that stays ticked is kept. Plan-default and
// manually-granted-outside-verticals modules are untouched either way.
// HostPanel's getEffectiveEnabledModuleIds is intentionally NOT used here:
// it's a signup/upgrade normalizer that resets professional workspaces to
// plan defaults (clobbering staff's manual module choices) and withholds new
// vertical grants on Basic (these edits are an explicit staff grant, so plan
// gating shouldn't silently drop them).
const updateWorkspaceVerticals = async (req, res, next) => {
  try {
    const { workspaceId } = req.params;
    if (!workspaceId) {
      return res.status(400).json({ message: "workspaceId is required" });
    }

    const normalizedBusinessTypes = Array.from(
      new Set(normalizeVerticalType(req.body?.businessTypes)),
    );

    const currentWorkspaceRaw = await Workspace.findById(workspaceId)
      .select("_id owner companyId workspaceName businessTypes modules enabledModuleIds")
      .lean();
    if (!currentWorkspaceRaw?._id) {
      return res.status(404).json({ message: "Workspace not found" });
    }

    const ensuredCanonical = mergeCanonicalModulesIntoWorkspace(
      currentWorkspaceRaw?.modules || [],
    );
    const currentEnabled = expandLinkedModuleIds(
      sanitizeEnabledModuleIds(
        Array.isArray(currentWorkspaceRaw?.enabledModuleIds)
          ? currentWorkspaceRaw.enabledModuleIds
          : [],
        ensuredCanonical.modules,
      ),
      ensuredCanonical.modules,
    );

    const previousVerticalKeys = getWorkspaceVerticalKeys(
      Array.isArray(currentWorkspaceRaw?.businessTypes)
        ? currentWorkspaceRaw.businessTypes
        : [],
    );
    const previousVerticalModuleIds = new Set(
      getVerticalModuleIds(previousVerticalKeys),
    );

    const verticalKeys = getWorkspaceVerticalKeys(normalizedBusinessTypes);
    const verticalModuleIds = getVerticalModuleIds(verticalKeys);
    const verticalModuleIdSet = new Set(verticalModuleIds);

    // Drop a module only if a vertical that's now untouched used to unlock it
    // AND no still-ticked vertical unlocks it too.
    const droppedModuleIds = new Set(
      [...previousVerticalModuleIds].filter((id) => !verticalModuleIdSet.has(id)),
    );

    const nextEnabled = expandLinkedModuleIds(
      Array.from(
        new Set(
          [...currentEnabled, ...verticalModuleIds].filter(
            (id) => !droppedModuleIds.has(id),
          ),
        ),
      ),
      ensuredCanonical.modules,
    );

    const workspace = await Workspace.findByIdAndUpdate(
      workspaceId,
      {
        $set: {
          businessTypes: normalizedBusinessTypes,
          enabledModuleIds: nextEnabled,
          modules: ensuredCanonical.modules,
        },
        $unset: { enabledModules: 1 },
      },
      { new: true },
    ).lean();

    // Founder bypasses per-member grants in HostPanel, so mirroring the full
    // workspace grant onto their membership is what gives immediate access.
    // Other members keep their own explicit grants — assigning them the new
    // vertical modules is a separate staff decision in Employee Access.
    await upsertFounderWorkspaceMembership({
      workspaceId: workspace._id,
      founderUserId: workspace?.owner,
      enabledModuleIds: nextEnabled,
    });

    const previousSet = new Set(currentEnabled);
    const nextSet = new Set(nextEnabled);
    const enabledModules = nextEnabled.filter((id) => !previousSet.has(id));
    const disabledModules = currentEnabled.filter((id) => !nextSet.has(id));
    await createModuleAccessLog({
      ...getActorFromRequest(req),
      sourcePanel: resolveSourcePanel(req),
      action: "host_workspace_verticals_updated",
      targetType: "workspace",
      targetId: String(workspace?._id || workspaceId || ""),
      targetName: String(workspace?.workspaceName || "").trim(),
      companyId: String(workspace?.companyId || ""),
      workspaceId: String(workspace?._id || workspaceId || ""),
      workspaceName: String(workspace?.workspaceName || ""),
      enabledModules,
      disabledModules,
      enabledCount: enabledModules.length,
      disabledCount: disabledModules.length,
      changes: {
        previousBusinessTypes: Array.isArray(currentWorkspaceRaw?.businessTypes)
          ? currentWorkspaceRaw.businessTypes
          : [],
        businessTypes: normalizedBusinessTypes,
        verticalKeys,
        previousEnabledModuleIds: currentEnabled,
        enabledModuleIds: nextEnabled,
        enabledModules,
      },
      ipAddress: req.ip || "",
    });

    return res.status(200).json({
      message: "Workspace verticals and modules updated successfully",
      workspace,
    });
  } catch (error) {
    next(error);
  }
};

const syncWorkspaceDepartmentModules = async (req, res, next) => {
  try {
    const companyId = String(
      req.query?.companyId || req.body?.companyId || "",
    ).trim();
    const query = { isActive: true };
    if (companyId) {
      const regex = buildCompanyIdPrefixRegex(companyId);
      query.companyId = regex ? { $regex: regex } : companyId;
    }

    const workspaces = await Workspace.find(query)
      .select("_id owner modules enabledModuleIds")
      .lean();

    const moduleOps = [];
    const memberOps = [];

    for (const workspace of workspaces) {
      const merged = mergeCanonicalModulesIntoWorkspace(
        workspace?.modules || [],
      );
      const modules = merged.modules;
      const changed = merged.changed;
      const rawWorkspaceEnabled = Array.isArray(workspace?.enabledModuleIds)
        ? workspace.enabledModuleIds
            .map((id) => String(id || "").trim())
            .filter(Boolean)
        : [];
      const workspaceEnabled = expandLinkedModuleIds(
        sanitizeEnabledModuleIds(rawWorkspaceEnabled, modules),
        modules,
      );

      await upsertFounderWorkspaceMembership({
        workspaceId: workspace._id,
        founderUserId: workspace?.owner,
        enabledModuleIds: workspaceEnabled,
      });

      if (changed || workspaceEnabled.length !== rawWorkspaceEnabled.length) {
        moduleOps.push({
          updateOne: {
            filter: { _id: workspace._id },
            update: {
              $set: {
                modules,
                enabledModuleIds: workspaceEnabled,
              },
              $unset: { enabledModules: 1 },
            },
          },
        });
      }

      const memberships = await WorkspaceMember.find({
        workspace: workspace._id,
        isActive: true,
      })
        .select("_id grantedModules enabledModules")
        .lean();

      memberships.forEach((membership) => {
        const current = Array.isArray(membership?.grantedModules)
          ? membership.grantedModules
          : [];
        const filtered = current
          .map((id) => String(id || "").trim())
          .filter((id) => id && workspaceEnabled.includes(id));
        memberOps.push({
          updateOne: {
            filter: { _id: membership._id },
            update: {
              $set: {
                grantedModules: filtered,
                enabledModules: workspaceEnabled,
              },
            },
          },
        });
      });
    }

    if (moduleOps.length) await Workspace.bulkWrite(moduleOps);
    if (memberOps.length) await WorkspaceMember.bulkWrite(memberOps);

    return res.status(200).json({
      message: "Workspace department modules synced successfully",
      data: {
        scannedWorkspaces: workspaces.length,
        updatedWorkspaces: moduleOps.length,
        updatedWorkspaceMembers: memberOps.length,
      },
    });
  } catch (error) {
    next(error);
  }
};

const sendUpgradePaymentLinkEmail = async (req, res, next) => {
  try {
    const {
      email,
      name,
      companyName,
      currentPlan,
      selectedPlan,
      billingCycle,
      paymentLinkUrl,
    } = req.body || {};

    if (!email || !name || !paymentLinkUrl) {
      return res.status(400).json({
        message: "email, name and paymentLinkUrl are required",
      });
    }

    const totalUpgradeRequests = await HostCompany.countDocuments({});
    const requestId = `WN-UPG-${referenceDateStamp()}-${String(
      totalUpgradeRequests,
    ).padStart(5, "0")}`;

    const paymentMail = buildUpgradePaymentEmail({
      name,
      companyName,
      currentPlan,
      selectedPlan: String(selectedPlan || "requested").trim(),
      billingCycle,
      paymentLinkUrl: String(paymentLinkUrl).trim(),
      requestId,
    });

    await sendMail({
      to: email,
      ...paymentMail,
    });

    return res.status(200).json({
      message: "Upgrade payment email sent successfully",
    });
  } catch (error) {
    next(error);
  }
};

const sendUpgradeSuccessEmail = async (req, res, next) => {
  try {
    const { email, name, companyId, companyName, selectedPlan, billingCycle } =
      req.body || {};

    if (!email || !name) {
      return res.status(400).json({
        message: "email and name are required",
      });
    }

    const leadCompany = companyId
      ? await HostLeadCompany.findOne({
          companyId: String(companyId).trim(),
        }).lean()
      : null;

    const dashboardUrl = `${resolveHostPanelFrontendUrl()}/login`;
    const successMail = buildUpgradeSuccessEmail({
      name,
      companyName,
      previousPlan: leadCompany?.previousPlan,
      selectedPlan: String(
        selectedPlan || leadCompany?.plan || "requested",
      ).trim(),
      billingCycle: billingCycle || leadCompany?.billingCycle || "monthly",
      effectiveDate: leadCompany?.paymentConfirmedAt,
      dashboardUrl,
    });

    await sendMail({
      to: email,
      ...successMail,
    });

    return res.status(200).json({
      message: "Upgrade success email sent successfully",
    });
  } catch (error) {
    next(error);
  }
};

const sendBookingPaymentLinkEmail = async (req, res, next) => {
  try {
    const {
      leadId,
      customerName,
      customerEmail,
      companyName,
      productType,
      serviceType,
      startDate,
      endDate,
      startTime,
      endTime,
      noOfPeople,
      location,
      amount,
      currency,
      unitRate,
      duration,
      durationUnit,
      subtotalAmount,
      discountAmount,
      baseAmount,
      platformFeePercent,
      platformFeeAmount,
      taxAmount,
      description,
      paymentType,
      expiresAt,
      sendEmail = true,
    } = req.body || {};

    const numericAmount = Number(amount);
    const resolvedPaymentType =
      paymentType === "plan_subscription" ? "plan_subscription" : "booking";

    if (!leadId || !customerName || !customerEmail) {
      return res.status(400).json({
        message: "leadId, customerName and customerEmail are required",
      });
    }

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({
        message: "amount is required and must be a positive number",
      });
    }

    const alreadyPaid = await BookingPaymentLink.exists({
      leadId,
      status: "paid",
    });
    if (alreadyPaid) {
      return res.status(400).json({
        message:
          "This lead has already paid — a new payment link cannot be created",
      });
    }

    const resolvedCurrency = String(currency || "usd").toLowerCase();

    const lineItems = [
        {
          price_data: {
            currency: resolvedCurrency,
            unit_amount: Math.round(numericAmount * 100),
            product_data: {
              name:
                description ||
                `${productType || "Booking"} payment — ${companyName || customerName}`,
            },
          },
          quantity: 1,
        },
      ];
    const useExpiringSession = ["hostel", "co-living"].includes(serviceType) && expiresAt;
    const paymentLink = useExpiringSession
      ? await stripe.checkout.sessions.create({
          mode: "payment",
          customer_email: customerEmail,
          line_items: lineItems,
          expires_at: Math.floor(new Date(expiresAt).getTime() / 1000),
          success_url: `${String(process.env.NOMADS_APP_URL || "http://localhost:5173").replace(/\/$/, "")}/profile?tab=bookings&payment=success`,
          cancel_url: `${String(process.env.NOMADS_APP_URL || "http://localhost:5173").replace(/\/$/, "")}/profile?tab=bookings&payment=cancelled`,
        })
      : await stripe.paymentLinks.create({ line_items: lineItems });
    const paymentUrl = paymentLink.url;

    const resolvedBookingId =
      resolvedPaymentType === "plan_subscription"
        ? undefined
        : generateBookingId(companyName);
    const resolvedRegistrationId =
      resolvedPaymentType === "plan_subscription"
        ? generateRegistrationId()
        : undefined;

    await BookingPaymentLink.create({
      leadId,
      leadEmail: customerEmail,
      leadName: customerName,
      bookingId: resolvedBookingId,
      registrationId: resolvedRegistrationId,
      companyName,
      productType,
      serviceType: ["meeting-room", "hostel", "co-living"].includes(serviceType) ? serviceType : "booking",
      location,
      startDate: startDate || null,
      endDate: endDate || null,
      startTime,
      endTime,
      noOfPeople:
        noOfPeople != null && noOfPeople !== "" ? Number(noOfPeople) : null,
      description,
      paymentType: resolvedPaymentType,
      amount: numericAmount,
      currency: resolvedCurrency,
      unitRate: Number(unitRate) || 0,
      duration: Number(duration) || 0,
      durationUnit,
      subtotalAmount: Number(subtotalAmount) || 0,
      discountAmount: Number(discountAmount) || 0,
      baseAmount: Number(baseAmount) || 0,
      platformFeePercent: Number(platformFeePercent) || 0,
      platformFeeAmount: Number(platformFeeAmount) || 0,
      taxAmount: Number(taxAmount) || 0,
      stripePaymentLinkId: paymentLink.id,
      stripePaymentLinkUrl: paymentUrl,
      stripeCheckoutSessionId: useExpiringSession ? paymentLink.id : "",
    });

    const paymentEmail =
      resolvedPaymentType === "plan_subscription"
        ? buildPlanSubscriptionPaymentEmail({
            customerName,
            companyName,
            planLabel: productType,
            paymentLinkUrl: paymentUrl,
            amount: numericAmount,
            currency: resolvedCurrency,
            requestId: resolvedRegistrationId,
          })
        : buildBookingPaymentEmail({
            customerName,
            companyName,
            productType,
            startDate,
            endDate,
            noOfPeople,
            paymentLinkUrl: paymentUrl,
            amount: numericAmount,
            currency: resolvedCurrency,
          });

    // The Stripe link and its BookingPaymentLink row already exist at this
    // point, so a mail outage must not fail the whole request and make the
    // caller think no link was created. Report delivery separately instead.
    let emailSent = false;
    if (sendEmail !== false) {
      try {
        await sendMail({
          to: customerEmail,
          ...paymentEmail,
        });
        emailSent = true;
      } catch (mailError) {
        console.error(
          "Payment link email failed -- link was still created:",
          mailError?.message || mailError,
        );
      }
    }

    return res.status(200).json({
      message: emailSent
        ? "Payment link email sent successfully"
        : "Payment link created, but the email could not be sent",
      paymentLinkUrl: paymentUrl,
      emailSent,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/host-user/booking-payment-links
// Returns the latest payment status per lead (keyed by leadId, not email —
// the same email can belong to multiple unrelated leads over time), for the
// All Enquiry table's Payment Status column.
const getBookingPaymentStatuses = async (req, res, next) => {
  try {
    const requestedLeadIds = String(req.query?.leadIds || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
      .slice(0, 200);
    const links = await BookingPaymentLink.find(
      requestedLeadIds.length > 0 ? { leadId: { $in: requestedLeadIds } } : {},
    )
      .sort({ createdAt: -1 })
      .select("leadId status amount currency paidAt createdAt")
      .lean();

    // Links are sorted newest-first, so the first one seen per lead is the
    // most recently sent link — that's the one whose status should show.
    const statusByLeadId = {};
    for (const link of links) {
      const leadId = String(link.leadId || "");
      if (!leadId) continue;
      if (!statusByLeadId[leadId]) {
        statusByLeadId[leadId] = link;
      }
    }

    return res.status(200).json(statusByLeadId);
  } catch (error) {
    next(error);
  }
};

// GET /api/hostpanel/booking-receipt?leadId= — a real Stripe Invoice for a
// paid booking link (hosted_invoice_url + invoice_pdf), so HostPanel can
// show/attach proof of payment (e.g. on its "Send Invoice to WONO" step)
// without ever holding a Stripe key itself. The booking itself was paid via
// a one-time Payment Link, which produces a Charge receipt, not a Stripe
// Invoice object — so this creates a real Invoice for the same amount and
// immediately marks it paid out-of-band (money already collected through
// the Payment Link; this invoice documents it, it doesn't charge again).
// Idempotent: the created invoice's id/urls are saved on the
// BookingPaymentLink row, so a repeat call reuses it instead of creating a
// new one each time.
const getBookingReceipt = async (req, res, next) => {
  try {
    const leadId = String(req.query?.leadId || "").trim();
    if (!leadId) {
      return res.status(400).json({ message: "leadId is required" });
    }
    const link = await BookingPaymentLink.findOne({ leadId, status: "paid" }).sort({ paidAt: -1 });
    if (!link) {
      return res.status(404).json({ message: "No paid booking payment link found for this lead" });
    }

    if (link.stripeInvoiceUrl) {
      return res.status(200).json({
        invoiceUrl: link.stripeInvoiceUrl,
        invoicePdf: link.stripeInvoicePdf,
        amount: link.amount,
        currency: link.currency,
        paidAt: link.paidAt,
      });
    }

    if (!link.leadEmail) {
      return res.status(400).json({ message: "This booking has no customer email to invoice" });
    }

    // Reuse an existing Stripe Customer for this email instead of creating a
    // new one on every invoice.
    const existingCustomers = await stripe.customers.list({ email: link.leadEmail, limit: 1 });
    const customer =
      existingCustomers.data[0] ||
      (await stripe.customers.create({ email: link.leadEmail, name: link.leadName || undefined }));

    await stripe.invoiceItems.create({
      customer: customer.id,
      amount: Math.round(Number(link.amount) * 100),
      currency: String(link.currency || "usd").toLowerCase(),
      description: link.description || `${link.productType || "Booking"} — ${link.companyName || ""}`.trim(),
    });

    let invoice = await stripe.invoices.create({
      customer: customer.id,
      collection_method: "send_invoice",
      days_until_due: 0,
      auto_advance: false,
      metadata: { leadId: link.leadId, bookingId: link.bookingId || "" },
    });
    invoice = await stripe.invoices.finalizeInvoice(invoice.id);
    // Already collected via the Payment Link — this marks the invoice
    // settled without charging the customer a second time.
    invoice = await stripe.invoices.pay(invoice.id, { paid_out_of_band: true });

    link.stripeInvoiceId = invoice.id;
    link.stripeInvoiceUrl = invoice.hosted_invoice_url || "";
    link.stripeInvoicePdf = invoice.invoice_pdf || "";
    await link.save();

    return res.status(200).json({
      invoiceUrl: link.stripeInvoiceUrl,
      invoicePdf: link.stripeInvoicePdf,
      amount: link.amount,
      currency: link.currency,
      paidAt: link.paidAt,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/host-user/stripe-webhook
// Stripe calls this directly whenever a payment link is paid. Must receive the
// raw (unparsed) request body — see the express.raw() wiring in server.js —
// so the signature below can be verified.
const handleStripeWebhook = async (req, res) => {
  const signature = req.headers["stripe-signature"];

  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET,
    );
  } catch (error) {
    console.error(
      "Stripe webhook signature verification failed:",
      error.message,
    );
    return res.status(400).send(`Webhook Error: ${error.message}`);
  }

  // Badge subscriptions are handled here and nowhere else: everything below
  // that deals with subscriptions is about the Professional plan.
  if (isVerificationAutopayEvent(event)) {
    try {
      await handleVerificationAutopayEvent(event);
      return res.json({ received: true });
    } catch (error) {
      console.error(`Failed to process badge auto-pay ${event.type}:`, error);
      // Non-2xx, so Stripe sends it again: the card may already be charged.
      return res.status(500).json({ received: false });
    }
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object;

    // Subscription-mode sessions (startTrialCheckout) are routed by mode.
    // One-time payments (BookingPaymentLink) can either be created via
    // stripe.paymentLinks.create (session.payment_link is set) or via
    // stripe.checkout.sessions.create (for expiring hostel/co-living sessions,
    // where session.payment_link is null and session.id matches stripeCheckoutSessionId).
    if (session.mode === "subscription") {
      try {
        if (session.metadata?.kind === "partner_plan_upgrade") {
          await handlePartnerPlanCheckoutCompleted(session);
        } else {
          await handleTrialSubscriptionCheckoutCompleted(session);
        }
      } catch (error) {
        console.error("Failed to finalize subscription checkout:", error);
        return res.status(500).json({ message: "Webhook processing failed." });
      }
    } else {
      try {
        // The { status: { $ne: "paid" } } filter makes this an atomic
        // "transition once" — if Stripe redelivers this same event (it
        // retries on any non-2xx or timeout), the second call finds nothing
        // left to update, so the confirmation email never sends twice.
        const updated = await BookingPaymentLink.findOneAndUpdate(
          {
            $or: [
              ...(session.payment_link ? [{ stripePaymentLinkId: session.payment_link }] : []),
              { stripeCheckoutSessionId: session.id },
            ],
            status: { $ne: "paid" },
          },
          {
            status: "paid",
            paidAt: new Date(),
            stripeCheckoutSessionId: session.id,
          },
          { new: true },
        );

        if (updated) {
          // Push the payment status to HostPanel the instant Stripe confirms
          // it, instead of HostPanel only finding out whenever someone next
          // loads the Leads page (which polls this same data on a GET).
          // Best-effort — never blocks this webhook's response to Stripe.
          if (updated.paymentType !== "plan_subscription" && updated.leadId) {
            const hostPanelBaseUrl = String(
              process.env.HOST_PANEL_BE ||
                (process.env.NODE_ENV === "production" ? "https://host.wono.co" : "http://localhost:5006"),
            ).trim().replace(/\/+$/, "");
            axios
              .post(
                `${hostPanelBaseUrl}/api/master-panel/payment-webhook`,
                {
                  leadId: updated.leadId,
                  status: "paid",
                  amount: updated.amount,
                  currency: updated.currency,
                  transactionId: updated.stripeCheckoutSessionId || updated.stripePaymentLinkId,
                },
                {
                  headers: { "x-masterpanel-service-key": process.env.HOSTPANEL_SERVICE_API_KEY },
                  timeout: 8000,
                },
              )
              .catch((error) => {
                console.error(
                  "Could not push payment status to HostPanel:",
                  error?.response?.data?.message || error?.message || error,
                );
              });
          }

          const invoiceNumber = idGenerator("INV");
          const pdfBuffer = await generateInvoicePdf({
            invoiceNumber,
            paidAt: updated.paidAt.toLocaleDateString("en-IN", {
              year: "numeric",
              month: "long",
              day: "numeric",
            }),
            customerName: updated.leadName,
            customerEmail: updated.leadEmail,
            bookingId: updated.bookingId,
            registrationId: updated.registrationId,
            companyName: updated.companyName,
            productType: updated.productType,
            startDate: updated.startDate,
            endDate: updated.endDate,
            noOfPeople: updated.noOfPeople,
            description: updated.description || updated.productType,
            amount: updated.amount,
            currency: updated.currency,
            paymentReference: updated.stripePaymentLinkId,
          });

          const confirmationEmail =
            updated.paymentType === "plan_subscription"
              ? buildPlanSubscriptionConfirmationEmail({
                  customerName: updated.leadName,
                  companyName: updated.companyName,
                  planLabel: updated.productType,
                  amount: updated.amount,
                  currency: updated.currency,
                  paidAt: updated.paidAt,
                  invoiceNumber,
                  requestId: updated.bookingId,
                  paymentMethod: session.payment_method_types?.[0]
                    ? session.payment_method_types[0].replace(/^\w/, (c) =>
                        c.toUpperCase(),
                      )
                    : undefined,
                })
              : buildBookingPaymentReceivedEmail({
                  customerName: updated.leadName,
                  companyName: updated.companyName,
                  productType: updated.productType,
                  serviceType: updated.serviceType,
                  bookingId: updated.bookingId,
                  location: updated.location,
                  startDate: updated.startDate,
                  endDate: updated.endDate,
                  startTime: updated.startTime,
                  endTime: updated.endTime,
                  noOfPeople: updated.noOfPeople,
                  amount: updated.amount,
                  currency: updated.currency,
                  unitRate: updated.unitRate,
                  duration: updated.duration,
                  durationUnit: updated.durationUnit,
                  subtotalAmount: updated.subtotalAmount,
                  discountAmount: updated.discountAmount,
                  baseAmount: updated.baseAmount,
                  platformFeePercent: updated.platformFeePercent,
                  platformFeeAmount: updated.platformFeeAmount,
                  taxAmount: updated.taxAmount,
                  paidAt: updated.paidAt,
                  invoiceNumber,
                  transactionId: session.payment_intent || session.id,
                  paymentMethod: session.payment_method_types?.[0]
                    ? session.payment_method_types[0].replace(/^\w/, (c) =>
                        c.toUpperCase(),
                      )
                    : undefined,
                });

          await sendMail({
            to: updated.leadEmail,
            ...confirmationEmail,
            attachments: [
              {
                filename: `${invoiceNumber}.pdf`,
                content: pdfBuffer,
                contentType: "application/pdf",
              },
            ],
          });
        } else {
          // Not a booking/plan_subscription Payment Link (or a redelivery of
          // an already-paid one, in which case this is a safe no-op) — check
          // if it's a company-verification payment instead.
          const isKnownBookingLink = await BookingPaymentLink.exists({
            $or: [
              ...(session.payment_link ? [{ stripePaymentLinkId: session.payment_link }] : []),
              { stripeCheckoutSessionId: session.id },
            ],
          });
          if (!isKnownBookingLink && session.payment_link) {
            const isKnownPlanLink = await PlanPaymentLink.exists({
              stripePaymentLinkId: session.payment_link,
            });
            if (isKnownPlanLink) {
              try {
                await handlePlanPaymentWebhookEvent(session);
              } catch (error) {
                // Stripe must receive a non-2xx response when entitlement
                // activation fails. The PlanPaymentLink keeps
                // workspaceAppliedAt null, so Stripe's redelivery can retry
                // the workspace/module writes without charging again.
                console.error("Failed to apply paid host plan:", error);
                return res.status(500).json({
                  received: false,
                  message: "Plan payment received but activation is still pending.",
                });
              }
            } else {
              const isKnownVisaQuoteLink = await VisaQuotePaymentLink.exists({
                stripePaymentLinkId: session.payment_link,
              });
              if (isKnownVisaQuoteLink) {
                await handleVisaQuotePaymentWebhookEvent(session);
              } else {
                try {
                  await handleVerificationPaymentWebhookEvent(session);
                } catch (error) {
                  console.error("Failed to apply badge payment:", error);
                  // Paid but not applied: a non-2xx makes Stripe send it again.
                  return res.status(500).json({ received: false });
                }
              }
            }
          }
        }
      } catch (error) {
        console.error(
          "Failed to finalize booking payment / send confirmation:",
          error,
        );
      }
    }
  } else if (event.type === "invoice.paid" || event.type === "invoice.payment_succeeded") {
    try {
      await handleSubscriptionInvoicePaid(event.data.object);
    } catch (error) {
      console.error(`Failed to process subscription ${event.type}:`, error);
    }
  } else if (event.type === "customer.subscription.deleted") {
    try {
      const handledAsPartnerPlan = await handlePartnerPlanSubscriptionDeleted(event.data.object);
      if (!handledAsPartnerPlan) {
        await handleSubscriptionCanceled(event.data.object);
      }
    } catch (error) {
      console.error("Failed to process customer.subscription.deleted:", error);
      return res.status(500).json({ message: "Webhook processing failed." });
    }
  } else if (event.type === "invoice.payment_failed") {
    try {
      await handleSubscriptionPaymentFailed(event.data.object);
    } catch (error) {
      console.error("Failed to process invoice.payment_failed:", error);
    }
  } else if (event.type === "customer.subscription.updated") {
    try {
      await handleSubscriptionUpdated(event.data.object, event.data.previous_attributes || {});
    } catch (error) {
      console.error("Failed to process customer.subscription.updated:", error);
    }
  }

  res.json({ received: true });
};

module.exports = {
  bulkInsertPoc,
  getInviteStatuses,
  getCompanyMembers,
  getDefaultInviteAgreement,
  setDefaultInviteAgreement,
  removeDefaultInviteAgreement,
  getVerifyBusinessClicks,
  sendInviteEmail,
  updateHostUserAccountStatus,
  updateWorkspaceAccountStatus,
  updateMemberWorkspaceAccess,
  updateWorkspaceEnabledModules,
  updateWorkspaceVerticals,
  syncWorkspaceDepartmentModules,
  sendUpgradePaymentLinkEmail,
  sendUpgradeSuccessEmail,
  sendBookingPaymentLinkEmail,
  getBookingPaymentStatuses,
  getBookingReceipt,
  handleStripeWebhook,
  resolveHostPanelFrontendUrl,
};
