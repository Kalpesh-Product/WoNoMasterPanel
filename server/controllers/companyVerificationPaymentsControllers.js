const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
const axios = require("axios");
const VerificationPaymentLink = require("../models/VerificationPaymentLink");
const HostUser = require("../models/hostCompany/hostUser");
const { sendMail } = require("../config/nodemailerConfig");
const {
  LIVE_AUTOPAY_STATUSES,
  findAutopay,
  getAutopayInfo,
} = require("../services/verificationAutopayService");
const {
  buildVerificationPaymentEmail,
  buildVerificationConfirmationEmail,
} = require("../utils/emailTemplates");

// Mirrors D:\Nomads\backend\controllers\verificationControllers.js
// VERIFICATION_TIER_AMOUNTS_USD — keep both in sync if pricing changes.
// Only 1 month and 1 year can be purchased now. The 3m / 6m entries below
// (months + labels) stay only so existing verifications on those legacy
// plans still display and renew correctly.
const VERIFICATION_TIER_AMOUNTS_USD = { "1m": 10, "1y": 50 };
const VERIFICATION_TIER_MONTHS = { "1m": 1, "3m": 3, "6m": 6, "1y": 12 };
const VERIFICATION_TIER_LABELS = {
  "1m": "1 Month",
  "3m": "3 Months",
  "6m": "6 Months",
  "1y": "1 Year",
};

// initial = first-ever payment for this request; renewal = same tier as the
// currently active one; upgrade/downgrade = a different (longer/shorter) tier.
const computeChangeType = (priorTier, newTier) => {
  if (!priorTier) return "initial";
  if (priorTier === newTier) return "renewal";
  return VERIFICATION_TIER_MONTHS[newTier] > VERIFICATION_TIER_MONTHS[priorTier]
    ? "upgrade"
    : "downgrade";
};

// The first paid plan after the free 3 months is a renewal (not an
// up/downgrade from the free "3m" stretch, which is not a purchased tier).
const resolveChangeType = (request, tier) =>
  request.isFreePeriod ? "renewal" : computeChangeType(request.activeTier, tier);

// Mirrors D:\Nomads\backend\controllers\verificationControllers.js
// computeExtendedExpiry — used here only to PREVIEW the new plan's
// start/end dates in the payment-link email before the user has actually
// paid; the authoritative value is whatever Nomads computes for real in
// markVerificationRequestPaid once payment succeeds.
const computeProjectedPeriod = (currentExpiresAt, tier) => {
  const months = VERIFICATION_TIER_MONTHS[tier] || 1;
  const start =
    currentExpiresAt && new Date(currentExpiresAt) > new Date()
      ? new Date(currentExpiresAt)
      : new Date();
  const end = new Date(start);
  end.setMonth(end.getMonth() + months);
  return { start, end };
};

// Where Stripe sends the host after a successful payment - HostPanel's
// payment result page. HOST_PANEL_RETURN_BASE_URL overrides the environment
// default so a local HostPanel can be tested against a server running with
// NODE_ENV=production (otherwise it would redirect to the deployed site).
const resolveHostPanelFrontendUrl = () => {
  if (process.env.HOST_PANEL_RETURN_BASE_URL) {
    return String(process.env.HOST_PANEL_RETURN_BASE_URL).replace(/\/+$/, "");
  }
  const base =
    process.env.NODE_ENV === "production"
      ? process.env.HOST_PANEL_FRONTEND_URL || "https://hostpanel.wono.co"
      : process.env.HOST_PANEL_FRONTEND_URL_DEV ||
        process.env.HOST_PANEL_FRONTEND_URL_LOCAL ||
        "http://localhost:3006";
  return String(base).replace(/\/+$/, "");
};

const NOMADS_BASE_URL = String(
  process.env.NOMADS_BASE_URL || "http://localhost:3000/api",
).replace(/\/+$/, "");

