import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import ReactApexChart from "react-apexcharts";
import { BarChart3, GitCompare, MapPin, X, XCircle } from "lucide-react";
import PageFrame from "../../../components/Pages/PageFrame";
import useAxiosPrivate from "../../../hooks/useAxiosPrivate";
import {
  ATTRIBUTE_TIER_LABELS,
  STATEWISE_WEIGHT_FORMULAS,
  calculateScore,
  getLabelForScore,
} from "../../../utils/weightCalculationsV2";
import { ALGO2_BASE_METRICS, FACTOR_SHORT_LABELS, tierPillClass } from "../../../constants/algo2Metrics";
import { NOMADS_API_BASE_URL } from "../../../constants/api";
import {
  CATEGORY_DEFINITIONS,
  getAttributeLabel,
  resolveAttributeKey,
} from "../../../constants/algo2Attributes";

const WORLD_RANKING_ENDPOINT = `${NOMADS_API_BASE_URL}/state-wise-weight-v2`;
const FONT = "Poppins-SemiBold, sans-serif";
const SLOT_COLORS = ["#2563EB", "#10B981", "#8B5CF6", "#F59E0B"];
const SLOT_COUNT = 4;

const getDestinationName = (row = {}) => row.destination || row.state || row.title || row.city || "-";

const fmtNumber = (value, digits = 2) => {
  const num = Number(value);
  return Number.isNaN(num) ? "-" : num.toFixed(digits);
};

const toRows = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.rows)) return payload.rows;
  if (Array.isArray(payload?.result)) return payload.result;
  return [];
};

