const Workspace = require("../models/hostCompany/Workspace");
const WorkspaceMember = require("../models/hostCompany/WorkspaceMember");
const HostLeadCompany = require("../models/hostCompany/hostLeadCompany");
const HostUser = require("../models/hostCompany/hostUser");
const {
  PLAN_GRACE_DAYS,
  getDefaultEnabledModuleIdsForPlan,
  getDefaultEnabledModuleIdsForWorkspace,
} = require("../config/hostWorkspaceModuleCatalog");

const DAY_MS = 24 * 60 * 60 * 1000;
const PAID_PLANS = ["professional", "custom"];
// Same cap HostPanel enforces (ACCOUNT_ACTIVE_USER_LIMIT_BY_PLAN, accountPlan.ts).
const PROFESSIONAL_USER_LIMIT = 5;

const addDays = (date, days) => new Date(new Date(date).getTime() + days * DAY_MS);

const isLapsed = (workspace) =>
  workspace.selectedPlan === "basic" && workspace.planStatus === "expired_downgraded";

// Companies whose plan ended more than PLAN_GRACE_DAYS ago, with the units to
// downgrade. With `subscriptionId` set, our records say Stripe still charges
// this company, so the caller has to ask Stripe before downgrading it.
const findExpiredCompanies = async (now = new Date()) => {
  const cutoff = addDays(now, -PLAN_GRACE_DAYS);
  const companyIds = await Workspace.distinct("companyId", {
    selectedPlan: { $in: PAID_PLANS },
    planExpiryDate: { $lt: cutoff },
    isDeleted: { $ne: true },
  });
  const autopayLeads = await HostLeadCompany.find({
    companyId: { $in: companyIds },
    stripeSubscriptionId: { $nin: ["", null] },
    subscriptionStatus: { $nin: ["past_due", "canceled"] },
  })
    .select("companyId stripeSubscriptionId")
    .lean();
  const subscriptionIds = new Map(
    autopayLeads.map((lead) => [lead.companyId, lead.stripeSubscriptionId]),
  );

  const companies = [];
  for (const companyId of companyIds) {
    // The plan belongs to the company, so all its paid units go together. Left
    // on the plan, one of them would let HostPanel's login sync lift the whole
    // account back up for free.
    const units = await Workspace.find({
      companyId,
      selectedPlan: { $in: PAID_PLANS },
      isDeleted: { $ne: true },
    });
    // A later date on any unit means the company did renew.
    if (units.some((unit) => unit.planExpiryDate >= cutoff)) continue;
    companies.push({ companyId, units, subscriptionId: subscriptionIds.get(companyId) || null });
  }
  return companies;
};

// Moves one unit to Basic and turns off everyone except the founder. The
// members go first: if that fails, the unit still counts as expired and the
// next run retries it. `status` is left alone on purpose, so "disabled"
// keeps meaning "turned off by the founder" (see restoreTeamAccess).
const downgradeWorkspaceToBasic = async (workspace) => {
  await WorkspaceMember.updateMany(
    { workspace: workspace._id, user: { $ne: workspace.owner }, isActive: true },
    { $set: { isActive: false, disabledByPlanExpiry: true } },
  );
  // HostPanel unlocks any id in enabledModuleIds whatever the plan is, so the
  // list itself is cut back. The snapshot brings it back on renewal.
  await Workspace.updateOne(
    { _id: workspace._id },
    {
      $set: {
        selectedPlan: "basic",
        planStatus: "expired_downgraded",
        // A trial was never bought, so it leaves purchasedPlan alone.
        purchasedPlan: workspace.isTrialing ? workspace.purchasedPlan : workspace.selectedPlan,
        enabledModuleIds: getDefaultEnabledModuleIdsForPlan("basic"),
        preDowngradeEnabledModuleIds: workspace.enabledModuleIds || [],
        isTrialing: false,
      },
    },
  );
};

