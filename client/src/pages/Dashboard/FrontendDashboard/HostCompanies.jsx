import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useDispatch } from "react-redux";
import { toast } from "sonner";
import {
    Ban,
    Building2,
    CalendarDays,
    CheckCircle2,
    Clock,
    Eye,
    FileText,
    Gift,
    History,
    Layers,
    Pencil,
    X,
} from "lucide-react";
import PageFrame from "../../../components/Pages/PageFrame";
import DataTable from "../../../components/Tables/DataTable";
import useAxiosPrivate from "../../../hooks/useAxiosPrivate";
import useAuth from "../../../hooks/useAuth";
import { queryClient } from "../../../main";
import { setSelectedCompany } from "../../../redux/slices/companySlice";
import { statusPillClass } from "../../../lib/status-pill";

const toCompanySlug = (value = "") =>
    String(value || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "host-company";

const formatLabel = (value) =>
    String(value || "-")
        .split(/[\s_-]+/)
        .filter(Boolean)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join(" ");

const formatDateTime = (value) => {
    if (!value) return "-";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "-";
    return date.toLocaleString("en-US", {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
    });
};

const formatDate = (value) => {
    if (!value) return "-";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "-";
    return date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "2-digit" });
};

const PLAN_LABELS = { basic: "Basic Plan", professional: "Professional Plan", custom: "Custom Plan" };

const FILTER_CLASS = (active) =>
    `shrink-0 rounded-lg border bg-white px-2 py-1.5 text-[11px] font-pmedium outline-none cursor-pointer focus:ring-2 focus:ring-[#2563EB]/20 ${
        active
            ? "border-[#2563EB]/40 text-[#2563EB]"
            : "border-slate-200/60 text-slate-600"
    }`;

// Subscription state, most specific first. A failed renewal/trial-end
// charge is checked before isTrialActive on purpose: Stripe only attempts
// that charge once the free trial window is already over, but a stale
// isTrialActive (see handleSubscriptionPaymentFailed) could otherwise still
// read true for a while and make a failed payment look like an ongoing trial.
// Always resolves to one of exactly 5 states — which plan tier (Basic/
// Professional/Custom) is a separate concern, shown in its own Plan column.
const isPlanExpired = (company) => {
    const end = company?.planExpiryDate ? new Date(company.planExpiryDate) : null;
    return Boolean(end && !Number.isNaN(end.getTime()) && end.getTime() < Date.now());
};

const isOnRunningPlan = (company) =>
    ["professional", "custom"].includes(String(company?.selectedPlan || "").toLowerCase()) &&
    ["active", "expiring_soon"].includes(company?.planStatus) &&
    !isPlanExpired(company);

const ENDING_SOON_DAYS = 7;

// The cards on top of the page. A company can count in more than one (a trial
// that also ends soon).
const COMPANY_CARDS = [
    {
        label: "Total Companies",
        matches: () => true,
        icon: Building2,
        accent: "border-l-slate-400",
        labelClass: "text-slate-500",
        iconClass: "bg-slate-50 text-slate-600",
    },
    {
        label: "On Paid Plan",
        matches: (company) => isOnRunningPlan(company) && !company.isTrialActive,
        icon: CheckCircle2,
        accent: "border-l-emerald-500",
        labelClass: "text-emerald-600",
        iconClass: "bg-emerald-50 text-emerald-600",
    },
    {
        label: "On Trial",
        matches: (company) => isOnRunningPlan(company) && Boolean(company.isTrialActive),
        icon: CalendarDays,
        accent: "border-l-blue-500",
        labelClass: "text-blue-600",
        iconClass: "bg-blue-50 text-blue-600",
    },
    {
        label: `Ending in ${ENDING_SOON_DAYS} Days`,
        matches: (company) =>
            isOnRunningPlan(company) &&
            Boolean(company.planExpiryDate) &&
            new Date(company.planExpiryDate).getTime() - Date.now() <= ENDING_SOON_DAYS * 24 * 60 * 60 * 1000,
        icon: Clock,
        accent: "border-l-amber-500",
        labelClass: "text-amber-600",
        iconClass: "bg-amber-50 text-amber-600",
    },
    {
        label: "Expired",
        matches: isPlanExpired,
        icon: Ban,
        accent: "border-l-rose-500",
        labelClass: "text-rose-600",
        iconClass: "bg-rose-50 text-rose-600",
    },
];

const getCurrentSubscriptionLabel = (company) => {
    const status = String(company?.subscriptionStatus || "").trim().toLowerCase();

    if (status === "past_due") return "Payment Failed";

    // The downgrade job (planExpiryDowngrade.js) clears
    // subscriptionStatus back to "" only when a trial lapsed without ever
    // reaching a real charge attempt (a failed attempt instead leaves
    // subscriptionStatus "past_due", caught above). So an empty status on
    // an already-downgraded, trial-having company means "the trial lapsed",
    // not "never tried a plan".
    if (company?.planStatus === "expired_downgraded" && company?.hasUsedTrial && !status) {
        return "Trial Expired";
    }

    // An expired plan is never "active" or "trial active", even if the
    // stored flags were not cleared yet (see planExpiryDowngrade.js).
    if (isPlanExpired(company)) {
        if (company?.isTrialActive || status === "trialing" || company?.planStatus === "expiring_soon") {
            return "Trial Expired";
        }
        return "Inactive";
    }

    // The Days Left column already shows this trial's remaining/total days
    // (Workspace.planStartDate/planExpiryDate are set to the trial's own
    // start/end while it's running) — no need to duplicate that math here.
    if (company?.isTrialActive) return "Trial Active";

    if (status === "active" || status === "canceling" || status === "trialing") return "Active";

    // A paid plan still inside its period is active even when no Stripe
    // subscription status is stored (e.g. a yearly payment-link purchase), or
    // after its card subscription was canceled.
    if (company?.planStatus === "active" || company?.planStatus === "expiring_soon") {
        return "Active";
    }

    return "Inactive";
};

