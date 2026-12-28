import { useMemo, useState } from "react";
import {
  BadgeCheck,
  CheckCircle2,
  Eye,
  FileText,
  Mail,
  Phone,
  Sparkles,
  Target,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useSelector } from "react-redux";
import useAxiosPrivate from "../../../hooks/useAxiosPrivate";
import PageFrame from "../../../components/Pages/PageFrame";
import { statusPillClass } from "../../../lib/status-pill";
import DataTable from "../../../components/Tables/DataTable";

const MASTER_STATUSES = ["Pending", "Contacted", "Rejected", "Closed"];

const normalizeStatus = (value) => String(value || "Pending").trim().toLowerCase();

function formatDateLabel(value) {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
}

function getInitials(value) {
  return String(value || "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "LD";
}

function getLeadTimestamp(lead) {
  const value =
    lead?.recievedDate ||
    lead?.receivedDate ||
    lead?.submittedAt ||
    lead?.createdAt ||
    lead?.updatedAt;
  const timestamp = new Date(value || 0).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export default function CompanyLeads({
  leadScope = "website",
  pageTitle,
  pageDescription,
  queryKeyPrefix = "leadCompany",
  companyIdOverride = "",
}) {
  const selectedCompany = useSelector((state) => state.company.selectedCompany);
  const axiosPrivate = useAxiosPrivate();
  const isNomadsScope = leadScope === "nomads";
  const resolvedPageTitle = pageTitle || (isNomadsScope ? "Nomads Leads" : "Website Leads");
  const resolvedPageDescription = pageDescription || (isNomadsScope
    ? "Enquiries received from the company's listings on Wono Nomads."
    : "Website enquiries received from the company's published site.");
  const totalLabel = isNomadsScope ? "Total Nomads Leads" : "Total Website Leads";

  const [searchQuery, setSearchQuery] = useState("");
  const [stageFilter, setStageFilter] = useState("All");
  const [selectedLeadId, setSelectedLeadId] = useState(null);

  const companyId = (
    companyIdOverride ||
    selectedCompany?.companyId ||
    sessionStorage.getItem("companyId") ||
    ""
  ).trim();
  const workspaceId = (selectedCompany?.workspaceId || "").trim();
  const companyName = (
    selectedCompany?.companyName || sessionStorage.getItem("companyName") || ""
  ).trim();

  const { data: leads = [], isPending, isError } = useQuery({
    queryKey: [queryKeyPrefix, companyId, workspaceId, leadScope],
    enabled: !!(companyId || workspaceId),
    queryFn: async () => {
      const response = await axiosPrivate.get("/api/admin/website-leads", {
        params: {
          ...(companyId ? { companyId } : {}),
          ...(workspaceId ? { workspaceId } : {}),
          ...(!isNomadsScope && companyName ? { companyName } : {}),
          leadScope,
        },
        headers: { "Cache-Control": "no-cache" },
      });
      return Array.isArray(response?.data) ? response.data : [];
    },
  });

  const leadStats = useMemo(() => {
    const total = leads.length;
    const pending = leads.filter((l) => normalizeStatus(l.status) === "pending").length;
    const contacted = leads.filter((l) => normalizeStatus(l.status) === "contacted").length;
    const rejected = leads.filter((l) => normalizeStatus(l.status) === "rejected").length;
    const closed = leads.filter((l) => normalizeStatus(l.status) === "closed").length;
    return [
      { label: totalLabel, value: total, icon: Target },
      { label: "Pending", value: pending, icon: Sparkles },
      { label: "Contacted", value: contacted, icon: BadgeCheck },
      { label: "Rejected", value: rejected, icon: XCircle },
      { label: "Closed", value: closed, icon: CheckCircle2 },
    ];
  }, [leads, totalLabel]);

  const visibleLeads = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return [...leads]
      .sort((a, b) => getLeadTimestamp(b) - getLeadTimestamp(a))
      .filter((lead) => {
        const leadStatus = normalizeStatus(lead.status);
        const matchesStage = stageFilter === "All" || leadStatus === stageFilter.toLowerCase();
        const matchesQuery = !query || [lead.fullName, lead.mobileNumber, lead.email, lead.source, lead.vertical, lead.productType, lead.companyName]
          .filter(Boolean).some((v) => String(v).toLowerCase().includes(query));
        return matchesStage && matchesQuery;
      });
  }, [leads, searchQuery, stageFilter]);

  const selectedLead = useMemo(
    () => leads.find((l) => l._id === selectedLeadId) || null,
    [leads, selectedLeadId],
  );

  if (isPending) {
    return (
      <div className="p-2 lg:p-2.5 animate-pulse">
        <div className="h-6 w-48 bg-slate-100 rounded-xl mb-4" />
        <div className="h-4 w-72 bg-slate-100 rounded-xl mb-6" />
        <div className="rounded-[2rem] border border-slate-100 bg-white overflow-hidden">
          <div className="px-3.5 py-3 border-b border-slate-100">
            <div className="h-3 w-full bg-slate-100 rounded-lg" />
          </div>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex gap-4 px-3.5 py-3 border-b border-slate-50">
              {Array.from({ length: 6 }).map((_, j) => (
                <div key={j} className="h-3 flex-1 bg-slate-100 rounded-lg" />
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (isError) return <span className="text-red-500">Error Loading Leads</span>;

  return (
    <div className="p-2 lg:p-2.5 min-h-full text-[#0F172A] font-sans text-[12px]">
      <PageFrame>
        <div className="flex flex-col gap-4 text-slate-700 font-sans">

          {/* HEADER */}
          <div className="mb-1 flex flex-col md:flex-row justify-between items-start md:items-end gap-1.5">
            <div>
              <h2 className="text-title font-pmedium text-primary uppercase flex items-center gap-1.5">
                {resolvedPageTitle}
              </h2>
              <p className="text-xs font-pmedium text-slate-500 mt-1">
                {resolvedPageDescription}
              </p>
            </div>
          </div>

          {/* STAT CARDS */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-1 shrink-0">
            <div className="bg-white p-5 rounded-[2rem] border border-slate-100 border-l-4 border-l-slate-400 shadow-sm flex justify-between items-center transition-all hover:shadow-md">
              <div className="min-w-0">
                <p className="text-[10px] font-pmedium text-slate-400 uppercase tracking-widest mb-1">{totalLabel}</p>
                <p className="text-[15px] font-pmedium text-slate-900">{leadStats[0]?.value ?? 0}</p>
              </div>
              <div className="p-2 rounded-2xl bg-slate-50 text-slate-600 shrink-0"><Target size={16} /></div>
            </div>
            <div className="bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm flex justify-between items-center transition-all hover:shadow-md border-l-4 border-l-amber-500">
              <div className="min-w-0">
                <p className="text-[10px] font-pmedium text-amber-600 uppercase tracking-widest mb-1">Pending</p>
                <p className="text-[15px] font-pmedium text-slate-900">{leadStats[1]?.value ?? 0}</p>
              </div>
              <div className="p-2 rounded-2xl bg-amber-50 text-amber-600 shrink-0"><Sparkles size={16} /></div>
            </div>
            <div className="bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm flex justify-between items-center transition-all hover:shadow-md border-l-4 border-l-blue-500">
              <div className="min-w-0">
                <p className="text-[10px] font-pmedium text-blue-600 uppercase tracking-widest mb-1">Contacted</p>
                <p className="text-[15px] font-pmedium text-slate-900">{leadStats[2]?.value ?? 0}</p>
              </div>
              <div className="p-2 rounded-2xl bg-blue-50 text-blue-600 shrink-0"><BadgeCheck size={16} /></div>
            </div>
            <div className="bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm flex justify-between items-center transition-all hover:shadow-md border-l-4 border-l-rose-500">
              <div className="min-w-0">
                <p className="text-[10px] font-pmedium text-rose-600 uppercase tracking-widest mb-1">Rejected</p>
                <p className="text-[15px] font-pmedium text-slate-900">{leadStats[3]?.value ?? 0}</p>
              </div>
              <div className="p-2 rounded-2xl bg-rose-50 text-rose-600 shrink-0"><XCircle size={16} /></div>
            </div>
            <div className="bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm flex justify-between items-center transition-all hover:shadow-md border-l-4 border-l-emerald-500">
              <div className="min-w-0">
                <p className="text-[10px] font-pmedium text-emerald-600 uppercase tracking-widest mb-1">Closed</p>
                <p className="text-[15px] font-pmedium text-slate-900">{leadStats[4]?.value ?? 0}</p>
              </div>
              <div className="p-2 rounded-2xl bg-emerald-50 text-emerald-600 shrink-0"><CheckCircle2 size={16} /></div>
            </div>
          </div>

          {/* TABLE */}
          <DataTable
            rows={visibleLeads}
            rowKey={(lead) => lead._id}
            minWidth={900}
            emptyText={`No matching ${isNomadsScope ? "Nomads" : "website"} leads found.`}
            emptyIcon={Target}
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            searchPlaceholder="Search by name, email, phone..."
            filters={
              <select
                value={stageFilter}
                onChange={(event) => setStageFilter(event.target.value)}
                aria-label="Filter by status"
                className={`rounded-lg border bg-white px-2.5 py-2 text-[11px] font-pmedium outline-none cursor-pointer focus:ring-2 focus:ring-[#2563EB]/20 ${
                  stageFilter === "All"
                    ? "border-slate-200/60 text-slate-600"
                    : "border-[#2563EB]/40 text-[#2563EB]"
                }`}
              >
                <option value="All">All status</option>
                {MASTER_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            }
            columns={[
              {
                key: "leadNames",
                header: "Lead Names",
                render: (lead) => (
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-[10px] font-pmedium text-white shadow-sm">{getInitials(lead.fullName)}</div>
                    <div>
                      <p className="text-[12px] font-pmedium text-slate-900">{lead.fullName}</p>
                    </div>
                  </div>
                ),
              },
              {
                key: "contact",
                header: "Contact",
                render: (lead) => (
                  <div className="space-y-0.5 text-[12px] font-pmedium text-slate-600">
                    <p className="flex items-center gap-1.5"><Phone size={11} className="text-slate-400" /> {lead.mobileNumber || "Not shared"}</p>
                    <p className="flex items-center gap-1.5"><Mail size={11} className="text-slate-400" /> {lead.email || "Not shared"}</p>
                  </div>
                ),
              },
              {
                key: "source",
                header: "Source",
                render: (lead) => (
                  <span className="text-[12px] font-pmedium text-slate-700">{lead.source || (isNomadsScope ? "Nomad" : "Website")}</span>
                ),
              },
              {
                key: "product",
                header: "Product",
                render: (lead) => (() => {
                  const pt = (lead.productType || "").trim();
                  const v = (lead.vertical || "").trim();
                  const product = pt && pt.toLowerCase() !== "co-working" ? pt : (v && v.toLowerCase() !== "co-working" ? v : "co-working");
                  return <p className="text-[12px] font-pmedium text-slate-700">{product}</p>;
                })(),
              },
              {
                key: "masterStatus",
                header: "Master Status",
                render: (lead) => (
                  <span className={statusPillClass(lead.status || "Pending")}>
                    {lead.status || "Pending"}
                  </span>
                ),
              },
              {
                key: "hostPanelUserStatus",
                header: "Host Panel User Status",
                render: (lead) => (
                  <span className={statusPillClass(lead.hostPanelStatus || "Pending")}>
                    {lead.hostPanelStatus || "Pending"}
                  </span>
                ),
              },
              {
                key: "receivedDate",
                header: "Received Date",
                render: (lead) => (
                  <p className="text-[12px] font-pmedium text-slate-700">{formatDateLabel(lead.recievedDate || lead.createdAt)}</p>
                ),
              },
            ]}
            actions={(lead) => (
              <button type="button" onClick={() => setSelectedLeadId(lead._id)}
                title="View details" aria-label={`View details for ${lead.fullName}`}
                className="p-1.5 bg-slate-100 text-slate-600 hover:bg-blue-100 hover:text-blue-700 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"><Eye size={15} strokeWidth={2.5} aria-hidden="true" /></button>
            )}
          />

          {/* DETAIL MODAL */}
          {selectedLead && (
            <div className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center z-50 p-3" onClick={() => setSelectedLeadId(null)}>
              <div
                className="bg-white rounded-[2rem] max-w-xl w-full shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200 border border-white/70 max-h-[90vh]"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Header */}
                <div className="p-5 sm:p-6 border-b border-slate-100 bg-blue-50/30 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-full flex items-center justify-center text-[12px] font-pmedium shadow-sm shrink-0 bg-[#2563EB] text-white">
                      {getInitials(selectedLead.fullName)}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base lg:text-lg font-pmedium tracking-tight text-slate-800 truncate">{selectedLead.fullName}</h2>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <span className={statusPillClass(selectedLead.status || "Pending")}>Master: {selectedLead.status || "Pending"}</span>
                        <span className={statusPillClass(selectedLead.hostPanelStatus || "Pending")}>Host: {selectedLead.hostPanelStatus || "Pending"}</span>
                        {(() => {
                          const pt = (selectedLead.productType || "").trim();
                          const v = (selectedLead.vertical || "").trim();
                          const label = pt && pt.toLowerCase() !== "co-working" ? pt : (v && v.toLowerCase() !== "co-working" ? v : "");
                          return label ? (
                            <span className={statusPillClass(label)}>{label}</span>
                          ) : null;
                        })()}
                      </div>
                    </div>
                  </div>
                  <button type="button" onClick={() => setSelectedLeadId(null)} className="w-8 h-8 bg-white border border-slate-200 rounded-xl flex items-center justify-center text-slate-400 shadow-sm hover:text-slate-700 hover:bg-slate-50 transition-colors shrink-0"><X size={16} /></button>
                </div>

                {/* Body */}
                <div className="p-5 sm:p-6 space-y-5 overflow-y-auto bg-white">
                  <div>
                    <h3 className="text-[10px] font-pmedium text-slate-500 uppercase tracking-widest border-b border-slate-100 pb-2 mb-3 flex items-center gap-2">
                      <Users size={14} /> Contact Information
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/60 p-4 rounded-2xl border border-slate-100">
                      <div>
                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1 flex items-center gap-1"><Phone size={10} /> Phone</p>
                        <p className="text-[12px] font-pmedium text-slate-900">{selectedLead.mobileNumber || "Not shared"}</p>
                      </div>
                      <div>
                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1 flex items-center gap-1"><Mail size={10} /> Email</p>
                        <p className="text-[12px] font-pmedium text-slate-900 break-all">{selectedLead.email || "Not shared"}</p>
                      </div>
                      <div>
                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">Received On</p>
                        <p className="text-[12px] font-pmedium text-slate-900">{formatDateLabel(selectedLead.recievedDate || selectedLead.createdAt)}</p>
                      </div>
                      <div>
                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">Received Via</p>
                        <p className="text-[12px] font-pmedium text-slate-900">
                          {(() => {
                            const s = (selectedLead.source || "").toLowerCase();
                            if (s.includes("preview")) return "Website Preview";
                            if (s.includes("hosted") || s.includes("live") || s.includes("wono")) return "Hosted Website";
                            if (s.includes("direct")) return "Direct";
                            return selectedLead.source || (isNomadsScope ? "Nomad" : "Website");
                          })()}
                        </p>
                      </div>
                    </div>
                  </div>

                  {(() => {
                    const norm = (v) => String(v || "").toLowerCase().trim();
                    const vertical = norm(selectedLead.vertical);
                    const product = norm(selectedLead.productType);
                    const nop = norm(selectedLead.noOfPeople);

                    const isRedundant = (val) => {
                      const s = norm(val);
                      return !s || s === vertical || s === product || (vertical && product && s === `${vertical} · ${product}`);
                    };
                    const sameAsNop = (val) => { const s = norm(val); return !s || s === nop; };

                    const pt = (selectedLead.productType || "").trim();
                    const v = (selectedLead.vertical || "").trim();
                    const productLabel = pt && pt.toLowerCase() !== "co-working" ? pt : (v && v.toLowerCase() !== "co-working" ? v : "");

                    const sd = selectedLead.startDate || null;
                    const ed = selectedLead.endDate || null;
                    const dur = selectedLead.stayDuration && !(sd && ed) ? selectedLead.stayDuration : null;
                    const room = !isRedundant(selectedLead.roomType) ? selectedLead.roomType : null;
                    const dorm = !isRedundant(selectedLead.dormType) && norm(selectedLead.dormType) !== norm(selectedLead.roomType) ? selectedLead.dormType : null;
                    const pkg = !isRedundant(selectedLead.packageName) ? selectedLead.packageName : null;
                    const att = !sameAsNop(selectedLead.attendees) ? selectedLead.attendees : null;
                    const inq = !isRedundant(selectedLead.inquiryType) ? selectedLead.inquiryType : null;
                    const slot = selectedLead.timeSlot || null;
                    const endTime = selectedLead.endTime || null;
                    const seating = selectedLead.seating || null;
                    const meetingLength = selectedLead.duration || null;
                    const bud = selectedLead.budget || null;
                    const loc = selectedLead.location || null;

                    const fields = [
                      productLabel && { label: "Product / Service", value: productLabel },
                      selectedLead.noOfPeople && { label: "No. of People", value: selectedLead.noOfPeople },
                      sd && { label: "Start Date", value: formatDateLabel(sd) },
                      ed && { label: "End Date", value: formatDateLabel(ed) },
                      dur && { label: "Stay Duration", value: dur },
                      room && { label: "Room Type", value: room },
                      dorm && { label: "Bed / Dorm Type", value: dorm },
                      pkg && { label: "Package / Plan", value: pkg },
                      att && { label: "Attendees / Team Size", value: att },
                      inq && { label: "Inquiry Type", value: inq },
                      slot && { label: "Preferred Time / Slot", value: endTime ? `${slot} – ${endTime}` : slot },
                      meetingLength && { label: "Duration", value: meetingLength },
                      seating && { label: "Seating", value: seating },
                      bud && { label: "Budget", value: bud },
                      loc && { label: "Location", value: loc },
                    ].filter(Boolean);

                    if (!fields.length) return null;
                    return (
                      <div>
                        <h3 className="text-[10px] font-pmedium text-slate-500 uppercase tracking-widest border-b border-slate-100 pb-2 mb-3 flex items-center gap-2">
                          <Target size={14} /> Booking / Enquiry Details
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/60 p-4 rounded-2xl border border-slate-100">
                          {fields.map(({ label, value }) => (
                            <div key={label}>
                              <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">{label}</p>
                              <p className="text-[12px] font-pmedium text-slate-900">{value}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {selectedLead.message && (
                    <div>
                      <h3 className="text-[10px] font-pmedium text-slate-500 uppercase tracking-widest border-b border-slate-100 pb-2 mb-3 flex items-center gap-2">
                        <FileText size={14} /> Message
                      </h3>
                      <div className="bg-slate-50/60 p-4 rounded-2xl border border-slate-100">
                        <p className="text-[12px] font-pmedium leading-5 text-slate-700">{selectedLead.message}</p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-100 shrink-0 flex gap-2.5">
                  <button type="button" onClick={() => setSelectedLeadId(null)}
                    className="w-full py-2.5 bg-[#2563EB] text-white rounded-xl font-pmedium text-[12px] shadow-sm hover:bg-blue-700 transition-all"
                  >Close</button>
                </div>
              </div>
            </div>
          )}

        </div>
      </PageFrame>
    </div>
  );
}
