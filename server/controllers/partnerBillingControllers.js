const axios = require("axios");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
const {
  PARTNERS_PANEL_API_URL,
  PARTNERS_PANEL_ADMIN_API_KEY,
} = require("../config/partnersPanel");

const partnerAdminClient = axios.create({
  baseURL: `${PARTNERS_PANEL_API_URL}/admin`,
  headers: { "x-admin-api-key": PARTNERS_PANEL_ADMIN_API_KEY },
  timeout: 15000,
});

const getPartnerSubscriptionDetails = async (subscriptionId) => {
  const subscription = await stripe.subscriptions.retrieve(String(subscriptionId), {
    expand: ["latest_invoice"],
  });
  const subscriptionItem = subscription.items?.data?.[0];
  const currentPeriodStart = subscription.current_period_start || subscriptionItem?.current_period_start;
  const currentPeriodEnd = subscription.current_period_end || subscriptionItem?.current_period_end;
  const details = {
    periodStart: currentPeriodStart ? new Date(currentPeriodStart * 1000).toISOString() : null,
    periodEnd: currentPeriodEnd ? new Date(currentPeriodEnd * 1000).toISOString() : null,
    stripeInvoiceId: "",
    hostedInvoiceUrl: "",
    invoicePdfUrl: "",
  };

  const invoice = subscription.latest_invoice;
  const resolvedInvoice = invoice && typeof invoice === "object"
    ? invoice
    : invoice
      ? await stripe.invoices.retrieve(String(invoice))
      : null;

  if (resolvedInvoice) {
    details.stripeInvoiceId = String(resolvedInvoice.id || "");
    details.hostedInvoiceUrl = String(resolvedInvoice.hosted_invoice_url || "");
    details.invoicePdfUrl = String(resolvedInvoice.invoice_pdf || "");
  }
  return details;
};

const validRedirectUrl = (value) => {
  try {
    const original = String(value || "").trim();
    const parsed = new URL(original);
    // Preserve Stripe's literal {CHECKOUT_SESSION_ID} placeholder. URL#toString
    // percent-encodes the braces, which prevents Stripe from replacing it.
    return ["http:", "https:"].includes(parsed.protocol) ? original : "";
  } catch {
    return "";
  }
};

// POST /api/internal/partner-billing/checkout
// Partners Panel supplies only its server-validated plan snapshot. Master
// Panel owns Stripe, creates the customer/session, and handles the webhook.
const createPartnerPlanCheckout = async (req, res, next) => {
  try {
    const {
      partnerId,
      email,
      name,
      plan,
      billingCycle,
      amount,
      currency,
      stripeCustomerId,
      previousSubscriptionId,
      successUrl,
      cancelUrl,
    } = req.body || {};

    const normalizedPlan = String(plan || "").trim().toLowerCase();
    const normalizedCycle = String(billingCycle || "").trim().toLowerCase();
    const normalizedAmount = Number(amount);
    const normalizedCurrency = String(currency || "USD").trim().toLowerCase();
    const normalizedEmail = String(email || "").trim().toLowerCase();
    const normalizedPartnerId = String(partnerId || "").trim();
    const normalizedSuccessUrl = validRedirectUrl(successUrl);
    const normalizedCancelUrl = validRedirectUrl(cancelUrl);

    if (!normalizedPartnerId || !normalizedEmail) {
      return res.status(400).json({ message: "Partner ID and email are required." });
    }
    if (!["starter", "growth"].includes(normalizedPlan)) {
      return res.status(400).json({ message: "Choose a valid paid partner plan." });
    }
    if (!["monthly", "annual"].includes(normalizedCycle)) {
      return res.status(400).json({ message: "Choose monthly or annual billing." });
    }
    if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
      return res.status(400).json({ message: "A valid plan amount is required." });
    }
    if (!/^[a-z]{3}$/.test(normalizedCurrency)) {
      return res.status(400).json({ message: "A valid currency is required." });
    }
    if (!normalizedSuccessUrl || !normalizedCancelUrl) {
      return res.status(400).json({ message: "Valid checkout return URLs are required." });
    }

    let customerId = String(stripeCustomerId || "").trim();
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: normalizedEmail,
        name: String(name || "").trim() || undefined,
        metadata: { partnerId: normalizedPartnerId, source: "partners_panel" },
      });
      customerId = customer.id;
    }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: normalizedCurrency,
            unit_amount: Math.round(normalizedAmount * 100),
            recurring: { interval: normalizedCycle === "annual" ? "year" : "month" },
            product_data: {
              name: `WONO Partner ${normalizedPlan === "growth" ? "Customise" : "Starter"} Plan`,
            },
          },
        },
      ],
      success_url: normalizedSuccessUrl,
      cancel_url: normalizedCancelUrl,
      client_reference_id: normalizedPartnerId,
      metadata: {
        kind: "partner_plan_upgrade",
        partnerId: normalizedPartnerId,
        plan: normalizedPlan,
        billingCycle: normalizedCycle,
        previousSubscriptionId: String(previousSubscriptionId || ""),
      },
      subscription_data: {
        metadata: {
          kind: "partner_plan_upgrade",
          partnerId: normalizedPartnerId,
          plan: normalizedPlan,
          billingCycle: normalizedCycle,
        },
      },
    });

    if (!session.url) {
      return res.status(502).json({ message: "Stripe did not return a checkout URL." });
    }

    return res.status(200).json({
      message: "Stripe checkout created.",
      checkoutUrl: session.url,
      checkoutSessionId: session.id,
      stripeCustomerId: customerId,
    });
  } catch (error) {
    next(error);
  }
};

