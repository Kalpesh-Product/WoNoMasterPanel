const mongoose = require("mongoose");

// Auto-pay for one company's verified badge (one document per Nomads
// verification request). Kept apart from HostLeadCompany, which holds the
// Professional plan's subscription, so the two can never touch each other.
const verificationAutopaySchema = new mongoose.Schema(
  {
    nomadsRequestId: { type: String, required: true, trim: true, unique: true },
    companyId: { type: String, required: true, trim: true, index: true },
    companyName: { type: String, trim: true },
    leadName: { type: String, trim: true },
    leadEmail: { type: String, trim: true, lowercase: true },
    // off: never finished a checkout. canceling: the host cancelled, it ends by
    // itself. past_due: the last charge failed and Stripe is retrying.
    status: {
      type: String,
      enum: ["off", "active", "canceling", "past_due", "canceled"],
      default: "off",
    },
    tier: { type: String, enum: ["1m", "1y", null], default: null },
    // What this company signed up at; Stripe keeps charging it after a price change.
    amount: { type: Number, default: null },
    nextChargeAt: { type: Date, default: null },
    stripeCustomerId: { type: String, default: "" },
    stripeSubscriptionId: { type: String, default: "", index: true },
    // The latest checkout opened; only this one is allowed to turn auto-pay on.
    stripeCheckoutSessionId: { type: String, default: "" },
    // A subscription this one took over from, until Stripe confirms it is cancelled.
    replacedSubscriptionId: { type: String, default: "" },
  },
  { timestamps: true, collection: "verificationautopays" },
);

module.exports = mongoose.model("VerificationAutopay", verificationAutopaySchema);
