import { createBrowserRouter, Navigate } from "react-router-dom";
import MainLayout from "../layouts/MainLayout";
import AuthLayout from "../layouts/AuthLayout";
import LoginPage from "../pages/LoginPage/LoginPage";
import ForgotPassword from "../pages/LoginPage/ForgotPassword";
import ForgotPasswordOtpVerification from "../pages/LoginPage/ForgotPasswordOtpVerification";
import ResetPassword from "../pages/LoginPage/ResetPassword";
import PersistLogin from "../layouts/PersistLogin";

// Import main pages
import Reports from "../pages/Reports";
import Calender from "../pages/Calendar";
import Access from "../pages/Access/Access";
import AccessProfile from "../pages/Access/AccessProfile";
import Notifications from "../pages/Notifications";
import Chat from "../pages/Chat";

// Import tickets pages
import TicketDashboard from "../pages/Tickets/TicketDashboard";
import ManageTickets from "../pages/Tickets/ManageTickets";
import TeamMembers from "../pages/Tickets/TeamMembers";
import TicketReports from "../pages/Tickets/TicketReports";
import RaiseTicket from "../pages/Tickets/RaiseTicket";
import TicketSettingsnew from "../pages/Tickets/TicketSettingsnew";

// Test page
import TestPage from "../pages/Test/TestPage";
import TicketLayout from "../pages/Tickets/TicketLayout";
import DashboardLayout from "../pages/Dashboard/DashboardLayout";
import FrontendDashboard from "../pages/Dashboard/FrontendDashboard/FrontendDashboard";
import ModuleAccess from "../pages/Dashboard/FrontendDashboard/ModuleAccess";
import MeetingLayout from "../pages/Meetings/MeetingLayout";
import MeetingDashboard from "../pages/Meetings/MeetingDashboard";
import BookMeetings from "../pages/Meetings/BookMeetings";
import ManageMeetings from "../pages/Meetings/ManageMeetings";
import MeetingSettings from "../pages/Meetings/MeetingSettings";
import Reviews from "../pages/Meetings/Reviews";
import MeetingCalendar from "../pages/Meetings/Calendar";
import MeetingReports from "../pages/Meetings/MeetingReports";
import MeetingFormLayout from "../pages/Meetings/MeetingFormLayout";
import FrontendLayout from "../pages/Dashboard/FrontendDashboard/FrontendLayout";
import FrontendData from "../pages/Dashboard/FrontendDashboard/Data/FrontendData";
import FrontendLeads from "../pages/Dashboard/FrontendDashboard/Data/FrontendLeads";
import FrontendWebsiteIssueReports from "../pages/Dashboard/FrontendDashboard/Data/FrontendWebsiteIssueReports";
import FrontendFinLayout from "../pages/Dashboard/FrontendDashboard/FrontendFinance/FrontendFinLayout";
import ThemeGrid from "../pages/Dashboard/FrontendDashboard/WebsiteBuilder/ThemeGrid";
import ViewTheme from "../pages/Dashboard/FrontendDashboard/WebsiteBuilder/ViewTheme";
import PageDemo from "../pages/Dashboard/FrontendDashboard/WebsiteBuilder/PageDemo";
import PublicDemoPreview from "../pages/Dashboard/FrontendDashboard/WebsiteBuilder/PublicDemoPreview";
import FrontendSettings from "../pages/Dashboard/FrontendDashboard/FrontendSettings/FrontendSettings";
import AssetsLayout from "../pages/Assets/AssetsLayout";
import AssetsDashboard from "../pages/Assets/AssetsDashboard";
import AssignAssets from "../pages/Assets/ManageAssets/AssignAssets";
import ManageAssets from "../pages/Assets/ManageAssets/ManageAssets";
import AssignedAssets from "../pages/Assets/ManageAssets/AssignedAssets";
import Approvals from "../pages/Assets/ManageAssets/Approvals";
import AssetReports from "../pages/Assets/Reports/AssetReports";
import AssetsCategoriesLayout from "../pages/Assets/AssetsCategory/AssetsCategoriesLayout";
import AssetsCategories from "../pages/Assets/AssetsCategory/AssetsCategories";
import AssetsSubCategories from "../pages/Assets/AssetsCategory/AssetsSubCategories";
import ListOfAssets from "../pages/Assets/AssetsCategory/ListOfAssets";
import AssetsSettings from "../pages/Assets/AssetsSettings/AssetsSettings";
import AssetsBulkUpload from "../pages/Assets/AssetsSettings/BulkUpload";
import TasksLayout from "../pages/Tasks/TasksLayout";
import TasksDashboard from "../pages/Tasks/TasksDashboard";
import MyTaskListLayout from "../pages/Tasks/My-Tasklist/MyTaskListLayout";
import DailyTasks from "../pages/Tasks/My-Tasklist/DailyTasks";
import TeamMember from "../pages/Tasks/TeamMembers/TeamMember";
import ProjectList from "../pages/Tasks/ProjectList/ProjectList";
import EditProject from "../pages/Tasks/ProjectList/EditProject";
import TaskReportLayout from "../pages/Tasks/TaskReports.jsx/TaskReportLayout";
import MyTaskReports from "../pages/Tasks/TaskReports.jsx/MyTaskReports";
import AssignedTaskReports from "../pages/Tasks/TaskReports.jsx/AssignedTaskReports";
import DepartmentTaskReports from "../pages/Tasks/TaskReports.jsx/DepartmentTaskReports";
import HrCommonLayout from "../pages/HR/HrCommonLayout";
import HrCommonAttendance from "../pages/HR/HrCommonAttendance";
import HrCommonLeaves from "../pages/HR/HrCommonLeaves";
import HrCommonAgreements from "../pages/HR/HrCommonAgreements";
import HrCommonPayslips from "../pages/HR/HrCommonPayslips";
import Unauthorized from "../pages/Unauthorized";
import VisitorLayout from "../pages/Visitors/VisitorLayout";
import VisitorDashboard from "../pages/Visitors/VisitorDashboard";
import AddVisitor from "../pages/Visitors/Forms/AddVisitor";
import ManageVisitors from "../pages/Visitors/ManageVisitors";
import VisitorTeamMembers from "../pages/Visitors/VisitorTeamMembers";
import VisitorReports from "../pages/Visitors/VisitorReports";
import VisitorReviews from "../pages/Visitors/VisitorReviews";
import VisitorSettings from "../pages/Visitors/VisitorSettings/VisitorSettings";
import VisitorBulkUpload from "../pages/Visitors/VisitorSettings/VisitorBulkUpload";
import ProfileLayout from "../pages/Profile/ProfileLayout";
import ChangePassword from "../pages/Profile/ChangePassword";
import AccessGrant from "../pages/Profile/AccessGrant";
import MyAssets from "../pages/Profile/MyAssets";
import MeetingRoomCredits from "../pages/Profile/MeetingRoomCredits";
import TicketsHistory from "../pages/Profile/TicketsHistory";
import EditTemplate from "../pages/Dashboard/FrontendDashboard/WebsiteBuilder/EditTemplate";
import NotFoundPage from "../pages/NotFoundPage";
import MonthMeetings from "../pages/MonthMeetings";
import DepartmentWiseTickets from "../pages/Tickets/DepartmentWiseTickets";
import PerformanceLayout from "../pages/Performance/PerformanceLayout";
import PerformanceHome from "../pages/Performance/PerformanceHome";
import DepartmentPerformanceLayout from "../pages/Performance/DepartmentPerformanceLayout";
import PerformanceKra from "../pages/Performance/DepartmentDetails/PerformanceKra";
import PerformanceAnnual from "../pages/Performance/DepartmentDetails/PerformanceAnnual";
import PerformanceMonthly from "../pages/Performance/DepartmentDetails/PerformanceMonthly";
import DepartmentTasksLayout from "../pages/Tasks/DepartmentTasks/DepartmentTasksLayout";
import DepartmentTasks from "../pages/Tasks/DepartmentTasks/DepartmentTasks";
import TasksDepartmentLayout from "../pages/Tasks/DepartmentTasks/TasksDepartmentLayout";
import TasksViewDepartment from "../pages/Tasks/DepartmentTasks/TasksViewDepartment";
import ManageTicketLayout from "../pages/Tickets/Tables/ManageTicketLayout";
import ManageTicketsHome from "../pages/Tickets/ManageTicketsHome";
import Reimbursement from "../components/Pages/Reimbursement";
import AddClient from "../pages/Visitors/Forms/AddClient";
import ManageVisitorLayout from "../pages/Visitors/ManageVisitorLayout";
import ExternalClients from "../pages/Visitors/ExternalClients";
import ManageMeetingsLayout from "../pages/Meetings/ManageMeetingsLayout";
import ExternalMeetingClients from "../pages/Meetings/ExternalMeetingClients";
import Vendor from "../components/Vendor";
import ViewVendor from "../components/vendor/ViewVendor";
import MonthlyInvoiceCommon from "../components/Pages/MonthlyInvoiceCommon";
import UserDetails from "../pages/Profile/UserDetails";
import BudgetPage from "../components/Pages/BudgetPage";
import PaymentScheduleCommon from "../components/Pages/PaymentScheduleCommon";
import DepartmentAssetCommon from "../components/Pages/DepartmentAssetCommon";
import SopUpload from "../components/Pages/SopUpload";
import PolicyUpload from "../components/Pages/PolicyUpload";
import MainDashboard from "../pages/Dashboard/MainDashboard/MainDashboard";
import DepartmentWiseBulkUpload from "../components/Pages/BulkUpload";
import HrCommonAttandenceRequests from "../pages/HR/HrCommonAttandenceRequests";
import HrCommonHandbook from "../pages/HR/HrCommonHandbook";
import HrCommonDocuments from "../pages/HR/HrCommonDocuments";
import VendorTable from "../components/Pages/VendorTable";
import AssetsHome from "../pages/Assets/AssetsHome";
import ManageAssetsHome from "../pages/Assets/ManageAssetsHome";
import LogPage from "../pages/LogPage";
import AccessPages from "../pages/Access/AccessPages";
import AddMasterUser from "../pages/Access/AddMasterUser";
import ModulePermissions from "../pages/Access/ModulePermissions";
import CreateWebsite from "../pages/Dashboard/FrontendDashboard/WebsiteBuilder/CreateWebsite";
import SelectWebsiteTemplate from "../pages/Dashboard/FrontendDashboard/WebsiteBuilder/SelectWebsiteTemplate";
import EditWebsite from "../pages/Dashboard/FrontendDashboard/WebsiteBuilder/EditWebsite";
import Companies from "../pages/Dashboard/FrontendDashboard/Companies";
import CompanyVerified from "../pages/Dashboard/FrontendDashboard/CompanyVerified";
import CompaniesLayout from "../pages/Dashboard/FrontendDashboard/CompaniesLayout";
import CompaniesRequests from "../pages/Dashboard/FrontendDashboard/CompaniesRequests";
import ExistingCompanyClaims from "../pages/Dashboard/FrontendDashboard/ExistingCompanyClaims";
import CompanyLeads from "../pages/Dashboard/FrontendDashboard/CompanyLeads";
import WebsiteBuilderReviews from "../pages/Dashboard/FrontendDashboard/WebsiteBuilder/WebsiteBuilderReviews";
import WebsiteBuilderHome from "../pages/Dashboard/FrontendDashboard/WebsiteBuilder/WebsiteBuilderHome";
import WebsiteBuilderCareers from "../pages/Dashboard/FrontendDashboard/WebsiteBuilder/WebsiteBuilderCareers";
import CompanyOverview from "../pages/Dashboard/FrontendDashboard/CompanyOverview";
import NomadListing from "../pages/Dashboard/FrontendDashboard/NomadListing";
import PocDetails from "../pages/Dashboard/FrontendDashboard/PocDetails";
import NomadListingsOverview from "../pages/Dashboard/FrontendDashboard/NomadListingsOverview";
import CompaniesRequestOverview from "../pages/Dashboard/FrontendDashboard/CompaniesRequestOverview";
import CompaniesRequestNomadListing from "../pages/Dashboard/FrontendDashboard/CompaniesRequestNomadListing";
import AddCompany from "../pages/Dashboard/FrontendDashboard/AddCompany";
import AllLeads from "../pages/Dashboard/Leads/AllLeads";
import ContributorLeads from "../pages/Dashboard/Leads/ContributorLeads";
import ValueAddsPartnerLeads from "../pages/Dashboard/Leads/ValueAddsPartnerLeads";
import ValueAddsPartnersNew from "../pages/Dashboard/ValueAddsPartnersNew/ValueAddsPartnersNew";
import PartnerPlanPricing from "../pages/Dashboard/ValueAddsPartnersNew/PartnerPlanPricing";
import SignupLeads from "../pages/Dashboard/Leads/SignupLeads";
import PlanPricingSettings from "../pages/Dashboard/Leads/PlanPricingSettings";
import CompanyVerificationLeads from "../pages/Dashboard/Leads/CompanyVerificationLeads";
import ValueAddsLeads from "../pages/Dashboard/Leads/ValueAddsLeads";
import RequestedServices from "../pages/Dashboard/Services/RequestedServices";
import RequestedServicesDetails from "../pages/Dashboard/Services/RequestedServicesDetails";
import InactiveWebsites from "../pages/Dashboard/IncativeWebsites/InactiveWebsites";
import EditInactiveWebsite from "../pages/Dashboard/IncativeWebsites/EditInactiveWebsite";
import DataUploadPagesLayout from "../pages/Dashboard/FrontendDashboard/DataUpload/DataUploadPagesLayout";
import ProductUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/ProductUpload";
import ProductImageUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/ProductImageUpload";
import CompaniesUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/CompaniesUpload";
import ContributorsUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/ContributorsUpload";
import EditNomadListing from "../pages/Dashboard/FrontendDashboard/EditNomadListing";
import UploadLayout from "../pages/Dashboard/FrontendDashboard/DataUpload/UploadLayout";
import DestinationAddUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/DestinationAddUpload";
import DestinationReuploadUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/DestinationReuploadUpload";
import DestinationRankingUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/DestinationRankingUpload";
import ListingsDataUpdate from "../pages/Dashboard/FrontendDashboard/DataUpload/ListingsDataUpdate";
import WorldRankingWeightsUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/WorldRankingWeightsUpload";
import DestinationMetricsUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/DestinationMetricsUpload";
import VisaRulesV2Upload from "../pages/Dashboard/FrontendDashboard/DataUpload/VisaRulesV2Upload";
import ProductsUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/ProductsUpload";
import NewsUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/NewsUpload";
import BlogUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/BlogUpload";
import EventsUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/EventsUpload";
import PlacesUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/PlacesUpload";
import RestaurantsUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/RestaurantsUpload";
import AccessTree from "../components/AccessTree";
import BulkUploadImages from "../pages/Dashboard/FrontendDashboard/DataUpload/BulkUploadImages";
import BulkRestaurantImagesUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/BulkRestaurantImagesUpload";
import RestaurantLogoUpload from "../pages/Dashboard/FrontendDashboard/DataUpload/RestaurantLogoUpload";
import UploadSingleImage from "../pages/Dashboard/FrontendDashboard/DataUpload/UploadSingleImage";
import BulkReuploadImages from "../pages/Dashboard/FrontendDashboard/DataUpload/BulkReuploadImages";
import LogsLayout from "../pages/Dashboard/FrontendDashboard/LogsLayout";
import ModuleAccessLogs from "../pages/Dashboard/FrontendDashboard/ModuleAccessLogs";
import HostPanelLogs from "../pages/Dashboard/FrontendDashboard/HostPanelLogs";
import HostPanelAnalytics from "../pages/Dashboard/FrontendDashboard/HostPanelAnalytics";
import MasterPanelAnalytics from "../pages/Dashboard/FrontendDashboard/MasterPanelAnalytics";
import WebsiteCreditsOverview from "../pages/Dashboard/FrontendDashboard/WebsiteCreditsOverview";
import WebsiteTemplatesWorkspace from "../pages/Dashboard/FrontendDashboard/WebsiteTemplatesWorkspace";
import AllEnquiryTable from "../pages/Dashboard/Leads/AllEnquiryTable";
import AllPOCContactTable from "../pages/Dashboard/Leads/AllPOCContactTable";
import ConnectWithUsTable from "../pages/Dashboard/Leads/ConnectWithUsTable";
import JobApplicationsTable from "../pages/Dashboard/Leads/JobApplicationsTable";
import ContentRemovalTable from "../pages/Dashboard/Leads/ContentRemovalTable";
import {
  VisaSupportTable,
  OverallActivationSupportTable,
  NewCompanySetupTable,
  ConsultationTable,
  WorkationTable,
  BecomeAContributorTable,
} from "../pages/Dashboard/Leads/ValueAddsLeadTabs";
import ValueAddsPartners from "../pages/Dashboard/ValueAddsPartners/ValueAddsPartners";
import EditVisaSupportPartner, {
  EditActivationSupportPartner,
  EditCompanySetupPartner,
  EditConsultationPartner,
  EditWorkationPartner,
} from "../pages/Dashboard/ValueAddsPartners/EditVisaSupportPartner";
import {
  VisaSupportPartnersTable,
  ActivationSupportPartnersTable,
  CompanySetupPartnersTable,
  ConsultationPartnersTable,
  WorkationPartnersTable,
} from "../pages/Dashboard/ValueAddsPartners/ValueAddsPartnerTabs";
import CompanyReviews from "../pages/Dashboard/CompanyReviews/CompanyReviews";
import Contributions from "../pages/Dashboard/Contributions/Contributions";
import Contributors from "../pages/Dashboard/Contributors/Contributors";
import DestinationsData from "../pages/Dashboard/FrontendDashboard/DestinationsData";
import WonoDestinationAnalyticsDashboard from "../pages/Dashboard/FrontendDashboard/WonoDestinationAnalyticsDashboard";
import WonoDestinationAnalytics from "../pages/Dashboard/FrontendDashboard/WonoDestinationAnalytics";
import WonoDestinationExecutiveDashboard from "../pages/Dashboard/FrontendDashboard/WonoDestinationExecutiveDashboard";
import WonoDestinationCategoryDashboard from "../pages/Dashboard/FrontendDashboard/WonoDestinationCategoryDashboard";
import DestinationsDataEditRouter from "../pages/Dashboard/FrontendDashboard/DestinationsDataEditRouter";
import EditCompany from "../pages/Dashboard/FrontendDashboard/EditCompany";
import WorldRankingWeights from "../pages/Dashboard/FrontendDashboard/WorldRankingWeights";
import WorldRankingWeightsV2 from "../pages/Dashboard/FrontendDashboard/WorldRankingWeightsV2";
import DestinationComparisonPage from "../pages/Dashboard/FrontendDashboard/DestinationComparisonPage";
import PublishListings from "../pages/Dashboard/FrontendDashboard/PublishListings";
import NomadSignupLeads from "../pages/Dashboard/FrontendDashboard/NomadSignupLeads";
import NomadClickAnalytics from "../pages/Dashboard/FrontendDashboard/NomadClickAnalytics";
import NomadDestinationListingAnalytics from "../pages/Dashboard/FrontendDashboard/NomadDestinationListingAnalytics";
import HostCompanies from "../pages/Dashboard/FrontendDashboard/HostCompanies";
import HostModulesContent from "../pages/Dashboard/FrontendDashboard/HostModulesContent";
import HostCompanyOverview from "../pages/Dashboard/FrontendDashboard/HostCompanyOverview";
import HostCompanyNomadListingOverview from "../pages/Dashboard/FrontendDashboard/HostCompanyNomadListingOverview";
import WonoNomadsHome from "../pages/Dashboard/FrontendDashboard/WonoNomads/WonoNomadsHome";
import NomadReviews from "../pages/Dashboard/FrontendDashboard/WonoNomads/NomadReviews";
import NomadsLeads from "../pages/Dashboard/FrontendDashboard/WonoNomads/NomadsLeads";
import UpgradePlan from "../pages/Dashboard/FrontendDashboard/UpgradePlan";
import HostCompanyPlanHistory from "../pages/Dashboard/FrontendDashboard/HostCompanyPlanHistory";
import HostInvoices from "../pages/Dashboard/FrontendDashboard/HostInvoices";
import UnitsManagement from "../pages/Dashboard/FrontendDashboard/UnitsManagement";
import WebsiteCreditRequests from "../pages/Dashboard/FrontendDashboard/WebsiteCreditRequests";
import SupportTicketsWorkspace from "../pages/Dashboard/FrontendDashboard/SupportTicketsWorkspace";
// import CustomerSupport from "../pages/Dashboard/CustomerSupport/CustomerSupport";