const nomadsAdminClient = axios.create({
  baseURL: `${NOMADS_BASE_URL}/admin/verification-requests`,
  headers: { "x-admin-api-key": process.env.NOMADS_ADMIN_API_KEY },
  timeout: 15000,
});

const fetchVerificationRequest = async (nomadsRequestId) =>
  (await nomadsAdminClient.get(`/${nomadsRequestId}`)).data.data;

// The company's request, once staff have approved it. Throws with a status the
// caller can answer with.
const findApprovedRequest = async (companyId) => {
  const { data } = await nomadsAdminClient.get("/", { params: { companyId } });
  const request = data?.data?.[0];
  if (!request) {
    throw Object.assign(new Error("No verification request found for this company"), { status: 404 });
  }
  if (request.status !== "approved") {
    throw Object.assign(new Error("Your verification request hasn't been approved yet."), { status: 400 });
  }
  return request;
};

// Shared by the HTTP route (admin send/resend/change-plan), the renewal
// cron, and the internal self-serve endpoint the Nomads backend calls.
const createAndSendVerificationPaymentLink = async ({ nomadsRequestId, tier }) => {
  const request = await fetchVerificationRequest(nomadsRequestId);

  // Paying by hand on top of auto-pay would charge the host twice.
  const autopay = await findAutopay(nomadsRequestId);
  if (LIVE_AUTOPAY_STATUSES.includes(autopay?.status)) {
    throw Object.assign(
      new Error("Auto-pay is on for this badge, so there is nothing to pay by hand."),
      { status: 409 },
    );
  }

  const amount = VERIFICATION_TIER_AMOUNTS_USD[tier];
  if (!amount) throw new Error("Invalid tier");

  const changeType = resolveChangeType(request, tier);
  const isRenewal = changeType !== "initial";
  const { start: projectedStart, end: projectedEnd } = computeProjectedPeriod(
    request.verificationExpiresAt,
    tier,
  );

  const paymentLink = await stripe.paymentLinks.create({
    line_items: [
      {
        price_data: {
          currency: "usd",
          unit_amount: Math.round(amount * 100),
          product_data: {
            name: `${isRenewal ? "Verification Renewal" : "Business Verification"} — ${VERIFICATION_TIER_LABELS[tier]} (${request.companyName})`,
          },
        },
        quantity: 1,
      },
    ],
    // So paying this link produces a real Stripe Invoice (PDF + hosted page)
    // we can attach to the confirmation email and show in payment history,
    // instead of only a bare Checkout Session/Charge.
    invoice_creation: { enabled: true },
    after_completion: {
      type: "redirect",
      redirect: {
        url: `${resolveHostPanelFrontendUrl()}/key-apps/verify-business/payment-result`,
      },
    },
  });

  // Same email the request was submitted with, prefilled on Stripe's
  // checkout page so the invoice goes to the address the host gave us.
  const checkoutUrl = `${paymentLink.url}?prefilled_email=${encodeURIComponent(request.email)}`;

  await VerificationPaymentLink.create({
    nomadsRequestId,
    companyId: request.companyId,
    companyName: request.companyName,
    leadName: request.fullName,
    leadEmail: request.email,
    tier,
    previousTier: request.activeTier || null,
    isRenewal,
    changeType,
    amount,
    currency: "usd",
    stripePaymentLinkId: paymentLink.id,
    stripePaymentLinkUrl: paymentLink.url,
  });

  await sendMail({
    to: request.email,
    ...buildVerificationPaymentEmail({
      customerName: request.fullName,
      companyName: request.companyName,
      tierLabel: VERIFICATION_TIER_LABELS[tier],
      paymentLinkUrl: checkoutUrl,
      amount,
      changeType,
      projectedStart,
      projectedEnd,
    }),
  });

  return { paymentLinkUrl: checkoutUrl };
};

