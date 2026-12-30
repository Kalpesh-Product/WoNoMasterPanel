const router = require("express").Router();
const { verifyPartnersPanelServiceKey } = require("../middlewares/verifyPartnersPanelServiceKey");
const { createPartnerPlanCheckout } = require("../controllers/partnerBillingControllers");

router.use(verifyPartnersPanelServiceKey);
router.post("/checkout", createPartnerPlanCheckout);

module.exports = router;
