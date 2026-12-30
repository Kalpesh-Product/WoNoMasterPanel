const ModulePricing = require("../models/hostCompany/ModulePricing");
const PlanPricingSettings = require("../models/hostCompany/PlanPricingSettings");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

const getOrCreatePlanPricingSettings = async () => {
  let settings = await PlanPricingSettings.findOne({ singletonKey: "default" });
  if (!settings) {
    settings = await PlanPricingSettings.create({ singletonKey: "default" });
  }
  return settings;
};

const listModulePricing = () =>
  ModulePricing.find().sort({ itemType: 1, label: 1 }).lean();

// Department rows are paid bundles. Persist the department id for pricing,
// plus every module it contains for entitlement checks. A Set keeps the
// resulting selection canonical when modules are also picked individually.
const expandCustomPlanModuleIdsFromRows = (moduleIds = [], departmentRows = []) => {
  const selected = new Set(
    (Array.isArray(moduleIds) ? moduleIds : [])
      .map((id) => String(id || "").trim())
      .filter(Boolean),
  );
  if (!selected.size) return [];

  departmentRows.forEach((department) => {
    if (!selected.has(String(department.itemId || "").trim())) return;
    (department.includesModuleIds || []).forEach((id) => {
      const normalized = String(id || "").trim();
      if (normalized) selected.add(normalized);
    });
  });
  return Array.from(selected);
};

const expandCustomPlanModuleIds = async (moduleIds = []) => {
  const normalizedIds = (Array.isArray(moduleIds) ? moduleIds : [])
    .map((id) => String(id || "").trim())
    .filter(Boolean);
  if (!normalizedIds.length) return [];

  const departments = await ModulePricing.find({
    itemType: "department",
    itemId: { $in: normalizedIds },
  })
    .select("itemId includesModuleIds")
    .lean();
  return expandCustomPlanModuleIdsFromRows(normalizedIds, departments);
};