import VisaCountries from "../pages/Dashboard/FrontendDashboard/VisaCountries";
import VisaCountriesV2 from "../pages/Dashboard/FrontendDashboard/VisaCountriesV2";

export const routes = createBrowserRouter([
  {
    path: "/",
    element: <LoginPage />,
  },
  {
    path: "/forgot-password",
    element: <ForgotPassword />,
  },
  {
    path: "/forgot-password/verify",
    element: <ForgotPasswordOtpVerification />,
  },
  {
    path: "/forgot-password/reset",
    element: <ResetPassword />,
  },

  // Live preview window opened by the website builder's Preview button —
  // renders the draft stored in localStorage, same as the host panel.
  {
    path: "/website-preview",
    element: <PageDemo />,
  },
  {
    path: "/website-preview/*",
    element: <PageDemo />,
  },
  // Shareable version of the above for external links (e.g. the Nomads Theme
  // Store) — loads sample content for :templateId itself, no localStorage
  // write from a click handler required.
  {
    path: "/website-preview/demo/:templateId",
    element: <PublicDemoPreview />,
  },

  {
    element: <PersistLogin />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          {
            path: "/",
            element: <MainLayout />,
            children: [
              {
                path: "dashboard",
                element: <DashboardLayout />,
                children: [
                  {
                    path: "",
                    element: <MainDashboard />,
                    index: true,
                  },
                  {
                    path: "signup-leads",
                    element: <SignupLeads />,
                  },
                  {
                    path: "plan-pricing",
                    element: <PlanPricingSettings />,
                  },
                  {
                    path: "partner-plan-pricing",
                    element: <PartnerPlanPricing />,
                  },
                  {
                    path: "company-verification-leads",
                    element: <CompanyVerificationLeads />,
                  },
                  {
                    path: "companies-verified",
                    element: <CompanyVerified />,
                  },
                  {
                    path: "all-leads",
                    element: <AllLeads />,
                    children: [
                      {
                        path: "all-enquiry",
                        element: <AllEnquiryTable />,
                      },
                      {
                        path: "all-poc-contact",
                        element: <AllPOCContactTable />,
                      },
                      {
                        path: "connect-with-us",
                        element: <ConnectWithUsTable />,
                      },
                      {
                        path: "job-applications",
                        element: <JobApplicationsTable />,
                      },
                      {
                        path: "content-removal",
                        element: <ContentRemovalTable />,
                      },
                    ],
                  },
                  {
                    path: "contributor-leads/:contributorLeadTab?",
                    element: <ContributorLeads />,
                  },
                  {
                    path: "value-adds-partner-leads",
                    element: <ValueAddsPartnerLeads />,
                  },
                  {
                    path: "onboarded-partners",
                    element: <ValueAddsPartnersNew />,
                  },
                  {
                    path: "value-adds-leads",
                    element: <ValueAddsLeads />,
                    children: [
                      { path: "visa-support", element: <VisaSupportTable /> },
                      {
                        path: "overall-activation-support",
                        element: <OverallActivationSupportTable />,
                      },
                      {
                        path: "new-company-setup",
                        element: <NewCompanySetupTable />,
                      },
                      { path: "consultation", element: <ConsultationTable /> },
                      { path: "workation", element: <WorkationTable /> },
                      {
                        path: "become-a-contributor",
                        element: <BecomeAContributorTable />,
                      },
                    ],
                  },
                  {
                    path: "access-tree",
                    element: <AccessTree />,
                  },
                  {
                    path: "requested-services",
                    children: [
                      {
                        index: true,
                        element: <RequestedServices />,
                      },
                      {
                        path: ":companyId", // inside page
                        element: <RequestedServicesDetails />,
                      },
                    ],
                  },
                  // {
                  //   path: "data-upload",
                  //   element: <DataUploadPagesLayout />,
                  //   children: [
                  //     {
                  //       path: "product-upload",
                  //       element: <ProductUpload />,
                  //     },
                  //     {
                  //       path: "product-image-upload",
                  //       element: <ProductImageUpload />,
                  //     },
                  //   ],
                  // },
                  {
                    path: "data-upload",
                    // element: <ProductUpload />,
                    element: <UploadLayout />,
                    children: [
                      {
                        path: "destination-add-upload",
                        element: <DestinationAddUpload />,
                      },
                      {
                        path: "destination-reupload",
                        element: <DestinationReuploadUpload />,
                      },
                      {
                        path: "destination-ranking-upload",
                        element: <DestinationRankingUpload />,
                      },
                      {
                        path: "listings-data-update",
                        element: <ListingsDataUpdate />,
                      },
                      {
                        path: "world-ranking-weights-upload",
                        element: <WorldRankingWeightsUpload />,
                      },
                      {
                        path: "destination-metrics-upload",
                        element: <DestinationMetricsUpload />,
                      },
                      {
                        path: "visa-rules-v2-upload",
                        element: <VisaRulesV2Upload />,
                      },
                      {
                        path: "company-upload",
                        element: <CompaniesUpload />,
                      },
                      {
                        path: "product-upload",
                        element: <ProductsUpload />,
                      },
                      {
                        path: "news-upload",
                        element: <NewsUpload />,
                      },
                      {
                        path: "blogs-upload",
                        element: <BlogUpload />,
                      },
                      {
                        path: "contributors-upload",
                        element: <ContributorsUpload />,
                      },
                      {
                        path: "events-upload",
                        element: <EventsUpload />,
                      },
                      {
                        path: "places-upload",
                        element: <PlacesUpload />,
                      },
                      {
                        path: "restaurants-upload",
                        element: <RestaurantsUpload />,
                      },
                      {
                        path: "bulk-restaurant-images-upload",
                        element: <BulkRestaurantImagesUpload />,
                      },
                      {
                        path: "restaurant-images-reupload",
                        element: <BulkRestaurantImagesUpload key="restaurant-reupload" reupload />,
                      },
                      {
                        path: "restaurant-logo-upload",
                        element: <RestaurantLogoUpload />,
                      },
                      {
                        path: "bulk-upload-images",
                        element: <BulkUploadImages />,
                      },
                      {
                        path: "bulk-reupload-images",
                        element: <BulkReuploadImages />,
                      },
                      {
                        path: "upload-single-image",
                        element: <UploadSingleImage />,
                      },
                      {
                        path: "product-image-upload",
                        element: <ProductImageUpload />,
                      },
                    ],
                  },
                  {
                    path: "publish-listings",
                    element: <PublishListings />,
                  },
                  {
                    path: "contributions/:contributionTab?",
                    element: <Contributions />,
                  },
                  {
                    path: "contributors/:contributorTab?",
                    element: <Contributors />,
                  },
                  {
                    path: "nomad-signup-leads",
                    element: <NomadSignupLeads />,
                  },
                  {
                    path: "nomad-click-analytics/listings",
                    element: <NomadDestinationListingAnalytics />,
                  },
                  {
                    path: "nomad-click-analytics",
                    element: <NomadClickAnalytics />,
                  },
                  {
                    path: "inactive-websites",
                    children: [
                      {
                        index: true,
                        element: <InactiveWebsites />, // list view
                      },
                      {
                        path: ":websiteId", // detail view
                        element: <EditInactiveWebsite />, // reuse or create a new WebsiteDetails page
                      },
                    ],
                  },
                  {
                    path: "profile",
                    element: <ProfileLayout />,
                    children: [
                      {
                        path: "my-profile",
                        element: <UserDetails />,
                      },
                      {
                        path: "change-password",
                        element: <ChangePassword />,
                      },
                    ],
                  },
                  {
                    path: "logs-layout",
                    element: <LogsLayout />,
                    // children: [
                    //   {
                    //     path: "my-profile",
                    //     element: <UserDetails />,
                    //   },
                    //   {
                    //     path: "change-password",
                    //     element: <ChangePassword />,
                    //   },
                    // ],
                  },
                  {
                    path: "module-access-logs",
                    element: <ModuleAccessLogs />,
                  },
                  {
                    path: "host-panel-logs",
                    element: <HostPanelLogs />,
                  },
                  {
                    path: "host-panel-analytics",
                    element: <HostPanelAnalytics />,
                  },
                  {
                    path: "host-panel-analytics/:companyId",
                    element: <HostPanelAnalytics />,
                  },
                  {
                    path: "master-panel-analytics",
                    element: <MasterPanelAnalytics />,
                  },
                  {
                    path: "host-modules-content",
                    element: <HostModulesContent />,
                  },
                  {
                    path: "website-credits",
                    element: <WebsiteCreditsOverview />,
                  },
                  {
                    path: "website-templates",
                    element: <WebsiteTemplatesWorkspace />,
                  },
                  {
                    path: "company-reviews/:reviewTab?",
                    element: <CompanyReviews />,
                  },
                  {
                    path: "value-adds-partners",
                    element: <ValueAddsPartners />,
                    children: [
                      { index: true, element: <Navigate to="visa-support" replace /> },
                      { path: "visa-support", element: <VisaSupportPartnersTable /> },
                      {
                        path: "visa-support/edit/:partnerId",
                        element: <EditVisaSupportPartner />,
                      },
                      {
                        path: "activation-support",
                        element: <ActivationSupportPartnersTable />,
                      },
                      {
                        path: "activation-support/edit/:partnerId",
                        element: <EditActivationSupportPartner />,
                      },
                      {
                        path: "company-setup",
                        element: <CompanySetupPartnersTable />,
                      },
                      {
                        path: "company-setup/edit/:partnerId",
                        element: <EditCompanySetupPartner />,
                      },
                      { path: "consultation", element: <ConsultationPartnersTable /> },
                      {
                        path: "consultation/edit/:partnerId",
                        element: <EditConsultationPartner />,
                      },
                      { path: "workation", element: <WorkationPartnersTable /> },
                      {
                        path: "workation/edit/:partnerId",
                        element: <EditWorkationPartner />,
                      },
                    ],
                  },
                  {
                    path: "destinations-data",
                    children: [
                      {
                        index: true,
                        element: <Navigate to="nomad-listings" replace />,
                      },
                      {
                        path: "content-data",
                        element: <DestinationsData />,
                      },
                      {
                        path: "nomad-listings",
                        element: <DestinationsData />,
                      },
                      {
                        path: "ranking",
                        element: <Navigate to="/dashboard/destination-data-analytics" replace />,
                      },
                      {
                        path: ":locationType",
                        children: [
                          {
                            index: true,
                            element: <DestinationsData />,
                          },
                          {
                            path: "add",
                            element: <DestinationsDataEditRouter />,
                          },
                          {
                            path: "edit",
                            element: <DestinationsDataEditRouter />,
                          },
                        ],
                      },
                    ],
                  },
                  {
                    path: "destination-data-analytics",
                    element: <WonoDestinationAnalyticsDashboard />,
                  },
                  {
                    path: "destination-data-analytics/ranking",
                    element: <WonoDestinationAnalytics />,
                  },
                  {
                    path: "destination-data-analytics/ranking/destination/:destination",
                    element: <WonoDestinationExecutiveDashboard />,
                  },
                  {
                    path: "destination-data-analytics/ranking/destination/:destination/:category",
                    element: <WonoDestinationCategoryDashboard />,
                  },
                  {
                    path: "world-ranking-weights",
                    element: <WorldRankingWeights />,
                  },
                  {
                    path: "world-ranking-weights-v2",
                    element: <WorldRankingWeightsV2 />,
                  },
                  {
                    path: "destination-comparison",
                    element: <DestinationComparisonPage />,
                  },
                  {
                    path: "visa-countries",
                    element: <VisaCountries />,
                  },
                  {
                    path: "visa-countries-v2",
                    element: <VisaCountriesV2 />,
                  },
                  {
                    path: "master-panel-users",
                    element: <AccessPages />,
                  },
                  {
                    path: "add-master-user",
                    element: <AddMasterUser />,
                  },
                  {
                    path: "companies",
                    children: [
                      {
                        element: <CompaniesLayout />,
                        children: [
                          { index: true, element: <Navigate to="list" replace /> },
                          { path: "list", element: <Companies /> },
                          { path: "requests", element: <CompaniesRequests /> },
                          { path: "claims", element: <ExistingCompanyClaims /> },
                        ],
                      },
                      {
                        path: "requests/:companyId",
                        element: <CompaniesRequestOverview />,
                      },
                      {
                        path: "requests/:companyId/nomad-listing",
                        element: <CompaniesRequestNomadListing />,
                      },
                      {
                        path: "add-company",
                        element: <AddCompany />, // ✅ NEW intermediate page
                      },
                      {
                        path: "edit-company/:companyId",
                        element: <EditCompany />, // ✅ NEW intermediate page
                      },
                      {
                        path: ":companyId",
                        element: <CompanyOverview />, // ✅ NEW intermediate page
                      },
                      {
                        path: ":companyId/wono-nomads",
                        element: <FrontendLayout />,
                        children: [
                          { index: true, element: <WonoNomadsHome /> },
                          { path: "nomad-reviews", element: <NomadReviews /> },
                          { path: "nomads-leads", element: <NomadsLeads /> },
                        ],
                      },
                      {
                        path: ":companyId/nomad-listings",
                        element: <NomadListingsOverview />, // ✅ intermediate page
                      },
                      {
                        path: ":companyId/nomad-listings/add",
                        element: <NomadListing />, // ✅ actual form page
                      },
                      {
                        path: ":companyId/nomad-listings/:listingId",
                        element: <EditNomadListing />, // ✅ Edit form
                      },

                      {
                        path: ":companyId/website-builder", // ✅ move FrontendLayout here
                        element: <FrontendLayout />,
                        children: [
                          { index: true, element: <WebsiteBuilderHome /> },
                          { path: "select-theme", element: <ThemeGrid /> },
                          { path: "view-theme", element: <ViewTheme /> },
                          {
                            path: "leads",
                            element: <CompanyLeads />,
                          },
                          {
                            path: "reviews",
                            element: <WebsiteBuilderReviews />,
                          },
                          { path: "careers", element: <WebsiteBuilderCareers /> },
                          { path: "live-demo", element: <PageDemo /> },
                          {
                            path: "select-template",
                            element: <SelectWebsiteTemplate />,
                          },
                          {
                            path: "create-website",
                            element: <CreateWebsite />,
                          },
                          { path: "edit-website", element: <EditWebsite /> },
                          {
                            path: "edit-website/:website",
                            element: <EditWebsite />,
                          },
                          {
                            path: "edit-theme/:templateName/:pageName",
                            element: <EditTemplate />,
                          },
                          {
                            path: "data",
                            element: <FrontendData />,
                            children: [
                              {
                                path: "leads",
                                element: <FrontendLeads />,
                                index: true,
                              },
                              {
                                path: "asset-list",
                                element: <DepartmentAssetCommon />,
                              },
                              {
                                path: "website-issue-reports",
                                element: <FrontendWebsiteIssueReports />,
                              },
                              {
                                path: "monthly-invoice-reports",
                                element: <MonthlyInvoiceCommon />,
                              },
                              { path: "vendor", element: <VendorTable /> },
                              {
                                path: "vendor/vendor-onboard",
                                element: <Vendor />,
                              },
                              { path: "vendor/:id", element: <ViewVendor /> },
                            ],
                          },
                          {
                            path: "settings",
                            element: <FrontendSettings />,
                            children: [
                              {
                                path: "bulk-upload",
                                element: <DepartmentWiseBulkUpload />,
                              },
                              { path: "sops", element: <SopUpload /> },
                              { path: "policies", element: <PolicyUpload /> },
                            ],
                          },
                          {
                            path: "finance",
                            element: <FrontendFinLayout />,
                            children: [
                              { path: "budget", element: <BudgetPage /> },
                              {
                                path: "payment-schedule",
                                element: <PaymentScheduleCommon />,
                              },
                              { path: "voucher", element: <Reimbursement /> },
                            ],
                          },
                        ],
                      },

                      // {
                      //   path: ":companyId/nomad-listing",
                      //   element: <NomadListing />, // ✅ new page
                      // },
                      {
                        path: ":companyId/poc-details",
                        element: <PocDetails />, // ✅ new page
                      },
                    ],
                  },
                  {
                    path: "host-companies",
                    children: [
                      {
                        index: true,
                        element: <HostCompanies />,
                      },
                      {
                        // "edit-company/:companyId" (not "edit/:companyId"):
                        // a literal "edit" segment collided with the
                        // ":companyId" hub route, so "…/host-companies/edit"
                        // rendered the module-card hub and module cards then
                        // linked to "…/host-companies/edit/<module>", which
                        // matched this form route with companyId=<module>.
                        path: "edit-company/:companyId",
                        element: <EditCompany />,
                      },
                      {
                        path: ":companyId",
                        element: <HostCompanyOverview />,
                      },
                      {
                        path: ":companyId/upgrade-plan",
                        element: <UpgradePlan />,
                      },
                      {
                        path: ":companyId/plan-history",
                        element: <HostCompanyPlanHistory />,
                      },
                      {
                        path: ":companyId/invoices",
                        element: <HostInvoices />,
                      },
                      {
                        path: ":companyId/module-access",
                        element: <ModuleAccess />,
                      },
                      {
                        path: ":companyId/units",
                        element: <UnitsManagement />,
                      },
                      {
                        path: ":companyId/wono-nomads",
                        element: <FrontendLayout />,
                        children: [
                          { index: true, element: <WonoNomadsHome /> },
                          { path: "nomad-reviews", element: <NomadReviews /> },
                          { path: "nomads-leads", element: <NomadsLeads /> },
                        ],
                      },
                      {
                        path: ":companyId/nomad-listing",
                        element: <HostCompanyNomadListingOverview />,
                      },
                      {
                        path: ":companyId/website-builder",
                        element: <FrontendLayout />,
                        children: [
                          { index: true, element: <WebsiteBuilderHome /> },
                          { path: "select-theme", element: <ThemeGrid /> },
                          { path: "view-theme", element: <ViewTheme /> },
                          { path: "leads", element: <CompanyLeads /> },
                          { path: "reviews", element: <WebsiteBuilderReviews /> },
                          { path: "careers", element: <WebsiteBuilderCareers /> },
                          { path: "live-demo", element: <PageDemo /> },
                          { path: "select-template", element: <SelectWebsiteTemplate /> },
                          { path: "create-website", element: <CreateWebsite /> },
                          { path: "edit-website", element: <EditWebsite /> },
                          {
                            path: "edit-website/:website",
                            element: <EditWebsite />,
                          },
                          {
                            path: "edit-theme/:templateName/:pageName",
                            element: <EditTemplate />,
                          },
                        ],
                      },
                      {
                        path: ":companyId/website-credit-requests",
                        element: <WebsiteCreditRequests />,
                      },
                    ],
                  },
                  // {
                  //   path: "customer-support",
                  //   element: <CustomerSupport />,
                  // },
                  {
                    path: "support-tickets",
                    element: <SupportTicketsWorkspace />,
                  },
                  {
                    path: "chat",
                    element: <Chat />,
                  },
                ],
              },

              {
                path: "reports",
                element: <Reports />,
              },
              {
                path: "calendar",
                element: <Calender />,
              },
              {
                path: "access",
                element: <Access />,
              },
              {
                path: "access/permissions",
                element: <AccessProfile />,
              },
              {
                path: "access/permissions/:module",
                element: <ModulePermissions />,
              },
              {
                path: "notifications",
                element: <Notifications />,
              },
              {
                path: "chat",
                element: <Chat />,
              },
              {
                path: "profile",
                element: <ProfileLayout />,
                children: [
                  {
                    path: "my-profile",
                    element: <UserDetails />,
                  },
                  {
                    path: "change-password",
                    element: <ChangePassword />,
                  },
                  // {
                  //   path: "permissions",
                  //   element: <AccessGrant />,
                  // },
                  // {
                  //   path: "HR",
                  //   element: <HrCommonLayout />,
                  //   children: [
                  //     {
                  //       path: "attendance",
                  //       element: <HrCommonAttendance />,
                  //     },
                  //     {
                  //       path: "attendance-correction-requests",
                  //       element: <HrCommonAttandenceRequests />,
                  //     },
                  //     {
                  //       path: "leaves",
                  //       element: <HrCommonLeaves />,
                  //     },
                  //     {
                  //       path: "agreements",
                  //       element: <HrCommonAgreements />,
                  //     },
                  //     {
                  //       path: "company-handbook",
                  //       element: <HrCommonHandbook />,
                  //     },
                  //     {
                  //       path: "company-handbook/:department",
                  //       element: <HrCommonDocuments />,
                  //     },
                  //     {
                  //       path: "payslips",
                  //       element: <HrCommonPayslips />,
                  //     },
                  //   ],
                  // },
                  // {
                  //   path: "my-assets",
                  //   element: <MyAssets />,
                  // },
                  // {
                  //   path: "my-meetings",
                  //   element: <MeetingRoomCredits />,
                  // },
                  // {
                  //   path: "tickets-history",
                  //   element: <TicketsHistory />,
                  // },
                ],
              },
              {
                path: "test",
                element: <TestPage />,
              },

              {
                path: "tickets", // Parent path
                element: <TicketLayout />, // Parent component for tickets
                children: [
                  {
                    path: "", // Default route for /app/tickets
                    element: <TicketDashboard />, // Dashboard is rendered by default
                    index: true,
                  },
                  {
                    path: "raise-ticket",
                    element: <RaiseTicket />,
                  },
                  {
                    path: "manage-tickets",
                    element: <ManageTicketLayout />,
                    children: [
                      {
                        path: "",
                        element: <ManageTicketsHome />,
                        index: true,
                      },
                      {
                        path: ":department",
                        element: <ManageTickets />,
                      },
                    ],
                  },
                  {
                    path: "ticket-settings",
                    element: <TicketSettingsnew />,
                  },
                  {
                    path: "team-members",
                    element: <TeamMembers />,
                  },
                  {
                    path: "reports",
                    element: <TicketReports />,
                  },
                  {
                    path: "department-wise-tickets",
                    element: <DepartmentWiseTickets />,
                  },
                ],
              },
              {
                path: "meetings", // Parent path
                element: <MeetingLayout />, // Parent component for tickets
                children: [
                  {
                    path: "", // Default route for /app/tickets
                    element: <MeetingDashboard />, // Dashboard is rendered by default
                    index: true,
                  },
                  {
                    path: ":meetings",
                    element: <MonthMeetings />,
                  },
                  {
                    path: "book-meeting",
                    element: <BookMeetings />, // This is your first page
                  },
                  {
                    path: "book-meeting/schedule-meeting",
                    element: <MeetingFormLayout />, // This is your second page
                  },
                  {
                    path: "manage-meetings",
                    element: <ManageMeetingsLayout />,
                    children: [
                      {
                        path: "internal-meetings",
                        element: <ManageMeetings />,
                      },
                      {
                        path: "external-clients",
                        element: <ExternalMeetingClients />,
                      },
                    ],
                  },

                  {
                    path: "settings",
                    element: <MeetingSettings />,
                  },
                  {
                    path: "calendar",
                    element: <MeetingCalendar />,
                  },
                  {
                    path: "reports",
                    element: <MeetingReports />,
                  },
                  {
                    path: "reviews",
                    element: <Reviews />,
                  },
                ],
              },
              {
                path: "assets", // Parent path
                element: <AssetsLayout />, // Parent component for tickets
                children: [
                  {
                    path: "",
                    element: <AssetsDashboard />,
                  },
                  {
                    path: "view-assets",
                    element: <AssetsHome />,
                  },
                  {
                    path: "view-assets/:department",
                    element: <AssetsCategoriesLayout />,
                    children: [
                      {
                        path: "assets-categories",
                        index: true,
                        element: <AssetsCategories />,
                      },
                      {
                        path: "assets-sub-categories",
                        element: <AssetsSubCategories />,
                      },
                      {
                        path: "list-of-assets",
                        element: <ListOfAssets />,
                      },
                    ],
                  },
                  {
                    path: "manage-assets",
                    element: <ManageAssetsHome />,
                  },
                  {
                    path: "manage-assets/:department",
                    element: <ManageAssets />,
                    children: [
                      {
                        path: "assign-assets",
                        element: <AssignAssets />,
                      },
                      {
                        path: "assigned-assets",
                        element: <AssignedAssets />,
                      },
                      {
                        path: "approvals",
                        element: <Approvals />,
                      },
                    ],
                  },

                  {
                    path: "reports",
                    element: <AssetReports />,
                  },
                  {
                    path: "reviews",
                    element: <Reviews />,
                  },
                  {
                    path: "settings",
                    element: <AssetsSettings />,
                    children: [
                      {
                        path: "bulk-upload",
                        element: <AssetsBulkUpload />,
                      },
                    ],
                  },
                ],
              },
              {
                path: "performance",
                element: <PerformanceLayout />,
                children: [
                  {
                    path: "",
                    element: <PerformanceHome />,
                    index: true,
                  },
                  {
                    path: ":department",
                    element: <DepartmentPerformanceLayout />,
                    children: [
                      {
                        path: "daily-KRA",
                        element: <PerformanceKra />,
                      },
                      {
                        path: "monthly-KPA",
                        element: <PerformanceMonthly />,
                      },
                      {
                        path: "annual-KPA",
                        element: <PerformanceAnnual />,
                      },
                    ],
                  },
                ],
              },
              {
                path: "tasks", // Parent path
                element: <TasksLayout />, // Parent component for tasks
                children: [
                  {
                    path: "", // Default route for /app/tasks
                    element: <TasksDashboard />, // Dashboard is rendered by default
                    index: true,
                  },
                  {
                    path: "department-tasks",
                    element: <DepartmentTasksLayout />,
                    children: [
                      {
                        path: "",
                        element: <DepartmentTasks />,
                        index: true,
                      },
                      {
                        path: ":department",
                        element: <TasksDepartmentLayout />,
                        children: [
                          {
                            path: "",
                            element: <TasksViewDepartment />,
                            index: true,
                          },
                          {
                            path: "monthly-KPA",
                            element: <PerformanceMonthly />,
                          },
                          {
                            path: "Annual-KRA",
                            element: <PerformanceAnnual />,
                          },
                        ],
                      },
                    ],
                  },
                  {
                    path: "project-list/edit-project",
                    element: <ProjectList />,
                  },
                  {
                    path: "project-list/edit-project/:id",
                    element: <EditProject />,
                  },
                  {
                    path: "my-tasks",
                    element: <MyTaskListLayout />, // This is your first page
                    children: [
                      {
                        path: "",
                        index: true,
                        element: <DailyTasks />,
                      },
                    ],
                  },
                  {
                    path: "team-members",
                    element: <TeamMember />,
                  },
                  {
                    path: "manage-assets",
                    element: <ManageAssets />,
                    children: [
                      {
                        path: "assign-assets",
                        element: <AssignAssets />,
                      },
                      {
                        path: "assigned-assets",
                        element: <AssignedAssets />,
                      },
                      {
                        path: "approvals",
                        element: <Approvals />,
                      },
                    ],
                  },

                  {
                    path: "calendar",
                    element: <MeetingCalendar />,
                  },
                  {
                    path: "reports",
                    element: <TaskReportLayout />,
                    children: [
                      {
                        path: "my-task-reports",
                        element: <MyTaskReports />,
                      },
                      {
                        path: "assigned-task-reports",
                        element: <AssignedTaskReports />,
                      },
                      {
                        path: "department-task-reports",
                        element: <DepartmentTaskReports />,
                      },
                    ],
                  },
                  {
                    path: "reviews",
                    element: <Reviews />,
                  },
                  {
                    path: "settings",
                    element: <AssetsSettings />,
                    children: [
                      {
                        path: "bulk-upload",
                        element: <AssetsBulkUpload />,
                      },
                    ],
                  },
                ],
              },
              {
                path: "visitors", // Parent path
                element: <VisitorLayout />, // Parent component for Visitors
                children: [
                  {
                    path: "", // Default route for /app/visitors
                    element: <VisitorDashboard />,
                    index: true,
                  },
                  {
                    path: "add-visitor", // Page with form to Add a new Visitor
                    element: <AddVisitor />,
                  },
                  {
                    path: "add-client", // Page with form to Add a new Visitor
                    element: <AddClient />,
                  },
                  {
                    path: "manage-visitors",
                    element: <ManageVisitorLayout />,
                    children: [
                      {
                        path: "internal-visitors", // Page with table showing a list of all visitors
                        element: <ManageVisitors />,
                        index: true,
                      },
                      {
                        path: "external-clients", // Page with table showing a list of all visitors
                        element: <ExternalClients />,
                        index: true,
                      },
                    ],
                  },

                  {
                    path: "team-members", // Page with table showing a list of all the team members(receptionists)
                    element: <VisitorTeamMembers />,
                  },
                  {
                    path: "reports", // Page with table showing a list of all the visitor reports
                    element: <VisitorReports />,
                  },
                  {
                    path: "reviews", // Page with table showing a list of all the visitor reviews
                    element: <VisitorReviews />,
                  },
                  {
                    path: "settings",
                    element: <VisitorSettings />,
                    children: [
                      {
                        path: "bulk-upload",
                        element: <VisitorBulkUpload />,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        path: "secret-logs",
        element: <LogPage />,
      },
      {
        path: "unauthorized",
        element: <Unauthorized />,
      },
    ],
  },
  {
    path: "*",
    element: <NotFoundPage />,
  },
]);
