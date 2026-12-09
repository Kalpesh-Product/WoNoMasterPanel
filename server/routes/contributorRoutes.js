const router = require("express").Router();
const { uploadSpreadsheets } = require("../config/multerConfig");
const { setLogModule } = require("../middlewares/logContext");
const {
  getContributors,
  getContributorLocations,
  updateContributor,
  bulkUpsertContributors,
} = require("../controllers/contributorControllers");

router.use(setLogModule("Contributors"));

router.get("/", getContributors);
router.get("/locations", getContributorLocations);
router.patch("/:id", updateContributor);
router.post("/bulk-upload", uploadSpreadsheets.single("file"), bulkUpsertContributors);

module.exports = router;
