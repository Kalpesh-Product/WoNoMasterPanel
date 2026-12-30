import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  Clock3,
  CreditCard,
  ExternalLink,
  FileText,
  Percent,
  RefreshCw,
  Save,
} from "lucide-react";
import { toast } from "sonner";
import DataTable from "../../../components/Tables/DataTable";
import PageFrame from "../../../components/Pages/PageFrame";
import useAxiosPrivate from "../../../hooks/useAxiosPrivate";

const emptyTier = { monthlyPrice: 0, annualPrice: 0, leadAllowance: 0, isActive: true };
const initialSettings = {
  currency: "USD",
  responseExpiryHours: 24,
  quoteResponseExpiryHours: 24,
  visaServiceCommissionPercent: 10,
  plans: {
    free: { ...emptyTier, leadAllowance: 5 },
    starter: { ...emptyTier, monthlyPrice: 50, annualPrice: 504, leadAllowance: 10 },
    growth: { ...emptyTier, leadAllowance: 25 },
  },
};

const PLAN_ORDER = ["free", "starter", "growth"];
const planLabels = { free: "Free", starter: "Starter", growth: "Customise" };
const planDescriptions = {
  free: "Default entry plan for newly approved partners.",
  starter: "Paid plan for partners handling a growing lead pipeline.",
  growth: "Flexible paid plan for higher lead volumes and custom pricing.",
};

const inputClass =
  "mt-1.5 h-10 w-full rounded-lg border border-slate-200/60 bg-white px-3.5 text-[12px] font-pmedium text-[#0F172A] outline-none transition-all focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400";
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

const formatDate = (value) => {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
};

const getPlanPeriod = (payment) => {
  const start = payment.periodStart || payment.paidAt;
  if (!start) return { start: null, end: null, daysLeft: null };

  const startDate = new Date(start);
  if (Number.isNaN(startDate.getTime())) return { start: null, end: null, daysLeft: null };

  let endDate = payment.periodEnd ? new Date(payment.periodEnd) : null;
  if (!endDate || Number.isNaN(endDate.getTime())) {
    endDate = new Date(startDate);
    if (payment.billingCycle === "annual") endDate.setFullYear(endDate.getFullYear() + 1);
    else endDate.setMonth(endDate.getMonth() + 1);
  }

  return {
    start: startDate,
    end: endDate,
    daysLeft: Math.max(0, Math.ceil((endDate.getTime() - Date.now()) / 86400000)),
    expired: endDate.getTime() < Date.now(),
  };
};

const NumberField = ({ label, value, min = 0, max, disabled, onChange, hint }) => (
  <label className="block text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
    {label}
    <input
      type="number"
      min={min}
      max={max}
      disabled={disabled}
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      className={inputClass}
    />
    {hint ? <span className="mt-1.5 block text-[9px] font-pmedium normal-case tracking-normal text-slate-400">{hint}</span> : null}
  </label>
);

const MetricCard = ({ label, value, helper, icon: Icon, tone }) => {
  const tones = {
    blue: {
      border: "border-l-blue-500",
      label: "text-blue-600",
      icon: "bg-blue-50 text-blue-600",
    },
    indigo: {
      border: "border-l-indigo-500",
      label: "text-indigo-600",
      icon: "bg-indigo-50 text-indigo-600",
    },
    emerald: {
      border: "border-l-emerald-500",
      label: "text-emerald-600",
      icon: "bg-emerald-50 text-emerald-600",
    },
    amber: {
      border: "border-l-amber-500",
      label: "text-amber-600",
      icon: "bg-amber-50 text-amber-600",
    },
  }[tone];

  return (
    <div
      className={`flex min-w-0 items-center justify-between rounded-[2rem] border border-slate-100 border-l-4 bg-white p-5 shadow-sm ${tones.border}`}
    >
      <div className="min-w-0">
        <p className={`mb-1 text-[10px] font-pmedium uppercase tracking-widest ${tones.label}`}>
          {label}
        </p>
        <p className="truncate text-[15px] font-pmedium text-slate-900">{value}</p>
        <p className="mt-1 truncate text-[9px] font-pmedium text-slate-400">{helper}</p>
      </div>
      <span className={`ml-3 shrink-0 rounded-2xl p-2 ${tones.icon}`}>
        <Icon size={16} />
      </span>
    </div>
  );
};

