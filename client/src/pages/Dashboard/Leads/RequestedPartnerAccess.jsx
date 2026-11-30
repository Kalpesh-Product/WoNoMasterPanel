import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Ban,
  Check,
  CheckCircle2,
  Clock3,
  Eye,
  FileText,
  Mail,
  Search,
  X,
} from "lucide-react";
import PageFrame from "../../../components/Pages/PageFrame";
import useAxiosPrivate from "../../../hooks/useAxiosPrivate";

const SERVICE_LABELS = {
  visaPartner: "Visa Support Partner",
  companySetupPartner: "Company Setup Services Partner",
  activationSupportPartner: "Activation Support Partner",
  consultationSupportPartner: "Consultation Support Partner",
  workationPartner: "Workation Support Partner",
};

const STATUS_TABS = [
  { key: "all", label: "All Requests" },
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

const STATUS_TONES = {
  pending: "border-amber-200 bg-amber-50 text-amber-700",
  approved: "border-emerald-200 bg-emerald-50 text-emerald-700",
  rejected: "border-rose-200 bg-rose-50 text-rose-700",
};

const fieldClass =
  "w-full rounded-lg border border-slate-200/60 bg-white px-3.5 py-2.5 text-[12px] font-pmedium text-[#0F172A] outline-none transition-all placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20";

const formatDate = (value) => {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
};

const normalize = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const getInitials = (value) =>
  String(value || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "P";

const listValue = (value) => (Array.isArray(value) && value.length ? value.join(", ") : "--");

const RequestStatTile = ({ label, value, icon: Icon, tone }) => {
  const tones = {
    slate: { border: "border-l-slate-400", label: "text-slate-500", icon: "bg-slate-50 text-slate-600" },
    amber: { border: "border-l-amber-500", label: "text-amber-600", icon: "bg-amber-50 text-amber-600" },
    emerald: { border: "border-l-emerald-500", label: "text-emerald-600", icon: "bg-emerald-50 text-emerald-600" },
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

const DetailRow = ({ label, value }) => (
  <div className="grid grid-cols-1 gap-1 border-b border-slate-100 py-2.5 sm:grid-cols-[170px_1fr]">
    <p className="text-[11px] font-pmedium uppercase tracking-wider text-slate-500">{label}</p>
    <p className="break-words text-[13px] font-pmedium text-slate-800">{value || "--"}</p>
  </div>
);

const RequestDetailsModal = ({ request, isSaving, onClose, onReview }) => {
  const [rejectionReason, setRejectionReason] = useState("");

  const handleReview = (status) => {
    if (status === "rejected" && !rejectionReason.trim()) {
      toast.error("Add a reason before rejecting the request.");
      return;
    }
    onReview(request, status, rejectionReason.trim());
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-start justify-center overflow-y-auto bg-[#0F172A]/45 p-4 backdrop-blur-sm">
      <div className="my-4 w-full max-w-2xl rounded-[1.75rem] border border-white/70 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-blue-50/30 p-5">
          <div>
            <p className="text-[10px] font-pmedium uppercase tracking-[0.2em] text-[#2563EB]">Requested partner access</p>
            <h2 className="mt-1 text-lg font-pmedium text-slate-900">{request.partnerName || request.partnerEmail}</h2>
            <p className="mt-1 text-[12px] font-pmedium text-slate-500">{SERVICE_LABELS[request.service] || request.service}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white p-2 text-slate-400 hover:text-slate-700">
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto px-5 py-3">
          <DetailRow label="Partner email" value={request.partnerEmail} />
          <DetailRow label="Requested service" value={SERVICE_LABELS[request.service] || request.service} />
          <DetailRow label="Company name" value={request.companyName} />
          <DetailRow label="Country of origin" value={request.countryOfOrigin} />
          <DetailRow label="State / City" value={[request.state, request.city].filter(Boolean).join(", ")} />
          <DetailRow label="Address" value={request.address} />
          <DetailRow label="Website" value={request.website} />
          <DetailRow label="Services offered" value={listValue(request.servicesOffered)} />
          <DetailRow label="Countries of expertise" value={listValue(request.marketsServed)} />
          <DetailRow label="Requested at" value={formatDate(request.requestedAt)} />
          {request.rejectionReason ? <DetailRow label="Rejection reason" value={request.rejectionReason} /> : null}
        </div>

        <div className="space-y-3 border-t border-slate-100 bg-slate-50 p-5">
          {request.status === "pending" ? (
            <>
              <textarea
                value={rejectionReason}
                onChange={(event) => setRejectionReason(event.target.value)}
                placeholder="Reason for rejection (required if rejecting)"
                rows={2}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] font-pmedium text-slate-700 outline-none focus:border-[#2563EB]"
              />
              <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => handleReview("rejected")}
                  disabled={isSaving}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-5 py-2.5 text-[12px] font-pmedium text-rose-600 hover:bg-rose-50 disabled:opacity-60"
                >
                  <Ban size={14} /> Reject
                </button>
                <button
                  type="button"
                  onClick={() => handleReview("approved")}
                  disabled={isSaving}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-[12px] font-pmedium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  <Check size={14} /> {isSaving ? "Saving…" : "Approve & activate"}
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-[12px] font-pmedium text-slate-500">This request is already {request.status}.</p>
              <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-[12px] font-pmedium text-slate-600 hover:bg-slate-100">
                Close
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const RequestedPartnerAccess = ({ embedded = false }) => {
  const axiosPrivate = useAxiosPrivate();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selected, setSelected] = useState(null);

  const { data: requests = [], isPending, isError } = useQuery({
    queryKey: ["partnerServiceAccessRequests"],
    queryFn: async () => {
      const response = await axiosPrivate.get("/api/onboarded-partners/service-access-requests");
      return response?.data?.data || [];
    },
  });

  const reviewMutation = useMutation({
    mutationFn: async ({ id, status, rejectionReason }) => {
      const response = await axiosPrivate.patch(`/api/onboarded-partners/service-access-requests/${id}`, {
        status,
        rejectionReason,
        reviewedBy: "Master Panel",
      });
      return response?.data;
    },
    onSuccess: (data) => {
      toast.success(data?.message || "Request updated.");
      queryClient.invalidateQueries({ queryKey: ["partnerServiceAccessRequests"] });
      queryClient.invalidateQueries({ queryKey: ["onboardedPartners"] });
      setSelected(null);
    },
    onError: (error) => {
      toast.error(error?.response?.data?.message || "Could not update this request.");
    },
  });

  const counts = useMemo(
    () => ({
      all: requests.length,
      pending: requests.filter((request) => request.status === "pending").length,
      approved: requests.filter((request) => request.status === "approved").length,
      rejected: requests.filter((request) => request.status === "rejected").length,
    }),
    [requests],
  );

  const visibleRequests = useMemo(() => {
    const query = normalize(searchQuery);
    return requests.filter((request) => {
      if (statusFilter !== "all" && request.status !== statusFilter) return false;
      if (!query) return true;
      return [
        request.partnerName,
        request.partnerEmail,
        request.companyName,
        SERVICE_LABELS[request.service] || request.service,
      ]
        .filter(Boolean)
        .some((value) => normalize(value).includes(query));
    });
  }, [requests, searchQuery, statusFilter]);

  return (
    <PageFrame embedded={embedded}>
      <div className="flex flex-col gap-4 font-sans text-slate-700">
        {!embedded ? (
          <div className="mb-1 flex flex-col gap-1.5">
            <h2 className="text-title font-pmedium uppercase text-primary">Requested Services</h2>
            <p className="text-xs font-pmedium text-slate-500">
              Partner service access requests — approve to activate the service, or reject with a reason.
            </p>
          </div>
        ) : null}

        <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <RequestStatTile label="All Requests" value={counts.all} icon={FileText} tone="slate" />
          <RequestStatTile label="Pending" value={counts.pending} icon={Clock3} tone="amber" />
          <RequestStatTile label="Approved" value={counts.approved} icon={CheckCircle2} tone="emerald" />
          <RequestStatTile label="Rejected" value={counts.rejected} icon={Ban} tone="rose" />
        </div>

        <div className="flex min-h-[500px] flex-col overflow-hidden rounded-2xl border border-slate-100 bg-white/80 shadow-sm backdrop-blur-md">
          <div className="flex flex-col gap-3 border-b border-slate-100/60 bg-slate-50/50 p-3 sm:flex-row sm:items-center sm:p-4">
            <div className="relative min-w-[180px] flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
              <input
                type="text"
                placeholder="Search partner, email or company..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                className="w-full rounded-lg border border-slate-200/60 bg-white py-2.5 pl-9 pr-4 text-[12px] font-pmedium text-[#0F172A] outline-none transition-all placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </div>
            <div className="w-full sm:w-48">
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className={fieldClass}
                aria-label="Filter by status"
              >
                {STATUS_TABS.map((tab) => (
                  <option key={tab.key} value={tab.key}>
                    {tab.label}
                  </option>
                ))}
              </select>
            </div>
            <span className="whitespace-nowrap text-[10px] font-pmedium text-slate-400">
              {visibleRequests.length} of {requests.length}
            </span>
          </div>

          <div className="flex-1 overflow-x-auto">
            <table className="w-full min-w-[900px] text-left">
              <thead className="border-b border-slate-100/60 bg-slate-50/50 text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
                <tr>
                  <th className="px-5 py-4">Partner</th>
                  <th className="px-5 py-4">Requested Service</th>
                  <th className="px-5 py-4">Company</th>
                  <th className="px-5 py-4">Submitted</th>
                  <th className="px-5 py-4 text-center">Status</th>
                  <th className="px-5 py-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/60">
                {!isPending && visibleRequests.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-16 text-center text-[12px] font-pmedium text-slate-400">
                      {isError ? "Could not load partner access requests." : "No requests found for this filter."}
                    </td>
                  </tr>
                ) : null}
                {isPending ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-16 text-center text-[12px] font-pmedium text-slate-400">Loading requests…</td>
                  </tr>
                ) : null}
                {!isPending
                  ? visibleRequests.map((request) => (
                      <tr key={request._id} className="transition-colors hover:bg-slate-50/50">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-[10px] font-pmedium text-white shadow-sm">
                              {getInitials(request.partnerName || request.partnerEmail)}
                            </div>
                            <div className="min-w-0">
                              <p className="max-w-[180px] truncate text-[12px] font-pmedium text-slate-900">
                                {request.partnerName || "--"}
                              </p>
                              <p className="mt-0.5 flex max-w-[180px] items-center gap-1 truncate text-[10px] font-pmedium text-slate-400">
                                <Mail size={10} className="shrink-0" /> {request.partnerEmail}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-4 text-[12px] font-pmedium text-slate-700">
                          {SERVICE_LABELS[request.service] || request.service}
                        </td>
                        <td className="px-5 py-4 text-[12px] font-pmedium text-slate-700">{request.companyName || "--"}</td>
                        <td className="px-5 py-4 text-[11px] font-pmedium text-slate-500">{formatDate(request.requestedAt)}</td>
                        <td className="px-5 py-4 text-center">
                          <span
                            className={`inline-flex rounded-full border px-3 py-1 text-[10px] font-pmedium uppercase tracking-wider ${
                              STATUS_TONES[request.status] || STATUS_TONES.pending
                            }`}
                          >
                            {request.status}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-center">
                          <button
                            type="button"
                            onClick={() => setSelected(request)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-pmedium text-slate-600 transition-all hover:border-[#2563EB] hover:text-[#2563EB]"
                          >
                            <Eye size={13} /> View
                          </button>
                        </td>
                      </tr>
                    ))
                  : null}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {selected ? (
        <RequestDetailsModal
          key={selected._id}
          request={selected}
          isSaving={reviewMutation.isPending}
          onClose={() => setSelected(null)}
          onReview={(request, status, rejectionReason) => reviewMutation.mutate({ id: request._id, status, rejectionReason })}
        />
      ) : null}
    </PageFrame>
  );
};

export default RequestedPartnerAccess;