// Which tier is actually in effect right now — selectedPlan already prefers
// the live Workspace value (see getHostLeadCompanies), so it reflects a
// downgrade immediately, unlike the original signup-time `plan` field. An
// expired plan still shows here during its grace days, because it still works.
const getCurrentPlanLabel = (company) => {
    const planKey = String(company?.selectedPlan || company?.plan || "").trim().toLowerCase();
    if (!planKey) return "Not Assigned";
    return PLAN_LABELS[planKey] || formatLabel(planKey);
};

// "7 / 30 days" — same remaining-over-total convention CompanyVerified.jsx
// uses for a verification badge's days left.
const daysLeftLabel = (company) => {
    const end = company?.planExpiryDate ? new Date(company.planExpiryDate) : null;
    if (!end || Number.isNaN(end.getTime())) return "--";
    const remaining = Math.max(
        0,
        Math.ceil((end.getTime() - Date.now()) / (24 * 60 * 60 * 1000)),
    );
    const start = company?.planStartDate ? new Date(company.planStartDate) : null;
    if (!start || Number.isNaN(start.getTime())) return `${remaining} days`;
    const total = Math.max(
        1,
        Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)),
    );
    return `${remaining} / ${total} days`;
};

const daysLeftClass = (company) => {
    const end = company?.planExpiryDate ? new Date(company.planExpiryDate) : null;
    if (!end || Number.isNaN(end.getTime())) return "text-slate-400";
    const remaining = (end.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    if (remaining <= 0) return "text-rose-600";
    if (remaining <= 7) return "text-amber-600";
    return "text-slate-600";
};

const getCompanyInitials = (value) =>
    String(value || "Company")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase();

const getLogoUrl = (company) => {
    const logo = company?.logo;
    if (typeof logo === "string") return logo;
    return logo?.url || null;
};

// A company can operate several verticals; the API merges them into
// `verticals` (workspace business types + industry).
const getVerticals = (company) => {
    const list = Array.isArray(company?.verticals) && company.verticals.length
        ? company.verticals
        : [company?.industry, ...(company?.businessTypes || [])];
    const seen = new Set();
    // `industry` is stored as one free-text string ("Co-Working, Cafe,
    // Meeting Rooms"), so split it into one chip per vertical.
    return list
        .flatMap((value) => String(value || "").split(/[,;|]/))
        .map((value) => value.trim())
        .filter((value) => {
            if (!value) return false;
            const key = value.toLowerCase();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
};

// Compact chips, wrapping two or three per line inside a narrow column.
// Beyond VISIBLE_COUNT, a "+N more" toggle expands the rest in place, and
// collapses back with "Show less" so one long vertical list doesn't blow up
// every row's height by default.
const VERTICAL_CHIPS_VISIBLE_COUNT = 2;
const VerticalChips = ({ values }) => {
    const [expanded, setExpanded] = useState(false);
    if (!values.length) return <span className="text-slate-400">-</span>;
    const visible = expanded ? values : values.slice(0, VERTICAL_CHIPS_VISIBLE_COUNT);
    const hiddenCount = values.length - VERTICAL_CHIPS_VISIBLE_COUNT;
    return (
        <div className="flex max-w-[170px] flex-wrap gap-1">
            {visible.map((value) => (
                <span
                    key={value}
                    className="whitespace-nowrap rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-pmedium capitalize text-slate-600"
                    title={value}
                >
                    {formatLabel(value)}
                </span>
            ))}
            {hiddenCount > 0 && (
                <button
                    type="button"
                    onClick={() => setExpanded((prev) => !prev)}
                    className="whitespace-nowrap rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-pmedium text-blue-600 hover:bg-blue-100"
                >
                    {expanded ? "Show less" : `+${hiddenCount} more`}
                </button>
            )}
        </div>
    );
};

const HostCompanies = () => {
    const navigate = useNavigate();
    const axiosPrivate = useAxiosPrivate();
    const dispatch = useDispatch();
    const { auth } = useAuth();
    const [selectedCompany, setSelectedCompanyDetail] = useState(null);
    const [isViewModalOpen, setIsViewModalOpen] = useState(false);
    const [confirmDisable, setConfirmDisable] = useState(null);
    const [freeDaysCompany, setFreeDaysCompany] = useState(null);
    const [freeDays, setFreeDays] = useState("7");
    const [historyCompany, setHistoryCompany] = useState(null);
    // Same behaviour as the Companies tab: remember this tab's last search and
    // filters, so opening a host company and coming back does not reset them.
    const [initialFilters] = useState(() => {
        try {
            const parsed = JSON.parse(
                sessionStorage.getItem("hostCompaniesListFilters") || "{}",
            );
            return parsed && typeof parsed === "object" ? parsed : {};
        } catch (_error) {
            return {};
        }
    });
    const [searchQuery, setSearchQuery] = useState(initialFilters.search || "");
    const [statusFilter, setStatusFilter] = useState(initialFilters.status || "All");
    const [planFilter, setPlanFilter] = useState(initialFilters.plan || "All");
    const [sortBy, setSortBy] = useState(initialFilters.sort || "registered");

    useEffect(() => {
        try {
            sessionStorage.setItem(
                "hostCompaniesListFilters",
                JSON.stringify({
                    search: searchQuery,
                    status: statusFilter,
                    plan: planFilter,
                    sort: sortBy,
                }),
            );
        } catch (_error) {
            /* storage unavailable — filters just won't persist */
        }
    }, [searchQuery, statusFilter, planFilter, sortBy]);

    const handleViewHostCompany = (company) => {
        setSelectedCompanyDetail(company);
        setIsViewModalOpen(true);
    };

    const openCompanyHub = (company) => {
        dispatch(setSelectedCompany(company));
        sessionStorage.setItem("companyId", company.companyId);
        sessionStorage.setItem("companyName", company.companyName);
        sessionStorage.setItem("workspaceId", company.workspaceId || "");
        const companySlug = toCompanySlug(company.companyName);
        navigate(`/dashboard/host-companies/${companySlug}`, {
            state: {
                companyId: company.companyId,
                companyName: company.companyName,
                selectedPlan: company.selectedPlan || company.plan || company.subscriptionPlan || "",
                requestedPlan: company.requestedPlan || "",
            },
        });
    };

    const { mutate: updateCompanyAccess } = useMutation({
        mutationFn: async ({ companyId, isAccessDisabled }) => {
            const response = await axiosPrivate.patch(
                `/api/hosts/host-companies/${companyId}/access`,
                { isAccessDisabled },
            );
            return response.data;
        },
        onMutate: async ({ companyId, isAccessDisabled }) => {
            await queryClient.cancelQueries({ queryKey: ["hostCompaniesList"] });
            const previousCompanies = queryClient.getQueryData(["hostCompaniesList"]);
            queryClient.setQueryData(["hostCompaniesList"], (oldCompanies = []) =>
                oldCompanies.map((company) =>
                    company.companyId === companyId
                        ? { ...company, isAccessDisabled }
                        : company,
                ),
            );
            return { previousCompanies };
        },
        onSuccess: (data) => {
            toast.success(data?.message || "Company access updated");
            queryClient.invalidateQueries({ queryKey: ["hostCompaniesList"] });
        },
        onError: (error, _variables, context) => {
            if (context?.previousCompanies) {
                queryClient.setQueryData(["hostCompaniesList"], context.previousCompanies);
            }
            toast.error(error?.response?.data?.message || "Failed to update company access");
        },
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: ["hostCompaniesList"] });
        },
    });

    const { mutate: saveFreeDaysOffer, isPending: isSavingFreeDays } = useMutation({
        mutationFn: async ({ companyId, ...offer }) =>
            (await axiosPrivate.patch(`/api/hosts/trial-companies/${companyId}/bonus-offer`, offer)).data,
        onSuccess: (data) => {
            toast.success(data?.message || "Free days offer updated");
            setFreeDaysCompany(null);
            queryClient.invalidateQueries({ queryKey: ["hostCompaniesList"] });
            queryClient.invalidateQueries({ queryKey: ["trial-companies"] });
        },
        onError: (error) =>
            toast.error(error?.response?.data?.message || "Failed to update the free days offer"),
    });

    const openFreeDays = (company) => {
        setFreeDays(String((company.bonusTrialOffer?.active && company.bonusTrialOffer.durationDays) || 7));
        setFreeDaysCompany(company);
    };

    // Disabling locks out a whole company, so it asks first; enabling does not.
    const toggleCompanyAccess = (company) => {
        if (company.isAccessDisabled) {
            updateCompanyAccess({ companyId: company.companyId, isAccessDisabled: false });
        } else {
            setConfirmDisable(company);
        }
    };

    const userEmail = auth?.user?.email;
    const restrictedEmails = [
        "shawnsilveira.wono@gmail.com",
        "mehak.wono@gmail.com",
        "gourish.wono@gmail.com",
    ];
    const companiesAccessAllowedEmails = [
        "gourish.wono@gmail.com",
    ];

    const isRestrictedUser = restrictedEmails.includes(userEmail);
    const canAccessCompanies = companiesAccessAllowedEmails.includes(userEmail);
    const shouldRedirectFromCompanies = isRestrictedUser && !canAccessCompanies;

    useEffect(() => {
        if (shouldRedirectFromCompanies) {
            navigate("/dashboard/data-upload/bulk-upload-images", { replace: true });
        }
    }, [shouldRedirectFromCompanies, navigate]);

    const {
        data: companies = [],
        isLoading,
        isError,
    } = useQuery({
        queryKey: ["hostCompaniesList"],
        enabled: !shouldRedirectFromCompanies,
        queryFn: async () => {
            try {
                const response = await axiosPrivate.get("/api/hosts/host-companies");
                return response.data;
            } catch (error) {
                throw new Error(
                    error.response?.data?.message || "Failed to fetch companies",
                );
            }
        },
        // Keeps plan/upgrade-request status fresh without a manual reload —
        // this data changes from a host's own session, which nothing else
        // here would ever invalidate.
        refetchInterval: 15000,
    });

    // Companies with access stay on top by default; the sort select lets staff
    // switch to alphabetical when they are looking for one company by name.
    const sortedCompanies = useMemo(() => {
        const list = [...companies];
        if (sortBy === "name") {
            return list.sort((a, b) =>
                String(a.companyName || "").localeCompare(String(b.companyName || ""), "en", {
                    sensitivity: "base",
                }),
            );
        }
        return list.sort((a, b) => {
            return Number(Boolean(a.isAccessDisabled)) - Number(Boolean(b.isAccessDisabled));
        });
    }, [companies, sortBy]);

    const planOptions = useMemo(() => {
        const labels = new Set(companies.map((company) => getCurrentSubscriptionLabel(company)));
        return [...labels].sort((a, b) => a.localeCompare(b));
    }, [companies]);

    const filteredCompanies = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return sortedCompanies.filter((company) => {
            const matchesStatus =
                statusFilter === "All" ||
                (statusFilter === "Active" ? !company.isAccessDisabled : Boolean(company.isAccessDisabled));
            const matchesPlan =
                planFilter === "All" || getCurrentSubscriptionLabel(company) === planFilter;
            const matchesQuery =
                !q ||
                [
                    company.companyName,
                    company.industry,
                    company.companyCountry,
                    company.companyState,
                    company.companyCity,
                    company.pocName,
                    company.pocEmail,
                    getCurrentSubscriptionLabel(company),
                ]
                    .filter(Boolean)
                    .some((value) => String(value).toLowerCase().includes(q));
            return matchesStatus && matchesPlan && matchesQuery;
        });
    }, [sortedCompanies, searchQuery, statusFilter, planFilter]);

    if (isLoading) {
        return (
            <div className="p-2 lg:p-2.5 min-h-full text-[#0F172A] font-sans text-[12px]">
                <PageFrame>
                    <div className="flex items-center justify-center py-20 text-slate-400 font-pmedium">
                        Loading host companies...
                    </div>
                </PageFrame>
            </div>
        );
    }
    if (isError) {
        return <div className="p-6 text-red-500">Failed to load companies.</div>;
    }

    return (
        <div className="p-2 lg:p-2.5 min-h-full text-[#0F172A] font-sans text-[12px]">
            <PageFrame>
                <div className="flex flex-col gap-4">

                    <div className="mb-3 flex flex-col md:flex-row justify-between items-start md:items-end gap-1.5">
                        <div>
                            <h2 className="text-title font-pmedium text-primary uppercase flex items-center gap-1.5">
                                Host Companies
                            </h2>
                            <p className="text-xs font-pmedium text-slate-500 mt-1">
                                Manage host company access, plans and modules.
                            </p>
                        </div>
                    </div>

                    <div
                        data-tour="host-companies-stats"
                        className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 mb-3 shrink-0"
                    >
                        {COMPANY_CARDS.map(({ label, matches, icon: Icon, accent, labelClass, iconClass }) => (
                            <div
                                key={label}
                                className={`flex items-center justify-between rounded-[2rem] border border-slate-100 border-l-4 bg-white p-5 shadow-sm ${accent}`}
                            >
                                <div>
                                    <p className={`mb-1 text-[10px] font-pmedium uppercase tracking-widest ${labelClass}`}>
                                        {label}
                                    </p>
                                    <p className="text-[15px] font-pmedium text-slate-900">
                                        {companies.filter(matches).length}
                                    </p>
                                </div>
                                <div className={`rounded-2xl p-2 ${iconClass}`}>
                                    <Icon size={16} />
                                </div>
                            </div>
                        ))}
                    </div>

                    <DataTable
                        rows={filteredCompanies}
                        rowKey={(company) => company.companyId || company._id}
                        minWidth={1420}
                        searchValue={searchQuery}
                        onSearchChange={setSearchQuery}
                        searchPlaceholder="Search company, industry, city, POC..."
                        filters={
                            <div className="flex items-center justify-end gap-2">
                                <select
                                    value={statusFilter}
                                    onChange={(event) => setStatusFilter(event.target.value)}
                                    aria-label="Filter by access"
                                    className={FILTER_CLASS(statusFilter !== "All")}
                                >
                                    <option value="All">All access</option>
                                    <option value="Active">Active</option>
                                    <option value="Inactive">Inactive</option>
                                </select>
                                <select
                                    value={planFilter}
                                    onChange={(event) => setPlanFilter(event.target.value)}
                                    aria-label="Filter by subscription"
                                    className={FILTER_CLASS(planFilter !== "All")}
                                >
                                    <option value="All">All subscriptions</option>
                                    {planOptions.map((plan) => (
                                        <option key={plan} value={plan}>
                                            {plan}
                                        </option>
                                    ))}
                                </select>
                                <select
                                    value={sortBy}
                                    onChange={(event) => setSortBy(event.target.value)}
                                    aria-label="Sort companies"
                                    className={FILTER_CLASS(sortBy !== "registered")}
                                >
                                    <option value="registered">Active first</option>
                                    <option value="name">Name A–Z</option>
                                </select>
                            </div>
                        }
                        emptyText={
                            companies.length === 0
                                ? "No host companies registered yet."
                                : "No companies match these filters."
                        }
                        emptyIcon={Building2}
                        tableProps={{ "data-tour": "host-companies-table" }}
                        columns={[
                            {
                                key: "company",
                                header: "Company",
                                minWidth: 240,
                                render: (company, index) => {
                                    const logoUrl = getLogoUrl(company);
                                    return (
                                        <div className="flex items-center gap-3">
                                            {logoUrl ? (
                                                <img
                                                    src={logoUrl}
                                                    alt={`${company.companyName || "Company"} logo`}
                                                    className="h-9 w-9 shrink-0 rounded-xl border border-slate-100 bg-white object-contain"
                                                />
                                            ) : (
                                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-[10px] font-pmedium text-white">
                                                    {getCompanyInitials(company.companyName)}
                                                </div>
                                            )}
                                            <div className="min-w-0">
                                                <button
                                                    type="button"
                                                    data-tour={index === 0 ? "host-companies-name-link" : undefined}
                                                    title={company.companyName || "-"}
                                                    onClick={() => openCompanyHub(company)}
                                                    className="block max-w-[190px] truncate text-left text-[12px] font-pmedium text-blue-600 hover:underline"
                                                >
                                                    {company.companyName || "-"}
                                                </button>
                                                {company.registeredEntityName ? (
                                                    <p className="max-w-[190px] truncate text-[10px] text-slate-400">
                                                        {company.registeredEntityName}
                                                    </p>
                                                ) : null}
                                            </div>
                                        </div>
                                    );
                                },
                            },
                            {
                                key: "vertical",
                                header: "Vertical",
                                minWidth: 130,
                                render: (company) => <VerticalChips values={getVerticals(company)} />,
                            },
                            {
                                key: "location",
                                header: "Location",
                                minWidth: 180,
                                render: (company) => (
                                    <div className="min-w-0">
                                        <p className="max-w-[220px] truncate text-slate-700">
                                            {[company.companyCity, company.companyState]
                                                .filter(Boolean)
                                                .join(", ") || "-"}
                                        </p>
                                        <p className="max-w-[220px] truncate text-[10px] text-slate-400">
                                            {company.companyCountry || "Country not set"}
                                        </p>
                                    </div>
                                ),
                            },
                            {
                                key: "access",
                                header: "Access",
                                align: "center",
                                render: (company, index) => (
                                    <span
                                        data-tour={index === 0 ? "host-companies-access-column" : undefined}
                                        className={statusPillClass(company.isAccessDisabled ? "Inactive" : "Active")}
                                    >
                                        {company.isAccessDisabled ? "Inactive" : "Active"}
                                    </span>
                                ),
                            },
                            {
                                key: "subscription",
                                header: "Subscription",
                                render: (company, index) => (
                                    <span
                                        data-tour={index === 0 ? "host-companies-subscription-column" : undefined}
                                        className={statusPillClass(getCurrentSubscriptionLabel(company))}
                                    >
                                        {getCurrentSubscriptionLabel(company)}
                                    </span>
                                ),
                            },
                            {
                                key: "plan",
                                header: "Current Plan",
                                minWidth: 140,
                                render: (company) => (
                                    <span className="whitespace-nowrap font-pmedium text-slate-700">
                                        {getCurrentPlanLabel(company)}
                                    </span>
                                ),
                            },
                            {
                                key: "planWindow",
                                header: "Plan Period",
                                minWidth: 190,
                                render: (company) => (
                                    <div className="flex items-center gap-1.5 text-slate-600">
                                        <CalendarDays size={12} className="shrink-0 text-slate-400" />
                                        <span>
                                            {formatDate(company.planStartDate)} — {formatDate(company.planExpiryDate)}
                                        </span>
                                    </div>
                                ),
                            },
                            {
                                key: "daysLeft",
                                header: "Days Left",
                                minWidth: 100,
                                render: (company) => (
                                    <span className={`whitespace-nowrap font-pmedium ${daysLeftClass(company)}`}>
                                        {daysLeftLabel(company)}
                                    </span>
                                ),
                            },
                            {
                                key: "poc",
                                header: "Point of Contact",
                                minWidth: 180,
                                render: (company) => (
                                    <div className="min-w-0">
                                        <p className="max-w-[200px] truncate text-slate-700">
                                            {company.pocName || "-"}
                                        </p>
                                        <p className="max-w-[200px] truncate text-[10px] text-slate-400">
                                            {company.pocEmail || "No email on file"}
                                        </p>
                                    </div>
                                ),
                            },
                        ]}
                        actions={(company, index) => (
                            <div data-tour={index === 0 ? "host-companies-row-actions" : undefined} className="flex items-center justify-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => handleViewHostCompany(company)}
                                    title="View details"
                                    aria-label={`View details for ${company.companyName || "company"}`}
                                    className="rounded-lg bg-slate-100 p-2 text-slate-600 transition hover:bg-blue-100 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                                >
                                    <Eye size={14} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        navigate(
                                            `/dashboard/host-companies/edit-company/${company.companyId}`,
                                            {
                                                state: {
                                                    companyId: company.companyId,
                                                    companyName: company.companyName,
                                                },
                                            },
                                        )
                                    }
                                    title="Edit company"
                                    aria-label={`Edit ${company.companyName || "company"}`}
                                    className="rounded-lg bg-slate-100 p-2 text-slate-600 transition hover:bg-amber-100 hover:text-amber-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/40"
                                >
                                    <Pencil size={14} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setHistoryCompany(company)}
                                    title="Plan history"
                                    aria-label={`Plan history of ${company.companyName || "company"}`}
                                    className="rounded-lg bg-slate-100 p-2 text-slate-600 transition hover:bg-sky-100 hover:text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
                                >
                                    <History size={14} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => openFreeDays(company)}
                                    title={company.bonusTrialOffer?.active ? "Free days offered, not claimed yet" : "Give free days"}
                                    aria-label={`Give free days to ${company.companyName || "company"}`}
                                    className={`rounded-lg p-2 transition hover:bg-violet-100 hover:text-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 ${company.bonusTrialOffer?.active ? "bg-violet-100 text-violet-700" : "bg-slate-100 text-slate-600"}`}
                                >
                                    <Gift size={14} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => toggleCompanyAccess(company)}
                                    title={company.isAccessDisabled ? "Enable access" : "Disable access"}
                                    aria-label={`${company.isAccessDisabled ? "Enable" : "Disable"} access for ${company.companyName || "company"}`}
                                    className={`rounded-lg bg-slate-100 p-2 text-slate-600 transition focus-visible:outline-none focus-visible:ring-2 ${company.isAccessDisabled
                                        ? "hover:bg-emerald-100 hover:text-emerald-700 focus-visible:ring-emerald-500/40"
                                        : "hover:bg-rose-100 hover:text-rose-700 focus-visible:ring-rose-500/40"}`}
                                >
                                    {company.isAccessDisabled ? <CheckCircle2 size={14} /> : <Ban size={14} />}
                                </button>
                            </div>
                        )}
                    />

                    {filteredCompanies.length > 0 && (
                        <p className="text-[10px] font-pmedium uppercase tracking-widest text-slate-400">
                            Showing {filteredCompanies.length} of {companies.length} companies
                        </p>
                    )}
                </div>
            </PageFrame>

            {confirmDisable ? (
                <div
                    className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center z-50 p-3"
                    onClick={() => setConfirmDisable(null)}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="disable-access-title"
                        className="bg-white rounded-[2rem] max-w-md w-full shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200 border border-white/70"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className="p-5 sm:p-6 border-b border-slate-100 bg-rose-50/40 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <h2 id="disable-access-title" className="text-base lg:text-lg font-pmedium tracking-tight text-slate-800 truncate">
                                    Disable access
                                </h2>
                                <p className="text-xs font-pmedium text-slate-500 mt-1 truncate">
                                    {confirmDisable.companyName}
                                </p>
                            </div>
                            <button
                                type="button"
                                aria-label="Close"
                                onClick={() => setConfirmDisable(null)}
                                className="w-8 h-8 bg-white border border-slate-200 rounded-xl flex items-center justify-center text-slate-400 shadow-sm hover:text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
                            >
                                <X size={16} />
                            </button>
                        </div>
                        <div className="p-5 sm:p-6 space-y-5 bg-white">
                            <p className="text-[12px] font-pmedium text-slate-600">
                                All users and tenant employees of <strong>{confirmDisable.companyName}</strong> will
                                be signed out of the Host Panel and can&apos;t log in until you enable access again.
                                Its website, listings and billing are not affected.
                            </p>
                            <div className="flex justify-end gap-3">
                                <button
                                    type="button"
                                    className="px-4 py-2.5 text-[11px] font-pmedium uppercase tracking-wider rounded-2xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-all"
                                    onClick={() => setConfirmDisable(null)}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    className="px-4 py-2.5 text-[11px] font-pmedium uppercase tracking-wider rounded-2xl bg-rose-600 text-white shadow-sm hover:bg-rose-700 active:scale-95 transition-all"
                                    onClick={() => {
                                        updateCompanyAccess({ companyId: confirmDisable.companyId, isAccessDisabled: true });
                                        setConfirmDisable(null);
                                    }}
                                >
                                    Disable
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            ) : null}

            {historyCompany ? (
                <PlanHistoryModal company={historyCompany} onClose={() => setHistoryCompany(null)} />
            ) : null}

            {freeDaysCompany ? (
                <div
                    className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center z-50 p-3"
                    onClick={() => setFreeDaysCompany(null)}
                >
                    <form
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="free-days-title"
                        className="bg-white rounded-[2rem] max-w-md w-full shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200 border border-white/70"
                        onClick={(event) => event.stopPropagation()}
                        onSubmit={(event) => {
                            event.preventDefault();
                            saveFreeDaysOffer({
                                companyId: freeDaysCompany.companyId,
                                active: true,
                                durationDays: Number(freeDays),
                            });
                        }}
                    >
                        <div className="p-5 sm:p-6 border-b border-slate-100 bg-violet-50/40 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <h2 id="free-days-title" className="text-base lg:text-lg font-pmedium tracking-tight text-slate-800 truncate">
                                    Give free days
                                </h2>
                                <p className="text-xs font-pmedium text-slate-500 mt-1 truncate">
                                    {freeDaysCompany.companyName}
                                </p>
                            </div>
                            <button
                                type="button"
                                aria-label="Close"
                                onClick={() => setFreeDaysCompany(null)}
                                className="w-8 h-8 bg-white border border-slate-200 rounded-xl flex items-center justify-center text-slate-400 shadow-sm hover:text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
                            >
                                <X size={16} />
                            </button>
                        </div>
                        <div className="p-5 sm:p-6 space-y-5 bg-white">
                            <p className="text-[12px] font-pmedium text-slate-600">
                                Now on <strong>{getCurrentPlanLabel(freeDaysCompany)}</strong>, ends{" "}
                                {formatDate(freeDaysCompany.planExpiryDate)}. The host sees a banner to claim the days.
                                They extend the current plan, or bring back the plan that expired, with the same
                                modules and team.
                            </p>
                            <label className="flex items-center gap-3 text-[12px] font-pmedium text-slate-700">
                                Free days
                                <input
                                    type="number"
                                    min={1}
                                    max={365}
                                    step={1}
                                    required
                                    autoFocus
                                    value={freeDays}
                                    onChange={(event) => setFreeDays(event.target.value)}
                                    className="w-24 rounded-xl border border-slate-200 px-3 py-2 text-right text-[12px] font-pmedium"
                                />
                            </label>
                            {freeDaysCompany.bonusTrialOffer?.active ? (
                                <p className="text-[11px] font-pmedium text-violet-700">
                                    {freeDaysCompany.bonusTrialOffer.durationDays} days are already offered and not claimed yet.
                                </p>
                            ) : freeDaysCompany.bonusTrialOffer?.claimedAt ? (
                                <p className="text-[11px] font-pmedium text-slate-500">
                                    Last claimed {freeDaysCompany.bonusTrialOffer.durationDays} days on{" "}
                                    {formatDate(freeDaysCompany.bonusTrialOffer.claimedAt)}.
                                </p>
                            ) : null}
                            <div className="flex justify-end gap-3">
                                <button
                                    type="button"
                                    disabled={isSavingFreeDays}
                                    className="px-4 py-2.5 text-[11px] font-pmedium uppercase tracking-wider rounded-2xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-all disabled:opacity-50"
                                    onClick={() =>
                                        freeDaysCompany.bonusTrialOffer?.active
                                            ? saveFreeDaysOffer({ companyId: freeDaysCompany.companyId, active: false })
                                            : setFreeDaysCompany(null)
                                    }
                                >
                                    {freeDaysCompany.bonusTrialOffer?.active ? "Remove offer" : "Cancel"}
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSavingFreeDays}
                                    className="px-4 py-2.5 text-[11px] font-pmedium uppercase tracking-wider rounded-2xl bg-[#2563EB] text-white shadow-sm hover:bg-blue-700 active:scale-95 transition-all disabled:opacity-50"
                                >
                                    {freeDaysCompany.bonusTrialOffer?.active ? "Update offer" : "Offer free days"}
                                </button>
                            </div>
                        </div>
                    </form>
                </div>
            ) : null}

            {isViewModalOpen && selectedCompany ? (
                <div className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center z-50 p-3" onClick={() => { setIsViewModalOpen(false); setSelectedCompanyDetail(null); }}>
                    <div
                        className="bg-white rounded-[2rem] max-w-xl w-full shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200 border border-white/70 max-h-[90vh]"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="p-5 sm:p-6 border-b border-slate-100 bg-blue-50/30 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="w-11 h-11 rounded-full flex items-center justify-center shadow-sm shrink-0 bg-[#2563EB] text-white">
                                    <Eye size={18} />
                                </div>
                                <div className="min-w-0">
                                    <h2 className="text-base lg:text-lg font-pmedium tracking-tight text-slate-800 truncate">{selectedCompany.companyName || "Company Details"}</h2>
                                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                                        <span className={statusPillClass(selectedCompany.isRegistered ? "Active" : "Inactive")}>
                                            {selectedCompany.isRegistered ? "Registered" : "Not Registered"}
                                        </span>
                                        <span className={statusPillClass(selectedCompany.isAccessDisabled ? "Inactive" : "Active")}>
                                            Access {selectedCompany.isAccessDisabled ? "Inactive" : "Active"}
                                        </span>
                                    </div>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => { setIsViewModalOpen(false); setSelectedCompanyDetail(null); }}
                                className="w-8 h-8 bg-white border border-slate-200 rounded-xl flex items-center justify-center text-slate-400 shadow-sm hover:text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto bg-white">
                            <div>
                                <h3 className="text-[10px] font-pmedium text-slate-500 uppercase tracking-widest border-b border-slate-100 pb-2 mb-3">Company Details</h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/60 p-4 rounded-2xl border border-slate-100">
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">Company Name</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">{selectedCompany.companyName || "-"}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">Industry</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">{selectedCompany.industry || "-"}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">Country</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">{selectedCompany.companyCountry || "-"}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">State</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">{selectedCompany.companyState || "-"}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">City</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">{selectedCompany.companyCity || "-"}</p>
                                    </div>
                                </div>
                            </div>

                            <div>
                                <h3 className="text-[10px] font-pmedium text-slate-500 uppercase tracking-widest border-b border-slate-100 pb-2 mb-3">Account Details</h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/60 p-4 rounded-2xl border border-slate-100">
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">Current Plan</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">{getCurrentPlanLabel(selectedCompany)}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">Subscription</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">
                                            <span className={statusPillClass(getCurrentSubscriptionLabel(selectedCompany))}>{getCurrentSubscriptionLabel(selectedCompany)}</span>
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">Status</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">
                                            <span className={statusPillClass(formatLabel(selectedCompany?.status || "unknown"))}>{formatLabel(selectedCompany?.status || "unknown")}</span>
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">Plan Start</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">{formatDate(selectedCompany?.planStartDate)}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">Plan End</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">{formatDate(selectedCompany?.planExpiryDate)}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">POC Name</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">{selectedCompany.pocName || "-"}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">POC Email</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">{selectedCompany.pocEmail || "-"}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">POC Phone</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">{selectedCompany.pocPhone || "-"}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">Trial Start</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">{formatDateTime(selectedCompany?.trialStartAt)}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">Trial End</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">{formatDateTime(selectedCompany?.trialEndAt)}</p>
                                    </div>
                                    <div>
                                        <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">Raw Status (Stripe)</p>
                                        <p className="text-[12px] font-pmedium text-slate-900">{formatLabel(selectedCompany?.subscriptionStatus || "-")}</p>
                                    </div>
                                    {selectedCompany?.comment && (
                                        <div className="sm:col-span-2">
                                            <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">Comment</p>
                                            <p className="text-[12px] font-pmedium text-slate-900">{selectedCompany.comment}</p>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <PlanHistorySection companyId={selectedCompany?.companyId} />
                        </div>

                        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 p-4 sm:flex-row sm:justify-end">
                            <button
                                type="button"
                                onClick={() => { setIsViewModalOpen(false); setSelectedCompanyDetail(null); }}
                                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[12px] font-pmedium text-slate-600 transition hover:bg-slate-100"
                            >
                                Close
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const company = selectedCompany;
                                    setIsViewModalOpen(false);
                                    setSelectedCompanyDetail(null);
                                    navigate(
                                        `/dashboard/host-companies/edit-company/${company.companyId}`,
                                        { state: { companyId: company.companyId, companyName: company.companyName } },
                                    );
                                }}
                                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2.5 text-[12px] font-pmedium text-white transition hover:bg-blue-700"
                            >
                                <Pencil size={13} />
                                Edit company
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    );
};

