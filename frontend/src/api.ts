export type ReportFormat = "pdf" | "xlsx";
export type ReportId =
  | "schedule-c3"
  | "maturity-wise"
  | "investment-maturities"
  | "month-maturity-summary";
export type InvestmentMaturitiesScope = "month" | "all-months";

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

export interface InvestmentMaturitiesPreviewResult {
  entity: string;
  asAtLabel: string;
  sheetName: string;
  holdingsCount: number;
  year: number;
  scope: InvestmentMaturitiesScope;
  sectionCount: number;
  reconciliation: ReconciliationPreview;
  sections: { month: number; monthName: string; title: string; rowCount: number }[];
}

export interface MonthMaturitySummaryPreviewResult {
  entity: string;
  asAtLabel: string;
  sheetName: string;
  holdingsCount: number;
  year: number;
  title: string;
  scheduleLabel: string;
  grandTotal: string;
  reconciliation: ReconciliationPreview;
  months: { month: string; total: string; types: Record<string, string> }[];
}

export type ReportPreviewResult =
  | ScheduleC3PreviewResult
  | MaturityWisePreviewResult
  | InvestmentMaturitiesPreviewResult
  | MonthMaturitySummaryPreviewResult;

export interface ReportMeta {
  id: ReportId;
  label: string;
  description: string;
  defaultPage: number;
  usesPageNumber: boolean;
  usesYearPicker?: boolean;
  usesMaturityPeriod?: boolean;
}

export const MONTH_OPTIONS = [
  { value: 1, label: "January" },
  { value: 2, label: "February" },
  { value: 3, label: "March" },
  { value: 4, label: "April" },
  { value: 5, label: "May" },
  { value: 6, label: "June" },
  { value: 7, label: "July" },
  { value: 8, label: "August" },
  { value: 9, label: "September" },
  { value: 10, label: "October" },
  { value: 11, label: "November" },
  { value: 12, label: "December" },
] as const;

export const REPORTS: ReportMeta[] = [
  {
    id: "schedule-c3",
    label: "Schedule C3 — Maturities this year",
    description:
      "Investments maturing in the portfolio year, sorted by maturity date with monthly subtotals.",
    defaultPage: 22,
    usesPageNumber: true,
  },
  {
    id: "maturity-wise",
    label: "Maturity Date wise",
    description:
      "All investments sorted by maturity date, grouped by year with annual subtotals.",
    defaultPage: 22,
    usesPageNumber: true,
  },
  {
    id: "investment-maturities",
    label: "Investment Maturities — Monthwise",
    description:
      "Principal maturities due in a selected month, or all months with maturities stacked in one file.",
    defaultPage: 0,
    usesPageNumber: false,
    usesYearPicker: true,
    usesMaturityPeriod: true,
  },
  {
    id: "month-maturity-summary",
    label: "Month Maturity Summary",
    description:
      "Maturities in the selected year by month and investment type, with a summary bar chart.",
    defaultPage: 0,
    usesPageNumber: false,
    usesYearPicker: true,
  },
];

export interface ReportYearOptions {
  year: number;
  month?: number;
  scope?: InvestmentMaturitiesScope;
}

function appendReportYearFields(
  form: FormData,
  reportId: ReportId,
  options?: ReportYearOptions,
): void {
  const meta = REPORTS.find((r) => r.id === reportId);
  if (!options || (!meta?.usesYearPicker && !meta?.usesMaturityPeriod)) return;
  form.append("year", String(options.year));
  if (reportId === "investment-maturities") {
    form.append("month", String(options.month ?? 1));
    form.append("scope", options.scope ?? "month");
  }
}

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
  options?: ReportYearOptions,
): Promise<ReportPreviewResult> {
  const form = new FormData();
  form.append("master", file);
  if (REPORTS.find((r) => r.id === reportId)?.usesPageNumber) {
    form.append("pageNumber", String(pageNumber));
  }
  appendReportYearFields(form, reportId, options);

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
  options?: ReportYearOptions,
  preview = false,
): Promise<{ blob: Blob; filename: string }> {
  const form = new FormData();
  form.append("master", file);
  if (REPORTS.find((r) => r.id === reportId)?.usesPageNumber) {
    form.append("pageNumber", String(pageNumber));
  }
  appendReportYearFields(form, reportId, options);

  const previewQ = preview ? "&preview=true" : "";
  const res = await fetch(`/api/reports/${reportId}?format=${format}${previewQ}`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }

  const blob = await res.blob();
  const disposition = res.headers.get("Content-Disposition");
  const fromHeader = disposition?.match(/filename="([^"]+)"/)?.[1];
  if (fromHeader) return { blob, filename: fromHeader };

  const meta = REPORTS.find((r) => r.id === reportId)!;
  const ext = format === "xlsx" ? "xlsx" : "pdf";
  const filename = `${meta.label.replace(/[^a-z0-9]+/gi, "-")}.${ext}`;
  return { blob, filename };
}

export async function previewReportPdf(
  reportId: ReportId,
  file: File,
  pageNumber: number,
  options?: ReportYearOptions,
): Promise<string> {
  const { blob } = await generateReport(reportId, file, pageNumber, "pdf", options, true);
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

export function yearFromAsAtLabel(label: string): number | null {
  const m = label.match(/\b(20\d{2})\b/);
  return m ? Number(m[1]) : null;
}
