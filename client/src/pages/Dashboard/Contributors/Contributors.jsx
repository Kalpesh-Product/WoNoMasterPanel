import React, { useEffect, useMemo, useRef, useState } from "react";
import { NavLink, useNavigate, useParams } from "react-router-dom";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, BriefcaseBusiness, CheckCircle2, Eye, Mail, Pencil, Phone, Power, Target, Users, X } from "lucide-react";
import PageFrame from "../../../components/Pages/PageFrame";
import useAxiosPrivate from "../../../hooks/useAxiosPrivate";
import DataTable from "../../../components/Tables/DataTable";

const CONTRIBUTOR_TABS = [
  { slug: "bloggers", label: "Bloggers", type: "Blogger" },
  { slug: "news-writers", label: "News Writers", type: "News Writer" },
];

const DEFAULT_TAB = CONTRIBUTOR_TABS[0];
const TAB_BY_SLUG = CONTRIBUTOR_TABS.reduce((acc, tab) => ({ ...acc, [tab.slug]: tab }), {});
const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 700;

const getText = (value, fallback = "-") => {
  const raw = String(value || "").trim();
  return raw || fallback;
};

const asLink = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
};

const getInitials = (value) =>
  String(value || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "CT";

const LinkCell = ({ href }) => {
  const url = asLink(href);
  const text = getText(href, "");
  if (!url) return <span className="text-slate-400">-</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      title={text}
      className="inline-block max-w-[160px] truncate align-middle text-[12px] font-pmedium text-blue-600 hover:underline"
    >
      {text}
    </a>
  );
};

