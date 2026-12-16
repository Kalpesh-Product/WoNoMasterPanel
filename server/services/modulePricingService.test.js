const test = require("node:test");
const assert = require("node:assert/strict");

process.env.STRIPE_SECRET_KEY ||= "sk_test_placeholder";

const { expandCustomPlanModuleIdsFromRows } = require("./modulePricingService");

test("department selection expands to its modules without duplicate ids", () => {
  const expanded = expandCustomPlanModuleIdsFromRows(
    ["finance-department", "invoice-management", "finance-department"],
    [
      {
        itemId: "finance-department",
        includesModuleIds: [
          "invoice-management",
          "expense-management",
          "budget-management",
        ],
      },
    ],
  );

  assert.deepEqual(new Set(expanded), new Set([
    "finance-department",
    "invoice-management",
    "expense-management",
    "budget-management",
  ]));
  assert.equal(expanded.filter((id) => id === "invoice-management").length, 1);
});

test("unselected department rows do not expand unrelated selections", () => {
  const expanded = expandCustomPlanModuleIdsFromRows(
    ["invoice-management"],
    [
      {
        itemId: "finance-department",
        includesModuleIds: ["invoice-management", "expense-management"],
      },
    ],
  );

  assert.deepEqual(expanded, ["invoice-management"]);
});
