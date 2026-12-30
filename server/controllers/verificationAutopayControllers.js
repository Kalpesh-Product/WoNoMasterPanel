const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
const VerificationAutopay = require("../models/VerificationAutopay");
const VerificationPaymentLink = require("../models/VerificationPaymentLink");
const { sendMail } = require("../config/nodemailerConfig");
const { buildVerificationAutopayEmail } = require("../utils/emailTemplates");
const {
  CHARGE_LEAD_MS,
  LIVE_AUTOPAY_STATUSES,
  findAutopay,
  getFirstChargeAt,
} = require("../services/verificationAutopayService");
const {
  VERIFICATION_TIER_AMOUNTS_USD,
  VERIFICATION_TIER_LABELS,
  resolveChangeType,
  resolveHostPanelFrontendUrl,
  findApprovedRequest,
  fetchVerificationRequest,
  finalizeVerificationPayment,
} = require("./companyVerificationPaymentsControllers");

// Marks every Stripe object of a badge subscription, so the webhook can keep
// them away from the Professional plan's handlers.
const AUTOPAY_PURPOSE = "verification_autopay";
const STRIPE_INTERVALS = { "1m": "month", "1y": "year" };

const verifyBusinessUrl = () => `${resolveHostPanelFrontendUrl()}/key-apps/verify-business`;
const idOf = (value) => String((typeof value === "object" ? value?.id : value) || "");
const httpError = (status, message) => Object.assign(new Error(message), { status });

const respondWithError = (res, error) =>
  res
    .status(error.status || error.response?.status || 500)
    .json({ message: error.response?.data?.message || error.message });

const sendAutopayEmail = async (autopay, type, extra = {}) => {
  try {
    await sendMail({
      to: autopay.leadEmail,
      ...buildVerificationAutopayEmail({
        type,
        customerName: autopay.leadName,
        companyName: autopay.companyName,
        tier: autopay.tier,
        tierLabel: VERIFICATION_TIER_LABELS[autopay.tier],
        amount: autopay.amount,
        chargeDate: autopay.nextChargeAt,
        manageUrl: verifyBusinessUrl(),
        ...extra,
      }),
    });
  } catch (error) {
    console.error(`Badge auto-pay "${type}" email failed:`, error.message);
  }
};

// Stripe's own state, in our words.
const readSubscription = (subscription) => {
  const isCanceling = Boolean(subscription.cancel_at_period_end || subscription.cancel_at);
  let status = "active";
  if (["canceled", "incomplete_expired"].includes(subscription.status)) status = "canceled";
  else if (["past_due", "unpaid"].includes(subscription.status)) status = "past_due";
  else if (isCanceling) status = "canceling";
  const periodEnd =
    subscription.items?.data?.[0]?.current_period_end || subscription.current_period_end;
  const willCharge = LIVE_AUTOPAY_STATUSES.includes(status) && !isCanceling && periodEnd;
  return { status, nextChargeAt: willCharge ? new Date(periodEnd * 1000) : null };
};

const cancelSubscription = async (subscriptionId) => {
  try {
    await stripe.subscriptions.cancel(subscriptionId);
  } catch (error) {
    if (error.code !== "resource_missing") throw error; // already gone is fine
  }
};

// Turns auto-pay on once its checkout is complete. Safe to run again: a
// redelivered event only finishes what an earlier run left undone.
const completeAutopayCheckout = async (session) => {
  const { nomadsRequestId, tier, amountUsd } = session.metadata;
  const subscriptionId = idOf(session.subscription);
  let autopay = await VerificationAutopay.findOne({ nomadsRequestId });
  if (!autopay || !subscriptionId) return;

  const isNew = autopay.stripeSubscriptionId !== subscriptionId;
  if (isNew) {
    // An older checkout page finished after a newer one was opened. Two
    // subscriptions would charge twice, so only the latest one counts.
    if (autopay.stripeCheckoutSessionId !== session.id) {
      await cancelSubscription(subscriptionId);
      return;
    }
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    autopay = await VerificationAutopay.findOneAndUpdate(
      { _id: autopay._id, stripeSubscriptionId: autopay.stripeSubscriptionId },
      {
        $set: {
          stripeSubscriptionId: subscriptionId,
          replacedSubscriptionId: autopay.status === "canceled" ? "" : autopay.stripeSubscriptionId,
          tier,
          amount: Number(amountUsd),
          ...readSubscription(subscription),
        },
      },
      { new: true },
    );
    if (!autopay) return; // the same event is being handled at the same time
  }

  if (autopay.replacedSubscriptionId) {
    await cancelSubscription(autopay.replacedSubscriptionId);
    await VerificationAutopay.updateOne({ _id: autopay._id }, { $set: { replacedSubscriptionId: "" } });
  }
  if (isNew) await sendAutopayEmail(autopay, "on");
};

