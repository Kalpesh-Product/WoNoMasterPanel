const emailTemplates = (email, name, password) => {
  const userMailOptions = {
    from: process.env.EMAIL_USER,
    to: email,
    subject: "Welcome to WONO!",
    html: renderNotificationEmail({
      heroTitle: "Welcome to WONO!",
      heroSubtitle: "Your account has been created successfully.",
      greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${name},</p>
        <p class="email-text" style="margin:0;">Thank you for registering with WONO. We'll be in touch within 24 hours.</p>
      `,
      detailsTitle: "Your Login Details",
      detailRows: [
        ["Email", email],
        ["Password", password],
      ],
      noteHtml:
        "For your security, we recommend changing your password after your first login.",
    }),
  };

  return userMailOptions;
};

function toDMY(isoDateOnly) {
  if (!isoDateOnly) return "-";
  const [yyyy, mm, dd] = isoDateOnly.split("-");
  if (!yyyy || !mm || !dd) return "-";
  return `${dd}-${mm}-${yyyy}`;
}

function referenceDateStamp(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value || "";
  return `${get("year")}${get("month")}${get("day")}`;
}

function formatSubmittedOn(date = new Date()) {
  const tz = "Asia/Kolkata";
  const submittedDate = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
  const submittedTime = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
  return { submittedDate, submittedTime };
}

function formatLongDate(dateInput) {
  if (!dateInput) return "-";
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

const EMAIL_LOGO_URL = "https://www.wono.co/email-logo-wono.svg";
const EMAIL_LOGO_DARK_URL = "https://www.wono.co/email-logo-wono-dark.svg";

/**
 * Shared shell for all WONO transactional emails: logo header, blue/white
 * checkmark hero, dark-mode-aware styling, contact band, and footer.
 * Only the hero copy and the sections you actually pass in vary per email
 * type — everything else (top logo bar and bottom footer) stays identical
 * across templates. Mirrors backend/utils/emailTemplates.js in the Nomads
 * repo — keep both in sync when the shell changes.
 *
 * Every base (light-mode) color is set inline, not just via CSS class —
 * Gmail and several other clients strip <style> blocks in parts of their
 * rendering pipeline, so class-only colors can silently disappear. The
 * @media (prefers-color-scheme: dark) block layers dark-mode overrides on
 * top for clients that support it; clients that don't just keep the inline
 * light-mode colors, which is the correct fallback.
 */
function renderNotificationEmail({
  heroTitle,
  heroSubtitle,
  greetingHtml,
  referenceLabel,
  referenceValue,
  detailsTitle = "Your Details",
  detailRows = [],
  secondaryDetailsTitle,
  secondaryDetailRows = [],
  otpCode,
  totalPayable,
  ctaButton,
  whatNextTitle = "What Happens Next?",
  whatNextItems = [],
  whatNextNumbered = false,
  noteTitle,
  noteHtml,
  signOffHtml,
  bodyHtml,
}) {
  const detailRowsHtml = detailRows
    .map(
      ([label, value], index) => `
      <tr>
        <td class="email-label${index > 0 ? " email-divider" : ""}" style="padding:9px 0;width:45%;color:#8a93a3;${index > 0 ? "border-top:1px solid #eef2f8;" : ""}">${label}</td>
        <td class="email-value${index > 0 ? " email-divider" : ""}" style="padding:9px 0;font-weight:500;text-align:right;color:#16233b;${index > 0 ? "border-top:1px solid #eef2f8;" : ""}">${value}</td>
      </tr>`,
    )
    .join("");
  const secondaryDetailRowsHtml = secondaryDetailRows
    .map(
      ([label, value], index) => `
      <tr>
        <td class="email-label${index > 0 ? " email-divider" : ""}" style="padding:9px 0;width:45%;color:#8a93a3;${index > 0 ? "border-top:1px solid #eef2f8;" : ""}">${label}</td>
        <td class="email-value${index > 0 ? " email-divider" : ""}" style="padding:9px 0;font-weight:500;text-align:right;color:#16233b;${index > 0 ? "border-top:1px solid #eef2f8;" : ""}">${value}</td>
      </tr>`,
    )
    .join("");

  const whatNextHtml = whatNextItems
    .map(
      (item, index) => `
      <tr>
        <td style="padding:6px 0;width:26px;vertical-align:top;">
          <span class="email-badge" style="display:inline-block;width:18px;height:18px;line-height:18px;border-radius:50%;font-size:11px;text-align:center;background-color:#e5f4fd;color:#0BA9EF;">${whatNextNumbered ? index + 1 : "&#10003;"}</span>
        </td>
        <td style="padding:6px 0;">${item}</td>
      </tr>`,
    )
    .join("");

  const referenceBadgeHtml =
    referenceLabel && referenceValue
      ? `
            <tr>
              <td style="padding:20px 32px 0;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;background-color:#f3f9fe;border-color:#dceafb;">
                  <tr>
                    <td class="email-badge" style="padding:14px 18px 0;font-size:11px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase;background:none;color:#0BA9EF;">${referenceLabel}</td>
                  </tr>
                  <tr>
                    <td class="email-heading" style="padding:2px 18px 14px;font-size:16px;font-weight:700;color:#123a75;">${referenceValue}</td>
                  </tr>
                </table>
              </td>
            </tr>`
      : "";

  const otpCodeHtml = otpCode
    ? `
            <tr>
              <td style="padding:24px 32px 0;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;background-color:#f3f9fe;border-color:#dceafb;">
                  <tr>
                    <td style="padding:18px 24px;text-align:center;">
                      <p class="email-subtext" style="margin:0 0 10px;font-size:11px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase;color:#55617a;">Your Verification Code</p>
                      <p class="email-heading" style="margin:0 0 10px;font-size:32px;font-weight:700;letter-spacing:10px;color:#123a75;">${otpCode.code}</p>
                      <p class="email-subtext" style="margin:0;font-size:12px;color:#55617a;">Expires in ${otpCode.expiryMinutes} minutes</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>`
    : "";

  const totalPayableHtml = totalPayable
    ? `
            <tr>
              <td style="padding:24px 32px 0;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;background-color:#f3f9fe;border-color:#dceafb;">
                  <tr>
                    <td style="padding:18px 24px;text-align:center;">
                      <p class="email-subtext" style="margin:0 0 10px;font-size:11px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase;color:#55617a;">${totalPayable.label || "Total Payable"}</p>
                      <p class="email-heading" style="margin:0;font-size:28px;font-weight:700;color:#123a75;">${totalPayable.value}</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>`
    : "";

  const ctaButtonHtml = ctaButton
    ? `
            <tr>
              <td style="padding:28px 32px 4px;text-align:center;">
                <a href="${ctaButton.href}" style="display:inline-block;background:#0BA9EF;color:#ffffff;font-weight:600;font-size:14px;text-decoration:none;padding:13px 32px;border-radius:8px;">${ctaButton.label}</a>
                ${
                  ctaButton.caption
                    ? `<p class="email-subtext" style="margin:12px 0 0;font-size:12px;color:#55617a;">${ctaButton.caption}</p>`
                    : ""
                }
              </td>
            </tr>`
    : "";

  const noteBlockHtml = noteHtml
    ? `
            <tr>
              <td style="padding:28px 32px 4px;">
                ${
                  noteTitle
                    ? `<p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;">${noteTitle}</p>`
                    : ""
                }
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;background-color:#f3f9fe;border-color:#dceafb;">
                  <tr>
                    <td class="email-subtext" style="padding:14px 18px;font-size:12px;line-height:1.6;color:#55617a;">${noteHtml}</td>
                  </tr>
                </table>
              </td>
            </tr>`
    : "";

  const signOffHtmlBlock = signOffHtml
    ? `<p class="email-subtext" style="margin:14px 0 0;font-size:13px;color:#55617a;">${signOffHtml}</p>`
    : "";

  return `
      <!doctype html>
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <meta name="color-scheme" content="light dark" />
          <meta name="supported-color-schemes" content="light dark" />
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap');
            body { margin:0; padding:0; }
            .email-bg { background-color:#eef4fb; }
            .email-card { background-color:#ffffff; border-color:#dce7f5; }
            .email-hero-bg { background-color:#f3f9fe; }
            .email-detail-bg { background-color:#f3f9fe; border-color:#dceafb; }
            .email-heading { color:#123a75; }
            .email-text { color:#344054; }
            .email-subtext { color:#55617a; }
            .email-label { color:#8a93a3; }
            .email-value { color:#16233b; }
            .email-divider { border-top:1px solid #eef2f8; }
            .email-badge { background-color:#e5f4fd; color:#0BA9EF; }
            .email-footer-bg { background-color:#1d5fa8; }
            .email-footer-text { color:#cfe3fb; }
            .email-footer-link { color:#eaf4ff; }
            .email-header-bg { background-color:#ffffff; }
            .email-tagline { color:#1f2733; }
            .email-tagline-accent { color:#0BA9EF; }
            .logo-light { display:inline-block; }
            .logo-dark { display:none; }
            @media (prefers-color-scheme: dark) {
              .email-bg { background-color:#0b1220 !important; }
              .email-card { background-color:#111a2b !important; border-color:#1f2c46 !important; }
              .email-hero-bg { background-color:#0f1c33 !important; }
              .email-detail-bg { background-color:#0f1c33 !important; border-color:#1f3a63 !important; }
              .email-heading { color:#ffffff !important; }
              .email-text { color:#d7deea !important; }
              .email-subtext { color:#a9b6cc !important; }
              .email-label { color:#8493ad !important; }
              .email-value { color:#f1f5fb !important; }
              .email-divider { border-top:1px solid #22314d !important; }
              .email-badge { background-color:#12314f !important; color:#5fc4ff !important; }
              .email-footer-bg { background-color:#0c2b57 !important; }
              .email-footer-text { color:#a9c6ee !important; }
              .email-footer-link { color:#7db6f5 !important; }
              .email-header-bg { background-color:#111a2b !important; }
              .email-tagline { color:#d7deea !important; }
              .email-tagline-accent { color:#5fc4ff !important; }
              .logo-light { display:none !important; }
              .logo-dark { display:inline-block !important; }
            }
          </style>
        </head>
        <body class="email-bg" style="margin:0;padding:32px 16px;font-family:'Poppins',Arial,sans-serif;background-color:#eef4fb;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-card" style="max-width:580px;margin:0 auto;border-radius:14px;overflow:hidden;border-width:1px;border-style:solid;font-family:'Poppins',Arial,sans-serif;background-color:#ffffff;border-color:#dce7f5;">
            <tr>
              <td style="background:linear-gradient(90deg,#0BA9EF,#1e40af);height:5px;line-height:5px;font-size:0;">&nbsp;</td>
            </tr>
            <tr>
              <td class="email-header-bg" style="background:#ffffff;padding:26px 32px;text-align:center;border-bottom:1px solid #eef2f8;">
                <img src="${EMAIL_LOGO_URL}" alt="WONO" width="140" height="40" class="logo-light" style="display:block;margin:0 auto;border:0;outline:none;text-decoration:none;height:40px;width:140px;" />
                <img src="${EMAIL_LOGO_DARK_URL}" alt="WONO" width="140" height="40" class="logo-dark" style="display:none;margin:0 auto;border:0;outline:none;text-decoration:none;height:40px;width:140px;" />
                <p class="email-tagline" style="margin:8px 0 0;font-size:12px;font-weight:500;letter-spacing:0.2px;color:#1f2733;">
                  <span class="email-tagline">W</span><span class="email-tagline-accent">o</span><span class="email-tagline">rld of N</span><span class="email-tagline-accent">o</span><span class="email-tagline">mads</span>
                </p>
              </td>
            </tr>
            <tr>
              <td class="email-hero-bg" style="padding:40px 32px 28px;text-align:center;background-color:#f3f9fe;">
                <div style="width:60px;height:60px;line-height:60px;border-radius:50%;background:#0BA9EF;margin:0 auto 18px;">
                  <span style="font-size:28px;color:#ffffff;">&#10003;</span>
                </div>
                <h1 class="email-heading" style="margin:0 0 8px;font-size:22px;font-weight:700;color:#123a75;">${heroTitle}</h1>
                <p class="email-subtext" style="margin:0;font-size:14px;color:#55617a;">${heroSubtitle}</p>
              </td>
            </tr>
            <tr>
              <td class="email-text" style="padding:28px 32px 0;font-size:14px;line-height:1.6;color:#344054;">
                ${greetingHtml}
              </td>
            </tr>${bodyHtml || ""}${referenceBadgeHtml}${otpCodeHtml}
            ${
              detailRows.length
                ? `<tr>
              <td style="padding:28px 32px 4px;">
                <p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;">${detailsTitle}</p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-text" style="font-size:14px;color:#344054;">
                  ${detailRowsHtml}
                </table>
              </td>
            </tr>`
                : ""
            }${
              secondaryDetailRows.length
                ? `<tr>
              <td style="padding:28px 32px 4px;">
                <p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;">${secondaryDetailsTitle || "Payment Breakdown"}</p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-text" style="font-size:14px;color:#344054;">
                  ${secondaryDetailRowsHtml}
                </table>
              </td>
            </tr>`
                : ""
            }${totalPayableHtml}${ctaButtonHtml}
            ${
              whatNextItems.length
                ? `<tr>
              <td style="padding:28px 32px 4px;">
                <p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.5px;color:#0BA9EF;text-transform:uppercase;">${whatNextTitle}</p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-text" style="font-size:14px;color:#344054;">
                  ${whatNextHtml}
                </table>
              </td>
            </tr>`
                : ""
            }${noteBlockHtml}
            <tr>
              <td style="padding:28px 32px 32px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-detail-bg" style="border-radius:10px;border-width:1px;border-style:solid;background-color:#f3f9fe;border-color:#dceafb;">
                  <tr>
                    <td style="padding:18px 24px;text-align:center;">
                      <p class="email-subtext" style="margin:0 0 6px;font-size:13px;color:#55617a;">Need Immediate Assistance?</p>
                      <p style="margin:0;font-size:14px;">
                        <a href="mailto:response@wono.co" style="color:#0BA9EF;text-decoration:none;font-weight:600;">response@wono.co</a>
                        &nbsp;|&nbsp;
                        <a href="https://www.wono.co" style="color:#0BA9EF;text-decoration:none;font-weight:600;">www.wono.co</a>
                      </p>
                      ${signOffHtmlBlock}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="email-footer-bg" style="background-color:#1d5fa8;padding:22px 32px;text-align:center;">
                <p class="email-footer-text" style="margin:0 0 6px;font-size:11px;color:#cfe3fb;">&copy; Copyright 2026-27 All Rights Reserved.<br/>WONOCO PRIVATE LIMITED - SINGAPORE.</p>
                <p style="margin:0;font-size:11px;">
                  <a href="https://www.wono.co/privacy" class="email-footer-link" style="color:#eaf4ff !important;text-decoration:underline;">Privacy Policy</a>
                  &nbsp;|&nbsp;
                  <a href="https://www.wono.co/terms-and-conditions" class="email-footer-link" style="color:#eaf4ff !important;text-decoration:underline;">Terms &amp; Conditions</a>
                </p>
              </td>
            </tr>
          </table>
        </body>
      </html>
      `;
}

// Company-verification payment emails (Company Verification Leads page).
// Mirror buildPlanSubscriptionPaymentEmail / buildPlanSubscriptionConfirmationEmail
// in hostUserControllers.js — same shell, copy adapted for a verification
// badge instead of a plan subscription.

const VERIFICATION_CHANGE_TYPE_COPY = {
  initial: {
    subject: "Complete Your Verification Payment",
    heroTitle: "Complete Your Payment",
    heroLead: "Activate Your",
    bodyLead: "Your business verification request for",
    bodyTrail: "has been approved and is ready for payment.",
  },
  renewal: {
    subject: "Renew Your Verification Badge",
    heroTitle: "Renew Your Verification Badge",
    heroLead: "Keep Your",
    bodyLead: "Your business verification badge for",
    bodyTrail: "is expiring soon.",
  },
  upgrade: {
    subject: "Change Your Verification Plan",
    heroTitle: "Change Your Verification Plan",
    heroLead: "Upgrade Your",
    bodyLead: "You're switching plans for",
    bodyTrail: "— complete payment to apply the new plan.",
  },
  downgrade: {
    subject: "Change Your Verification Plan",
    heroTitle: "Change Your Verification Plan",
    heroLead: "Change Your",
    bodyLead: "You're switching plans for",
    bodyTrail: "— complete payment to apply the new plan.",
  },
};

const buildVerificationPaymentEmail = ({
  customerName,
  companyName,
  tierLabel,
  paymentLinkUrl,
  amount,
  changeType = "initial",
  projectedStart,
  projectedEnd,
}) => {
  const copy = VERIFICATION_CHANGE_TYPE_COPY[changeType] || VERIFICATION_CHANGE_TYPE_COPY.initial;
  // For a renewal/change-plan started before the current plan has expired,
  // the new one starts only once the current one runs out — spelling that
  // out here so paying early never reads as "losing" the time already paid
  // for.
  const periodNote =
    changeType !== "initial" && projectedStart && projectedEnd
      ? [
          [
            "Plan Starts",
            new Date(projectedStart) > new Date()
              ? `${formatLongDate(projectedStart)} (after your current plan ends)`
              : formatLongDate(projectedStart),
          ],
          ["Plan Ends", formatLongDate(projectedEnd)],
        ]
      : [];
  return {
    subject: copy.subject,
    html: renderNotificationEmail({
      heroTitle: copy.heroTitle,
      heroSubtitle: `<span style="font-weight:700;color:#123a75;">${copy.heroLead} Verified Badge — ${tierLabel}</span><br/>${copy.bodyTrail}`,
      greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">${copy.bodyLead} <b class="email-heading">${companyName}</b> ${copy.bodyTrail}</p>
      `,
      detailsTitle: "Payment Summary",
      detailRows: [
        ["Company", companyName],
        ["Plan", tierLabel],
        ["Amount Due", `$${Number(amount).toFixed(2)} USD`],
        ...periodNote,
      ],
      ctaButton: { href: paymentLinkUrl, label: "Complete Payment" },
    }),
  };
};

// Optional second CTA block appended via bodyHtml — renderNotificationEmail's
// own ctaButton only supports one button, so a second link (either a
// Renew/Change-Plan pair or a single Become-a-Host nudge) is built as raw
// table markup and passed through bodyHtml instead.
const buildTwoCtaBodyHtml = (buttons) => `
  <tr><td style="padding:24px 32px 4px;text-align:center;">
    ${buttons
      .map(
        (btn, index) => `<a href="${btn.href}" style="display:inline-block;background:${index === 0 ? "#0BA9EF" : "#ffffff"};color:${index === 0 ? "#ffffff" : "#0BA9EF"};font-weight:600;font-size:14px;text-decoration:none;padding:13px 28px;border-radius:8px;border:1px solid #0BA9EF;margin:0 6px 8px;">${btn.label}</a>`,
      )
      .join("")}
  </td></tr>`;

const buildVerificationConfirmationEmail = ({
  customerName,
  companyName,
  tierLabel,
  amount,
  paidAt,
  verificationExpiresAt,
  changeType = "initial",
  becomeHostUrl,
  invoiceUrl,
}) => ({
  subject: "Verification Payment Successful!",
  html: renderNotificationEmail({
    heroTitle: "Payment Successful!",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">Your ${companyName} Verified Badge Is ${changeType === "initial" ? "Active" : "Updated"}</span>`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">We've received your payment. Your blue verification badge for <b class="email-heading">${companyName}</b> is now live on all your listings.${changeType !== "initial" ? " Any time remaining on your previous plan has been carried over — nothing is lost." : ""}${invoiceUrl ? " Your invoice is attached to this email." : ""}</p>
      `,
    detailsTitle: "Payment Summary",
    detailRows: [
      ["Company", companyName],
      ["Plan", tierLabel],
      [
        "Amount Paid",
        new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: "USD",
        }).format(amount || 0),
      ],
      ["Payment Date", formatLongDate(paidAt || new Date())],
      ["Start Date", formatLongDate(paidAt || new Date())],
      ["Valid Until", formatLongDate(verificationExpiresAt)],
    ],
    ctaButton: invoiceUrl
      ? { href: invoiceUrl, label: "View Invoice" }
      : undefined,
    bodyHtml: becomeHostUrl
      ? buildTwoCtaBodyHtml([
          { href: becomeHostUrl, label: "Become a Host — Sign Up Free" },
        ])
      : undefined,
  }),
});

// Sent by the renewal-reminder cron, 5 days before verificationExpiresAt.
// Unlike buildVerificationPaymentEmail, this can't link straight to a Stripe
// Payment Link — the tier hasn't been chosen yet, since the owner might
// renew the same plan or change it. Both CTAs land on the self-serve
// "Verification" tab (Part C.1) instead, which creates the actual link.
const buildVerificationRenewalReminderEmail = ({
  customerName,
  companyName,
  tierLabel,
  expiresOnLabel,
  manageUrl,
}) => ({
  subject: "Your Verification Badge Is Expiring Soon",
  html: renderNotificationEmail({
    heroTitle: "Renew Your Verification Badge",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">Expiring ${expiresOnLabel}</span><br/>Renew now to keep your verified badge active.`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">Your <b class="email-heading">${tierLabel}</b> verification badge for <b class="email-heading">${companyName}</b> expires on <b class="email-heading">${expiresOnLabel}</b>. Renew your current plan or switch to a different one below.</p>
      `,
    bodyHtml: buildTwoCtaBodyHtml([
      { href: `${manageUrl}&action=renew`, label: "Renew Now" },
      { href: `${manageUrl}&action=change`, label: "Change Plan" },
    ]),
  }),
});

// Sent by the trial-ending cron ~1 month before a free verified-badge period
// ends (the badge is free for the first 3 months after approval).
const buildVerificationTrialEndingEmail = ({
  customerName,
  companyName,
  startsOnLabel,
  expiresOnLabel,
  daysLeft,
  manageUrl,
}) => ({
  subject: "Your Free Verified Badge Ends in 1 Month",
  html: renderNotificationEmail({
    heroTitle: "Your Free Verified Badge Ends Soon",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">Ends ${expiresOnLabel}</span><br/>Renew to keep your verified badge.`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">The free verified badge for <b class="email-heading">${companyName}</b> ends on <b class="email-heading">${expiresOnLabel}</b> (${daysLeft} day${daysLeft === 1 ? "" : "s"} left). Turn on auto-pay to keep it live on your listings without a break: you pay $0 today and the first charge comes only when the free period ends. You can also pay by hand for 1 month or 1 year.</p>
      `,
    detailsTitle: "Your Verified Badge",
    detailRows: [
      ["Company", companyName],
      ["Plan", "Free · 3 months"],
      ["Started", startsOnLabel],
      ["Ends", expiresOnLabel],
    ],
    bodyHtml: buildTwoCtaBodyHtml([
      { href: `${manageUrl}&action=renew`, label: "Turn On Auto-pay" },
      { href: manageUrl, label: "View Details" },
    ]),
  }),
});

// Sent by the expiry-day cron, once verificationExpiresAt has passed and the
// badge has actually lapsed (distinct from the 5-day-before reminder above).
const buildVerificationExpiredEmail = ({ customerName, companyName, manageUrl }) => ({
  subject: "Your Verification Badge Has Expired",
  html: renderNotificationEmail({
    heroTitle: "Your Verification Badge Has Expired",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">${companyName} is no longer verified</span><br/>Renew now to restore your badge.`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">Your verification badge for <b class="email-heading">${companyName}</b> has expired and is no longer shown on your listings. Renew your plan or switch to a different one to restore it.</p>
      `,
    bodyHtml: buildTwoCtaBodyHtml([
      { href: `${manageUrl}&action=renew`, label: "Renew Now" },
      { href: `${manageUrl}&action=change`, label: "Change Plan" },
    ]),
  }),
});

// Everything a host hears about the verified badge's auto-pay.
const VERIFICATION_AUTOPAY_COPY = {
  on: {
    subject: "Auto-pay Is On for Your Verified Badge",
    lead: "Your badge will renew by itself",
    body: ({ company, price, every, charge }) =>
      `Auto-pay is on for ${company}'s verified badge. We'll charge ${price}${charge ? ` on ${charge}` : ""}, then every ${every} until you cancel.`,
  },
  upcoming: {
    subject: "Your Verified Badge Renews Soon",
    lead: "No action needed",
    body: ({ company, price, charge }) =>
      `${company}'s verified badge renews by itself. We'll charge ${price} to your card on ${charge}. If you'd rather not continue, cancel auto-pay before then.`,
  },
  failed: {
    subject: "Action Needed: Your Verified Badge Payment Failed",
    lead: "We couldn't charge your card",
    body: ({ company, price, charge }) =>
      `We tried to charge ${price} for ${company}'s verified badge, but the payment didn't go through.${charge ? ` We'll try again on ${charge}.` : ""} Please update your card so the badge stays on your listings.`,
  },
  canceling: {
    subject: "Your Verified Badge Auto-pay Is Cancelled",
    lead: "Your card won't be charged again",
    body: ({ company, ends }) =>
      `Auto-pay for ${company}'s verified badge is cancelled.${ends ? ` The badge stays on your listings until ${ends}.` : ""} You can turn auto-pay back on anytime.`,
  },
  resumed: {
    subject: "Your Verified Badge Auto-pay Is Back On",
    lead: "Your badge will keep renewing",
    body: ({ company, price, charge }) =>
      `Auto-pay for ${company}'s verified badge is back on. The next charge is ${price}${charge ? ` on ${charge}` : ""}.`,
  },
  stopped: {
    subject: "Your Verified Badge Auto-pay Has Stopped",
    lead: "Your card won't be charged again",
    body: ({ company, ends }) =>
      `Auto-pay for ${company}'s verified badge has stopped.${ends ? ` The badge stays on your listings until ${ends}.` : ""} To keep the badge, turn auto-pay on again or pay by hand.`,
  },
};

const buildVerificationAutopayEmail = ({
  type,
  customerName,
  companyName,
  tier,
  tierLabel,
  amount,
  chargeDate,
  badgeEndsAt,
  manageUrl,
}) => {
  const copy = VERIFICATION_AUTOPAY_COPY[type];
  const bold = (text) => `<b class="email-heading">${text}</b>`;
  const price = `$${Number(amount || 0).toFixed(2)}`;
  const endsLater = badgeEndsAt && new Date(badgeEndsAt) > new Date();
  const chargeLabel = { failed: "Next Attempt" }[type] || "Next Charge";
  return {
    subject: copy.subject,
    html: renderNotificationEmail({
      heroTitle: copy.subject.replace("Action Needed: ", ""),
      heroSubtitle: `<span style="font-weight:700;color:#123a75;">${copy.lead}</span>`,
      greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">${copy.body({
          company: bold(companyName),
          price: bold(price),
          every: tier === "1y" ? "year" : "month",
          charge: chargeDate ? bold(formatLongDate(chargeDate)) : "",
          ends: endsLater ? bold(formatLongDate(badgeEndsAt)) : "",
        })}</p>
      `,
      detailsTitle: "Your Verified Badge",
      detailRows: [
        ["Company", companyName],
        ["Plan", tierLabel],
        ["Amount", `${price} USD`],
        ...(chargeDate ? [[chargeLabel, formatLongDate(chargeDate)]] : []),
        ...(endsLater ? [["Badge Ends", formatLongDate(badgeEndsAt)]] : []),
      ],
      ctaButton: { href: manageUrl, label: type === "failed" ? "Update Card" : "Manage Auto-pay" },
    }),
  };
};

// Host core-plan billing emails (Signup Leads / Upgrade Plan / Plan &
// Billing). Same shell as the verification-payment emails above, copy
// adapted for a Professional/Custom plan subscription instead of a
// verification badge.

const PLAN_CHANGE_TYPE_COPY = {
  initial: {
    subject: "Complete Your Plan Payment",
    heroTitle: "Complete Your Payment",
    heroLead: "Activate Your",
    bodyLead: "Your signup for",
    bodyTrail: "has been approved and is ready for payment.",
  },
  renewal: {
    subject: "Renew Your WONO Plan",
    heroTitle: "Renew Your Plan",
    heroLead: "Keep Your",
    bodyLead: "Your plan for",
    bodyTrail: "is renewing this month.",
  },
  upgrade: {
    subject: "Complete Your Plan Upgrade",
    heroTitle: "Complete Your Plan Upgrade",
    heroLead: "Upgrade Your",
    bodyLead: "You're upgrading the plan for",
    bodyTrail: "— complete payment to apply the new plan.",
  },
  downgrade: {
    subject: "Confirm Your Plan Change",
    heroTitle: "Confirm Your Plan Change",
    heroLead: "Change Your",
    bodyLead: "You're switching plans for",
    bodyTrail: "— complete payment to apply the new plan.",
  },
};

const formatUsdMonthly = (value) => `$${Number(value || 0).toFixed(2)} USD / month`;
const formatUsd = (value) => `$${Number(value || 0).toFixed(2)}`;

// A real 4-column table (Module / Price / Discount / Final) for a Custom
// plan's per-module breakdown — every listed price, the discount staff gave
// that specific line (if any), the overall discount, and a final total that
// always equals customPricingBreakdown.totalMonthlyPriceUsd, i.e. exactly the
// Amount Due / Amount Paid figure shown above it. Returns "" when this isn't
// a Custom plan (nothing to break down).
const buildCustomPlanBreakdownTableHtml = (customPricingBreakdown, finalLabel = "Final Monthly Amount") => {
  const lineItems = Array.isArray(customPricingBreakdown?.lineItems)
    ? customPricingBreakdown.lineItems
    : [];
  if (!customPricingBreakdown || !lineItems.length) return "";

  const moduleRow = (label, price, discount, final) => `
    <tr>
      <td style="padding:7px 6px;border-top:1px solid #eef2f8;">${label}</td>
      <td style="padding:7px 6px;text-align:right;border-top:1px solid #eef2f8;">${price}</td>
      <td style="padding:7px 6px;text-align:right;color:#059669;border-top:1px solid #eef2f8;">${discount}</td>
      <td style="padding:7px 6px;text-align:right;border-top:1px solid #eef2f8;">${final}</td>
    </tr>`;

  const summaryRow = (label, value, bold = false) => `
    <tr>
      <td colspan="3" style="padding:7px 6px;text-align:right;border-top:1px solid #eef2f8;${bold ? "font-weight:700;" : ""}">${label}</td>
      <td style="padding:7px 6px;text-align:right;border-top:1px solid #eef2f8;${bold ? "font-weight:700;" : ""}">${value}</td>
    </tr>`;

  const headerCell = (label, alignRight) => `
    <td style="padding:0 6px 8px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.4px;color:#8a93a3;${alignRight ? "text-align:right;" : ""}">${label}</td>`;

  const subtotalUsd = customPricingBreakdown.subtotalBeforeOverallDiscountUsd ?? customPricingBreakdown.totalMonthlyPriceUsd;
  const overallDiscountUsd = Number(customPricingBreakdown.overallDiscountUsd || 0);

  const itemRowsHtml = lineItems
    .map((item) => {
      const effectivePriceUsd = item.effectivePriceUsd ?? item.priceUsd;
      const discountUsd = Number(item.discountUsd || 0);
      return moduleRow(
        `${item.label || item.itemId}${item.itemType === "department" ? " Bundle" : ""}`,
        formatUsd(item.priceUsd),
        discountUsd > 0 ? `-${formatUsd(discountUsd)}` : "—",
        formatUsd(effectivePriceUsd),
      );
    })
    .join("");

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:12px;color:#344054;">
      <tr>
        ${headerCell("Module")}
        ${headerCell("Price", true)}
        ${headerCell("Discount", true)}
        ${headerCell("Final", true)}
      </tr>
      ${moduleRow("Professional Base", formatUsd(customPricingBreakdown.basePriceUsd), "—", formatUsd(customPricingBreakdown.basePriceUsd))}
      ${itemRowsHtml}
      ${summaryRow("Subtotal", formatUsd(subtotalUsd))}
      ${overallDiscountUsd > 0 ? summaryRow("Overall Discount", `-${formatUsd(overallDiscountUsd)}`) : ""}
      ${summaryRow(finalLabel, formatUsd(customPricingBreakdown.totalMonthlyPriceUsd), true)}
    </table>`;
};

const buildPlanPaymentEmail = ({
  customerName,
  companyName,
  planLabel,
  paymentLinkUrl,
  amount,
  changeType = "initial",
  billingCycle = "monthly",
  projectedStart,
  projectedEnd,
  customPricingBreakdown,
}) => {
  const copy = PLAN_CHANGE_TYPE_COPY[changeType] || PLAN_CHANGE_TYPE_COPY.initial;
  const amountLabel =
    String(billingCycle || "").toLowerCase() === "annual"
      ? `$${Number(amount).toFixed(2)} USD / year`
      : `$${Number(amount).toFixed(2)} USD / month`;
  return {
    subject: copy.subject,
    html: renderNotificationEmail({
      heroTitle: copy.heroTitle,
      heroSubtitle: `<span style="font-weight:700;color:#123a75;">${copy.heroLead} ${planLabel}</span><br/>${copy.bodyTrail}`,
      greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">${copy.bodyLead} <b class="email-heading">${companyName}</b> ${copy.bodyTrail}</p>
      `,
      detailsTitle: "Payment Summary",
      detailRows: [
        ["Company", companyName],
        ["Plan", planLabel],
        [
          "Billing Cycle",
          String(billingCycle || "").toLowerCase() === "annual"
            ? "Annual"
            : "Monthly",
        ],
        ...(projectedStart && projectedEnd
          ? [
              ["Cycle Starts", formatLongDate(projectedStart)],
              ["Cycle Ends", formatLongDate(projectedEnd)],
            ]
          : []),
        ["Amount Due", amountLabel],
      ],
      noteTitle: customPricingBreakdown ? "Module Breakdown" : undefined,
      noteHtml: customPricingBreakdown
        ? buildCustomPlanBreakdownTableHtml(customPricingBreakdown, "Final Monthly Amount")
        : undefined,
      ctaButton: { href: paymentLinkUrl, label: "Complete Payment" },
    }),
  };
};

const buildPlanPaymentConfirmationEmail = ({
  customerName,
  companyName,
  planLabel,
  amount,
  paidAt,
  periodEnd,
  changeType = "initial",
  invoiceUrl,
  customPricingBreakdown,
}) => ({
  subject: "Plan Payment Successful!",
  html: renderNotificationEmail({
    heroTitle: "Payment Successful!",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">${companyName}'s ${planLabel} Is ${changeType === "initial" ? "Active" : "Updated"}</span>`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">We've received your payment. The ${planLabel} for <b class="email-heading">${companyName}</b> is now active.${invoiceUrl ? " Your invoice is attached to this email." : ""}</p>
      `,
    detailsTitle: "Payment Summary",
    detailRows: [
      ["Company", companyName],
      ["Plan", planLabel],
      ["Payment Date", formatLongDate(paidAt || new Date())],
      ["Renews On", formatLongDate(periodEnd)],
      [
        "Amount Paid",
        new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
          amount || 0,
        ),
      ],
    ],
    noteTitle: customPricingBreakdown ? "Module Breakdown" : undefined,
    noteHtml: customPricingBreakdown
      ? buildCustomPlanBreakdownTableHtml(customPricingBreakdown, "Amount Paid")
      : undefined,
    ctaButton: invoiceUrl ? { href: invoiceUrl, label: "View Invoice" } : undefined,
  }),
});

// Sent once, the moment a Professional/Custom plan's very first payment is
// confirmed (changeType === "initial") — distinct from the payment
// confirmation above so hosts get one clear "your plan has started" email in
// addition to the receipt.
const buildPlanStartedEmail = ({ customerName, companyName, planLabel, startDate }) => ({
  subject: `Your ${planLabel} Has Started`,
  html: renderNotificationEmail({
    heroTitle: "Your Plan Has Started",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">${companyName} is now on the ${planLabel}</span>`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">Your <b class="email-heading">${planLabel}</b> for <b class="email-heading">${companyName}</b> started on <b class="email-heading">${formatLongDate(startDate)}</b>. You now have access to everything included in this plan.</p>
      `,
  }),
});

// Sent once, the moment a card-backed trial (startTrialCheckout) actually
// completes — same "ChatGPT-style" shape as their own "Your new plan" email:
// a real invoice breakdown (plan amount, tax, discount, total — not just a
// bare "it started" line), the real $0 invoice PDF attached by the caller,
// and a direct link to manage/cancel. Distinct from buildPlanStartedEmail
// above, which is the no-card/Payment-Link flow's equivalent.
const buildTrialStartedEmail = ({
  customerName,
  companyName,
  planLabel,
  trialEndAt,
  planAmountUsd,
  taxUsd = 0,
  hostedInvoiceUrl,
  billingPortalUrl,
}) => ({
  subject: `Your ${planLabel} Is Activated — One Month Free Trial`,
  html: renderNotificationEmail({
    heroTitle: "Your Free Trial Has Started",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">${companyName} is now on the ${planLabel}</span>`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">You've successfully started your free trial of the <b class="email-heading">${planLabel}</b> for <b class="email-heading">${companyName}</b>. Enjoy your first month free — after your trial ends on <b class="email-heading">${formatLongDate(trialEndAt)}</b>, your subscription will automatically renew and your payment method will be charged. You can cancel anytime before then.</p>
      `,
    detailsTitle: "Plan Amount",
    detailRows: [
      [
        planLabel,
        new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(planAmountUsd || 0),
      ],
      [
        "Tax",
        new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(taxUsd || 0),
      ],
      [
        "Discount",
        `-${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(planAmountUsd || 0)}`,
      ],
      ["Total", "$0.00"],
    ],
    noteTitle: "Billing",
    noteHtml:
      '<p class="email-text" style="margin:0;">By subscribing, you authorize us to automatically charge the subscription cost from your payment method until canceled.</p>',
    // renderNotificationEmail's own ctaButton only supports one button —
    // show both via the same buildTwoCtaBodyHtml two-button row the
    // verification-confirmation email already uses, "Manage Subscription"
    // first since that's the one actually worth acting on (matches
    // ChatGPT's own trial email, which leads with exactly that).
    bodyHtml: (() => {
      const buttons = [
        billingPortalUrl ? { href: billingPortalUrl, label: "Manage Subscription" } : null,
        hostedInvoiceUrl ? { href: hostedInvoiceUrl, label: "View Invoice" } : null,
      ].filter(Boolean);
      return buttons.length ? buildTwoCtaBodyHtml(buttons) : undefined;
    })(),
  }),
});

// Sent by the plan-expiry-reminder cron, 5 days before planExpiryDate.
const buildPlanExpiryReminderEmail = ({
  customerName,
  companyName,
  planLabel,
  expiryDate,
  modulesAtRisk = [],
}) => ({
  subject: "Your WONO Plan Is Expiring Soon",
  html: renderNotificationEmail({
    heroTitle: "Your Plan Is Expiring Soon",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">Expiring ${formatLongDate(expiryDate)}</span><br/>Renew now to avoid losing access.`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">Your <b class="email-heading">${planLabel}</b> for <b class="email-heading">${companyName}</b> expires on <b class="email-heading">${formatLongDate(expiryDate)}</b>. If it isn't renewed by then, your workspace moves to the Basic plan and only the founder can sign in${modulesAtRisk.length ? `, and you'll lose access to: <b class="email-heading">${modulesAtRisk.join(", ")}</b>` : ""}. Your data is never deleted — renewing restores access immediately.</p>
      `,
  }),
});

// Sent by the downgrade cron, once planExpiryDate has passed with no renewal.
const buildPlanDowngradedEmail = ({
  customerName,
  companyName,
  previousPlanLabel,
  modulesLost = [],
}) => ({
  subject: "Your WONO Plan Has Been Downgraded",
  html: renderNotificationEmail({
    heroTitle: "Your Plan Has Been Downgraded",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">${companyName} is now on the Basic plan</span>`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">Your ${previousPlanLabel} for <b class="email-heading">${companyName}</b> expired without renewal, so your workspace has been moved to the Basic plan${modulesLost.length ? ` and you've lost access to: <b class="email-heading">${modulesLost.join(", ")}</b>` : ""}. Only the founder can sign in for now. Nothing has been deleted — renew anytime to restore your modules and team access.</p>
      `,
  }),
});

// Sent by the plan-expiry-reminder cron, 5 days before a TRIAL's
// planExpiryDate (workspace.isTrialing true) — same trigger as
// buildPlanExpiryReminderEmail, just trial-specific copy since nothing was
// ever paid for here.
const buildTrialExpiryReminderEmail = ({
  customerName,
  companyName,
  expiryDate,
  modulesAtRisk = [],
}) => ({
  subject: "Your WONO Free Trial Is Ending Soon",
  html: renderNotificationEmail({
    heroTitle: "Your Free Trial Is Ending Soon",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">Ends ${formatLongDate(expiryDate)}</span><br/>Renew now to keep everything you've set up.`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">Your free trial of the Professional plan for <b class="email-heading">${companyName}</b> ends on <b class="email-heading">${formatLongDate(expiryDate)}</b>. If you don't renew by then, your workspace moves to the Basic plan and only the founder can sign in${modulesAtRisk.length ? `, and you'll lose access to: <b class="email-heading">${modulesAtRisk.join(", ")}</b>` : ""}. Your data is never deleted — renewing restores full access immediately.</p>
      `,
  }),
});

// Sent by the downgrade cron once a TRIAL's planExpiryDate has passed with no
// renewal — same trigger as buildPlanDowngradedEmail, trial-specific copy.
const buildTrialEndedEmail = ({ customerName, companyName, modulesLost = [] }) => ({
  subject: "Your WONO Free Trial Has Ended",
  html: renderNotificationEmail({
    heroTitle: "Your Free Trial Has Ended",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">${companyName} is now on the Basic plan</span>`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">Your free trial of the Professional plan for <b class="email-heading">${companyName}</b> has ended, so your workspace has moved to the Basic plan${modulesLost.length ? ` and you've lost access to: <b class="email-heading">${modulesLost.join(", ")}</b>` : ""}. Only the founder can sign in for now. Nothing has been deleted — upgrade anytime to restore your modules and team access.</p>
      `,
  }),
});

// Sent on invoice.payment_failed — the auto-charge (trial end, or any later
// renewal) on a card-backed subscription didn't go through. Mirrors how
// ChatGPT/most SaaS billing emails work: say what failed, what happens
// next (Stripe's own retry schedule), and a direct link to fix the card
// without needing to log in first.
const buildSubscriptionPaymentFailedEmail = ({
  customerName,
  companyName,
  planLabel,
  amount,
  nextRetryDate,
  billingPortalUrl,
}) => ({
  subject: "Action Needed: Your WONO Payment Failed",
  html: renderNotificationEmail({
    heroTitle: "Payment Failed",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">We couldn't charge your card for ${companyName}'s ${planLabel}</span>`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">We tried to charge your payment method for <b class="email-heading">${companyName}</b>'s ${planLabel} but the payment didn't go through.${nextRetryDate ? ` We'll try again automatically on <b class="email-heading">${formatLongDate(nextRetryDate)}</b>.` : ""} Please update your card to keep your plan active${nextRetryDate ? "" : " and avoid losing access"}.</p>
      `,
    detailsTitle: "Payment Summary",
    detailRows: [
      ["Company", companyName],
      ["Plan", planLabel],
      [
        "Amount Due",
        new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount || 0),
      ],
      ...(nextRetryDate ? [["Next Attempt", formatLongDate(nextRetryDate)]] : []),
    ],
    ctaButton: billingPortalUrl ? { href: billingPortalUrl, label: "Update Payment Method" } : undefined,
  }),
});

// Sent on customer.subscription.deleted — the host (or staff, via the
// billing portal) canceled a card-backed subscription.
const buildSubscriptionCanceledEmail = ({ customerName, companyName, planLabel, accessUntil }) => ({
  subject: `Your ${planLabel} Subscription Was Canceled`,
  html: renderNotificationEmail({
    heroTitle: "Subscription Canceled",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">${companyName}'s ${planLabel} won't renew</span>`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">Your ${planLabel} subscription for <b class="email-heading">${companyName}</b> has been canceled and won't be charged again.${accessUntil ? ` You'll keep full access until <b class="email-heading">${formatLongDate(accessUntil)}</b>, after which your workspace moves to the Basic plan.` : ""} Changed your mind? You can restart anytime from Plan &amp; Billing.</p>
      `,
  }),
});

// Sent by the plan-expiry-reminder cron, 5 days before a CARD-BACKED
// trial ends or paid plan renews (planExpiryDate) — distinct from buildTrialExpiryReminderEmail,
// which says "renew now" and doesn't apply here: this subscription
// auto-charges on its own, so the host doesn't need to do anything unless
// they want to cancel first.
const buildAutopayUpcomingChargeEmail = ({
  customerName,
  companyName,
  planLabel,
  chargeDate,
  amount,
  billingPortalUrl,
  isTrialing,
}) => ({
  subject: isTrialing ? "Your WONO Free Trial Is Ending Soon" : "Your WONO Plan Renews Soon",
  html: renderNotificationEmail({
    heroTitle: isTrialing ? "Your Free Trial Is Ending Soon" : "Your Plan Renews Soon",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">Your card will be charged on ${formatLongDate(chargeDate)}</span>`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">${isTrialing ? "Your free trial of the" : "Your"} ${planLabel} for <b class="email-heading">${companyName}</b> ${isTrialing ? "ends" : "renews"} on <b class="email-heading">${formatLongDate(chargeDate)}</b>. We'll automatically charge your payment method then to continue your plan — no action needed. If you'd rather not continue, you can cancel anytime before that date.</p>
      `,
    detailsTitle: "What Happens Next",
    detailRows: [
      ["Company", companyName],
      ["Plan", planLabel],
      ["Charge Date", formatLongDate(chargeDate)],
      [
        "Amount",
        new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount || 0),
      ],
    ],
    ctaButton: billingPortalUrl ? { href: billingPortalUrl, label: "Manage or Cancel Subscription" } : undefined,
  }),
});

// Sent on customer.subscription.updated the moment cancel_at_period_end
// flips to true — i.e. right when the host clicks "Cancel subscription" in
// the billing portal, same timing as ChatGPT's own "Your plan will not
// renew" email. Access itself isn't affected here; it continues until
// accessUntil, when customer.subscription.deleted actually downgrades it.
const buildSubscriptionWillNotRenewEmail = ({ customerName, companyName, planLabel, accessUntil }) => ({
  subject: "Your WONO Plan Will Not Renew",
  html: renderNotificationEmail({
    heroTitle: "Your Plan Will Not Renew",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">${companyName}'s ${planLabel} is set to cancel</span>`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">Your ${planLabel} subscription for <b class="email-heading">${companyName}</b> will not renew and will be canceled, but is still available until the end of your billing period on <b class="email-heading">${formatLongDate(accessUntil)}</b>. If you change your mind, you can resume your subscription anytime from Manage Subscription in Plan &amp; Billing in Profile.</p>
      `,
  }),
});

// Sent on customer.subscription.updated the moment cancel_at_period_end
// flips back to false — the host changed their mind after canceling.
const buildSubscriptionResumedEmail = ({ customerName, companyName, planLabel }) => ({
  subject: "Your WONO Plan Will Continue",
  html: renderNotificationEmail({
    heroTitle: "Your Plan Will Continue",
    heroSubtitle: `<span style="font-weight:700;color:#123a75;">${companyName}'s ${planLabel} will renew as normal</span>`,
    greetingHtml: `
        <p style="margin:0 0 4px;">Hello ${customerName},</p>
        <p class="email-text" style="margin:0;">Good news — your ${planLabel} subscription for <b class="email-heading">${companyName}</b> has been resumed and will renew as normal. Thanks for staying with us!</p>
      `,
  }),
});

module.exports = emailTemplates;
module.exports.buildSubscriptionPaymentFailedEmail = buildSubscriptionPaymentFailedEmail;
module.exports.buildSubscriptionCanceledEmail = buildSubscriptionCanceledEmail;
module.exports.buildAutopayUpcomingChargeEmail = buildAutopayUpcomingChargeEmail;
module.exports.buildTrialStartedEmail = buildTrialStartedEmail;
module.exports.buildSubscriptionWillNotRenewEmail = buildSubscriptionWillNotRenewEmail;
module.exports.buildSubscriptionResumedEmail = buildSubscriptionResumedEmail;
module.exports.toDMY = toDMY;
module.exports.referenceDateStamp = referenceDateStamp;
module.exports.formatSubmittedOn = formatSubmittedOn;
module.exports.formatLongDate = formatLongDate;
module.exports.renderNotificationEmail = renderNotificationEmail;
module.exports.buildVerificationPaymentEmail = buildVerificationPaymentEmail;
module.exports.buildVerificationConfirmationEmail =
  buildVerificationConfirmationEmail;
module.exports.buildVerificationRenewalReminderEmail =
  buildVerificationRenewalReminderEmail;
module.exports.buildVerificationExpiredEmail = buildVerificationExpiredEmail;
module.exports.buildVerificationAutopayEmail = buildVerificationAutopayEmail;
module.exports.buildVerificationTrialEndingEmail = buildVerificationTrialEndingEmail;
module.exports.buildPlanPaymentEmail = buildPlanPaymentEmail;
module.exports.buildPlanPaymentConfirmationEmail = buildPlanPaymentConfirmationEmail;
module.exports.buildPlanStartedEmail = buildPlanStartedEmail;
module.exports.buildPlanExpiryReminderEmail = buildPlanExpiryReminderEmail;
module.exports.buildPlanDowngradedEmail = buildPlanDowngradedEmail;
module.exports.buildTrialExpiryReminderEmail = buildTrialExpiryReminderEmail;
module.exports.buildTrialEndedEmail = buildTrialEndedEmail;