const upsertModulePricing = async ({
  itemType,
  itemId,
  label,
  priceUsd,
  includesModuleIds,
  updatedByEmail,
}) => {
  if (!itemId) throw new Error("itemId is required");
  return ModulePricing.findOneAndUpdate(
    { itemId },
    {
      $set: {
        itemType,
        label,
        priceUsd,
        includesModuleIds: Array.isArray(includesModuleIds) ? includesModuleIds : [],
        updatedByEmail: updatedByEmail || "",
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );
};

const deleteModulePricing = (itemId) => ModulePricing.deleteOne({ itemId });

const updatePlanPricingSettings = async ({
  professionalPlanPriceUsd,
  professionalAnnualPlanPriceUsd,
  basicPlanPriceUsd,
  basicPlanAnnualPriceUsd,
  basicFreeDurationMonths,
  freeTrialEnabled,
  freeTrialDurationDays,
  activeTrialPromotionCodeId,
  updatedByEmail,
}) => {
  const settings = await getOrCreatePlanPricingSettings();
  if (professionalPlanPriceUsd != null) settings.professionalPlanPriceUsd = professionalPlanPriceUsd;
  if (professionalAnnualPlanPriceUsd != null) {
    settings.professionalAnnualPlanPriceUsd = professionalAnnualPlanPriceUsd;
  }
  if (basicPlanPriceUsd != null) settings.basicPlanPriceUsd = basicPlanPriceUsd;
  if (basicPlanAnnualPriceUsd != null) settings.basicPlanAnnualPriceUsd = basicPlanAnnualPriceUsd;
  if (basicFreeDurationMonths != null) settings.basicFreeDurationMonths = Number(basicFreeDurationMonths);
  if (freeTrialEnabled != null) settings.freeTrialEnabled = Boolean(freeTrialEnabled);
  if (freeTrialDurationDays != null) settings.freeTrialDurationDays = Number(freeTrialDurationDays);
  // "" (the "None" option) is a valid, meaningful value here — turns
  // auto-apply off — so this checks undefined specifically, not != null.
  if (activeTrialPromotionCodeId !== undefined) {
    settings.activeTrialPromotionCodeId = String(activeTrialPromotionCodeId || "").trim();
  }
  if (updatedByEmail) settings.updatedByEmail = updatedByEmail;
  await settings.save();
  return settings;
};

const getActiveTrialPromotionCodeId = async () => {
  const settings = await getOrCreatePlanPricingSettings();
  return settings.activeTrialPromotionCodeId || "";
};

// Makes the free trial's first charge actually $0 — a real $199 invoice
// discounted to $0 (full line-item breakdown visible), not Stripe's own
// trial_period_days (which skips billing entirely and shows a blank
// "free trial" placeholder with no price to discount). Created once and
// reused forever; "once" means it applies to exactly one invoice ever
// per subscription, so the second real charge is always full price.
const getOrCreateSystemFreeTrialCoupon = async () => {
  const settings = await getOrCreatePlanPricingSettings();
  if (settings.systemFreeTrialCouponId) {
    try {
      const existing = await stripe.coupons.retrieve(settings.systemFreeTrialCouponId);
      if (!existing.deleted) return existing.id;
    } catch (error) {
      // Deleted/missing on Stripe's side — fall through and recreate.
    }
  }
  const coupon = await stripe.coupons.create({ percent_off: 100, duration: "once" });
  settings.systemFreeTrialCouponId = coupon.id;
  await settings.save();
  return coupon.id;
};

const getProfessionalPlanPriceUsd = async () => {
  const settings = await getOrCreatePlanPricingSettings();
  return settings.professionalPlanPriceUsd;
};

// The FULL yearly total for an annual cycle (e.g. $1,999/yr). Falls back to
// 12× the monthly rate (i.e. no discount) when staff hasn't set one, so
// display/number-crunching never breaks on an unset value.
const getProfessionalAnnualPlanPriceUsd = async () => {
  const settings = await getOrCreatePlanPricingSettings();
  const annual = Number(settings.professionalAnnualPlanPriceUsd);
  return Number.isFinite(annual) && annual > 0
    ? annual
    : Math.round(
        Number(settings.professionalPlanPriceUsd) *
          MONTHS_PER_BILLING_CYCLE *
          100,
      ) / 100;
};

// Basic plan is free ($0) unless/until staff set a price here — nothing in
// the app reads these yet (Basic billing is a future toggle), but the
// numbers can already be set from Master Panel.
const getBasicPlanPriceUsd = async () => {
  const settings = await getOrCreatePlanPricingSettings();
  return settings.basicPlanPriceUsd;
};

const getBasicAnnualPlanPriceUsd = async () => {
  const settings = await getOrCreatePlanPricingSettings();
  const annual = Number(settings.basicPlanAnnualPriceUsd);
  return Number.isFinite(annual) && annual > 0
    ? annual
    : Math.round(Number(settings.basicPlanPriceUsd) * MONTHS_PER_BILLING_CYCLE * 100) / 100;
};

// Both rates in one call for public endpoints that serve the pricing cards.
const getProfessionalPlanPricing = async () => {
  const settings = await getOrCreatePlanPricingSettings();
  const annual = Number(settings.professionalAnnualPlanPriceUsd);
  return {
    professionalPlanPriceUsd: settings.professionalPlanPriceUsd,
    // Number(null) is 0 and Number.isFinite(0) is true, so the > 0 guard is
    // what stops an unset (null) field from leaking "$0" to public pages.
    professionalAnnualPlanPriceUsd:
      Number.isFinite(annual) && annual > 0
        ? annual
        : settings.professionalPlanPriceUsd,
  };
};

// Basic's equivalent of getProfessionalPlanPricing, for the same public
// endpoint. 0 is a valid "still free" value here (unlike Professional,
// which is never meant to be $0) — callers treat 0/null the same way:
// "nothing to show, keep the static copy".
const getBasicPlanPricing = async () => {
  const settings = await getOrCreatePlanPricingSettings();
  const annual = Number(settings.basicPlanAnnualPriceUsd);
  return {
    basicPlanPriceUsd: settings.basicPlanPriceUsd,
    basicPlanAnnualPriceUsd:
      Number.isFinite(annual) && annual > 0 ? annual : settings.basicPlanPriceUsd,
  };
};

const getFreeTrialConfig = async () => {
  const settings = await getOrCreatePlanPricingSettings();
  return {
    freeTrialEnabled: Boolean(settings.freeTrialEnabled),
    freeTrialDurationDays: settings.freeTrialDurationDays,
  };
};

// Multiplier applied to a monthly figure when billing annually.
const MONTHS_PER_BILLING_CYCLE = 12;

// priceOverrides: optional { [itemId]: negotiatedPriceUsd } staff can set
// per lead — replaces that line's listed price for THIS quote only, never
// the shared Plan Pricing settings. overallDiscountUsd: a flat $ amount
// taken off the subtotal after line-item overrides, clamped so it can never
// push the total below $0 or exceed the subtotal itself.
const buildCustomPlanPricingBreakdownFromRows = ({
  moduleIds = [],
  settings,
  pricingRows,
  priceOverrides = {},
  overallDiscountUsd = 0,
}) => {
  const uniqueIds = new Set((Array.isArray(moduleIds) ? moduleIds : []).map(String));
  const departmentRows = pricingRows.filter((row) => row.itemType === "department");
  const moduleRows = pricingRows.filter((row) => row.itemType === "module");
  const moduleById = new Map(moduleRows.map((row) => [row.itemId, row]));

  // A per-line override can only ever discount — never push a line's price
  // ABOVE its listed rate (that would be a markup, not a discount) — and
  // never below $0.
  const overrideFor = (itemId, listedPriceUsd) => {
    const raw = priceOverrides && priceOverrides[itemId];
    const overridden = Number(raw);
    return raw != null && raw !== "" && Number.isFinite(overridden)
      ? Math.min(Math.max(0, overridden), listedPriceUsd)
      : listedPriceUsd;
  };

  const idsCoveredByDepartmentBundle = new Set();
  const lineItems = [];
  let basePriceUsd = Number(settings.professionalPlanPriceUsd || 0);
  let subtotalBeforeOverallDiscountUsd = basePriceUsd;

  for (const dept of departmentRows) {
    const bundleIds = dept.includesModuleIds || [];
    const isDirectlySelected = uniqueIds.has(dept.itemId);
    const isFullySelected = bundleIds.length > 0 && bundleIds.every((id) => uniqueIds.has(id));
    if (isDirectlySelected || isFullySelected) {
      const listedPriceUsd = Number(dept.priceUsd || 0);
      const effectivePriceUsd = overrideFor(dept.itemId, listedPriceUsd);
      lineItems.push({
        itemId: dept.itemId,
        label: dept.label || dept.itemId,
        itemType: "department",
        priceUsd: listedPriceUsd,
        effectivePriceUsd,
        discountUsd: Math.round((listedPriceUsd - effectivePriceUsd) * 100) / 100,
        includesModuleIds: bundleIds,
      });
      subtotalBeforeOverallDiscountUsd += effectivePriceUsd;
      bundleIds.forEach((id) => idsCoveredByDepartmentBundle.add(id));
      idsCoveredByDepartmentBundle.add(dept.itemId);
    }
  }

  for (const id of uniqueIds) {
    if (idsCoveredByDepartmentBundle.has(id)) continue;
    const row = moduleById.get(id);
    if (!row) continue;
    const listedPriceUsd = Number(row.priceUsd || 0);
    const effectivePriceUsd = overrideFor(row.itemId, listedPriceUsd);
    lineItems.push({
      itemId: row.itemId,
      label: row.label || row.itemId,
      itemType: "module",
      priceUsd: listedPriceUsd,
      effectivePriceUsd,
      discountUsd: Math.round((listedPriceUsd - effectivePriceUsd) * 100) / 100,
      includesModuleIds: [],
    });
    subtotalBeforeOverallDiscountUsd += effectivePriceUsd;
  }

  subtotalBeforeOverallDiscountUsd = Math.round(subtotalBeforeOverallDiscountUsd * 100) / 100;
  const requestedOverallDiscountUsd = Number(overallDiscountUsd);
  const clampedOverallDiscountUsd = Math.min(
    Math.max(0, Number.isFinite(requestedOverallDiscountUsd) ? requestedOverallDiscountUsd : 0),
    subtotalBeforeOverallDiscountUsd,
  );

  return {
    basePriceUsd,
    lineItems,
    subtotalBeforeOverallDiscountUsd,
    overallDiscountUsd: Math.round(clampedOverallDiscountUsd * 100) / 100,
    totalMonthlyPriceUsd:
      Math.round((subtotalBeforeOverallDiscountUsd - clampedOverallDiscountUsd) * 100) / 100,
  };
};

// Computes a Custom plan's live monthly price: the SAME Professional plan
// price (Custom includes the full Professional module set, so it starts
// from that same number, never a separately-set "Custom base price") plus
// selected add-on modules, preferring a department's discounted bundle
// price over summing its individual module ids whenever every id in that
// bundle is selected. Always reads current staff-set prices from the DB —
// nothing is cached or hardcoded, so a mid-cycle price change (to either
// the Professional price or any add-on) is reflected the next time this is
// called (e.g. for the next renewal link), never retroactively on a
// payment link/invoice that's already been created.
const computeCustomPlanMonthlyPrice = async (moduleIds = [], priceOverrides = {}, overallDiscountUsd = 0) => {
  const [settings, pricingRows] = await Promise.all([
    getOrCreatePlanPricingSettings(),
    ModulePricing.find().lean(),
  ]);

  return buildCustomPlanPricingBreakdownFromRows({
    moduleIds,
    settings,
    pricingRows,
    priceOverrides,
    overallDiscountUsd,
  }).totalMonthlyPriceUsd;
};

const getCustomPlanPricingBreakdown = async (moduleIds = [], priceOverrides = {}, overallDiscountUsd = 0) => {
  const [settings, pricingRows] = await Promise.all([
    getOrCreatePlanPricingSettings(),
    ModulePricing.find().lean(),
  ]);
  return buildCustomPlanPricingBreakdownFromRows({
    moduleIds,
    settings,
    pricingRows,
    priceOverrides,
    overallDiscountUsd,
  });
};

// Total due for a single billing cycle of a Custom plan: the monthly figure
// for monthly billing, or 12× that when the host picked yearly billing.
// Discounts (priceOverrides/overallDiscountUsd) are applied to the monthly
// figure BEFORE the annual multiplier, so "annual = 12x monthly" still holds
// for a discounted quote.
const computeCustomPlanPrice = async (
  moduleIds = [],
  billingCycle = "monthly",
  priceOverrides = {},
  overallDiscountUsd = 0,
) => {
  const monthly = await computeCustomPlanMonthlyPrice(moduleIds, priceOverrides, overallDiscountUsd);
  return String(billingCycle || "").toLowerCase() === "annual"
    ? Math.round(monthly * MONTHS_PER_BILLING_CYCLE * 100) / 100
    : monthly;
};

module.exports = {
  buildCustomPlanPricingBreakdownFromRows,
  getOrCreatePlanPricingSettings,
  listModulePricing,
  expandCustomPlanModuleIds,
  expandCustomPlanModuleIdsFromRows,
  upsertModulePricing,
  deleteModulePricing,
  updatePlanPricingSettings,
  getProfessionalPlanPriceUsd,
  getProfessionalAnnualPlanPriceUsd,
  getBasicPlanPriceUsd,
  getBasicAnnualPlanPriceUsd,
  getBasicPlanPricing,
  getActiveTrialPromotionCodeId,
  getOrCreateSystemFreeTrialCoupon,
  getProfessionalPlanPricing,
  getFreeTrialConfig,
  getCustomPlanPricingBreakdown,
  computeCustomPlanMonthlyPrice,
  computeCustomPlanPrice,
};
