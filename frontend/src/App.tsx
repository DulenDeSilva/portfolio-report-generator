import { useCallback, useEffect, useRef, useState } from "react";
import {
  REPORT,
  type ReportFormat,
  type ScheduleC3PreviewResult,
  downloadBlob,
  generateScheduleC3,
  previewScheduleC3,
  previewScheduleC3Pdf,
} from "./api.js";

type Status = { kind: "idle" | "loading" | "error" | "ready"; message?: string };

export function App() {
  const [file, setFile] = useState<File | null>(null);
  const [pageNumber, setPageNumber] = useState(REPORT.defaultPage);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMeta, setPreviewMeta] = useState<ScheduleC3PreviewResult | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [busyFormat, setBusyFormat] = useState<ReportFormat | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  const setPreview = useCallback((url: string | null) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = url;
    setPreviewUrl(url);
  }, []);

  useEffect(() => {
    setPreview(null);
    setPreviewMeta(null);
    setStatus({ kind: "idle" });
  }, [file, pageNumber, setPreview]);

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

  const runPreview = useCallback(async () => {
    if (!file) return;
    setPreviewing(true);
    setStatus({ kind: "loading", message: "Generating preview…" });
    try {
      const [meta, url] = await Promise.all([
        previewScheduleC3(file, pageNumber),
        previewScheduleC3Pdf(file, pageNumber),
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
  }, [file, pageNumber, setPreview]);

  const runDownload = useCallback(
    async (format: ReportFormat) => {
      if (!file) return;
      setBusyFormat(format);
      setStatus({ kind: "loading", message: `Generating ${format.toUpperCase()}…` });
      try {
        const { blob, filename } = await generateScheduleC3(file, pageNumber, format);
        downloadBlob(blob, filename);
        setStatus({ kind: "ready" });
      } catch (err) {
        setStatus({ kind: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        setBusyFormat(null);
      }
    },
    [file, pageNumber],
  );

  return (
    <div className="page">
      <header className="masthead">
        <h1>Portfolio Report Generator</h1>
        <p>The Mercantile Service Provident Society</p>
      </header>

      <main className="card">
        <h2>{REPORT.label}</h2>
        <p className="muted">{REPORT.description}</p>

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
            <button className="btn ghost" disabled={!file || previewing} onClick={runPreview}>
              {previewing ? "Generating…" : "Preview"}
            </button>
            <button
              className="btn"
              disabled={!file || busyFormat !== null}
              onClick={() => runDownload("pdf")}
            >
              {busyFormat === "pdf" ? "Generating…" : "Download PDF"}
            </button>
            <button
              className="btn"
              disabled={!file || busyFormat !== null}
              onClick={() => runDownload("xlsx")}
            >
              {busyFormat === "xlsx" ? "Generating…" : "Download Excel"}
            </button>
          </div>
        </div>

        {previewMeta && (
          <div className="preview-summary muted">
            <span>{previewMeta.asAtLabel}</span>
            <span>
              Maturity year: {previewMeta.maturityYear} · {previewMeta.rowCount} rows · Total Rs.{" "}
              {Number(previewMeta.grandTotal).toLocaleString("en-LK", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </span>
          </div>
        )}

        {status.kind === "error" && <div className="banner error">{status.message}</div>}
        {status.kind === "loading" && <div className="banner info">{status.message}</div>}

        {previewUrl && (
          <section className="pdf-preview">
            <div className="preview-bar">
              <span className="muted">Preview — {REPORT.label}</span>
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
