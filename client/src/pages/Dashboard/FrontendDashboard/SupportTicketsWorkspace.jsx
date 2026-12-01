import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronDown, Clock3, Eye, X } from "lucide-react";
import { toast } from "sonner";
import PageFrame from "../../../components/Pages/PageFrame";
import DataTable from "../../../components/Tables/DataTable";
import useAxiosPrivate from "../../../hooks/useAxiosPrivate";
import { queryClient } from "../../../main";
import { statusPillClass } from "../../../lib/status-pill";

const transitions = { Open: ["Accepted", "Rejected"], Accepted: ["In Progress", "Rejected"], "In Progress": ["Resolved", "Closed", "Rejected"], Resolved: ["Closed"] };
const formatDate = (value) => value ? new Intl.DateTimeFormat("en-US", { month: "short", day: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : "—";
const pill = (status) => `${statusPillClass(status)} inline-flex items-center gap-1`;
const StatTile = ({ label, value, icon: Icon, tone }) => {
  const tones = {
    slate: { border: "border-l-slate-400", label: "text-slate-500", icon: "bg-slate-50 text-slate-600" },
    amber: { border: "border-l-amber-500", label: "text-amber-600", icon: "bg-amber-50 text-amber-600" },
    blue: { border: "border-l-blue-500", label: "text-blue-600", icon: "bg-blue-50 text-blue-600" },
    emerald: { border: "border-l-emerald-500", label: "text-emerald-600", icon: "bg-emerald-50 text-emerald-600" },
  }[tone];
  return <div className={`flex items-center justify-between rounded-[2rem] border border-slate-100 border-l-4 bg-white p-5 shadow-sm transition-all hover:shadow-md ${tones.border}`}><div className="min-w-0"><p className={`mb-1 text-[10px] font-pmedium uppercase tracking-widest ${tones.label}`}>{label}</p><p className="truncate text-[15px] font-pmedium text-slate-900">{value}</p></div><div className={`shrink-0 rounded-2xl p-2 ${tones.icon}`}><Icon size={16} /></div></div>;
};

const SupportTicketsWorkspace = () => {
  const axios = useAxiosPrivate();
  const [panel, setPanel] = useState("host");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("All");
  const [selected, setSelected] = useState(null);
  const [pendingAction, setPendingAction] = useState(null);
  const [resolutionMessage, setResolutionMessage] = useState("");
  const queryKey = panel === "host" ? "host-support-tickets" : "partner-support-tickets";
  const pageTitle = panel === "host" ? "Host Support Tickets" : "Partner Support Tickets";
  const pageDescription = panel === "host"
    ? "Monitor and manage support tickets raised by host companies."
    : "Monitor and resolve support tickets raised from Partners Panel.";
  const endpoint = panel === "host" ? "/api/tickets/host-support-tickets" : "/api/onboarded-partners/support-tickets";
  const { data = [], isPending } = useQuery({
    queryKey: [queryKey],
    queryFn: async () => {
      const response = await axios.get(endpoint);
      return Array.isArray(response.data?.data) ? response.data.data : [];
    },
  });
  const rows = useMemo(() => data.map((item) => ({
    id: item._id,
    ticketId: item.ticketId || "—",
    title: item.title || "—",
    description: item.description || "",
    name: panel === "host"
      ? item.requestedByName || item.requestedBy?.name || item.requestedBy?.email || "—"
      : item.partnerName || "—",
    email: panel === "host" ? item.requestedByEmail || item.requestedBy?.email || "" : item.partnerEmail || "",
    company: item.companyName || item.company?.companyName || "—",
    service: panel === "partner" ? item.service || "General" : item.workspaceName || item.workspace?.workspaceName || "—",
    status: item.status || "Open",
    createdAt: item.requestedAt || item.createdAt,
    resolutionMessage: item.resolutionMessage || "",
    attachments: item.attachments || item.images || (item.image?.url ? [item.image] : []),
  })), [data, panel]);
  const filtered = useMemo(() => rows.filter((row) => {
    if (status !== "All" && row.status !== status) return false;
    const q = search.trim().toLowerCase();
    return !q || [row.ticketId, row.title, row.name, row.email, row.company, row.status].some((value) => String(value).toLowerCase().includes(q));
  }), [rows, search, status]);
  const counts = useMemo(() => ({
    total: rows.length,
    raised: rows.filter((row) => row.status === "Open").length,
    active: rows.filter((row) => ["Accepted", "In Progress"].includes(row.status)).length,
    resolved: rows.filter((row) => ["Resolved", "Pending", "Closed"].includes(row.status)).length,
  }), [rows]);
  const updateStatus = useMutation({
    mutationFn: async ({ row, nextStatus, resolutionMessage }) => {
      const url = panel === "host" ? `/api/tickets/support-tickets/${row.id}/status` : `/api/onboarded-partners/support-tickets/${row.id}`;
      return (await axios.patch(url, { status: panel === "host" && nextStatus === "Resolved" ? "Pending" : nextStatus, resolutionMessage })).data;
    },
    onSuccess: () => { toast.success("Ticket status updated."); queryClient.invalidateQueries({ queryKey: [queryKey] }); },
    onError: (error) => toast.error(error?.response?.data?.message || "Could not update ticket status."),
  });
  const changeStatus = async (row, nextStatus) => {
    setResolutionMessage("");
    setPendingAction({ row, nextStatus });
  };
  const confirmStatusChange = () => {
    if (!pendingAction) return;
    if (pendingAction.nextStatus === "Resolved" && !resolutionMessage.trim()) {
      toast.error("Resolution message is required.");
      return;
    }
    updateStatus.mutate({ ...pendingAction, resolutionMessage: resolutionMessage.trim() });
    setPendingAction(null);
    setResolutionMessage("");
  };
  const columns = [
    { key: "ticket", header: "Ticket ID", render: (row) => row.ticketId },
    { key: "issue", header: "Issue", nowrap: false, minWidth: 230, render: (row) => <div><p className="max-w-[250px] truncate text-slate-900">{row.title}</p><p className="mt-1 max-w-[250px] truncate text-[10px] text-slate-400">{row.description}</p></div> },
    { key: "requester", header: panel === "host" ? "Host" : "Partner", render: (row) => <div><p className="text-slate-800">{row.name}</p><p className="mt-1 text-[10px] text-slate-400">{row.email}</p></div> },
    { key: "context", header: panel === "host" ? "Company / Workspace" : "Company / Service", render: (row) => <div><p>{row.company}</p><p className="mt-1 text-[10px] text-slate-400">{row.service}</p></div> },
    { key: "date", header: "Raised On", render: (row) => formatDate(row.createdAt) },
    { key: "status", header: "Status", align: "center", render: (row) => {
      const options = transitions[row.status] || [];
      return <div className="group/status relative inline-block"><button type="button" className={pill(row.status)}>{row.status}{options.length ? <ChevronDown size={10} /> : null}</button>{options.length ? <div className="invisible absolute left-1/2 top-full z-30 mt-1 min-w-[145px] -translate-x-1/2 rounded-xl border border-slate-200 bg-white py-1 opacity-0 shadow-xl group-hover/status:visible group-hover/status:opacity-100">{options.map((item) => <button key={item} type="button" onClick={() => void changeStatus(row, item)} className="w-full px-3 py-2 text-left text-[11px] text-slate-700 hover:bg-slate-50">{item}</button>)}</div> : null}</div>;
    } },
  ];
  return <div className="min-h-full p-2 font-sans text-[12px] text-[#0F172A] lg:p-2.5"><PageFrame><div className="flex flex-col gap-4">
    <div className="mb-1 flex flex-col gap-1.5"><h2 className="text-title font-pmedium uppercase text-primary">{pageTitle}</h2><p className="text-xs font-pmedium text-slate-500">{pageDescription}</p></div>
    <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-100 bg-white p-1 shadow-sm">
      {[["host", "Host Support Tickets"], ["partner", "Partner Support Tickets"]].map(([key, label]) => <button key={key} type="button" onClick={() => { setPanel(key); setSearch(""); setStatus("All"); }} className={`flex-1 rounded-xl px-4 py-2 text-[10px] font-pmedium uppercase tracking-widest ${panel === key ? "bg-[#2563EB] text-white shadow-sm" : "text-slate-500 hover:bg-slate-50"}`}>{label}</button>)}
    </div>
    <div className="grid shrink-0 grid-cols-2 gap-3 md:grid-cols-4">
      <StatTile label="Total Tickets" value={counts.total} icon={AlertCircle} tone="slate" />
      <StatTile label="Open" value={counts.raised} icon={AlertTriangle} tone="amber" />
      <StatTile label="In Progress" value={counts.active} icon={Clock3} tone="blue" />
      <StatTile label="Resolved" value={counts.resolved} icon={CheckCircle2} tone="emerald" />
    </div>
    <DataTable columns={columns} rows={filtered} rowKey={(row) => row.id} loading={isPending} minWidth={1150} searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search support tickets..."
      filters={<select value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[11px] font-pmedium text-slate-600 outline-none">{["All", "Open", "Accepted", "In Progress", "Resolved", "Pending", "Closed", "Rejected"].map((item) => <option key={item}>{item}</option>)}</select>}
      actions={(row) => <button type="button" onClick={() => setSelected(row)} className="rounded-lg bg-slate-100 p-1.5 text-slate-600 hover:bg-blue-100 hover:text-blue-700"><Eye size={15} /></button>} />
  </div></PageFrame>
  {selected ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm" onClick={() => setSelected(null)}><div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[2rem] bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}><div className="flex items-start justify-between border-b border-slate-100 bg-blue-50/40 p-5"><div><span className={pill(selected.status)}>{selected.status}</span><h3 className="mt-2 text-lg font-pmedium text-slate-800">{selected.title}</h3><p className="mt-1 text-[10px] text-slate-500">{selected.ticketId}</p></div><button type="button" onClick={() => setSelected(null)} className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500"><X size={16} /></button></div><div className="space-y-4 p-5"><div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 p-4 text-xs"><div><p className="text-[9px] uppercase text-slate-400">Requester</p><p className="mt-1 text-slate-800">{selected.name}</p></div><div><p className="text-[9px] uppercase text-slate-400">Company</p><p className="mt-1 text-slate-800">{selected.company}</p></div></div><div><p className="text-[9px] uppercase text-slate-400">Description</p><p className="mt-2 whitespace-pre-wrap rounded-2xl bg-slate-50 p-4 text-xs leading-6 text-slate-700">{selected.description}</p></div>{selected.resolutionMessage ? <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4"><p className="text-[9px] uppercase text-emerald-700">Resolution</p><p className="mt-2 text-xs text-slate-700">{selected.resolutionMessage}</p></div> : null}</div></div></div> : null}
  {pendingAction ? <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm" onClick={() => setPendingAction(null)}><div className="w-full max-w-md overflow-hidden rounded-[2rem] bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}><div className="p-6"><h3 className="text-lg font-pmedium text-slate-900">{pendingAction.nextStatus === "Resolved" ? "Resolve support ticket" : `Mark as ${pendingAction.nextStatus}?`}</h3><p className="mt-2 text-sm font-pmedium leading-6 text-slate-600">Update {pendingAction.row.ticketId} to {pendingAction.nextStatus}.</p>{pendingAction.nextStatus === "Resolved" ? <textarea autoFocus rows={4} value={resolutionMessage} onChange={(event) => setResolutionMessage(event.target.value)} placeholder="Explain the resolution for the user..." className="mt-4 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm font-pmedium text-slate-900 outline-none focus:border-[#2563EB] focus:bg-white focus:ring-4 focus:ring-blue-500/10" /> : null}</div><div className="flex justify-end gap-3 px-6 pb-6"><button type="button" onClick={() => setPendingAction(null)} className="rounded-xl bg-slate-100 px-5 py-2.5 text-xs font-pmedium text-slate-700">Cancel</button><button type="button" onClick={confirmStatusChange} className="rounded-xl bg-[#2563EB] px-5 py-2.5 text-xs font-pmedium text-white hover:bg-blue-700">{pendingAction.nextStatus === "Resolved" ? "Resolve Ticket" : "Update Status"}</button></div></div></div> : null}
  </div>;
};

export default SupportTicketsWorkspace;
