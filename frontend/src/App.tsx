import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MONTH_OPTIONS,
  REPORTS,
  type InvestmentMaturitiesPreviewResult,
  type MasterInspectResult,
  type MonthMaturitySummaryPreviewResult,
  type MaturityWisePreviewResult,
  type ReportFormat,
  type ReportId,
  type ReportPreviewResult,
  type ScheduleC3PreviewResult,
  downloadBlob,
  generateReport,
  inspectMaster,
  previewReport,
  previewReportPdf,
  yearFromAsAtLabel,
} from "./api.js";

type Status = { kind: "idle" | "loading" | "error" | "ready"; message?: string };

function isC3Preview(meta: ReportPreviewResult): meta is ScheduleC3PreviewResult {
  return "maturityYear" in meta;
}

function isMaturityWisePreview(meta: ReportPreviewResult): meta is MaturityWisePreviewResult {
  return "yearCount" in meta;
}

function isInvestmentMaturitiesPreview(
  meta: ReportPreviewResult,
): meta is InvestmentMaturitiesPreviewResult {
  return "scope" in meta && "sections" in meta;
}

function isMonthMaturitySummaryPreview(
  meta: ReportPreviewResult,
): meta is MonthMaturitySummaryPreviewResult {
  return "scheduleLabel" in meta && "months" in meta && !("scope" in meta);
}

