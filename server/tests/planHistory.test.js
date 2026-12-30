const test = require("node:test");
const assert = require("node:assert/strict");
const { buildPlanTimeline } = require("../services/planHistoryService");

const day = (value) => new Date(`${value}T00:00:00.000Z`);
const now = day("2026-12-30");
const types = (timeline) => timeline.map((event) => event.type);

test("Basic, purchase, expiry, trial and expiry again, newest first", () => {
  const timeline = buildPlanTimeline({
    now,
    workspace: { createdAt: day("2026-10-02"), planExpiryDate: day("2026-12-16") },
    lead: { createdAt: day("2026-09-30"), trialStartAt: day("2026-11-16"), trialEndAt: day("2026-12-16") },
    links: [
      { status: "paid", plan: "professional", changeType: "initial", amount: 199, paidAt: day("2026-10-01"), periodStart: day("2026-10-01"), periodEnd: day("2026-11-01") },
      { status: "pending", plan: "custom", changeType: "upgrade", amount: 300, createdAt: day("2026-10-05") },
    ],
  });
  assert.deepEqual(types(timeline), ["expired", "trial_started", "expired", "purchased", "joined"]);
  assert.equal(timeline[0].at.toISOString(), day("2026-12-16").toISOString());
});

test("a renewal in time is not an expiry, and a card trial is listed once", () => {
  const timeline = buildPlanTimeline({
    now,
    workspace: { createdAt: day("2026-11-01"), planExpiryDate: day("2027-01-17") },
    lead: { trialStartAt: day("2026-11-17"), trialEndAt: day("2026-12-17") },
    links: [
      { status: "paid", plan: "professional", changeType: "initial", amount: 0, paidAt: day("2026-11-17"), periodStart: day("2026-11-17"), periodEnd: day("2026-12-17") },
      { status: "paid", plan: "professional", changeType: "renewal", amount: 199, paidAt: day("2026-12-17"), periodStart: day("2026-12-17"), periodEnd: day("2027-01-17") },
    ],
  });
  assert.deepEqual(types(timeline), ["renewal", "trial_started", "joined"]);
});

test("free days show who gave them, the claim, and close the expiry gap", () => {
  const timeline = buildPlanTimeline({
    now,
    workspace: { createdAt: day("2026-10-01"), planExpiryDate: day("2027-01-05") },
    lead: {
      bonusTrialOffer: { active: false, setAt: day("2026-12-20"), claimedAt: day("2026-12-26"), durationDays: 10 },
      planEvents: [
        { type: "trial_started", plan: "professional", at: day("2026-11-18"), periodStart: day("2026-11-18"), periodEnd: day("2026-12-18") },
        { type: "moved_to_basic", plan: "professional", at: day("2026-12-21") },
        { type: "free_days_offered", at: day("2026-12-22"), days: 10, byEmail: "staff@example.com" },
        { type: "free_days_claimed", plan: "professional", at: day("2026-12-26"), days: 10, periodStart: day("2026-12-26"), periodEnd: day("2027-01-05") },
      ],
    },
  });
  assert.deepEqual(types(timeline), [
    "free_days_claimed", "free_days_offered", "moved_to_basic", "expired", "trial_started", "joined",
  ]);
  assert.equal(timeline[1].byEmail, "staff@example.com");
});

test("a signup with no unit yet only shows the signup", () => {
  const timeline = buildPlanTimeline({ now, workspace: null, lead: { createdAt: day("2026-12-01") } });
  assert.deepEqual(timeline.map(({ type, plan }) => [type, plan]), [["joined", null]]);
});
