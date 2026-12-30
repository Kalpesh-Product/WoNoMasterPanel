const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
const PlanPaymentLink = require("../models/PlanPaymentLink");
const HostLeadCompany = require("../models/hostCompany/hostLeadCompany");
const Workspace = require("../models/hostCompany/Workspace");
const { sendMail } = require("../config/nodemailerConfig");
const {
  buildPlanPaymentEmail,
  buildPlanPaymentConfirmationEmail,
  buildPlanStartedEmail,
  buildSubscriptionPaymentFailedEmail,
  buildSubscriptionCanceledEmail,
  buildTrialStartedEmail,
  buildSubscriptionWillNotRenewEmail,
  buildSubscriptionResumedEmail,
} = require("../utils/emailTemplates");
const {
  computeCustomPlanPrice,
  computeCustomPlanMonthlyPrice,
  expandCustomPlanModuleIds,
  getCustomPlanPricingBreakdown,
  getProfessionalPlanPriceUsd,
  getProfessionalAnnualPlanPriceUsd,
  getBasicPlanPriceUsd,
  getBasicAnnualPlanPriceUsd,
  getOrCreatePlanPricingSettings,
  listModulePricing,
  buildCustomPlanPricingBreakdownFromRows,
} = require("../services/modulePricingService");
const {
  getDefaultEnabledModuleIdsForWorkspace,
  getUnlockedModuleGroups,
} = require("../config/hostWorkspaceModuleCatalog");
const { activatePaidPlanForCompany } = require("../services/planActivationService");
const { buildPlanTimeline } = require("../services/planHistoryService");
const { restoreTeamAccess } = require("../services/planExpiryService");

const PLAN_LABELS = { basic: "Basic Plan", professional: "Professional Plan", custom: "Custom Plan" };
const PLAN_RANK = { basic: 0, professional: 1, custom: 2 };

const normalizeBillingCycle = (value) =>
  ["monthly", "annual"].includes(String(value || "").trim().toLowerCase())
    ? String(value).trim().toLowerCase()
    : "monthly";

// Stripe API 2025-03-31.basil moved the subscription reference on invoices
// from invoice.subscription to invoice.parent.subscription_details.subscription.
// Read both so webhooks work with old and new payload shapes.
const resolveInvoiceSubscriptionId = (invoice) => {
  const raw =
    invoice?.parent?.subscription_details?.subscription ??
    invoice?.subscription ??
    "";
  return typeof raw === "object" ? String(raw?.id || "") : String(raw || "");
};

const escapeRegex = (value = "") => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeIdList = (value = []) =>
  Array.from(new Set((Array.isArray(value) ? value : []).map((id) => String(id).trim()).filter(Boolean))).sort();

const sameIdList = (a = [], b = []) => {
  const first = normalizeIdList(a);
  const second = normalizeIdList(b);
  return first.length === second.length && first.every((id, index) => id === second[index]);
};

const normalizePriceOverrides = (value) => {
  const source = value && typeof value === "object" ? value : {};
  const entries = Object.entries(source)
    .map(([itemId, priceUsd]) => [String(itemId).trim(), Number(priceUsd)])
    .filter(([itemId, priceUsd]) => itemId && Number.isFinite(priceUsd));
  return Object.fromEntries(entries);
};

const samePriceOverrides = (a, b) => {
  const first = normalizePriceOverrides(a);
  const second = normalizePriceOverrides(b);
  const firstKeys = Object.keys(first).sort();
  const secondKeys = Object.keys(second).sort();
  return (
    firstKeys.length === secondKeys.length &&
    firstKeys.every((key, index) => key === secondKeys[index] && first[key] === second[key])
  );
};

// Same prefix/name-fallback matching convention already used in
// hostCompanyControllers.js's updateUpgradePaymentStatus.
const resolveWorkspaceForCompany = async ({ companyId, companyName }) => {
  const orClauses = [];
  if (companyId) {
    orClauses.push({ companyId: { $regex: new RegExp(`^${escapeRegex(companyId)}(?:$|-)`, "i") } });
  }
  if (companyName) {
    orClauses.push({ businessName: { $regex: new RegExp(`^${escapeRegex(companyName)}$`, "i") } });
  }
  if (!orClauses.length) return null;
  return Workspace.findOne({ $or: orClauses, isActive: true });
};

// Where Stripe sends the host after a successful payment. Mirrors
// companyVerificationPaymentsControllers.js's resolveHostPanelFrontendUrl —
// duplicated locally rather than imported to avoid a circular require with
// hostUserControllers.js (which requires this file for the webhook branch).
const resolveHostPanelFrontendUrl = () => {
  if (process.env.HOST_PANEL_RETURN_BASE_URL) {
    return String(process.env.HOST_PANEL_RETURN_BASE_URL).replace(/\/+$/, "");
  }
  const base =
    process.env.NODE_ENV === "production"
      ? process.env.HOST_PANEL_FRONTEND_URL || "https://hostpanel.wono.co"
      : process.env.HOST_PANEL_FRONTEND_URL_DEV ||
        process.env.HOST_PANEL_FRONTEND_URL_LOCAL ||
        "http://localhost:3006";
  return String(base).replace(/\/+$/, "");
};

// initial = first-ever paid plan for this company; renewal = same plan
// renewing its monthly cycle; upgrade/downgrade = switched tier.
const computeChangeType = (previousPlan, newPlan) => {
  const prev = String(previousPlan || "").toLowerCase();
  if (!prev || prev === "basic") return "initial";
  if (prev === newPlan) return "renewal";
  return (PLAN_RANK[newPlan] ?? 0) > (PLAN_RANK[prev] ?? 0) ? "upgrade" : "downgrade";
};

// Used only to PREVIEW the new cycle's start/end dates in the payment-link
// email before the host has actually paid — the authoritative value is set
// on the webhook (or, for a pre-registration initial payment, when the
// workspace is actually created in completeWorkspaceSetup on HostPanel).
// Monthly covers +1 calendar month; annual covers +12 months (one full
// yearly cycle, matching the rate × 12 charged for it).
const computeProjectedPeriod = (currentExpiryDate, billingCycle = "monthly") => {
  const start =
    currentExpiryDate && new Date(currentExpiryDate) > new Date()
      ? new Date(currentExpiryDate)
      : new Date();
  const end = new Date(start);
  if (normalizeBillingCycle(billingCycle) === "annual") {
    end.setFullYear(end.getFullYear() + 1);
  } else {
    end.setMonth(end.getMonth() + 1);
  }
  return { start, end };
};

// What this plan costs right now. monthly → the monthly rate once. annual →
// the annual total (professionalAnnualPlanPriceUsd is the FULL yearly price,
// e.g. $1,999/yr charged once for a single 12-month cycle) or the custom
// yearly total.
const getPlanAmountUsd = ({
  plan,
  cycle,
  customModuleIds = [],
  customPriceOverrides = {},
  customOverallDiscountUsd = 0,
}) => {
  const isAnnual = cycle === "annual";
  if (plan === "professional") {
    return isAnnual ? getProfessionalAnnualPlanPriceUsd() : getProfessionalPlanPriceUsd();
  }
  if (plan === "basic") {
    return isAnnual ? getBasicAnnualPlanPriceUsd() : getBasicPlanPriceUsd();
  }
  return computeCustomPlanPrice(customModuleIds, cycle, customPriceOverrides, customOverallDiscountUsd);
};

