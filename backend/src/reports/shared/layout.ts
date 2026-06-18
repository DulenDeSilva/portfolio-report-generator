import type PDFDocument from "pdfkit";

export type PdfDoc = InstanceType<typeof PDFDocument>;

export const MARGIN = 28;
export const BLUE = "#1F4E78";
/** A4 portrait content width (595.28pt − 2×margin). */
export const CONTENT_W = 539;

/** Board-report typography (pt). */
export const FONT = {
  entity: 12,
  title: 10,
  schedule: 10,
  tableHeader: 7.5,
  tableData: 7,
  footer: 7.5,
  page: 8,
} as const;

const PCT_FMT = new Intl.NumberFormat("en-US", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatPercent(share: number): string {
  return PCT_FMT.format(share);
}

export function drawReportHeader(
  doc: PdfDoc,
  entity: string,
  title: string,
  opts: { subtitle?: string; scheduleLabel?: string; width?: number } = {},
): void {
  const w = opts.width ?? CONTENT_W;
  const titleY = MARGIN + (opts.scheduleLabel ? 14 : 0);
  doc.fillColor("black");
  if (opts.scheduleLabel) {
    doc.fontSize(FONT.schedule).font("Helvetica-Bold").text(opts.scheduleLabel, MARGIN, MARGIN, {
      width: w,
      align: "right",
    });
  }
  doc.fontSize(FONT.entity).font("Helvetica-Bold").text(entity, MARGIN, titleY, {
    width: w,
    align: "center",
  });
  doc.fontSize(FONT.title).font("Helvetica-Bold").text(title, { width: w, align: "center" });
  if (opts.subtitle) {
    doc.text(opts.subtitle, { width: w, align: "center", underline: true });
  }
  doc.font("Helvetica");
}

export function drawPageNumber(
  doc: PdfDoc,
  pageNumber: number,
  width = CONTENT_W,
  pageOffset = 0,
): void {
  doc.fontSize(FONT.page).fillColor("black").text(
    `Page - ${pageNumber + pageOffset}`,
    MARGIN,
    doc.page.height - MARGIN - 10,
    { width, align: "right" },
  );
}

export function drawTableRule(doc: PdfDoc, y: number, width: number, color = "black"): void {
  doc.moveTo(MARGIN, y).lineTo(MARGIN + width, y).strokeColor(color).lineWidth(0.5).stroke();
  doc.strokeColor("black");
}

/** Prominent blue separator used between year/section groups. */
export function drawBlueRule(doc: PdfDoc, y: number, width: number): void {
  doc.moveTo(MARGIN, y).lineTo(MARGIN + width, y).strokeColor(BLUE).lineWidth(1).stroke();
  doc.strokeColor("black").lineWidth(0.5);
}

export interface PdfColumn {
  key: string;
  label: string;
  w: number;
  align?: "left" | "right" | "center";
}

/** Draw a single-row column header band; returns y below the rule. */
export function drawColumnHeaders(doc: PdfDoc, y: number, cols: PdfColumn[], tableW: number): number {
  doc.font("Helvetica-Bold").fontSize(FONT.tableHeader).fillColor("black");
  let x = MARGIN;
  for (const col of cols) {
    doc.text(col.label, x + 1, y + 2, { width: col.w - 2, align: col.align ?? "left" });
    x += col.w;
  }
  const bottom = y + 14;
  drawTableRule(doc, bottom, tableW);
  doc.font("Helvetica");
  return bottom + 2;
}

/** Draw a data row from a key→value map. */
export function drawDataCells(
  doc: PdfDoc,
  y: number,
  cols: PdfColumn[],
  cells: Record<string, string>,
  bold = false,
): void {
  doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(FONT.tableData).fillColor("black");
  let x = MARGIN;
  for (const col of cols) {
    const v = cells[col.key] ?? "";
    if (v) doc.text(v, x + 1, y, { width: col.w - 2, align: col.align ?? "left", lineBreak: false });
    x += col.w;
  }
}

export function ensureSpace(
  doc: PdfDoc,
  y: number,
  needed: number,
  redraw?: () => number,
): number {
  if (y + needed <= doc.page.height - MARGIN - 24) return y;
  doc.addPage();
  return redraw ? redraw() : MARGIN;
}
