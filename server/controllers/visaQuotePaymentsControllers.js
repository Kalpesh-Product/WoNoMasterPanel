const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
const axios = require("axios");
const VisaQuotePaymentLink = require("../models/VisaQuotePaymentLink");
const { sendMail } = require("../config/nodemailerConfig");
const { PARTNERS_PANEL_API_URL, PARTNERS_PANEL_ADMIN_API_KEY } = require("../config/partnersPanel");

const partnerAdminClient = axios.create({
  baseURL: `${PARTNERS_PANEL_API_URL}/admin`,
  headers: { "x-admin-api-key": PARTNERS_PANEL_ADMIN_API_KEY },
  timeout: 15000,
});

const NOMADS_FRONTEND_BASE_URL = String(
  process.env.NOMADS_FRONTEND_BASE_URL || "https://www.wono.co",
).replace(/\/+$/, "");

const resolveNomadsReturnBaseUrl = (value) => {
  try {
    const configuredOrigin = new URL(NOMADS_FRONTEND_BASE_URL).origin;
    const requestedOrigin = new URL(String(value || configuredOrigin)).origin;
    const isConfiguredOrigin = requestedOrigin === configuredOrigin;
    const isLocalDevelopment = process.env.NODE_ENV !== "production"
      && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(requestedOrigin);
    return isConfiguredOrigin || isLocalDevelopment ? requestedOrigin : configuredOrigin;
  } catch {
    return NOMADS_FRONTEND_BASE_URL;
  }
};

// POST /api/internal/visa-quote-payments/:caseRef/create-link
// Called by Partners Panel (server-to-server) once a client has accepted a
// Visa Support quote. Master Panel owns Stripe, so the Payment Link — and
// the resulting webhook confirmation — are created/handled here.
const createVisaQuotePaymentLinkInternal = async (req, res) => {
  try {
    const { caseRef } = req.params;
    const { nomadUserId, clientName, clientEmail, partnerCompanyName, partnerEmail, quoteVersion, amount, currency, platformFeePercent, partnerPayoutAmount, returnBaseUrl } = req.body || {};
    const normalizedAmount = Number(amount);
    const normalizedCurrency = String(currency || "USD").trim().toLowerCase();
    if (!nomadUserId || !clientEmail) {
      return res.status(400).json({ message: "nomadUserId and clientEmail are required." });
    }
    if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
      return res.status(400).json({ message: "A valid quote amount is required." });
    }

    const paymentReturnBaseUrl = resolveNomadsReturnBaseUrl(returnBaseUrl);
    const paymentLink = await stripe.paymentLinks.create({
      line_items: [
        {
          price_data: {
            currency: normalizedCurrency,
            unit_amount: Math.round(normalizedAmount * 100),
            product_data: {
              name: `Visa Support Service — ${caseRef}${partnerCompanyName ? ` (${partnerCompanyName})` : ""}`,
            },
          },
          quantity: 1,
        },
      ],
      invoice_creation: { enabled: true },
      after_completion: {
        type: "redirect",
        redirect: { url: `${paymentReturnBaseUrl}/visa-support/payment-success/${caseRef}` },
      },
    });

    const checkoutUrl = `${paymentLink.url}?prefilled_email=${encodeURIComponent(clientEmail)}`;

    await VisaQuotePaymentLink.create({
      caseRef,
      nomadUserId,
      clientName,
      clientEmail,
      partnerCompanyName,
      partnerEmail: String(partnerEmail || "").trim().toLowerCase(),
      quoteVersion: Number(quoteVersion) || 1,
      amount: normalizedAmount,
      currency: normalizedCurrency,
      platformFeePercent: Number(platformFeePercent) || 0,
      partnerPayoutAmount: Number(partnerPayoutAmount) || 0,
      stripePaymentLinkId: paymentLink.id,
      stripePaymentLinkUrl: paymentLink.url,
    });

    return res.status(200).json({ paymentLinkUrl: checkoutUrl });
  } catch (error) {
    console.error("createVisaQuotePaymentLinkInternal failed:", error);
    return res.status(500).json({ message: error.message || "Failed to create payment link" });
  }
};

