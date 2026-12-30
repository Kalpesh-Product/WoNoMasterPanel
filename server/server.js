require('dotenv').config();

const dns = require('dns');
if (process.env.FORCE_GOOGLE_DNS === 'true') {
  dns.setServers(['8.8.8.8', '8.8.4.4']);
  console.log('[dns-fix] Applied Google DNS servers for local dev');
}
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const path = require("path");
const mongoose = require("mongoose");
const { buildExistingIndexes } = require("./utils/lazyCollections"); // keep above anything that loads a model
const cookieParser = require("cookie-parser");
const { corsConfig } = require("./config/corsConfig");
const connectDb = require("./config/db");
const errorHandler = require("./middlewares/errorHandler");
const authRoutes = require("./routes/auth/authRoutes");
const verifyJwt = require("./middlewares/verifyJwt");
const credentials = require("./middlewares/credentials");
const ticketsRoutes = require("./routes/ticketRoutes");
const leaveRoutes = require("./routes/leaveRoutes");
const employeeAgreementRoutes = require("./routes/employeeAgreementRoutes");
const meetingsRoutes = require("./routes/meetingRoutes");
const assetsRoutes = require("./routes/assetsRoutes");
const departmentsRoutes = require("./routes/departmentRoutes");
const companyRoutes = require("./routes/companyRoutes");
const userRoutes = require("./routes/userRoutes");
const designationRoutes = require("./routes/designationRoutes");
const roleRoutes = require("./routes/roleRoutes");
const eventRoutes = require("./routes/eventsRoutes");
const taskRoutes = require("./routes/tasksRoutes");
const performanceRoutes = require("./routes/performanceRoutes");
const accessRoutes = require("./routes/accessRoutes");
const attendanceRoutes = require("./routes/attendanceRoutes");
const amcRoutes = require("./routes/amcRoutes");
const vendorRoutes = require("./routes/vendorRoutes");
const techRoutes = require("./routes/techRoutes");
const budgetRoutes = require("./routes/budgetRoutes");
const payslipRoutes = require("./routes/payslipRoutes");
const payrollRoutes = require("./routes/payrollRoutes");
const salesRoutes = require("./routes/salesRoutes");
const visitorRoutes = require("./routes/visitorRoutes");
const websiteRoutes = require("./routes/websiteTemplatesRoutes");
const websiteTemplateRoutes = require("./routes/websiteTemplateRoutes");
const inventoryRoutes = require("./routes/inventoryRoutes");
const administrationRoutes = require("./routes/administrationRoutes");
const financeRoutes = require("./routes/financeRoutes");
const weeklyUnitRoutes = require("./routes/weeklyUnitRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const agreementRoutes = require("./routes/agreementRoutes");
const logRoutes = require("./routes/logRoutes");
const auditLogger = require("./middlewares/auditLogger");
const verifyJwtOptional = require("./middlewares/verifyJwtOptional");
const hostCompanyRoutes = require("./routes/hostCompanyRoutes");
const employeeRoutes = require("./routes/employeeRoutes");
const adminUserRoutes = require("./routes/adminUserRoutes");
const adminAccessRoutes = require("./routes/adminAccessRoutes");
const hostUserRoutes = require("./routes/hostUserRoutes");
const blogRoutes = require("./routes/blogRoutes");
const newsRoutes = require("./routes/newsRoutes");
const hostModuleCatalogRoutes = require("./routes/hostModuleCatalogRoutes");
const destinationContentRoutes = require("./routes/destinationContentRoutes");
const placesRoutes = require("./routes/placesRoutes");
const websiteCreditsRoutes = require("./routes/websiteCreditsRoutes");
const websiteTemplateChangeRoutes = require("./routes/websiteTemplateChangeRoutes");
const websiteThemeCatalogRoutes = require("./routes/websiteThemeCatalogRoutes");
const recruitmentRoutes = require("./routes/recruitmentRoutes");
const subscriptionRoutes = require("./routes/subscriptionRoutes");
const nomadUserRoutes = require("./routes/nomadUserRoutes");
const siteAnalyticsRoutes = require("./routes/siteAnalyticsRoutes");
const companyVerificationLeadsRoutes = require("./routes/companyVerificationLeadsRoutes");
const verificationServiceRoutes = require("./routes/verificationServiceRoutes");
const hostPanelVerificationRoutes = require("./routes/hostPanelVerificationRoutes");
const partnerBillingRoutes = require("./routes/partnerBillingRoutes");

const {
  getTemplate,
  createTemplate,
} = require("./controllers/websiteControllers/websiteTemplateControllers");
const { handleStripeWebhook } = require("./controllers/hostUserControllers");
const { getPublicPlanPricing } = require("./controllers/planPricingControllers");
const { getPublicPlanPaymentStatus, getPublicTrialCheckoutStatus } = require("./controllers/planPaymentControllers");
const { getPublicWebsiteThemes } = require("./controllers/websiteControllers/websiteThemeCatalogController");

require("./listeners/logEventListener");
require("./jobs/verificationRenewalReminders");
require("./jobs/verificationExpiryNotices");
require("./jobs/verificationTrialEndingNotices");
require("./jobs/planExpiryReminders");
require("./jobs/planExpiryDowngrade");
const app = express();
const PORT = process.env.PORT || 5007;
app.set("trust proxy", true);

connectDb(process.env.DB_URL)
  .then(buildExistingIndexes)
  .catch((error) => console.error("Index build error:", error?.message || error));

app.use(credentials);
app.use(cors(corsConfig));
app.use(cookieParser());

// Stripe needs the raw, unparsed body to verify its signature — must be
// registered before express.json() below, and before it's routed
// through hostUserRoutes (which expects an already-JSON-parsed body).
app.post(
  "/api/host-user/stripe-webhook",
  express.raw({ type: "application/json" }),
  handleStripeWebhook,
);

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/public/website-themes", getPublicWebsiteThemes);

app.get("/", (req, res) => {
  if (req.accepts("html")) {
    res.status(200).sendFile(path.join(__dirname, "views", "index.html"));
  } else if (req.accepts("json")) {
    res.status(200).json({ message: "Welcome to the client API" });
  } else {
    res.type("text").status(200).send("Welcome to the client API");
  }
});



// Shared with other apps: auth is optional, actions are logged only when a
// master panel token is present.
app.use("/api/hosts", verifyJwtOptional, auditLogger, hostCompanyRoutes);
// Fully public — just the Professional plan price, so Nomads' and
// HostPanel's public-facing pricing pages can stay in sync with whatever
// staff set on the Plan Pricing settings page, without exposing anything
// else in the pricing model.
app.get("/api/public/plan-pricing", getPublicPlanPricing);
// Public: payment-confirmation polling for HostPanel's /payment-success page.
app.get("/api/public/plan-payment-status", getPublicPlanPaymentStatus);
// Public: trial-checkout polling for HostPanel's /trial-success page.
app.get("/api/public/trial-checkout-status", getPublicTrialCheckoutStatus);
app.use("/api/employee", employeeRoutes);
app.get("/api/editor/get-website/:companyName", getTemplate); // public website template
app.use("/api/recruitment", verifyJwtOptional, auditLogger, recruitmentRoutes); // public careers jobs
app.use("/api/admin", verifyJwt, auditLogger, adminUserRoutes);
// Per-route access checks (superadmin-only vs. module-grantable) live in
// adminAccessRoutes.js since not every route there requires superadmin.
app.use("/api/admin-access", verifyJwt, auditLogger, adminAccessRoutes);
app.use("/api/host-user", hostUserRoutes);

app.use("/api/auth", authRoutes);
app.use("/api/access", verifyJwt, auditLogger, accessRoutes);
app.use("/api/company", verifyJwt, auditLogger, companyRoutes);
app.use("/api/blogs", verifyJwt, auditLogger, blogRoutes);
app.use("/api/news", verifyJwt, auditLogger, newsRoutes);
app.use("/api/host-modules", verifyJwt, auditLogger, hostModuleCatalogRoutes);
app.use("/api/destination-content", verifyJwt, auditLogger, destinationContentRoutes);
app.use("/api/places", verifyJwt, auditLogger, placesRoutes);
app.use("/api/budget", verifyJwt, auditLogger, budgetRoutes);
app.use("/api/departments", verifyJwt, auditLogger, departmentsRoutes);
app.use("/api/designations", verifyJwt, auditLogger, designationRoutes);
app.use("/api/tech", verifyJwt, auditLogger, techRoutes);
app.use("/api/assets", verifyJwt, auditLogger, assetsRoutes);
app.use("/api/meetings", verifyJwt, auditLogger, meetingsRoutes);
app.use("/api/tickets", verifyJwt, auditLogger, ticketsRoutes);
app.use("/api/amc", verifyJwt, auditLogger, amcRoutes);
app.use("/api/leaves", verifyJwt, auditLogger, leaveRoutes);
app.use(
  "/api/employee-agreements",
  verifyJwt,
  auditLogger,
  employeeAgreementRoutes,
);
app.use("/api/notifications", verifyJwt, notificationRoutes);
// app.use("/api/editor", websiteRoutes);
app.use("/api/editor", verifyJwt, auditLogger, websiteTemplateRoutes);
app.use("/api/users", verifyJwt, auditLogger, userRoutes);
app.use("/api/agreement", verifyJwt, auditLogger, agreementRoutes);
app.use("/api/roles", verifyJwt, auditLogger, roleRoutes);
app.use("/api/vendors", verifyJwt, auditLogger, vendorRoutes);
app.use("/api/events", verifyJwt, auditLogger, eventRoutes);
app.use("/api/payroll", verifyJwt, auditLogger, payrollRoutes);
app.use("/api/payslip", verifyJwt, auditLogger, payslipRoutes);
app.use("/api/tasks", verifyJwt, auditLogger, taskRoutes);
app.use("/api/performance", verifyJwt, auditLogger, performanceRoutes);
app.use("/api/attendance", verifyJwt, auditLogger, attendanceRoutes);
app.use("/api/sales", verifyJwt, auditLogger, salesRoutes);
app.use("/api/visitors", verifyJwt, auditLogger, visitorRoutes);
app.use("/api/inventory", verifyJwt, auditLogger, inventoryRoutes);
app.use("/api/administration", verifyJwt, auditLogger, administrationRoutes);
app.use("/api/finance", verifyJwt, auditLogger, financeRoutes);
app.use("/api/weekly-unit", verifyJwt, auditLogger, weeklyUnitRoutes);
app.use("/api/logs", verifyJwt, logRoutes);
app.use("/api/website-credits", websiteCreditsRoutes);
app.use("/api/website-template-changes", verifyJwt, auditLogger, websiteTemplateChangeRoutes);
app.use("/api/website-theme-catalog", verifyJwt, auditLogger, websiteThemeCatalogRoutes);
app.use("/api/subscription", verifyJwt, subscriptionRoutes);
app.use("/api/nomad-users", verifyJwt, auditLogger, nomadUserRoutes);
app.use("/api/contributor-leads", verifyJwt, auditLogger, require("./routes/contributorLeadRoutes"));
app.use("/api/contributors", verifyJwt, auditLogger, require("./routes/contributorRoutes"));
app.use("/api/partner-invites", verifyJwt, auditLogger, require("./routes/partnerInviteRoutes"));
app.use("/api/onboarded-partners", verifyJwt, auditLogger, require("./routes/onboardedPartnersRoutes"));
app.use(
  "/api/company-verification-leads",
  verifyJwt,
  auditLogger,
  companyVerificationLeadsRoutes,
);
// Server-to-server only (Nomads backend calling in for self-serve
// renew/change-plan) — auth is verifyNomadsServiceKey inside the router
// itself, not verifyJwt/auditLogger (those are for staff browser sessions).
app.use("/api/internal/verification-payments", verificationServiceRoutes);
// Partners Panel uses Master Panel's Stripe account through this protected
// server-to-server API. Stripe credentials never leave Master Panel.
app.use("/api/internal/partner-billing", partnerBillingRoutes);
// Same reasoning as partner-billing above, for Visa Support quote payments.
app.use("/api/internal/visa-quote-payments", require("./routes/visaQuotePaymentRoutes"));
// Server-to-server only (HostPanel backend calling in when a host requests/
// renews/changes their verification plan) — auth is verifyHostPanelServiceKey
// inside the router itself, same reasoning as verificationServiceRoutes above.
app.use("/api/hostpanel", hostPanelVerificationRoutes);
app.use("/api/site-analytics", verifyJwt, auditLogger, siteAnalyticsRoutes);

app.all("*", (req, res) => {
  if (req.accepts("html")) {
    res.status(404).sendFile(path.join(__dirname, "views", "404.html"));
  } else if (req.accepts("json")) {
    res.status(404).json({ message: "404 Not found" });
  } else {
    res.type("text").status(404).send("404 Not found");
  }
});

app.use((err, req, res, next) => {
  // Multer: file too large
  if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({
      message:
        "Some files are too large. Please keep images under the allowed size and try again.",
    });
  }

  // express.json() or express.urlencoded(): body too large
  if (err.type === "entity.too.large") {
    return res.status(413).json({
      message:
        "The data you’re sending is too large. Please reduce the size and try again.",
    });
  }

  next(err);
});

app.use(errorHandler);

mongoose.connection.once("open", () => {
  console.log("process.env.PORT:", process.env.PORT);

  // Warm the cache behind the plan-based website credit limits
  // (website_credits_settings) so the first credit check/builder read already
  // uses the staff-configured numbers instead of the code defaults.
  require("./utils/websiteCredits")
    .loadCreditsSettings({ force: true })
    .catch((error) =>
      console.error("Failed to warm website credit settings:", error?.message),
    );

  app.listen(PORT);
  console.log(`✅ Server running on port ${PORT}`);
  console.log(`Connected to MongoDB: ${mongoose.connection.name}`);
});
