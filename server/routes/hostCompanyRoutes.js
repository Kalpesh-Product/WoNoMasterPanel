const router = require("express").Router();
const upload = require("../config/multerConfig");
const verifyJwt = require("../middlewares/verifyJwt");
const requireModuleAccess = require("../middlewares/requireModuleAccess");
const { COUNTRY_TO_CONTINENT } = require("../utils/countryContinent");
const { setLogAction, setLogModule } = require("../middlewares/logContext");
const { getCompanyOverview } = require("../controllers/companyOverviewController");

// Default module for company management routes; nomad listing routes below
// override it with their own tag.
router.use(setLogModule("Companies"));

const {
  createCompany,
  createDirectoryCompany,
  getCompany,
  getCompanies,
  getCompanyLocations,
  bulkInsertCompanies,
  updateServices,
  activateProduct,
  setListingPublicStatus,
  getPublicLocationTree,
  bulkSetListingPublicStatus,
  bulkSetListingActiveStatus,
  bulkInsertLogos,
  uploadLogo,
  editCompany,
  getHostLeadCompanies,
  updateHostCompanyAccess,
  sendUpgradePaymentLink,
  requestUpgradePlan,
  startTrial,
  startTrialCheckout,
  getTrialCompanies,
  setBonusTrialOffer,
  setPromoCodeRetryAllowed,
  claimBonusTrial,
  updateRequestedPlanModules,
  updateUpgradePaymentStatus,
  markUpgradeSuccessEmailSent,
  transferNomadListing,
  getLinkedNomadCompanyMeta,
  getEffectiveNomadSourceForCompany,
  getCompaniesListingRequests,
  approveCompaniesListingRequest,
  rejectCompaniesListingRequest,
  rejectExistingCompanyClaim,
  getExistingCompanyClaims,
  getExistingCompanyClaimDetail,
} = require("../controllers/hostCompanyControllers/hostCompanyControllers");
const {
  getAllCompanyListings,
  getCompanyListings,
  createCompanyListings,
  createCompanyListing,
  editCompanyListing,
  recoverProduct,
} = require("../controllers/hostListingControllers");
const {
  getDestinationsData,
  getWonoDestinationAnalytics,
  createWonoDestination,
  updateWonoDestination,
  bulkImportDestinationRanking,
  bulkUpdateDestinationMetrics,
} = require("../controllers/destinationDataControllers");
const {
  getDestinationListingSummary,
  getDestinationListings,
  updateDestinationListingInfo,
  bulkImportDestinationListings,
  getUploadedDestinations,
} = require("../controllers/destinationListingControllers");
const { uploadSpreadsheets } = require("../config/multerConfig");
const {
  getCompanyUnits,
  getCompanyRecoveryQueue,
  setUnitActiveStatus,
  deleteUnit,
  recoverUnit,
} = require("../controllers/hostCompanyControllers/unitManagementControllers");
const {
  sendPlanPaymentLink,
  saveLeadCustomSelection,
  getLeadCustomSelections,
  getPlanPaymentStatuses,
  getHostCompanyPlanHistory,
  createBillingPortalSession,
} = require("../controllers/planPaymentControllers");
const {
  getPlanPricing,
  getPricingCatalog,
  updateBasePricing,
  upsertPricingItem,
  removePricingItem,
  setCustomPlanModules,
  listPromotionCodes,
  createPromotionCode,
  setPromotionCodeActive,
  deletePromotionCode,
} = require("../controllers/planPricingControllers");
const { getHostInvoices, markHostInvoiceAsPaid } = require("../controllers/hostInvoiceControllers");

