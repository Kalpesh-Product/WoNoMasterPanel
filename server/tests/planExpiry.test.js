const test = require("node:test");
const assert = require("node:assert/strict");

process.env.STRIPE_SECRET_KEY ||= "sk_test_dummy";

const Workspace = require("../models/hostCompany/Workspace");
const WorkspaceMember = require("../models/hostCompany/WorkspaceMember");
const HostLeadCompany = require("../models/hostCompany/hostLeadCompany");
const HostUser = require("../models/hostCompany/hostUser");
const PlanPaymentLink = require("../models/PlanPaymentLink");
const {
  findExpiredCompanies,
  downgradeWorkspaceToBasic,
  restoreTeamAccess,
  hasOpenEndedPlan,
  buildFreeExtension,
} = require("../services/planExpiryService");
const {
  claimBonusTrial,
  setBonusTrialOffer,
} = require("../controllers/hostCompanyControllers/hostCompanyControllers");

const now = new Date("2027-01-10T07:00:00.000Z");
const day = (n) => new Date(now.getTime() + n * 24 * 60 * 60 * 1000);
const lean = (value) => ({ select: () => ({ lean: async () => value }), lean: async () => value });

test("only companies past the grace days expire, live subscriptions flagged for Stripe", async (t) => {
  const units = {
    lapsed: [{ planExpiryDate: day(-4) }, { planExpiryDate: null }],
    renewed: [{ planExpiryDate: day(-4) }, { planExpiryDate: day(20) }],
    autopay: [{ planExpiryDate: day(-4) }],
  };
  t.mock.method(Workspace, "distinct", async (_field, query) => {
    // 3 full days of grace: expired 3 days ago is not yet "before" the cutoff.
    assert.equal(query.planExpiryDate.$lt.getTime(), day(-3).getTime());
    return Object.keys(units);
  });
  t.mock.method(HostLeadCompany, "find", () =>
    lean([{ companyId: "autopay", stripeSubscriptionId: "sub_1" }]),
  );
  t.mock.method(Workspace, "find", async ({ companyId }) => units[companyId]);

  const result = await findExpiredCompanies(now);
  assert.deepEqual(
    result.map((c) => [c.companyId, c.subscriptionId]),
    [["lapsed", null], ["autopay", "sub_1"]],
  );
  assert.equal(result[0].units.length, 2);
});

test("downgrade locks everyone but the founder and remembers the plan and modules", async (t) => {
  const calls = [];
  t.mock.method(WorkspaceMember, "updateMany", async (...args) => calls.push(["members", ...args]));
  t.mock.method(Workspace, "updateOne", async (...args) => calls.push(["unit", ...args]));

  await downgradeWorkspaceToBasic({
    _id: "ws",
    owner: "founder",
    selectedPlan: "custom",
    purchasedPlan: null,
    isTrialing: false,
    enabledModuleIds: ["finance-dashboard"],
  });

  assert.deepEqual(calls.map(([kind]) => kind), ["members", "unit"]);
  assert.deepEqual(calls[0][1], { workspace: "ws", user: { $ne: "founder" }, isActive: true });
  assert.deepEqual(calls[0][2].$set, { isActive: false, disabledByPlanExpiry: true });
  const set = calls[1][2].$set;
  assert.equal(set.selectedPlan, "basic");
  assert.equal(set.purchasedPlan, "custom");
  assert.deepEqual(set.preDowngradeEnabledModuleIds, ["finance-dashboard"]);
  assert.equal(set.enabledModuleIds.includes("finance-dashboard"), false);
});

const stubMembers = (t, { locked, active = ["founder"], deleted = [] }) => {
  const restored = [];
  t.mock.method(WorkspaceMember, "find", (query) => {
    assert.deepEqual(query.status, { $ne: "disabled" });
    assert.equal(query.disabledByPlanExpiry, true);
    return lean(locked.map((user) => ({ _id: `m-${user}`, user })));
  });
  t.mock.method(HostUser, "distinct", async () => deleted);
  t.mock.method(WorkspaceMember, "distinct", async () => active);
  t.mock.method(WorkspaceMember, "updateMany", async ({ _id }) => restored.push(..._id.$in));
  return restored;
};

test("renewal restores the locked team but not deleted accounts", async (t) => {
  const restored = stubMembers(t, { locked: ["a", "b", "gone"], deleted: ["gone"] });
  assert.equal(await restoreTeamAccess([{ _id: "ws" }], "professional"), 2);
  assert.deepEqual(restored, ["m-a", "m-b"]);
});

test("a team too big for Professional stays off, Custom brings all of them back", async (t) => {
  const restored = stubMembers(t, { locked: ["a", "b", "c", "d", "e"] });
  assert.equal(await restoreTeamAccess([{ _id: "ws" }], "professional"), 0);
  assert.equal(restored.length, 0);
  assert.equal(await restoreTeamAccess([{ _id: "ws" }], "custom"), 5);
});

test("Basic never restores anyone", async () => {
  assert.equal(await restoreTeamAccess([{ _id: "ws" }], "basic"), 0);
});

