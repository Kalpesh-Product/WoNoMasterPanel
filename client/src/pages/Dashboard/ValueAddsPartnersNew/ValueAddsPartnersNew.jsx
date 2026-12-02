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
  FileText,
  LayoutGrid,
  Mail,
  Phone,
  Plus,
  Power,
  Search,
  Target,
  Users,
  X,
} from "lucide-react";
import PageFrame from "../../../components/Pages/PageFrame";
import useAxiosPrivate from "../../../hooks/useAxiosPrivate";
import RequestedPartnerAccess from "../Leads/RequestedPartnerAccess";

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

const Modal = ({ title, onClose, children, onSubmit, submitLabel = "Save", isSubmitting }) => (
  <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#0F172A]/40 p-3 backdrop-blur-sm" onClick={onClose}>
    <form
      onClick={(event) => event.stopPropagation()}
      onSubmit={onSubmit}
      className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-[2rem] border border-white/70 bg-white shadow-2xl"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-blue-50/30 p-5">
        <h2 className="text-base font-pmedium tracking-tight text-slate-800">{title}</h2>
        <button type="button" onClick={onClose} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400 shadow-sm hover:bg-slate-50 hover:text-slate-700">
          <X size={16} />
        </button>
      </div>
      <div className="space-y-3.5 overflow-y-auto p-5">{children}</div>
      <div className="flex shrink-0 gap-2 border-t border-slate-100 bg-slate-50 p-4">
        <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-[12px] font-pmedium text-slate-600 shadow-sm hover:bg-slate-100">
          Cancel
        </button>
        <button type="submit" disabled={isSubmitting} className="flex-1 rounded-xl bg-[#2563EB] py-2.5 text-[12px] font-pmedium text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
          {submitLabel}
        </button>
      </div>
    </form>
  </div>
);

const fieldClass =
  "w-full rounded-lg border border-slate-200/60 bg-white px-3.5 py-2.5 text-[12px] font-pmedium text-[#0F172A] outline-none transition-all placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20";
const labelClass = "mb-1 block text-[9px] font-pmedium uppercase tracking-widest text-slate-500";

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

