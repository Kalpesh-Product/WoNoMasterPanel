const schedule = require("node-schedule");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
const HostLeadCompany = require("../models/hostCompany/hostLeadCompany");
const { sendMail } = require("../config/nodemailerConfig");
const { buildPlanDowngradedEmail, buildTrialEndedEmail } = require("../utils/emailTemplates");
const { getDefaultEnabledModuleIdsForPlan, buildCatalogIndex } = require("../config/hostWorkspaceModuleCatalog");
const { findExpiredCompanies, downgradeWorkspaceToBasic } = require("../services/planExpiryService");
const { startDuePeriods } = require("../services/planActivationService");
const { handleSubscriptionInvoicePaid } = require("../controllers/planPaymentControllers");

const PLAN_LABELS = { professional: "Professional Plan", custom: "Custom Plan" };

const resolveModulesLost = (plan) => {
  const planIds = new Set(getDefaultEnabledModuleIdsForPlan(plan));
  const basicIds = new Set(getDefaultEnabledModuleIdsForPlan("basic"));
  const index = buildCatalogIndex();
  const lost = [];
  for (const id of planIds) {
    if (basicIds.has(id)) continue;
    lost.push(index.get(id)?.label || id);
  }
  return lost;
};

// Our copy of a subscription can be out of date when a webhook was missed, so
// Stripe has the last word. Paid: the missed invoice is applied now, which
// moves the expiry date. If Stripe can't be asked this throws and the company
// is left alone until the next run.
const isStillPaidAtStripe = async (subscriptionId) => {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
    expand: ["latest_invoice"],
  });
  if (!["active", "trialing"].includes(subscription.status)) return false;
  const invoice = subscription.latest_invoice;
  if (invoice?.status === "paid" && invoice.billing_reason !== "subscription_create") {
    await handleSubscriptionInvoicePaid(invoice, { notify: false });
  }
  return true;
};

// Every hour at :30, so one missed run doesn't leave an expired plan open for
// another day (:30 keeps clear of the 06:00 reminder job). Moves a company to Basic once its plan ended more than
// PLAN_GRACE_DAYS ago with no renewal, and turns off everyone but the founder.
// Paying, or claiming free days, pushes planExpiryDate forward and undoes it.
// Tenants, bookings, finance data etc. are never touched. See
// services/planExpiryService.js for who counts as expired. Also starts the new
// period of companies that renewed early.
schedule.scheduleJob({ rule: "30 * * * *", tz: "UTC" }, async () => {
  try {
    await startDuePeriods();
  } catch (error) {
    console.error("Could not start early-renewed plan periods:", error.message);
  }
  try {
    for (const { companyId, units, subscriptionId } of await findExpiredCompanies()) {
      try {
        if (subscriptionId && (await isStillPaidAtStripe(subscriptionId))) continue;
        for (const unit of units) await downgradeWorkspaceToBasic(unit);

        const previousPlan = units.some((unit) => unit.selectedPlan === "custom")
          ? "custom"
          : "professional";
        const wasTrialing = units.every((unit) => unit.isTrialing);
        const modulesLost = resolveModulesLost(previousPlan);
        const { businessName } = units[0];

        // hasUsedTrial is NOT touched here — it stays permanently true once a
        // trial has ever been claimed, so a company gets exactly one trial.
        const lead = await HostLeadCompany.findOneAndUpdate(
          { companyId },
          {
            $set: {
              ...(subscriptionId ? { subscriptionStatus: "canceled", stripeSubscriptionId: "" } : {}),
              ...(wasTrialing
                ? { isTrialActive: false, subscriptionStatus: "" }
                : { upgradeStatus: "downgraded" }),
            },
            $push: { planEvents: { type: "moved_to_basic", plan: previousPlan } },
          },
        ).lean();
        await sendMail({
          to: lead?.pocEmail,
          ...(wasTrialing
            ? buildTrialEndedEmail({
                customerName: lead?.pocName || businessName,
                companyName: businessName,
                modulesLost,
              })
            : buildPlanDowngradedEmail({
                customerName: lead?.pocName || businessName,
                companyName: businessName,
                previousPlanLabel: PLAN_LABELS[previousPlan],
                modulesLost,
              })),
        });
      } catch (itemError) {
        console.error(`Plan downgrade failed for company ${companyId}:`, itemError.message);
      }
    }
  } catch (error) {
    console.error("Plan downgrade job failed:", error.message);
  }
});

module.exports = {}; // required for its scheduling side effect only