// POST /api/hostpanel/verification-requests/autopay  { companyId, requestedTier }
// Opens Stripe's page to add a card. Nothing is charged until the badge's
// current period (the free 3 months, or a paid one) is about to end.
const startVerificationAutopay = async (req, res) => {
  try {
    const { companyId, requestedTier: tier } = req.body || {};
    if (!companyId) throw httpError(400, "companyId is required");
    if (!STRIPE_INTERVALS[tier]) throw httpError(400, "requestedTier must be one of 1m, 1y");

    const request = await findApprovedRequest(companyId);
    const nomadsRequestId = String(request._id);
    const readAutopay = () =>
      VerificationAutopay.findOneAndUpdate(
        { nomadsRequestId },
        {
          $set: {
            companyId: request.companyId,
            companyName: request.companyName,
            leadName: request.fullName,
            leadEmail: request.email,
          },
        },
        { new: true, upsert: true, setDefaultsOnInsert: true },
      );
    let autopay = await readAutopay();

    // Close the last checkout page, so only one can ever be paid.
    if (autopay.stripeCheckoutSessionId) {
      const previous = await stripe.checkout.sessions.retrieve(autopay.stripeCheckoutSessionId);
      if (previous.status === "open") {
        await stripe.checkout.sessions.expire(previous.id);
      } else if (previous.status === "complete" && idOf(previous.subscription) !== autopay.stripeSubscriptionId) {
        await completeAutopayCheckout(previous); // its webhook hasn't arrived
        autopay = await readAutopay();
      }
    }
    if (LIVE_AUTOPAY_STATUSES.includes(autopay.status) && autopay.tier === tier) {
      throw httpError(409, "Auto-pay is already on for this plan.");
    }

    if (!autopay.stripeCustomerId) {
      const customer = await stripe.customers.create({
        email: request.email,
        name: request.companyName,
        metadata: { purpose: AUTOPAY_PURPOSE, nomadsRequestId },
      });
      autopay.stripeCustomerId = customer.id;
    }

    const amount = VERIFICATION_TIER_AMOUNTS_USD[tier];
    const firstChargeAt = getFirstChargeAt(request.verificationExpiresAt);
    const metadata = { purpose: AUTOPAY_PURPOSE, nomadsRequestId, tier, amountUsd: String(amount) };
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: autopay.stripeCustomerId,
      line_items: [
        {
          price_data: {
            currency: "usd",
            unit_amount: Math.round(amount * 100),
            recurring: { interval: STRIPE_INTERVALS[tier] },
            product_data: { name: `Verified Badge — ${VERIFICATION_TIER_LABELS[tier]} (${request.companyName})` },
          },
          quantity: 1,
        },
      ],
      metadata,
      subscription_data: {
        metadata,
        ...(firstChargeAt ? { trial_end: Math.floor(firstChargeAt.getTime() / 1000) } : {}),
      },
      success_url: `${verifyBusinessUrl()}/payment-result?autopay=${tier}`,
      cancel_url: verifyBusinessUrl(),
    });
    autopay.stripeCheckoutSessionId = session.id;
    await autopay.save();

    return res.status(200).json({ paymentLinkUrl: session.url });
  } catch (error) {
    return respondWithError(res, error);
  }
};

// POST /api/hostpanel/verification-requests/autopay/portal  { companyId } -> { url }
// Stripe's own page to change the card, cancel or resume.
const openVerificationAutopayPortal = async (req, res) => {
  try {
    const { companyId } = req.body || {};
    if (!companyId) throw httpError(400, "companyId is required");
    // Found through the request: its company id changes when a host is linked
    // to an existing company, our copy of it doesn't.
    const autopay = await findAutopay((await findApprovedRequest(companyId))._id);
    if (!autopay?.stripeSubscriptionId) throw httpError(404, "Auto-pay isn't set up for this company.");
    const portal = await stripe.billingPortal.sessions.create({
      customer: autopay.stripeCustomerId,
      return_url: verifyBusinessUrl(),
    });
    return res.status(200).json({ url: portal.url });
  } catch (error) {
    return respondWithError(res, error);
  }
};

// Staff rejected the company, or linking merged its request into another one:
// stop charging it. Stripe's "deleted" event then
// updates our record and emails the host.
const stopVerificationAutopay = async (nomadsRequestId) => {
  const autopay = await VerificationAutopay.findOne({
    nomadsRequestId: String(nomadsRequestId),
    status: { $in: ["active", "past_due", "canceling"] },
  }).lean();
  if (autopay) await cancelSubscription(autopay.stripeSubscriptionId);
};

