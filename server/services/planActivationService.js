const Workspace = require("../models/hostCompany/Workspace");
const PlanPaymentLink = require("../models/PlanPaymentLink");
const { getDefaultEnabledModuleIdsForWorkspace } = require("../config/hostWorkspaceModuleCatalog");
const { restoreTeamAccess } = require("./planExpiryService");

const escapeRegex = (value = "") => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeModuleIds = (value = []) =>
  Array.from(
    new Set(
      (Array.isArray(value) ? value : [])
        .map((id) => String(id || "").trim())
        .filter(Boolean),
    ),
  );

const buildPaidPlanModuleIds = ({
  plan,
  businessTypes = [],
  customModuleIds = [],
  preDowngradeEnabledModuleIds = [],
}) => {
  const normalizedPlan = String(plan || "").trim().toLowerCase();
  const defaults = getDefaultEnabledModuleIdsForWorkspace(normalizedPlan, businessTypes);

  // A Custom payment represents the exact module selection priced into that
  // payment link. Do not restore stale pre-downgrade Custom modules that are
  // absent from the new quote. For other plans, restoration is intentional.
  const restored =
    normalizedPlan === "custom"
      ? normalizeModuleIds(customModuleIds)
      : normalizeModuleIds(preDowngradeEnabledModuleIds);

  return normalizeModuleIds([...defaults, ...restored]);
};

const buildCompanyWorkspaceMatch = ({ companyId, companyName, workspaceId }) => {
  const orClauses = [];
  const normalizedCompanyId = String(companyId || "").trim();
  const normalizedCompanyName = String(companyName || "").trim();

  if (normalizedCompanyId) {
    orClauses.push({
      companyId: {
        $regex: new RegExp(`^${escapeRegex(normalizedCompanyId)}(?:$|-)`, "i"),
      },
    });
  } else if (normalizedCompanyName) {
    orClauses.push({
      businessName: {
        $regex: new RegExp(`^${escapeRegex(normalizedCompanyName)}$`, "i"),
      },
    });
  }
  if (workspaceId) orClauses.push({ _id: workspaceId });

  return orClauses.length
    ? { $or: orClauses, isDeleted: { $ne: true } }
    : null;
};

const activatePaidPlanForCompany = async ({
  companyId,
  companyName,
  workspaceId = null,
  plan,
  billingCycle = "monthly",
  paidAt = new Date(),
  periodStart = null,
  periodEnd = null,
  customModuleIds = [],
  customPlanMonthlyPriceUsd,
}) => {
  const normalizedPlan = String(plan || "").trim().toLowerCase();
  if (!["basic", "professional", "custom"].includes(normalizedPlan)) {
    throw new Error(`Unsupported paid plan: ${plan}`);
  }

  const match = buildCompanyWorkspaceMatch({ companyId, companyName, workspaceId });
  if (!match) return { matchedCount: 0, modifiedCount: 0 };

  // Plans are account-level. Include disabled units so they do not come back
  // on the previous plan when re-enabled; only soft-deleted units are skipped.
  const workspaces = await Workspace.find(match).select(
    "_id isActive businessTypes planStartDate preDowngradeEnabledModuleIds",
  );
  const normalizedCustomModuleIds = normalizeModuleIds(customModuleIds);
  // Paid before the current period ends: startDuePeriods moves the start date
  // once the new period begins.
  const isPaidEarly = Boolean(periodStart) && new Date(periodStart) > new Date();

  // Before the plan flips: a failure here leaves the payment unapplied, so the
  // webhook retry runs both steps again.
  await restoreTeamAccess(workspaces, normalizedPlan);

  const results = await Promise.all(
    workspaces.map((workspace) => {
      const set = {
        selectedPlan: normalizedPlan,
        purchasedPlan: normalizedPlan,
        billingCycle: billingCycle === "annual" ? "annual" : "monthly",
        planStatus: "active",
        // Plan Started shows the current billing period, not the first
        // trial/subscription start. Each renewal moves it to the new period
        // start (e.g. 18 Dec -> 18 Jan), never to a date still to come.
        planStartDate: (!isPaidEarly && periodStart) || workspace.planStartDate || paidAt,
        planLastPaidAt: paidAt,
        planExpiryWarningSentAt: null,
        isTrialing: false,
        enabledModuleIds: buildPaidPlanModuleIds({
          plan: normalizedPlan,
          businessTypes: workspace.businessTypes,
          customModuleIds: normalizedCustomModuleIds,
          preDowngradeEnabledModuleIds: workspace.preDowngradeEnabledModuleIds,
        }),
        preDowngradeEnabledModuleIds: [],
        customPlanModuleIds: normalizedPlan === "custom" ? normalizedCustomModuleIds : [],
        customPlanMonthlyPriceUsd:
          normalizedPlan === "custom" && Number.isFinite(Number(customPlanMonthlyPriceUsd))
            ? Number(customPlanMonthlyPriceUsd)
            : null,
      };
      if (periodEnd) set.planExpiryDate = periodEnd;

      return Workspace.updateOne({ _id: workspace._id }, { $set: set });
    }),
  );

  return {
    matchedCount: workspaces.length,
    modifiedCount: results.reduce(
      (total, result) => total + Number(result?.modifiedCount || 0),
      0,
    ),
  };
};

// Moves Plan Started to the new period for companies that renewed early, once
// that period begins. Safe to repeat: a start date only ever moves forward.
// shortcut: looks back 7 days, widen it if the job can be down for longer.
const startDuePeriods = async (now = new Date()) => {
  const links = await PlanPaymentLink.find({
    status: "paid",
    changeType: { $ne: "free_days" },
    workspaceAppliedAt: { $ne: null },
    periodStart: { $gt: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000), $lte: now },
  })
    .select("companyId companyName workspaceId periodStart")
    .lean();
  for (const link of links) {
    const match = buildCompanyWorkspaceMatch(link);
    if (!match) continue;
    await Workspace.updateMany(
      {
        ...match,
        selectedPlan: { $in: ["professional", "custom"] },
        planStartDate: { $lt: link.periodStart },
      },
      { $set: { planStartDate: link.periodStart } },
    );
  }
};

module.exports = {
  activatePaidPlanForCompany,
  startDuePeriods,
  buildCompanyWorkspaceMatch,
  buildPaidPlanModuleIds,
  normalizeModuleIds,
};
