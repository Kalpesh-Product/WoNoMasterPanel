const test = require("node:test");
const assert = require("node:assert/strict");

const Workspace = require("../models/hostCompany/Workspace");
const {
  activatePaidPlanForCompany,
  buildCompanyWorkspaceMatch,
  buildPaidPlanModuleIds,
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
