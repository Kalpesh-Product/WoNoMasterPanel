const Workspace = require("../models/hostCompany/Workspace");
const { getDefaultEnabledModuleIdsForWorkspace } = require("../config/hostWorkspaceModuleCatalog");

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
    "_id businessTypes planStartDate preDowngradeEnabledModuleIds",
  );
  const normalizedCustomModuleIds = normalizeModuleIds(customModuleIds);

  const results = await Promise.all(
    workspaces.map((workspace) => {
      const set = {
        selectedPlan: normalizedPlan,
        purchasedPlan: normalizedPlan,
        billingCycle: billingCycle === "annual" ? "annual" : "monthly",
        planStatus: "active",
        // Plan Started shows the current billing period, not the first
        // trial/subscription start. Each renewal moves it to the new period
        // start (e.g. 18 Dec -> 18 Jan), matching Plan Expires.
        planStartDate: periodStart || workspace.planStartDate || paidAt,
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

module.exports = {
  activatePaidPlanForCompany,
  buildCompanyWorkspaceMatch,
  buildPaidPlanModuleIds,
  normalizeModuleIds,
};
