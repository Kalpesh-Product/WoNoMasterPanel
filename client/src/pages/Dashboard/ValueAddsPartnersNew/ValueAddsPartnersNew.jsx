import React, { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  DollarSign,
  Eye,
  ExternalLink,
  FileText,
  Landmark,
  LayoutGrid,
  Mail,
  Phone,
  Power,
  ReceiptText,
  Search,
  Star,
  Target,
  Users,
  WalletCards,
  X,
} from "lucide-react";
import PageFrame from "../../../components/Pages/PageFrame";
import DataTable from "../../../components/Tables/DataTable";
import useAxiosPrivate from "../../../hooks/useAxiosPrivate";
import RequestedPartnerAccess from "../Leads/RequestedPartnerAccess";
import PartnerCaseTrackingPanel from "./PartnerCaseTrackingPanel";

// Tracks partners once they've actually joined Partners Panel (via the
// invite -> register flow in Value Adds Partner Leads) — separate from that
// leads module, and separate from the older Nomads visa-agent directory
// that already lives at /dashboard/value-adds-partners.

const VERTICALS = [
  { service: "visaPartner", label: "Visa Support" },
  { service: "companySetupPartner", label: "Company Setup" },
  { service: "activationSupportPartner", label: "Activation Support" },
  { service: "consultationSupportPartner", label: "Consultation Support" },
  { service: "workationPartner", label: "Workation Support" },
];

const TOP_TABS = [
  {
    key: "all",
    label: "All Partners",
    title: "All Partners",
    description: "Every registered Partners Panel account with service, plan and request details.",
  },
  {
    key: "requests",
    label: "Requested Services",
    title: "Requested Services",
    description: "Partner requests for additional Value Added Services, ready for review.",
  },
  {
    key: "cases",
    label: "Client Cases",
    title: "Partner Client Cases",
    description: "Visa Support cases shared between Nomads clients, approved partners and the Master Panel.",
  },
  {
    key: "reviews",
    label: "Reviews & Ratings",
    title: "Partner Reviews & Ratings",
    description: "Verified client feedback submitted after completed partner service cases.",
  },
  {
    key: "follow-ups",
    label: "Follow-ups",
    title: "Follow-ups",
    description: "Open, overdue and completed follow-ups tracked against partners.",
  },
  {
    key: "commission",
    label: "Commission",
    title: "Commission",
    description: "Commission entries logged against onboarded partners.",
  },
];

const normalize = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const formatDateLabel = (value) => {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
};