// Shared by the signup-lead "Send Payment Link" action and the
// already-onboarded-workspace upgrade/renewal flow. Basic only calls this
// while staff have set a real Basic price above $0 — while it's $0, Basic
// skips payment entirely (see the basicPlanPriceUsd guard in
// sendPlanPaymentLink below, which never lets a $0 request reach here).
const createAndSendPlanPaymentLink = async ({
  leadId = null,
  companyId,
  companyName,
  leadName,
  leadEmail,
  plan,
  previousPlan = null,
  customModuleIds = [],
  customPriceOverrides = {},
  customOverallDiscountUsd = 0,
  billingCycle = "monthly",
}) => {
  const normalizedPlan = String(plan || "").toLowerCase();
  const cycle = normalizeBillingCycle(billingCycle);
  if (!["basic", "professional", "custom"].includes(normalizedPlan)) {
    throw new Error("plan must be 'basic', 'professional' or 'custom'");
  }
  if (!leadEmail) throw new Error("leadEmail is required");

  const workspace = await resolveWorkspaceForCompany({ companyId, companyName });
  const changeType = computeChangeType(previousPlan, normalizedPlan);

  const customPricingBreakdown =
    normalizedPlan === "custom"
      ? await getCustomPlanPricingBreakdown(customModuleIds, customPriceOverrides, customOverallDiscountUsd)
      : null;
  const amount = await getPlanAmountUsd({
    plan: normalizedPlan,
    cycle,
    customModuleIds,
    customPriceOverrides,
    customOverallDiscountUsd,
  });

  const { start: projectedStart, end: projectedEnd } = computeProjectedPeriod(
    workspace?.planExpiryDate,
    cycle,
  );

  const planLabel = PLAN_LABELS[normalizedPlan];
  const cycleLabel = cycle === "annual" ? "Annual" : "Monthly";

  const paymentLink = await stripe.paymentLinks.create({
    line_items: [
      {
        price_data: {
          currency: "usd",
          unit_amount: Math.round(amount * 100),
          product_data: {
            name: `${changeType === "renewal" ? `${planLabel} — ${cycleLabel} Renewal` : planLabel} (${companyName || leadName})`,
          },
        },
        quantity: 1,
      },
    ],
    // Produces a real Stripe Invoice (PDF + hosted page) we attach to the
    // confirmation email and show on the Plan & Billing tab — no local PDF
    // generation involved.
    invoice_creation: { enabled: true },
    after_completion: {
      type: "redirect",
      // Public page (a first-time payer has no account yet, so the old
      // logged-in /profile/... target just bounced them to login). Stripe fills
      // in the session id, which the page uses to poll the payment status.
      redirect: { url: `${resolveHostPanelFrontendUrl()}/payment-success?session_id={CHECKOUT_SESSION_ID}` },
    },
  });

  const checkoutUrl = `${paymentLink.url}?prefilled_email=${encodeURIComponent(leadEmail)}`;

  await PlanPaymentLink.create({
    companyId,
    workspaceId: workspace?._id || null,
    leadId,
    leadName,
    leadEmail,
    companyName,
    plan: normalizedPlan,
    previousPlan: previousPlan || null,
    changeType,
    billingCycle: cycle,
    customModuleIds: normalizedPlan === "custom" ? customModuleIds : [],
    customPriceOverrides: normalizedPlan === "custom" ? customPriceOverrides || {} : {},
    customOverallDiscountUsd: normalizedPlan === "custom" ? Number(customOverallDiscountUsd) || 0 : 0,
    customPricingBreakdown: customPricingBreakdown || undefined,
    amount,
    currency: "usd",
    periodStart: projectedStart,
    periodEnd: projectedEnd,
    stripePaymentLinkId: paymentLink.id,
    stripePaymentLinkUrl: paymentLink.url,
  });

  await sendMail({
    to: leadEmail,
    ...buildPlanPaymentEmail({
      customerName: leadName,
      companyName,
      planLabel,
      paymentLinkUrl: checkoutUrl,
      amount,
      changeType,
      billingCycle: cycle,
      projectedStart,
      projectedEnd,
      customPricingBreakdown,
    }),
  });

  return { paymentLinkUrl: checkoutUrl, amount, changeType, billingCycle: cycle };
};

