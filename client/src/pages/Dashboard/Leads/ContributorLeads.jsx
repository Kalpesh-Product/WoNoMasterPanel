import React, { useEffect, useMemo, useState } from "react";
import { NavLink, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Calendar,
  Clock,
  Eye,
  Mail,
  Phone,
  Power,
  Target,
  UserRoundCheck,
  Users,
  X,
} from "lucide-react";
import PageFrame from "../../../components/Pages/PageFrame";
import useAxiosPrivate from "../../../hooks/useAxiosPrivate";
import { ValueAddsLeadsTableSkeleton } from "../../../components/ui/Skeleton";
import DataTable from "../../../components/Tables/DataTable";

const CONTRIBUTOR_TABS = [
  {
    slug: "bloggers",
    label: "Bloggers",
    singular: "Blogger",
    contributionLabel: "Become a Blogger",
    roleFlag: "isBlogger",
    matchers: ["become a blogger", "blogger", "become a nomad blog & news writer"],
  },
  {
    slug: "news-writers",
    label: "News Writers",
    singular: "News Writer",
    contributionLabel: "Become A News Writer",
    roleFlag: "isNewsWriter",
    matchers: ["become a news writer", "news writer", "become a nomad blog & news writer"],
  },
  {
    slug: "events-contributors",
    label: "Events Contributors",
    singular: "Event Contributor",
    contributionLabel: "Contribute To Events",
    roleFlag: "isEventWriter",
    matchers: ["contribute to events", "event writer", "events", "become a content creator", "become a content contributor"],
  },
  {
    slug: "places-contributors",
    label: "Places Contributors",
    singular: "Place Contributor",
    contributionLabel: "Contribute To Places",
    roleFlag: "isPlaceWriter",
    matchers: ["contribute to places", "place writer", "places", "become a content creator", "become a content contributor"],
  },
];

const DEFAULT_TAB = CONTRIBUTOR_TABS[0];
const TAB_BY_SLUG = CONTRIBUTOR_TABS.reduce(
  (acc, tab) => ({ ...acc, [tab.slug]: tab }),
  {},
);

const formatDateLabel = (value) => {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
};

const normalize = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const getName = (row) => row.fullName || row.name || "--";
const getEmail = (row) => row.email || "--";
const getPhone = (row) => {
  const number = row.contactNumber || row.mobileNumber || "";
  const code = row.contactCode || "";
  return [code, number].filter(Boolean).join(" ") || "--";
};

