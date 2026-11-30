import React from "react";
import { useNavigate, useParams } from "react-router-dom";
import SharedLeadsReviewPage from "./RoleLeadsPage";
import RequestedPartnerAccess from "./RequestedPartnerAccess";

// Same "become a contributor" submission and lead collection as ContributorLeads —
// these are just the 5 Value Adds Partner options from that same form/dropdown.
const PARTNER_TABS = [
  {
    slug: "visa-support",
    label: "Visa Support",
    singular: "Visa Partner",
    contributionLabel: "Become a Visa & Immigration Partner",
    roleFlag: "isVisaPartner",
    service: "visaPartner",
    matchers: ["become a visa & immigration partner"],
  },
  {
    slug: "company-setup",
    label: "Company Setup",
    singular: "Company Setup Partner",
    contributionLabel: "Become a Company Setup Services Partner",
    roleFlag: "isCompanySetupPartner",
    service: "companySetupPartner",
    matchers: ["become a company setup services partner"],
  },
  {
    slug: "activation-support",
    label: "Activation Support",
    singular: "Activation Support Partner",
    contributionLabel: "Become a Activation Support Partner",
    roleFlag: "isActivationSupportPartner",
    service: "activationSupportPartner",
    matchers: ["become a activation support partner"],
  },
  {
    slug: "consultation-support",
    label: "Consultation Support",
    singular: "Consultation Support Partner",
    contributionLabel: "Become a Consultation Support Partner",
    roleFlag: "isConsultationSupportPartner",
    service: "consultationSupportPartner",
    matchers: ["become a consultation support partner"],
  },
  {
    slug: "workation-support",
    label: "Workation Support",
    singular: "Workation Support Partner",
    contributionLabel: "Become a Workation Support Partner",
    roleFlag: "isWorkationPartner",
    service: "workationPartner",
    matchers: ["become a workation support partner"],
  },
];

const ValueAddsPartnerLeads = () => {
  const navigate = useNavigate();
  const { partnerLeadTab } = useParams();
  const activeTab = partnerLeadTab === "requested-access" ? "requests" : "leads";

  const selectTab = (key) => {
    navigate(key === "requests" ? "/dashboard/value-adds-partner-leads/requested-access" : "/dashboard/value-adds-partner-leads");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-100 bg-white p-1 shadow-sm">
        <button
          type="button"
          onClick={() => selectTab("leads")}
          className={`rounded-xl px-3.5 py-2 text-[12px] font-pmedium transition ${
            activeTab === "leads" ? "bg-[#2563EB] text-white shadow-sm" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          Partner Leads
        </button>
        <button
          type="button"
          onClick={() => selectTab("requests")}
          className={`rounded-xl px-3.5 py-2 text-[12px] font-pmedium transition ${
            activeTab === "requests" ? "bg-[#2563EB] text-white shadow-sm" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          Requested Partner Access
        </button>
      </div>

      {activeTab === "requests" ? (
        <RequestedPartnerAccess />
      ) : (
        <SharedLeadsReviewPage
          tabs={PARTNER_TABS}
          basePath="/dashboard/value-adds-partner-leads"
          apiEndpoint="/api/contributor-leads"
          queryKey="contributorLeads"
          modalKindLabel="Become a Partner"
          inviteEndpoint="/api/partner-invites"
          reviewStatuses
          combineRoles
          pageLabel="Value Adds Partner Leads"
          pageDescription="All Value Adds Partner leads in one place — approve a service, then invite for it. A lead who picked several services gets one invite covering all of them."
        />
      )}
    </div>
  );
};

export default ValueAddsPartnerLeads;
