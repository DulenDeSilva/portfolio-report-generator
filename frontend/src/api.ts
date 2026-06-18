export interface YearSubtotal {
  year: number;
  holdings: number;
  subtotal: string;
}

export interface PreviewResult {
  entity: string;
  asAtLabel: string;
  reconciliation: {
    ok: boolean;
    failures: { name: string; difference: string }[];
  };
  years: YearSubtotal[];
  footer: {
    subtotal: string;
    savings: string | null;
    loans: string | null;
    totalPortfolio: string | null;
  };
}

export interface C2iPageNumbers {
  sheet1: number;
  calculationSheet: number;
  calculation: number;
  sheet2: number;
  pieChart: number;
}

export function defaultC2iPageNumbers(page: number): C2iPageNumbers {
  return { sheet1: page, calculationSheet: page, calculation: page, sheet2: page, pieChart: page };
}

export type ReportId =
  | "maturity-wise"
  | "schedule-c2i"
  | "schedule-c4"
  | "schedule-c5"
  | "schedule-c6"
  | "schedule-c6i"
  | "schedule-h";

export interface ReportMeta {
  id: ReportId;
  label: string;
  description: string;
  defaultPage: number;
  supportsPreview: boolean;
  supportsRatings?: boolean;
}

export const REPORTS: ReportMeta[] = [
  {
    id: "maturity-wise",
    label: "Maturity Date wise",
    description: "All holdings sorted by maturity date, grouped by year.",
    defaultPage: 22,
    supportsPreview: true,
  },
  {
    id: "schedule-c2i",
    label: "Schedule C(2)i — Rate Wise",
    description: "Five-sheet workbook: type-wise, rate-wise, calculations, and bar chart.",
    defaultPage: 21,
    supportsPreview: true,
  },
  {
    id: "schedule-c4",
    label: "Schedule C4 — Period wise",
    description: "Total investments by maturity year plus loans comparison.",
    defaultPage: 23,
    supportsPreview: false,
  },
  {
    id: "schedule-c5",
    label: "Schedule C5 — FDs by institution",
    description: "Fixed deposits grouped by bank with share of total FDs.",
    defaultPage: 24,
    supportsPreview: false,
    supportsRatings: true,
  },
  {
    id: "schedule-c6",
    label: "Schedule C6 — Debentures by institution",
    description: "Debentures grouped by bank with share of total.",
    defaultPage: 25,
    supportsPreview: false,
  },
  {
    id: "schedule-c6i",
    label: "Schedule C6i — Debenture maturities",
    description: "Debenture holdings by maturity year with profile chart.",
    defaultPage: 26,
    supportsPreview: false,
  },
  {
    id: "schedule-h",
    label: "Schedule H — Portfolio breakdown",
    description: "Government vs commercial institutions with percentage splits.",
    defaultPage: 31,
    supportsPreview: false,
  },
];

export async function previewMaturityWise(
  file: File,
  pageNumber: number,
): Promise<PreviewResult> {
  const form = new FormData();
  form.append("master", file);
  form.append("pageNumber", String(pageNumber));

  const res = await fetch("/api/reports/maturity-wise/preview", {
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
  extras?: { ratingsJson?: string; c2iPageNumbers?: C2iPageNumbers },
): Promise<{ blob: Blob; filename: string }> {
  const form = new FormData();
  form.append("master", file);
  form.append("pageNumber", String(pageNumber));
  if (extras?.ratingsJson) form.append("ratings", extras.ratingsJson);
  if (extras?.c2iPageNumbers) form.append("c2iPageNumbers", JSON.stringify(extras.c2iPageNumbers));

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

/** @deprecated use generateReport */
export async function generateMaturityWise(
  file: File,
  pageNumber: number,
  format: ReportFormat,
): Promise<{ blob: Blob; filename: string }> {
  return generateReport("maturity-wise", file, pageNumber, format);
}

/**
 * Generate the report as a PDF and return an object URL for inline preview.
 * Caller is responsible for revoking the URL when no longer needed.
 */
export async function previewReportPdf(
  reportId: ReportId,
  file: File,
  pageNumber: number,
  extras?: { ratingsJson?: string; c2iPageNumbers?: C2iPageNumbers },
): Promise<string> {
  const { blob } = await generateReport(reportId, file, pageNumber, "pdf", extras);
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