// Reads the subscription fresh from Stripe, since its events can arrive out of
// order. Returns { before, after } or null when it isn't the current one.
const syncAutopay = async (subscriptionId) => {
  if (!(await VerificationAutopay.exists({ stripeSubscriptionId: subscriptionId }))) return null;
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const next = readSubscription(subscription);
  const before = await VerificationAutopay.findOneAndUpdate(
    { stripeSubscriptionId: subscriptionId },
    { $set: next },
    { new: false },
  ).lean();
  return before && { before, after: { ...before, ...next } };
};

const handleSubscriptionChange = async (subscription) => {
  const synced = await syncAutopay(subscription.id);
  if (!synced) return;
  const { before, after } = synced;
  const wasLive = LIVE_AUTOPAY_STATUSES.includes(before.status);

  let type = null;
  if (wasLive && after.status === "canceling") type = "canceling";
  else if (before.status === "canceling" && after.status === "active") type = "resumed";
  else if (wasLive && after.status === "canceled") type = "stopped";
  if (!type) return;

  const request = await fetchVerificationRequest(after.nomadsRequestId).catch(() => null);
  await sendAutopayEmail(after, type, { badgeEndsAt: request?.verificationExpiresAt });
};

const handleInvoicePaid = async (invoice, metadata) => {
  if (!(invoice.amount_paid > 0)) return; // the $0 invoice from adding the card
  if (!(await VerificationAutopay.exists({ nomadsRequestId: metadata.nomadsRequestId }))) return;

  const request = await fetchVerificationRequest(metadata.nomadsRequestId);
  const changeType = resolveChangeType(request, metadata.tier);
  const paidAtUnix = invoice.status_transitions?.paid_at;
  const link = await VerificationPaymentLink.findOneAndUpdate(
    { stripePaymentLinkId: `autopay:${invoice.id}` },
    {
      $setOnInsert: {
        nomadsRequestId: metadata.nomadsRequestId,
        companyId: request.companyId,
        companyName: request.companyName,
        leadName: request.fullName,
        leadEmail: request.email,
        tier: metadata.tier,
        previousTier: request.activeTier || null,
        isRenewal: changeType !== "initial",
        changeType,
        amount: invoice.amount_paid / 100,
        currency: invoice.currency || "usd",
        stripePaymentLinkUrl: invoice.hosted_invoice_url || verifyBusinessUrl(),
        status: "paid",
        paidAt: paidAtUnix ? new Date(paidAtUnix * 1000) : new Date(),
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );

  const periodEnd = Math.max(0, ...(invoice.lines?.data || []).map((line) => line.period?.end || 0));
  await finalizeVerificationPayment(link, {
    paymentReference: invoice.id,
    invoice,
    // Never let the badge end before Stripe can collect the next charge.
    minExpiresAt: periodEnd ? new Date(periodEnd * 1000 + CHARGE_LEAD_MS) : null,
  });
};

const handleInvoiceFailed = async (invoice, subscriptionId) => {
  const synced = await syncAutopay(subscriptionId);
  if (!synced) return; // a card declined on the checkout page itself
  await sendAutopayEmail(synced.after, "failed", {
    amount: (invoice.amount_due || 0) / 100,
    chargeDate: invoice.next_payment_attempt ? new Date(invoice.next_payment_attempt * 1000) : null,
  });
};

const getInvoiceSubscription = (invoice) => {
  const details = invoice.parent?.subscription_details || invoice.subscription_details || {};
  return { id: idOf(details.subscription || invoice.subscription), metadata: details.metadata || {} };
};

// True for every Stripe event that belongs to a badge subscription.
const isVerificationAutopayEvent = (event) => {
  const object = event.data.object;
  const metadata = object.object === "invoice" ? getInvoiceSubscription(object).metadata : object.metadata;
  return metadata?.purpose === AUTOPAY_PURPOSE;
};

// Throws when something must be retried; the webhook answers 500 and Stripe
// sends the event again.
const handleVerificationAutopayEvent = async (event) => {
  const object = event.data.object;
  switch (event.type) {
    case "checkout.session.completed":
      return completeAutopayCheckout(object);
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return handleSubscriptionChange(object);
    case "invoice.paid":
    case "invoice.payment_succeeded":
      return handleInvoicePaid(object, getInvoiceSubscription(object).metadata);
    case "invoice.payment_failed":
      return handleInvoiceFailed(object, getInvoiceSubscription(object).id);
    default:
      return undefined;
  }
};

module.exports = {
  startVerificationAutopay,
  openVerificationAutopayPortal,
  stopVerificationAutopay,
  isVerificationAutopayEvent,
  handleVerificationAutopayEvent,
};
