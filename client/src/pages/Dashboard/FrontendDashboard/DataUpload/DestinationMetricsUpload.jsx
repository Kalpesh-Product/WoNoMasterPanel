import React, { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, CheckCircle2, FileDown } from "lucide-react";
import useAxiosPrivate from "../../../../hooks/useAxiosPrivate";
import { queryClient } from "../../../../main";
import { NOMADS_API_BASE_URL } from "../../../../constants/api";
import { RAW_METRICS, formatRawMetric } from "../../../../constants/algo2Metrics";
import { toCsv } from "../../../../utils/csvExport";
import { exportDryRunPdf, readDryRunReportError } from "../../../../utils/dryRunReport";
import { FileDropzone, UploadActions, UploadCard, UploadPanel } from "./UploadUI";
import { ErrorPanel, RowIssues, StatGrid } from "./WorldRankingWeightsUpload";
import { AuditRecentUploadHistory } from "./RecentUploadHistory";

const METRICS_ENDPOINT = "/api/hosts/destination-metrics/bulk-update";

const METRIC_LABELS = Object.fromEntries(
  RAW_METRICS.map((metric) => [metric.field, metric.shortLabel]),
);

const changeStatus = ({ oldValue, newValue }) => {
  if (newValue === null) return "Cleared";
  return oldValue === null ? "Added" : "Updated";
};

const buildReport = (result, fileName) => {
  const changeRows = result.preview.flatMap((row) =>
    row.changedFields.map((change) => [
      changeStatus(change),
      `${row.title || row.state} · ${row.country}`,
      `Row ${row.rowNumber}`,
      METRIC_LABELS[change.field],
      formatRawMetric(change.field, change.oldValue),
      formatRawMetric(change.field, change.newValue),
    ]),
  );
  const skippedRows = [
    ...result.notFound.map((entry) => [`Row ${entry.rowNumber}`, entry.id, "_id not in the database"]),
    ...result.rowErrors.map((entry) => [`Row ${entry.rowNumber}`, entry.id || "—", entry.reason]),
  ];

  return {
    title: "Destination Metrics — Dry Run",
    module: "Data Upload",
    page: "Destination Metrics Upload",
    action: "Dry run PDF — Destination Metrics",
    fileName,
    summary: [
      { label: "Rows read", value: result.processedRows },
      { label: "Will update", value: result.willUpdateCount },
      { label: "No change", value: result.unchangedCount },
      { label: "Not in DB", value: result.notFoundCount },
      { label: "Row issues", value: result.rowErrors.length },
    ],
    sections: [
      {
        title: `Changes (${changeRows.length})`,
        columns: [
          { label: "Status", width: 0.12 },
          { label: "Destination", width: 0.32 },
          { label: "Row", width: 0.1 },
          { label: "Metric", width: 0.18 },
          { label: "Before", width: 0.14 },
          { label: "After", width: 0.14 },
        ],
        rows: changeRows,
      },
      {
        title: `Rows skipped (${skippedRows.length})`,
        columns: [
          { label: "Row", width: 0.12 },
          { label: "_id", width: 0.28 },
          { label: "Reason", width: 0.6 },
        ],
        rows: skippedRows,
      },
    ].filter((section) => section.rows.length > 0),
    notes: [
      "This is a dry run: nothing was written by generating this report.",
      "Rows are matched by _id only. Unknown _ids are skipped and never inserted.",
      "These values are shown on the website's destination comparison cards. They never change scores or rankings.",
    ],
  };
};