//company
router.post(
  "/bulk-insert-companies",
  upload.single("companies"),
  setLogModule("Data Upload"),
  bulkInsertCompanies,
);
// router.patch("/bulk-insert-logos", upload.single("logos"), bulkInsertLogos);
router.post("/onboard-company", createCompany);
router.post("/companies", verifyJwt, createDirectoryCompany);
router.get("/location-continents", verifyJwt, (_req, res) => {
  res.json(COUNTRY_TO_CONTINENT);
});
router.patch("/edit-company", upload.single("logo"), editCompany);
router.patch("/activate-product", activateProduct);
router.patch("/set-public-status", setListingPublicStatus);
router.patch("/recover-product", recoverProduct);
router.get("/public-location-tree", getPublicLocationTree);
router.patch("/bulk-set-public-status", bulkSetListingPublicStatus);
router.patch("/bulk-set-active-status", bulkSetListingActiveStatus);
router.patch("/update-services", updateServices);
router.patch("/send-upgrade-payment-link", sendUpgradePaymentLink);
router.patch("/request-upgrade-plan", requestUpgradePlan);
router.patch("/start-trial", startTrial);
router.patch("/start-trial-checkout", startTrialCheckout);
router.post("/billing-portal", createBillingPortalSession);
router.get("/trial-companies", getTrialCompanies);
router.patch(
  "/trial-companies/:companyId/bonus-offer",
  verifyJwt,
  requireModuleAccess("hostpanel.host-companies", "hostpanel.plan-pricing"),
  setLogModule("Host Companies"),
  setLogAction("host-free-days-offer", "Host Free Days Offer"),
  setBonusTrialOffer,
);
router.patch("/trial-companies/:companyId/promo-retry", setPromoCodeRetryAllowed);
router.patch("/claim-bonus-trial", claimBonusTrial);
router.patch("/host-companies/:companyId/custom-plan-modules", updateRequestedPlanModules);
router.patch("/update-upgrade-payment-status", updateUpgradePaymentStatus);
router.patch("/mark-upgrade-success-email-sent", markUpgradeSuccessEmailSent);
router.post("/plan-payments/send", sendPlanPaymentLink);
router.post("/plan-payments/custom-selection", saveLeadCustomSelection);
router.get("/plan-payments/custom-selections", getLeadCustomSelections);
router.get("/plan-payments", getPlanPaymentStatuses);
router.get("/plan-pricing", getPlanPricing);
router.get("/plan-pricing/catalog", getPricingCatalog);
router.patch("/plan-pricing/settings", updateBasePricing);
router.get("/promo-codes", listPromotionCodes);
router.post("/promo-codes", createPromotionCode);
router.patch("/promo-codes/:id/active", setPromotionCodeActive);
router.delete("/promo-codes/:id", deletePromotionCode);
router.put("/plan-pricing/:itemId", upsertPricingItem);
router.delete("/plan-pricing/:itemId", removePricingItem);
router.post("/custom-plan-modules", setCustomPlanModules);
router.get("/companies", getCompanies);
router.get("/companies/overview", getCompanyOverview);
router.get("/companies/locations", getCompanyLocations);
router.get("/destinations-data", getDestinationsData);
router.get("/destination-analytics", getWonoDestinationAnalytics);
router.post("/destination-analytics", createWonoDestination);
router.patch("/destination-analytics/:id", updateWonoDestination);
router.post(
  "/destination-analytics/bulk-import",
  uploadSpreadsheets.single("file"),
  setLogModule("Data Upload"),
  setLogAction("destination-ranking-upload", "Destination Ranking Upload"),
  bulkImportDestinationRanking,
);
router.post(
  "/destination-metrics/bulk-update",
  verifyJwt,
  requireModuleAccess("dashboard.data-upload", "dashboard.data-upload.destination-metrics-upload"),
  uploadSpreadsheets.single("file"),
  setLogModule("Data Upload"),
  setLogAction("destination-metrics-upload", "Destination Metrics Upload"),
  bulkUpdateDestinationMetrics,
);
router.get("/destination-listings/summary", getDestinationListingSummary);
router.get("/destination-listings/uploaded", getUploadedDestinations);
router.get("/destination-listings", getDestinationListings);
router.patch("/destination-listings/:id", updateDestinationListingInfo);
router.post("/destination-listings/bulk-import", uploadSpreadsheets.array("files", 30), bulkImportDestinationListings);
router.get("/host-companies", getHostLeadCompanies);
router.patch(
  "/host-companies/:companyId/access",
  verifyJwt,
  requireModuleAccess("hostpanel.host-companies"),
  setLogModule("Host Companies"),
  setLogAction("host-company-access", "Host Company Access Update"),
  updateHostCompanyAccess,
);
router.get("/host-companies/:companyId/invoices", getHostInvoices);
router.patch("/host-companies/:companyId/invoices/:invoiceId/mark-paid", verifyJwt, markHostInvoiceAsPaid);
router.post(
  "/transfer-nomad-listing",
  verifyJwt,
  setLogModule("Nomad Listings"),
  transferNomadListing,
);
router.get("/host-companies/:companyId/nomad-link", getLinkedNomadCompanyMeta);
router.get("/host-companies/:companyId/plan-history", verifyJwt, getHostCompanyPlanHistory);
router.get("/companies/:companyId/nomad-source", getEffectiveNomadSourceForCompany);
router.get("/companies-requests", getCompaniesListingRequests);
router.post(
  "/companies-requests/:hostCompanyId/approve",
  setLogModule("Nomad Listings"),
  approveCompaniesListingRequest,
);
router.post(
  "/companies-requests/:hostCompanyId/reject",
  setLogModule("Nomad Listings"),
  rejectCompaniesListingRequest,
);
router.get("/existing-company-claims", getExistingCompanyClaims);
router.get("/existing-company-claims/:hostCompanyId", getExistingCompanyClaimDetail);
router.post(
  "/existing-company-claims/:hostCompanyId/reject",
  setLogModule("Nomad Listings"),
  rejectExistingCompanyClaim,
);
router.get("/company", getCompany);
router.patch("/upload-logo", uploadLogo);

//unit (workspace) management
router.get("/units", getCompanyUnits);
router.get("/units/recovery-queue", getCompanyRecoveryQueue);
router.patch("/units/:workspaceId/status", setUnitActiveStatus);
router.delete("/units/:workspaceId", deleteUnit);
router.post("/units/:workspaceId/recover", recoverUnit);

//listing
router.post(
  "/add-company-listing",
  setLogModule("Nomad Listings"),
  upload.any(),
  createCompanyListing,
);
router.patch(
  "/edit-company-listing",
  setLogModule("Nomad Listings"),
  upload.any(),
  editCompanyListing,
);
router.get("/get-companies-listings", getAllCompanyListings);
router.get("/get-company-listings", getCompanyListings);

module.exports = router;
