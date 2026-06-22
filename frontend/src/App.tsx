import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  REPORTS,
  type MasterInspectResult,
  type MaturityWisePreviewResult,
  type ReportFormat,
  type ReportId,
  type ScheduleC3PreviewResult,
  downloadBlob,
  generateReport,
  inspectMaster,
  previewReport,
  previewReportPdf,
} from "./api.js";

type Status = { kind: "idle" | "loading" | "error" | "ready"; message?: string };
type PreviewMeta = ScheduleC3PreviewResult | MaturityWisePreviewResult;

function isC3Preview(meta: PreviewMeta): meta is ScheduleC3PreviewResult {
  return "maturityYear" in meta;
}

export function App() {
  const [file, setFile] = useState<File | null>(null);
  const [reportId, setReportId] = useState<ReportId>("maturity-wise");
  const [pageNumber, setPageNumber] = useState(22);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMeta, setPreviewMeta] = useState<PreviewMeta | null>(null);
  const [inspectResult, setInspectResult] = useState<MasterInspectResult | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [busyFormat, setBusyFormat] = useState<ReportFormat | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  const report = useMemo(() => REPORTS.find((r) => r.id === reportId)!, [reportId]);

  const setPreview = useCallback((url: string | null) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = url;
    setPreviewUrl(url);
  }, []);

  useEffect(() => {
    setPreview(null);
    setPreviewMeta(null);
    setInspectResult(null);
    setStatus({ kind: "idle" });
  }, [file, pageNumber, reportId, setPreview]);

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    setInspecting(true);
    setStatus({ kind: "loading", message: "Reading portfolio…" });
    inspectMaster(file)
      .then((result) => {
        if (cancelled) return;
        setInspectResult(result);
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
    setPageNumber(meta.defaultPage);
  }, []);

  const runPreview = useCallback(async () => {
    if (!file) return;
    setPreviewing(true);
    setStatus({ kind: "loading", message: "Generating preview…" });
    try {
      const [meta, url] = await Promise.all([
        previewReport(reportId, file, pageNumber),
        previewReportPdf(reportId, file, pageNumber),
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
  }, [file, pageNumber, reportId, setPreview]);

  const runDownload = useCallback(
    async (format: ReportFormat) => {
      if (!file) return;
      setBusyFormat(format);
      setStatus({ kind: "loading", message: `Generating ${format.toUpperCase()}…` });
      try {
        const { blob, filename } = await generateReport(reportId, file, pageNumber, format);
        downloadBlob(blob, filename);
        setStatus({ kind: "ready" });
      } catch (err) {
        setStatus({ kind: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        setBusyFormat(null);
      }
    },
    [file, pageNumber, reportId],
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
      ) : (
        <span>
          {previewMeta.yearCount} years · {previewMeta.rowCount} holdings · Total Rs.{" "}
          {Number(previewMeta.investmentsTotal).toLocaleString("en-LK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      )}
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
          <label className="field">
            <span>Page number</span>
            <input
              type="number"
              min={1}
              value={pageNumber}
              onChange={(e) => setPageNumber(Number(e.target.value) || 1)}
            />
          </label>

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
