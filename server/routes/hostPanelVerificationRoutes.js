const router = require("express").Router();
const {
  searchNomadCompaniesForClaim,
  getNomadCompanyListingsForClaim,
} = require("../controllers/hostCompanyControllers/hostCompanyControllers");
const { verifyHostPanelServiceKey } = require("../middlewares/verifyHostPanelServiceKey");
const { setLogModule } = require("../middlewares/logContext");

const {
  submitHostPanelVerificationRequest,
  payHostPanelVerification,
  getHostPanelVerificationStatus,
  updateHostPanelBadgeVisibility,
  getVerificationLeadHistory,
} = require("../controllers/companyVerificationPaymentsControllers");
const {
  startVerificationAutopay,
  openVerificationAutopayPortal,
} = require("../controllers/verificationAutopayControllers");
const { getHostPanelPlanInvoices, getHostPanelRenewalQuote } = require("../controllers/planPaymentControllers");
const {
  sendBookingPaymentLinkEmail,
  getBookingPaymentStatuses,
  getBookingReceipt,
} = require("../controllers/hostUserControllers");

router.use(setLogModule("HostPanel Verification Requests"));
router.use(verifyHostPanelServiceKey);

router.get("/nomad-companies/search", searchNomadCompaniesForClaim);
router.get("/nomad-companies/:companyId/listings", getNomadCompanyListingsForClaim);
router.get("/verification-requests", getHostPanelVerificationStatus);
router.post("/verification-requests", submitHostPanelVerificationRequest);
router.post("/verification-requests/pay", payHostPanelVerification);
router.post("/verification-requests/autopay", startVerificationAutopay);
router.post("/verification-requests/autopay/portal", openVerificationAutopayPortal);
router.patch("/verification-requests/badge-visibility", updateHostPanelBadgeVisibility);
router.get("/verification-requests/:id/history", getVerificationLeadHistory);
router.get("/plan/:companyId/invoices", getHostPanelPlanInvoices);
router.post("/plan/:companyId/renewal-quote", getHostPanelRenewalQuote);
router.post("/booking-payment-links", sendBookingPaymentLinkEmail);
router.get("/booking-payment-links", getBookingPaymentStatuses);
router.get("/booking-receipt", getBookingReceipt);

module.exports = router;
