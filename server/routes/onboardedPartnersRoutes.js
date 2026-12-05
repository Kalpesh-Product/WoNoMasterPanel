const router = require("express").Router();
const axios = require("axios");
const { setLogModule } = require("../middlewares/logContext");
const { PARTNERS_PANEL_API_URL, PARTNERS_PANEL_ADMIN_API_KEY } = require("../config/partnersPanel");
const VisaQuotePaymentLink = require("../models/VisaQuotePaymentLink");
const { listPartnerPlanPayments } = require("../controllers/partnerBillingControllers");

const client = axios.create({
  baseURL: `${PARTNERS_PANEL_API_URL}/admin`,
  headers: { "x-admin-api-key": PARTNERS_PANEL_ADMIN_API_KEY },
  timeout: 15000,
});

router.use(setLogModule("Onboarded Partners"));

const forward = (method, path) => async (req, res) => {
  try {
    const response = await client.request({
      method,
      url: typeof path === "function" ? path(req) : path,
      data: req.body,
      params: req.query,
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    return res.status(error.response?.status || 502).json({
      message: error.response?.data?.message || "Failed to reach Partners Panel.",
    });
  }
};

router.get("/partners", forward("get", "/partners"));
router.get("/reviews", forward("get", "/reviews"));
router.get("/lead-statuses", forward("get", "/lead-statuses"));
router.patch("/partners/:id", forward("patch", (req) => `/partners/${req.params.id}`));
router.get("/plan-settings", forward("get", "/plan-settings"));
router.patch("/plan-settings", forward("patch", "/plan-settings"));
router.get("/plan-payments", listPartnerPlanPayments);
router.get("/cases", forward("get", "/cases"));
router.get("/cases/:caseRef", forward("get", (req) => `/cases/${req.params.caseRef}`));
router.get("/support-tickets", forward("get", "/support-tickets"));
router.patch("/support-tickets/:id", forward("patch", (req) => `/support-tickets/${req.params.id}`));

// Service access requests raised by partners from their own dashboard.
router.get("/service-access-requests", forward("get", "/service-access-requests"));
router.patch("/service-access-requests/:id", forward("patch", (req) => `/service-access-requests/${req.params.id}`));

router.get("/follow-ups", forward("get", "/follow-ups"));
router.post("/follow-ups", forward("post", "/follow-ups"));
router.patch("/follow-ups/:id", forward("patch", (req) => `/follow-ups/${req.params.id}`));

router.get("/commissions", async (req, res) => {
  try {
    const response = await client.get("/commissions", { params: req.query });
    const commissions = response.data?.data || [];
    const caseRefs = commissions.map((entry) => entry.leadRefCode).filter(Boolean);
    const payments = await VisaQuotePaymentLink.find({ caseRef: { $in: caseRefs }, status: "paid" })
      .sort({ paidAt: -1 })
      .lean();
    const paymentByCase = payments.reduce((result, payment) => {
      if (!result.has(payment.caseRef)) result.set(payment.caseRef, payment);
      return result;
    }, new Map());
    const enriched = commissions.map((entry) => {
      const payment = paymentByCase.get(entry.leadRefCode);
      if (!payment) return entry;
      const paidAt = payment.paidAt || payment.updatedAt || payment.createdAt;
      const payoutMonth = paidAt
        ? `${new Date(paidAt).getUTCFullYear()}-${String(new Date(paidAt).getUTCMonth() + 1).padStart(2, "0")}`
        : entry.payoutMonth || "";
      return {
        ...entry,
        receivedAmount: payment.amount,
        platformFeeAmount: Math.max(0, Number(payment.amount || 0) - Number(payment.partnerPayoutAmount || 0)),
        partnerPayoutAmount: payment.partnerPayoutAmount,
        payoutMonth,
        paymentReceivedAt: paidAt,
        stripeInvoiceId: payment.stripeInvoiceId || entry.stripeInvoiceId || "",
        invoiceUrl: payment.hostedInvoiceUrl || payment.invoicePdfUrl || entry.invoiceUrl || "",
        invoicePdfUrl: payment.invoicePdfUrl || entry.invoicePdfUrl || "",
      };
    });
    return res.status(response.status).json({ ...response.data, data: enriched });
  } catch (error) {
    return res.status(error.response?.status || 502).json({
      message: error.response?.data?.message || "Failed to reach Partners Panel.",
    });
  }
});
router.post("/commissions", forward("post", "/commissions"));
router.patch("/commissions/:id", forward("patch", (req) => `/commissions/${req.params.id}`));

module.exports = router;