const getInitials = (value) =>
  String(value || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "CL";

const getContributionTypes = (row) => {
  if (Array.isArray(row.contributionType)) return row.contributionType;
  if (Array.isArray(row.contributionTypes)) return row.contributionTypes;
  return String(row.contributionType || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
};

const matchesContributorTab = (row, tab) => {
  const contributionTypes = getContributionTypes(row);
  if (!contributionTypes.length) return row?.[tab.roleFlag] === true;
  const typeText = normalize(contributionTypes.join(" "));
  return tab.matchers.some((matcher) => typeText.includes(matcher));
};

const LinkedInLink = ({ url, className = "" }) => {
  const value = String(url || "").trim();
  // Leads type this by hand, so only link real addresses ("NA", "none" stay text).
  if (!/^(https?:\/\/)?[^\s/:@]+\.[^\s/:@]+(\/\S*)?$/i.test(value)) return value || "--";
  return (
    <a
      href={/^https?:\/\//i.test(value) ? value : `https://${value}`}
      target="_blank"
      rel="noopener noreferrer"
      className={`text-blue-600 underline hover:text-blue-800 ${className}`}
    >
      {value}
    </a>
  );
};

const StatTile = ({ label, value, icon: Icon, tone }) => {
  const tones = {
    slate: {
      border: "border-l-slate-400",
      label: "text-slate-500",
      icon: "bg-slate-50 text-slate-600",
    },
    amber: {
      border: "border-l-amber-500",
      label: "text-amber-600",
      icon: "bg-amber-50 text-amber-600",
    },
    emerald: {
      border: "border-l-emerald-500",
      label: "text-emerald-600",
      icon: "bg-emerald-50 text-emerald-600",
    },
  }[tone];

  return (
    <div
      className={`flex items-center justify-between rounded-[2rem] border border-slate-100 border-l-4 bg-white p-5 shadow-sm ${tones.border}`}
    >
      <div className="min-w-0">
        <p className={`mb-1 text-[10px] font-pmedium uppercase tracking-widest ${tones.label}`}>
          {label}
        </p>
        <p className="text-[15px] font-pmedium text-slate-900">{value}</p>
      </div>
      <div className={`shrink-0 rounded-2xl p-2 ${tones.icon}`}>
        <Icon size={16} />
      </div>
    </div>
  );
};

const ContributorDetailsModal = ({ lead, activeTab, onClose }) => {
  if (!lead) return null;
  const contributionTypes = getContributionTypes(lead);
  const contributionType =
    contributionTypes.find((type) =>
      activeTab.matchers.some((matcher) => normalize(type).includes(matcher)),
    ) ||
    contributionTypes.join(", ") ||
    activeTab.contributionLabel;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#0F172A]/40 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-[2rem] border border-white/70 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-blue-50/30 p-5 sm:p-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-[12px] font-pmedium text-white shadow-sm">
              {getInitials(getName(lead))}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-pmedium tracking-tight text-slate-800 lg:text-lg">
                {getName(lead)}
              </h2>
              <p className="mt-0.5 text-[11px] font-pmedium text-slate-500">
                Become Contributor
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
          <div>
            <h3 className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2 text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
              <Phone size={14} /> Contact Information
            </h3>
            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2">
              <div>
                <p className="mb-1 flex items-center gap-1 text-[9px] font-pmedium uppercase tracking-widest text-slate-500">
                  <Phone size={10} /> Phone
                </p>
                <p className="text-[12px] font-pmedium text-slate-900">
                  {getPhone(lead)}
                </p>
              </div>
              <div>
                <p className="mb-1 flex items-center gap-1 text-[9px] font-pmedium uppercase tracking-widest text-slate-500">
                  <Mail size={10} /> Email
                </p>
                <p className="break-all text-[12px] font-pmedium text-slate-900">
                  {getEmail(lead)}
                </p>
              </div>
            </div>
          </div>

          <div>
            <h3 className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2 text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
              <Calendar size={14} /> Details
            </h3>
            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2">
              {[
                ["Contribution Type", contributionType],
                ["Current Country", lead.currentCountry || lead.country || "--"],
                ["LinkedIn Profile", <LinkedInLink key="linkedin" url={lead.linkedinProfile} className="break-all" />],
                ["Message", lead.message || "--"],
                ["Submitted At", formatDateLabel(lead.createdAt)],
              ].map(([label, value]) => (
                <div key={label}>
                  <p className="mb-1 text-[9px] font-pmedium uppercase tracking-widest text-slate-500">
                    {label}
                  </p>
                  <p className="break-words text-[12px] font-pmedium text-slate-900">
                    {value}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="shrink-0 border-t border-slate-100 bg-slate-50 p-4 sm:p-5">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-blue-600 py-2.5 text-[12px] font-pmedium text-white transition hover:bg-blue-700"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

const ContributorLeads = () => {
  const navigate = useNavigate();
  const { contributorLeadTab } = useParams();
  const axiosPrivate = useAxiosPrivate();
  const queryClient = useQueryClient();
  const activeTab = TAB_BY_SLUG[contributorLeadTab] || DEFAULT_TAB;
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedLeadId, setSelectedLeadId] = useState(null);

  useEffect(() => {
    if (!contributorLeadTab || !TAB_BY_SLUG[contributorLeadTab]) {
      navigate(`/dashboard/contributor-leads/${DEFAULT_TAB.slug}`, {
        replace: true,
      });
    }
  }, [contributorLeadTab, navigate]);

  useEffect(() => {
    setSearchQuery("");
    setSelectedLeadId(null);
  }, [activeTab.slug]);

  const { data: leads = [], isPending, isError } = useQuery({
    queryKey: ["contributorLeads"],
    queryFn: async () => {
      const response = await axiosPrivate.get(
        "/api/contributor-leads",
      );
      return response?.data?.data || [];
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ leadId, role, isActive }) =>
      (await axiosPrivate.patch(`/api/contributor-leads/${leadId}/status`, { role, isActive })).data,
    onSuccess: (data) => {
      toast.success(data.message || "Contributor access updated.");
      queryClient.invalidateQueries({ queryKey: ["contributorLeads"] });
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || "Failed to update contributor access.");
    },
  });

  const activeLeads = useMemo(
    () => leads.filter((lead) => matchesContributorTab(lead, activeTab)),
    [activeTab, leads],
  );

  const filteredLeads = useMemo(() => {
    const query = normalize(searchQuery);
    if (!query) return activeLeads;
    return activeLeads.filter((lead) =>
      [
        getName(lead),
        getEmail(lead),
        getPhone(lead),
        lead.currentCountry,
        lead.country,
        lead.linkedinProfile,
        lead.message,
        getContributionTypes(lead).join(" "),
      ]
        .filter(Boolean)
        .some((value) => normalize(value).includes(query)),
    );
  }, [activeLeads, searchQuery]);

  const thisWeek = useMemo(() => {
    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - 7);
    return activeLeads.filter(
      (lead) => lead.createdAt && new Date(lead.createdAt) >= weekStart,
    ).length;
  }, [activeLeads]);

  const selectedLead = useMemo(
    () => leads.find((lead) => (lead._id || lead.id) === selectedLeadId),
    [leads, selectedLeadId],
  );

  if (isPending) {
    return (
      <div className="min-h-full p-2 text-[#0F172A] lg:p-2.5">
        <PageFrame>
          <ValueAddsLeadsTableSkeleton />
        </PageFrame>
      </div>
    );
  }

  return (
    <div className="min-h-full p-2 text-[12px] text-[#0F172A] lg:p-2.5">
      <PageFrame>
        <div className="flex flex-col gap-4 font-sans text-slate-700">
          <div className="mb-1 flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <h2 className="text-title font-pmedium uppercase text-primary">
                {activeTab.label}
              </h2>
            </div>
            <p className="text-xs font-pmedium text-slate-500">
              Leads received for {activeTab.label}.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Contributor lead type"
            className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-100 bg-white p-1 shadow-sm"
          >
            {CONTRIBUTOR_TABS.map((tab) => (
              <NavLink
                key={tab.slug}
                role="tab"
                aria-selected={activeTab.slug === tab.slug}
                to={`/dashboard/contributor-leads/${tab.slug}`}
                className={`flex-1 rounded-xl px-4 py-2 text-center text-[10px] font-pmedium uppercase tracking-widest transition-all ${
                  activeTab.slug === tab.slug
                    ? "bg-[#2563EB] text-white shadow-sm"
                    : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </NavLink>
            ))}
          </div>

          {isError ? (
            <div className="rounded-2xl border border-slate-100 bg-white py-16 text-center text-sm font-semibold text-red-500">
              Failed to load contributor leads.
            </div>
          ) : (
            <>
              <div className="grid shrink-0 grid-cols-2 gap-3 md:grid-cols-3">
                <StatTile
                  label={`Total ${activeTab.label}`}
                  value={activeLeads.length}
                  icon={Target}
                  tone="slate"
                />
                <StatTile label="This Week" value={thisWeek} icon={Clock} tone="amber" />
                <StatTile
                  label="Showing"
                  value={filteredLeads.length}
                  icon={Users}
                  tone="emerald"
                />
              </div>

              <DataTable
                rows={filteredLeads}
                rowKey={(lead, index) => lead._id || lead.id || index}
                minWidth={860}
                emptyText="No matching contributor leads found."
                emptyIcon={UserRoundCheck}
                searchValue={searchQuery}
                onSearchChange={setSearchQuery}
                searchPlaceholder={`Search ${activeTab.singular.toLowerCase()}...`}
                columns={[
                  {
                    key: "name",
                    header: "Name",
                    render: (lead) => (
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-[10px] font-pmedium text-white shadow-sm">
                          {getInitials(getName(lead))}
                        </div>
                        <span className="max-w-[170px] truncate text-[12px] font-pmedium text-slate-900">
                          {getName(lead)}
                        </span>
                      </div>
                    ),
                  },
                  {
                    key: "contact",
                    header: "Contact",
                    render: (lead) => (
                      <div className="space-y-0.5 text-[11px] font-pmedium text-slate-600">
                        <p className="flex items-center gap-1">
                          <Phone size={10} className="text-slate-400" />
                          {getPhone(lead)}
                        </p>
                        <p className="flex items-center gap-1">
                          <Mail size={10} className="text-slate-400" />
                          {getEmail(lead)}
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: "linkedinProfile",
                    header: "LinkedIn Profile",
                    render: (lead) => (
                      <div className="block max-w-[180px] truncate" title={lead.linkedinProfile || ""}>
                        <LinkedInLink url={lead.linkedinProfile} />
                      </div>
                    ),
                  },
                  {
                    key: "nationality",
                    header: "Nationality",
                    render: (lead) => lead.currentCountry || lead.country || "--",
                  },
                  {
                    key: "date",
                    header: "Date",
                    render: (lead) => (
                      <div className="text-[11px] text-slate-500">
                        {formatDateLabel(lead.createdAt)}
                      </div>
                    ),
                  },
                ]}
                actionsHeader="Actions"
                actions={(lead) => {
                  const leadId = lead._id || lead.id;
                  const isActive = lead[activeTab.roleFlag] === true;
                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedLeadId(leadId)}
                        title="View details"
                        className="rounded-lg bg-slate-100 p-1.5 text-slate-600 transition-all hover:bg-blue-100 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                      >
                        <Eye size={15} strokeWidth={2.5} />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateStatus.mutate({ leadId, role: activeTab.roleFlag, isActive: !isActive })}
                        disabled={updateStatus.isPending}
                        title={isActive ? "Mark as Inactive" : "Mark as Active"}
                        aria-label={`${isActive ? "Mark as Inactive" : "Mark as Active"}: ${getName(lead)} (${activeTab.singular})`}
                        aria-pressed={isActive}
                        className={`p-1.5 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:cursor-not-allowed disabled:opacity-60 ${
                          isActive
                            ? "bg-emerald-100 text-emerald-700 hover:bg-rose-100 hover:text-rose-700"
                            : "bg-rose-100 text-rose-700 hover:bg-emerald-100 hover:text-emerald-700"
                        }`}
                      >
                        <Power size={15} strokeWidth={2.5} />
                      </button>
                    </>
                  );
                }}
              />
            </>
          )}
        </div>
      </PageFrame>

      <ContributorDetailsModal
        lead={selectedLead}
        activeTab={activeTab}
        onClose={() => setSelectedLeadId(null)}
      />
    </div>
  );
};

export default ContributorLeads;
