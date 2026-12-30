const test = require("node:test");
const assert = require("node:assert/strict");

process.env.STRIPE_SECRET_KEY = "sk_test_dummy";

const stub = (id, exports) => {
  const filename = require.resolve(id);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};
const DAY = 24 * 60 * 60 * 1000;
const calls = { sessions: [], expired: [], cancelled: [], mails: [], markPaid: [] };
const sessions = {};
const subscriptions = {};
let request;
let nomadsDown = false;

stub("stripe", () => ({
  customers: { create: async () => ({ id: "cus_1" }) },
  checkout: {
    sessions: {
      create: async (params) => {
        const session = { id: `cs_${calls.sessions.length + 1}`, url: "https://checkout.stripe.com/x", status: "open", ...params };
        sessions[session.id] = session;
        calls.sessions.push(session);
        return session;
      },
      retrieve: async (id) => sessions[id],
      expire: async (id) => {
        sessions[id].status = "expired";
        calls.expired.push(id);
      },
    },
  },
  subscriptions: {
    retrieve: async (id) => subscriptions[id],
    cancel: async (id) => calls.cancelled.push(id),
  },
}));
stub("axios", {
  create: () => ({
    get: async (url) => ({ data: { data: url === "/" ? [request] : request } }),
    post: async (url, body) => {
      if (nomadsDown) throw new Error("Nomads is down");
      calls.markPaid.push(body);
      return { data: { data: { verificationExpiresAt: new Date() } } };
    },
  }),
});
stub("../config/nodemailerConfig", { sendMail: async (mail) => calls.mails.push(mail.subject) });

const VerificationAutopay = require("../models/VerificationAutopay");
const VerificationPaymentLink = require("../models/VerificationPaymentLink");
const HostUser = require("../models/hostCompany/hostUser");
const {
  startVerificationAutopay,
  isVerificationAutopayEvent,
  handleVerificationAutopayEvent,
} = require("../controllers/verificationAutopayControllers");
const { payHostPanelVerification } = require("../controllers/companyVerificationPaymentsControllers");
const { getFirstChargeAt } = require("../services/verificationAutopayService");

// One stored document per model is all these flows need.
const fakeModel = (t, Model) => {
  const store = { doc: null };
  const matches = (filter) =>
    store.doc && Object.entries(filter).every(([key, value]) => key === "_id" || (store.doc[key] ?? null) === value);
  const result = (value) => {
    const copy = value && { ...value, save: async function save() { Object.assign(store.doc, this); } };
    return { lean: () => Promise.resolve(copy), then: (...args) => Promise.resolve(copy).then(...args) };
  };
  const update = (filter, change, options = {}) => {
    if (!matches(filter)) {
      if (!options.upsert || store.doc) return result(null);
      store.doc = { _id: "1", status: "off", stripeCheckoutSessionId: "", stripeSubscriptionId: "", ...change.$setOnInsert, ...filter };
    }
    const before = { ...store.doc };
    Object.assign(store.doc, change.$set || (change.$setOnInsert ? {} : change));
    return result(options.new === false ? before : store.doc);
  };
  t.mock.method(Model, "findOne", (filter) => result(matches(filter) ? store.doc : null));
  t.mock.method(Model, "exists", async (filter) => Boolean(matches(filter)));
  t.mock.method(Model, "findOneAndUpdate", update);
  t.mock.method(Model, "updateOne", async (filter, change) => update(filter, change));
  return store;
};

const setup = (t, expiresInDays = 60) => {
  for (const list of Object.values(calls)) list.length = 0;
  nomadsDown = false;
  request = {
    _id: "req1", status: "approved", companyId: "N1", companyName: "Acme", fullName: "Asha", email: "a@example.com",
    isFreePeriod: true, activeTier: "3m", verificationExpiresAt: new Date(Date.now() + expiresInDays * DAY),
  };
  t.mock.method(HostUser, "findOne", () => ({ lean: async () => ({ inviteStatus: "joined" }) }));
  return { autopay: fakeModel(t, VerificationAutopay), payments: fakeModel(t, VerificationPaymentLink) };
};

