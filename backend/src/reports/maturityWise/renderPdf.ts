import PDFDocument from "pdfkit";
import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatMoney } from "../../core/money.js";
import { formatDate } from "../shared/dates.js";
import type { MaturityWiseReport } from "./types.js";

type PdfDoc = InstanceType<typeof PDFDocument>;

const MARGIN = 28;
const BLUE = "#1F4E78";

// Column widths sum to ~531pt, fitting A4 portrait content width
// (595.28pt - 2*28pt margin = 539.28pt).
const COLS = [
  { key: "fileNo", label: "FILE NO", w: 30, align: "left" as const },
  { key: "institution", label: "INSTITUTION", w: 78, align: "left" as const },
  { key: "type", label: "TYPE", w: 56, align: "left" as const },
  { key: "amount", label: "AMOUNT (Rs)", w: 82, align: "right" as const },
  { key: "rate", label: "RATE%", w: 30, align: "right" as const },
  { key: "period", label: "PERIOD", w: 44, align: "left" as const },
  { key: "start", label: "START", w: 50, align: "left" as const },
  { key: "maturity", label: "MATURITY", w: 50, align: "left" as const },
  { key: "year", label: "YEAR", w: 30, align: "center" as const },
  { key: "subtotal", label: "SUBTOTAL (Rs)", w: 81, align: "right" as const },
];

const TABLE_W = COLS.reduce((s, c) => s + c.w, 0);

export async function renderMaturityWisePdf(
  report: MaturityWiseReport,
  outputPath: string,
): Promise<void> {
  const stream = createWriteStream(outputPath);
  await renderMaturityWisePdfToStream(report, stream);
}

/** Render the report PDF into an in-memory buffer (for HTTP download). */
export async function renderMaturityWisePdfBuffer(
  report: MaturityWiseReport,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderMaturityWisePdfToStream(report, collector);
  return Buffer.concat(chunks);
}

export async function renderMaturityWisePdfToStream(
  report: MaturityWiseReport,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    // A4 portrait — the report slots into the annual report as a portrait page.
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: MARGIN });
    doc.pipe(stream);

    drawHeader(doc, report);
    let y = doc.y + 6;
    y = drawColumnHeaders(doc, y);

    for (const group of report.groups) {
      const rowH = 12;
      const blockH = group.rows.length * rowH;
      if (y + blockH > doc.page.height - MARGIN - 20) {
        doc.addPage();
        y = MARGIN;
        y = drawColumnHeaders(doc, y);
      }

      const startY = y;
      for (let i = 0; i < group.rows.length; i++) {
        const row = group.rows[i];
        const cells: Record<string, string> = {
          fileNo: row.fileNo,
          institution: row.institution,
          type: row.type,
          amount: formatMoney(row.amount),
          rate: row.interestRate !== undefined ? String(row.interestRate) : "",
          period: row.period ?? "",
          start: row.startDate ? formatDate(row.startDate) : "",
          maturity: formatDate(row.maturityDate),
          year: "",
          subtotal: "",
        };
        drawRow(doc, y, cells, false);
        y += rowH;
      }

      // Year label + subtotal centered vertically over the group block.
      const midY = startY + (group.rows.length * rowH) / 2 - 4;
      doc.font("Helvetica-Bold").fontSize(7).fillColor("black");
      drawCell(doc, "year", String(group.year), midY);
      drawCell(doc, "subtotal", formatMoney(group.subtotal), midY);
      doc.font("Helvetica");

      // Blue separator line under the group.
      doc.moveTo(MARGIN, y).lineTo(MARGIN + TABLE_W, y).strokeColor(BLUE).lineWidth(1).stroke();
      doc.strokeColor("black").lineWidth(0.5);
    }

    drawFooter(doc, report, y + 10);

    doc.fontSize(8).fillColor("black").text(
      `Page - ${report.pageNumber}`,
      MARGIN,
      doc.page.height - MARGIN - 10,
      { width: TABLE_W, align: "right" },
    );

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}

function drawHeader(doc: PdfDoc, report: MaturityWiseReport): void {
  doc.fillColor("black");
  doc.fontSize(12).font("Helvetica-Bold").text(report.entity, MARGIN, MARGIN, {
    width: TABLE_W,
    align: "center",
  });
  doc.fontSize(10).text(report.title, { width: TABLE_W, align: "center" });
  doc.fontSize(10).text(report.subtitle, { width: TABLE_W, align: "center", underline: true });
  doc.font("Helvetica");
}

function drawColumnHeaders(doc: PdfDoc, y: number): number {
  doc.font("Helvetica-Bold").fontSize(6.5).fillColor("black");
  let x = MARGIN;
  for (const col of COLS) {
    doc.text(col.label, x + 1, y + 3, { width: col.w - 2, align: col.align });
    x += col.w;
  }
  const bottom = y + 14;
  doc.moveTo(MARGIN, bottom).lineTo(MARGIN + TABLE_W, bottom).strokeColor("black").lineWidth(0.5).stroke();
  doc.font("Helvetica");
  return bottom + 2;
}

function drawRow(doc: PdfDoc, y: number, cells: Record<string, string>, bold: boolean): void {
  doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(6.5).fillColor("black");
  let x = MARGIN;
  for (const col of COLS) {
    const v = cells[col.key] ?? "";
    if (v) doc.text(v, x + 1, y, { width: col.w - 2, align: col.align, lineBreak: false });
    x += col.w;
  }
}

function drawCell(doc: PdfDoc, key: string, value: string, y: number): void {
  let x = MARGIN;
  for (const col of COLS) {
    if (col.key === key) {
      doc.text(value, x + 1, y, { width: col.w - 2, align: col.align, lineBreak: false });
      return;
    }
    x += col.w;
  }
}

function drawFooter(doc: PdfDoc, report: MaturityWiseReport, y: number): void {
  const amountCol = COLS.findIndex((c) => c.key === "amount");
  const labelX = MARGIN + COLS.slice(0, 1).reduce((s, c) => s + c.w, 0);
  const amountX = MARGIN + COLS.slice(0, amountCol).reduce((s, c) => s + c.w, 0);
  const amountW = COLS[amountCol].w;

  const rows: Array<{ label: string; value: string; bold: boolean }> = [
    { label: "Subtotal", value: formatMoney(report.footer.subtotal), bold: true },
  ];
  if (report.footer.savings)
    rows.push({ label: "Savings A/C - DFCC BANK", value: formatMoney(report.footer.savings), bold: false });
  if (report.footer.loans)
    rows.push({ label: "Loans to Members", value: formatMoney(report.footer.loans), bold: false });
  if (report.footer.totalPortfolio)
    rows.push({ label: "Total Portfolio", value: formatMoney(report.footer.totalPortfolio), bold: true });

  let yy = y;
  for (const row of rows) {
    doc.font(row.bold ? "Helvetica-Bold" : "Helvetica").fontSize(7.5).fillColor("black");
    doc.text(row.label, labelX, yy, { width: amountX - labelX - 4, align: "left" });
    doc.text(row.value, amountX, yy, { width: amountW, align: "right" });
    yy += 13;
  }
}
