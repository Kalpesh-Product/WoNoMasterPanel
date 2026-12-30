const test = require("node:test");
const assert = require("node:assert/strict");

process.env.STRIPE_SECRET_KEY ||= "sk_test_dummy";

const stub = (id, exports) => {
  const filename = require.resolve(id);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};
const NEW_URL = "https://buy.stripe.com/new";
const closed = [];
stub("stripe", () => ({
  paymentLinks: {
    create: async () => ({ id: "plink_new", url: NEW_URL }),
    update: async (id, { active }) => active === false && closed.push(id),
  },
}));
stub("../config/nodemailerConfig", { sendMail: async () => {} });

const Workspace = require("../models/hostCompany/Workspace");
const HostLeadCompany = require("../models/hostCompany/hostLeadCompany");
const PlanPaymentLink = require("../models/PlanPaymentLink");
const PlanPricingSettings = require("../models/hostCompany/PlanPricingSettings");
const { sendPlanPaymentLink } = require("../controllers/planPaymentControllers");

const upgrade = (t, pendingLinks) => {
  const lead = { companyId: "C1", companyName: "C1", pocEmail: "poc@example.com", plan: "professional", save: async () => {} };
  t.mock.method(HostLeadCompany, "findOne", async () => lead);
  t.mock.method(Workspace, "findOne", () => {
    const query = { then: (...args) => Promise.resolve(null).then(...args) };
    for (const method of ["sort", "select", "lean"]) query[method] = () => query;
    return query;
  });
  t.mock.method(PlanPricingSettings, "findOne", async () => ({ professionalPlanPriceUsd: 199 }));
  t.mock.method(PlanPaymentLink, "find", () => ({ sort: async () => pendingLinks }));
  t.mock.method(PlanPaymentLink, "create", async () => ({}));
  return new Promise((resolve, reject) => {
    const res = { status() { return this; }, json: resolve };
    sendPlanPaymentLink({ body: { companyId: "C1", plan: "professional", billingCycle: "monthly" } }, res, reject);
  });
};

test("an abandoned trial checkout is not reused as a payment link", async (t) => {
  const result = await upgrade(t, [{ amount: 0, stripePaymentLinkUrl: "" }]);
  assert.ok(result.paymentLinkUrl.startsWith(`${NEW_URL}?`));
  assert.equal(result.amount, 199);
});

test("a real pending payment link is still reused", async (t) => {
  const result = await upgrade(t, [
    { amount: 0, stripePaymentLinkUrl: "" },
    { amount: 199, changeType: "renewal", stripePaymentLinkUrl: "https://buy.stripe.com/old" },
  ]);
  assert.ok(result.paymentLinkUrl.startsWith("https://buy.stripe.com/old?"));
  assert.deepEqual(closed, []);
});

test("a link from before a price change is replaced and closed", async (t) => {
  const result = await upgrade(t, [
    { amount: 149, stripePaymentLinkId: "plink_old", stripePaymentLinkUrl: "https://buy.stripe.com/old" },
  ]);
  assert.ok(result.paymentLinkUrl.startsWith(`${NEW_URL}?`));
  assert.equal(result.amount, 199);
  assert.deepEqual(closed, ["plink_old"]);
});
