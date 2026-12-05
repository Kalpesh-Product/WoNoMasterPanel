import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  FileCheck2,
  FileText,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import useAxiosPrivate from "../../../hooks/useAxiosPrivate";

const CASE_STAGES = [
  { key: "request", label: "Request" },
  { key: "partner", label: "Partner review" },
  { key: "quote", label: "Quote" },
  { key: "payment", label: "Payment" },
  { key: "application", label: "Applications" },
  { key: "complete", label: "Complete" },
];

const STATUS_STAGE = {
  partner_selection: 0,
  awaiting_partner: 1,
  partner_declined: 1,
  partner_response_expired: 1,
  accepted_awaiting_quote: 2,
  quote_received: 2,
  negotiating: 2,
  quote_response_expired: 2,
  quote_declined: 2,
  quote_accepted: 3,
  payment_pending: 3,
  payment_confirmed: 4,
  in_progress: 4,
  completed: 5,
  cancelled: 0,
};

const CLOSED_STATUSES = new Set(["completed", "cancelled"]);

const formatLabel = (value) =>
  String(value || "--")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());

const formatDate = (value, withTime = false) => {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
};

const formatMoney = (amount, currency = "USD") => {
  const value = Number(amount || 0);
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
};

const statusTone = (status) => {
  if (["completed", "approved", "accepted", "paid", "submitted"].includes(status)) {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (["cancelled", "rejected", "declined", "withdrawn", "revision_required"].includes(status)) {
    return "border-rose-200 bg-rose-50 text-rose-700";
  }
  if (["pending", "payment_pending", "documents_pending", "intake_pending"].includes(status)) {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }
  return "border-blue-200 bg-blue-50 text-blue-700";
};

const StatusBadge = ({ value }) => (
  <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-wider ${statusTone(value)}`}>
    {formatLabel(value)}
  </span>
);

const InfoField = ({ label, value, icon: Icon }) => (
  <div className="min-w-0">
    <p className="flex items-center gap-1.5 text-[9px] font-pmedium uppercase tracking-widest text-slate-400">
      {Icon ? <Icon size={12} /> : null}
      {label}
    </p>
    <p className="mt-1.5 break-words text-[12px] font-pmedium text-slate-800">{value || "--"}</p>
  </div>
);

const Section = ({ title, description, children, action }) => (
  <section className="rounded-2xl border border-slate-200 bg-white">
    <div className="flex flex-col gap-2 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h3 className="text-[13px] font-pmedium text-slate-900">{title}</h3>
        {description ? <p className="mt-0.5 text-[10px] font-pmedium text-slate-400">{description}</p> : null}
      </div>
      {action}
    </div>
    <div className="p-4">{children}</div>
  </section>
);

const StageTracker = ({ status }) => {
  const activeIndex = STATUS_STAGE[status] ?? 0;
  const isClosed = CLOSED_STATUSES.has(status);

  return (
    <div className="overflow-x-auto pb-1">
      <ol className="flex min-w-[700px] items-start">
        {CASE_STAGES.map((stage, index) => {
          const complete = index < activeIndex || (isClosed && index === activeIndex);
          const active = index === activeIndex;
          return (
            <li key={stage.key} className="relative flex flex-1 flex-col items-center text-center">
              {index > 0 ? (
                <span className={`absolute right-1/2 top-3 h-px w-full ${index <= activeIndex ? "bg-blue-500" : "bg-slate-200"}`} />
              ) : null}
              <span
                className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-pmedium ${
                  complete
                    ? "border-blue-600 bg-blue-600 text-white"
                    : active
                      ? "border-blue-600 bg-white text-blue-600"
                      : "border-slate-200 bg-white text-slate-400"
                }`}
              >
                {complete ? <Check size={13} strokeWidth={3} /> : index + 1}
              </span>
              <span className={`mt-2 whitespace-nowrap text-[9px] font-pmedium uppercase tracking-wider ${active || complete ? "text-slate-800" : "text-slate-400"}`}>
                {stage.label}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
};

const documentSummary = (documents = []) =>
  documents.reduce(
    (summary, document) => {
      summary.total += 1;
      if (document.required) summary.required += 1;
      if (["received", "under_review", "accepted"].includes(document.status)) summary.received += 1;
      if (document.status === "accepted") summary.accepted += 1;
      if (document.status === "revision_required") summary.revisions += 1;
      return summary;
    },
    { total: 0, required: 0, received: 0, accepted: 0, revisions: 0 },
  );

