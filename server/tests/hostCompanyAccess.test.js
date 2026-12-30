const test = require("node:test");
const assert = require("node:assert/strict");
const HostLeadCompany = require("../models/hostCompany/hostLeadCompany");
const {
  updateHostCompanyAccess,
} = require("../controllers/hostCompanyControllers/hostCompanyControllers");

const run = async (t, body, company) => {
  const update = t.mock.method(HostLeadCompany, "findOneAndUpdate", () => ({ lean: async () => company }));
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
  await updateHostCompanyAccess({ params: { companyId: "C1" }, body }, res, (error) => { throw error; });
  return { res, update };
};

test("changes only the access flag of the requested company", async (t) => {
  const { res, update } = await run(t, { isAccessDisabled: true, plan: "custom" }, { companyName: "Acme" });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(update.mock.calls[0].arguments.slice(0, 2), [{ companyId: "C1" }, { isAccessDisabled: true }]);
});

test("rejects a value that is not true/false", async (t) => {
  const { res, update } = await run(t, { isAccessDisabled: "false" }, { companyName: "Acme" });
  assert.equal(res.statusCode, 400);
  assert.equal(update.mock.callCount(), 0);
});

test("reports an unknown company", async (t) => {
  const { res } = await run(t, { isAccessDisabled: true }, null);
  assert.equal(res.statusCode, 404);
});
