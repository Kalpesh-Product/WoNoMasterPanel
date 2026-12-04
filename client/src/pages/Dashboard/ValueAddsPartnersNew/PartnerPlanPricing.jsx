import { useCallback, useEffect, useMemo, useState } from "react";
import { Clock3, CreditCard, RefreshCw, Save, Users } from "lucide-react";
import { toast } from "sonner";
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

const planLabels = { free: "Free", starter: "Starter", growth: "Customise" };

const NumberField = ({ label, value, min = 0, max, disabled, onChange }) => (
  <label className="block text-[11px] font-pmedium uppercase tracking-[0.08em] text-slate-500">
    {label}
    <input
      type="number"
      min={min}
      max={max}
      disabled={disabled}
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[12px] text-slate-800 outline-none focus:border-blue-500 disabled:bg-slate-100 disabled:text-slate-400"
    />
  </label>
);

const PartnerPlanPricing = () => {
  const axiosPrivate = useAxiosPrivate();
  const [settings, setSettings] = useState(initialSettings);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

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

  const paidCount = useMemo(() => payments.filter((payment) => payment.status === "paid").length, [payments]);
  const pendingCount = useMemo(() => payments.filter((payment) => payment.status === "pending").length, [payments]);

  return (
    <div className="flex flex-col gap-4 font-pmedium">
      <section className="overflow-hidden rounded-xl border border-blue-100 bg-white">
        <div className="flex flex-col gap-4 bg-gradient-to-r from-[#eef6ff] via-white to-[#f2fbff] px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[10px] uppercase tracking-[0.14em] text-blue-600">Partner Panel</p>
            <h1 className="mt-1 text-[22px] text-[#1E3D73]">Plan & Pricing</h1>
            <p className="mt-1 text-[11px] font-pregular text-slate-500">Control partner subscription pricing, lead allowances and the time allowed to respond to a selected lead.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[11px] text-slate-600 disabled:opacity-50"><RefreshCw size={14} className={loading ? "animate-spin" : ""} />Refresh</button>
            <button type="button" onClick={() => void save()} disabled={saving || loading} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-[11px] text-white hover:bg-blue-700 disabled:opacity-50"><Save size={14} />{saving ? "Saving..." : "Save Settings"}</button>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-l-4 border-slate-200 border-l-blue-500 bg-white p-4"><div className="flex items-center justify-between"><div><p className="text-[9px] uppercase tracking-widest text-blue-600">Response SLA</p><p className="mt-1 text-xl text-slate-900">{settings.responseExpiryHours} hours</p><p className="mt-1 text-[10px] font-pregular text-slate-400">Then the client may choose again</p></div><span className="rounded-lg bg-blue-50 p-2 text-blue-600"><Clock3 size={18} /></span></div></div>
        <div className="rounded-xl border border-l-4 border-slate-200 border-l-emerald-500 bg-white p-4"><div className="flex items-center justify-between"><div><p className="text-[9px] uppercase tracking-widest text-emerald-600">Paid Upgrades</p><p className="mt-1 text-xl text-slate-900">{paidCount}</p><p className="mt-1 text-[10px] font-pregular text-slate-400">Confirmed through Stripe</p></div><span className="rounded-lg bg-emerald-50 p-2 text-emerald-600"><CreditCard size={18} /></span></div></div>
        <div className="rounded-xl border border-l-4 border-slate-200 border-l-amber-500 bg-white p-4"><div className="flex items-center justify-between"><div><p className="text-[9px] uppercase tracking-widest text-amber-600">Pending Checkout</p><p className="mt-1 text-xl text-slate-900">{pendingCount}</p><p className="mt-1 text-[10px] font-pregular text-slate-400">Checkout created, payment pending</p></div><span className="rounded-lg bg-amber-50 p-2 text-amber-600"><Users size={18} /></span></div></div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block text-[11px] font-pmedium uppercase tracking-[0.08em] text-slate-500">Billing currency<input value={settings.currency} maxLength={3} onChange={(event) => setSettings((current) => ({ ...current, currency: event.target.value.toUpperCase() }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-[12px] outline-none focus:border-blue-500" /></label>
          <NumberField label="Partner response expiry (hours)" min={1} max={168} value={settings.responseExpiryHours} onChange={(value) => setSettings((current) => ({ ...current, responseExpiryHours: value }))} />
          <NumberField label="Quote submission expiry (hours)" min={1} max={168} value={settings.quoteResponseExpiryHours} onChange={(value) => setSettings((current) => ({ ...current, quoteResponseExpiryHours: value }))} />
          <NumberField label="WONO commission on Visa Support quotes (%)" min={0} max={100} value={settings.visaServiceCommissionPercent} onChange={(value) => setSettings((current) => ({ ...current, visaServiceCommissionPercent: value }))} />
        </div>
        <p className="mt-3 rounded-lg border border-amber-100 bg-amber-50 px-3 py-2 text-[10px] font-pregular leading-4 text-amber-700">The response expiry applies to newly selected partners; the quote submission expiry starts once a partner accepts a lead (and again after each revision request) and reverts the case to the client if the partner never sends a quote in time. Existing deadlines keep running on their original window. The commission % is locked onto each quote the moment a partner submits it, so changing it here never affects quotes already sent to a client.</p>
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {Object.entries(settings.plans).map(([plan, tier]) => (
          <article key={plan} className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-3"><div><p className="text-[9px] uppercase tracking-widest text-blue-600">Partner plan</p><h2 className="mt-1 text-[17px] text-slate-900">{planLabels[plan]}</h2></div>{plan !== "free" ? <button type="button" onClick={() => updateTier(plan, "isActive", !tier.isActive)} className={"rounded-full px-3 py-1 text-[9px] uppercase tracking-wide " + (tier.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>{tier.isActive ? "Active" : "Disabled"}</button> : <span className="rounded-full bg-blue-50 px-3 py-1 text-[9px] uppercase tracking-wide text-blue-700">Default</span>}</div>
            <div className="mt-5 grid grid-cols-1 gap-4">
              <NumberField label={"Monthly price (" + settings.currency + ")"} disabled={plan === "free"} value={tier.monthlyPrice} onChange={(value) => updateTier(plan, "monthlyPrice", value)} />
              <NumberField label={"Annual price (" + settings.currency + ")"} disabled={plan === "free"} value={tier.annualPrice} onChange={(value) => updateTier(plan, "annualPrice", value)} />
              <NumberField label="Monthly lead allowance" value={tier.leadAllowance} onChange={(value) => updateTier(plan, "leadAllowance", value)} />
            </div>
            {plan !== "free" && (!tier.monthlyPrice || !tier.annualPrice) ? <p className="mt-3 text-[10px] font-pregular leading-4 text-amber-600">A zero price keeps that billing option in manual-review mode instead of opening Stripe Checkout.</p> : null}
          </article>
        ))}
      </section>
    </div>
  );
};

export default PartnerPlanPricing;
