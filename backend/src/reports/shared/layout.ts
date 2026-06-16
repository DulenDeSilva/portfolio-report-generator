import type PDFDocument from "pdfkit";

export type PdfDoc = InstanceType<typeof PDFDocument>;

export const MARGIN = 28;
export const BLUE = "#1F4E78";
/** A4 portrait content width (595.28pt − 2×margin). */
export const CONTENT_W = 539;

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
  doc.fillColor("black");
  if (opts.scheduleLabel) {
    doc.fontSize(10).font("Helvetica-Bold").text(opts.scheduleLabel, MARGIN, MARGIN, {
      width: w,
      align: "right",
    });
  }
  doc.fontSize(12).text(entity, MARGIN, MARGIN + (opts.scheduleLabel ? 14 : 0), {
    width: w,
    align: "center",
  });
  doc.fontSize(10).text(title, { width: w, align: "center" });
  if (opts.subtitle) doc.text(opts.subtitle, { width: w, align: "center", underline: true });
  doc.font("Helvetica");
}

export function drawPageNumber(doc: PdfDoc, pageNumber: number, width = CONTENT_W): void {
  doc.fontSize(8).fillColor("black").text(
    `Page - ${pageNumber}`,
    MARGIN,
    doc.page.height - MARGIN - 10,
    { width, align: "right" },
  );
}

export function drawTableRule(doc: PdfDoc, y: number, width: number, color = "black"): void {
  doc.moveTo(MARGIN, y).lineTo(MARGIN + width, y).strokeColor(color).lineWidth(0.5).stroke();
  doc.strokeColor("black");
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