const PLAN_EVENTS = {
    joined: { title: (e) => (e.plan ? "Started on Basic Plan" : "Signed up, no unit yet"), dot: "bg-slate-400" },
    trial_started: { title: () => "Free trial started", dot: "bg-blue-500" },
    purchased: { title: (e) => `${PLAN_LABELS[e.plan]} purchased`, dot: "bg-emerald-500" },
    renewal: { title: (e) => `${PLAN_LABELS[e.plan]} renewed`, dot: "bg-emerald-500" },
    upgrade: { title: (e) => `Upgraded to ${PLAN_LABELS[e.plan]}`, dot: "bg-emerald-500" },
    downgrade: { title: (e) => `Changed to ${PLAN_LABELS[e.plan]}`, dot: "bg-amber-500" },
    activated_by_staff: { title: (e) => `${PLAN_LABELS[e.plan]} activated by WoNo`, dot: "bg-emerald-500" },
    renewal_canceled: { title: () => "Auto renewal cancelled", dot: "bg-amber-500" },
    free_days_offered: { title: (e) => `${e.days} free days offered by WoNo`, dot: "bg-violet-500" },
    free_days_removed: { title: () => "Free days offer removed", dot: "bg-slate-400" },
    free_days_claimed: { title: (e) => `${e.days} free days claimed`, dot: "bg-violet-500" },
    expired: { title: (e) => `${PLAN_LABELS[e.plan] || "Plan"} expired`, dot: "bg-rose-500" },
    moved_to_basic: { title: () => "Moved to Basic, only the founder can sign in", dot: "bg-rose-500" },
};

