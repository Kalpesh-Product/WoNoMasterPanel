const test = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const { getDestinationsData } = require("../controllers/destinationDataControllers");

const groups = [
  { companyType: "coworking", country: "South Africa", state: "Gauteng", city: "Pretoria", count: 1 },
  { companyType: "coworking", country: "South Africa", state: "Gauteng", city: "Sandton", count: 1 },
  { companyType: "hostel", country: "South Africa", state: "Gauteng", city: "Sandton", count: 1 },
  { companyType: "coworking", country: "India", state: "Goa", city: "Panaji", count: 1 },
];
const listing = (companyName) => ({ ...groups[0], companyName, businessId: companyName });

const run = async (query) => {
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  let error;
  await getDestinationsData({ query: { tab: "listings", ...query } }, res, (e) => { error = e; });
  return { res, error };
};

test("a destination requests only its own listings, once", async (t) => {
  const requests = [];
  t.mock.method(axios, "get", async (url, { params }) => {
    if (url.endsWith("/destination-listing-counts")) return { data: { data: groups } };
    requests.push(params);
    return { data: [listing("Beta"), listing("Alpha")] };
  });
  const { res } = await run({ detailType: "coworking", destination: "Gauteng", limit: "1" });
  assert.deepEqual(requests, [{ type: "coworking", country: "South Africa", state: "Gauteng" }]);
  assert.deepEqual(res.body.items.map((item) => item.companyName), ["Alpha"]);
  assert.equal(res.body.total, 2);
  assert.equal(res.body.hasMore, true);
});

test("an unknown destination is empty and requests no listings", async (t) => {
  const request = t.mock.method(axios, "get", async () => ({ data: [] }));
  const { res } = await run({ detailType: "coworking", destination: "Atlantis" });
  assert.deepEqual(res.body.items, []);
  assert.equal(request.mock.callCount(), 0);
});

test("a Nomads failure is reported instead of shown as no listings", async (t) => {
  t.mock.method(axios, "get", async () => { throw new Error("down"); });
  const { error } = await run({ detailType: "coworking", destination: "Gauteng" });
  assert.equal(error.message, "down");
});

test("a missing destination is rejected", async () => {
  const { res } = await run({ detailType: "coworking" });
  assert.equal(res.statusCode, 400);
});