const ResultPanel = ({ result, onApply, onDiscard, isApplying, onExportPdf, isExporting }) => {
  const count = result.dryRun ? result.willUpdateCount : result.modifiedCount;
  let heading = `${count} destination(s) updated`;
  if (result.dryRun) {
    heading = count
      ? `Dry run — ${count} destination(s) will change. Nothing is saved yet.`
      : "Dry run — nothing to update";
  }

  return (
    <section className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-start gap-2 border-b border-slate-100 px-4 py-3">
        <CheckCircle2
          size={15}
          className={`mt-0.5 shrink-0 ${result.dryRun ? "text-slate-400" : "text-emerald-600"}`}
        />
        <p className="flex-1 text-xs font-pmedium text-slate-800">{heading}</p>
        {result.dryRun && (
          <button
            type="button"
            onClick={onExportPdf}
            disabled={isExporting}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-pmedium text-slate-600 transition hover:border-[#2563EB]/40 hover:text-[#2563EB] disabled:opacity-50"
          >
            <FileDown size={12} />
            {isExporting ? "Exporting…" : "Export PDF"}
          </button>
        )}
      </div>

      <StatGrid
        items={[
          { label: "Rows read", value: result.processedRows },
          {
            label: result.dryRun ? "Will update" : "Updated",
            value: count,
            tone: "text-emerald-700",
            labelTone: "text-emerald-600",
          },
          { label: "No change", value: result.unchangedCount },
          {
            label: "Not in DB",
            value: result.notFoundCount,
            tone: "text-amber-700",
            labelTone: "text-amber-600",
          },
          {
            label: "Row issues",
            value: result.rowErrors.length,
            tone: "text-rose-600",
            labelTone: "text-rose-500",
          },
        ]}
      />

      {result.preview.length > 0 && (
        <div className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto border-t border-slate-100">
          {result.preview.map((row) => (
            <div key={row.id} className="px-4 py-2.5">
              <p className="text-xs font-pmedium text-slate-900">
                {row.title || row.state}
                <span className="ml-1.5 text-[10px] text-slate-400">
                  {row.country} · Row {row.rowNumber}
                </span>
              </p>
              <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-[10px] font-pmedium">
                {row.changedFields.map(({ field, oldValue, newValue }) => (
                  <span key={field} className="inline-flex items-center gap-1.5">
                    <span className="text-slate-500">{METRIC_LABELS[field]}</span>
                    <span className="text-slate-400">{formatRawMetric(field, oldValue)}</span>
                    <ArrowRight size={10} className="text-slate-300" aria-label="changes to" />
                    <span className="text-slate-900">{formatRawMetric(field, newValue)}</span>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <RowIssues rowErrors={result.rowErrors} notFound={result.notFound} />

      {result.dryRun && (
        <div className="border-t border-slate-100 px-4 pb-3">
          <UploadActions
            onUpload={onApply}
            onReset={onDiscard}
            uploadLabel={`Apply ${count} change(s)`}
            pendingLabel="Applying..."
            uploadDisabled={!count || isApplying}
            resetDisabled={isApplying}
            pending={isApplying}
          />
        </div>
      )}
    </section>
  );
};

const DestinationMetricsUpload = () => {
  const axios = useAxiosPrivate();
  const [file, setFile] = useState(null);
  const [currentDataHref, setCurrentDataHref] = useState("");

  // Shares the World Ranking Weights V2 page's query key and row shape.
  const { data: destinations = [] } = useQuery({
    queryKey: ["world-ranking-weights-v2"],
    queryFn: async () => {
      const response = await axios.get(`${NOMADS_API_BASE_URL}/state-wise-weight-v2`);
      return response.data?.data || [];
    },
  });

  useEffect(() => {
    if (!destinations.length) return undefined;
    const matrix = [
      ["_id", "Destination", "State", "Country", ...RAW_METRICS.map((metric) => metric.label)],
      ...destinations.map((row) => [
        row._id,
        row.title || row.state,
        row.state,
        row.country,
        ...RAW_METRICS.map((metric) => row.rawMetrics?.[metric.field] ?? "N/A"),
      ]),
    ];
    // The BOM makes Excel read names like Córdoba correctly.
    const url = window.URL.createObjectURL(
      new Blob(["\uFEFF", toCsv(matrix)], { type: "text/csv;charset=utf-8;" }),
    );
    setCurrentDataHref(url);
    return () => window.URL.revokeObjectURL(url);
  }, [destinations]);

  const upload = useMutation({
    mutationFn: async ({ dryRun }) => {
      const formData = new FormData();
      formData.append("file", file);
      const response = await axios.post(METRICS_ENDPOINT, formData, { params: { dryRun } });
      return response.data;
    },
    onSuccess: (result) => {
      if (result.dryRun) return;
      toast.success(`${result.modifiedCount} destination(s) updated.`);
      queryClient.invalidateQueries({ queryKey: ["world-ranking-weights-v2"] });
      queryClient.invalidateQueries({ queryKey: ["recent-data-uploads", "destination-metrics-upload"] });
    },
    onError: (error) => toast.error(error?.response?.data?.message || "Request failed."),
  });

  const pdfExport = useMutation({
    mutationFn: (dryRunResult) =>
      exportDryRunPdf({ axios, report: buildReport(dryRunResult, file?.name || "") }),
    onSuccess: ({ stored }) => {
      if (stored) toast.success("PDF downloaded and archived in Master Panel logs.");
      else toast.warning("PDF downloaded, but the archived copy could not be saved to logs.");
    },
    onError: async (error) => toast.error(await readDryRunReportError(error)),
  });

  const pickFile = (picked) => {
    if (picked && !/\.csv$/i.test(picked.name)) {
      toast.error("Only .csv files are allowed.");
      return;
    }
    setFile(picked);
    upload.reset();
  };

  const isApplying = upload.isPending && !upload.variables?.dryRun;
  // While applying, keep the reviewed dry run on screen instead of blanking it.
  const [reviewed, setReviewed] = useState(null);
  useEffect(() => {
    if (upload.data?.dryRun) setReviewed(upload.data);
  }, [upload.data]);
  const result = isApplying ? reviewed : upload.data;
  const failure = upload.error?.response?.data;

  return (
    <div className="flex flex-col gap-4">
      <UploadCard
        title="Destination Metrics Upload"
        description="Refresh the values shown on the website's destination comparison cards. They never change scores or rankings."
        templateHref={currentDataHref}
        templateLabel="Download current data (.csv)"
        templateFilename="wono_destination_metrics.csv"
      >
        <p className="mb-3 text-[10px] font-pmedium text-slate-400">
          Best flow: download the current data → edit the four metric columns → upload here. Keep the
          _id column. A blank cell keeps the saved value; N/A clears it.
        </p>

        <UploadPanel>
          <FileDropzone
            file={file}
            onPick={pickFile}
            onRemove={() => pickFile(null)}
            accept=".csv"
            dataTour="data-upload-dropzone"
            disabled={upload.isPending}
            hint={`CSV only · needs _id plus ${RAW_METRICS.map((metric) => metric.label).join(", ")}`}
          />

          {!result?.dryRun && (
            <UploadActions
              onUpload={() => upload.mutate({ dryRun: true })}
              onReset={() => pickFile(null)}
              uploadLabel="Preview changes (dry run)"
              pendingLabel="Checking file..."
              uploadDisabled={!file || upload.isPending}
              resetDisabled={upload.isPending}
              pending={upload.isPending}
            />
          )}

          {failure && <ErrorPanel message={failure.message} rowErrors={failure.rowErrors} />}

          {result && (
            <ResultPanel
              result={result}
              onApply={() => upload.mutate({ dryRun: false })}
              onDiscard={() => pickFile(null)}
              isApplying={isApplying}
              onExportPdf={() => pdfExport.mutate(result)}
              isExporting={pdfExport.isPending}
            />
          )}
        </UploadPanel>
      </UploadCard>
      <AuditRecentUploadHistory
        action="destination-metrics-upload"
        title="Recent Destination Metrics Updates"
        description="Open to view the latest 25 applied metrics CSV files."
      />
    </div>
  );
};

export default DestinationMetricsUpload;
