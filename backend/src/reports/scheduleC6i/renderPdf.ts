import PDFDocument from "pdfkit";
import { Writable } from "node:stream";
import { createWriteStream } from "node:fs";
import { formatMoney } from "../../core/money.js";
import { formatDate } from "../shared/dates.js";
import { formatRate } from "../shared/formatting.js";
import { drawBarChart } from "../shared/charts.js";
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
import type { ScheduleC6iReport } from "./types.js";

const COLS: PdfColumn[] = [
  { key: "file", label: "FILE NO", w: 38, align: "left" },
  { key: "inst", label: "INSTITUTION", w: 76, align: "left" },
  { key: "rate", label: "RATE%", w: 38, align: "right" },
  { key: "period", label: "PERIOD", w: 46, align: "left" },
  { key: "mat", label: "MATURITY", w: 54, align: "left" },
  { key: "amt", label: "AMOUNT (Rs)", w: 80, align: "right" },
  { key: "sub", label: "TOTAL (Rs)", w: 80, align: "right" },
];
const TABLE_W = COLS.reduce((s, c) => s + c.w, 0);
const ROW_H = 12;

export async function renderScheduleC6iPdfBuffer(report: ScheduleC6iReport): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderScheduleC6iPdfToStream(report, collector);
  return Buffer.concat(chunks);
}

export async function renderScheduleC6iPdf(
  report: ScheduleC6iReport,
  outputPath: string,
): Promise<void> {
  await renderScheduleC6iPdfToStream(report, createWriteStream(outputPath));
}

async function renderScheduleC6iPdfToStream(
  report: ScheduleC6iReport,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: MARGIN });
    doc.pipe(stream);

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
    });
    let y = doc.y + 8;
    y = drawColumnHeaders(doc, y, COLS, TABLE_W);

    for (const group of report.groups) {
      const blockH = group.rows.length * ROW_H;
      y = ensureSpace(doc, y, blockH + 8, () => drawColumnHeaders(doc, MARGIN, COLS, TABLE_W));

      const startY = y;
      for (const row of group.rows) {
        drawDataCells(doc, y, COLS, {
          file: row.fileNo,
          inst: row.institution,
          rate: formatRate(row.interestRate),
          period: row.period ?? "",
          mat: formatDate(row.maturityDate),
          amt: formatMoney(row.amount),
        });
        y += ROW_H;
      }

      const midY = startY + (group.rows.length * ROW_H) / 2 - 4;
      doc.font("Helvetica-Bold").fontSize(FONT.tableData);
      drawAt(doc, "sub", formatMoney(group.subtotal), midY);
      doc.font("Helvetica");

      drawBlueRule(doc, y, TABLE_W);
      y += 2;
    }

    y = ensureSpace(doc, y, 140, () => drawColumnHeaders(doc, MARGIN, COLS, TABLE_W));
    doc.font("Helvetica-Bold").fontSize(FONT.tableData);
    doc.text("Total", MARGIN, y);
    doc.text(formatMoney(report.grandTotal), MARGIN + TABLE_W - COLS[6].w, y, {
      width: COLS[6].w,
      align: "right",
    });
    y += 24;

    doc.font("Helvetica-Bold").fontSize(FONT.title).text("Debenture Maturities by Year", MARGIN, y);
    y += 16;
    drawBarChart(
      doc,
      MARGIN,
      y,
      CONTENT_W - 40,
      100,
      report.chart.map((c) => String(c.year)),
      report.chart.map((c) => c.amount.toNumber()),
    );

    drawPageNumber(doc, report.pageNumber);
    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}

function drawAt(doc: PdfDoc, key: string, value: string, y: number): void {
  let x = MARGIN;
  for (const col of COLS) {
    if (col.key === key) {
      doc.text(value, x + 1, y, { width: col.w - 2, align: col.align ?? "left", lineBreak: false });
      return;
    }
    x += col.w;
  }
}
