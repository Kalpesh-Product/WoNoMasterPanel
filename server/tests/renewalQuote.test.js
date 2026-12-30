const test = require("node:test");
const assert = require("node:assert/strict");

process.env.STRIPE_SECRET_KEY ||= "sk_test_dummy";

const Workspace = require("../models/hostCompany/Workspace");
const HostLeadCompany = require("../models/hostCompany/hostLeadCompany");
const ModulePricing = require("../models/hostCompany/ModulePricing");
const PlanPricingSettings = require("../models/hostCompany/PlanPricingSettings");
const { getHostPanelRenewalQuote } = require("../controllers/planPaymentControllers");

const ROWS = [
  { itemId: "assets", itemType: "module", label: "Assets", priceUsd: 10, includesModuleIds: [] },
  { itemId: "inventory", itemType: "module", label: "Inventory", priceUsd: 20, includesModuleIds: [] },
  { itemId: "hr-a", itemType: "module", label: "HR A", priceUsd: 30, includesModuleIds: [] },
  { itemId: "hr-b", itemType: "module", label: "HR B", priceUsd: 30, includesModuleIds: [] },
  { itemId: "hr", itemType: "department", label: "HR", priceUsd: 45, includesModuleIds: ["hr-a", "hr-b"] },
];

const chain = (value) => {
  const link = { then: (...args) => Promise.resolve(value).then(...args) };
  for (const method of ["sort", "select", "lean"]) link[method] = () => link;
  return link;
};

const quote = (t, extraModuleIds, lead = {}) => {
  t.mock.method(Workspace, "findOne", () => chain({ businessTypes: [], customPlanModuleIds: ["assets"] }));
  t.mock.method(HostLeadCompany, "findOne", () => chain(lead));
  t.mock.method(PlanPricingSettings, "findOne", async () => ({ professionalPlanPriceUsd: 200 }));
  t.mock.method(ModulePricing, "find", (filter) =>
    chain(filter ? ROWS.filter((row) => row.itemType === "department" && filter.itemId.$in.includes(row.itemId)) : ROWS),
  );
  return new Promise((resolve, reject) => {
    const res = { status() { return this; }, json: resolve };
    getHostPanelRenewalQuote({ params: { companyId: "C1" }, body: { extraModuleIds } }, res, reject);
  });
};

test("offers only the modules not owned yet, each with what it adds", async (t) => {
  // An unpaid link left "inventory" on the lead: it must still be offered.
  const result = await quote(t, [], { customPlanModuleIds: ["assets", "inventory"] });
  assert.deepEqual(result.currentModules, [{ itemId: "assets", label: "Assets" }]);
  assert.deepEqual(
    result.availableModules.map((row) => [row.itemId, row.addedMonthlyPriceUsd]),
    [["inventory", 20], ["hr-a", 30], ["hr-b", 30], ["hr", 45]],
  );
  assert.equal(result.monthlyTotalUsd, 210);
  assert.equal(result.annualTotalUsd, 2520);
});

test("picked extras are priced as a bundle, and unknown ids are ignored", async (t) => {
  const result = await quote(t, ["hr", "made-up"]);
  assert.equal(result.monthlyTotalUsd, 255);
  assert.deepEqual(result.customModuleIds.sort(), ["assets", "hr", "hr-a", "hr-b"]);
});

test("the discount staff agreed with this company still applies", async (t) => {
  const result = await quote(t, ["inventory"], {
    customPlanModulePriceOverrides: { assets: 5 },
    customPlanOverallDiscountUsd: 25,
  });
  assert.equal(result.monthlyTotalUsd, 200);
});
