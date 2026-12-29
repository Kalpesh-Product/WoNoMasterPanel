const test = require("node:test");
const assert = require("node:assert/strict");
const { sanitizeItemExtras } = require("../utils/websiteOfferingFields");

test("drops zero, negative and non-numeric counts", () => {
  assert.equal(sanitizeItemExtras("subProduct", { seats: 4 }).seats, 4);
  for (const seats of [-5, 0, "", "abc"]) {
    assert.equal("seats" in sanitizeItemExtras("subProduct", { seats }), false);
  }
  assert.equal("capacity" in sanitizeItemExtras("meeting", { capacity: -1 }), false);
  assert.equal("minStayMonths" in sanitizeItemExtras("coLiving", { minStayMonths: -1 }), false);
});