// POST /api/company-verification-leads/:id/send-payment-link
const sendVerificationPaymentLink = async (req, res) => {
  try {
    const { id } = req.params;
    const { tier } = req.body || {};
    if (!["1m", "1y"].includes(tier)) {
      return res
        .status(400)
        .json({ message: "tier must be one of 1m, 1y" });
    }
    const result = await createAndSendVerificationPaymentLink({
      nomadsRequestId: id,
      tier,
    });
    return res
      .status(200)
      .json({ message: "Payment link email sent successfully", ...result });
  } catch (error) {
    const status = error.status || error.response?.status || 500;
    return res
      .status(status)
      .json({ message: error.response?.data?.message || error.message });
  }
};

// POST /api/internal/verification-payments/:nomadsRequestId/create-link
// Called by the Nomads backend (server-to-server, verifyNomadsServiceKey) for
// self-serve renew/change-plan initiated by the business owner themselves.
const createVerificationPaymentLinkInternal = async (req, res) => {
  try {
    const { nomadsRequestId } = req.params;
    const { tier } = req.body || {};
    if (!["1m", "1y"].includes(tier)) {
      return res
        .status(400)
        .json({ message: "tier must be one of 1m, 1y" });
    }
    const result = await createAndSendVerificationPaymentLink({
      nomadsRequestId,
      tier,
    });
    return res.status(200).json(result);
  } catch (error) {
    console.error("createVerificationPaymentLinkInternal failed:", error);
    return res
      .status(error.status || 500)
      .json({ message: error.message || "Failed to create payment link" });
  }
};

// POST /api/hostpanel/verification-requests — a host submits their business
// for verification from HostPanel's Verify Business form. This only creates
// (or reopens, if previously rejected) the request as "pending" in Nomads —
// staff review it in Company Verification Leads, and payment only opens up
// once it's approved (see payHostPanelVerification below).
// Body: { companyId, companyName, businessName, verticalsSnapshot, fullName,
//         email, mobile, role, country, industry, registeredCompanyName,
//         companyCountry, companyState, companyCity, continent, websiteUrl,
//         requestedTier, proofDocuments: [{ label, url, id }] }
const submitHostPanelVerificationRequest = async (req, res) => {
  try {
    const { data } = await nomadsAdminClient.post("/", req.body);
    return res.status(200).json(data);
  } catch (error) {
    const status = error.response?.status || 500;
    return res
      .status(status)
      .json({ message: error.response?.data?.message || error.message });
  }
};

// POST /api/hostpanel/verification-requests/pay — once staff have approved
// the request, the host picks a plan and pays. Also the entry point for
// renew / change plan on an already-verified company (no re-review needed).
// Body: { companyId, requestedTier }
const payHostPanelVerification = async (req, res) => {
  try {
    const { companyId, requestedTier } = req.body || {};
    if (!companyId) {
      return res.status(400).json({ message: "companyId is required" });
    }
    if (!["1m", "1y"].includes(requestedTier)) {
      return res
        .status(400)
        .json({ message: "requestedTier must be one of 1m, 1y" });
    }

    const request = await findApprovedRequest(companyId);
    const result = await createAndSendVerificationPaymentLink({
      nomadsRequestId: request._id,
      tier: requestedTier,
    });
    return res.status(200).json(result);
  } catch (error) {
    const status = error.status || error.response?.status || 500;
    return res
      .status(status)
      .json({ message: error.response?.data?.message || error.message });
  }
};

// GET /api/hostpanel/verification-requests?companyId= — so HostPanel's own
// "Verify Business" module can show current status (not verified / awaiting
// payment / verified until <date>) before deciding which action button to
// show. Returns the single request for this companyId, or null if none.
const getHostPanelVerificationStatus = async (req, res) => {
  try {
    const { companyId } = req.query;
    if (!companyId) {
      return res.status(400).json({ message: "companyId is required" });
    }
    const { data } = await nomadsAdminClient.get("/", {
      params: { companyId },
    });
    const request = data?.data?.[0];
    return res.status(200).json({
      data: request ? { ...request, autopay: await getAutopayInfo(request) } : null,
    });
  } catch (error) {
    const status = error.response?.status || 500;
    return res
      .status(status)
      .json({ message: error.response?.data?.message || error.message });
  }
};