const PartnerPlanPricing = () => {
  const axiosPrivate = useAxiosPrivate();
  const [settings, setSettings] = useState(initialSettings);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [paymentSearch, setPaymentSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [settingsResponse, paymentsResponse] = await Promise.all([
        axiosPrivate.get("/api/onboarded-partners/plan-settings"),
        axiosPrivate.get("/api/onboarded-partners/plan-payments"),
      ]);
      if (settingsResponse.data?.data) setSettings(settingsResponse.data.data);
      setPayments(Array.isArray(paymentsResponse.data?.data) ? paymentsResponse.data.data : []);
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not load partner plan settings.");
    } finally {
      setLoading(false);
    }
  }, [axiosPrivate]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateTier = (plan, field, value) => {
    setSettings((current) => ({
      ...current,
      plans: {
        ...current.plans,
        [plan]: { ...current.plans[plan], [field]: value },
      },
    }));
  };

  const save = async () => {
    setSaving(true);
    try {
      const response = await axiosPrivate.patch("/api/onboarded-partners/plan-settings", settings);
      setSettings(response.data.data);
      toast.success(response.data.message || "Partner plan settings saved.");
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not save partner plan settings.");
    } finally {
      setSaving(false);
    }
  };

  const paidPayments = useMemo(() => payments.filter((payment) => payment.status === "paid"), [payments]);
  const pendingCount = useMemo(() => payments.filter((payment) => payment.status === "pending").length, [payments]);
  const paidRevenue = useMemo(
    () => paidPayments.reduce((total, payment) => total + Number(payment.amount || 0), 0),
    [paidPayments],
  );
  const visiblePayments = useMemo(() => {
    const query = paymentSearch.trim().toLowerCase();
    return paidPayments.filter((payment) => {
      const matchesSearch = !query || [
        payment.partnerId?.fullName,
        payment.partnerId?.email,
        payment.plan,
        payment.billingCycle,
        payment.stripeCheckoutSessionId,
      ].some((value) => String(value || "").toLowerCase().includes(query));
      return matchesSearch;
    });
  }, [paidPayments, paymentSearch]);

  return (
    <div className="min-h-full p-2 text-[12px] text-[#0F172A] lg:p-2.5">
      <PageFrame>
        <div className="flex flex-col gap-4 font-sans text-slate-700">
          <div className="mb-1 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex flex-col gap-1.5">
              <h1 className="text-title font-pmedium uppercase text-primary">
                Partner Plan & Pricing
              </h1>
              <p className="max-w-3xl text-xs font-pmedium text-slate-500">
                Manage partner subscription rates, monthly lead limits, response deadlines, and the commission applied to new Visa Support quotes.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-pmedium text-slate-600 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-200 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
                {loading ? "Refreshing..." : "Refresh"}
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving || loading}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-[11px] font-pmedium text-white shadow-sm transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Save size={13} />
                {saving ? "Saving..." : "Save Settings"}
              </button>
            </div>
          </div>

          {loading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[1, 2, 3, 4].map((item) => (
                  <div
                    key={item}
                    className="h-28 animate-pulse rounded-[2rem] border border-slate-100 bg-white shadow-sm"
                  />
                ))}
              </div>
              <div className="h-56 animate-pulse rounded-2xl border border-slate-100 bg-white shadow-sm" />
              <div className="h-80 animate-pulse rounded-2xl border border-slate-100 bg-white shadow-sm" />
            </div>
          ) : (
            <>
              <section className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
                <MetricCard
                  label="Partner Response"
                  value={`${settings.responseExpiryHours} hours`}
                  helper="Before client can reselect"
                  icon={Clock3}
                  tone="blue"
                />
                <MetricCard
                  label="Quote Submission"
                  value={`${settings.quoteResponseExpiryHours} hours`}
                  helper="After accepting a lead"
                  icon={CalendarClock}
                  tone="indigo"
                />
                <MetricCard
                  label="Paid Upgrades"
                  value={paidPayments.length}
                  helper={formatCurrency(paidRevenue, settings.currency)}
                  icon={CheckCircle2}
                  tone="emerald"
                />
                <MetricCard
                  label="Pending Checkout"
                  value={pendingCount}
                  helper="Awaiting Stripe payment"
                  icon={CreditCard}
                  tone="amber"
                />
              </section>

              <section className="space-y-4 rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
                <div>
                  <h2 className="text-[13px] font-pmedium text-slate-700">Operational Settings</h2>
                  <p className="mt-1 text-[10px] font-pmedium text-slate-500">
                    These values apply to new partner selections and newly submitted quotes. Existing deadlines and quote fees remain unchanged.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <label className="block text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
                    Billing currency
                    <input
                      value={settings.currency}
                      maxLength={3}
                      onChange={(event) =>
                        setSettings((current) => ({
                          ...current,
                          currency: event.target.value.toUpperCase(),
                        }))
                      }
                      className={inputClass}
                    />
                    <span className="mt-1.5 block text-[9px] font-pmedium normal-case tracking-normal text-slate-400">
                      Three-letter ISO currency code
                    </span>
                  </label>
                  <NumberField
                    label="Partner response expiry"
                    min={1}
                    max={168}
                    value={settings.responseExpiryHours}
                    onChange={(value) =>
                      setSettings((current) => ({ ...current, responseExpiryHours: value }))
                    }
                    hint="Hours allowed to accept or reject"
                  />
                  <NumberField
                    label="Quote submission expiry"
                    min={1}
                    max={168}
                    value={settings.quoteResponseExpiryHours}
                    onChange={(value) =>
                      setSettings((current) => ({
                        ...current,
                        quoteResponseExpiryHours: value,
                      }))
                    }
                    hint="Hours allowed to send or revise a quote"
                  />
                  <NumberField
                    label="Visa quote commission"
                    min={0}
                    max={100}
                    value={settings.visaServiceCommissionPercent}
                    onChange={(value) =>
                      setSettings((current) => ({
                        ...current,
                        visaServiceCommissionPercent: value,
                      }))
                    }
                    hint="WONO platform fee percentage"
                  />
                </div>
                <div className="flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-3 text-[10px] font-pmedium leading-5 text-amber-800">
                  <Percent size={14} className="mt-0.5 shrink-0" />
                  The commission is locked when a partner submits a quote. Changing it here never changes a quote already sent to a client.
                </div>
              </section>

              <section>
                <div className="mb-3">
                  <h2 className="text-[13px] font-pmedium text-slate-700">Partner Plans</h2>
                  <p className="mt-1 text-[10px] font-pmedium text-slate-500">
                    Configure subscription pricing and the monthly number of leads available to each plan.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
                  {PLAN_ORDER.map((plan) => {
                    const tier = settings.plans?.[plan] || initialSettings.plans[plan];
                    const isFree = plan === "free";
                    return (
                      <article
                        key={plan}
                        className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"
                      >
                      <div className="flex min-h-14 items-start justify-between gap-3">
                        <div>
                          <h3 className="text-[14px] font-pmedium text-slate-900">{planLabels[plan]}</h3>
                          <p className="mt-1 text-[10px] font-pmedium leading-4 text-slate-500">{planDescriptions[plan]}</p>
                        </div>
                        {isFree ? (
                          <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-wider text-blue-700">Default</span>
                        ) : (
                          <button type="button" role="switch" aria-checked={tier.isActive} onClick={() => updateTier(plan, "isActive", !tier.isActive)} className={`rounded-full border px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-wider transition ${tier.isActive ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-100 text-slate-500"}`}>
                            {tier.isActive ? "Active" : "Disabled"}
                          </button>
                        )}
                      </div>
                      <div className="mt-4 space-y-4 border-t border-slate-200 pt-4">
                        <NumberField label={`Monthly price (${settings.currency})`} disabled={isFree} value={tier.monthlyPrice} onChange={(value) => updateTier(plan, "monthlyPrice", value)} />
                        <NumberField label={`Annual price (${settings.currency})`} disabled={isFree} value={tier.annualPrice} onChange={(value) => updateTier(plan, "annualPrice", value)} />
                        <NumberField label="Monthly lead allowance" value={tier.leadAllowance} onChange={(value) => updateTier(plan, "leadAllowance", value)} />
                      </div>
                      {!isFree && (!tier.monthlyPrice || !tier.annualPrice) ? (
                        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[9px] font-pmedium leading-4 text-amber-700">
                          A zero price keeps that billing option in manual-review mode instead of opening Stripe Checkout.
                        </p>
                      ) : null}
                      </article>
                    );
                  })}
                </div>
              </section>

              <section>
                <div className="mb-3">
                  <h2 className="text-[13px] font-pmedium text-slate-700">Purchased Partner Plans</h2>
                  <p className="mt-1 text-[10px] font-pmedium text-slate-500">
                    Confirmed partner subscriptions with their billing period, remaining validity, and Stripe invoice.
                  </p>
                </div>
                <DataTable
                rows={visiblePayments}
                rowKey={(payment) => payment._id || payment.stripeCheckoutSessionId}
                minWidth={1240}
                searchValue={paymentSearch}
                onSearchChange={setPaymentSearch}
                searchPlaceholder="Search purchased partner or plan..."
                emptyIcon={CreditCard}
                emptyText={paymentSearch ? "No purchased plans match this search." : "Partners who purchase a paid plan will appear here."}
                columns={[
                  { key: "partner", header: "Partner", minWidth: 220, render: (payment) => <div><p className="font-pmedium text-slate-900">{payment.partnerId?.fullName || "--"}</p><p className="mt-0.5 text-[10px] text-slate-400">{payment.partnerId?.email || "--"}</p></div> },
                  { key: "plan", header: "Plan", render: (payment) => planLabels[payment.plan] || payment.plan },
                  { key: "cycle", header: "Billing Cycle", render: (payment) => <span className="capitalize">{payment.billingCycle || "--"}</span> },
                  { key: "amount", header: "Amount", render: (payment) => <span className="font-pmedium text-slate-900">{formatCurrency(payment.amount, payment.currency)}</span> },
                  {
                    key: "startDate",
                    header: "Start Date",
                    render: (payment) => formatDate(getPlanPeriod(payment).start),
                  },
                  {
                    key: "endDate",
                    header: "End Date",
                    render: (payment) => formatDate(getPlanPeriod(payment).end),
                  },
                  {
                    key: "daysLeft",
                    header: "Days Left",
                    render: (payment) => {
                      const period = getPlanPeriod(payment);
                      if (period.daysLeft === null) return "--";
                      const tone = period.expired
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : period.daysLeft <= 7
                          ? "border-amber-200 bg-amber-50 text-amber-700"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700";
                      return (
                        <span className={`inline-flex whitespace-nowrap rounded-full border px-3 py-1 text-[9px] font-pmedium uppercase tracking-wider ${tone}`}>
                          {period.expired ? "Expired" : `${period.daysLeft} days`}
                        </span>
                      );
                    },
                  },
                  {
                    key: "invoice",
                    header: "Invoice",
                    render: (payment) => {
                      const invoiceUrl = payment.hostedInvoiceUrl || payment.invoicePdfUrl;
                      return invoiceUrl ? (
                        <a
                          href={invoiceUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(event) => event.stopPropagation()}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[10px] font-pmedium text-blue-700 transition hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-200"
                        >
                          <FileText size={13} />
                          View
                          <ExternalLink size={11} />
                        </a>
                      ) : (
                        <span className="whitespace-nowrap text-[10px] font-pmedium text-slate-400">Not available</span>
                      );
                    },
                  },
                ]}
                />
              </section>
            </>
          )}
        </div>
      </PageFrame>
    </div>
  );
};

export default PartnerPlanPricing;
