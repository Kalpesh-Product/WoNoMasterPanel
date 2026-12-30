const test = require("node:test");
const assert = require("node:assert/strict");

process.env.STRIPE_SECRET_KEY ||= "sk_test_dummy";

const stub = (id, exports) => {
  const filename = require.resolve(id);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};
const mails = [];
let runJob;
stub("stripe", () => ({
  invoices: {
    createPreview: async ({ subscription }) => {
      assert.equal(subscription, "sub_1");
      return { amount_due: 14900 };
    },
  },
  billingPortal: { sessions: { create: async () => ({ url: "https://billing.example.com" }) } },
}));
stub("../config/nodemailerConfig", { sendMail: async (mail) => mails.push(mail) });
stub("node-schedule", { scheduleJob: (_rule, callback) => { runJob = callback; } });

const Workspace = require("../models/hostCompany/Workspace");
const HostLeadCompany = require("../models/hostCompany/hostLeadCompany");
require("../jobs/planExpiryReminders");

const remind = async (t, isTrialing) => {
  mails.length = 0;
  const lead = { companyId: "C1", pocEmail: "poc@example.com", stripeSubscriptionId: "sub_1", stripeCustomerId: "cus_1" };
  t.mock.method(Workspace, "find", async () => [
    { _id: "W1", companyId: "C1", businessName: "C1", selectedPlan: "professional", planExpiryDate: new Date(), isTrialing },
  ]);
  t.mock.method(Workspace, "updateOne", async () => ({}));
  t.mock.method(HostLeadCompany, "distinct", async () => ["C1"]);
  t.mock.method(HostLeadCompany, "findOne", () => ({ lean: async () => lead }));
  await runJob();
  assert.equal(mails.length, 1);
  return mails[0];
};

test("a paying company gets a renewal email with its own price", async (t) => {
  const mail = await remind(t, false);
  assert.equal(mail.subject, "Your WONO Plan Renews Soon");
  assert.match(mail.html, /\$149\.00/);
  assert.doesNotMatch(mail.html, /free trial/i);
});

test("a company on a trial still gets the trial email", async (t) => {
  const mail = await remind(t, true);
  assert.equal(mail.subject, "Your WONO Free Trial Is Ending Soon");
  assert.match(mail.html, /Your free trial of the Professional Plan/);
});