const DestinationComparisonPage = () => {
  const axios = useAxiosPrivate();
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedAttribute, setSelectedAttribute] = useState("");
  const [slotIds, setSlotIds] = useState([null, null, null, null]);

  const {
    data: rows = [],
    isPending,
    isError,
  } = useQuery({
    queryKey: ["world-ranking-weights-v2"],
    queryFn: async () => {
      const response = await axios.get(WORLD_RANKING_ENDPOINT);
      return toRows(response.data);
    },
  });

  const category = selectedCategory ? CATEGORY_DEFINITIONS[selectedCategory] : null;
  const activeAttributeKey = selectedAttribute ? resolveAttributeKey(selectedAttribute) : null;
  const factors = activeAttributeKey ? STATEWISE_WEIGHT_FORMULAS[activeAttributeKey] || {} : {};
  const tierLabels = activeAttributeKey ? ATTRIBUTE_TIER_LABELS[activeAttributeKey] || [] : [];

  const sortedRows = useMemo(
    () => [...rows].sort((a, b) => getDestinationName(a).localeCompare(getDestinationName(b))),
    [rows],
  );

  const slots = useMemo(
    () =>
      slotIds.map((id, index) => {
        const row = id ? rows.find((item) => item._id === id) : null;
        if (!row) return { index, row: null };
        const score = calculateScore(row.weight || {}, factors);
        return {
          index,
          row: {
            ...row,
            attributeScore: score,
            semanticBadge: getLabelForScore(activeAttributeKey, score),
          },
        };
      }),
    [slotIds, rows, factors, activeAttributeKey],
  );

  const filledSlots = slots.filter((slot) => slot.row);

  const handleCategoryChange = (categoryKey) => {
    setSelectedCategory(categoryKey);
    setSelectedAttribute("");
  };

  const handleSlotChange = (index, id) => {
    setSlotIds((prev) => {
      const next = [...prev];
      next[index] = id || null;
      return next;
    });
  };

  // Horizontal % bars for just the factors behind the selected attribute
  // (not all 24 base factors) — one combined chart, all destinations
  // grouped together per factor, so they're easy to compare side by side.
  const relevantMetrics = useMemo(
    () => Object.keys(factors).map((field) => ALGO2_BASE_METRICS.find((metric) => metric.field === field)).filter(Boolean),
    [factors],
  );

  const barsChart = useMemo(() => {
    const categories = relevantMetrics.map((metric) => metric.shortLabel);
    const series = filledSlots.map((slot) => ({
      name: getDestinationName(slot.row),
      data: relevantMetrics.map((metric) => Number(slot.row.weight?.[metric.field] ?? 0) * 10),
    }));
    return {
      series,
      options: {
        chart: { fontFamily: FONT, type: "bar", toolbar: { show: false } },
        colors: SLOT_COLORS,
        plotOptions: {
          bar: {
            horizontal: true,
            barHeight: "78%",
            borderRadius: 4,
            dataLabels: { position: "center" },
          },
        },
        dataLabels: {
          enabled: true,
          style: { fontFamily: FONT, fontSize: "10px", colors: ["#fff"] },
          formatter: (value) => `${Math.round(value)}%`,
        },
        stroke: { width: 0 },
        xaxis: {
          categories,
          min: 0,
          max: 100,
          labels: {
            style: { fontFamily: FONT, fontSize: "10px" },
            formatter: (value) => `${Math.round(value)}%`,
          },
        },
        yaxis: { labels: { style: { fontFamily: FONT, fontSize: "11px" } } },
        legend: { show: true, position: "top", fontFamily: FONT, fontSize: "11px" },
        grid: { borderColor: "#F1F5F9", padding: { top: 10, bottom: 10 } },
        tooltip: {
          style: { fontFamily: FONT, fontSize: "11px" },
          y: { formatter: (value) => `${fmtNumber(value, 0)}%` },
        },
      },
    };
  }, [filledSlots, relevantMetrics]);

  // One donut for the attribute itself — its factor weights (how the
  // formula is composed), the same for every destination, matching the
  // sheet's single Factor/Weight breakdown per attribute.
  const compositionPie = useMemo(() => {
    const entries = Object.entries(factors);
    return {
      series: entries.map(([, weight]) => Math.round(weight * 100)),
      options: {
        chart: { fontFamily: FONT, type: "donut", toolbar: { show: false } },
        labels: entries.map(([factor]) => FACTOR_SHORT_LABELS[factor] || factor),
        colors: ["#2563EB", "#10B981", "#8B5CF6", "#F59E0B", "#EC4899", "#14B8A6", "#F97316", "#6366F1"],
        dataLabels: {
          enabled: true,
          style: { fontFamily: FONT, fontSize: "11px" },
          formatter: (value) => `${Math.round(value)}%`,
        },
        stroke: { width: 1, colors: ["#fff"] },
        legend: { show: true, position: "bottom", fontFamily: FONT, fontSize: "11px" },
        plotOptions: {
          pie: {
            donut: {
              size: "62%",
              labels: {
                show: true,
                name: { fontSize: "12px" },
                value: { fontSize: "16px", fontFamily: FONT, formatter: (value) => `${value}%` },
                total: {
                  show: true,
                  label: getAttributeLabel(activeAttributeKey),
                  fontSize: "11px",
                  formatter: () => "100%",
                },
              },
            },
          },
        },
        tooltip: { style: { fontFamily: FONT, fontSize: "11px" }, y: { formatter: (value) => `${value}%` } },
      },
    };
  }, [factors, activeAttributeKey]);

  // The attribute's own factors, highest weightage first, with each
  // destination's value and the gap between them. Scoped to relevantMetrics
  // (not all 24 base factors) and always shown once 2+ destinations are
  // picked — never filtered out, even when a factor happens to tie.
  const biggestDifferences = useMemo(() => {
    if (filledSlots.length < 2) return [];
    return relevantMetrics
      .map((metric) => {
        const values = filledSlots.map((slot) => ({
          name: getDestinationName(slot.row),
          color: SLOT_COLORS[slot.index],
          value: Number(slot.row.weight?.[metric.field] ?? 0),
        }));
        const nums = values.map((v) => v.value);
        const weight = factors[metric.field] || 0;
        return {
          metric,
          values,
          weight,
          range: Math.max(...nums) - Math.min(...nums),
        };
      })
      .sort((a, b) => b.weight - a.weight);
  }, [filledSlots, relevantMetrics, factors]);

  return (
    <div className="p-2 lg:p-2.5 min-h-full text-[#0F172A] font-sans text-[12px]">
      <PageFrame>
        <div className="flex flex-col gap-4">
          <div>
            <h2 className="text-title font-pmedium text-primary uppercase flex items-center gap-1.5">
              <GitCompare size={16} /> Destination Comparison
            </h2>
            <p className="text-xs font-pmedium text-slate-500 mt-1">
              Pick an attribute, fill in 2-4 destinations, and compare them across the factors
              that make up that attribute's score.
            </p>
          </div>

          <section className="bg-white/80 backdrop-blur-md rounded-2xl border border-slate-100 shadow-sm p-3 sm:p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[210px]">
                <label className="block text-[9px] font-pmedium uppercase tracking-widest text-slate-400 mb-1">
                  Goal category{category ? ` · ${category.attributes.length} attributes` : ""}
                </label>
                <select
                  value={selectedCategory}
                  onChange={(event) => handleCategoryChange(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-pmedium text-slate-700 outline-none focus:border-[#2563EB]"
                >
                  <option value="">Select category</option>
                  {Object.entries(CATEGORY_DEFINITIONS).map(([key, value]) => (
                    <option key={key} value={key}>
                      {value.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex-1 min-w-[200px]">
                <label className="block text-[9px] font-pmedium uppercase tracking-widest text-slate-400 mb-1">
                  Attribute · scored out of 10
                </label>
                <select
                  value={selectedAttribute}
                  disabled={!category}
                  onChange={(event) => setSelectedAttribute(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-pmedium text-slate-700 outline-none focus:border-[#2563EB] disabled:opacity-50"
                >
                  <option value="">Select attribute</option>
                  {(category?.attributes || []).map((attribute) => (
                    <option key={attribute} value={attribute}>
                      {getAttributeLabel(resolveAttributeKey(attribute))}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {activeAttributeKey && (
              <p className="rounded-xl bg-blue-50/70 border border-blue-100 px-3 py-2 text-[10px] font-pmedium text-blue-900 leading-5">
                <span className="font-pmedium text-blue-600">{getAttributeLabel(activeAttributeKey)}</span>{" "}
                ranks destinations using {Object.keys(factors).length} weighted factors:{" "}
                {Object.entries(factors)
                  .map(([factor, weight]) => `${FACTOR_SHORT_LABELS[factor] || factor} (${Math.round(weight * 100)}%)`)
                  .join(" + ")}
                .
              </p>
            )}
          </section>

          {isError ? (
            <div className="flex flex-col items-center justify-center px-6 py-20 text-center bg-white rounded-2xl border border-slate-100">
              <XCircle size={28} className="text-red-400 mb-2" />
              <p className="text-red-500 font-pmedium">Could not load destinations.</p>
            </div>
          ) : !activeAttributeKey ? (
            <div className="flex flex-col items-center justify-center py-16 text-center bg-white rounded-2xl border border-slate-100">
              <GitCompare size={26} className="text-slate-300 mb-2" />
              <p className="text-slate-400 font-pmedium text-xs">
                Select a goal category and attribute above to start comparing destinations.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {slots.map((slot) => (
                  <div
                    key={slot.index}
                    className="bg-white rounded-[1.5rem] border border-slate-100 shadow-sm p-4 flex flex-col gap-3 min-h-[160px]"
                    style={{ borderTopWidth: 3, borderTopColor: SLOT_COLORS[slot.index] }}
                  >
                    <select
                      value={slot.row?._id || ""}
                      disabled={isPending}
                      onChange={(event) => handleSlotChange(slot.index, event.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-pmedium text-slate-700 outline-none focus:border-[#2563EB]"
                    >
                      <option value="">— Select destination —</option>
                      {sortedRows.map((row) => (
                        <option key={row._id} value={row._id}>
                          {getDestinationName(row)}, {row.country}
                        </option>
                      ))}
                    </select>

                    {slot.row ? (
                      <div className="flex flex-col gap-2 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[12px] font-pmedium text-slate-900 truncate">
                              {getDestinationName(slot.row)}
                            </p>
                            <p className="flex items-center gap-1 text-[10px] font-pmedium text-slate-400 truncate">
                              <MapPin size={10} /> {slot.row.country}, {slot.row.continent}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSlotChange(slot.index, "")}
                            className="shrink-0 flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                          >
                            <X size={13} />
                          </button>
                        </div>
                        <div className="mt-auto flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                          <span className="text-[16px] font-pmedium text-slate-900">
                            {fmtNumber(slot.row.attributeScore)}
                            <span className="text-[10px] font-pregular text-slate-400"> / 10</span>
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-1 text-[9px] font-pmedium uppercase tracking-wider ${tierPillClass(slot.row.semanticBadge, tierLabels)}`}
                          >
                            {slot.row.semanticBadge || "-"}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-1 items-center justify-center text-[10px] font-pmedium text-slate-300">
                        Empty slot
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {filledSlots.length < 2 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center bg-white rounded-2xl border border-slate-100">
                  <BarChart3 size={26} className="text-slate-300 mb-2" />
                  <p className="text-slate-400 font-pmedium text-xs">
                    Select at least 2 destinations above to see the comparison.
                  </p>
                </div>
              ) : (
                <>
                  <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5">
                    <h3 className="text-sm font-pmedium text-slate-900 mb-1">
                      How {getAttributeLabel(activeAttributeKey)} Is Calculated (%)
                    </h3>
                    <p className="text-[10px] font-pmedium text-slate-400 mb-4">
                      Only the {relevantMetrics.length} factors behind this attribute, every
                      destination grouped together per factor for a direct comparison.
                    </p>
                    <ReactApexChart
                      key={activeAttributeKey}
                      options={barsChart.options}
                      series={barsChart.series}
                      type="bar"
                      height={relevantMetrics.length * 80 + 60}
                    />
                  </section>

                  <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5">
                    <h3 className="text-sm font-pmedium text-slate-900 mb-1">
                      Score Composition — {getAttributeLabel(activeAttributeKey)}
                    </h3>
                    <p className="text-[10px] font-pmedium text-slate-400 mb-3">
                      The weight each factor carries in this attribute's formula — the same for
                      every destination.
                    </p>
                    <div className="flex justify-center">
                      <ReactApexChart
                        key={activeAttributeKey}
                        options={compositionPie.options}
                        series={compositionPie.series}
                        type="donut"
                        width={380}
                      />
                    </div>
                  </section>

                  <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5">
                    <h3 className="text-sm font-pmedium text-slate-900 mb-1">Biggest Differences</h3>
                    <p className="text-[10px] font-pmedium text-slate-400 mb-3">
                      This attribute's own factors, highest weightage first, compared across the
                      selected destinations.
                    </p>
                    {biggestDifferences.length === 0 ? (
                      <p className="text-[11px] font-pmedium text-slate-400">
                        These destinations score identically on every factor.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[500px] text-left">
                          <thead className="border-b border-slate-100 text-[10px] font-pmedium uppercase tracking-widest text-slate-400">
                            <tr>
                              <th className="py-2 pr-3">Factor</th>
                              {filledSlots.map((slot) => (
                                <th
                                  key={slot.row._id}
                                  className="py-2 px-3 text-center"
                                  style={{ color: SLOT_COLORS[slot.index] }}
                                >
                                  {getDestinationName(slot.row)}
                                </th>
                              ))}
                              <th className="py-2 pl-3 text-center">Gap</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {biggestDifferences.map((item) => {
                              const nums = item.values.map((v) => v.value);
                              const maxValue = Math.max(...nums);
                              const minValue = Math.min(...nums);
                              return (
                                <tr key={item.metric.field}>
                                  <td className="py-2.5 pr-3 text-[11px] font-pmedium text-slate-700">
                                    {item.metric.label} ({Math.round(item.weight * 100)}%)
                                  </td>
                                  {item.values.map((value) => (
                                    <td key={value.name} className="py-2.5 px-3 text-center">
                                      <span
                                        className={`inline-flex items-center justify-center rounded-lg px-2 py-1 text-[11px] font-pmedium min-w-[36px] ${
                                          value.value === maxValue
                                            ? "bg-emerald-50 text-emerald-700"
                                            : value.value === minValue
                                              ? "bg-rose-50 text-rose-500"
                                              : "text-slate-600"
                                        }`}
                                      >
                                        {fmtNumber(value.value, 1)}
                                      </span>
                                    </td>
                                  ))}
                                  <td className="py-2.5 pl-3 text-center text-[11px] font-pmedium text-slate-500">
                                    {fmtNumber(item.range, 1)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </>
              )}
            </>
          )}
        </div>
      </PageFrame>
    </div>
  );
};

export default DestinationComparisonPage;