const FollowUpModal = ({ partners, onClose, onCreate, isSubmitting }) => {
  const [partnerId, setPartnerId] = useState(partners[0]?._id || "");
  const selectedPartner = partners.find((p) => p._id === partnerId);
  const serviceOptions = selectedPartner ? getPartnerServices(selectedPartner) : VERTICALS.map((v) => v.service);
  const [service, setService] = useState(serviceOptions[0] || "");
  const [leadRefCode, setLeadRefCode] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [waitingOn, setWaitingOn] = useState("client");
  const [reason, setReason] = useState("");
  const [dueAt, setDueAt] = useState("");

  return (
    <Modal
      title="New Follow-up"
      onClose={onClose}
      isSubmitting={isSubmitting}
      submitLabel="Add Follow-up"
      onSubmit={(event) => {
        event.preventDefault();
        if (!partnerId || !clientName || !dueAt) {
          toast.error("Partner, client name and due date are required.");
          return;
        }
        onCreate({ partnerId, service, leadRefCode, clientName, clientEmail, waitingOn, reason, dueAt });
      }}
    >
      <div>
        <label className={labelClass}>Partner</label>
        <select value={partnerId} onChange={(e) => setPartnerId(e.target.value)} className={fieldClass}>
          {partners.map((p) => (
            <option key={p._id} value={p._id}>
              {p.fullName} ({p.email})
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelClass}>Service</label>
        <select value={service} onChange={(e) => setService(e.target.value)} className={fieldClass}>
          {serviceOptions.map((s) => (
            <option key={s} value={s}>
              {VERTICALS.find((v) => v.service === s)?.label || s}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>Lead / Ref Code</label>
          <input value={leadRefCode} onChange={(e) => setLeadRefCode(e.target.value)} className={fieldClass} placeholder="WO-VS-1048" />
        </div>
        <div>
          <label className={labelClass}>Waiting On</label>
          <select value={waitingOn} onChange={(e) => setWaitingOn(e.target.value)} className={fieldClass}>
            <option value="client">Client</option>
            <option value="partner">Partner</option>
          </select>
        </div>
        <div>
          <label className={labelClass}>Client Name</label>
          <input value={clientName} onChange={(e) => setClientName(e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label className={labelClass}>Client Email</label>
          <input type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label className={labelClass}>Due Date</label>
          <input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className={fieldClass} />
        </div>
      </div>
      <div>
        <label className={labelClass}>Reason</label>
        <input value={reason} onChange={(e) => setReason(e.target.value)} className={fieldClass} placeholder="No reply to revised quote" />
      </div>
    </Modal>
  );
};

const CommissionModal = ({ partners, onClose, onCreate, isSubmitting }) => {
  const [partnerId, setPartnerId] = useState(partners[0]?._id || "");
  const selectedPartner = partners.find((p) => p._id === partnerId);
  const serviceOptions = selectedPartner ? getPartnerServices(selectedPartner) : VERTICALS.map((v) => v.service);
  const [service, setService] = useState(serviceOptions[0] || "");
  const [leadRefCode, setLeadRefCode] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");

  return (
    <Modal
      title="New Commission"
      onClose={onClose}
      isSubmitting={isSubmitting}
      submitLabel="Add Commission"
      onSubmit={(event) => {
        event.preventDefault();
        if (!partnerId || !amount) {
          toast.error("Partner and amount are required.");
          return;
        }
        onCreate({ partnerId, service, leadRefCode, amount: Number(amount), currency, dueDate, note });
      }}
    >
      <div>
        <label className={labelClass}>Partner</label>
        <select value={partnerId} onChange={(e) => setPartnerId(e.target.value)} className={fieldClass}>
          {partners.map((p) => (
            <option key={p._id} value={p._id}>
              {p.fullName} ({p.email})
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelClass}>Service</label>
        <select value={service} onChange={(e) => setService(e.target.value)} className={fieldClass}>
          {serviceOptions.map((s) => (
            <option key={s} value={s}>
              {VERTICALS.find((v) => v.service === s)?.label || s}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>Lead / Ref Code</label>
          <input value={leadRefCode} onChange={(e) => setLeadRefCode(e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label className={labelClass}>Due Date</label>
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label className={labelClass}>Amount</label>
          <input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label className={labelClass}>Currency</label>
          <input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} className={fieldClass} maxLength={3} />
        </div>
      </div>
      <div>
        <label className={labelClass}>Note</label>
        <input value={note} onChange={(e) => setNote(e.target.value)} className={fieldClass} />
      </div>
    </Modal>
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
  const [showFollowUpModal, setShowFollowUpModal] = useState(false);
  const [showCommissionModal, setShowCommissionModal] = useState(false);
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

  const createFollowUp = useMutation({
    mutationFn: async (body) => (await axiosPrivate.post("/api/onboarded-partners/follow-ups", body)).data,
    onSuccess: () => {
      toast.success("Follow-up added.");
      queryClient.invalidateQueries({ queryKey: ["onboardedPartnerFollowUps"] });
      setShowFollowUpModal(false);
    },
    onError: (error) => toast.error(error.response?.data?.message || "Failed to add follow-up."),
  });

  const updateFollowUp = useMutation({
    mutationFn: async ({ id, ...body }) => (await axiosPrivate.patch(`/api/onboarded-partners/follow-ups/${id}`, body)).data,
    onSuccess: () => {
      toast.success("Follow-up updated.");
      queryClient.invalidateQueries({ queryKey: ["onboardedPartnerFollowUps"] });
    },
    onError: (error) => toast.error(error.response?.data?.message || "Failed to update follow-up."),
  });

  const createCommission = useMutation({
    mutationFn: async (body) => (await axiosPrivate.post("/api/onboarded-partners/commissions", body)).data,
    onSuccess: () => {
      toast.success("Commission logged.");
      queryClient.invalidateQueries({ queryKey: ["onboardedPartnerCommissions"] });
      setShowCommissionModal(false);
    },
    onError: (error) => toast.error(error.response?.data?.message || "Failed to log commission."),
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

  const commissionTotals = useMemo(
    () =>
      commissions.reduce(
        (totals, c) => {
          if (c.status === "paid") totals.paid += c.amount;
          else totals.pending += c.amount;
          return totals;
        },
        { pending: 0, paid: 0 },
      ),
    [commissions],
  );

  const isPending =
    (activeTopTab === "follow-ups" && followUpsPending) ||
    (activeTopTab === "commission" && commissionsPending) ||
    (activeTopTab === "cases" && casesPending) ||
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
              <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile label="Total Cases" value={cases.length} icon={FileText} tone="slate" />
                <StatTile label="Awaiting Partner" value={cases.filter((item) => item.status === "awaiting_partner").length} icon={Clock} tone="amber" />
                <StatTile label="Active Cases" value={cases.filter((item) => ["accepted_awaiting_quote", "quote_received", "negotiating", "quote_accepted", "payment_pending", "payment_confirmed", "in_progress"].includes(item.status)).length} icon={Target} tone="blue" />
                <StatTile label="Completed" value={cases.filter((item) => item.status === "completed").length} icon={CheckCircle2} tone="emerald" />
              </div>
              <div className="flex min-h-[500px] flex-col overflow-hidden rounded-2xl border border-slate-100 bg-white/80 shadow-sm backdrop-blur-md">
                <div className="flex-1 overflow-x-auto">
                  <table className="w-full min-w-[1080px] text-left">
                    <thead className="border-b border-slate-100/60 bg-slate-50/50 text-[10px] font-pmedium uppercase tracking-widest text-slate-500"><tr><th className="px-5 py-4">Case</th><th className="px-5 py-4">Client</th><th className="px-5 py-4">Service</th><th className="px-5 py-4">Destination</th><th className="px-5 py-4">Partner</th><th className="px-5 py-4">Waiting On</th><th className="px-5 py-4">Status</th><th className="px-5 py-4">Updated</th><th className="px-5 py-4 text-center">Action</th></tr></thead>
                    <tbody className="divide-y divide-slate-100/60">
                      {cases.length ? cases.map((item) => <tr key={item._id} className="hover:bg-slate-50/50"><td className="whitespace-nowrap px-5 py-4 font-pmedium text-[#1E3D73]">{item.caseRef}</td><td className="px-5 py-4"><p className="whitespace-nowrap font-pmedium text-slate-900">{item.clientSnapshot?.fullName || "--"}</p><p className="mt-0.5 whitespace-nowrap text-[10px] text-slate-400">{item.clientSnapshot?.email}</p></td><td className="whitespace-nowrap px-5 py-4">{serviceLabel(item.service)}</td><td className="whitespace-nowrap px-5 py-4">{[item.requestDetails?.destinationCountry, item.requestDetails?.destinationState].filter(Boolean).join(" · ") || "--"}</td><td className="whitespace-nowrap px-5 py-4">{item.partnerSnapshot?.companyName || item.selectedPartnerId?.fullName || "Not selected"}</td><td className="whitespace-nowrap px-5 py-4 capitalize">{item.waitingOn}</td><td className="whitespace-nowrap px-5 py-4"><span className={`rounded-full border px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-wider ${caseTone(item.status)}`}>{caseLabel(item.status)}</span></td><td className="whitespace-nowrap px-5 py-4 text-slate-500">{formatDateLabel(item.updatedAt)}</td><td className="px-5 py-4 text-center"><button type="button" onClick={() => setViewingCase(item)} className="rounded-lg bg-blue-50 p-2 text-blue-600 hover:bg-blue-100" title="View case"><Eye size={15} /></button></td></tr>) : <tr><td colSpan={9} className="px-5 py-16 text-center text-[12px] font-pmedium text-slate-400">No client cases have been shared yet.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : activeTopTab === "requests" ? (
            <RequestedPartnerAccess embedded />
          ) : activeTopTab === "follow-ups" ? (
            <>
              <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-3">
                <StatTile label="Open Follow-ups" value={followUpCounts.open} icon={Target} tone="slate" />
                <StatTile label="Overdue" value={followUpCounts.overdue} icon={Clock} tone="rose" />
                <StatTile label="Due Today" value={followUpCounts.dueToday} icon={Calendar} tone="amber" />
              </div>

              <div className="flex min-h-[500px] flex-col overflow-hidden rounded-2xl border border-slate-100 bg-white/80 shadow-sm backdrop-blur-md">
                <div className="flex items-center justify-end border-b border-slate-100/60 bg-slate-50/50 p-3 sm:p-4">
                  <button
                    type="button"
                    onClick={() => setShowFollowUpModal(true)}
                    disabled={!partners.length}
                    className="flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-[11px] font-pmedium text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Plus size={14} /> New Follow-up
                  </button>
                </div>
                <div className="flex-1 overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left">
                    <thead className="border-b border-slate-100/60 bg-slate-50/50 text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
                      <tr>
                        <th className="px-5 py-4">Lead / Client</th>
                        <th className="px-5 py-4">Partner</th>
                        <th className="px-5 py-4">Waiting On</th>
                        <th className="px-5 py-4">Due</th>
                        <th className="px-5 py-4">Reason</th>
                        <th className="px-5 py-4 text-center">Status</th>
                        <th className="px-5 py-4 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100/60">
                      {followUps.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-5 py-16 text-center text-[12px] font-pmedium text-slate-400">No follow-ups logged.</td>
                        </tr>
                      ) : (
                        followUps.map((fu) => {
                          const status = followUpStatusOf(fu);
                          return (
                            <tr key={fu._id} className="hover:bg-slate-50/50">
                              <td className="px-5 py-4">
                                <p className="text-[12px] font-pmedium text-slate-900">{fu.leadRefCode || "--"}</p>
                                <p className="text-[10px] font-pmedium text-slate-400">{fu.clientName}</p>
                              </td>
                              <td className="px-5 py-4 text-[12px] font-pmedium text-slate-700">{fu.partnerId?.fullName || "--"}</td>
                              <td className="px-5 py-4 text-[11px] font-pmedium capitalize text-slate-600">{fu.waitingOn}</td>
                              <td className="px-5 py-4 text-[11px] font-pmedium text-slate-500">{formatDateLabel(fu.dueAt)}</td>
                              <td className="max-w-[180px] truncate px-5 py-4 text-[11px] font-pmedium text-slate-600" title={fu.reason}>{fu.reason || "--"}</td>
                              <td className="px-5 py-4 text-center">
                                <span className={`rounded-full border px-3 py-1 text-[10px] font-pmedium uppercase tracking-wider ${followUpTone[status]}`}>
                                  {followUpLabel[status]}
                                </span>
                              </td>
                              <td className="px-5 py-4 text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  {status !== "resolved" ? (
                                    <button
                                      type="button"
                                      onClick={() => updateFollowUp.mutate({ id: fu._id, waitingOn: fu.waitingOn === "client" ? "partner" : "client" })}
                                      className="rounded-lg bg-blue-100 px-3 py-1.5 text-[10px] font-pmedium uppercase tracking-wider text-blue-700 hover:bg-blue-200"
                                    >
                                      Follow Up
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    onClick={() => updateFollowUp.mutate({ id: fu._id, status: status === "resolved" ? "open" : "resolved" })}
                                    title={status === "resolved" ? "Reopen" : "Resolve"}
                                    className={`rounded-lg p-1.5 ${status === "resolved" ? "bg-slate-100 text-slate-500 hover:bg-slate-200" : "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"}`}
                                  >
                                    <CheckCircle2 size={15} strokeWidth={2.5} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-3">
                <StatTile label="Pending Payout" value={`$${commissionTotals.pending.toFixed(2)}`} icon={Clock} tone="amber" />
                <StatTile label="Paid Out" value={`$${commissionTotals.paid.toFixed(2)}`} icon={DollarSign} tone="emerald" />
                <StatTile label="Total Entries" value={commissions.length} icon={Target} tone="slate" />
              </div>

              <div className="flex min-h-[500px] flex-col overflow-hidden rounded-2xl border border-slate-100 bg-white/80 shadow-sm backdrop-blur-md">
                <div className="flex items-center justify-end border-b border-slate-100/60 bg-slate-50/50 p-3 sm:p-4">
                  <button
                    type="button"
                    onClick={() => setShowCommissionModal(true)}
                    disabled={!partners.length}
                    className="flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-[11px] font-pmedium text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Plus size={14} /> New Commission
                  </button>
                </div>
                <div className="flex-1 overflow-x-auto">
                  <table className="w-full min-w-[820px] text-left">
                    <thead className="border-b border-slate-100/60 bg-slate-50/50 text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
                      <tr>
                        <th className="px-5 py-4">Partner</th>
                        <th className="px-5 py-4">Lead / Ref</th>
                        <th className="px-5 py-4">Amount</th>
                        <th className="px-5 py-4">Due Date</th>
                        <th className="px-5 py-4 text-center">Status</th>
                        <th className="px-5 py-4 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100/60">
                      {commissions.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-5 py-16 text-center text-[12px] font-pmedium text-slate-400">No commission entries yet.</td>
                        </tr>
                      ) : (
                        commissions.map((c) => (
                          <tr key={c._id} className="hover:bg-slate-50/50">
                            <td className="px-5 py-4 text-[12px] font-pmedium text-slate-900">{c.partnerId?.fullName || "--"}</td>
                            <td className="px-5 py-4 text-[11px] font-pmedium text-slate-600">{c.leadRefCode || "--"}</td>
                            <td className="px-5 py-4 text-[12px] font-pmedium text-slate-700">{c.currency} {Number(c.amount).toFixed(2)}</td>
                            <td className="px-5 py-4 text-[11px] font-pmedium text-slate-500">{formatDateLabel(c.dueDate)}</td>
                            <td className="px-5 py-4 text-center">
                              <span className={`rounded-full border px-3 py-1 text-[10px] font-pmedium uppercase tracking-wider ${commissionTone[c.status]}`}>
                                {c.status}
                              </span>
                            </td>
                            <td className="px-5 py-4 text-center">
                              <button
                                type="button"
                                onClick={() => updateCommission.mutate({ id: c._id, status: c.status === "paid" ? "pending" : "paid" })}
                                className={`rounded-lg px-3 py-1.5 text-[10px] font-pmedium uppercase tracking-wider ${
                                  c.status === "paid" ? "bg-slate-100 text-slate-600 hover:bg-slate-200" : "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                                }`}
                              >
                                {c.status === "paid" ? "Mark Pending" : "Mark Paid"}
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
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
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#0F172A]/40 p-3 backdrop-blur-sm" onClick={() => setViewingCase(null)}>
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[2rem] bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between border-b border-slate-100 bg-blue-50/30 p-5"><div><p className="text-[10px] font-pmedium uppercase tracking-widest text-blue-600">Partner Client Case</p><h2 className="mt-1 text-lg font-pmedium text-slate-900">{viewingCase.caseRef}</h2></div><button type="button" onClick={() => setViewingCase(null)} className="rounded-xl bg-white p-2 text-slate-500 shadow-sm"><X size={16} /></button></div>
            <div className="space-y-5 p-5"><div className="grid grid-cols-1 gap-4 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2"><DetailField label="Client" value={viewingCase.clientSnapshot?.fullName} /><DetailField label="Email" value={viewingCase.clientSnapshot?.email} /><DetailField label="Nationality" value={viewingCase.clientSnapshot?.nationality} /><DetailField label="Contact" value={[viewingCase.clientSnapshot?.contactCode, viewingCase.clientSnapshot?.contactNumber].filter(Boolean).join(" ")} /></div><div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-100 p-4 sm:grid-cols-2"><DetailField label="Service" value={serviceLabel(viewingCase.service)} /><DetailField label="Visa Type" value={viewingCase.requestDetails?.visaType} /><DetailField label="Destination" value={[viewingCase.requestDetails?.destinationCountry, viewingCase.requestDetails?.destinationState].filter(Boolean).join(" · ")} /><DetailField label="Partner" value={viewingCase.partnerSnapshot?.companyName || viewingCase.selectedPartnerId?.fullName || "Not selected"} /><DetailField label="Waiting On" value={viewingCase.waitingOn} /><DetailField label="Status" value={caseLabel(viewingCase.status)} /></div>{viewingCase.requestDetails?.comments ? <div className="rounded-2xl border border-slate-100 p-4"><DetailField label="Client Note" value={viewingCase.requestDetails.comments} /></div> : null}</div>
          </div>
        </div>
      ) : null}
      {showFollowUpModal ? (
        <FollowUpModal
          partners={partners}
          onClose={() => setShowFollowUpModal(false)}
          onCreate={(body) => createFollowUp.mutate(body)}
          isSubmitting={createFollowUp.isPending}
        />
      ) : null}
      {showCommissionModal ? (
        <CommissionModal
          partners={partners}
          onClose={() => setShowCommissionModal(false)}
          onCreate={(body) => createCommission.mutate(body)}
          isSubmitting={createCommission.isPending}
        />
      ) : null}
    </div>
  );
};

export default ValueAddsPartnersNew;
