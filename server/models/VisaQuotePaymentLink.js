const mongoose = require("mongoose");

// One document per Stripe Payment Link created for a Visa Support quote.
// Mirrors models/VerificationPaymentLink.js, but keyed to Partners Panel's
// PartnerServiceCase.caseRef, since the case/quote data lives there.
const visaQuotePaymentLinkSchema = new mongoose.Schema(
  {
    caseRef: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    nomadUserId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    clientName: {
      type: String,
      trim: true,
    },
    clientEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    partnerCompanyName: {
      type: String,
      trim: true,
    },
    partnerEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    quoteVersion: {
      type: Number,
      required: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    platformFeePercent: {
      type: Number,
      default: 0,
    },
    partnerPayoutAmount: {
      type: Number,
      default: 0,
    },
    currency: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      default: "usd",
    },
    stripePaymentLinkId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    stripePaymentLinkUrl: {
      type: String,
      required: true,
      trim: true,
    },
    stripeCheckoutSessionId: {
      type: String,
      trim: true,
      default: "",
    },
    status: {
      type: String,
      enum: ["pending", "paid"],
      default: "pending",
      index: true,
    },
    paidAt: {
      type: Date,
      default: null,
    },
    // Set only once the Partners Panel mark-paid call has actually succeeded —
    // kept separate from `status` so the webhook can retry the sync + the
    // confirmation email independently of Stripe redelivering the event.
    partnersPanelSyncedAt: {
      type: Date,
      default: null,
    },
    stripeInvoiceId: {
      type: String,
      trim: true,
      default: null,
    },
    invoicePdfUrl: {
      type: String,
      trim: true,
      default: null,
    },
    hostedInvoiceUrl: {
      type: String,
      trim: true,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: "visaquotepaymentlinks",
  },
);

const VisaQuotePaymentLink = mongoose.model(
  "VisaQuotePaymentLink",
  visaQuotePaymentLinkSchema,
);

module.exports = VisaQuotePaymentLink;