// Everything that happened to a company's plan, from first signup to now.
const PlanHistoryModal = ({ company, onClose }) => {
    const axiosPrivate = useAxiosPrivate();
    const { data: timeline = [], isLoading, isError } = useQuery({
        queryKey: ["hostCompanyPlanTimeline", company.companyId],
        queryFn: async () =>
            (await axiosPrivate.get(`/api/hosts/host-companies/${company.companyId}/plan-history`)).data.timeline,
        staleTime: 0,
    });
    const subscription = getCurrentSubscriptionLabel(company);
    const summary = [
        ["Current plan", getCurrentPlanLabel(company)],
        ["Subscription", <span key="status" className={statusPillClass(subscription)}>{subscription}</span>],
        ["Plan dates", `${formatDate(company.planStartDate)} – ${formatDate(company.planExpiryDate)}`],
        ["Days left", daysLeftLabel(company)],
    ];

    return (
        <div
            className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center z-50 p-3"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="plan-history-title"
                className="bg-white rounded-[2rem] max-w-xl w-full max-h-[90vh] shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200 border border-white/70"
                onClick={(event) => event.stopPropagation()}
            >
                <div className="p-5 sm:p-6 border-b border-slate-100 bg-blue-50/30 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        <h2 id="plan-history-title" className="text-base lg:text-lg font-pmedium tracking-tight text-slate-800 truncate">
                            Plan history
                        </h2>
                        <p className="text-xs font-pmedium text-slate-500 mt-1 truncate">{company.companyName}</p>
                    </div>
                    <button
                        type="button"
                        autoFocus
                        aria-label="Close"
                        onClick={onClose}
                        className="w-8 h-8 bg-white border border-slate-200 rounded-xl flex items-center justify-center text-slate-400 shadow-sm hover:text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
                    >
                        <X size={16} />
                    </button>
                </div>

                <div className="p-5 sm:p-6 space-y-5 overflow-y-auto">
                    <div className="grid grid-cols-2 gap-4 bg-slate-50/60 p-4 rounded-2xl border border-slate-100">
                        {summary.map(([label, value]) => (
                            <div key={label}>
                                <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">{label}</p>
                                <div className="text-[12px] font-pmedium text-slate-900">{value}</div>
                            </div>
                        ))}
                    </div>

                    {isLoading ? (
                        <p className="text-[12px] text-slate-400">Loading…</p>
                    ) : isError ? (
                        <p role="alert" className="text-[12px] text-rose-600">Failed to load the plan history.</p>
                    ) : (
                        <ol className="ml-1.5 border-l border-slate-200">
                            {timeline.map((entry, index) => {
                                const event = PLAN_EVENTS[entry.type];
                                const details = [
                                    entry.periodEnd &&
                                        `${formatDate(entry.periodStart || entry.at)} – ${formatDate(entry.periodEnd)}`,
                                    entry.amount > 0 && `$${entry.amount} ${entry.billingCycle || ""}`.trim(),
                                    entry.byEmail && `by ${entry.byEmail}`,
                                ].filter(Boolean);
                                return (
                                    <li key={`${entry.type}-${entry.at}-${index}`} className="relative pb-4 pl-5 last:pb-0">
                                        <span
                                            className={`absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${event?.dot || "bg-slate-400"}`}
                                        />
                                        <div className="flex items-start justify-between gap-3">
                                            <p className="text-[12px] font-pmedium text-slate-800">
                                                {event ? event.title(entry) : formatLabel(entry.type)}
                                            </p>
                                            <p className="shrink-0 text-[11px] text-slate-500">{formatDate(entry.at)}</p>
                                        </div>
                                        {details.length || entry.invoiceUrl ? (
                                            <p className="mt-0.5 text-[11px] text-slate-500 break-words">
                                                {details.join(" · ")}
                                                {entry.invoiceUrl ? (
                                                    <>
                                                        {details.length ? " · " : ""}
                                                        <a
                                                            href={entry.invoiceUrl}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="text-blue-600 hover:text-blue-700"
                                                        >
                                                            Invoice
                                                        </a>
                                                    </>
                                                ) : null}
                                            </p>
                                        ) : null}
                                    </li>
                                );
                            })}
                        </ol>
                    )}
                </div>
            </div>
        </div>
    );
};

