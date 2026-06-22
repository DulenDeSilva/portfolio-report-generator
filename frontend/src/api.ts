export type ReportFormat = "pdf" | "xlsx";
export type ReportId = "schedule-c3" | "maturity-wise";

export interface ReconciliationPreview {
  ok: boolean;
  failures: { name: string; difference: string }[];
}

export interface MasterInspectResult {
  sheetName: string;
  entity: string;
  asAtLabel: string;
  holdings: number;
  sections: { kind: string; label: string; holdings: number; declared: string; computed: string }[];
  worksheets: {
    name: string;
    score: number;
    dataRows: number;
    sectionTotals: number;
    hasTotalInvestments: boolean;
    looksLikeReportOutput: boolean;
    selected: boolean;
  }[];
  reconciliation: ReconciliationPreview;
}

export interface ScheduleC3PreviewResult {
  entity: string;
  asAtLabel: string;
  sheetName: string;
  holdingsCount: number;
  maturityYear: number;
  title: string;
  rowCount: number;
  grandTotal: string;
  reconciliation: ReconciliationPreview;
  months: { month: string; total: string }[];
}

export interface MaturityWisePreviewResult {
  entity: string;
  asAtLabel: string;
  sheetName: string;
  holdingsCount: number;
  title: string;
  subtitle: string;
  rowCount: number;
  yearCount: number;
  investmentsTotal: string;
  reconciliation: ReconciliationPreview;
  years: { year: number; subtotal: string; holdings: number }[];
}

export interface ReportMeta {
  id: ReportId;
  label: string;
  description: string;
  defaultPage: number;
}

export const REPORTS: ReportMeta[] = [
  {
    id: "schedule-c3",
    label: "Schedule C3 — Maturities this year",
    description:
      "Investments maturing in the portfolio year, sorted by maturity date with monthly subtotals.",
    defaultPage: 22,
  },
  {
    id: "maturity-wise",
    label: "Maturity Date wise",
    description:
      "All investments sorted by maturity date, grouped by year with annual subtotals.",
    defaultPage: 22,
  },
];

export async function inspectMaster(file: File): Promise<MasterInspectResult> {
  const form = new FormData();
  form.append("master", file);

  const res = await fetch("/api/master/inspect", { method: "POST", body: form });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }
  return res.json();
}

export async function previewReport(
  reportId: ReportId,
  file: File,
  pageNumber: number,
): Promise<ScheduleC3PreviewResult | MaturityWisePreviewResult> {
  const form = new FormData();
  form.append("master", file);
  form.append("pageNumber", String(pageNumber));

  const res = await fetch(`/api/reports/${reportId}/preview`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }
  return res.json();
}

export async function generateReport(
  reportId: ReportId,
  file: File,
  pageNumber: number,
  format: ReportFormat,
): Promise<{ blob: Blob; filename: string }> {
  const form = new FormData();
  form.append("master", file);
  form.append("pageNumber", String(pageNumber));

  const res = await fetch(`/api/reports/${reportId}?format=${format}`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }

  const blob = await res.blob();
  const meta = REPORTS.find((r) => r.id === reportId)!;
  const ext = format === "xlsx" ? "xlsx" : "pdf";
  const filename = `${meta.label.replace(/[^a-z0-9]+/gi, "-")}.${ext}`;
  return { blob, filename };
}

export async function previewReportPdf(
  reportId: ReportId,
  file: File,
  pageNumber: number,
): Promise<string> {
  const { blob } = await generateReport(reportId, file, pageNumber, "pdf");
  return URL.createObjectURL(blob);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
