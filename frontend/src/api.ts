export type ReportFormat = "pdf" | "xlsx";

export interface ScheduleC3PreviewResult {
  entity: string;
  asAtLabel: string;
  maturityYear: number;
  title: string;
  rowCount: number;
  grandTotal: string;
  months: { month: string; total: string }[];
}

export interface ReportMeta {
  id: "schedule-c3";
  label: string;
  description: string;
  defaultPage: number;
}

export const REPORT: ReportMeta = {
  id: "schedule-c3",
  label: "Schedule C3 — Maturities this year",
  description:
    "Investments maturing in the portfolio year, sorted by maturity date with monthly subtotals.",
  defaultPage: 22,
};

export async function previewScheduleC3(
  file: File,
  pageNumber: number,
): Promise<ScheduleC3PreviewResult> {
  const form = new FormData();
  form.append("master", file);
  form.append("pageNumber", String(pageNumber));

  const res = await fetch("/api/reports/schedule-c3/preview", {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }
  return res.json();
}

export async function generateScheduleC3(
  file: File,
  pageNumber: number,
  format: ReportFormat,
): Promise<{ blob: Blob; filename: string }> {
  const form = new FormData();
  form.append("master", file);
  form.append("pageNumber", String(pageNumber));

  const res = await fetch(`/api/reports/schedule-c3?format=${format}`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }

  const blob = await res.blob();
  const ext = format === "xlsx" ? "xlsx" : "pdf";
  return { blob, filename: `Schedule-C3.${ext}` };
}

export async function previewScheduleC3Pdf(file: File, pageNumber: number): Promise<string> {
  const { blob } = await generateScheduleC3(file, pageNumber, "pdf");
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