const call = async (handler, body) => {
  const res = { status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  await handler({ body }, res);
  return res;
};
const start = (requestedTier = "1m") => call(startVerificationAutopay, { companyId: "N1", requestedTier });
const finish = async (session, subscriptionId) => {
  subscriptions[subscriptionId] ||= {
    id: subscriptionId, status: "trialing", items: { data: [{ current_period_end: session.subscription_data.trial_end || 2e9 }] },
  };
  Object.assign(session, { object: "checkout.session", status: "complete", subscription: subscriptionId });
  await handleVerificationAutopayEvent({ type: "checkout.session.completed", data: { object: session } });
};
const paidInvoice = (id, amount = 1000) => ({
  type: "invoice.paid",
  data: {
    object: {
      id, object: "invoice", amount_paid: amount, currency: "usd", lines: { data: [{ period: { end: 1900000000 } }] },
      parent: { subscription_details: { subscription: "sub_1", metadata: calls.sessions[0].metadata } },
    },
  },
});

test("the first charge waits for the free period to end", async (t) => {
  setup(t);
  const res = await start();
  assert.equal(res.code, 200);
  const { subscription_data: data, metadata, client_reference_id: reference } = calls.sessions[0];
  assert.equal(data.trial_end, Math.floor((request.verificationExpiresAt - 6 * 60 * 60 * 1000) / 1000));
  // The plan's own handler looks a company up by these two; a badge has neither.
  assert.equal(metadata.companyId, undefined);
  assert.equal(reference, undefined);
});

test("a badge that has ended, or ends within two days, is charged today", async (t) => {
  setup(t, -3);
  await start("1y");
  assert.equal("trial_end" in calls.sessions[0].subscription_data, false);
  assert.equal(calls.sessions[0].line_items[0].price_data.unit_amount, 5000);
  assert.equal(getFirstChargeAt(new Date(Date.now() + 2 * DAY)), null);
});

test("only the latest checkout page can turn auto-pay on", async (t) => {
  const { autopay } = setup(t);
  await start();
  await start();
  assert.deepEqual(calls.expired, ["cs_1"]);
  await finish(calls.sessions[0], "sub_stale");
  assert.deepEqual(calls.cancelled, ["sub_stale"]);
  assert.equal(autopay.doc.status, "off");
  await finish(calls.sessions[1], "sub_1");
  await finish(calls.sessions[1], "sub_1"); // redelivered
  assert.equal(autopay.doc.status, "active");
  assert.deepEqual(calls.mails, ["Auto-pay Is On for Your Verified Badge"]);
});

test("while auto-pay is on nothing can be paid twice, but the plan can change", async (t) => {
  const { autopay } = setup(t);
  await start();
  await finish(calls.sessions[0], "sub_1");
  assert.equal((await start("1m")).code, 409);
  assert.equal((await call(payHostPanelVerification, { companyId: "N1", requestedTier: "1m" })).code, 409);

  assert.equal((await start("1y")).code, 200);
  await finish(calls.sessions[1], "sub_2");
  assert.deepEqual(calls.cancelled, ["sub_1"]);
  assert.equal(autopay.doc.tier, "1y");
  assert.equal(autopay.doc.amount, 50);
});

test("a charge extends the badge once, and is retried when Nomads is down", async (t) => {
  const { payments } = setup(t);
  await start();
  await finish(calls.sessions[0], "sub_1");

  await handleVerificationAutopayEvent(paidInvoice("in_0", 0)); // card added
  assert.equal(payments.doc, null);

  nomadsDown = true;
  await assert.rejects(handleVerificationAutopayEvent(paidInvoice("in_1")));
  nomadsDown = false;
  await handleVerificationAutopayEvent(paidInvoice("in_1"));
  await handleVerificationAutopayEvent(paidInvoice("in_1"));
  assert.equal(calls.markPaid.length, 1);
  assert.equal(calls.markPaid[0].paymentReference, "in_1");
  assert.equal(calls.markPaid[0].amountUsd, 10);
  assert.equal(calls.markPaid[0].minExpiresAt.getTime(), 1900000000000 + 6 * 60 * 60 * 1000);
  assert.equal(payments.doc.changeType, "renewal");
});

test("cancelling keeps the badge and says so once", async (t) => {
  const { autopay } = setup(t);
  await start();
  await finish(calls.sessions[0], "sub_1");
  calls.mails.length = 0;
  subscriptions.sub_1 = { ...subscriptions.sub_1, cancel_at_period_end: true };
  const event = { type: "customer.subscription.updated", data: { object: { id: "sub_1" } } };
  await handleVerificationAutopayEvent(event);
  await handleVerificationAutopayEvent(event);
  assert.equal(autopay.doc.status, "canceling");
  assert.equal(autopay.doc.nextChargeAt, null);
  subscriptions.sub_1.status = "canceled";
  await handleVerificationAutopayEvent({ ...event, type: "customer.subscription.deleted" });
  assert.equal(autopay.doc.status, "canceled");
  assert.deepEqual(calls.mails, ["Your Verified Badge Auto-pay Is Cancelled"]);
  assert.equal(calls.markPaid.length, 0);
});

test("badge events are told apart from Professional plan events", () => {
  const badge = { purpose: "verification_autopay" };
  const event = (object) => ({ data: { object } });
  assert.equal(isVerificationAutopayEvent(event({ object: "checkout.session", metadata: badge })), true);
  assert.equal(isVerificationAutopayEvent(event({ object: "subscription", metadata: badge })), true);
  assert.equal(isVerificationAutopayEvent(event({ object: "invoice", metadata: {}, parent: { subscription_details: { metadata: badge } } })), true);
  assert.equal(isVerificationAutopayEvent(event({ object: "checkout.session", metadata: { companyId: "C1", trialDays: "30" } })), false);
  assert.equal(isVerificationAutopayEvent(event({ object: "invoice", parent: { subscription_details: { metadata: {} } } })), false);
  assert.equal(isVerificationAutopayEvent(event({ object: "checkout.session", metadata: null })), false);
});