// Called from hostUserControllers.handleStripeWebhook when the paid Payment
// Link is a Visa Support quote payment. Not an HTTP handler.
const handleVisaQuotePaymentWebhookEvent = async (session) => {
  const updated = await VisaQuotePaymentLink.findOneAndUpdate(
    { stripePaymentLinkId: session.payment_link, status: { $ne: "paid" } },
    { status: "paid", paidAt: new Date(), stripeCheckoutSessionId: session.id },
    { new: true },
  );
  const link =
    updated ||
    (await VisaQuotePaymentLink.findOne({ stripePaymentLinkId: session.payment_link }));
  if (!link || link.partnersPanelSyncedAt) return;

  let invoicePdfUrl = null;
  let hostedInvoiceUrl = null;
  let stripeInvoiceId = null;
  if (session.invoice) {
    try {
      const invoice = await stripe.invoices.retrieve(session.invoice);
      stripeInvoiceId = invoice.id;
      invoicePdfUrl = invoice.invoice_pdf || null;
      hostedInvoiceUrl = invoice.hosted_invoice_url || null;
    } catch (error) {
      console.error("Failed to retrieve Stripe invoice for visa quote payment:", error.message);
    }
  }

  try {
    await partnerAdminClient.post(`/cases/integrations/nomads/${link.caseRef}/payment-confirmed`, {
      stripePaymentLinkId: link.stripePaymentLinkId,
      stripeInvoiceId,
      invoiceUrl: hostedInvoiceUrl || invoicePdfUrl,
      invoicePdfUrl,
      amount: link.amount,
      currency: link.currency,
    });
  } catch (error) {
    console.error("Partners Panel payment-confirmed sync failed, will retry on next webhook redelivery:", error.message);
    return; // partnersPanelSyncedAt stays null so a Stripe retry tries again
  }

  const claimed = await VisaQuotePaymentLink.findOneAndUpdate(
    { _id: link._id, partnersPanelSyncedAt: null },
    { partnersPanelSyncedAt: new Date(), stripeInvoiceId, invoicePdfUrl, hostedInvoiceUrl },
    { new: true },
  );
  if (!claimed) return; // a concurrent/duplicate delivery already sent the email

  const invoiceAttachment = invoicePdfUrl
    ? [{ filename: `invoice-${claimed.caseRef}.pdf`, path: invoicePdfUrl, contentType: "application/pdf" }]
    : undefined;

  await sendMail({
    to: claimed.clientEmail,
    subject: `Payment received — Visa Support case ${claimed.caseRef}`,
    html: `<p>Hi ${claimed.clientName || "there"},</p><p>We've received your payment of ${claimed.currency.toUpperCase()} ${claimed.amount.toLocaleString()} for Visa Support case <strong>${claimed.caseRef}</strong>. Complete the traveller application details in WONO so your partner can review them and confirm the required documents.</p>${hostedInvoiceUrl ? `<p><a href="${hostedInvoiceUrl}">View payment invoice</a></p>` : ""}`,
    attachments: invoiceAttachment,
  }).catch((error) => console.error("Failed to send visa quote payment confirmation email:", error.message));

  if (claimed.partnerEmail) {
    // platformFeePercent is charged on top of the partner's own ask, not
    // deducted from it — the client paid claimed.amount (request +
    // platform fee), and the partner is paid claimed.partnerPayoutAmount,
    // the full amount they requested. The fee itself is WONO's revenue.
    const payoutLine = claimed.platformFeePercent
      ? `<p>Client paid (includes WONO's ${claimed.platformFeePercent}% platform fee of ${claimed.currency.toUpperCase()} ${(claimed.amount - claimed.partnerPayoutAmount).toFixed(2)}): ${claimed.currency.toUpperCase()} ${claimed.amount.toLocaleString()}<br/>Your payout (the full amount you requested): <strong>${claimed.currency.toUpperCase()} ${claimed.partnerPayoutAmount.toLocaleString()}</strong></p>`
      : "";
    await sendMail({
      to: claimed.partnerEmail,
      subject: `Payment received — Visa Support case ${claimed.caseRef}`,
      html: `<p>Hi,</p><p>${claimed.clientName || "Your client"} has paid ${claimed.currency.toUpperCase()} ${claimed.amount.toLocaleString()} for Visa Support case <strong>${claimed.caseRef}</strong>. The client is now completing the traveller application details; we'll notify you when a form is ready for review.</p>${payoutLine}${hostedInvoiceUrl ? `<p><a href="${hostedInvoiceUrl}">View payment invoice</a></p>` : ""}`,
      attachments: invoiceAttachment,
    }).catch((error) => console.error("Failed to send partner payment confirmation email:", error.message));
  }
};

module.exports = {
  createVisaQuotePaymentLinkInternal,
  handleVisaQuotePaymentWebhookEvent,
};
