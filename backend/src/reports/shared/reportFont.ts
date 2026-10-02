import { AsyncLocalStorage } from "node:async_hooks";

/** Font families offered on each report generation. PDF uses built-in standard fonts. */
export const REPORT_FONT_STYLES = ["helvetica", "times", "courier"] as const;
export type ReportFontStyle = (typeof REPORT_FONT_STYLES)[number];

export const DEFAULT_REPORT_FONT: ReportFontStyle = "helvetica";

/** Percentage of the designed board size. Kept inside 80–130% so A4 tables still fit. */
export const REPORT_FONT_SIZES = ["80", "90", "100", "110", "120", "130"] as const;
export type ReportFontSize = (typeof REPORT_FONT_SIZES)[number];
export const DEFAULT_REPORT_FONT_SIZE: ReportFontSize = "100";

const FONT_SIZE_SCALE: Record<ReportFontSize, number> = {
  "80": 0.8,
  "90": 0.9,
  "100": 1,
  "110": 1.1,
  "120": 1.2,
  "130": 1.3,
};

interface ReportFontContext {
  style: ReportFontStyle;
  size: ReportFontSize;
}

interface ReportFontFaces {
  id: ReportFontStyle;
  pdf: { regular: string; bold: string; italic: string; boldItalic: string };
  excel: string;
  chart: string;
}

const FACES: Record<ReportFontStyle, ReportFontFaces> = {
  helvetica: {
    id: "helvetica",
    pdf: {
      regular: "Helvetica",
      bold: "Helvetica-Bold",
      italic: "Helvetica-Oblique",
      boldItalic: "Helvetica-BoldOblique",
    },
    excel: "Calibri",
    chart: "Arial",
  },
  times: {
    id: "times",
    pdf: {
      regular: "Times-Roman",
      bold: "Times-Bold",
      italic: "Times-Italic",
      boldItalic: "Times-BoldItalic",
    },
    excel: "Times New Roman",
    chart: "Times New Roman",
  },
  courier: {
    id: "courier",
    pdf: {
      regular: "Courier",
      bold: "Courier-Bold",
      italic: "Courier-Oblique",
      boldItalic: "Courier-BoldOblique",
    },
    excel: "Courier New",
    chart: "Courier New",
  },
};

const store = new AsyncLocalStorage<ReportFontContext>();

export function fontStyleFromBody(body: Record<string, unknown>): ReportFontStyle {
  const raw = String(body.fontStyle ?? body.font ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-");
  if (raw === "times" || raw === "times-roman" || raw === "times-new-roman" || raw === "serif") {
    return "times";
  }
  if (raw === "courier" || raw === "courier-new" || raw === "mono" || raw === "monospace") {
    return "courier";
  }
  return "helvetica";
}

export function fontSizeFromBody(body: Record<string, unknown>): ReportFontSize {
  const raw = String(body.fontSize ?? "")
    .trim()
    .toLowerCase()
    .replace("%", "");
  if ((REPORT_FONT_SIZES as readonly string[]).includes(raw)) return raw as ReportFontSize;
  if (raw === "small" || raw === "s") return "90";
  if (raw === "large" || raw === "l") return "110";
  return "100";
}

export function runWithReportFont<T>(
  style: ReportFontStyle,
  fn: () => T,
  size: ReportFontSize = DEFAULT_REPORT_FONT_SIZE,
): T {
  return store.run({ style, size }, fn);
}

export async function usingRequestFont<T>(
  req: { body?: unknown; query?: unknown },
  work: () => T | Promise<T>,
): Promise<T> {
  const merged: Record<string, unknown> = {
    ...(isRecord(req.query) ? req.query : {}),
    ...(isRecord(req.body) ? req.body : {}),
  };
  return store.run({ style: fontStyleFromBody(merged), size: fontSizeFromBody(merged) }, work);
}

export function currentReportFont(): ReportFontFaces {
  return FACES[store.getStore()?.style ?? DEFAULT_REPORT_FONT];
}

export function currentFontSizeScale(): number {
  return FONT_SIZE_SCALE[store.getStore()?.size ?? DEFAULT_REPORT_FONT_SIZE];
}

/** Apply the generation's size step. Default leaves the designed size unchanged. */
export function scaleFontSize(size: number): number {
  return Math.round(size * currentFontSizeScale() * 10) / 10;
}

/**
 * Grow a designed row, header, or gap when the user picked a size above 100%.
 * At 100% and below the original measurement is kept.
 */
export function layoutPx(size: number): number {
  const scale = currentFontSizeScale();
  if (scale <= 1) return size;
  return Math.ceil(size * scale);
}

/** Map PDFKit standard font names onto the font chosen for this generation. */
export function mapStandardPdfFont(src: string): string {
  const faces = currentReportFont().pdf;
  const known =
    src.startsWith("Helvetica") || src.startsWith("Times") || src.startsWith("Courier");
  if (!known) return src;
  const bold = src.includes("Bold");
  const italic = src.includes("Oblique") || src.includes("Italic");
  if (bold && italic) return faces.boldItalic;
  if (bold) return faces.bold;
  if (italic) return faces.italic;
  return faces.regular;
}

export function currentExcelFontName(): string {
  return currentReportFont().excel;
}

export function canvasFont(size: number, bold = false): string {
  return `${bold ? "bold " : ""}${scaleFontSize(size)}px "${currentReportFont().chart}"`;
}

export function canvasFontFamily(): string {
  return currentReportFont().chart;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
