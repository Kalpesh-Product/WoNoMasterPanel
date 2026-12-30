const DAY_MS = 24 * 60 * 60 * 1000;

const time = (value) => (value ? new Date(value).getTime() : 0);

// Everything that happened to one company's plan, newest first. Payments and
// card trials come from PlanPaymentLink, the rest from lead.planEvents. What
// happened before planEvents existed is filled in from the lead's own trial
// and free-days fields. "expired" is never stored: it is any date a covered
// period ended with nothing following it.
const buildPlanTimeline = ({ lead, workspace, links = [], now = new Date() }) => {
  const events = (lead?.planEvents || []).map((event) => ({ ...event }));
  const has = (type) => events.some((event) => event.type === type);

  for (const link of links) {
    // Claimed free days are already in planEvents, with their invoice.
    if (link.status !== "paid" || link.changeType === "free_days") continue;
    const isTrial = link.changeType === "initial" && !link.amount;
    events.push({
      type: isTrial ? "trial_started" : link.changeType === "initial" ? "purchased" : link.changeType,
      plan: link.plan,
      at: link.paidAt || link.createdAt,
      periodStart: link.periodStart,
      periodEnd: link.periodEnd,
      amount: link.amount,
      billingCycle: link.billingCycle,
      invoiceUrl: link.hostedInvoiceUrl || link.invoicePdfUrl || null,
    });
  }

  if (
    lead?.trialStartAt &&
    !events.some(
      (event) =>
        ["trial_started", "free_days_claimed"].includes(event.type) &&
        Math.abs(time(event.at) - time(lead.trialStartAt)) < DAY_MS,
    )
  ) {
    events.push({
      type: "trial_started",
      plan: "professional",
      at: lead.trialStartAt,
      periodStart: lead.trialStartAt,
      periodEnd: lead.trialEndAt,
    });
  }

  const offer = lead?.bonusTrialOffer;
  if (offer?.setAt && (offer.active || offer.claimedAt) && !has("free_days_offered")) {
    events.push({
      type: "free_days_offered",
      at: offer.setAt,
      days: offer.durationDays,
      byEmail: offer.setByEmail,
    });
  }
  if (offer?.claimedAt && !has("free_days_claimed")) {
    events.push({ type: "free_days_claimed", at: offer.claimedAt, days: offer.durationDays });
  }

  const periods = events
    .filter((event) => event.periodEnd)
    .map((event) => ({
      plan: event.plan,
      start: time(event.periodStart || event.at),
      end: time(event.periodEnd),
    }))
    .sort((a, b) => a.start - b.start);
  let covered = null;
  const addExpiry = () => {
    if (covered && covered.end < now.getTime()) {
      events.push({ type: "expired", plan: covered.plan, at: new Date(covered.end) });
    }
  };
  for (const period of periods) {
    // A day of slack: Stripe's own dates can differ from ours by a few hours.
    if (covered && period.start > covered.end + DAY_MS) addExpiry();
    else if (covered && period.end < covered.end) continue;
    covered = period;
  }
  // The workspace's date wins for the latest period: staff can have moved it.
  if (covered && time(workspace?.planExpiryDate) > covered.end) {
    covered = { ...covered, end: time(workspace.planExpiryDate) };
  }
  addExpiry();

  // The earlier one: a company can pay before its first unit exists.
  const [joinedAt] = [workspace?.createdAt, lead?.createdAt]
    .filter(Boolean)
    .sort((a, b) => time(a) - time(b));
  if (joinedAt) events.push({ type: "joined", plan: workspace ? "basic" : null, at: joinedAt });

  return events
    .filter((event) => event.at)
    .sort((a, b) => time(b.at) - time(a.at));
};

module.exports = { buildPlanTimeline };
