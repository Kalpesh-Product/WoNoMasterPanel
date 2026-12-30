import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, ChevronDown, Clock3, Eye, FileText, Headphones, Search, X } from "lucide-react";
import { toast } from "sonner";
import PageFrame from "../../../components/Pages/PageFrame";
import useAxiosPrivate from "../../../hooks/useAxiosPrivate";
import { queryClient } from "../../../main";

const statuses = ["All", "Open", "Accepted", "In Progress", "Resolved", "Closed", "Rejected"];
const nextStatuses = { Open: ["Accepted", "Rejected"], Accepted: ["In Progress", "Rejected"], "In Progress": ["Resolved", "Rejected"], Resolved: ["Closed"] };
const statusClass = {
  Open: "border-blue-200 bg-blue-50 text-blue-700", Accepted: "border-violet-200 bg-violet-50 text-violet-700",
  "In Progress": "border-amber-200 bg-amber-50 text-amber-700", Resolved: "border-emerald-200 bg-emerald-50 text-emerald-700",
  Closed: "border-slate-200 bg-slate-100 text-slate-600", Rejected: "border-rose-200 bg-rose-50 text-rose-700",
};
const pill = (status) => `inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-wider ${statusClass[status] || statusClass.Closed}`;
const formatDate = (value) => value ? new Intl.DateTimeFormat("en-US", { month: "short", day: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : "—";
const isImage = (file) => file?.mimeType?.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file?.name || "");

const PartnerSupportTickets = ({ embedded = false }) => {
  const axios = useAxiosPrivate();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [selected, setSelected] = useState(null);
  const [dropdown, setDropdown] = useState(null);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const close = (event) => { if (dropdownRef.current && !dropdownRef.current.contains(event.target)) setDropdown(null); };
    document.addEventListener("mousedown", close); return () => document.removeEventListener("mousedown", close);
  }, []);

  const { data = [], isPending, isError } = useQuery({
    queryKey: ["partner-support-tickets"],
    queryFn: async () => { const response = await axios.get("/api/onboarded-partners/support-tickets"); return Array.isArray(response.data?.data) ? response.data.data : []; },
  });
  const update = useMutation({
    mutationFn: async ({ id, status, resolutionMessage }) => (await axios.patch(`/api/onboarded-partners/support-tickets/${id}`, { status, resolutionMessage })).data,
    onSuccess: (response) => {
      toast.success(response?.message || "Ticket updated."); queryClient.invalidateQueries({ queryKey: ["partner-support-tickets"] });
      if (selected?._id === response?.data?._id) setSelected(response.data);
    },
    onError: (error) => toast.error(error?.response?.data?.message || "Could not update the ticket."),
  });

  const filtered = useMemo(() => data.filter((ticket) => {
    if (filter !== "All" && ticket.status !== filter) return false;
    const value = search.trim().toLowerCase();
    return !value || [ticket.ticketId, ticket.title, ticket.partnerName, ticket.partnerEmail, ticket.companyName, ticket.service, ticket.status].some((item) => String(item || "").toLowerCase().includes(value));
  }), [data, filter, search]);
  const counts = useMemo(() => ({ total: data.length, open: data.filter((item) => item.status === "Open").length, progress: data.filter((item) => ["Accepted", "In Progress"].includes(item.status)).length, resolved: data.filter((item) => ["Resolved", "Closed"].includes(item.status)).length }), [data]);

  const changeStatus = (ticket, status) => {
    setDropdown(null);
    let resolutionMessage;
    if (status === "Resolved") {
      resolutionMessage = window.prompt("Enter the resolution message that the partner will see:")?.trim();
      if (!resolutionMessage) return toast.error("Resolution message is required.");
    }
    update.mutate({ id: ticket._id, status, resolutionMessage });
  };

  if (isPending) return <div className="p-5 text-xs font-pmedium text-slate-500">Loading partner support tickets...</div>;
  if (isError) return <div className="p-5 text-xs font-pmedium text-rose-600">Failed to load partner support tickets.</div>;

  return <div className="min-h-full p-2 text-[#0F172A] lg:p-2.5"><PageFrame><div className="flex flex-col gap-4">
    {!embedded ? <div><h2 className="text-title font-pmedium uppercase text-primary">Partner Support Tickets</h2><p className="mt-1 text-xs font-pmedium text-slate-500">Monitor and resolve issues raised from Partners Panel.</p></div> : null}
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[
      ["Total Tickets", counts.total, AlertCircle, "border-l-slate-400", "bg-slate-50 text-slate-600"],
      ["Open", counts.open, Headphones, "border-l-blue-500", "bg-blue-50 text-blue-600"],
      ["In Progress", counts.progress, Clock3, "border-l-amber-500", "bg-amber-50 text-amber-600"],
      ["Resolved", counts.resolved, CheckCircle2, "border-l-emerald-500", "bg-emerald-50 text-emerald-600"],
    ].map(([label, value, Icon, border, color]) => <div key={label} className={`flex items-center justify-between rounded-[2rem] border border-l-4 border-slate-100 ${border} bg-white p-5 shadow-sm`}><div><p className="text-[10px] font-pmedium uppercase tracking-widest text-slate-400">{label}</p><p className="mt-1 text-[15px] font-pmedium text-slate-900">{value}</p></div><span className={`rounded-2xl p-2 ${color}`}><Icon size={16} /></span></div>)}</div>
    <div className="overflow-hidden rounded-[1.5rem] border border-slate-100 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between"><div className="relative w-full max-w-md"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tickets, partners or services..." className="h-10 w-full rounded-xl border border-slate-200 pl-9 pr-3 text-xs outline-none focus:border-blue-400" /></div><div className="flex gap-1.5 overflow-x-auto">{statuses.map((status) => <button key={status} onClick={() => setFilter(status)} className={`whitespace-nowrap rounded-lg px-3 py-2 text-[9px] font-pmedium uppercase tracking-wider ${filter === status ? "bg-[#2563EB] text-white" : "bg-slate-50 text-slate-500 hover:bg-slate-100"}`}>{status}</button>)}</div></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left"><thead className="bg-[#F8FAFC]"><tr>{["Ticket ID", "Issue", "Partner", "Company / Service", "Raised On", "Status", "Action"].map((heading) => <th key={heading} className="whitespace-nowrap px-5 py-3 text-[10px] font-pmedium uppercase tracking-widest text-slate-500">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{filtered.length ? filtered.map((ticket) => { const available = nextStatuses[ticket.status] || []; const open = dropdown === ticket._id; return <tr key={ticket._id} className="hover:bg-slate-50/60"><td className="whitespace-nowrap px-5 py-4 text-xs font-pmedium text-slate-600">{ticket.ticketId}</td><td className="px-5 py-4"><p className="max-w-[220px] truncate text-[13px] font-pmedium text-slate-900">{ticket.title}</p><p className="mt-1 max-w-[220px] truncate text-[11px] text-slate-500">{ticket.description}</p></td><td className="whitespace-nowrap px-5 py-4"><p className="text-xs font-pmedium text-slate-800">{ticket.partnerName}</p><p className="mt-1 text-[10px] text-slate-500">{ticket.partnerEmail}</p></td><td className="whitespace-nowrap px-5 py-4"><p className="text-xs font-pmedium text-slate-700">{ticket.companyName || "—"}</p><p className="mt-1 text-[10px] text-slate-500">{ticket.service || "General"}</p></td><td className="whitespace-nowrap px-5 py-4 text-xs font-pmedium text-slate-600">{formatDate(ticket.createdAt)}</td><td className="relative whitespace-nowrap px-5 py-4" ref={open ? dropdownRef : undefined}><button disabled={!available.length || update.isPending} onClick={() => setDropdown(open ? null : ticket._id)} className={pill(ticket.status)}>{ticket.status}{available.length ? <ChevronDown size={10} /> : null}</button>{open ? <div className="absolute left-5 top-12 z-30 min-w-[145px] rounded-xl border border-slate-200 bg-white py-1 shadow-xl">{available.map((status) => <button key={status} onClick={() => changeStatus(ticket, status)} className="w-full px-3 py-2 text-left text-[11px] font-pmedium text-slate-700 hover:bg-slate-50">{status}</button>)}</div> : null}</td><td className="px-5 py-4"><button onClick={() => setSelected(ticket)} className="rounded-lg bg-slate-100 p-2 text-slate-600 hover:bg-blue-100 hover:text-blue-700" aria-label="View ticket"><Eye size={15} /></button></td></tr>; }) : <tr><td colSpan={7} className="px-5 py-16 text-center text-xs font-pmedium text-slate-400">No partner support tickets found.</td></tr>}</tbody></table></div>
    </div>
  </div></PageFrame>
  {selected ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm" onClick={() => setSelected(null)}><div onClick={(event) => event.stopPropagation()} className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[2rem] bg-white shadow-2xl"><div className="flex items-start justify-between border-b border-slate-100 bg-blue-50/40 p-5"><div><span className={pill(selected.status)}>{selected.status}</span><h2 className="mt-2 text-lg font-pmedium text-slate-800">{selected.title}</h2><p className="mt-1 text-[10px] font-pmedium text-slate-500">{selected.ticketId} · {formatDate(selected.createdAt)}</p></div><button onClick={() => setSelected(null)} className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500"><X size={16} /></button></div><div className="space-y-5 p-5"><div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-100 bg-slate-50 p-4 text-xs"><div><p className="text-[9px] uppercase tracking-widest text-slate-400">Partner</p><p className="mt-1 font-pmedium text-slate-800">{selected.partnerName}</p></div><div><p className="text-[9px] uppercase tracking-widest text-slate-400">Email</p><p className="mt-1 font-pmedium text-slate-800">{selected.partnerEmail}</p></div><div><p className="text-[9px] uppercase tracking-widest text-slate-400">Company</p><p className="mt-1 font-pmedium text-slate-800">{selected.companyName || "—"}</p></div><div><p className="text-[9px] uppercase tracking-widest text-slate-400">Service</p><p className="mt-1 font-pmedium text-slate-800">{selected.service || "General"}</p></div></div><section><p className="text-[9px] font-pmedium uppercase tracking-widest text-slate-400">Description</p><p className="mt-2 whitespace-pre-wrap rounded-2xl bg-slate-50 p-4 text-xs leading-6 text-slate-700">{selected.description}</p></section>{selected.pageUrl ? <section><p className="text-[9px] font-pmedium uppercase tracking-widest text-slate-400">Page URL</p><p className="mt-2 break-all text-xs text-blue-600">{selected.pageUrl}</p></section> : null}{selected.attachments?.length ? <section><p className="text-[9px] font-pmedium uppercase tracking-widest text-slate-400">Attachments</p><div className="mt-2 grid grid-cols-2 gap-2">{selected.attachments.map((file) => <a key={file.id} href={file.url} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">{isImage(file) ? <img src={file.url} alt={file.name} className="h-28 w-full object-cover" /> : <span className="flex h-28 items-center justify-center text-slate-400"><FileText size={28} /></span>}<span className="block truncate p-2 text-[10px] text-slate-600">{file.name}</span></a>)}</div></section> : null}{selected.resolutionMessage ? <section className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4"><p className="text-[9px] font-pmedium uppercase tracking-widest text-emerald-700">Resolution</p><p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-slate-700">{selected.resolutionMessage}</p></section> : null}</div></div></div> : null}
  </div>;
};

export default PartnerSupportTickets;
