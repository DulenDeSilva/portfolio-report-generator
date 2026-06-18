import PDFDocument from "pdfkit";
import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatMoney } from "../../core/money.js";
import { formatDate } from "../shared/dates.js";
import { FOOTER_LABELS, formatRate } from "../shared/formatting.js";
import {
  CONTENT_W,
  FONT,
  MARGIN,
  drawBlueRule,
  drawColumnHeaders,
  drawDataCells,
  drawPageNumber,
  drawReportHeader,
  ensureSpace,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import type { MaturityWiseReport } from "./types.js";

const COLS: PdfColumn[] = [
  { key: "fileNo", label: "FILE NO", w: 32, align: "left" },
  { key: "institution", label: "INSTITUTION", w: 80, align: "left" },
  { key: "type", label: "TYPE", w: 54, align: "left" },
  { key: "amount", label: "AMOUNT (Rs)", w: 84, align: "right" },
  { key: "rate", label: "RATE%", w: 34, align: "right" },
  { key: "period", label: "PERIOD", w: 46, align: "left" },
  { key: "start", label: "START", w: 52, align: "left" },
  { key: "maturity", label: "MATURITY", w: 52, align: "left" },
  { key: "year", label: "YEAR", w: 30, align: "center" },
  { key: "subtotal", label: "SUBTOTAL (Rs)", w: 83, align: "right" },
];
const TABLE_W = COLS.reduce((s, c) => s + c.w, 0);
const ROW_H = 12;

export async function renderMaturityWisePdf(
  report: MaturityWiseReport,
  outputPath: string,
): Promise<void> {
  const stream = createWriteStream(outputPath);
  await renderMaturityWisePdfToStream(report, stream);
}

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
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: MARGIN });
    doc.pipe(stream);

    drawReportHeader(doc, report.entity, report.title, {
      subtitle: report.subtitle,
      scheduleLabel: report.scheduleLabel,
      width: TABLE_W,
    });
    let y = doc.y + 8;
    y = drawColumnHeaders(doc, y, COLS, TABLE_W);

    for (const group of report.groups) {
      const blockH = group.rows.length * ROW_H;
      y = ensureSpace(doc, y, blockH + 8, () => drawColumnHeaders(doc, MARGIN, COLS, TABLE_W));

      const startY = y;
      for (const row of group.rows) {
        drawDataCells(doc, y, COLS, {
          fileNo: row.fileNo,
          institution: row.institution,
          type: row.type,
          amount: formatMoney(row.amount),
          rate: formatRate(row.interestRate),
          period: row.period ?? "",
          start: row.startDate ? formatDate(row.startDate) : "",
          maturity: formatDate(row.maturityDate),
        });
        y += ROW_H;
      }

      const midY = startY + (group.rows.length * ROW_H) / 2 - 4;
      doc.font("Helvetica-Bold").fontSize(FONT.tableData).fillColor("black");
      drawCellAt(doc, "year", String(group.year), midY);
      drawCellAt(doc, "subtotal", formatMoney(group.subtotal), midY);
      doc.font("Helvetica");

      drawBlueRule(doc, y, TABLE_W);
      y += 2;
    }

    y = drawFooter(doc, report, y + 10);
    drawPageNumber(doc, report.pageNumber, TABLE_W);

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}

function drawCellAt(doc: PdfDoc, key: string, value: string, y: number): void {
  let x = MARGIN;
  for (const col of COLS) {
    if (col.key === key) {
      doc.text(value, x + 1, y, { width: col.w - 2, align: col.align ?? "left", lineBreak: false });
      return;
    }
    x += col.w;
  }
}

function drawFooter(doc: PdfDoc, report: MaturityWiseReport, y: number): number {
  const amountCol = COLS.findIndex((c) => c.key === "amount");
  const labelX = MARGIN + COLS[0].w;
  const amountX = MARGIN + COLS.slice(0, amountCol).reduce((s, c) => s + c.w, 0);
  const amountW = COLS[amountCol].w;

  const rows: Array<{ label: string; value: string; bold: boolean }> = [
    { label: FOOTER_LABELS.subtotal, value: formatMoney(report.footer.subtotal), bold: true },
  ];
  if (report.footer.savings) {
    rows.push({ label: FOOTER_LABELS.savings, value: formatMoney(report.footer.savings), bold: false });
  }
  if (report.footer.loans) {
    rows.push({ label: FOOTER_LABELS.loans, value: formatMoney(report.footer.loans), bold: false });
  }
  if (report.footer.totalPortfolio) {
    rows.push({
      label: FOOTER_LABELS.totalPortfolio,
      value: formatMoney(report.footer.totalPortfolio),
      bold: true,
    });
  }

  let yy = y;
  for (const row of rows) {
    doc.font(row.bold ? "Helvetica-Bold" : "Helvetica").fontSize(FONT.footer).fillColor("black");
    doc.text(row.label, labelX, yy, { width: amountX - labelX - 4, align: "left" });
    doc.text(row.value, amountX, yy, { width: amountW, align: "right" });
    yy += 13;
  }
  return yy;
}
