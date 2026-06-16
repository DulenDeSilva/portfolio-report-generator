import PDFDocument from "pdfkit";
import { Writable } from "node:stream";
import { createWriteStream } from "node:fs";
import { formatMoney } from "../../core/money.js";
import { formatDate } from "../shared/dates.js";
import type { ScheduleC6iReport } from "./types.js";
import { drawBarChart } from "../shared/charts.js";
import {
  CONTENT_W,
  MARGIN,
  drawPageNumber,
  drawReportHeader,
  drawTableRule,
  type PdfDoc,
} from "../shared/layout.js";

const COLS = [
  { key: "file", label: "FILE NO", w: 36 },
  { key: "inst", label: "INSTITUTION", w: 72 },
  { key: "rate", label: "RATE%", w: 36, align: "right" as const },
  { key: "period", label: "PERIOD", w: 44 },
  { key: "mat", label: "MATURITY", w: 52 },
  { key: "amt", label: "AMOUNT", w: 78, align: "right" as const },
  { key: "sub", label: "TOTAL", w: 78, align: "right" as const },
];
const TABLE_W = COLS.reduce((s, c) => s + c.w, 0);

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
    let y = doc.y + 6;
    y = drawColumnHeaders(doc, y);

    for (const group of report.groups) {
      const rowH = 11;
      const startY = y;
      for (const row of group.rows) {
        drawRow(doc, y, {
          file: row.fileNo,
          inst: row.institution,
          rate: row.interestRate !== undefined ? String(row.interestRate) : "",
          period: row.period ?? "",
          mat: formatDate(row.maturityDate),
          amt: formatMoney(row.amount),
          sub: "",
        });
        y += rowH;
      }
      const midY = startY + ((group.rows.length * rowH) / 2 - 4);
      doc.font("Helvetica-Bold").fontSize(6.5);
      drawAt(doc, "sub", formatMoney(group.subtotal), midY);
      doc.font("Helvetica");
      drawTableRule(doc, y, TABLE_W, "#1F4E78");
      y += 2;
    }

    doc.font("Helvetica-Bold").fontSize(7);
    doc.text("Total", MARGIN, y);
    doc.text(formatMoney(report.grandTotal), MARGIN + TABLE_W - COLS[6].w, y, {
      width: COLS[6].w,
      align: "right",
    });
    y += 24;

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

function drawColumnHeaders(doc: PdfDoc, y: number): number {
  doc.font("Helvetica-Bold").fontSize(6.5);
  let x = MARGIN;
  for (const col of COLS) {
    doc.text(col.label, x + 1, y, { width: col.w - 2, align: col.align ?? "left" });
    x += col.w;
  }
  const bottom = y + 12;
  drawTableRule(doc, bottom, TABLE_W);
  doc.font("Helvetica");
  return bottom + 2;
}

function drawRow(doc: PdfDoc, y: number, cells: Record<string, string>): void {
  doc.font("Helvetica").fontSize(6.5);
  let x = MARGIN;
  for (const col of COLS) {
    const v = cells[col.key] ?? "";
    if (v) doc.text(v, x + 1, y, { width: col.w - 2, align: col.align ?? "left", lineBreak: false });
    x += col.w;
  }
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
