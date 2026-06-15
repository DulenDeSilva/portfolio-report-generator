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

export type ReportFormat = "pdf" | "xlsx";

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

export async function generateMaturityWise(
  file: File,
  pageNumber: number,
  format: ReportFormat,
): Promise<{ blob: Blob; filename: string }> {
  const form = new FormData();
  form.append("master", file);
  form.append("pageNumber", String(pageNumber));

  const res = await fetch(`/api/reports/maturity-wise?format=${format}`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }

  const blob = await res.blob();
  const filename = format === "xlsx" ? "Maturity-Date-Wise.xlsx" : "Maturity-Date-Wise.pdf";
  return { blob, filename };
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
