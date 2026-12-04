const router = require("express").Router();
const { verifyPartnersPanelServiceKey } = require("../middlewares/verifyPartnersPanelServiceKey");
const { createVisaQuotePaymentLinkInternal } = require("../controllers/visaQuotePaymentsControllers");

router.use(verifyPartnersPanelServiceKey);
router.post("/:caseRef/create-link", createVisaQuotePaymentLinkInternal);

module.exports = router;
