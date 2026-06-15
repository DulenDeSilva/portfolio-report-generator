import { useCallback, useRef, useState } from "react";
import {
  type PreviewResult,
  type ReportFormat,
  downloadBlob,
  generateMaturityWise,
  previewMaturityWise,
} from "./api.js";

type Status = { kind: "idle" | "loading" | "error" | "ready"; message?: string };

export function App() {
  const [file, setFile] = useState<File | null>(null);
  const [pageNumber, setPageNumber] = useState(22);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [busyFormat, setBusyFormat] = useState<ReportFormat | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const onSelectFile = useCallback((f: File | null) => {
    setFile(f);
    setPreview(null);
    setStatus({ kind: "idle" });
  }, []);

  const handleFiles = useCallback(
    (files: FileList | null) => {
      const f = files?.[0];
      if (!f) return;
      if (!/\.xlsx$/i.test(f.name)) {
        setStatus({ kind: "error", message: "Please select a .xlsx master file." });
        return;
      }
      onSelectFile(f);
    },
    [onSelectFile],
  );

  const runPreview = useCallback(async () => {
    if (!file) return;
    setStatus({ kind: "loading", message: "Parsing and reconciling…" });
    try {
      const result = await previewMaturityWise(file, pageNumber);
      setPreview(result);
      setStatus({ kind: "ready" });
    } catch (err) {
      setPreview(null);
      setStatus({ kind: "error", message: err instanceof Error ? err.message : String(err) });
    }
  }, [file, pageNumber]);

  const runDownload = useCallback(
    async (format: ReportFormat) => {
      if (!file) return;
      setBusyFormat(format);
      setStatus({ kind: "loading", message: `Generating ${format.toUpperCase()}…` });
      try {
        const { blob, filename } = await generateMaturityWise(file, pageNumber, format);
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
        <h2>Maturity Date wise report</h2>
        <p className="muted">
          Upload the master investment portfolio workbook to generate the report (PDF or Excel).
        </p>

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
            <span>Start page number</span>
            <input
              type="number"
              min={1}
              value={pageNumber}
              onChange={(e) => setPageNumber(Number(e.target.value) || 1)}
            />
          </label>

          <div className="actions">
            <button className="btn ghost" disabled={!file || status.kind === "loading"} onClick={runPreview}>
              Preview totals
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

        {preview && <PreviewPanel preview={preview} />}
      </main>

      <footer className="foot muted">Runs offline · no data is stored on the server.</footer>
    </div>
  );
}

function PreviewPanel({ preview }: { preview: PreviewResult }) {
  return (
    <section className="preview">
      <div className="preview-head">
        <div>
          <div className="muted">Entity</div>
          <div className="strong">{preview.entity}</div>
        </div>
        <div>
          <div className="muted">As at</div>
          <div className="strong">{preview.asAtLabel}</div>
        </div>
        <div>
          <div className="muted">Reconciliation</div>
          <div className={preview.reconciliation.ok ? "ok" : "bad"}>
            {preview.reconciliation.ok ? "PASS" : "FAIL"}
          </div>
        </div>
      </div>

      {!preview.reconciliation.ok && (
        <div className="banner error">
          Reconciliation failed:
          <ul>
            {preview.reconciliation.failures.map((f) => (
              <li key={f.name}>
                {f.name} (diff {f.difference})
              </li>
            ))}
          </ul>
        </div>
      )}

      <table className="grid">
        <thead>
          <tr>
            <th>Year</th>
            <th>Holdings</th>
            <th className="num">Subtotal (Rs)</th>
          </tr>
        </thead>
        <tbody>
          {preview.years.map((y) => (
            <tr key={y.year}>
              <td>{y.year}</td>
              <td>{y.holdings}</td>
              <td className="num">{fmt(y.subtotal)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}>Subtotal (Total Investments)</td>
            <td className="num">{fmt(preview.footer.subtotal)}</td>
          </tr>
          {preview.footer.savings && (
            <tr>
              <td colSpan={2}>Savings A/C - DFCC BANK</td>
              <td className="num">{fmt(preview.footer.savings)}</td>
            </tr>
          )}
          {preview.footer.loans && (
            <tr>
              <td colSpan={2}>Loans to Members</td>
              <td className="num">{fmt(preview.footer.loans)}</td>
            </tr>
          )}
          {preview.footer.totalPortfolio && (
            <tr className="grand">
              <td colSpan={2}>Total Portfolio</td>
              <td className="num">{fmt(preview.footer.totalPortfolio)}</td>
            </tr>
          )}
        </tfoot>
      </table>
    </section>
  );
}

function fmt(value: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
