const router = require("express").Router();
const { setLogModule } = require("../middlewares/logContext");

router.use(setLogModule("Nomad Signup Leads"));

const {
  getNomadUsers,
  updateNomadUserAccess,
  getPopularDestinations,
  getDestinationListingAnalytics,
  getDestinationUsers,
  getDestinationLocationBreakdown,
  getNomadUserDestinationViews,
  getNomadUserListingViews,
  getNomadUserSessionLogs,
  exportNomadUserActivity,
} = require("../controllers/nomadUserControllers");

router.get("/", getNomadUsers);
router.patch("/:userId/access", updateNomadUserAccess);
router.get("/popular-destinations", getPopularDestinations);
router.get("/popular-destinations/locations", getDestinationLocationBreakdown);
router.get("/popular-destinations/listings", getDestinationListingAnalytics);
router.get("/popular-destinations/users", getDestinationUsers);
router.get("/:userId/destination-views", getNomadUserDestinationViews);
router.get("/:userId/listing-views", getNomadUserListingViews);
router.get("/:userId/sessions", getNomadUserSessionLogs);
router.get("/:userId/export", exportNomadUserActivity);

module.exports = router;
