import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import useAxiosPrivate from "../../../../hooks/useAxiosPrivate";
import UploadResultSummary from "./UploadResultSummary";
import { UploadCard, UploadPanel, UploadActions, FileDropzone, SelectField, formatFileSize } from "./UploadUI";

const CONTRIBUTION_TYPES = ["Blogger", "News Writer"];
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

const NewNamesPanel = ({ result, onConfirm, onDiscard, isCommitting }) => {
  const newNames = result.newNames || [];
  return (
    <section className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white text-left">
      <div className="flex items-start gap-2 border-b border-slate-100 px-4 py-3">
        <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-500" />
        <div>
          <p className="text-xs font-pmedium text-slate-800">Preview — {result.message}</p>
          <p className="mt-1 text-[10px] font-pmedium text-slate-400">
            Nothing has been saved yet. Rows are matched by full name — check the names below
            aren&apos;t just a spelling mismatch for someone already in the list.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 divide-x divide-y divide-slate-100 sm:grid-cols-3">
        <div className="px-3 py-3 text-center">
          <p className="text-[9px] font-pmedium uppercase tracking-widest text-slate-400">Rows read</p>
          <p className="mt-1 text-lg font-pmedium text-slate-800">{result.totalRows}</p>
        </div>
        <div className="px-3 py-3 text-center">
          <p className="text-[9px] font-pmedium uppercase tracking-widest text-emerald-600">Will update</p>
          <p className="mt-1 text-lg font-pmedium text-emerald-700">{result.updated}</p>
        </div>
        <div className="px-3 py-3 text-center">
          <p className="text-[9px] font-pmedium uppercase tracking-widest text-amber-600">New</p>
          <p className="mt-1 text-lg font-pmedium text-amber-700">{result.inserted}</p>
        </div>
      </div>

      {newNames.length > 0 && (
        <div className="border-t border-amber-100 bg-amber-50/60 px-4 py-3">
          <p className="text-[10px] font-pmedium uppercase tracking-widest text-amber-700">
            New names ({newNames.length}) — will be added as new rows
          </p>
          <div className="mt-2 max-h-48 space-y-1 overflow-y-auto pr-1">
            {newNames.map((entry) => (
              <p key={`${entry.row}-${entry.fullName}`} className="text-[10px] font-pmedium text-amber-800">
                Row {entry.row} · {entry.fullName}
              </p>
            ))}
          </div>
        </div>
      )}

      <div className="border-t border-slate-100 px-4 py-3">
        <button
          type="button"
          disabled={isCommitting}
          onClick={onConfirm}
          className="w-full rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-pmedium text-white transition hover:bg-[#1d4ed8] disabled:opacity-50"
        >
          {isCommitting ? "Applying..." : "Confirm upload"}
        </button>
        <div className="mt-2 text-center">
          <button
            type="button"
            onClick={onDiscard}
            disabled={isCommitting}
            className="text-[10px] font-pmedium text-slate-400 underline-offset-2 transition hover:text-slate-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
          >
            Discard preview
          </button>
        </div>
      </div>
    </section>
  );
};

const ContributorsUpload = () => {
  const axios = useAxiosPrivate();
  const [file, setFile] = useState(null);
  const [error, setError] = useState(null);
  const [contributionType, setContributionType] = useState(CONTRIBUTION_TYPES[0]);

  const postFile = async (dryRun) => {
    const form = new FormData();
    form.append("file", file);
    form.append("contributionType", contributionType);
    const res = await axios.post("/api/contributors/bulk-upload", form, {
      headers: { "Content-Type": "multipart/form-data" },
      params: dryRun ? { dryRun: true } : undefined,
    });
    return res.data;
  };

  const preview = useMutation({
    mutationKey: ["contributors-bulk-upload-preview"],
    mutationFn: () => postFile(true),
    onSuccess: (data) => {
      setError(null);
      if (data.inserted || data.updated) {
        toast.info(`${data.inserted} new, ${data.updated} will update. Review, then confirm.`);
      } else {
        toast.info("No rows found to upload.");
      }
    },
    onError: (err) => {
      toast.error(err?.response?.data?.message || "Preview failed");
      setError(err?.message || "Something went wrong");
    },
  });

  const commit = useMutation({
    mutationKey: ["contributors-bulk-upload"],
    mutationFn: () => postFile(false),
    onSuccess: (data) => {
      setError(null);
      toast.success(data?.message || "Upload successful");
    },
    onError: (err) => {
      toast.error(err?.response?.data?.message || "Upload failed");
      setError(err?.message || "Something went wrong");
    },
  });

  function resetAll() {
    setFile(null);
    setError(null);
    preview.reset();
    commit.reset();
  }

  function validateAndSet(f) {
    setError(null);
    preview.reset();
    commit.reset();
    if (!f) return setFile(null);

    const isCsv =
      f.type === "text/csv" ||
      f.name.toLowerCase().endsWith(".csv") ||
      f.type === "";

    if (!isCsv) return fail("Please select a .csv file.");
    if (f.size > MAX_BYTES) return fail(`File too large. Max allowed: ${formatFileSize(MAX_BYTES)}.`);

    setFile(f);

    quickPeek(f).then(
      (ok) => !ok && setError("This doesn’t look like a CSV (no commas in header)."),
    );
  }

  function fail(msg) {
    setFile(null);
    setError(msg);
  }

  const previewResult = preview.data;
  const commitResult = commit.data;

  return (
    <UploadCard
      title="Contributors Upload"
      description="Upload the Bloggers / News Writers outreach list CSV. Example header: Full Name, State, Country, Continent, Website, Linkedin Profile, Instagram Profile, Facebook Profile, Email, Contact. Matched by full name — existing rows are updated, new names are added."
    >
      <UploadPanel>
        <div className="mb-3">
          <SelectField
            label="Contribution Type"
            value={contributionType}
            onChange={(value) => {
              setContributionType(value);
              preview.reset();
              commit.reset();
            }}
            options={CONTRIBUTION_TYPES}
            disabled={preview.isPending || commit.isPending}
          />
        </div>
        <FileDropzone
          file={file}
          onPick={validateAndSet}
          onRemove={resetAll}
          accept=".csv,text/csv"
          hint={`.csv · Max ${formatFileSize(MAX_BYTES)}`}
          dataTour="data-upload-dropzone"
          disabled={preview.isPending || commit.isPending}
        />
        {error && <div className="mt-2 text-xs text-rose-600">{error}</div>}

        {!previewResult && !commitResult && (
          <UploadActions
            onUpload={() => preview.mutate()}
            onReset={resetAll}
            uploadLabel="Preview changes (dry run)"
            pendingLabel="Checking file..."
            uploadDisabled={!file || preview.isPending}
            resetDisabled={preview.isPending}
            pending={preview.isPending}
          />
        )}

        {previewResult && !commitResult && (
          <NewNamesPanel
            result={previewResult}
            onConfirm={() => commit.mutate()}
            onDiscard={() => preview.reset()}
            isCommitting={commit.isPending}
          />
        )}

        {commitResult && <UploadResultSummary data={commitResult} error={commit.error} />}
        {commitResult && (
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={resetAll}
              className="text-[10px] font-pmedium text-slate-400 underline-offset-2 transition hover:text-slate-600 hover:underline"
            >
              Upload another file
            </button>
          </div>
        )}
      </UploadPanel>
    </UploadCard>
  );
};

export default ContributorsUpload;

async function quickPeek(file) {
  const blob = file.slice(0, 1024);
  const text = await blob.text();
  const firstLine = text.split(/\r?\n/)[0] ?? "";
  return firstLine.includes(",");
}
