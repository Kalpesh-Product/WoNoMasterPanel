const test = require("node:test");
const assert = require("node:assert/strict");

process.env.STRIPE_SECRET_KEY ||= "sk_test_dummy";

const stub = (id, exports) => {
  const filename = require.resolve(id);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};
stub("stripe", () => ({
  checkout: { sessions: { retrieve: async () => ({ payment_status: "paid", payment_link: "plink_1" }) } },
}));
stub("../config/nodemailerConfig", { sendMail: async () => {} });

const Workspace = require("../models/hostCompany/Workspace");
const WorkspaceMember = require("../models/hostCompany/WorkspaceMember");
const HostLeadCompany = require("../models/hostCompany/hostLeadCompany");
const PlanPaymentLink = require("../models/PlanPaymentLink");
const { getUnlockedModuleGroups } = require("../config/hostWorkspaceModuleCatalog");
const { getPublicPlanPaymentStatus } = require("../controllers/planPaymentControllers");

const names = (groups) => groups.flatMap((group) => group.modules);

test("Basic to Professional lists new modules by category, with the unit's own ones", () => {
  const groups = getUnlockedModuleGroups({ fromPlan: "basic", plan: "professional", businessTypes: ["cafe"] });
  assert.deepEqual(
    groups.map((group) => group.section),
    ["Common Modules", "Core Modules", "Administration Department", "Sales Department", "Tech Department"],
  );
  const sales = groups.find((group) => group.section === "Sales Department").modules;
  assert.ok(sales.includes("Cafe Management") && sales.includes("Tenant Companies"));
  assert.ok(!sales.includes("Hostel Management"));
  assert.ok(!names(groups).includes("Dashboard"));
});

test("only the added modules count for a Custom plan, none for a renewal or downgrade", () => {
  const base = { fromPlan: "custom", fromCustomModuleIds: ["assets"], businessTypes: ["cafe"] };
  assert.deepEqual(
    getUnlockedModuleGroups({ ...base, plan: "custom", customModuleIds: ["assets", "inventory"] }),
    [{ section: "Extra Common Modules", modules: ["Inventory"] }],
  );
  assert.deepEqual(getUnlockedModuleGroups({ ...base, plan: "custom", customModuleIds: ["assets"] }), []);
  assert.deepEqual(getUnlockedModuleGroups({ ...base, plan: "professional" }), []);
});

test("the plan before the payment is saved before the new plan is applied", async (t) => {
  const link = {
    _id: "L1", companyId: "C1", workspaceId: "W1", plan: "professional", previousPlan: "professional",
    status: "paid", paidAt: new Date(), customModuleIds: [], planChange: null,
  };
  const unit = { _id: "W1", selectedPlan: "basic", businessTypes: [] };
  const lean = (value) => ({ lean: async () => ({ ...value }) });
  t.mock.method(PlanPaymentLink, "findOne", () => lean(link));
  t.mock.method(PlanPaymentLink, "updateOne", async (filter, { $set }) => {
    assert.equal(filter.planChange, null);
    Object.assign(link, $set);
  });
  t.mock.method(PlanPaymentLink, "findByIdAndUpdate", (id, set) => lean(Object.assign(link, set)));
  t.mock.method(Workspace, "findById", () => ({ select: () => lean(unit) }));
  t.mock.method(Workspace, "find", () => ({ select: async () => [unit] }));
  t.mock.method(Workspace, "updateOne", async (filter, { $set }) => Object.assign(unit, $set));
  t.mock.method(WorkspaceMember, "find", () => ({ select: () => ({ lean: async () => [] }) }));
  t.mock.method(HostLeadCompany, "updateOne", async () => ({}));

  const body = await new Promise((resolve, reject) => {
    const res = { status() { return this; }, json: resolve };
    getPublicPlanPaymentStatus({ query: { session_id: "cs_test_1" } }, res, reject);
  });
  assert.equal(unit.selectedPlan, "professional");
  assert.equal(body.status, "confirmed");
  assert.equal(body.fromPlan, "basic");
  assert.ok(names(body.unlockedModuleGroups).includes("Tickets"));
});
