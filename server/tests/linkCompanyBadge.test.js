const test = require("node:test");
const assert = require("node:assert/strict");

process.env.STRIPE_SECRET_KEY = "sk_test_dummy";

const stub = (id, exports) => {
  const filename = require.resolve(id);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};
const calls = { cancelled: [], portals: [], reassigned: [] };
let merged;
let stripeDown = false;

stub("stripe", () => ({
  subscriptions: {
    cancel: async (id) => {
      if (stripeDown) throw new Error("Stripe is down");
      calls.cancelled.push(id);
    },
  },
  billingPortal: {
    sessions: {
      create: async ({ customer }) => {
        calls.portals.push(customer);
        return { url: "https://billing.stripe.com/x" };
      },
    },
  },
}));
const nomads = {
  get: async (url, options) => ({
    data: options?.params ? { data: [{ _id: "req1", status: "approved", companyId: options.params.companyId }] } : [],
  }),
  patch: async (url, body) => {
    calls.reassigned.push(body);
    return { data: merged };
  },
};
stub("axios", { ...nomads, default: nomads, create: () => nomads });

const VerificationAutopay = require("../models/VerificationAutopay");
const HostCompany = require("../models/hostCompany/hostCompany");
const HostLeadCompany = require("../models/hostCompany/hostLeadCompany");
const Workspace = require("../models/hostCompany/Workspace");
const { openVerificationAutopayPortal } = require("../controllers/verificationAutopayControllers");
const {
  transferNomadListing,
} = require("../controllers/hostCompanyControllers/hostCompanyControllers");

const lean = (value) => ({ lean: async () => value, select: () => ({ lean: async () => value }) });
const call = async (handler, body) => {
  const res = { status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  await handler({ body }, res, (error) => { throw error; });
  return res;
};
const link = async (t) => {
  for (const list of Object.values(calls)) list.length = 0;
  const host = { companyId: "OWN", companyName: "Acme", linkedNomadsCompanyId: "", saved: false, async save() { this.saved = true; } };
  t.mock.method(HostCompany, "findOne", () => lean({ companyId: "NEW", companyName: "Acme" }));
  t.mock.method(HostLeadCompany, "findOne", async () => host);
  t.mock.method(HostLeadCompany, "exists", async () => null);
  t.mock.method(Workspace, "findOne", () => lean({ selectedPlan: "custom" }));
  t.mock.method(VerificationAutopay, "findOne", ({ nomadsRequestId }) =>
    lean(nomadsRequestId === "old" ? { stripeSubscriptionId: "sub_old" } : null));
  return { host, res: await call(transferNomadListing, { nomadsCompanyId: "NEW", hostCompanyId: "OWN" }) };
};

test("linking moves the badge and leaves its auto-pay running", async (t) => {
  merged = { moved: 1, badgeMoved: true, retiredRequestId: null };
  const { host, res } = await link(t);
  assert.equal(res.code, 200);
  assert.match(res.data.message, /verified badge request moved/);
  assert.deepEqual(calls.reassigned, [{ fromCompanyId: "OWN", toCompanyId: "NEW" }]);
  assert.equal(host.linkedNomadsCompanyId, "NEW");
  assert.deepEqual(calls.cancelled, []);
});

test("a merged second badge stops charging, or nothing is linked", async (t) => {
  merged = { moved: 1, badgeMoved: true, retiredRequestId: "old" };
  stripeDown = true;
  const failed = await link(t);
  assert.equal(failed.res.code, 502);
  assert.equal(failed.host.saved, false);

  stripeDown = false;
  const retried = await link(t);
  assert.equal(retried.res.code, 200);
  assert.deepEqual(calls.cancelled, ["sub_old"]);
});

test("Manage Auto-pay still opens after the company id changed", async (t) => {
  t.mock.method(VerificationAutopay, "findOne", ({ nomadsRequestId }) =>
    lean(nomadsRequestId === "req1" ? { companyId: "OWN", stripeSubscriptionId: "sub_1", stripeCustomerId: "cus_1" } : null));
  const res = await call(openVerificationAutopayPortal, { companyId: "NEW" });
  assert.equal(res.code, 200);
  assert.deepEqual(calls.portals, ["cus_1"]);
});

test("only a logged-in staff member can link a company", async () => {
  process.env.ACCESS_TOKEN_SECRET = "test-secret";
  const jwt = require("jsonwebtoken");
  const router = require("../routes/hostCompanyRoutes");
  const post = (secret) =>
    new Promise((resolve, reject) => {
      const authorization = secret && `Bearer ${jwt.sign({ userInfo: { _id: "staff1" } }, secret)}`;
      const res = { status(code) { this.code = code; return this; }, json() { resolve(this.code); } };
      router({ method: "POST", url: "/transfer-nomad-listing", headers: { authorization }, body: {} }, res, reject);
    });
  assert.equal(await post(), 401);
  assert.equal(await post("wrong-secret"), 403);
  assert.equal(await post("test-secret"), 400); // let in, then told what is missing
});
