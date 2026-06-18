import PDFDocument from "pdfkit";
import { Writable } from "node:stream";
import { createWriteStream } from "node:fs";
import { formatMoney } from "../../core/money.js";
import type { ScheduleC5Report } from "./types.js";
import { drawPieChart, slicesFromValues } from "../shared/charts.js";
import {
  CONTENT_W,
  FONT,
  MARGIN,
  drawPageNumber,
  drawReportHeader,
  drawTableRule,
  formatPercent,
  type PdfDoc,
} from "../shared/layout.js";

const TABLE_W = CONTENT_W;

export async function renderScheduleC5PdfBuffer(report: ScheduleC5Report): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderScheduleC5PdfToStream(report, collector);
  return Buffer.concat(chunks);
}

export async function renderScheduleC5Pdf(
  report: ScheduleC5Report,
  outputPath: string,
): Promise<void> {
  await renderScheduleC5PdfToStream(report, createWriteStream(outputPath));
}

async function renderScheduleC5PdfToStream(
  report: ScheduleC5Report,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: MARGIN });
    doc.pipe(stream);

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
    });
    let y = doc.y + 8;
    y = drawTable(doc, report, y);

    doc.font("Helvetica-Bold").fontSize(10).text("Fixed Deposits by Institution", MARGIN, y + 8);
    const slices = slicesFromValues(
      report.rows.map((r) => r.institution),
      report.rows.map((r) => r.amount.toNumber()),
    );
    drawPieChart(doc, MARGIN + 120, y + 90, 70, slices);

    drawPageNumber(doc, report.pageNumber);
    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}

function drawTable(doc: PdfDoc, report: ScheduleC5Report, y: number): number {
  const cols = [
    { label: report.priorRatingLabel, w: 50 },
    { label: report.currentRatingLabel, w: 50 },
    { label: "Institution", w: 160 },
    { label: "Amount (Rs.)", w: 120, align: "right" as const },
    { label: "% of Total FDs", w: 80, align: "right" as const },
  ];
  doc.font("Helvetica-Bold").fontSize(FONT.tableHeader);
  let x = MARGIN;
  for (const col of cols) {
    doc.text(col.label, x, y, { width: col.w, align: col.align ?? "left" });
    x += col.w;
  }
  y += 14;
  drawTableRule(doc, y, TABLE_W);
  y += 4;

  for (const row of report.rows) {
    x = MARGIN;
    doc.font("Helvetica").fontSize(FONT.tableData);
    doc.text(row.priorRating ?? "", x, y, { width: cols[0].w });
    x += cols[0].w;
    doc.text(row.currentRating ?? "", x, y, { width: cols[1].w });
    x += cols[1].w;
    doc.text(row.institution, x, y, { width: cols[2].w });
    x += cols[2].w;
    doc.text(formatMoney(row.amount), x, y, { width: cols[3].w, align: "right" });
    x += cols[3].w;
    doc.text(formatPercent(row.share), x, y, { width: cols[4].w, align: "right" });
    y += 12;
  }
  x = MARGIN + cols[0].w + cols[1].w;
  doc.font("Helvetica-Bold");
  doc.text("Grand Total", x, y, { width: cols[2].w });
  doc.text(formatMoney(report.grandTotal), x + cols[2].w, y, {
    width: cols[3].w,
    align: "right",
  });
  doc.text(formatPercent(1), x + cols[2].w + cols[3].w, y, { width: cols[4].w, align: "right" });
  return y + 20;
}