const handlePartnerPlanCheckoutCompleted = async (session) => {
  if (session.metadata?.kind !== "partner_plan_upgrade" || session.payment_status === "unpaid") {
    return;
  }

  let billingDetails = {
    periodStart: null,
    periodEnd: null,
    stripeInvoiceId: "",
    hostedInvoiceUrl: "",
    invoicePdfUrl: "",
  };

  if (session.subscription) {
    try {
      billingDetails = await getPartnerSubscriptionDetails(session.subscription);
    } catch (error) {
      console.error("Could not load partner subscription period or invoice:", error.message);
    }
  }

  const payload = {
    partnerId: session.metadata.partnerId,
    plan: session.metadata.plan,
    billingCycle: session.metadata.billingCycle,
    stripeCheckoutSessionId: session.id,
    stripeCustomerId: String(session.customer || ""),
    stripeSubscriptionId: String(session.subscription || ""),
    amount: Number(session.amount_total || 0) / 100,
    currency: String(session.currency || "USD").toUpperCase(),
    ...billingDetails,
  };

  await partnerAdminClient.post("/plan-payments/confirm", payload);

  const previousSubscriptionId = String(session.metadata.previousSubscriptionId || "");
  if (previousSubscriptionId && previousSubscriptionId !== payload.stripeSubscriptionId) {
    await stripe.subscriptions.cancel(previousSubscriptionId).catch((error) => {
      console.error("Could not cancel previous partner subscription:", error.message);
    });
  }
};

const listPartnerPlanPayments = async (req, res, next) => {
  try {
    const response = await partnerAdminClient.get("/plan-payments", { params: req.query });
    const payments = Array.isArray(response.data?.data) ? response.data.data : [];
    const data = await Promise.all(
      payments.map(async (payment) => {
        const needsStripeDetails = payment.status === "paid"
          && payment.stripeSubscriptionId
          && (!payment.periodEnd || (!payment.hostedInvoiceUrl && !payment.invoicePdfUrl));
        if (!needsStripeDetails) return payment;
        try {
          return {
            ...payment,
            ...(await getPartnerSubscriptionDetails(payment.stripeSubscriptionId)),
          };
        } catch (error) {
          console.error("Could not enrich partner plan payment:", error.message);
          return payment;
        }
      }),
    );
    return res.status(200).json({ ...response.data, data });
  } catch (error) {
    return next(error);
  }
};

const handlePartnerPlanSubscriptionDeleted = async (subscription) => {
  if (subscription.metadata?.kind !== "partner_plan_upgrade") return false;

  await partnerAdminClient.post("/plan-payments/subscription-ended", {
    partnerId: subscription.metadata.partnerId,
    stripeSubscriptionId: subscription.id,
  });
  return true;
};

module.exports = {
  createPartnerPlanCheckout,
  listPartnerPlanPayments,
  handlePartnerPlanCheckoutCompleted,
  handlePartnerPlanSubscriptionDeleted,
};