const ApplicationCard = ({ application }) => {
  const documents = documentSummary(application.documentChecklist);

  return (
    <article className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-[12px] font-pmedium text-slate-900">{application.applicantSnapshot?.fullName || `Traveller ${application.applicantIndex}`}</h4>
            <StatusBadge value={application.status} />
          </div>
          <p className="mt-1 text-[10px] font-pmedium text-slate-400">{application.applicationRef}</p>
        </div>
        <p className="text-[10px] font-pmedium text-slate-400">Updated {formatDate(application.updatedAt, true)}</p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-4 lg:grid-cols-4">
        <InfoField label="Client intake" value={formatLabel(application.clientIntake?.status)} />
        <InfoField label="Application form" value={formatLabel(application.formStatus)} />
        <InfoField label="Method" value={formatLabel(application.applicationMethod)} />
        <InfoField label="Authority reference" value={application.externalReference} />
        <InfoField label="Embassy / VAC" value={application.embassyName || application.appointmentLocation} />
        <InfoField label="Appointment" value={formatDate(application.appointmentAt, true)} />
        <InfoField label="Biometrics" value={formatLabel(application.biometrics?.status)} />
        <InfoField label="Decision" value={formatLabel(application.decision?.outcome)} />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-200 pt-3 sm:grid-cols-5">
        {[
          ["Checklist", documents.total],
          ["Required", documents.required],
          ["Received", documents.received],
          ["Accepted", documents.accepted],
          ["Needs revision", documents.revisions],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg bg-white px-3 py-2">
            <p className="text-[14px] font-pmedium text-slate-900">{value}</p>
            <p className="text-[9px] font-pmedium text-slate-400">{label}</p>
          </div>
        ))}
      </div>

      {application.lastUpdate ? <p className="mt-3 text-[10px] font-pmedium text-slate-500">Latest: {application.lastUpdate}</p> : null}
    </article>
  );
};