const ContributorPreviewModal = ({ item, singular, onClose }) => {
  if (!item) return null;

  const fields = [
    ["State", getText(item.state)],
    ["Country", getText(item.country)],
    ["Continent", getText(item.continent)],
    ["Website", getText(item.website)],
    ["LinkedIn Profile", getText(item.linkedinProfile)],
    ["Instagram Profile", getText(item.instagramProfile)],
    ["Facebook Profile", getText(item.facebookProfile)],
    ["Email", getText(item.email)],
    ["Contact", getText(item.contact)],
    ["Status", item.isActive ? "Active" : "Inactive"],
  ];

  return (
    <div className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center z-50 p-3" onClick={onClose}>
      <div
        className="bg-white rounded-[2rem] max-w-xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh] border border-white/70"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="p-5 sm:p-6 border-b border-slate-100 bg-blue-50/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full flex items-center justify-center text-[12px] font-pmedium shadow-sm shrink-0 bg-[#2563EB] text-white">
              {getInitials(item.fullName)}
            </div>
            <div className="min-w-0">
              <h2 className="text-base lg:text-lg font-pmedium tracking-tight text-slate-800 truncate">
                {getText(item.fullName)}
              </h2>
              <p className="text-[11px] font-pmedium text-slate-500 mt-0.5">{singular}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 bg-white border border-slate-200 rounded-xl flex items-center justify-center text-slate-400 shadow-sm hover:text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto bg-white">
          <div>
            <h3 className="text-[10px] font-pmedium text-slate-500 uppercase tracking-widest border-b border-slate-100 pb-2 mb-3 flex items-center gap-2">
              <BriefcaseBusiness size={14} /> {singular} Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/60 p-4 rounded-2xl border border-slate-100">
              {fields.map(([label, value]) => (
                <div key={label}>
                  <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">
                    {label}
                  </p>
                  <p className="text-[12px] font-pmedium text-slate-900 break-words">
                    {value}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const EDITABLE_FIELDS = [
  { key: "fullName", label: "Full Name" },
  { key: "state", label: "State" },
  { key: "country", label: "Country" },
  { key: "continent", label: "Continent" },
  { key: "website", label: "Website" },
  { key: "linkedinProfile", label: "LinkedIn Profile" },
  { key: "instagramProfile", label: "Instagram Profile" },
  { key: "facebookProfile", label: "Facebook Profile" },
  { key: "email", label: "Email" },
  { key: "contact", label: "Contact" },
];

const EditContributorModal = ({ item, singular, onClose, onSave, isSaving }) => {
  const [form, setForm] = useState(() =>
    EDITABLE_FIELDS.reduce((acc, field) => ({ ...acc, [field.key]: item?.[field.key] || "" }), {})
  );

  if (!item) return null;

  const handleChange = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <div className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center z-50 p-3" onClick={onClose}>
      <div
        className="bg-white rounded-[2rem] max-w-xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh] border border-white/70"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="p-5 sm:p-6 border-b border-slate-100 bg-blue-50/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full flex items-center justify-center text-[12px] font-pmedium shadow-sm shrink-0 bg-[#2563EB] text-white">
              {getInitials(item.fullName)}
            </div>
            <div className="min-w-0">
              <h2 className="text-base lg:text-lg font-pmedium tracking-tight text-slate-800 truncate">Edit {singular}</h2>
              <p className="text-[11px] font-pmedium text-slate-500 mt-0.5">{getText(item.fullName)}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 bg-white border border-slate-200 rounded-xl flex items-center justify-center text-slate-400 shadow-sm hover:text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto bg-white">
          <div>
            <h3 className="text-[10px] font-pmedium text-slate-500 uppercase tracking-widest border-b border-slate-100 pb-2 mb-3 flex items-center gap-2">
              <BriefcaseBusiness size={14} /> {singular} Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/60 p-4 rounded-2xl border border-slate-100">
              {EDITABLE_FIELDS.map(({ key, label }) => (
                <div key={key}>
                  <label className="block text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">
                    {label}
                  </label>
                  <input
                    type="text"
                    value={form[key]}
                    onChange={(event) => handleChange(key, event.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[12px] font-pmedium text-slate-900 outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 justify-end gap-3 border-t border-slate-100 bg-slate-50 px-5 py-4">
          <button type="button" onClick={onClose} disabled={isSaving} className="rounded-xl bg-slate-200 px-6 py-2.5 text-[12px] font-pmedium text-slate-700 transition hover:bg-slate-300 disabled:cursor-not-allowed disabled:opacity-60">Cancel</button>
          <button type="button" onClick={() => onSave(form)} disabled={isSaving} className="rounded-xl bg-[#2563EB] px-6 py-2.5 text-[12px] font-pmedium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
            {isSaving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
};

const Contributors = () => {
  const navigate = useNavigate();
  const { contributorTab } = useParams();
  const axiosPrivate = useAxiosPrivate();
  const queryClient = useQueryClient();
  const activeTab = TAB_BY_SLUG[contributorTab] || DEFAULT_TAB;
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [editItemId, setEditItemId] = useState(null);
  const [continentFilter, setContinentFilter] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const loadMoreRef = useRef(null);

  useEffect(() => {
    if (!contributorTab || !TAB_BY_SLUG[contributorTab]) {
      navigate(`/dashboard/contributors/${DEFAULT_TAB.slug}`, { replace: true });
    }
  }, [contributorTab, navigate]);

  useEffect(() => {
    setSearchQuery("");
    setDebouncedSearch("");
    setSelectedItemId(null);
    setContinentFilter("");
    setCountryFilter("");
    setStateFilter("");
    setStatusFilter("");
  }, [activeTab.slug]);

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedSearch(searchQuery.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [searchQuery]);

  const {
    data,
    isLoading,
    isError,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["contributors", activeTab.type, debouncedSearch, continentFilter, countryFilter, stateFilter, statusFilter],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const response = await axiosPrivate.get("/api/contributors", {
        params: {
          contributionType: activeTab.type,
          page: pageParam,
          limit: PAGE_SIZE,
          search: debouncedSearch,
          continent: continentFilter,
          country: countryFilter,
          state: stateFilter,
          status: statusFilter,
        },
      });
      return response?.data;
    },
    getNextPageParam: (lastPage) => (lastPage?.hasMore ? lastPage.page + 1 : undefined),
    placeholderData: (previousData) => previousData,
  });

  const contributors = useMemo(() => data?.pages.flatMap((page) => page.items || []) ?? [], [data]);
  const counts = data?.pages?.[0]?.counts;

  const { data: locationOptions } = useQuery({
    queryKey: ["contributorLocations", activeTab.type, continentFilter, countryFilter],
    queryFn: async () => {
      const response = await axiosPrivate.get("/api/contributors/locations", {
        params: { contributionType: activeTab.type, continent: continentFilter, country: countryFilter },
      });
      return response?.data;
    },
  });

  const continentOptions = locationOptions?.continents ?? [];
  const countryOptions = locationOptions?.countries ?? [];
  const stateOptions = locationOptions?.states ?? [];

  const handleContinentFilterChange = (value) => {
    setContinentFilter(value);
    setCountryFilter("");
    setStateFilter("");
  };

  const handleCountryFilterChange = (value) => {
    setCountryFilter(value);
    setStateFilter("");
  };

  const updateContributorMutation = useMutation({
    mutationFn: async ({ itemId, payload }) => {
      const response = await axiosPrivate.patch(`/api/contributors/${itemId}`, payload);
      return response?.data;
    },
    onSuccess: (_data, { payload }) => {
      if ("isActive" in payload) {
        toast.success(`${singular} marked as ${payload.isActive ? "active" : "inactive"}.`);
      } else {
        toast.success(`${singular} updated.`);
        setEditItemId(null);
      }
      queryClient.invalidateQueries({ queryKey: ["contributors", activeTab.type] });
    },
    onError: (error) => {
      toast.error(error?.response?.data?.message || "Failed to update.");
    },
  });

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || !hasNextPage) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, contributors.length]);

  const selectedItem = useMemo(
    () => contributors.find((item) => item._id === selectedItemId),
    [contributors, selectedItemId]
  );
  const editItem = useMemo(
    () => contributors.find((item) => item._id === editItemId),
    [contributors, editItemId]
  );

  const singular = activeTab.label.endsWith("s") ? activeTab.label.slice(0, -1) : activeTab.label;

  const statCards = [
    { label: `Total ${activeTab.label}`, value: counts?.total ?? 0, icon: Users, accent: "border-l-slate-400", labelClass: "text-slate-500", iconClass: "bg-slate-50 text-slate-600" },
    { label: "Active", value: counts?.active ?? 0, icon: CheckCircle2, accent: "border-l-emerald-500", labelClass: "text-emerald-600", iconClass: "bg-emerald-50 text-emerald-600" },
    { label: "Inactive", value: counts?.inactive ?? 0, icon: Ban, accent: "border-l-rose-500", labelClass: "text-rose-600", iconClass: "bg-rose-50 text-rose-600" },
  ];

  if (isError) {
    return <div className="p-6 text-red-500">Failed to load {activeTab.label.toLowerCase()}.</div>;
  }

  return (
    <div className="p-2 lg:p-2.5 min-h-full text-[#0F172A] font-sans text-[12px]">
      <PageFrame>
        <div className="flex flex-col gap-4 text-slate-700 font-sans">
          <div className="mb-1 flex flex-col gap-1.5">
            <h2 className="text-title font-pmedium text-primary uppercase">{activeTab.label}</h2>
            <p className="text-xs font-pmedium text-slate-500">Manage the outreach list of {activeTab.label.toLowerCase()}.</p>
          </div>

          <div role="tablist" aria-label="Contributor type" className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-100 bg-white p-1 shadow-sm">
            {CONTRIBUTOR_TABS.map((tab) => (
              <NavLink key={tab.slug} role="tab" aria-selected={activeTab.slug === tab.slug} to={`/dashboard/contributors/${tab.slug}`} className={`flex-1 rounded-xl px-4 py-2 text-center text-[10px] font-pmedium uppercase tracking-widest transition-all ${activeTab.slug === tab.slug ? "bg-[#2563EB] text-white shadow-sm" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"}`}>
                {tab.label}
              </NavLink>
            ))}
          </div>

          <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-3">
            {statCards.map(({ label, value, icon: Icon, accent, labelClass, iconClass }) => (
              <div key={label} className={`flex items-center justify-between rounded-[2rem] border border-slate-100 border-l-4 bg-white p-5 shadow-sm transition-all hover:shadow-md ${accent}`}>
                <div className="min-w-0">
                  <p className={`mb-1 text-[10px] font-pmedium uppercase tracking-widest ${labelClass}`}>{label}</p>
                  <p className="text-[15px] font-pmedium text-slate-900">{value}</p>
                </div>
                <div className={`shrink-0 rounded-2xl p-2 ${iconClass}`}><Icon size={16} /></div>
              </div>
            ))}
          </div>

          <DataTable
            rows={contributors}
            rowKey={(item) => item._id}
            minWidth={1400}
            loading={isLoading && contributors.length === 0}
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            searchPlaceholder="Search by name, country, email..."
            emptyText={`No ${activeTab.label.toLowerCase()} found.`}
            emptyIcon={Target}
            filters={
              <>
                <select
                  value={continentFilter}
                  onChange={(event) => handleContinentFilterChange(event.target.value)}
                  aria-label="Filter by continent"
                  className={`rounded-lg border bg-white px-2.5 py-2 text-[11px] font-pmedium outline-none cursor-pointer focus:ring-2 focus:ring-[#2563EB]/20 ${continentFilter ? "border-[#2563EB]/40 text-[#2563EB]" : "border-slate-200/60 text-slate-600"}`}
                >
                  <option value="">All continents</option>
                  {continentOptions.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
                <select
                  value={countryFilter}
                  onChange={(event) => handleCountryFilterChange(event.target.value)}
                  aria-label="Filter by country"
                  className={`rounded-lg border bg-white px-2.5 py-2 text-[11px] font-pmedium outline-none cursor-pointer focus:ring-2 focus:ring-[#2563EB]/20 ${countryFilter ? "border-[#2563EB]/40 text-[#2563EB]" : "border-slate-200/60 text-slate-600"}`}
                >
                  <option value="">All countries</option>
                  {countryOptions.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
                <select
                  value={stateFilter}
                  onChange={(event) => setStateFilter(event.target.value)}
                  aria-label="Filter by state"
                  className={`rounded-lg border bg-white px-2.5 py-2 text-[11px] font-pmedium outline-none cursor-pointer focus:ring-2 focus:ring-[#2563EB]/20 ${stateFilter ? "border-[#2563EB]/40 text-[#2563EB]" : "border-slate-200/60 text-slate-600"}`}
                >
                  <option value="">All states</option>
                  {stateOptions.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  aria-label="Filter by status"
                  className={`rounded-lg border bg-white px-2.5 py-2 text-[11px] font-pmedium outline-none cursor-pointer focus:ring-2 focus:ring-[#2563EB]/20 ${statusFilter ? "border-[#2563EB]/40 text-[#2563EB]" : "border-slate-200/60 text-slate-600"}`}
                >
                  <option value="">All status</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </>
            }
            columns={[
              {
                key: "contributor",
                header: singular,
                render: (item) => (
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-[10px] font-pmedium text-white shadow-sm">{getInitials(item.fullName)}</div>
                    <p className="text-[12px] font-pmedium text-slate-900">{getText(item.fullName)}</p>
                  </div>
                ),
              },
              { key: "continent", header: "Continent", render: (item) => getText(item.continent) },
              { key: "state", header: "State", render: (item) => getText(item.state) },
              { key: "country", header: "Country", render: (item) => getText(item.country) },
              { key: "website", header: "Website", render: (item) => <LinkCell href={item.website} /> },
              { key: "linkedin", header: "LinkedIn", render: (item) => <LinkCell href={item.linkedinProfile} /> },
              { key: "instagram", header: "Instagram", render: (item) => <LinkCell href={item.instagramProfile} /> },
              { key: "facebook", header: "Facebook", render: (item) => <LinkCell href={item.facebookProfile} /> },
              {
                key: "email",
                header: "Email",
                render: (item) => (
                  <span className="flex items-center gap-1">
                    <Mail size={10} className="text-slate-400" />
                    {getText(item.email)}
                  </span>
                ),
              },
              {
                key: "contact",
                header: "Contact",
                render: (item) => (
                  <span className="flex items-center gap-1">
                    <Phone size={10} className="text-slate-400" />
                    {getText(item.contact)}
                  </span>
                ),
              },
              {
                key: "status",
                header: "Status",
                render: (item) => {
                  const isActive = Boolean(item.isActive);
                  return (
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-pmedium ${isActive ? "bg-emerald-50 text-emerald-700 border border-emerald-100" : "bg-rose-50 text-rose-700 border border-rose-100"}`}>
                      {isActive ? "Active" : "Inactive"}
                    </span>
                  );
                },
              },
            ]}
            actions={(item) => {
              const isActive = Boolean(item.isActive);
              return (
                <>
                  <button type="button" onClick={() => setSelectedItemId(item._id)} title={`View ${singular.toLowerCase()}`} className="p-1.5 bg-slate-100 text-slate-600 hover:bg-blue-100 hover:text-blue-700 rounded-lg transition-all">
                    <Eye size={14} />
                  </button>
                  <button type="button" onClick={() => setEditItemId(item._id)} title={`Edit ${singular.toLowerCase()}`} className="p-1.5 bg-slate-100 text-slate-600 hover:bg-blue-100 hover:text-blue-700 rounded-lg transition-all">
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateContributorMutation.mutate({ itemId: item._id, payload: { isActive: !isActive } })}
                    disabled={updateContributorMutation.isPending}
                    title={isActive ? "Mark as Inactive" : "Mark as Active"}
                    className={`p-1.5 rounded-lg transition-all disabled:cursor-not-allowed disabled:opacity-60 ${isActive ? "bg-emerald-100 text-emerald-700 hover:bg-rose-100 hover:text-rose-700" : "bg-rose-100 text-rose-700 hover:bg-emerald-100 hover:text-emerald-700"}`}
                  >
                    <Power size={14} />
                  </button>
                </>
              );
            }}
          />

          {hasNextPage ? (
            <div ref={loadMoreRef} className="flex items-center justify-center py-3 text-[11px] font-pmedium uppercase tracking-widest text-slate-400">
              {isFetchingNextPage ? `Loading more ${activeTab.label.toLowerCase()}...` : "Scroll to load more"}
            </div>
          ) : contributors.length > 0 ? (
            <p className="text-center text-[10px] font-pmedium uppercase tracking-widest text-slate-400">
              Showing {contributors.length} of {counts?.total ?? contributors.length} {activeTab.label.toLowerCase()}
            </p>
          ) : null}
        </div>
      </PageFrame>

      <ContributorPreviewModal item={selectedItem} singular={singular} onClose={() => setSelectedItemId(null)} />
      {editItem ? (
        <EditContributorModal
          key={editItem._id}
          item={editItem}
          singular={singular}
          onClose={() => setEditItemId(null)}
          onSave={(payload) => updateContributorMutation.mutate({ itemId: editItem._id, payload })}
          isSaving={updateContributorMutation.isPending}
        />
      ) : null}
    </div>
  );
};

export default Contributors;