// PATCH /api/hostpanel/verification-requests/badge-visibility
// Body: { businessId, hidden } — display-only toggle for one listing,
// forwarded straight through to Nomads' admin endpoint.
const updateHostPanelBadgeVisibility = async (req, res) => {
  try {
    const { businessId, hidden } = req.body || {};
    if (!businessId) {
      return res.status(400).json({ message: "businessId is required" });
    }
    const { data } = await nomadsAdminClient.patch("/badge-visibility", {
      businessId,
      hidden: Boolean(hidden),
    });
    return res.status(200).json(data);
  } catch (error) {
    const status = error.response?.status || 500;
    return res
      .status(status)
      .json({ message: error.response?.data?.message || error.message });
  }
};

// GET /api/company-verification-leads/:id/history — every payment attempt
// (initial, renewals, upgrades/downgrades) for one verification request.
const getVerificationLeadHistory = async (req, res) => {
  const rows = await VerificationPaymentLink.find({
    nomadsRequestId: req.params.id,
  })
    .sort({ createdAt: -1 })
    .lean();
  return res.status(200).json({ data: rows });
};

// GET /api/company-verification-leads/payment-history — every successfully
// paid attempt across all requests, for the Master Panel stats dashboard.
const getVerificationPaymentHistory = async (req, res) => {
  const rows = await VerificationPaymentLink.find({ status: "paid" })
    .sort({ createdAt: -1 })
    .lean();
  return res.status(200).json({ data: rows });
};

// Called from hostUserControllers.handleStripeWebhook when the paid Payment
// Link isn't a BookingPaymentLink. Not an HTTP handler.
const handleVerificationPaymentWebhookEvent = async (session) => {
  // The { status: { $ne: "paid" } } filter makes this an atomic "transition
  // once" — if Stripe redelivers this event, the second call finds nothing
  // left to update.
  const updated = await VerificationPaymentLink.findOneAndUpdate(
    { stripePaymentLinkId: session.payment_link, status: { $ne: "paid" } },
    { status: "paid", paidAt: new Date(), stripeCheckoutSessionId: session.id },
    { new: true },
  );
  // Whether or not this call performed the transition, look the record up —
  // a redelivery must still retry the Nomads sync + email if it failed
  // last time (nomadsSyncedAt still null).
  const link =
    updated ||
    (await VerificationPaymentLink.findOne({
      stripePaymentLinkId: session.payment_link,
    }));
  if (!link) return;

  // Stripe created a real Invoice for this Checkout Session (invoice_creation
  // was enabled on the Payment Link) — fetch it so its PDF/hosted page can be
  // attached/linked in the confirmation email and shown in payment history.
  let invoice = null;
  if (session.invoice && !link.nomadsSyncedAt) {
    try {
      invoice = await stripe.invoices.retrieve(session.invoice);
    } catch (error) {
      console.error(
        "Failed to retrieve Stripe invoice for verification payment:",
        error.message,
      );
      // Non-fatal — the confirmation email still sends without an invoice link.
    }
  }
  await finalizeVerificationPayment(link, { paymentReference: session.id, invoice });
};