export function App() {
  const [file, setFile] = useState<File | null>(null);
  const [reportId, setReportId] = useState<ReportId>("maturity-wise");
  const [pageNumber, setPageNumber] = useState(22);
  const [maturityYear, setMaturityYear] = useState(2026);
  const [maturityMonth, setMaturityMonth] = useState(3);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMeta, setPreviewMeta] = useState<ReportPreviewResult | null>(null);
  const [inspectResult, setInspectResult] = useState<MasterInspectResult | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [busyFormat, setBusyFormat] = useState<ReportFormat | null>(null);
  const [busyAllMonths, setBusyAllMonths] = useState<ReportFormat | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  const report = useMemo(() => REPORTS.find((r) => r.id === reportId)!, [reportId]);
  const maturityOptions = useMemo(
    () => ({ year: maturityYear, month: maturityMonth, scope: "month" as const }),
    [maturityYear, maturityMonth],
  );
  const reportYearOptions = useMemo(() => {
    if (!report.usesYearPicker && !report.usesMaturityPeriod) return undefined;
    if (report.usesMaturityPeriod) return maturityOptions;
    return { year: maturityYear };
  }, [report, maturityOptions, maturityYear]);

  const setPreview = useCallback((url: string | null) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = url;
    setPreviewUrl(url);
  }, []);

  useEffect(() => {
    setPreview(null);
    setPreviewMeta(null);
    setStatus({ kind: "idle" });
  }, [file, pageNumber, reportId, maturityYear, maturityMonth, setPreview]);

  useEffect(() => {
    if (!file) {
      setInspectResult(null);
      return;
    }
    let cancelled = false;
    setInspecting(true);
    setStatus({ kind: "loading", message: "Reading portfolio…" });
    inspectMaster(file)
      .then((result) => {
        if (cancelled) return;
        setInspectResult(result);
        const y = yearFromAsAtLabel(result.asAtLabel);
        if (y) setMaturityYear(y);
        if (!result.reconciliation.ok) {
          setStatus({
            kind: "error",
            message:
              "Portfolio parsed but totals do not reconcile — preview is available; PDF/Excel download will be blocked until the file structure matches.",
          });
        } else {
          setStatus({ kind: "ready" });
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setInspectResult(null);
        setStatus({
          kind: "error",
          message: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => {
        if (!cancelled) setInspecting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [file]);

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  const handleFiles = useCallback((files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    if (!/\.xlsx$/i.test(f.name)) {
      setStatus({ kind: "error", message: "Please select a .xlsx master file." });
      return;
    }
    setFile(f);
  }, []);

  const onReportChange = useCallback((id: ReportId) => {
    const meta = REPORTS.find((r) => r.id === id)!;
    setReportId(id);
    if (meta.usesPageNumber) setPageNumber(meta.defaultPage);
  }, []);

  const runPreview = useCallback(async () => {
    if (!file) return;
    setPreviewing(true);
    setStatus({ kind: "loading", message: "Generating preview…" });
    try {
      const opts = reportYearOptions;
      const [meta, url] = await Promise.all([
        previewReport(reportId, file, pageNumber, opts),
        previewReportPdf(reportId, file, pageNumber, opts),
      ]);
      setPreviewMeta(meta);
      setPreview(url);
      setStatus({ kind: "ready" });
    } catch (err) {
      setPreview(null);
      setPreviewMeta(null);
      setStatus({ kind: "error", message: err instanceof Error ? err.message : String(err) });
    } finally {
      setPreviewing(false);
    }
  }, [file, pageNumber, reportId, reportYearOptions, setPreview]);

  const runDownload = useCallback(
    async (format: ReportFormat) => {
      if (!file) return;
      setBusyFormat(format);
      setStatus({ kind: "loading", message: `Generating ${format.toUpperCase()}…` });
      try {
        const opts = reportYearOptions;
        const { blob, filename } = await generateReport(reportId, file, pageNumber, format, opts);
        downloadBlob(blob, filename);
        setStatus({ kind: "ready" });
      } catch (err) {
        setStatus({ kind: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        setBusyFormat(null);
      }
    },
    [file, pageNumber, reportId, reportYearOptions],
  );

  const runDownloadAllMonths = useCallback(
    async (format: ReportFormat) => {
      if (!file) return;
      setBusyAllMonths(format);
      setStatus({ kind: "loading", message: `Generating all months (${format.toUpperCase()})…` });
      try {
        const { blob, filename } = await generateReport(reportId, file, pageNumber, format, {
          year: maturityYear,
          month: maturityMonth,
          scope: "all-months",
        });
        downloadBlob(blob, filename);
        setStatus({ kind: "ready" });
      } catch (err) {
        setStatus({ kind: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        setBusyAllMonths(null);
      }
    },
    [file, maturityMonth, maturityYear, pageNumber, reportId],
  );

  const canGenerate = Boolean(file && inspectResult && !inspecting);
  const canDownload = canGenerate && inspectResult?.reconciliation.ok;

  const inspectSummary = inspectResult ? (
    <div className={`inspect-panel${inspectResult.reconciliation.ok ? "" : " warn"}`}>
      <div className="inspect-head">
        <strong>{inspectResult.entity}</strong>
        <span className="muted">{inspectResult.asAtLabel}</span>
      </div>
      <div className="inspect-meta muted">
        Sheet: <code>{inspectResult.sheetName}</code> · {inspectResult.holdings} holdings ·{" "}
        {inspectResult.sections.length} sections ·{" "}
        {inspectResult.reconciliation.ok ? "totals reconcile" : "reconciliation failed"}
      </div>
      {!inspectResult.reconciliation.ok && (
        <ul className="inspect-failures">
          {inspectResult.reconciliation.failures.map((f) => (
            <li key={f.name}>
              {f.name} (diff Rs. {Number(f.difference).toLocaleString("en-LK")})
            </li>
          ))}
        </ul>
      )}
    </div>
  ) : null;

  const previewSummary = previewMeta ? (
    <div className="preview-summary muted">
      <span>{previewMeta.asAtLabel}</span>
      {isC3Preview(previewMeta) ? (
        <span>
          Maturity year: {previewMeta.maturityYear} · {previewMeta.rowCount} rows · Total Rs.{" "}
          {Number(previewMeta.grandTotal).toLocaleString("en-LK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      ) : isInvestmentMaturitiesPreview(previewMeta) ? (
        <span>
          {previewMeta.year} · {previewMeta.sections[0]?.title ?? "No section"} ·{" "}
          {previewMeta.sections[0]?.rowCount ?? 0} maturities
        </span>
      ) : isMonthMaturitySummaryPreview(previewMeta) ? (
        <span>
          {previewMeta.year} · {previewMeta.months.length} months · Total Rs.{" "}
          {Number(previewMeta.grandTotal).toLocaleString("en-LK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      ) : isMaturityWisePreview(previewMeta) ? (
        <span>
          {previewMeta.yearCount} years · {previewMeta.rowCount} holdings · Total Rs.{" "}
          {Number(previewMeta.investmentsTotal).toLocaleString("en-LK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      ) : null}
    </div>
  ) : null;

  return (
    <div className="page">
      <header className="masthead">
        <h1>Portfolio Report Generator</h1>
        <p>The Mercantile Service Provident Society</p>
      </header>

      <main className="card">
        <h2>{report.label}</h2>
        <p className="muted">{report.description}</p>

        <label className="field report-picker">
          <span>Report</span>
          <select value={reportId} onChange={(e) => onReportChange(e.target.value as ReportId)}>
            {REPORTS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </label>

        <div
          className={`dropzone${dragging ? " dragging" : ""}${file ? " has-file" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx"
            hidden
            onChange={(e) => handleFiles(e.target.files)}
          />
          {file ? (
            <div className="file-info">
              <span className="file-name">{file.name}</span>
              <span className="muted">{(file.size / 1024).toFixed(0)} KB — click to replace</span>
            </div>
          ) : (
            <div className="dz-hint">
              <strong>Drop the master .xlsx here</strong>
              <span className="muted">or click to browse</span>
            </div>
          )}
        </div>

        {inspectSummary}

        <div className="controls">
          {report.usesYearPicker && (
            <label className="field">
              <span>Year</span>
              <input
                type="number"
                min={2000}
                max={2100}
                value={maturityYear}
                onChange={(e) => setMaturityYear(Number(e.target.value) || 2026)}
              />
            </label>
          )}
          {report.usesMaturityPeriod && (
            <label className="field">
              <span>Month</span>
              <select
                value={maturityMonth}
                onChange={(e) => setMaturityMonth(Number(e.target.value))}
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {report.usesPageNumber && (
            <label className="field">
              <span>Page number</span>
              <input
                type="number"
                min={1}
                value={pageNumber}
                onChange={(e) => setPageNumber(Number(e.target.value) || 1)}
              />
            </label>
          )}

          <div className="actions">
            <button className="btn ghost" disabled={!canGenerate || previewing} onClick={runPreview}>
              {previewing ? "Generating…" : "Preview"}
            </button>
            <button
              className="btn"
              disabled={!canDownload || busyFormat !== null}
              onClick={() => runDownload("pdf")}
              title={!canDownload ? "Fix portfolio parsing/reconciliation before download" : undefined}
            >
              {busyFormat === "pdf" ? "Generating…" : "Download PDF"}
            </button>
            <button
              className="btn"
              disabled={!canDownload || busyFormat !== null}
              onClick={() => runDownload("xlsx")}
              title={!canDownload ? "Fix portfolio parsing/reconciliation before download" : undefined}
            >
              {busyFormat === "xlsx" ? "Generating…" : "Download Excel"}
            </button>
          </div>

          {report.usesMaturityPeriod && (
            <div className="actions secondary-actions">
              <span className="muted action-hint">All months in {maturityYear}:</span>
              <button
                className="btn ghost"
                disabled={!canDownload || busyAllMonths !== null}
                onClick={() => runDownloadAllMonths("pdf")}
              >
                {busyAllMonths === "pdf" ? "Generating…" : "All months PDF"}
              </button>
              <button
                className="btn ghost"
                disabled={!canDownload || busyAllMonths !== null}
                onClick={() => runDownloadAllMonths("xlsx")}
              >
                {busyAllMonths === "xlsx" ? "Generating…" : "All months Excel"}
              </button>
            </div>
          )}
        </div>

        {previewSummary}

        {status.kind === "error" && <div className="banner error">{status.message}</div>}
        {status.kind === "loading" && <div className="banner info">{status.message}</div>}

        {previewUrl && (
          <section className="pdf-preview">
            <div className="preview-bar">
              <span className="muted">Preview — {report.label}</span>
              <div className="preview-actions">
                <button className="btn ghost small" onClick={() => runDownload("pdf")}>
                  Download PDF
                </button>
                <button className="btn ghost small" onClick={() => runDownload("xlsx")}>
                  Download Excel
                </button>
              </div>
            </div>
            <iframe className="preview-frame" title="Report preview" src={previewUrl} />
          </section>
        )}
      </main>

      <footer className="foot muted">Runs offline · no data is stored on the server.</footer>
    </div>
  );
}