// POST /api/hosts/plan-payments/send  { companyId, plan, customModuleIds?, companyName?, email?, name? }
// Staff-triggered: works both for a signup lead pre-registration (no
// Workspace yet — companyId is the Nomads lead id at this stage, matching
// PlanPaymentLink's identifier the same way BookingPaymentLink used to key
// off leadId) and for an already-onboarded workspace requesting an
// upgrade/renewal (companyId is the real HostLeadCompany/Workspace
// companyId there).
const sendPlanPaymentLink = async (req, res, next) => {
  try {
    const {
      companyId,
      plan,
      customModuleIds,
      customPriceOverrides,
      customOverallDiscountUsd,
      companyName,
      email,
      name,
      billingCycle,
    } = req.body || {};
    if (!companyId) return res.status(400).json({ message: "companyId is required" });
    const normalizedRequestedPlan = String(plan || "").toLowerCase();
    if (!["basic", "professional", "custom"].includes(normalizedRequestedPlan)) {
      return res.status(400).json({ message: "plan must be 'basic', 'professional' or 'custom'" });
    }
    // Basic only takes a payment link once staff have actually set a real
    // price — while it's $0, there's nothing to charge, so refuse instead
    // of minting a pointless Stripe link for $0.
    if (normalizedRequestedPlan === "basic" && !((await getBasicPlanPriceUsd()) > 0)) {
      return res.status(400).json({ message: "Basic plan is currently free — no payment link needed." });
    }

    const resolvedCompanyId = String(companyId).trim();
    let lead = await HostLeadCompany.findOne({ companyId: resolvedCompanyId });
    if (!lead) {
      // First time this lead is being sent a plan payment link — no
      // HostLeadCompany row exists yet at this early stage, so create one
      // (mirrors the upsert createHostInvite does later at invite time).
      if (!email) {
        return res.status(400).json({ message: "email is required to create a new lead record" });
      }
      lead = await HostLeadCompany.create({
        companyId: resolvedCompanyId,
        companyName: companyName || "",
        pocEmail: String(email).trim().toLowerCase(),
        pocName: name || "",
        plan: "basic",
        status: "closed",
        source: "signup-lead",
      });
    }

    const normalizedPlan = String(plan).toLowerCase();
    // Cycle from the request; falls back to the lead's remembered cycle
    // (set from their HostUser submission or a prior link send), guaranteed
    // "monthly" otherwise.
    const cycle = normalizeBillingCycle(billingCycle || lead.billingCycle);
    const resolvedCustomModuleIds =
      normalizedPlan === "custom"
        ? await expandCustomPlanModuleIds(
            Array.isArray(customModuleIds) && customModuleIds.length
              ? customModuleIds
              : lead.customPlanModuleIds || [],
          )
        : [];
    // Discount inputs from this request, falling back to whatever staff last
    // saved for this lead (mirrors the customModuleIds fallback above).
    const resolvedCustomPriceOverrides =
      normalizedPlan === "custom"
        ? customPriceOverrides && Object.keys(customPriceOverrides || {}).length
          ? normalizePriceOverrides(customPriceOverrides)
          : normalizePriceOverrides(lead.customPlanModulePriceOverrides)
        : {};
    const resolvedCustomOverallDiscountUsd =
      normalizedPlan === "custom"
        ? Number.isFinite(Number(customOverallDiscountUsd))
          ? Math.max(0, Number(customOverallDiscountUsd))
          : Number(lead.customPlanOverallDiscountUsd) || 0
        : 0;

    // Reuse an already-outstanding pending link for this exact company+plan
    // instead of minting a new Stripe Payment Link on every click — without
    // this, a double-click (or staff re-clicking "Send Payment Link" before
    // the first email lands) creates multiple live links for the same
    // request, and only one of them ever actually gets paid.
    const pendingCandidates = await PlanPaymentLink.find({
      companyId: lead.companyId,
      plan: normalizedPlan,
      billingCycle: cycle,
      status: "pending",
    }).sort({ createdAt: -1 });
    // Never reuse a link minted before a price change: the host was just shown
    // the current amount.
    const currentAmount = await getPlanAmountUsd({
      plan: normalizedPlan,
      cycle,
      customModuleIds: resolvedCustomModuleIds,
      customPriceOverrides: resolvedCustomPriceOverrides,
      customOverallDiscountUsd: resolvedCustomOverallDiscountUsd,
    });
    // An abandoned free-trial checkout is also a pending row, but it has no
    // payment link to send the host to.
    const payableCandidates = pendingCandidates.filter((link) => link.stripePaymentLinkUrl);
    const existingPending = payableCandidates.find(
      (link) =>
        link.amount === currentAmount &&
        (normalizedPlan !== "custom" ||
          (sameIdList(link.customModuleIds, resolvedCustomModuleIds) &&
            samePriceOverrides(link.customPriceOverrides, resolvedCustomPriceOverrides) &&
            Number(link.customOverallDiscountUsd || 0) === resolvedCustomOverallDiscountUsd)),
    );

    let paymentLinkUrl;
    let amount;
    let changeType;
    if (existingPending) {
      paymentLinkUrl = `${existingPending.stripePaymentLinkUrl}?prefilled_email=${encodeURIComponent(lead.pocEmail)}`;
      amount = existingPending.amount;
      changeType = existingPending.changeType;
      // Still resend the email (staff clicking "Send" again usually means
      // the host lost/never got it) — just reusing the same live Stripe
      // link instead of minting a new one.
      await sendMail({
        to: lead.pocEmail,
        ...buildPlanPaymentEmail({
          customerName: lead.pocName,
          companyName: lead.companyName,
          planLabel: PLAN_LABELS[normalizedPlan],
          paymentLinkUrl,
          amount,
          changeType,
          billingCycle: existingPending.billingCycle || cycle,
          projectedStart: existingPending.periodStart,
          projectedEnd: existingPending.periodEnd,
          customPricingBreakdown: existingPending.customPricingBreakdown,
        }),
      });
    } else {
      ({ paymentLinkUrl, amount, changeType } = await createAndSendPlanPaymentLink({
        leadId: lead._id,
        companyId: lead.companyId,
        companyName: lead.companyName,
        leadName: lead.pocName,
        leadEmail: lead.pocEmail,
        plan: normalizedPlan,
        previousPlan: lead.plan || null,
        customModuleIds: resolvedCustomModuleIds,
        customPriceOverrides: resolvedCustomPriceOverrides,
        customOverallDiscountUsd: resolvedCustomOverallDiscountUsd,
        billingCycle: cycle,
      }));
    }

    // Close the links still asking for an old price, so an earlier email can't
    // be used to pay it.
    await Promise.all(
      payableCandidates
        .filter(
          (link) =>
            link.amount !== currentAmount &&
            (normalizedPlan !== "custom" || sameIdList(link.customModuleIds, resolvedCustomModuleIds)),
        )
        .map((link) =>
          stripe.paymentLinks
            .update(link.stripePaymentLinkId, { active: false })
            .catch((error) =>
              console.error(`Could not close old payment link ${link.stripePaymentLinkId}:`, error.message),
            ),
        ),
    );

    lead.requestedPlan = normalizedPlan;
    lead.billingCycle = cycle;
    if (normalizedPlan === "custom" && resolvedCustomModuleIds.length) {
      lead.customPlanModuleIds = resolvedCustomModuleIds;
      lead.customPlanModulePriceOverrides = resolvedCustomPriceOverrides;
      lead.customPlanOverallDiscountUsd = resolvedCustomOverallDiscountUsd;
    }
    lead.paymentLinkUrl = paymentLinkUrl;
    lead.paymentLinkSentAt = new Date();
    // Deliberately NOT touching paymentStatus/paymentConfirmedAt here —
    // those reflect whether the plan has actually been paid for, which only
    // the payment webhook (handlePlanPaymentWebhookEvent) is allowed to set.
    // Sending/resending a link (including a legitimate renewal request for
    // an already-active plan) must never silently "unpay" it.
    lead.upgradeStatus = lead.paymentStatus ? lead.upgradeStatus : "payment_link_sent";
    await lead.save();

    return res.status(200).json({
      message: existingPending
        ? "Reused the already-pending payment link for this plan"
        : "Plan payment link sent successfully",
      paymentLinkUrl,
      amount,
      changeType,
      billingCycle: cycle,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/hosts/plan-payments/custom-selection
// { companyId, customModuleIds, email?, name?, companyName? }
// Saves the modules staff chose for a Custom-plan signup lead WITHOUT sending
// anything, so the quote can be built up (e.g. after a call) and the payment
// link sent later. Creates the lead row the same way sending a link would.
const saveLeadCustomSelection = async (req, res, next) => {
  try {
    const { companyId, customModuleIds, priceOverrides, overallDiscountUsd, companyName, email, name } =
      req.body || {};
    if (!companyId) return res.status(400).json({ message: "companyId is required" });
    if (!Array.isArray(customModuleIds)) {
      return res.status(400).json({ message: "customModuleIds must be an array" });
    }
    const ids = await expandCustomPlanModuleIds(customModuleIds);
    const resolvedPriceOverrides = normalizePriceOverrides(priceOverrides);
    const resolvedOverallDiscountUsd = Math.max(0, Number(overallDiscountUsd) || 0);

    const resolvedCompanyId = String(companyId).trim();
    let lead = await HostLeadCompany.findOne({ companyId: resolvedCompanyId });
    if (!lead) {
      if (!email) {
        return res.status(400).json({ message: "email is required to create a new lead record" });
      }
      lead = await HostLeadCompany.create({
        companyId: resolvedCompanyId,
        companyName: companyName || "",
        pocEmail: String(email).trim().toLowerCase(),
        pocName: name || "",
        plan: "basic",
        status: "closed",
        source: "signup-lead",
      });
    }

    lead.customPlanModuleIds = ids;
    lead.customPlanModulePriceOverrides = resolvedPriceOverrides;
    lead.customPlanOverallDiscountUsd = resolvedOverallDiscountUsd;
    await lead.save();

    return res.status(200).json({
      message: "Selection saved",
      customModuleIds: ids,
      priceOverrides: resolvedPriceOverrides,
      overallDiscountUsd: resolvedOverallDiscountUsd,
      monthlyPriceUsd: await computeCustomPlanMonthlyPrice(ids, resolvedPriceOverrides, resolvedOverallDiscountUsd),
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/hosts/plan-payments/custom-selections
// -> { [companyId]: { moduleIds, priceOverrides, overallDiscountUsd } } for
// leads that already have a saved Custom-plan selection (Signup Leads shows
// "N modules" and pre-fills the picker, discounts included, from it).
const getLeadCustomSelections = async (req, res, next) => {
  try {
    const rows = await HostLeadCompany.find({ "customPlanModuleIds.0": { $exists: true } })
      .select("companyId customPlanModuleIds customPlanModulePriceOverrides customPlanOverallDiscountUsd")
      .lean();
    const byCompanyId = {};
    for (const row of rows) {
      if (row.companyId) {
        byCompanyId[row.companyId] = {
          moduleIds: row.customPlanModuleIds || [],
          priceOverrides: row.customPlanModulePriceOverrides || {},
          overallDiscountUsd: row.customPlanOverallDiscountUsd || 0,
        };
      }
    }
    return res.status(200).json(byCompanyId);
  } catch (error) {
    next(error);
  }
};

// GET /api/hosts/plan-payments  -> latest payment-link status per companyId,
// for the Signup Leads / Upgrade Plan tables' Payment Status columns.
const getPlanPaymentStatuses = async (req, res, next) => {
  try {
    // Free days are not a payment.
    const links = await PlanPaymentLink.find({ changeType: { $ne: "free_days" } })
      .sort({ createdAt: -1 })
      .select("companyId status amount currency plan billingCycle paidAt createdAt hostedInvoiceUrl invoicePdfUrl")
      .lean();

    // Prefer a PAID link over a pending one for the same company — a
    // newer pending duplicate/renewal link must never visually undo an
    // already-successful payment (this is what caused "payment done, email
    // received, but status still shows Pending": a stray newer pending
    // link was masking the real paid one). Within the same paid-ness, the
    // newest link wins.
    const statusByCompanyId = {};
    for (const link of links) {
      const key = String(link.companyId || "");
      if (!key) continue;
      const existing = statusByCompanyId[key];
      if (!existing || (existing.status !== "paid" && link.status === "paid")) {
        statusByCompanyId[key] = link;
      }
    }
    return res.status(200).json(statusByCompanyId);
  } catch (error) {
    next(error);
  }
};

// GET /api/hosts/host-companies/:companyId/plan-history — every plan
// payment attempt ever made for this company (not just the latest, unlike
// getPlanPaymentStatuses above), newest first, for the Host Companies view
// modal's plan history section.
const getHostCompanyPlanHistory = async (req, res, next) => {
  try {
    const { companyId } = req.params;
    const [history, lead, workspace] = await Promise.all([
      PlanPaymentLink.find({ companyId })
        .sort({ createdAt: -1 })
        .select(
          "plan previousPlan changeType customModuleIds billingCycle amount currency status paidAt periodStart periodEnd hostedInvoiceUrl invoicePdfUrl createdAt",
        )
        .lean(),
      HostLeadCompany.findOne({ companyId })
        .select("planEvents trialStartAt trialEndAt bonusTrialOffer createdAt")
        .lean(),
      Workspace.findOne({ companyId, isDeleted: { $ne: true } })
        .sort({ createdAt: 1 })
        .select("planExpiryDate createdAt")
        .lean(),
    ]);
    return res
      .status(200)
      .json({ history, timeline: buildPlanTimeline({ lead, workspace, links: history }) });
  } catch (error) {
    next(error);
  }
};

// The plan and modules the company had before this payment, for the success
// screen. The first write wins: a retry would compare the new plan with itself.
// Display only, so a failure never blocks activating a paid plan.
const recordPlanChange = async (link, paidCustomModuleIds) => {
  if (!link.workspaceId || link.planChange) return;
  try {
    const workspace = await Workspace.findById(link.workspaceId)
      .select("selectedPlan customPlanModuleIds businessTypes")
      .lean();
    if (!workspace) return;
    const fromPlan = workspace.selectedPlan || "basic";
    await PlanPaymentLink.updateOne(
      { _id: link._id, planChange: null },
      {
        $set: {
          planChange: {
            fromPlan,
            unlockedModuleGroups: getUnlockedModuleGroups({
              fromPlan,
              fromCustomModuleIds: workspace.customPlanModuleIds || [],
              plan: link.plan,
              customModuleIds: paidCustomModuleIds,
              businessTypes: workspace.businessTypes,
            }),
          },
        },
      },
    );
  } catch (error) {
    console.error("Could not record what a plan payment changed:", error.message);
  }
};

// Applies a paid PlanPaymentLink onto its Workspace (plan lifecycle fields +
// module restoration if it had been downgraded) and onto the HostLeadCompany
// tracking row. Shared by the webhook and, for symmetry, could be reused by
// a manual "resync" action later if ever needed.
const applyPaidPlanToWorkspace = async (link) => {
  const paidCustomModuleIds =
    link.plan === "custom"
      ? await expandCustomPlanModuleIds(link.customModuleIds || [])
      : [];
  await recordPlanChange(link, paidCustomModuleIds);
  // A plan is company/account-level, not unit-level. Resolve every current
  // non-deleted workspace at confirmation time so linked or disabled units
  // cannot remain on the previous plan. workspaceId is still included as a
  // fallback for legacy records whose company id/name no longer match.
  const workspacePlanUpdate = await activatePaidPlanForCompany({
    companyId: link.companyId,
    companyName: link.companyName,
    workspaceId: link.workspaceId,
    plan: link.plan,
    billingCycle: link.billingCycle,
    paidAt: link.paidAt || new Date(),
    periodStart: link.periodStart,
    periodEnd: link.periodEnd,
    customModuleIds: paidCustomModuleIds,
    customPlanMonthlyPriceUsd:
      link.plan === "custom"
        ? link.customPricingBreakdown?.totalMonthlyPriceUsd
        : null,
  });
  // Still genuinely no workspace (pre-registration initial payment, and none
  // was created since) — nothing to update here. completeWorkspaceSetup
  // (HostPanel) reads HostLeadCompany's paymentStatus/paymentConfirmedAt/plan
  // when the Workspace is actually created and initializes the same
  // lifecycle fields at that point.

  // Its old card subscription is over. Left in place, the id would make the
  // downgrade job treat this company as auto-renewing forever.
  await HostLeadCompany.updateOne(
    { companyId: link.companyId, subscriptionStatus: "canceled" },
    { $set: { stripeSubscriptionId: "" } },
  );
  await HostLeadCompany.updateOne(
    { companyId: link.companyId },
    {
      $set: {
        plan: link.plan,
        previousPlan: link.previousPlan || undefined,
        billingCycle: link.billingCycle || "monthly",
        paymentStatus: true,
        paymentConfirmedAt: link.paidAt || new Date(),
        upgradeStatus: "active",
        // A real payment ends any trial — otherwise a converted paying
        // customer still shows "trialing" on the staff analytics dashboard.
        subscriptionStatus: "active",
        ...(link.plan === "custom"
          ? { customPlanModuleIds: paidCustomModuleIds }
          : {}),
      },
      // Only set inviteUnlockedAt if not already set — a company that pays,
      // gets invited, then later renews should not have its original
      // unlock timestamp overwritten.
      $setOnInsert: {},
    },
  );
  await HostLeadCompany.updateOne(
    { companyId: link.companyId, inviteUnlockedAt: null },
    { $set: { inviteUnlockedAt: link.paidAt || new Date() } },
  );
  return workspacePlanUpdate;
};

// GET /api/public/trial-checkout-status?session_id=cs_...
// Public, same convention as getPublicPlanPaymentStatus below: the Checkout
// Session id from startTrialCheckout's success_url redirect is the only
// credential. Powers HostPanel's /trial-success page, which polls until
// handleTrialSubscriptionCheckoutCompleted (the webhook) confirms the
// trial. Returns "pending" (never a 404) before that — startTrialCheckout
// pre-creates the PlanPaymentLink row as "pending" at session-creation
// time precisely so this never looks like "payment not found" during the
// brief window before the webhook lands.
const getPublicTrialCheckoutStatus = async (req, res, next) => {
  try {
    const sessionId = String(req.query.session_id || "").trim();
    if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
      return res.status(400).json({ message: "A valid session_id is required" });
    }

    const link = await PlanPaymentLink.findOne({ stripeCheckoutSessionId: sessionId }).lean();
    if (!link || link.status !== "paid") {
      return res.status(200).json({ status: "pending" });
    }

    return res.status(200).json({
      status: "confirmed",
      companyName: link.companyName || "",
      trialEndAt: link.periodEnd,
      hostedInvoiceUrl: link.hostedInvoiceUrl || null,
      unlockedModuleGroups: link.planChange?.unlockedModuleGroups || [],
    });
  } catch (error) {
    next(error);
  }
};

// Called from hostUserControllers.js's handleStripeWebhook dispatcher once
// it's confirmed session.payment_link belongs to a PlanPaymentLink.
// GET /api/public/plan-payment-status?session_id=cs_...
// Public: the (unguessable) Stripe checkout session id from the payment-link
// redirect is the only credential. Powers HostPanel's /payment-success page,
// which polls until the webhook has confirmed the payment on our side.
const getPublicPlanPaymentStatus = async (req, res, next) => {
  try {
    const sessionId = String(req.query.session_id || "").trim();
    if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
      return res.status(400).json({ message: "A valid session_id is required" });
    }

    let session;
    try {
      session = await stripe.checkout.sessions.retrieve(sessionId);
    } catch (error) {
      return res.status(404).json({ message: "Payment not found" });
    }
    let link = session?.payment_link
      ? await PlanPaymentLink.findOne({ stripePaymentLinkId: session.payment_link }).lean()
      : null;
    if (!link) return res.status(404).json({ message: "Payment not found" });

    // Self-heal a confirmed current payment if the original webhook reached
    // Stripe/PlanPaymentLink but failed before entitlement activation. This
    // also repairs affected in-flight payments after deployment without
    // requiring staff to charge again or manually edit the workspace.
    const cycleStillCurrent =
      !link.periodEnd || new Date(link.periodEnd).getTime() > Date.now();
    if (
      session.payment_status === "paid" &&
      link.status === "paid" &&
      !link.workspaceAppliedAt &&
      cycleStillCurrent
    ) {
      await applyPaidPlanToWorkspace(link);
      link = await PlanPaymentLink.findByIdAndUpdate(
        link._id,
        { workspaceAppliedAt: new Date() },
        { new: true },
      ).lean();
    }

    // Stripe can confirm payment before our workspace writes finish. Keep the
    // success page in "processing" until the paid plan has actually applied.
    const confirmed = link.status === "paid" && Boolean(link.workspaceAppliedAt);
    const status = confirmed
      ? "confirmed"
      : session.payment_status === "paid"
        ? "processing"
        : "unpaid";

    const [local = "", domain = ""] = String(link.leadEmail || "").split("@");
    const maskedEmail = domain
      ? `${local.slice(0, 2)}${"*".repeat(Math.max(local.length - 2, 1))}@${domain}`
      : "";

    return res.status(200).json({
      status,
      companyName: link.companyName || "",
      plan: link.plan,
      planLabel: PLAN_LABELS[link.plan] || link.plan,
      billingCycle: link.billingCycle,
      changeType: link.changeType,
      amount: link.amount,
      currency: link.currency,
      paidAt: confirmed ? link.paidAt : null,
      periodEnd: confirmed ? link.periodEnd : null,
      hostedInvoiceUrl: confirmed ? link.hostedInvoiceUrl || null : null,
      // false for a first-time payer whose account doesn't exist yet — they
      // wait for the invite email rather than heading to login.
      hasWorkspace: Boolean(link.workspaceId),
      fromPlan: link.planChange?.fromPlan || link.previousPlan || "basic",
      unlockedModuleGroups: (confirmed && link.planChange?.unlockedModuleGroups) || [],
      email: maskedEmail,
    });
  } catch (error) {
    next(error);
  }
};

const handlePlanPaymentWebhookEvent = async (session) => {
  // Atomic "transition once" — a Stripe redelivery finds nothing left to
  // update on the second call.
  const updated = await PlanPaymentLink.findOneAndUpdate(
    { stripePaymentLinkId: session.payment_link, status: { $ne: "paid" } },
    { status: "paid", paidAt: new Date(), stripeCheckoutSessionId: session.id },
    { new: true },
  );
  const link =
    updated || (await PlanPaymentLink.findOne({ stripePaymentLinkId: session.payment_link }));
  if (!link) return;
  // A paid row is not necessarily an applied row: activation can fail after
  // Stripe confirms payment. Only workspaceAppliedAt proves the entitlement
  // write completed; otherwise a webhook redelivery must retry it. Email
  // delivery remains independently retryable below.
  const alreadyApplied = Boolean(link.workspaceAppliedAt);

  let stripeInvoiceId = link.stripeInvoiceId || null;
  let invoicePdfUrl = link.invoicePdfUrl || null;
  let hostedInvoiceUrl = link.hostedInvoiceUrl || null;
  if (session.invoice && !stripeInvoiceId) {
    try {
      const invoice = await stripe.invoices.retrieve(session.invoice);
      stripeInvoiceId = invoice.id;
      invoicePdfUrl = invoice.invoice_pdf || null;
      hostedInvoiceUrl = invoice.hosted_invoice_url || null;
    } catch (error) {
      console.error("Failed to retrieve Stripe invoice for plan payment:", error.message);
    }
  }

  // Recompute the real cycle from the workspace's current state right before
  // applying it (module changes/plan changes between link creation and
  // actual payment are rare but possible) — falls back to the projected
  // values stored at link-creation time if no workspace exists yet.
  let periodStart = link.periodStart;
  let periodEnd = link.periodEnd;
  if (link.workspaceId) {
    const workspace = await Workspace.findById(link.workspaceId).select("planExpiryDate").lean();
    const { start, end } = computeProjectedPeriod(workspace?.planExpiryDate, link.billingCycle);
    periodStart = start;
    periodEnd = end;
  }

  let claimed = await PlanPaymentLink.findOneAndUpdate(
    { _id: link._id },
    { stripeInvoiceId, invoicePdfUrl, hostedInvoiceUrl, periodStart, periodEnd },
    { new: true },
  );

  if (!alreadyApplied) {
    await applyPaidPlanToWorkspace(claimed);
    claimed = await PlanPaymentLink.findByIdAndUpdate(
      claimed._id,
      { workspaceAppliedAt: new Date() },
      { new: true },
    );
  }

  if (claimed.changeType === "initial" && !claimed.planStartedEmailSentAt) {
    await sendMail({
      to: claimed.leadEmail,
      ...buildPlanStartedEmail({
        customerName: claimed.leadName,
        companyName: claimed.companyName,
        planLabel: PLAN_LABELS[claimed.plan],
        startDate: claimed.periodStart,
      }),
    });
    claimed = await PlanPaymentLink.findByIdAndUpdate(
      claimed._id,
      { planStartedEmailSentAt: new Date() },
      { new: true },
    );
  }

  if (!claimed.confirmationEmailSentAt) {
    await sendMail({
      to: claimed.leadEmail,
      ...buildPlanPaymentConfirmationEmail({
        customerName: claimed.leadName,
        companyName: claimed.companyName,
        planLabel: PLAN_LABELS[claimed.plan],
        amount: claimed.amount,
        paidAt: claimed.paidAt,
        periodEnd: claimed.periodEnd,
        changeType: claimed.changeType,
        invoiceUrl: claimed.hostedInvoiceUrl || claimed.invoicePdfUrl,
        customPricingBreakdown: claimed.customPricingBreakdown,
      }),
      attachments: claimed.invoicePdfUrl
        ? [
            {
              filename: `invoice-${PLAN_LABELS[claimed.plan]?.replace(/\s+/g, "-") || claimed.plan}.pdf`,
              path: claimed.invoicePdfUrl,
              contentType: "application/pdf",
            },
          ]
        : undefined,
    });
    await PlanPaymentLink.updateOne(
      { _id: claimed._id },
      { confirmationEmailSentAt: new Date() },
    );
  }
};

// GET /api/hostpanel/plan/:companyId/invoices — called by HostPanel's own
// planBillingControllers.ts proxy (same service-key convention as the
// verification-requests endpoints on this router) for the Plan & Billing tab.
const getHostPanelPlanInvoices = async (req, res, next) => {
  try {
    const { companyId } = req.params;
    const links = await PlanPaymentLink.find({ companyId, status: "paid" })
      .sort({ paidAt: -1 })
      .select("plan amount currency paidAt hostedInvoiceUrl invoicePdfUrl changeType periodStart periodEnd")
      .lean();
    return res.status(200).json({ invoices: links });
  } catch (error) {
    next(error);
  }
};

// POST /api/hostpanel/plan/:companyId/renewal-quote  { extraModuleIds? }
// What renewing this company's Custom plan costs: the modules it has now, the
// ones it can still add (each with the extra it adds per month), and the total
// for the current pick. `customModuleIds` is what the client then sends to
// /plan-payments/send, which prices it the same way.
const getHostPanelRenewalQuote = async (req, res, next) => {
  try {
    const { companyId } = req.params;
    const requestedExtraIds = Array.isArray(req.body?.extraModuleIds)
      ? req.body.extraModuleIds.map(String)
      : [];
    const [workspace, lead, settings, pricingRows] = await Promise.all([
      Workspace.findOne({ companyId, isDeleted: { $ne: true } })
        .sort({ createdAt: 1 })
        .select("businessTypes customPlanModuleIds")
        .lean(),
      HostLeadCompany.findOne({ companyId }).lean(),
      getOrCreatePlanPricingSettings(),
      listModulePricing(),
    ]);
    if (!workspace) return res.status(404).json({ message: "Company not found" });

    // The workspace holds what was paid for. The lead's list can already hold
    // extras from a payment link nobody paid.
    const currentIds = workspace.customPlanModuleIds?.length
      ? workspace.customPlanModuleIds
      : lead?.customPlanModuleIds || [];
    const priceOverrides = normalizePriceOverrides(lead?.customPlanModulePriceOverrides);
    const overallDiscountUsd = Number(lead?.customPlanOverallDiscountUsd) || 0;
    const quote = (moduleIds) =>
      buildCustomPlanPricingBreakdownFromRows({
        moduleIds,
        settings,
        pricingRows,
        priceOverrides,
        overallDiscountUsd,
      });

    const current = quote(currentIds);
    const ownedIds = new Set([
      ...currentIds,
      ...current.lineItems.flatMap((item) => [item.itemId, ...item.includesModuleIds]),
      ...getDefaultEnabledModuleIdsForWorkspace("custom", workspace.businessTypes),
    ]);
    const isOwned = (row) =>
      ownedIds.has(row.itemId) ||
      (row.includesModuleIds?.length > 0 && row.includesModuleIds.every((id) => ownedIds.has(id)));
    const availableModules = pricingRows
      .filter((row) => !isOwned(row))
      .map((row) => ({
        itemId: row.itemId,
        itemType: row.itemType,
        label: row.label || row.itemId,
        includesModuleIds: row.includesModuleIds || [],
        addedMonthlyPriceUsd:
          Math.round(
            (quote([...currentIds, row.itemId]).totalMonthlyPriceUsd - current.totalMonthlyPriceUsd) * 100,
          ) / 100,
      }));

    const availableIds = new Set(availableModules.map((row) => row.itemId));
    const customModuleIds = await expandCustomPlanModuleIds([
      ...currentIds,
      ...requestedExtraIds.filter((id) => availableIds.has(id)),
    ]);
    const [monthlyTotalUsd, annualTotalUsd] = await Promise.all(
      ["monthly", "annual"].map((cycle) =>
        computeCustomPlanPrice(customModuleIds, cycle, priceOverrides, overallDiscountUsd),
      ),
    );

    return res.status(200).json({
      currentModules: current.lineItems.map(({ itemId, label }) => ({ itemId, label })),
      currentMonthlyUsd: current.totalMonthlyPriceUsd,
      availableModules,
      customModuleIds,
      monthlyTotalUsd,
      annualTotalUsd,
    });
  } catch (error) {
    next(error);
  }
};

// Webhook counterpart to startTrialCheckout (hostCompanyControllers.js) —
// called once Stripe confirms the subscription-mode Checkout Session
// completed (card captured, trial started). Does the exact same
// HostLeadCompany/Workspace flip the old no-card startTrial does, plus
// records the Stripe customer/subscription ids and a $0 PlanPaymentLink
// row so this trial start shows up in the same Plan History/invoices
// views a Payment Link purchase would.
const handleTrialSubscriptionCheckoutCompleted = async (session) => {
  const companyId = session.metadata?.companyId || session.client_reference_id;
  if (!companyId) return;

  const leadCompany = await HostLeadCompany.findOne({ companyId });
  if (!leadCompany) return;
  // Redelivery safety — this exact subscription already applied.
  if (leadCompany.stripeSubscriptionId === session.subscription && leadCompany.isTrialActive) return;

  // There's no Stripe-side trial anymore (see startTrialCheckout) — this is
  // purely OUR OWN "free month" bookkeeping for banners/crons, computed
  // from the duration that was in effect when this checkout was created.
  const now = new Date();
  const trialDays = Number(session.metadata?.trialDays) || 30;
  const trialEndAt = new Date(now.getTime() + trialDays * 24 * 60 * 60 * 1000);

  leadCompany.stripeCustomerId = session.customer;
  leadCompany.stripeSubscriptionId = session.subscription;
  leadCompany.trialStartAt = now;
  leadCompany.trialEndAt = trialEndAt;
  leadCompany.isTrialActive = true;
  leadCompany.hasUsedTrial = true;
  leadCompany.subscriptionStatus = "trialing";
  leadCompany.plan = "professional";
  // Only recorded here, once Stripe confirms the checkout actually
  // completed — an abandoned checkout must not burn the company's one
  // redemption (same timing as hasUsedTrial above). Consumes the staff
  // override the moment it's used, so it's a one-shot grant, not a
  // standing permission.
  if (session.metadata?.appliedPromotionCodeId) {
    leadCompany.redeemedPromotionCodeId = session.metadata.appliedPromotionCodeId;
    leadCompany.promoCodeRetryAllowed = false;
  }
  await leadCompany.save();

  const workspaces = await Workspace.find({ companyId }).select("_id isActive businessTypes");
  await restoreTeamAccess(workspaces, "professional");
  await Promise.all(
    workspaces.map((workspace) =>
      Workspace.updateOne(
        { _id: workspace._id },
        {
          $set: {
            selectedPlan: "professional",
            planStatus: "active",
            planStartDate: now,
            planExpiryDate: trialEndAt,
            planExpiryWarningSentAt: null,
            isTrialing: true,
            enabledModuleIds: getDefaultEnabledModuleIdsForWorkspace("professional", workspace.businessTypes),
          },
        },
      ),
    ),
  );

  // A real $0 Stripe invoice (invoice_creation isn't needed here — Checkout
  // in subscription mode always generates one), not a fake one.
  let stripeInvoiceId = null;
  let invoicePdfUrl = null;
  let hostedInvoiceUrl = null;
  if (session.invoice) {
    try {
      const invoice = await stripe.invoices.retrieve(session.invoice);
      stripeInvoiceId = invoice.id;
      invoicePdfUrl = invoice.invoice_pdf || null;
      hostedInvoiceUrl = invoice.hosted_invoice_url || null;
    } catch (error) {
      console.error("Failed to retrieve Stripe invoice for trial checkout:", error.message);
    }
  }

  // startTrialCheckout pre-creates this row as "pending" at session-creation
  // time (same stripeCheckoutSessionId) — update it in place rather than
  // creating a second row, but upsert as a fallback in case that row is
  // ever missing (e.g. an older session from before this field existed).
  await PlanPaymentLink.findOneAndUpdate(
    { stripeCheckoutSessionId: session.id },
    {
      companyId,
      workspaceId: workspaces[0]?._id || null,
      leadId: leadCompany._id,
      leadName: leadCompany.pocName,
      leadEmail: leadCompany.pocEmail,
      companyName: leadCompany.companyName,
      plan: "professional",
      changeType: "initial",
      planChange: {
        fromPlan: "basic",
        unlockedModuleGroups: getUnlockedModuleGroups({
          fromPlan: "basic",
          plan: "professional",
          businessTypes: workspaces[0]?.businessTypes,
        }),
      },
      billingCycle: "monthly",
      amount: 0,
      currency: "usd",
      periodStart: now,
      periodEnd: trialEndAt,
      stripeSubscriptionId: session.subscription,
      stripeCustomerId: session.customer,
      stripeCheckoutSessionId: session.id,
      status: "paid",
      paidAt: now,
      stripeInvoiceId,
      invoicePdfUrl,
      hostedInvoiceUrl,
    },
    { upsert: true },
  );

  // Same ChatGPT-style shape as their own "Your new plan" email — a real
  // invoice breakdown (not just "it started") with the $0 invoice PDF
  // attached, since it's already fetched right above, plus a working
  // "Manage Subscription" link (generated fresh here — a billing portal
  // session isn't something that can be precomputed and reused).
  const professionalPlanPriceUsd = await getProfessionalPlanPriceUsd();
  let billingPortalUrl = null;
  try {
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: session.customer,
      return_url: `${resolveHostPanelFrontendUrl()}/profile/plan-billing`,
    });
    billingPortalUrl = portalSession.url;
  } catch (error) {
    console.error("Failed to create billing portal session for trial-started email:", error.message);
  }
  await sendMail({
    to: leadCompany.pocEmail,
    ...buildTrialStartedEmail({
      customerName: leadCompany.pocName,
      companyName: leadCompany.companyName,
      planLabel: PLAN_LABELS.professional,
      trialEndAt,
      planAmountUsd: professionalPlanPriceUsd,
      hostedInvoiceUrl,
      billingPortalUrl,
    }),
    attachments: invoicePdfUrl
      ? [{ filename: "invoice-Professional-Plan.pdf", path: invoicePdfUrl, contentType: "application/pdf" }]
      : undefined,
  });
};

// invoice.paid — fires for the first real charge after a trial ends and
// every later monthly renewal on a subscription startTrialCheckout
// created. Extends planExpiryDate the same way applyPaidPlanToWorkspace
// does for a renewed Payment Link, and records a matching PlanPaymentLink
// row so it lands in the same history views.
const handleSubscriptionInvoicePaid = async (invoice, options = {}) => {
  const subscriptionId = resolveInvoiceSubscriptionId(invoice);
  if (!subscriptionId) return;
  // The $0 invoice Stripe raises when claimBonusTrial postpones the next charge
  // is not a payment.
  if (invoice.billing_reason === "subscription_update" && !invoice.amount_paid) return;

  const leadCompany = await HostLeadCompany.findOne({ stripeSubscriptionId: subscriptionId });
  if (!leadCompany) return;

  // Redelivery safety, and also covers Stripe sending invoice.paid for the
  // same $0 invoice the trial-start handler above already recorded.
  const alreadyRecorded = await PlanPaymentLink.exists({ stripeInvoiceId: invoice.id });
  if (alreadyRecorded) return;

  const workspace = await resolveWorkspaceForCompany({
    companyId: leadCompany.companyId,
    companyName: leadCompany.companyName,
  });
  // The invoice line's period is the billing month this payment covers. The
  // invoice's top-level period_start/period_end can still point at the
  // previous cycle, so prefer the matching subscription line, then fall back
  // to the invoice fields, then to a projected monthly period.
  const projected = computeProjectedPeriod(workspace?.planExpiryDate, "monthly");
  const invoiceLine =
    invoice.lines?.data?.find(
      (line) =>
        line?.parent?.subscription_item_details?.subscription === subscriptionId,
    ) || invoice.lines?.data?.[0];
  const linePeriod = invoiceLine?.period || {};
  const periodStartUnix = linePeriod.start || invoice.period_start;
  const periodEndUnix = linePeriod.end || invoice.period_end;
  const periodStart = periodStartUnix
    ? new Date(periodStartUnix * 1000)
    : projected.start;
  const periodEnd = periodEndUnix
    ? new Date(periodEndUnix * 1000)
    : projected.end;
  const paidAt = invoice.status_transitions?.paid_at
    ? new Date(invoice.status_transitions.paid_at * 1000)
    : new Date();
  const interval = invoiceLine?.price?.recurring?.interval || "month";
  const billingCycle = interval === "year" ? "annual" : "monthly";

  // Same activation path as a renewed Payment Link: flips the workspace from
  // trial to paid, sets purchasedPlan, and restores Professional modules.
  await activatePaidPlanForCompany({
    companyId: leadCompany.companyId,
    companyName: leadCompany.companyName,
    workspaceId: workspace?._id,
    plan: "professional",
    billingCycle,
    paidAt,
    periodStart,
    periodEnd,
  });

  await HostLeadCompany.updateOne(
    { _id: leadCompany._id },
    {
      $set: {
        plan: "professional",
        billingCycle,
        paymentStatus: true,
        paymentConfirmedAt: leadCompany.paymentConfirmedAt || paidAt,
        subscriptionStatus: "active",
        isTrialActive: false,
        upgradeStatus: "active",
      },
    },
  );

  const amount = (invoice.amount_paid || 0) / 100;
  await PlanPaymentLink.create({
    companyId: leadCompany.companyId,
    workspaceId: workspace?._id || null,
    leadId: leadCompany._id,
    leadName: leadCompany.pocName,
    leadEmail: leadCompany.pocEmail,
    companyName: leadCompany.companyName,
    plan: "professional",
    previousPlan: "professional",
    changeType: "renewal",
    billingCycle,
    amount,
    currency: invoice.currency || "usd",
    periodStart,
    periodEnd,
    stripeSubscriptionId: subscriptionId,
    stripeCustomerId: invoice.customer,
    stripeInvoiceId: invoice.id,
    invoicePdfUrl: invoice.invoice_pdf || null,
    hostedInvoiceUrl: invoice.hosted_invoice_url || null,
    status: "paid",
    paidAt,
  });

  if (options.notify === false) return;
  await sendMail({
    to: leadCompany.pocEmail,
    ...buildPlanPaymentConfirmationEmail({
      customerName: leadCompany.pocName,
      companyName: leadCompany.companyName,
      planLabel: PLAN_LABELS.professional,
      amount,
      paidAt,
      periodEnd,
      changeType: "renewal",
      invoiceUrl: invoice.hosted_invoice_url || invoice.invoice_pdf,
    }),
  });
};

// customer.subscription.deleted — Stripe's authoritative "this is truly
// over" signal (after the host canceled, or after Stripe exhausted its own
// retries on a failed payment). The plan keeps running to its expiry date plus
// the grace days; dropping the subscription id is what lets
// planExpiryDowngrade.js take over from Stripe then.
const handleSubscriptionCanceled = async (subscription) => {
  const leadCompany = await HostLeadCompany.findOneAndUpdate(
    { stripeSubscriptionId: subscription.id },
    { $set: { subscriptionStatus: "canceled", stripeSubscriptionId: "" } },
    { new: true },
  );
  if (!leadCompany) return;

  const workspace = await resolveWorkspaceForCompany({
    companyId: leadCompany.companyId,
    companyName: leadCompany.companyName,
  });
  const accessUntil = workspace?.planExpiryDate;
  await sendMail({
    to: leadCompany.pocEmail,
    ...buildSubscriptionCanceledEmail({
      customerName: leadCompany.pocName,
      companyName: leadCompany.companyName,
      planLabel: PLAN_LABELS.professional,
      accessUntil: accessUntil > new Date() ? accessUntil : null,
    }),
  });
};

// customer.subscription.updated — fires for many reasons (card updates,
// proration, etc.), but the one that matters here is cancel_at_period_end
// changing: that's set the instant the host clicks "Cancel subscription"
// in the billing portal, well before the subscription actually ends
// (customer.subscription.deleted, handled above) — same timing as
// ChatGPT's own "Your plan will not renew" email. previousAttributes
// (from the raw Stripe event, not the subscription object itself) is how
// we know this specific field just changed, rather than something else on
// the subscription.
const handleSubscriptionUpdated = async (subscription, previousAttributes = {}) => {
  // Stripe's Billing Portal schedules a cancellation one of two ways
  // depending on account/portal configuration: the classic
  // cancel_at_period_end boolean, OR (confirmed against a real portal
  // cancellation on this account) by setting cancel_at to a specific
  // future timestamp instead, leaving cancel_at_period_end false the
  // whole time. Watch for either field actually changing, and use
  // whichever one is actually set to decide "is a cancellation now
  // scheduled" rather than assuming cancel_at_period_end is the only signal.
  const cancelFieldsChanged =
    Object.prototype.hasOwnProperty.call(previousAttributes, "cancel_at_period_end") ||
    Object.prototype.hasOwnProperty.call(previousAttributes, "cancel_at");
  if (!cancelFieldsChanged) return;

  const leadCompany = await HostLeadCompany.findOne({ stripeSubscriptionId: subscription.id });
  if (!leadCompany) return;

  const isNowScheduledToCancel = Boolean(subscription.cancel_at_period_end || subscription.cancel_at);

  if (isNowScheduledToCancel) {
    await HostLeadCompany.updateOne(
      { _id: leadCompany._id },
      {
        $set: { subscriptionStatus: "canceling" },
        $push: { planEvents: { type: "renewal_canceled", plan: "professional" } },
      },
    );
    const workspace = await resolveWorkspaceForCompany({
      companyId: leadCompany.companyId,
      companyName: leadCompany.companyName,
    });
    const accessUntil = subscription.cancel_at
      ? new Date(subscription.cancel_at * 1000)
      : workspace?.planExpiryDate || new Date(subscription.current_period_end * 1000);
    await sendMail({
      to: leadCompany.pocEmail,
      ...buildSubscriptionWillNotRenewEmail({
        customerName: leadCompany.pocName,
        companyName: leadCompany.companyName,
        planLabel: PLAN_LABELS.professional,
        accessUntil,
      }),
    });
  } else {
    // Changed their mind — back to whatever Stripe's own status says
    // (trialing/active), not hardcoded, since this can happen during
    // either period.
    await HostLeadCompany.updateOne(
      { _id: leadCompany._id },
      { $set: { subscriptionStatus: subscription.status || "active" } },
    );
    await sendMail({
      to: leadCompany.pocEmail,
      ...buildSubscriptionResumedEmail({
        customerName: leadCompany.pocName,
        companyName: leadCompany.companyName,
        planLabel: PLAN_LABELS.professional,
      }),
    });
  }
};

// invoice.payment_failed — the auto-charge (trial end, or any later
// renewal) on a card-backed subscription didn't go through. Marks
// subscriptionStatus "past_due" for staff visibility and emails the host a
// direct link to update their card via Stripe's billing portal, same
// "fix it right from the email" pattern ChatGPT-style billing uses.
// Deliberately doesn't downgrade anything itself — Stripe keeps retrying
// on its own schedule (invoice.next_payment_attempt below), and if it
// keeps failing, the existing planExpiryDowngrade.js cron is still what
// eventually downgrades them once planExpiryDate passes, same safety net
// already in place for every other expiry case.
const handleSubscriptionPaymentFailed = async (invoice) => {
  const subscriptionId = resolveInvoiceSubscriptionId(invoice);
  if (!subscriptionId) return;

  const leadCompany = await HostLeadCompany.findOneAndUpdate(
    { stripeSubscriptionId: subscriptionId },
    { $set: { subscriptionStatus: "past_due" } },
    { new: true },
  );
  if (!leadCompany) return;

  let billingPortalUrl = null;
  try {
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: invoice.customer,
      return_url: `${resolveHostPanelFrontendUrl()}/profile/plan-billing`,
    });
    billingPortalUrl = portalSession.url;
  } catch (error) {
    console.error("Failed to create billing portal session for payment-failed email:", error.message);
  }

  await sendMail({
    to: leadCompany.pocEmail,
    ...buildSubscriptionPaymentFailedEmail({
      customerName: leadCompany.pocName,
      companyName: leadCompany.companyName,
      planLabel: PLAN_LABELS.professional,
      amount: (invoice.amount_due || 0) / 100,
      nextRetryDate: invoice.next_payment_attempt ? new Date(invoice.next_payment_attempt * 1000) : null,
      billingPortalUrl,
    }),
  });
};

// POST /api/hosts/billing-portal  { companyId } -> { url }
// Stripe's own hosted page for managing a card-backed subscription (update
// card, cancel) — same idea as ChatGPT's "Manage subscription". Only
// meaningful for a company that started its trial through
// startTrialCheckout (has a stripeCustomerId) rather than the old no-card
// flow.
const createBillingPortalSession = async (req, res, next) => {
  try {
    const { companyId } = req.body || {};
    if (!companyId) return res.status(400).json({ message: "companyId is required" });

    const leadCompany = await HostLeadCompany.findOne({ companyId: String(companyId).trim() });
    if (!leadCompany?.stripeCustomerId) {
      return res.status(404).json({ message: "No billing account found for this company." });
    }

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: leadCompany.stripeCustomerId,
      return_url: `${resolveHostPanelFrontendUrl()}/profile/plan-billing`,
    });

    return res.status(200).json({ url: portalSession.url });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createAndSendPlanPaymentLink,
  sendPlanPaymentLink,
  saveLeadCustomSelection,
  getLeadCustomSelections,
  getPlanPaymentStatuses,
  getHostCompanyPlanHistory,
  getPublicPlanPaymentStatus,
  getPublicTrialCheckoutStatus,
  handlePlanPaymentWebhookEvent,
  resolveWorkspaceForCompany,
  getHostPanelPlanInvoices,
  getHostPanelRenewalQuote,
  resolveHostPanelFrontendUrl,
  handleTrialSubscriptionCheckoutCompleted,
  handleSubscriptionInvoicePaid,
  handleSubscriptionCanceled,
  handleSubscriptionUpdated,
  handleSubscriptionPaymentFailed,
  createBillingPortalSession,
};