const formatCurrency = (value, currency = "USD") => {
  const amount = Number(value || 0);
  const normalizedCurrency = String(currency || "USD").toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: normalizedCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${normalizedCurrency} ${amount.toFixed(2)}`;
  }
};

const formatPayoutMonth = (value) => {
  if (!value || !/^\d{4}-\d{2}$/.test(value)) return "Unscheduled";
  const [year, month] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric" });
};

const formatCurrencyTotals = (rows, valueKey) => {
  const totals = rows.reduce((result, row) => {
    const currency = String(row.currency || "USD").toUpperCase();
    result[currency] = (result[currency] || 0) + Number(row[valueKey] ?? row.amount ?? 0);
    return result;
  }, {});
  const entries = Object.entries(totals);
  if (!entries.length) return formatCurrency(0, "USD");
  return entries.map(([currency, value]) => formatCurrency(value, currency)).join(" · ");
};

const getInitials = (value) =>
  String(value || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "P";

const getPartnerServices = (partner) => (partner.services || []).map((entry) => entry.service);
const getCompanyNames = (partner) =>
  (partner.services || []).map((entry) => entry.companyName).filter(Boolean).join(", ");

const formatRating = (value) => (value === 0 || value ? `${Number(value).toFixed(1)} ★` : "--");
const formatResponseTime = (value) => (value === 0 || value ? `${value} min` : "--");
const formatPlan = (value) => (value ? value.charAt(0).toUpperCase() + value.slice(1) : "Free");

const serviceLabel = (service) => VERTICALS.find((vertical) => vertical.service === service)?.label || service;

const PLAN_OPTIONS = [
  { value: "all", label: "All Plans" },
  { value: "free", label: "Free" },
  { value: "starter", label: "Starter" },
  { value: "growth", label: "Growth" },
];

const requestTone = {
  pending: "border-amber-200 bg-amber-50 text-amber-700",
  approved: "border-emerald-200 bg-emerald-50 text-emerald-700",
  rejected: "border-rose-200 bg-rose-50 text-rose-700",
};

// Mirrors the leads table's Requested Service column: one badge, then a
// compact "+N more" toggle so multi-service partners stay scannable.
const ServicesOfferedBadges = ({ services }) => {
  const [expanded, setExpanded] = useState(false);
  const labels = (services || []).map(serviceLabel).filter(Boolean);
  if (!labels.length) return <span className="text-[11px] font-pmedium text-slate-400">--</span>;

  const extraCount = labels.length - 1;
  const visibleLabels = expanded ? labels : labels.slice(0, 1);

  return (
    <div className="flex max-w-[190px] flex-col items-start gap-1">
      {visibleLabels.map((label, index) => (
        <span
          key={`${label}-${index}`}
          title={label}
          className="whitespace-nowrap rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-pmedium capitalize text-slate-600"
        >
          {label}
        </span>
      ))}
      {extraCount > 0 ? (
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          className="whitespace-nowrap text-[10px] font-pmedium text-blue-600 hover:underline"
        >
          {expanded ? "Show less" : `+${extraCount} more`}
        </button>
      ) : null}
    </div>
  );
};

const ServiceFilterDropdown = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  const toggle = (service) => {
    onChange(value.includes(service) ? value.filter((item) => item !== service) : [...value, service]);
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200/60 bg-white px-3.5 py-2.5 text-[12px] font-pmedium text-[#0F172A] outline-none transition-all hover:border-[#2563EB]/40 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
      >
        <span className={value.length ? "" : "text-slate-400"}>
          {value.length ? `${value.length} service${value.length === 1 ? "" : "s"} selected` : "All services"}
        </span>
        <ChevronDown size={14} className="shrink-0 text-slate-400" />
      </button>

      {open ? (
        <div className="absolute left-0 right-0 z-30 mt-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <div className="max-h-64 overflow-y-auto">
            {VERTICALS.map((vertical) => (
              <label
                key={vertical.service}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-pmedium text-slate-700 hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={value.includes(vertical.service)}
                  onChange={() => toggle(vertical.service)}
                  className="h-3.5 w-3.5 accent-[#2563EB]"
                />
                {vertical.label}
              </label>
            ))}
          </div>
          {value.length ? (
            <button
              type="button"
              onClick={() => onChange([])}
              className="mt-1 w-full rounded-lg bg-slate-50 py-1.5 text-[11px] font-pmedium text-slate-500 hover:bg-slate-100"
            >
              Clear selection
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

const StatTile = ({ label, value, icon: Icon, tone }) => {
  const tones = {
    slate: { border: "border-l-slate-400", label: "text-slate-500", icon: "bg-slate-50 text-slate-600" },
    amber: { border: "border-l-amber-500", label: "text-amber-600", icon: "bg-amber-50 text-amber-600" },
    emerald: { border: "border-l-emerald-500", label: "text-emerald-600", icon: "bg-emerald-50 text-emerald-600" },
    indigo: { border: "border-l-indigo-500", label: "text-indigo-600", icon: "bg-indigo-50 text-indigo-600" },
    sky: { border: "border-l-sky-500", label: "text-sky-600", icon: "bg-sky-50 text-sky-600" },
    blue: { border: "border-l-blue-500", label: "text-blue-600", icon: "bg-blue-50 text-blue-600" },
    rose: { border: "border-l-rose-500", label: "text-rose-600", icon: "bg-rose-50 text-rose-600" },
  }[tone];

  return (
    <div className={`flex items-center justify-between rounded-[2rem] border border-slate-100 border-l-4 bg-white p-5 shadow-sm ${tones.border}`}>
      <div className="min-w-0">
        <p className={`mb-1 text-[10px] font-pmedium uppercase tracking-widest ${tones.label}`}>{label}</p>
        <p className="truncate text-[15px] font-pmedium text-slate-900">{value}</p>
      </div>
      <div className={`shrink-0 rounded-2xl p-2 ${tones.icon}`}>
        <Icon size={16} />
      </div>
    </div>
  );
};

const fieldClass =
  "w-full rounded-lg border border-slate-200/60 bg-white px-3.5 py-2.5 text-[12px] font-pmedium text-[#0F172A] outline-none transition-all placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20";
const tableFilterClass =
  "min-w-[160px] rounded-lg border border-slate-200/60 bg-white px-3.5 py-2.5 text-[12px] font-pmedium text-[#0F172A] outline-none transition-all focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20";

const DetailField = ({ label, value }) => (
  <div className="min-w-0">
    <p className="mb-1 text-[9px] font-pmedium uppercase tracking-widest text-slate-500">{label}</p>
    <p className="break-words text-[12px] font-pmedium text-slate-900">{value || "--"}</p>
  </div>
);

const DetailSection = ({ icon: Icon, title, children }) => (
  <div>
    <h3 className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2 text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
      <Icon size={14} /> {title}
    </h3>
    {children}
  </div>
);

const EmptyDetail = ({ children }) => (
  <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/40 px-4 py-5 text-center text-[12px] font-pmedium text-slate-400">
    {children}
  </p>
);

const PartnerViewModal = ({ partner, requests = [], onClose }) => {
  const partnerRequests = requests.filter((request) => normalize(request.partnerEmail) === normalize(partner.email));
  const signedDocument = partner.agreementAcceptance?.signedDocument;
  const businessDocuments = partner.agreementAcceptance?.businessDocuments || [];
  const activeServices = partner.services || [];
  const serviceCount = activeServices.length;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#0F172A]/40 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-[2rem] border border-white/70 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-blue-50/30 p-5 sm:p-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-[12px] font-pmedium text-white shadow-sm">
              {getInitials(partner.fullName)}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-pmedium tracking-tight text-slate-800 lg:text-lg">
                {partner.fullName}
              </h2>
              <p className="mt-0.5 text-[11px] font-pmedium text-slate-500">
                {formatPlan(partner.plan)} Plan · {serviceCount} service{serviceCount === 1 ? "" : "s"} ·{" "}
                {partner.isActive !== false ? "Active" : "Deactivated"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-700"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto bg-white p-5 sm:p-6">
          <DetailSection icon={Phone} title="Contact Information">
            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2">
              <DetailField label="Phone" value={[partner.contactCode, partner.contactNumber].filter(Boolean).join(" ")} />
              <DetailField label="Email" value={partner.email} />
              <DetailField label="Current Country" value={partner.currentCountry} />
              <DetailField label="LinkedIn Profile" value={partner.linkedinProfile} />
            </div>
          </DetailSection>

          <DetailSection icon={Users} title="Account Details">
            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2">
              <DetailField label="Plan" value={formatPlan(partner.plan)} />
              <DetailField label="Status" value={partner.isActive !== false ? "Active" : "Deactivated"} />
              <DetailField label="Joined" value={formatDateLabel(partner.createdAt)} />
              <DetailField label="Leads Closed" value={partner.leadsClosed || 0} />
              <DetailField label="Rating" value={formatRating(partner.rating)} />
              <DetailField label="Response Time" value={formatResponseTime(partner.responseTimeMinutes)} />
            </div>
          </DetailSection>

          <DetailSection icon={LayoutGrid} title="Services Offered">
            {serviceCount ? (
              <div className="space-y-3">
                {activeServices.map((service, index) => (
                  <div key={`${service.service}-${index}`} className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-[#2563EB] px-3 py-1 text-[10px] font-pmedium uppercase tracking-wider text-white">
                        {serviceLabel(service.service)}
                      </span>
                      <span className="text-[10px] font-pmedium text-slate-500">
                        Added {formatDateLabel(service.addedAt)}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <DetailField label="Company" value={service.companyName} />
                      <DetailField label="Website" value={service.website} />
                      <DetailField label="Country of Origin" value={service.countryOfOrigin} />
                      <DetailField label="State / City" value={[service.state, service.city].filter(Boolean).join(", ")} />
                      <DetailField label="Address" value={service.address} />
                      <DetailField label="Services Offered" value={(service.servicesOffered || []).join(", ")} />
                      <DetailField label="Countries Served" value={(service.marketsServed || []).join(", ")} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyDetail>No active services yet.</EmptyDetail>
            )}
          </DetailSection>

          <DetailSection icon={Clock} title="Requested Services">
            {partnerRequests.length ? (
              <div className="space-y-2">
                {partnerRequests.map((request) => (
                  <div key={request._id} className="rounded-xl border border-slate-100 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[12px] font-pmedium text-slate-900">{serviceLabel(request.service)}</p>
                      <span
                        className={`rounded-full border px-3 py-1 text-[9px] font-pmedium uppercase tracking-wider ${
                          requestTone[request.status] || requestTone.pending
                        }`}
                      >
                        {request.status}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] font-pmedium text-slate-500">
                      Requested {formatDateLabel(request.requestedAt)} · {request.companyName || "--"}
                    </p>
                    {request.rejectionReason ? (
                      <p className="mt-1 text-[11px] font-pmedium text-rose-700">Reason: {request.rejectionReason}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyDetail>No service access requests from this partner.</EmptyDetail>
            )}
          </DetailSection>

          <DetailSection icon={Landmark} title="Payout Bank Details">
            {partner.bankDetails?.submittedAt ? (
              <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2">
                <DetailField label="Account Holder Name" value={partner.bankDetails.accountHolderName} />
                <DetailField label="Bank Name" value={partner.bankDetails.bankName} />
                <DetailField label="Account Number" value={partner.bankDetails.accountNumber} />
                <DetailField label="Branch Name" value={partner.bankDetails.branchName} />
                <DetailField label="IFSC Code" value={partner.bankDetails.ifscCode} />
                <DetailField label="SWIFT Code" value={partner.bankDetails.swiftCode} />
                <DetailField label="Bank Country" value={partner.bankDetails.bankCountry} />
                <DetailField label="Payout Currency" value={partner.bankDetails.currency} />
                <DetailField label="UPI ID" value={partner.bankDetails.upiId} />
                <DetailField label="Last Updated" value={formatDateLabel(partner.bankDetails.updatedAt)} />
              </div>
            ) : (
              <EmptyDetail>This partner has not submitted payout bank details yet.</EmptyDetail>
            )}
          </DetailSection>

          {signedDocument || businessDocuments.length ? (
            <DetailSection icon={FileText} title="Agreement">
              <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2">
                <DetailField label="Signed Agreement" value={signedDocument?.name} />
                <DetailField label="Business Documents" value={businessDocuments.length || "--"} />
                <DetailField
                  label="Accepted"
                  value={
                    partner.agreementAcceptance?.accepted
                      ? formatDateLabel(partner.agreementAcceptance?.acceptedAt)
                      : "Pending"
                  }
                />
              </div>
            </DetailSection>
          ) : null}
        </div>

        <div className="shrink-0 border-t border-slate-100 bg-slate-50 p-4 sm:p-5">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-[12px] font-pmedium text-slate-600 shadow-sm transition-colors hover:bg-slate-100"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

const commissionStatusLabel = { pending: "Awaiting payout", paid: "Paid" };

// Shows the commission record's own figures (received, WONO fee, payout,
// invoice, status) and the partner's payout bank details — not the linked
// case's application progress, which has its own "Open linked case" button.
const CommissionViewModal = ({ commission, onClose, onOpenCase }) => {
  const partner = commission.partnerId || {};
  const bankDetails = partner.bankDetails;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#0F172A]/40 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-[2rem] border border-white/70 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-blue-50/30 p-5 sm:p-6">
          <div className="min-w-0">
            <h2 className="truncate text-base font-pmedium tracking-tight text-slate-800 lg:text-lg">
              {commission.leadRefCode || "Commission"}
            </h2>
            <p className="mt-0.5 text-[11px] font-pmedium text-slate-500">
              {commission.clientName || "Client payment"} · {serviceLabel(commission.service)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-700"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto bg-white p-5 sm:p-6">
          <DetailSection icon={ReceiptText} title="Commission Details">
            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2">
              <DetailField label="Client Paid" value={formatCurrency(commission.receivedAmount || 0, commission.currency)} />
              <DetailField label="WONO Revenue" value={formatCurrency(commission.platformFeeAmount || 0, commission.currency)} />
              <DetailField label="Partner Payout" value={formatCurrency(commission.partnerPayoutAmount ?? commission.amount, commission.currency)} />
              <DetailField label="Payout Month" value={formatPayoutMonth(commission.payoutMonth)} />
              <DetailField label="Due Date" value={formatDateLabel(commission.dueDate)} />
              <DetailField
                label="Payout Status"
                value={
                  <span className={`rounded-full border px-3 py-1 text-[9px] font-pmedium uppercase tracking-wider ${commissionTone[commission.status]}`}>
                    {commissionStatusLabel[commission.status] || commission.status}
                  </span>
                }
              />
              {commission.paidAt ? <DetailField label="Paid At" value={formatDateLabel(commission.paidAt)} /> : null}
              {commission.note ? <DetailField label="Note" value={commission.note} /> : null}
            </div>
          </DetailSection>

          <DetailSection icon={Users} title="Partner">
            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2">
              <DetailField label="Company" value={commission.partnerCompanyName} />
              <DetailField label="Name" value={partner.fullName} />
              <DetailField label="Email" value={partner.email} />
              <DetailField label="Phone" value={[partner.contactCode, partner.contactNumber].filter(Boolean).join(" ")} />
            </div>
          </DetailSection>

          <DetailSection icon={Landmark} title="Payout Bank Details">
            {bankDetails?.submittedAt ? (
              <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2">
                <DetailField label="Account Holder Name" value={bankDetails.accountHolderName} />
                <DetailField label="Bank Name" value={bankDetails.bankName} />
                <DetailField label="Account Number" value={bankDetails.accountNumber} />
                <DetailField label="Branch Name" value={bankDetails.branchName} />
                <DetailField label="IFSC Code" value={bankDetails.ifscCode} />
                <DetailField label="SWIFT Code" value={bankDetails.swiftCode} />
                <DetailField label="Bank Country" value={bankDetails.bankCountry} />
                <DetailField label="Payout Currency" value={bankDetails.currency} />
                <DetailField label="UPI ID" value={bankDetails.upiId} />
              </div>
            ) : (
              <EmptyDetail>This partner has not submitted payout bank details yet.</EmptyDetail>
            )}
          </DetailSection>

          {(commission.invoiceUrl || commission.invoicePdfUrl) ? (
            <a
              href={commission.invoiceUrl || commission.invoicePdfUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-2 text-[11px] font-pmedium text-blue-700 hover:bg-blue-100"
            >
              <ExternalLink size={13} /> View invoice
            </a>
          ) : null}
        </div>

        <div className="flex shrink-0 gap-2 border-t border-slate-100 bg-slate-50 p-4 sm:p-5">
          {commission.leadRefCode ? (
            <button
              type="button"
              onClick={() => onOpenCase(commission)}
              className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-[12px] font-pmedium text-slate-600 shadow-sm transition-colors hover:bg-slate-100"
            >
              Open Linked Case
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl bg-[#2563EB] py-2.5 text-[12px] font-pmedium text-white shadow-sm transition-colors hover:bg-[#1E3D73]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

const PartnersTable = ({ partners, onView, onToggleActive }) => (
  <div className="flex-1 overflow-x-auto">
    <table className="w-full min-w-[860px] text-left">
      <thead className="border-b border-slate-100/60 bg-slate-50/50 text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
        <tr>
          <th className="px-5 py-4">Partner</th>
          <th className="px-5 py-4">Contact</th>
          <th className="px-5 py-4">Leads Closed</th>
          <th className="px-5 py-4">Plan</th>
          <th className="px-5 py-4">Services Offered</th>
          <th className="px-5 py-4">Rating</th>
          <th className="px-5 py-4 text-center">Status</th>
          <th className="px-5 py-4 text-center">Action</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100/60">
        {partners.length === 0 ? (
          <tr>
            <td colSpan={8} className="px-5 py-16 text-center text-[12px] font-pmedium text-slate-400">
              No partners found.
            </td>
          </tr>
        ) : (
          partners.map((partner) => (
            <tr key={partner._id} className="transition-colors hover:bg-slate-50/50">
              <td className="px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-[10px] font-pmedium text-white shadow-sm">
                    {getInitials(partner.fullName)}
                  </div>
                  <div className="min-w-0">
                    <p className="max-w-[170px] truncate text-[12px] font-pmedium text-slate-900">{partner.fullName}</p>
                    <p className="max-w-[170px] truncate text-[10px] font-pmedium text-slate-400">{getCompanyNames(partner) || "--"}</p>
                  </div>
                </div>
              </td>
              <td className="px-5 py-4">
                <div className="space-y-0.5 text-[11px] font-pmedium text-slate-600">
                  <p className="flex items-center gap-1">
                    <Phone size={10} className="text-slate-400" />
                    {[partner.contactCode, partner.contactNumber].filter(Boolean).join(" ") || "--"}
                  </p>
                  <p className="flex items-center gap-1">
                    <Mail size={10} className="text-slate-400" />
                    {partner.email}
                  </p>
                </div>
              </td>
              <td className="px-5 py-4 text-[12px] font-pmedium text-slate-700">{partner.leadsClosed || 0} leads</td>
              <td className="px-5 py-4 text-[12px] font-pmedium text-slate-700">{formatPlan(partner.plan)}</td>
              <td className="px-5 py-4">
                <ServicesOfferedBadges services={getPartnerServices(partner)} />
              </td>
              <td className="px-5 py-4 text-[12px] font-pmedium text-slate-700">{formatRating(partner.rating)}</td>
              <td className="px-5 py-4 text-center">
                <span
                  className={`rounded-full border px-3 py-1 text-[10px] font-pmedium uppercase tracking-wider ${
                    partner.isActive !== false
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                  }`}
                >
                  {partner.isActive !== false ? "Active" : "Inactive"}
                </span>
              </td>
              <td className="px-5 py-4 text-center">
                <div className="flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onView(partner)}
                    title="View all details"
                    className="rounded-lg bg-slate-100 p-1.5 text-slate-600 transition-all hover:bg-blue-100 hover:text-blue-700"
                  >
                    <Eye size={15} strokeWidth={2.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleActive(partner)}
                    title={partner.isActive !== false ? "Deactivate login access" : "Reactivate login access"}
                    className={`rounded-lg p-1.5 transition-all ${
                      partner.isActive !== false
                        ? "bg-emerald-100 text-emerald-700 hover:bg-rose-100 hover:text-rose-700"
                        : "bg-rose-100 text-rose-700 hover:bg-emerald-100 hover:text-emerald-700"
                    }`}
                  >
                    <Power size={15} strokeWidth={2.5} />
                  </button>
                </div>
              </td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  </div>
);

const followUpStatusOf = (followUp) => {
  if (followUp.status === "resolved") return "resolved";
  const due = new Date(followUp.dueAt);
  const now = new Date();
  if (due.getTime() < now.getTime()) return "overdue";
  if (due.toDateString() === now.toDateString()) return "due_today";
  return "open";
};

const followUpTone = {
  overdue: "border-rose-200 bg-rose-50 text-rose-700",
  due_today: "border-amber-200 bg-amber-50 text-amber-700",
  resolved: "border-emerald-200 bg-emerald-50 text-emerald-700",
  open: "border-slate-200 bg-slate-50 text-slate-600",
};
const followUpLabel = { overdue: "Overdue", due_today: "Due Today", resolved: "Resolved", open: "Open" };

const commissionTone = {
  pending: "border-amber-200 bg-amber-50 text-amber-700",
  paid: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

const caseTone = (status) => {
  if (["completed", "payment_confirmed", "quote_accepted"].includes(status)) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (["partner_declined", "cancelled"].includes(status)) return "border-rose-200 bg-rose-50 text-rose-700";
  if (["awaiting_partner", "payment_pending"].includes(status)) return "border-amber-200 bg-amber-50 text-amber-700";
  return "border-blue-200 bg-blue-50 text-blue-700";
};

const caseLabel = (status) => String(status || "--").replaceAll("_", " ");

const ValueAddsPartnersNew = () => {
  const axiosPrivate = useAxiosPrivate();
  const queryClient = useQueryClient();
  const [activeTopTab, setActiveTopTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedServices, setSelectedServices] = useState([]);
  const [planFilter, setPlanFilter] = useState("all");
  const [viewingPartner, setViewingPartner] = useState(null);
  const [viewingCase, setViewingCase] = useState(null);
  const [viewingCommission, setViewingCommission] = useState(null);
  const [caseSearch, setCaseSearch] = useState("");
  const [caseStatusFilter, setCaseStatusFilter] = useState("all");
  const [followUpSearch, setFollowUpSearch] = useState("");
  const [followUpStatusFilter, setFollowUpStatusFilter] = useState("active");
  const [commissionSearch, setCommissionSearch] = useState("");
  const [commissionStatusFilter, setCommissionStatusFilter] = useState("all");
  const [payoutMonthFilter, setPayoutMonthFilter] = useState("all");
  const activeTab = TOP_TABS.find((tab) => tab.key === activeTopTab) || TOP_TABS[0];

  const { data: partners = [], isPending: partnersPending } = useQuery({
    queryKey: ["onboardedPartners"],
    queryFn: async () => (await axiosPrivate.get("/api/onboarded-partners/partners")).data?.data || [],
  });

  const { data: serviceRequests = [] } = useQuery({
    queryKey: ["partnerServiceAccessRequests"],
    queryFn: async () => (await axiosPrivate.get("/api/onboarded-partners/service-access-requests")).data?.data || [],
    enabled: activeTopTab === "all" || activeTopTab === "requests",
  });

  const { data: cases = [], isPending: casesPending } = useQuery({
    queryKey: ["onboardedPartnerCases"],
    queryFn: async () => (await axiosPrivate.get("/api/onboarded-partners/cases")).data?.data || [],
    enabled: activeTopTab === "cases",
  });

  const { data: reviews = [], isPending: reviewsPending } = useQuery({
    queryKey: ["onboardedPartnerReviews"],
    queryFn: async () => (await axiosPrivate.get("/api/onboarded-partners/reviews")).data?.data || [],
    enabled: activeTopTab === "reviews",
  });

  const { data: followUps = [], isPending: followUpsPending } = useQuery({
    queryKey: ["onboardedPartnerFollowUps"],
    queryFn: async () => (await axiosPrivate.get("/api/onboarded-partners/follow-ups")).data?.data || [],
    enabled: activeTopTab === "follow-ups",
  });

  const { data: commissions = [], isPending: commissionsPending } = useQuery({
    queryKey: ["onboardedPartnerCommissions"],
    queryFn: async () => (await axiosPrivate.get("/api/onboarded-partners/commissions")).data?.data || [],
    enabled: activeTopTab === "commission",
  });

  const updatePartner = useMutation({
    mutationFn: async ({ id, ...body }) => (await axiosPrivate.patch(`/api/onboarded-partners/partners/${id}`, body)).data,
    onSuccess: (_data, variables) => {
      toast.success(
        variables.isActive === false
          ? "Partner deactivated. Login access is blocked."
          : variables.isActive === true
            ? "Partner reactivated."
            : "Partner updated.",
      );
      queryClient.invalidateQueries({ queryKey: ["onboardedPartners"] });
    },
    onError: (error) => toast.error(error.response?.data?.message || "Failed to update partner."),
  });

  const updateCommission = useMutation({
    mutationFn: async ({ id, ...body }) => (await axiosPrivate.patch(`/api/onboarded-partners/commissions/${id}`, body)).data,
    onSuccess: () => {
      toast.success("Commission updated.");
      queryClient.invalidateQueries({ queryKey: ["onboardedPartnerCommissions"] });
    },
    onError: (error) => toast.error(error.response?.data?.message || "Failed to update commission."),
  });

  const partnerPool = useMemo(() => {
    let result = partners;
    if (selectedServices.length) {
      result = result.filter((partner) => {
        const services = getPartnerServices(partner);
        return selectedServices.every((service) => services.includes(service));
      });
    }
    if (planFilter !== "all") {
      result = result.filter((partner) => (partner.plan || "free") === planFilter);
    }
    return result;
  }, [partners, selectedServices, planFilter]);

  const visiblePartners = useMemo(() => {
    const query = normalize(searchQuery);
    if (!query) return partnerPool;
    return partnerPool.filter((p) =>
      [p.fullName, p.email, p.contactNumber, getCompanyNames(p)].filter(Boolean).some((v) => normalize(v).includes(query)),
    );
  }, [partnerPool, searchQuery]);

  const activeCount = partnerPool.filter((p) => p.isActive !== false).length;
  const freePlanCount = partnerPool.filter((p) => (p.plan || "free") === "free").length;
  const paidPlanCount = partnerPool.filter((p) => ["starter", "growth"].includes(p.plan || "free")).length;
  const serviceRequestCount = serviceRequests.length;
  const topRated = partnerPool.reduce((best, p) => ((p.rating || 0) > (best?.rating || 0) ? p : best), null);

  const followUpCounts = useMemo(
    () =>
      followUps.reduce(
        (counts, fu) => {
          const status = followUpStatusOf(fu);
          if (status === "overdue") counts.overdue += 1;
          else if (status === "due_today") counts.dueToday += 1;
          if (fu.status !== "resolved") counts.open += 1;
          return counts;
        },
        { open: 0, overdue: 0, dueToday: 0 },
      ),
    [followUps],
  );

  const visibleCases = useMemo(() => {
    const query = normalize(caseSearch);
    return cases.filter((item) => {
      const matchesStatus = caseStatusFilter === "all" || item.status === caseStatusFilter;
      const matchesSearch = !query || [
        item.caseRef,
        item.clientSnapshot?.fullName,
        item.clientSnapshot?.email,
        item.partnerSnapshot?.companyName,
        item.selectedPartnerId?.fullName,
        item.requestDetails?.destinationCountry,
      ].some((value) => normalize(value).includes(query));
      return matchesStatus && matchesSearch;
    });
  }, [caseSearch, caseStatusFilter, cases]);

  const visibleFollowUps = useMemo(() => {
    const query = normalize(followUpSearch);
    return followUps.filter((item) => {
      const status = followUpStatusOf(item);
      const matchesStatus = followUpStatusFilter === "all"
        || (followUpStatusFilter === "active" && status !== "resolved")
        || status === followUpStatusFilter;
      const matchesSearch = !query || [
        item.leadRefCode,
        item.clientName,
        item.clientEmail,
        item.partnerId?.fullName,
        item.reason,
      ].some((value) => normalize(value).includes(query));
      return matchesStatus && matchesSearch;
    });
  }, [followUpSearch, followUpStatusFilter, followUps]);

  const payoutMonths = useMemo(
    () => [...new Set(commissions.map((item) => item.payoutMonth).filter(Boolean))].sort().reverse(),
    [commissions],
  );

  const visibleCommissions = useMemo(() => {
    const query = normalize(commissionSearch);
    return commissions.filter((item) => {
      const matchesStatus = commissionStatusFilter === "all" || item.status === commissionStatusFilter;
      const matchesMonth = payoutMonthFilter === "all" || item.payoutMonth === payoutMonthFilter;
      const matchesSearch = !query || [
        item.leadRefCode,
        item.clientName,
        item.partnerCompanyName,
        item.partnerId?.fullName,
        item.partnerId?.email,
        item.stripeInvoiceId,
      ].some((value) => normalize(value).includes(query));
      return matchesStatus && matchesMonth && matchesSearch;
    });
  }, [commissionSearch, commissionStatusFilter, commissions, payoutMonthFilter]);

  const pendingCommissions = commissions.filter((item) => item.status !== "paid");
  const paidCommissions = commissions.filter((item) => item.status === "paid");

  const isPending =
    (activeTopTab === "follow-ups" && followUpsPending) ||
    (activeTopTab === "commission" && commissionsPending) ||
    (activeTopTab === "cases" && casesPending) ||
    (activeTopTab === "reviews" && reviewsPending) ||
    (activeTopTab === "all" && partnersPending);

  return (
    <div className="min-h-full p-2 text-[12px] text-[#0F172A] lg:p-2.5">
      <PageFrame>
        <div className="flex flex-col gap-4 font-sans text-slate-700">
          <div className="mb-1 flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <h2 className="text-title font-pmedium uppercase text-primary">{activeTab.title}</h2>
            </div>
            <p className="text-xs font-pmedium text-slate-500">{activeTab.description}</p>
          </div>

          <div role="tablist" aria-label="View" className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-100 bg-white p-1 shadow-sm">
            {TOP_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTopTab === tab.key}
                onClick={() => setActiveTopTab(tab.key)}
                className={`flex-1 rounded-xl px-4 py-2 text-center text-[10px] font-pmedium uppercase tracking-widest transition-all ${
                  activeTopTab === tab.key ? "bg-[#2563EB] text-white shadow-sm" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {isPending ? (
            <div className="rounded-2xl border border-slate-100 bg-white py-20 text-center text-sm font-pmedium text-slate-400">Loading...</div>
          ) : activeTopTab === "all" ? (
            <>
              <div className="grid shrink-0 grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <StatTile label="Total Partners" value={partnerPool.length} icon={Users} tone="slate" />
                <StatTile label="Active Partners" value={activeCount} icon={Target} tone="emerald" />
                <StatTile label="On Free Plan" value={freePlanCount} icon={Clock} tone="amber" />
                <StatTile label="Paid Plans" value={paidPlanCount} icon={DollarSign} tone="blue" />
                <StatTile label="Service Requests" value={serviceRequestCount} icon={FileText} tone="indigo" />
                <StatTile label="Top Rated Partner" value={topRated?.fullName || "--"} icon={CheckCircle2} tone="sky" />
              </div>

              <div className="flex min-h-[500px] flex-col overflow-hidden rounded-2xl border border-slate-100 bg-white/80 shadow-sm backdrop-blur-md">
                <div className="flex flex-col gap-3 border-b border-slate-100/60 bg-slate-50/50 p-3 sm:flex-row sm:items-center sm:p-4">
                  <div className="relative min-w-[180px] flex-1">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                    <input
                      type="text"
                      placeholder="Search partners..."
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.target.value)}
                      className="w-full rounded-lg border border-slate-200/60 bg-white py-2.5 pl-9 pr-4 text-[12px] font-pmedium text-[#0F172A] outline-none transition-all placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
                    />
                  </div>
                  <div className="w-full sm:w-52">
                    <ServiceFilterDropdown value={selectedServices} onChange={setSelectedServices} />
                  </div>
                  <div className="w-full sm:w-40">
                    <select
                      value={planFilter}
                      onChange={(event) => setPlanFilter(event.target.value)}
                      className={fieldClass}
                      aria-label="Filter by plan"
                    >
                      {PLAN_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <span className="whitespace-nowrap text-[10px] font-pmedium text-slate-400">{visiblePartners.length} of {partnerPool.length}</span>
                </div>

                <PartnersTable
                  partners={visiblePartners}
                  onView={setViewingPartner}
                  onToggleActive={(partner) => updatePartner.mutate({ id: partner._id, isActive: !(partner.isActive !== false) })}
                />
              </div>
            </>
          ) : activeTopTab === "cases" ? (
            <>
              <div className="grid shrink-0 grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <StatTile label="Total Cases" value={cases.length} icon={FileText} tone="slate" />
                <StatTile label="Waiting on Partner" value={cases.filter((item) => item.waitingOn === "partner").length} icon={Users} tone="amber" />
                <StatTile label="Waiting on Client" value={cases.filter((item) => item.waitingOn === "client").length} icon={Clock} tone="indigo" />
                <StatTile label="Payment Due" value={cases.filter((item) => item.waitingOn === "payment").length} icon={DollarSign} tone="rose" />
                <StatTile label="Applications" value={cases.filter((item) => ["payment_confirmed", "in_progress"].includes(item.status)).length} icon={Target} tone="blue" />
                <StatTile label="Completed" value={cases.filter((item) => item.status === "completed").length} icon={CheckCircle2} tone="emerald" />
              </div>
              <DataTable
                rows={visibleCases}
                rowKey={(item) => item._id || item.caseRef}
                minWidth={1220}
                searchValue={caseSearch}
                onSearchChange={setCaseSearch}
                searchPlaceholder="Search case, client, partner or destination..."
                filters={
                  <select value={caseStatusFilter} onChange={(event) => setCaseStatusFilter(event.target.value)} className={tableFilterClass} aria-label="Filter client cases by status">
                    <option value="all">All statuses</option>
                    {[...new Set(cases.map((item) => item.status).filter(Boolean))].map((status) => <option key={status} value={status}>{caseLabel(status)}</option>)}
                  </select>
                }
                emptyText={caseSearch || caseStatusFilter !== "all" ? "No client cases match these filters." : "No client cases have been shared yet."}
                emptyIcon={FileText}
                columns={[
                  {
                    key: "case",
                    header: "Case",
                    minWidth: 150,
                    render: (item) => <div><p className="font-pmedium text-[#1E3D73]">{item.caseRef}</p><p className="mt-0.5 text-[10px] text-slate-400">{serviceLabel(item.service)}</p></div>,
                  },
                  {
                    key: "client",
                    header: "Client",
                    minWidth: 210,
                    render: (item) => <div><p className="font-pmedium text-slate-900">{item.clientSnapshot?.fullName || "--"}</p><p className="mt-0.5 text-[10px] text-slate-400">{item.clientSnapshot?.email || "--"}</p></div>,
                  },
                  {
                    key: "journey",
                    header: "Journey",
                    minWidth: 190,
                    render: (item) => <div><p className="text-slate-700">{item.requestDetails?.originCountry || "--"} → {item.requestDetails?.destinationCountry || "--"}</p><p className="mt-0.5 text-[10px] text-slate-400">{item.requestDetails?.visaType || "Visa type not set"} · {item.requestDetails?.travellers || 1} traveller(s)</p></div>,
                  },
                  {
                    key: "partner",
                    header: "Partner",
                    minWidth: 190,
                    render: (item) => item.partnerSnapshot?.companyName || item.selectedPartnerId?.fullName || "Not selected",
                  },
                  {
                    key: "waitingOn",
                    header: "Next Action",
                    render: (item) => <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-wider text-slate-600">{item.waitingOn === "closed" ? "Closed" : `Waiting on ${item.waitingOn}`}</span>,
                  },
                  {
                    key: "status",
                    header: "Status",
                    render: (item) => <span className={`rounded-full border px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-wider ${caseTone(item.status)}`}>{caseLabel(item.status)}</span>,
                  },
                  { key: "updated", header: "Updated", render: (item) => <span className="text-slate-500">{formatDateLabel(item.updatedAt)}</span> },
                ]}
                actions={(item) => <button type="button" onClick={() => setViewingCase(item)} className="rounded-lg bg-blue-50 p-2 text-blue-600 hover:bg-blue-100" title="Open case workspace"><Eye size={15} /></button>}
              />
            </>
          ) : activeTopTab === "reviews" ? (
            <>
              <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile label="Total Reviews" value={reviews.length} icon={Star} tone="amber" />
                <StatTile label="Average Rating" value={reviews.length ? `${(reviews.reduce((total, item) => total + Number(item.rating || 0), 0) / reviews.length).toFixed(1)} / 5` : "--"} icon={Target} tone="blue" />
                <StatTile label="Five-star Reviews" value={reviews.filter((item) => Number(item.rating) === 5).length} icon={CheckCircle2} tone="emerald" />
                <StatTile label="Needs Attention" value={reviews.filter((item) => Number(item.rating) <= 2).length} icon={Clock} tone="rose" />
              </div>
              <DataTable
                rows={reviews}
                rowKey={(item) => item.id}
                minWidth={1320}
                emptyText="No completed-case reviews have been submitted yet."
                emptyIcon={Star}
                columns={[
                  { key: "case", header: "Case", minWidth: 150, render: (item) => <div><p className="font-pmedium text-[#1E3D73]">{item.caseRef}</p><p className="mt-0.5 text-[10px] text-slate-400">{serviceLabel(item.service)}</p></div> },
                  { key: "partner", header: "Partner", minWidth: 190, render: (item) => item.partnerName || "--" },
                  { key: "client", header: "Client", minWidth: 160, render: (item) => item.clientName || "--" },
                  { key: "destination", header: "Destination", minWidth: 170, render: (item) => item.destination || "--" },
                  { key: "rating", header: "Rating", minWidth: 140, render: (item) => <div className="flex items-center gap-2"><span className="flex gap-0.5">{[1, 2, 3, 4, 5].map((value) => <Star key={value} size={13} className={value <= Number(item.rating) ? "fill-amber-400 text-amber-400" : "text-slate-200"} />)}</span><span>{item.rating}/5</span></div> },
                  { key: "review", header: "Review", minWidth: 360, nowrap: false, cellClassName: "whitespace-normal", render: (item) => <p className="max-w-xl leading-5 text-slate-600">{item.review}</p> },
                  { key: "date", header: "Submitted", minWidth: 140, render: (item) => formatDateLabel(item.submittedAt) },
                ]}
              />
            </>
          ) : activeTopTab === "requests" ? (
            <RequestedPartnerAccess embedded />
          ) : activeTopTab === "follow-ups" ? (
            <>
              <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile label="Open Follow-ups" value={followUpCounts.open} icon={Target} tone="slate" />
                <StatTile label="Waiting on Partner" value={followUps.filter((item) => item.status !== "resolved" && item.waitingOn === "partner").length} icon={Users} tone="blue" />
                <StatTile label="Waiting on Client" value={followUps.filter((item) => item.status !== "resolved" && item.waitingOn === "client").length} icon={Clock} tone="indigo" />
                <StatTile label="Overdue" value={followUpCounts.overdue} icon={Clock} tone="rose" />
              </div>
              <DataTable
                rows={visibleFollowUps}
                rowKey={(item) => item._id || item.sourceKey}
                minWidth={1040}
                searchValue={followUpSearch}
                onSearchChange={setFollowUpSearch}
                searchPlaceholder="Search case, client, partner or reason..."
                filters={
                  <select value={followUpStatusFilter} onChange={(event) => setFollowUpStatusFilter(event.target.value)} className={tableFilterClass} aria-label="Filter follow-ups by status">
                    <option value="active">Active follow-ups</option>
                    <option value="all">All follow-ups</option>
                    <option value="overdue">Overdue</option>
                    <option value="due_today">Due today</option>
                    <option value="open">Upcoming</option>
                    <option value="resolved">Resolved</option>
                  </select>
                }
                emptyText={followUpSearch || followUpStatusFilter !== "active" ? "No follow-ups match these filters." : "No client or partner responses need attention."}
                emptyIcon={Clock}
                columns={[
                  {
                    key: "case",
                    header: "Case / Client",
                    minWidth: 210,
                    render: (item) => <div><p className="font-pmedium text-[#1E3D73]">{item.leadRefCode || "--"}</p><p className="mt-0.5 text-[10px] text-slate-400">{item.clientName || "--"}</p></div>,
                  },
                  {
                    key: "partner",
                    header: "Partner",
                    minWidth: 180,
                    render: (item) => <div><p className="text-slate-800">{item.partnerId?.fullName || "--"}</p><p className="mt-0.5 text-[10px] text-slate-400">{serviceLabel(item.service)}</p></div>,
                  },
                  {
                    key: "waitingOn",
                    header: "Waiting On",
                    render: (item) => <span className={`inline-flex rounded-full border px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-wider ${item.waitingOn === "partner" ? "border-blue-200 bg-blue-50 text-blue-700" : "border-indigo-200 bg-indigo-50 text-indigo-700"}`}>{item.waitingOn}</span>,
                  },
                  { key: "due", header: "Response Due", render: (item) => formatDateLabel(item.dueAt) },
                  { key: "reason", header: "Reason", minWidth: 280, nowrap: false, render: (item) => <p className="max-w-[340px] leading-5 text-slate-600">{item.reason || "Response pending."}</p> },
                  {
                    key: "status",
                    header: "Status",
                    render: (item) => {
                      const status = followUpStatusOf(item);
                      return <span className={`rounded-full border px-3 py-1 text-[9px] font-pmedium uppercase tracking-wider ${followUpTone[status]}`}>{followUpLabel[status]}</span>;
                    },
                  },
                ]}
                actions={(item) => item.leadRefCode ? <button type="button" onClick={() => setViewingCase({ caseRef: item.leadRefCode })} className="rounded-lg bg-blue-50 p-2 text-blue-600 hover:bg-blue-100" title="Open linked case"><Eye size={15} /></button> : null}
              />
            </>
          ) : (
            <>
              <div className="grid shrink-0 grid-cols-2 gap-3 xl:grid-cols-4">
                <StatTile label="Client Payments" value={formatCurrencyTotals(commissions, "receivedAmount")} icon={ReceiptText} tone="blue" />
                <StatTile label="WONO Revenue" value={formatCurrencyTotals(commissions, "platformFeeAmount")} icon={DollarSign} tone="indigo" />
                <StatTile label="Awaiting Payout" value={formatCurrencyTotals(pendingCommissions, "partnerPayoutAmount")} icon={Clock} tone="amber" />
                <StatTile label="Paid to Partners" value={formatCurrencyTotals(paidCommissions, "partnerPayoutAmount")} icon={WalletCards} tone="emerald" />
              </div>
              <DataTable
                rows={visibleCommissions}
                rowKey={(item) => item._id || item.sourceKey}
                minWidth={1380}
                searchValue={commissionSearch}
                onSearchChange={setCommissionSearch}
                searchPlaceholder="Search case, client, partner or invoice..."
                filters={
                  <>
                    <select value={payoutMonthFilter} onChange={(event) => setPayoutMonthFilter(event.target.value)} className={tableFilterClass} aria-label="Filter commissions by payout month">
                      <option value="all">All payout months</option>
                      {payoutMonths.map((month) => <option key={month} value={month}>{formatPayoutMonth(month)}</option>)}
                    </select>
                    <select value={commissionStatusFilter} onChange={(event) => setCommissionStatusFilter(event.target.value)} className={tableFilterClass} aria-label="Filter commissions by payout status">
                      <option value="all">All payout statuses</option>
                      <option value="pending">Awaiting payout</option>
                      <option value="paid">Paid</option>
                    </select>
                  </>
                }
                emptyText={commissionSearch || commissionStatusFilter !== "all" || payoutMonthFilter !== "all" ? "No commission records match these filters." : "Paid client cases will appear here automatically."}
                emptyIcon={ReceiptText}
                columns={[
                  {
                    key: "case",
                    header: "Case / Client",
                    minWidth: 190,
                    render: (item) => <div><p className="font-pmedium text-[#1E3D73]">{item.leadRefCode || "--"}</p><p className="mt-0.5 text-[10px] text-slate-400">{item.clientName || "Client payment"}</p></div>,
                  },
                  {
                    key: "partner",
                    header: "Partner",
                    minWidth: 190,
                    render: (item) => <div><p className="text-slate-800">{item.partnerCompanyName || item.partnerId?.fullName || "--"}</p><p className="mt-0.5 text-[10px] text-slate-400">{item.partnerId?.email || serviceLabel(item.service)}</p></div>,
                  },
                  { key: "received", header: "Client Paid", render: (item) => <span className="font-pmedium text-slate-900">{formatCurrency(item.receivedAmount || 0, item.currency)}</span> },
                  { key: "fee", header: "WONO Revenue", render: (item) => <span className="font-pmedium text-indigo-700">{formatCurrency(item.platformFeeAmount || 0, item.currency)}</span> },
                  { key: "payout", header: "Partner Payout", render: (item) => <span className="font-pmedium text-emerald-700">{formatCurrency(item.partnerPayoutAmount ?? item.amount, item.currency)}</span> },
                  {
                    key: "month",
                    header: "Payout Month",
                    minWidth: 140,
                    render: (item) => <div><p className="text-slate-700">{formatPayoutMonth(item.payoutMonth)}</p><p className="mt-0.5 text-[10px] text-slate-400">Due {formatDateLabel(item.dueDate)}</p></div>,
                  },
                  {
                    key: "invoice",
                    header: "Invoice",
                    minWidth: 150,
                    render: (item) => item.invoiceUrl || item.invoicePdfUrl ? (
                      <div>
                        <a href={item.invoiceUrl || item.invoicePdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1.5 text-[10px] font-pmedium text-blue-700 hover:bg-blue-100" onClick={(event) => event.stopPropagation()}>
                          <ExternalLink size={12} /> View invoice
                        </a>
                        {/* {item.stripeInvoiceId ? <p className="mt-1 max-w-[145px] truncate text-[9px] text-slate-400" title={item.stripeInvoiceId}>{item.stripeInvoiceId}</p> : null} */}
                      </div>
                    ) : <span className="text-[10px] text-slate-400">Not available</span>,
                  },
                  {
                    key: "status",
                    header: "Payout Status",
                    render: (item) => <div><span className={`rounded-full border px-3 py-1 text-[9px] font-pmedium uppercase tracking-wider ${commissionTone[item.status]}`}>{item.status === "paid" ? "Paid" : "Awaiting payout"}</span>{item.paidAt ? <p className="mt-1 text-[9px] text-slate-400">{formatDateLabel(item.paidAt)}</p> : null}</div>,
                  },
                ]}
                actions={(item) => (
                  <div className="flex items-center justify-center gap-1.5">
                    <button type="button" onClick={() => setViewingCommission(item)} className="rounded-lg bg-blue-50 p-2 text-blue-600 hover:bg-blue-100" title="View commission details"><Eye size={15} /></button>
                    <button
                      type="button"
                      disabled={updateCommission.isPending}
                      onClick={() => updateCommission.mutate({ id: item._id, status: item.status === "paid" ? "pending" : "paid" })}
                      className={`rounded-lg px-3 py-1.5 text-[9px] font-pmedium uppercase tracking-wider disabled:opacity-50 ${item.status === "paid" ? "bg-slate-100 text-slate-600 hover:bg-slate-200" : "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"}`}
                    >
                      {item.status === "paid" ? "Reopen" : "Mark paid"}
                    </button>
                  </div>
                )}
              />
            </>
          )}
        </div>
      </PageFrame>

      {viewingPartner ? (
        <PartnerViewModal
          partner={viewingPartner}
          requests={serviceRequests}
          onClose={() => setViewingPartner(null)}
        />
      ) : null}
      {viewingCase ? (
        <PartnerCaseTrackingPanel caseRef={viewingCase.caseRef} onClose={() => setViewingCase(null)} />
      ) : null}
      {viewingCommission ? (
        <CommissionViewModal
          commission={viewingCommission}
          onClose={() => setViewingCommission(null)}
          onOpenCase={(commission) => {
            setViewingCommission(null);
            setViewingCase({ caseRef: commission.leadRefCode });
          }}
        />
      ) : null}
    </div>
  );
};

export default ValueAddsPartnersNew;