// Extends the badge in Nomads for a payment Stripe has taken, then emails the
// invoice — once per payment, however often it is called. Shared by a payment
// made by hand and an auto-pay charge. Throws when Nomads can't be reached:
// nomadsSyncedAt stays null and the webhook asks Stripe to send the event again.
const finalizeVerificationPayment = async (link, { paymentReference, invoice, minExpiresAt }) => {
  if (link.nomadsSyncedAt) return;

  const { data } = await nomadsAdminClient.post(
    `/${link.nomadsRequestId}/mark-paid`,
    {
      tier: link.tier,
      amountUsd: link.amount,
      paidAt: link.paidAt,
      paymentReference,
      minExpiresAt,
    },
  );
  const verificationExpiresAt = data?.data?.verificationExpiresAt;
  const stripeInvoiceId = invoice?.id || null;
  const invoicePdfUrl = invoice?.invoice_pdf || null;
  const hostedInvoiceUrl = invoice?.hosted_invoice_url || null;

  const claimed = await VerificationPaymentLink.findOneAndUpdate(
    { _id: link._id, nomadsSyncedAt: null },
    {
      nomadsSyncedAt: new Date(),
      verificationExpiresAt,
      stripeInvoiceId,
      invoicePdfUrl,
      hostedInvoiceUrl,
    },
    { new: true },
  );
  if (!claimed) return; // a concurrent/duplicate delivery already sent the email

  // "Become a Host" nudge — only on the very first verification payment for
  // this business, and only when they don't already have a HostPanel
  // account. Lazily required to avoid a circular require: hostUserControllers.js
  // itself requires this file (for handleVerificationPaymentWebhookEvent), so
  // requiring it back at module-top-level here would see a half-populated
  // module.exports at load time.
  let becomeHostUrl;
  if (claimed.changeType === "initial") {
    try {
      const existingHostUser = await HostUser.findOne({
        email: { $regex: `^${claimed.leadEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
      }).lean();
      const alreadyAHost = ["registered", "joined"].includes(
        existingHostUser?.inviteStatus,
      );
      if (!alreadyAHost) {
        const { createHostInvite } = require("./hostUserControllers");
        const { inviteLink } = await createHostInvite({
          email: claimed.leadEmail,
          name: claimed.leadName,
          fullName: claimed.leadName,
          companyName: claimed.companyName,
          source: "nomads-verification",
          nomadsCompanyId: claimed.companyId,
        });
        becomeHostUrl = inviteLink;
      }
    } catch (error) {
      console.error(
        "Failed to send Become-a-Host invite after verification payment:",
        error.message,
      );
      // Non-fatal — the verification confirmation email below still sends.
    }
  }

  await sendMail({
    to: claimed.leadEmail,
    ...buildVerificationConfirmationEmail({
      customerName: claimed.leadName,
      companyName: claimed.companyName,
      tierLabel: VERIFICATION_TIER_LABELS[claimed.tier],
      amount: claimed.amount,
      paidAt: claimed.paidAt,
      verificationExpiresAt: claimed.verificationExpiresAt,
      changeType: claimed.changeType,
      becomeHostUrl,
      // Stripe's hosted page for a paid invoice shows a proper receipt
      // (invoice #, payment method, Download invoice + Download receipt) —
      // nicer to land on than the bare PDF, which is still attached below.
      invoiceUrl: claimed.hostedInvoiceUrl || claimed.invoicePdfUrl,
    }),
    // Streams the PDF straight from Stripe's own hosted URL — nodemailer
    // fetches whatever `path` points to, no local generation involved.
    attachments: claimed.invoicePdfUrl
      ? [
          {
            filename: `invoice-${VERIFICATION_TIER_LABELS[claimed.tier]?.replace(/\s+/g, "-") || claimed.tier}.pdf`,
            path: claimed.invoicePdfUrl,
            contentType: "application/pdf",
          },
        ]
      : undefined,
  });
};

module.exports = {
  VERIFICATION_TIER_AMOUNTS_USD,
  VERIFICATION_TIER_LABELS,
  resolveChangeType,
  resolveHostPanelFrontendUrl,
  findApprovedRequest,
  fetchVerificationRequest,
  finalizeVerificationPayment,
  sendVerificationPaymentLink,
  createVerificationPaymentLinkInternal,
  submitHostPanelVerificationRequest,
  payHostPanelVerification,
  getHostPanelVerificationStatus,
  updateHostPanelBadgeVisibility,
  getVerificationLeadHistory,
  getVerificationPaymentHistory,
  createAndSendVerificationPaymentLink,
  handleVerificationPaymentWebhookEvent,
};