test("free days bring a lapsed Custom plan back with its own modules", () => {
  const { expiryDate, updates, plan, isTrial } = buildFreeExtension(
    [
      {
        _id: "ws",
        selectedPlan: "basic",
        planStatus: "expired_downgraded",
        purchasedPlan: "custom",
        planExpiryDate: day(-10),
        customPlanModuleIds: ["finance-dashboard"],
        preDowngradeEnabledModuleIds: ["manual-grant"],
        enabledModuleIds: ["dashboard"],
      },
    ],
    { now, durationDays: 10 },
  );
  assert.equal(plan, "custom");
  assert.equal(isTrial, false);
  assert.equal(expiryDate.getTime(), day(10).getTime());
  assert.equal(updates[0].set.enabledModuleIds.includes("finance-dashboard"), true);
  assert.equal(updates[0].set.enabledModuleIds.includes("manual-grant"), true);
  assert.equal(updates[0].set.planStartDate, now);
});

test("days claimed right after an expiry start a new period", () => {
  const unit = { _id: "ws", selectedPlan: "professional", planStatus: "active", planStartDate: day(-31), planExpiryDate: day(-1) };
  const { updates } = buildFreeExtension([unit], { now, durationDays: 7 });
  assert.equal(updates[0].set.planStartDate, now);
});

test("free days are added on top of the time that is left", () => {
  const unit = { _id: "ws", selectedPlan: "professional", planStatus: "active", planExpiryDate: day(5) };
  const { expiryDate, updates, isTrial } = buildFreeExtension([unit], { now, durationDays: 7 });
  assert.equal(expiryDate.getTime(), day(12).getTime());
  assert.equal(isTrial, false);
  assert.equal(updates[0].set.selectedPlan, "professional");
  assert.equal("planStartDate" in updates[0].set, false);
});

test("a company that never paid gets the days as a Professional trial", () => {
  const { plan, isTrial } = buildFreeExtension(
    [{ _id: "ws", selectedPlan: "basic", planStatus: "none" }],
    { now, durationDays: 7 },
  );
  assert.equal(plan, "professional");
  assert.equal(isTrial, true);
});

test("a paid plan with no end date is not extendable", () => {
  assert.equal(hasOpenEndedPlan([{ selectedPlan: "custom", planExpiryDate: null }]), true);
  assert.equal(hasOpenEndedPlan([{ selectedPlan: "custom", planExpiryDate: day(1) }]), false);
  assert.equal(hasOpenEndedPlan([{ selectedPlan: "basic", planExpiryDate: null }]), false);
});

const call = (handler, req) =>
  new Promise((resolve) => {
    const res = {
      status(code) { this.code = code; return this; },
      json(body) { resolve({ status: this.code, body }); },
    };
    handler(req, res, (error) => resolve({ error }));
  });

test("days outside 1-365 are rejected", async () => {
  for (const durationDays of [0, -3, 1.5, 366, "x"]) {
    const { status } = await call(setBonusTrialOffer, {
      params: { companyId: "C1" },
      body: { active: true, durationDays },
    });
    assert.equal(status, 400);
  }
});

test("claiming keeps the old trial's own dates in the plan history", async (t) => {
  const lead = {
    _id: "lead", bonusTrialOffer: { durationDays: 7 }, trialStartAt: day(-40), trialEndAt: day(-10), planEvents: [],
  };
  let pushed;
  t.mock.method(HostLeadCompany, "findOneAndUpdate", async () => lead);
  t.mock.method(HostLeadCompany, "updateOne", async (_filter, update) => { pushed = update.$push.planEvents.$each; });
  t.mock.method(Workspace, "find", () => lean([{ _id: "ws", selectedPlan: "basic", planStatus: "expired_downgraded" }]));
  t.mock.method(Workspace, "updateOne", async () => ({}));
  t.mock.method(WorkspaceMember, "find", () => lean([]));
  t.mock.method(PlanPaymentLink, "exists", async () => null);
  // Stops the invoice step before it reaches Stripe; it never blocks a claim.
  t.mock.method(PlanPaymentLink, "findOne", () => { throw new Error("no invoice in tests"); });

  assert.equal((await call(claimBonusTrial, { body: { companyId: "C1" } })).status, 200);
  assert.deepEqual(pushed.map((event) => event.type), ["trial_started", "free_days_claimed"]);
  assert.equal(pushed[0].periodEnd, lead.trialEndAt);
});

test("an offer can't be claimed twice, and reopens if applying it fails", async (t) => {
  const offers = [{ _id: "lead", bonusTrialOffer: { durationDays: 7 } }, null];
  t.mock.method(HostLeadCompany, "findOneAndUpdate", async () => offers.shift());
  const leadUpdates = [];
  t.mock.method(HostLeadCompany, "updateOne", async (_filter, update) => leadUpdates.push(update.$set));
  t.mock.method(Workspace, "find", () => { throw new Error("db down"); });

  const failed = await call(claimBonusTrial, { body: { companyId: "C1" } });
  assert.equal(failed.error.message, "db down");
  assert.equal(leadUpdates[0]["bonusTrialOffer.active"], true);
  assert.equal((await call(claimBonusTrial, { body: { companyId: "C1" } })).status, 409);
});
