import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  REPORTS,
  type C2iPageNumbers,
  type ReportFormat,
  type ReportId,
  defaultC2iPageNumbers,
  downloadBlob,
  generateReport,
  previewReportPdf,
} from "./api.js";

type Status = { kind: "idle" | "loading" | "error" | "ready"; message?: string };

const DEFAULT_RATINGS = `{
  "Seylan Bank": { "prior": "A+", "current": "A+" },
  "Bank of Ceylon": { "prior": "AA-", "current": "AA-" },
  "National Savings Bank": { "prior": "A", "current": "A" },
  "National Development Bank": { "prior": "A", "current": "A" },
  "DFCC Bank": { "prior": "A", "current": "A" },
  "People's Bank": { "prior": "AA-", "current": "AA-" }
}`;

export function App() {
  const [file, setFile] = useState<File | null>(null);
  const [reportId, setReportId] = useState<ReportId>("maturity-wise");
  const [pageNumber, setPageNumber] = useState(22);
  const [c2iPages, setC2iPages] = useState<C2iPageNumbers>(defaultC2iPageNumbers(21));
  const [ratingsJson, setRatingsJson] = useState(DEFAULT_RATINGS);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [busyFormat, setBusyFormat] = useState<ReportFormat | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  const report = useMemo(() => REPORTS.find((r) => r.id === reportId)!, [reportId]);

  // Replace (and revoke) the current preview object URL.
  const setPreview = useCallback((url: string | null) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = url;
    setPreviewUrl(url);
  }, []);

  // Any input change makes the current preview stale.
  useEffect(() => {
    setPreview(null);
    setStatus({ kind: "idle" });
  }, [file, reportId, pageNumber, ratingsJson, c2iPages, setPreview]);

  // Revoke the object URL on unmount.
  useEffect(() => () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
  }, []);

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
    if (id === "schedule-c2i") setC2iPages(defaultC2iPageNumbers(meta.defaultPage));
  }, []);

  const reportExtras = useCallback(() => {
    const ratings =
      report.supportsRatings && ratingsJson.trim() ? { ratingsJson: ratingsJson.trim() } : {};
    const c2i =
      reportId === "schedule-c2i" ? { c2iPageNumbers: c2iPages } : {};
    const merged = { ...ratings, ...c2i };
    return Object.keys(merged).length ? merged : undefined;
  }, [report.supportsRatings, ratingsJson, reportId, c2iPages]);

  const runPreview = useCallback(async () => {
    if (!file) return;
    setPreviewing(true);
    setStatus({ kind: "loading", message: "Generating preview…" });
    try {
      const url = await previewReportPdf(reportId, file, pageNumber, reportExtras());
      setPreview(url);
      setStatus({ kind: "ready" });
    } catch (err) {
      setPreview(null);
      setStatus({ kind: "error", message: err instanceof Error ? err.message : String(err) });
    } finally {
      setPreviewing(false);
    }
  }, [file, reportId, pageNumber, reportExtras, setPreview]);

  const runDownload = useCallback(
    async (format: ReportFormat) => {
      if (!file) return;
      setBusyFormat(format);
      setStatus({ kind: "loading", message: `Generating ${format.toUpperCase()}…` });
      try {
        const { blob, filename } = await generateReport(
          reportId,
          file,
          pageNumber,
          format,
          reportExtras(),
        );
        downloadBlob(blob, filename);
        setStatus({ kind: "ready" });
      } catch (err) {
        setStatus({ kind: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        setBusyFormat(null);
      }
    },
    [file, reportId, pageNumber, reportExtras],
  );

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

        {report.supportsRatings && (
          <label className="field ratings-field">
            <span>Credit ratings (JSON, optional)</span>
            <textarea
              value={ratingsJson}
              onChange={(e) => setRatingsJson(e.target.value)}
              rows={6}
              spellCheck={false}
            />
          </label>
        )}

        <div className="controls">
          <label className="field">
            <span>Start page number</span>
            <input
              type="number"
              min={1}
              value={pageNumber}
              onChange={(e) => {
                const n = Number(e.target.value) || 1;
                setPageNumber(n);
                if (reportId === "schedule-c2i") setC2iPages(defaultC2iPageNumbers(n));
              }}
            />
          </label>

          {reportId === "schedule-c2i" && (
            <fieldset className="c2i-pages">
              <legend>Page numbers per sheet</legend>
              <div className="c2i-pages-grid">
                {(
                  [
                    ["sheet1", "Sheet1"],
                    ["calculationSheet", "calculation sheet"],
                    ["calculation", "Calculation"],
                    ["sheet2", "Sheet2"],
                    ["pieChart", "Pie Chart - pg 21"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="field compact">
                    <span>{label}</span>
                    <input
                      type="number"
                      min={1}
                      value={c2iPages[key]}
                      onChange={(e) =>
                        setC2iPages((p) => ({ ...p, [key]: Number(e.target.value) || 1 }))
                      }
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          )}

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
