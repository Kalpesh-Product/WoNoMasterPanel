const test = require("node:test");
const assert = require("node:assert/strict");

const Workspace = require("../models/hostCompany/Workspace");
const WorkspaceMember = require("../models/hostCompany/WorkspaceMember");
const PlanPaymentLink = require("../models/PlanPaymentLink");
const {
  activatePaidPlanForCompany,
  buildCompanyWorkspaceMatch,
  buildPaidPlanModuleIds,
  startDuePeriods,
} = require("./planActivationService");

test("Custom activation uses the paid selection and drops stale pre-downgrade add-ons", () => {
  const ids = buildPaidPlanModuleIds({
    plan: "custom",
    businessTypes: [],
    customModuleIds: ["finance-dashboard", "finance-dashboard", "hr-dashboard"],
    preDowngradeEnabledModuleIds: ["stale-paid-addon"],
  });

  assert.equal(ids.includes("finance-dashboard"), true);
  assert.equal(ids.includes("hr-dashboard"), true);
  assert.equal(ids.filter((id) => id === "finance-dashboard").length, 1);
  assert.equal(ids.includes("stale-paid-addon"), false);
});

test("non-Custom renewal restores the pre-downgrade module snapshot", () => {
  const ids = buildPaidPlanModuleIds({
    plan: "professional",
    businessTypes: [],
    customModuleIds: ["not-for-professional"],
    preDowngradeEnabledModuleIds: ["operational-grant"],
  });

  assert.equal(ids.includes("operational-grant"), true);
  assert.equal(ids.includes("not-for-professional"), false);
});

test("company matching covers suffixed units, snapshot id, and excludes deleted units", () => {
  const match = buildCompanyWorkspaceMatch({
    companyId: "company.123",
    companyName: "Example (India)",
    workspaceId: "507f1f77bcf86cd799439011",
  });

  assert.deepEqual(match.isDeleted, { $ne: true });
  assert.equal(match.$or.length, 2);
  assert.equal(match.$or[0].companyId.$regex.test("company.123-unit-2"), true);
  assert.equal(match.$or[0].companyId.$regex.test("companyX123-unit-2"), false);
  assert.deepEqual(match.$or[1], { _id: "507f1f77bcf86cd799439011" });

  const nameFallback = buildCompanyWorkspaceMatch({ companyName: "Example (India)" });
  assert.equal(nameFallback.$or[0].businessName.$regex.test("example (india)"), true);
});

test("paid Custom activation updates every matched unit with lifecycle and selected modules", async (t) => {
  const originalFind = Workspace.find;
  const originalUpdateOne = Workspace.updateOne;
  const updates = [];

  t.mock.method(WorkspaceMember, "find", () => ({ select: () => ({ lean: async () => [] }) }));
  Workspace.find = () => ({
    select: async () => [
      {
        _id: "unit-active",
        businessTypes: [],
        planStartDate: null,
        preDowngradeEnabledModuleIds: ["stale-addon"],
      },
      {
        _id: "unit-disabled",
        businessTypes: ["cafe"],
        planStartDate: new Date("2026-01-01T00:00:00.000Z"),
        preDowngradeEnabledModuleIds: [],
      },
    ],
  });
  Workspace.updateOne = async (filter, update) => {
    updates.push({ filter, update });
    return { modifiedCount: 1 };
  };
  t.after(() => {
    Workspace.find = originalFind;
    Workspace.updateOne = originalUpdateOne;
  });

  const paidAt = new Date("2026-12-09T10:00:00.000Z");
  const periodStart = new Date("2026-12-09T10:00:00.000Z");
  const periodEnd = new Date("2027-01-09T10:00:00.000Z");
  const result = await activatePaidPlanForCompany({
    companyId: "company-1",
    companyName: "Example",
    workspaceId: "unit-active",
    plan: "custom",
    billingCycle: "monthly",
    paidAt,
    periodStart,
    periodEnd,
    customModuleIds: ["finance-dashboard", "hr-dashboard"],
    customPlanMonthlyPriceUsd: 249,
  });

  assert.deepEqual(result, { matchedCount: 2, modifiedCount: 2 });
  assert.equal(updates.length, 2);
  for (const { update } of updates) {
    assert.equal(update.$set.selectedPlan, "custom");
    assert.equal(update.$set.purchasedPlan, "custom");
    assert.equal(update.$set.planStatus, "active");
    assert.deepEqual(update.$set.customPlanModuleIds, ["finance-dashboard", "hr-dashboard"]);
    assert.equal(update.$set.enabledModuleIds.includes("finance-dashboard"), true);
    assert.equal(update.$set.enabledModuleIds.includes("hr-dashboard"), true);
    assert.equal(update.$set.enabledModuleIds.includes("stale-addon"), false);
    assert.equal(update.$set.customPlanMonthlyPriceUsd, 249);
    assert.equal(update.$set.planExpiryDate, periodEnd);
    assert.equal(update.$set.planStartDate, periodStart);
  }
});

test("an early renewal keeps the current start date and still extends the plan", async (t) => {
  const day = (n) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);
  const units = [{ _id: "running", planStartDate: day(-20) }, { _id: "no-date", planStartDate: null }];
  const saved = {};
  t.mock.method(WorkspaceMember, "find", () => ({ select: () => ({ lean: async () => [] }) }));
  t.mock.method(Workspace, "find", () => ({ select: async () => units }));
  t.mock.method(Workspace, "updateOne", async ({ _id }, { $set }) => { saved[_id] = $set; });
  const paidAt = new Date();
  const renew = (periodStart, periodEnd) =>
    activatePaidPlanForCompany({ companyId: "C1", plan: "professional", paidAt, periodStart, periodEnd });

  const early = { start: day(10), end: day(40) };
  await renew(early.start, early.end);
  assert.equal(saved.running.planStartDate, units[0].planStartDate);
  assert.equal(saved.running.planExpiryDate, early.end);
  assert.equal(saved["no-date"].planStartDate, paidAt);

  const due = day(-0.01);
  await renew(due, day(30));
  assert.equal(saved.running.planStartDate, due);
});

test("the start date moves once the renewed period begins, and only forward", async (t) => {
  const now = new Date("2027-01-06T07:00:00.000Z");
  const periodStart = new Date("2027-01-06T06:30:25.997Z");
  t.mock.method(PlanPaymentLink, "find", (query) => {
    assert.equal(query.periodStart.$lte, now);
    return { select: () => ({ lean: async () => [{ companyId: "C1", periodStart }] }) };
  });
  const calls = [];
  t.mock.method(Workspace, "updateMany", async (filter, update) => calls.push({ filter, update }));

  await startDuePeriods(now);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].filter.$or[0].companyId.$regex.test("C1"));
  assert.deepEqual(calls[0].filter.planStartDate, { $lt: periodStart });
  assert.deepEqual(calls[0].update, { $set: { planStartDate: periodStart } });
});
