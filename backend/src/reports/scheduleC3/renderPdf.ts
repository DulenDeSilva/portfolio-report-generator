import PDFDocument from "pdfkit";
import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatMoney } from "../../core/money.js";
import { formatDate } from "../shared/dates.js";
import { formatRate } from "../shared/formatting.js";
import {
  CONTENT_W,
  FONT,
  MARGIN,
  drawColumnHeaders,
  drawDataCells,
  drawPageNumber,
  drawReportHeader,
  drawTableRule,
  ensureSpace,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import type { ScheduleC3Report } from "./types.js";

const COLS: PdfColumn[] = [
  { key: "fileNo", label: "FILE NO", w: 40, align: "left" },
  { key: "institution", label: "INSTITUTION", w: 98, align: "left" },
  { key: "type", label: "TYPE", w: 58, align: "left" },
  { key: "rate", label: "RATE%", w: 40, align: "right" },
  { key: "period", label: "PERIOD", w: 50, align: "left" },
  { key: "maturity", label: "MATURITY", w: 58, align: "left" },
  { key: "amount", label: "AMOUNT (Rs)", w: 74, align: "right" },
  { key: "total", label: "TOTAL (Rs)", w: 74, align: "right" },
];
const TABLE_W = COLS.reduce((s, c) => s + c.w, 0);
const ROW_H = 13;

export async function renderScheduleC3Pdf(
  report: ScheduleC3Report,
  outputPath: string,
): Promise<void> {
  await renderScheduleC3PdfToStream(report, createWriteStream(outputPath));
}

export async function renderScheduleC3PdfBuffer(report: ScheduleC3Report): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderScheduleC3PdfToStream(report, collector);
  return Buffer.concat(chunks);
}

async function renderScheduleC3PdfToStream(
  report: ScheduleC3Report,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: MARGIN });
    doc.pipe(stream);

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
      width: TABLE_W,
    });
    let y = doc.y + 10;
    y = drawColumnHeaders(doc, y, COLS, TABLE_W);

    for (const row of report.rows) {
      y = ensureSpace(doc, y, ROW_H + 4, () => drawColumnHeaders(doc, MARGIN, COLS, TABLE_W));
      drawDataCells(doc, y, COLS, {
        fileNo: row.fileNo,
        institution: row.institution,
        type: row.type,
        rate: formatRate(row.interestRate),
        period: row.period ?? "",
        maturity: formatDate(row.maturityDate),
        amount: formatMoney(row.amount),
        total: row.monthSubtotal !== undefined ? formatMoney(row.monthSubtotal) : "",
      });
      y += ROW_H;
    }

    doc.font("Helvetica-Bold").fontSize(FONT.tableData);
    const labelW = COLS.slice(0, 6).reduce((s, c) => s + c.w, 0);
    doc.text("Total (Rs.)", MARGIN, y, { width: labelW, align: "left" });
    doc.text(formatMoney(report.grandTotal), MARGIN + COLS.slice(0, 7).reduce((s, c) => s + c.w, 0), y, {
      width: COLS[7].w,
      align: "right",
    });
    y += ROW_H + 10;

    y = drawSummary(doc, report, y);
    drawPageNumber(doc, report.pageNumber, TABLE_W);

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}

function drawSummary(doc: PdfDoc, report: ScheduleC3Report, y: number): number {
  const { summary } = report;
  doc.font("Helvetica-Bold").fontSize(FONT.title).text("Summary", MARGIN, y, { underline: true });
  y += 16;

  const headers = ["Month", "Fixed Deposits", "Repos", "Debentures", "Total"];
  const colW = [72, 92, 82, 92, 92];
  let x = MARGIN;
  doc.font("Helvetica-Bold").fontSize(FONT.tableHeader);
  for (let i = 0; i < headers.length; i++) {
    doc.text(headers[i], x, y, { width: colW[i], align: i === 0 ? "left" : "right" });
    x += colW[i];
  }
  y += 14;
  drawTableRule(doc, y - 2, colW.reduce((s, w) => s + w, 0));
  doc.font("Helvetica");

  for (const m of summary.months) {
    x = MARGIN;
    const vals = [
      { v: m.monthName, align: "left" as const },
      { v: m.fixedDeposits.isZero() ? "" : formatMoney(m.fixedDeposits), align: "right" as const },
      { v: m.repos.isZero() ? "" : formatMoney(m.repos), align: "right" as const },
      { v: m.debentures.isZero() ? "" : formatMoney(m.debentures), align: "right" as const },
      { v: formatMoney(m.total), align: "right" as const },
    ];
    doc.fontSize(FONT.tableData);
    for (let i = 0; i < vals.length; i++) {
      doc.text(vals[i].v, x, y, { width: colW[i], align: vals[i].align });
      x += colW[i];
    }
    y += 12;
  }

  doc.font("Helvetica-Bold").fontSize(FONT.tableData);
  x = MARGIN;
  const totals = [
    { v: "Total", align: "left" as const },
    { v: formatMoney(summary.totals.fixedDeposits), align: "right" as const },
    { v: formatMoney(summary.totals.repos), align: "right" as const },
    { v: formatMoney(summary.totals.debentures), align: "right" as const },
    { v: formatMoney(summary.totals.total), align: "right" as const },
  ];
  for (let i = 0; i < totals.length; i++) {
    doc.text(totals[i].v, x, y, { width: colW[i], align: totals[i].align });
    x += colW[i];
  }
  return y + 14;
}