const PartnerCaseTrackingPanel = ({ caseRef, onClose }) => {
  const axiosPrivate = useAxiosPrivate();
  const [activeTab, setActiveTab] = useState("overview");

  const caseQuery = useQuery({
    queryKey: ["onboardedPartnerCase", caseRef],
    queryFn: async () => (await axiosPrivate.get(`/api/onboarded-partners/cases/${caseRef}`)).data?.data,
    enabled: Boolean(caseRef),
  });

  const followUpsQuery = useQuery({
    queryKey: ["onboardedPartnerFollowUps"],
    queryFn: async () => (await axiosPrivate.get("/api/onboarded-partners/follow-ups")).data?.data || [],
    enabled: Boolean(caseRef),
  });

  const commissionsQuery = useQuery({
    queryKey: ["onboardedPartnerCommissions"],
    queryFn: async () => (await axiosPrivate.get("/api/onboarded-partners/commissions")).data?.data || [],
    enabled: Boolean(caseRef),
  });

  const record = caseQuery.data;
  const applications = useMemo(() => record?.visaApplications || [], [record?.visaApplications]);
  const relatedFollowUps = useMemo(
    () => (followUpsQuery.data || []).filter((entry) => entry.leadRefCode === caseRef),
    [caseRef, followUpsQuery.data],
  );
  const relatedCommissions = useMemo(
    () => (commissionsQuery.data || []).filter((entry) => entry.leadRefCode === caseRef),
    [caseRef, commissionsQuery.data],
  );
  const acceptedQuote = useMemo(() => {
    if (!record?.quoteVersions?.length) return null;
    return record.quoteVersions.find((quote) => quote.status === "accepted") || record.quoteVersions.at(-1);
  }, [record]);
  const combinedTimeline = useMemo(() => {
    const caseEvents = (record?.timeline || []).map((event) => ({ ...event, source: "Case" }));
    const applicationEvents = applications.flatMap((application) =>
      (application.timeline || []).map((event) => ({ ...event, source: application.applicationRef })),
    );
    return [...caseEvents, ...applicationEvents].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [applications, record]);

  const tabs = [
    { key: "overview", label: "Overview" },
    { key: "applications", label: `Applications (${applications.length})` },
    { key: "timeline", label: `Timeline (${combinedTimeline.length})` },
  ];

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-950/45 p-0 sm:p-3" onClick={onClose}>
      <div
        className="mx-auto flex h-full w-full max-w-[1240px] flex-col overflow-hidden bg-slate-50 shadow-2xl sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-pmedium text-slate-950">{caseRef}</h2>
                {record ? <StatusBadge value={record.status} /> : null}
              </div>
              <p className="mt-1 text-[11px] font-pmedium text-slate-500">
                Master view of every client, partner, commercial and application stage.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => caseQuery.refetch()}
                disabled={caseQuery.isFetching}
                className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-50"
                title="Refresh case"
              >
                <RefreshCw size={15} className={caseQuery.isFetching ? "animate-spin" : ""} />
              </button>
              <button type="button" onClick={onClose} className="rounded-lg bg-slate-100 p-2 text-slate-600 hover:bg-slate-200" title="Close">
                <X size={16} />
              </button>
            </div>
          </div>

          {record ? (
            <div className="mt-4">
              <StageTracker status={record.status} />
            </div>
          ) : null}
        </header>

        <div className="border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex gap-5 overflow-x-auto">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`whitespace-nowrap border-b-2 px-1 py-3 text-[11px] font-pmedium ${
                  activeTab === tab.key ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          {caseQuery.isPending ? (
            <div className="space-y-4">
              {[1, 2, 3].map((item) => <div key={item} className="h-40 animate-pulse rounded-2xl bg-slate-200/70" />)}
            </div>
          ) : caseQuery.isError || !record ? (
            <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-rose-200 bg-white p-8 text-center">
              <FileText size={28} className="text-rose-500" />
              <h3 className="mt-3 text-[14px] font-pmedium text-slate-900">Case details could not be loaded</h3>
              <p className="mt-1 text-[11px] font-pmedium text-slate-500">Check the Partners Panel connection, then try again.</p>
              <button type="button" onClick={() => caseQuery.refetch()} className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-[11px] font-pmedium text-white hover:bg-blue-700">
                Try again
              </button>
            </div>
          ) : activeTab === "overview" ? (
            <div className="space-y-4">
              <div className="grid gap-4 xl:grid-cols-[1.35fr_0.65fr]">
                <Section title="Client and request" description="The original service request and the person receiving support.">
                  <div className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
                    <InfoField label="Client" value={record.clientSnapshot?.fullName} icon={UserRound} />
                    <InfoField label="Email" value={record.clientSnapshot?.email} icon={Mail} />
                    <InfoField label="Contact" value={[record.clientSnapshot?.contactCode, record.clientSnapshot?.contactNumber].filter(Boolean).join(" ")} icon={Phone} />
                    <InfoField label="Nationality" value={record.clientSnapshot?.nationality} icon={MapPin} />
                    <InfoField label="Visa type" value={record.requestDetails?.visaType} icon={FileCheck2} />
                    <InfoField label="Route" value={[record.requestDetails?.originCountry, record.requestDetails?.destinationCountry].filter(Boolean).join(" → ")} icon={ArrowRight} />
                    <InfoField label="Travel date" value={formatDate(record.requestDetails?.travelDate)} icon={CalendarDays} />
                    <InfoField label="Travellers" value={record.requestDetails?.travellers} icon={UsersRound} />
                  </div>
                  {record.requestDetails?.comments ? (
                    <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3">
                      <p className="text-[9px] font-pmedium uppercase tracking-widest text-slate-400">Client note</p>
                      <p className="mt-1 text-[11px] font-pmedium leading-5 text-slate-600">{record.requestDetails.comments}</p>
                    </div>
                  ) : null}
                </Section>

                <Section title="Current ownership" description="Who must act next and the active partner assignment.">
                  <div className="space-y-4">
                    <InfoField label="Selected partner" value={record.partnerSnapshot?.companyName || record.selectedPartnerId?.fullName || "Not selected"} icon={BriefcaseBusiness} />
                    <InfoField label="Partner contact" value={record.partnerSnapshot?.email || record.selectedPartnerId?.email} icon={Mail} />
                    <div className="grid grid-cols-2 gap-4">
                      <InfoField label="Waiting on" value={formatLabel(record.waitingOn)} icon={Clock3} />
                      <InfoField label="Decision" value={formatLabel(record.partnerDecision?.status)} icon={ShieldCheck} />
                    </div>
                    <InfoField label="Response deadline" value={formatDate(record.partnerResponseDueAt || record.quoteDueAt, true)} icon={CalendarDays} />
                  </div>
                </Section>
              </div>

              <div className="grid gap-4 xl:grid-cols-2">
                <Section title="Commercial progress" description="Quote versions, client total, partner payout and payment state.">
                  {record.quoteVersions?.length ? (
                    <div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <InfoField label="Quote versions" value={record.quoteVersions.length} />
                        <InfoField label="Client total" value={formatMoney(acceptedQuote?.clientTotalAmount || acceptedQuote?.totalAmount, acceptedQuote?.currency)} />
                        <InfoField label="Partner payout" value={formatMoney(acceptedQuote?.partnerPayoutAmount || acceptedQuote?.totalAmount, acceptedQuote?.currency)} />
                        <InfoField label="Platform fee" value={formatMoney(acceptedQuote?.platformFeeAmount, acceptedQuote?.currency)} />
                      </div>
                      <div className="mt-4 overflow-x-auto">
                        <table className="w-full min-w-[520px] text-left">
                          <thead className="text-[9px] font-pmedium uppercase tracking-wider text-slate-400">
                            <tr><th className="pb-2">Version</th><th className="pb-2">Total</th><th className="pb-2">Valid until</th><th className="pb-2">Status</th></tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {record.quoteVersions.map((quote) => (
                              <tr key={quote._id || quote.version}>
                                <td className="py-2.5 text-[11px] font-pmedium text-slate-800">Version {quote.version}</td>
                                <td className="py-2.5 text-[11px] font-pmedium text-slate-700">{formatMoney(quote.clientTotalAmount || quote.totalAmount, quote.currency)}</td>
                                <td className="py-2.5 text-[10px] font-pmedium text-slate-500">{formatDate(quote.validUntil)}</td>
                                <td className="py-2.5"><StatusBadge value={quote.status} /></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : <p className="py-8 text-center text-[11px] font-pmedium text-slate-400">No quote has been submitted yet.</p>}
                </Section>

                <Section title="Master oversight" description="Follow-ups and commission entries tied to this case reference.">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-amber-50 p-3">
                      <Clock3 size={16} className="text-amber-600" />
                      <p className="mt-2 text-xl font-pmedium text-slate-900">{relatedFollowUps.filter((entry) => entry.status !== "resolved").length}</p>
                      <p className="text-[10px] font-pmedium text-slate-500">Open follow-ups</p>
                    </div>
                    <div className="rounded-xl bg-emerald-50 p-3">
                      <CircleDollarSign size={16} className="text-emerald-600" />
                      <p className="mt-2 text-xl font-pmedium text-slate-900">
                        {formatMoney(relatedCommissions.reduce((sum, entry) => sum + Number(entry.amount || 0), 0), relatedCommissions[0]?.currency)}
                      </p>
                      <p className="text-[10px] font-pmedium text-slate-500">Commission tracked</p>
                    </div>
                  </div>
                  <div className="mt-4 space-y-2">
                    {relatedFollowUps.slice(0, 2).map((entry) => (
                      <div key={entry._id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2">
                        <div className="min-w-0"><p className="truncate text-[10px] font-pmedium text-slate-700">{entry.reason || `Waiting on ${entry.waitingOn}`}</p><p className="mt-0.5 text-[9px] text-slate-400">Due {formatDate(entry.dueAt)}</p></div>
                        <StatusBadge value={entry.status} />
                      </div>
                    ))}
                    {!relatedFollowUps.length && !relatedCommissions.length ? <p className="py-4 text-center text-[10px] font-pmedium text-slate-400">No oversight records are linked yet.</p> : null}
                  </div>
                </Section>
              </div>
            </div>
          ) : activeTab === "applications" ? (
            <Section title="Traveller applications" description="Operational progress begins here after the accepted quote is paid.">
              {applications.length ? (
                <div className="space-y-3">{applications.map((application) => <ApplicationCard key={application._id || application.applicationRef} application={application} />)}</div>
              ) : (
                <div className="flex min-h-[260px] flex-col items-center justify-center text-center">
                  <FileCheck2 size={28} className="text-slate-300" />
                  <h4 className="mt-3 text-[13px] font-pmedium text-slate-800">Applications have not started</h4>
                  <p className="mt-1 max-w-md text-[10px] font-pmedium leading-5 text-slate-400">Traveller application workspaces are created after payment is confirmed.</p>
                </div>
              )}
            </Section>
          ) : (
            <Section title="Complete activity timeline" description="Client, partner, system and application events in one chronological record.">
              {combinedTimeline.length ? (
                <ol className="space-y-0">
                  {combinedTimeline.map((event, index) => (
                    <li key={event._id || `${event.event}-${event.createdAt}-${index}`} className="relative flex gap-3 pb-5 last:pb-0">
                      {index < combinedTimeline.length - 1 ? <span className="absolute left-[13px] top-7 h-[calc(100%-16px)] w-px bg-slate-200" /> : null}
                      <span className={`relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${statusTone(event.actor)}`}>
                        {event.actor === "system" ? <RefreshCw size={12} /> : event.actor === "partner" ? <BriefcaseBusiness size={12} /> : event.actor === "master" ? <ShieldCheck size={12} /> : <UserRound size={12} />}
                      </span>
                      <div className="min-w-0 flex-1 rounded-xl bg-slate-50 px-3 py-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[10px] font-pmedium uppercase tracking-wider text-slate-500">{formatLabel(event.actor)} · {event.source}</p>
                          <p className="text-[9px] font-pmedium text-slate-400">{formatDate(event.createdAt, true)}</p>
                        </div>
                        <p className="mt-1 text-[11px] font-pmedium leading-5 text-slate-700">{event.message || formatLabel(event.event)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : <p className="py-16 text-center text-[11px] font-pmedium text-slate-400">No activity has been recorded yet.</p>}
            </Section>
          )}
        </main>
      </div>
    </div>
  );
};

export default PartnerCaseTrackingPanel;
