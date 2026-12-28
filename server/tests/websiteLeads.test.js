const test = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const HostCompany = require("../models/hostCompany/hostCompany");
const HostLeadCompany = require("../models/hostCompany/hostLeadCompany");
const Workspace = require("../models/hostCompany/Workspace");
const WebsiteTemplate = require("../models/website/WebsiteTemplate");
const { getWebsiteLeads } = require("../controllers/adminUserControllers");

const workspaceId = "507f1f77bcf86cd799439011";
const query = (value) => {
  const chain = { lean: () => Object.assign(Promise.resolve(value), { exec: async () => value }) };
  chain.select = () => chain;
  chain.sort = () => chain;
  return chain;
};
const run = async (t, { params, workspace = null, get }) => {
  for (const model of [HostCompany, HostLeadCompany, WebsiteTemplate]) {
    t.mock.method(model, "findOne", () => query(null));
  }
  t.mock.method(Workspace, "findOne", () => query(workspace));
  t.mock.method(Workspace, "findById", () => query(workspace));
  const request = t.mock.method(axios, "get", get || (async () => ({ data: [] })));
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await getWebsiteLeads({ query: params }, res, (error) => { throw error; });
  return { res, request };
};

test("a company with no HostPanel workspace has no leads, not an error", async (t) => {
  const { res, request } = await run(t, { params: { companyId: "C1", leadScope: "nomads" } });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, []);
  assert.equal(request.mock.callCount(), 0);
});

test("a missing company is still rejected", async (t) => {
  const { res } = await run(t, { params: { leadScope: "nomads" } });
  assert.equal(res.statusCode, 400);
});

test("a linked company gets its own leads, or an empty list", async (t) => {
  const linked = { params: { companyId: "C1", workspaceId, leadScope: "nomads" }, workspace: { _id: workspaceId } };
  const mine = { source: "Nomad", isEscalated: true, escalatedWorkspaceId: workspaceId };
  const leads = [mine, { ...mine, escalatedWorkspaceId: "other" }, { ...mine, source: "Website" }];
  const found = await run(t, { ...linked, get: async () => ({ data: leads }) });
  assert.deepEqual(found.res.body, [mine]);
  const none = await run(t, { ...linked, get: async () => ({ data: { message: "No leads found" } }) });
  assert.equal(none.res.statusCode, 200);
  assert.deepEqual(none.res.body, []);
});

test("a real failure still surfaces as an error", async (t) => {
  const { res } = await run(t, {
    params: { companyId: "C1", workspaceId, leadScope: "nomads" },
    workspace: { _id: workspaceId },
    get: async () => { throw new Error("Nomads is down"); },
  });
  assert.equal(res.statusCode, 500);
});
