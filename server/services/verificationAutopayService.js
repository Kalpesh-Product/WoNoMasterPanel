const VerificationAutopay = require("../models/VerificationAutopay");

const HOUR_MS = 60 * 60 * 1000;
// Stripe collects a renewal about an hour after the period ends, so the period
// ends a few hours before the badge does and the badge never blinks off.
const CHARGE_LEAD_MS = 6 * HOUR_MS;
// Stripe refuses a first charge date less than 48 hours away.
const MIN_FIRST_CHARGE_MS = 49 * HOUR_MS;

// Statuses in which Stripe is going to charge the card again.
const LIVE_AUTOPAY_STATUSES = ["active", "past_due"];

// When the first charge happens if auto-pay is turned on now; null means today
// (badge already ended, or ends too soon for Stripe to wait).
const getFirstChargeAt = (badgeExpiresAt, now = new Date()) => {
  if (!badgeExpiresAt) return null;
  const chargeAt = new Date(new Date(badgeExpiresAt).getTime() - CHARGE_LEAD_MS);
  return chargeAt - now >= MIN_FIRST_CHARGE_MS ? chargeAt : null;
};

const findAutopay = (nomadsRequestId) =>
  VerificationAutopay.findOne({ nomadsRequestId: String(nomadsRequestId) }).lean();

// What HostPanel shows for one verification request.
const getAutopayInfo = async (request) => {
  const autopay = await findAutopay(request._id);
  return {
    status: autopay?.status || "off",
    tier: autopay?.tier || null,
    amount: autopay?.amount ?? null,
    nextChargeAt: autopay?.nextChargeAt || null,
    firstChargeAt: getFirstChargeAt(request.verificationExpiresAt),
  };
};

module.exports = {
  CHARGE_LEAD_MS,
  LIVE_AUTOPAY_STATUSES,
  getFirstChargeAt,
  findAutopay,
  getAutopayInfo,
};
