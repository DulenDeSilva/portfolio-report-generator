import PDFDocument from "pdfkit";
import { Writable } from "node:stream";
import { createWriteStream } from "node:fs";
import { formatMoney } from "../../core/money.js";
import type { ScheduleC4Report } from "./types.js";
import {
  CONTENT_W,
  MARGIN,
  drawBlueRule,
  drawPageNumber,
  drawReportHeader,
  drawTableRule,
  type PdfDoc,
} from "../shared/layout.js";

const COLS = [
  { label: "Maturing in", w: 120, align: "left" as const },
  { label: "Total Maturity (Rs.)", w: 180, align: "right" as const },
];
const TABLE_W = COLS.reduce((s, c) => s + c.w, 0);

export async function renderScheduleC4PdfBuffer(report: ScheduleC4Report): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderScheduleC4PdfToStream(report, collector);
  return Buffer.concat(chunks);
}

export async function renderScheduleC4Pdf(
  report: ScheduleC4Report,
  outputPath: string,
): Promise<void> {
  await renderScheduleC4PdfToStream(report, createWriteStream(outputPath));
}

async function renderScheduleC4PdfToStream(
  report: ScheduleC4Report,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: MARGIN });
    doc.pipe(stream);

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
    });
    let y = doc.y + 10;

    y = drawHeaders(doc, y);
    for (const row of report.years) {
      y = drawDataRow(doc, y, String(row.year), formatMoney(row.amount));
    }
    y = drawDataRow(doc, y, "Total", formatMoney(report.totalInvestments), true);
    drawBlueRule(doc, y, TABLE_W);
    y += 6;

    if (report.savings) y = drawDataRow(doc, y, "Savings A/C", formatMoney(report.savings));
    if (report.loans) y = drawDataRow(doc, y, "Loans to Members at 10%", formatMoney(report.loans));
    y = drawDataRow(doc, y, "Total Investments", formatMoney(report.totalPortfolio), true);

    y += 20;
    doc.font("Helvetica-Bold").fontSize(9).text("Loans to Members", MARGIN, y);
    y += 14;
    y = drawDataRow(doc, y, report.loansComparison.currentLabel, formatMoney(report.loansComparison.current));
    if (report.loansComparison.prior) {
      y = drawDataRow(doc, y, report.loansComparison.priorLabel, formatMoney(report.loansComparison.prior));
    }
    if (report.loansComparison.increase) {
      y = drawDataRow(doc, y, "Increase", formatMoney(report.loansComparison.increase), true);
    }

    drawPageNumber(doc, report.pageNumber);
    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}

function drawHeaders(doc: PdfDoc, y: number): number {
  doc.font("Helvetica-Bold").fontSize(8);
  let x = MARGIN;
  for (const col of COLS) {
    doc.text(col.label, x, y, { width: col.w, align: col.align });
    x += col.w;
  }
  const bottom = y + 14;
  drawTableRule(doc, bottom, TABLE_W);
  doc.font("Helvetica");
  return bottom + 4;
}

function drawDataRow(
  doc: PdfDoc,
  y: number,
  label: string,
  value: string,
  bold = false,
): number {
  doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8);
  doc.text(label, MARGIN, y, { width: COLS[0].w, align: "left" });
  doc.text(value, MARGIN + COLS[0].w, y, { width: COLS[1].w, align: "right" });
  return y + 14;
}