// Full history of every plan payment attempt for this company (not just the
// latest) — initial purchase, renewals, upgrades/downgrades — each with its
// status, amount, and Stripe invoice link where one exists.
const PlanHistorySection = ({ companyId }) => {
    const axiosPrivate = useAxiosPrivate();
    const { data, isLoading } = useQuery({
        queryKey: ["hostCompanyPlanHistory", companyId],
        enabled: Boolean(companyId),
        queryFn: async () => {
            const response = await axiosPrivate.get(
                `/api/hosts/host-companies/${companyId}/plan-history`,
            );
            return response?.data?.history || [];
        },
    });
    const history = data || [];

    return (
        <div>
            <h3 className="text-[10px] font-pmedium text-slate-500 uppercase tracking-widest border-b border-slate-100 pb-2 mb-3">
                Plan History
            </h3>
            {isLoading ? (
                <p className="text-[11px] text-slate-400">Loading…</p>
            ) : history.length === 0 ? (
                <p className="text-[11px] text-slate-400">No plan payments yet.</p>
            ) : (
                <div className="space-y-1.5">
                    {history.map((entry) => (
                        <div
                            key={entry._id}
                            className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-slate-100 bg-slate-50/60"
                        >
                            <div className="min-w-0">
                                <p className="text-[12px] font-pmedium text-slate-800">
                                    {PLAN_LABELS[entry.plan] || formatLabel(entry.plan)}{" "}
                                    <span className="text-slate-400 font-normal">
                                        ({formatLabel(entry.changeType)})
                                    </span>
                                </p>
                                <p className="text-[10px] text-slate-400">
                                    {entry.status === "paid"
                                        ? `Paid ${formatDate(entry.paidAt)}`
                                        : `Requested ${formatDate(entry.createdAt)}`}
                                    {entry.periodStart && entry.periodEnd
                                        ? ` · Covers ${formatDate(entry.periodStart)} – ${formatDate(entry.periodEnd)}`
                                        : ""}
                                </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <span
                                    className={statusPillClass(
                                        entry.status === "paid" ? "Paid" : "Pending",
                                    )}
                                >
                                    {entry.status === "paid" ? "Paid" : "Pending"}
                                </span>
                                <span className="text-[12px] font-pmedium text-slate-700">
                                    ${entry.amount}
                                </span>
                                {entry.hostedInvoiceUrl && (
                                    <a
                                        href={entry.hostedInvoiceUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-blue-600 hover:text-blue-700"
                                        title="View invoice"
                                    >
                                        <FileText size={14} />
                                    </a>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default HostCompanies;