// Gives access back to the members the expiry turned off. Anyone the founder
// or HR disabled (status "disabled") and deleted accounts stay off.
const restoreTeamAccess = async (workspaces, plan) => {
  if (!PAID_PLANS.includes(plan)) return 0;
  const workspaceIds = workspaces.filter((ws) => ws.isActive !== false).map((ws) => ws._id);
  if (!workspaceIds.length) return 0;

  const locked = await WorkspaceMember.find({
    workspace: { $in: workspaceIds },
    isActive: false,
    disabledByPlanExpiry: true,
    status: { $ne: "disabled" },
  })
    .select("user")
    .lean();
  if (!locked.length) return 0;

  const deletedIds = new Set(
    (
      await HostUser.distinct("_id", { _id: { $in: locked.map((m) => m.user) }, isDeleted: true })
    ).map(String),
  );
  const returning = locked.filter((member) => !deletedIds.has(String(member.user)));

  if (plan === "professional") {
    const active = await WorkspaceMember.distinct("user", {
      workspace: { $in: workspaceIds },
      isActive: true,
    });
    const total = new Set([...active, ...returning.map((m) => m.user)].map(String)).size;
    // A bigger Custom team that came back on Professional: the founder picks
    // who returns from the Users page.
    if (total > PROFESSIONAL_USER_LIMIT) return 0;
  }

  await WorkspaceMember.updateMany(
    { _id: { $in: returning.map((m) => m._id) } },
    { $set: { isActive: true, disabledByPlanExpiry: false } },
  );
  return returning.length;
};

// A paid plan with no expiry on any unit never ends, so free days would only
// put an end date on it.
const hasOpenEndedPlan = (units) => {
  const paid = units.filter((unit) => PAID_PLANS.includes(unit.selectedPlan));
  return paid.length > 0 && !paid.some((unit) => unit.planExpiryDate);
};

// Free days from staff continue the plan each unit is on, or had before it
// lapsed, with the same modules. Units that never had a paid plan get
// Professional as a trial. Days are added to whatever time is still left.
const buildFreeExtension = (units, { now = new Date(), durationDays }) => {
  const currentEnds = units
    .filter((unit) => PAID_PLANS.includes(unit.selectedPlan) && unit.planExpiryDate)
    .map((unit) => new Date(unit.planExpiryDate).getTime());
  const expiryDate = addDays(Math.max(now.getTime(), ...currentEnds), durationDays);
  const isStillRunning = currentEnds.some((end) => end > now.getTime());

  const updates = units.map((unit) => {
    const onPaidPlan = PAID_PLANS.includes(unit.selectedPlan);
    const lapsed = isLapsed(unit);
    const plan = onPaidPlan
      ? unit.selectedPlan
      : lapsed && unit.purchasedPlan === "custom"
        ? "custom"
        : "professional";
    const isTrialing = onPaidPlan
      ? Boolean(unit.isTrialing)
      : !(lapsed && PAID_PLANS.includes(unit.purchasedPlan));
    return {
      _id: unit._id,
      set: {
        selectedPlan: plan,
        planStatus: "active",
        // After an expiry the days are a new period, not more of the old one.
        ...(onPaidPlan && isStillRunning ? {} : { planStartDate: now }),
        planExpiryDate: expiryDate,
        planExpiryWarningSentAt: null,
        isTrialing,
        enabledModuleIds: Array.from(
          new Set([
            ...getDefaultEnabledModuleIdsForWorkspace(plan, unit.businessTypes),
            ...(plan === "custom" ? unit.customPlanModuleIds || [] : []),
            ...((lapsed ? unit.preDowngradeEnabledModuleIds : unit.enabledModuleIds) || []),
          ]),
        ),
        preDowngradeEnabledModuleIds: [],
      },
    };
  });

  return {
    expiryDate,
    updates,
    plan: updates.some(({ set }) => set.selectedPlan === "custom") ? "custom" : "professional",
    isTrial: updates.every(({ set }) => set.isTrialing),
  };
};

module.exports = {
  findExpiredCompanies,
  downgradeWorkspaceToBasic,
  restoreTeamAccess,
  hasOpenEndedPlan,
  buildFreeExtension,
};
