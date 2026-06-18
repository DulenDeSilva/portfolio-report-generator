import PDFDocument from "pdfkit";
import { Writable } from "node:stream";
import { createWriteStream } from "node:fs";
import { formatMoney } from "../../core/money.js";
import type { ScheduleC6Report } from "./types.js";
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

export async function renderScheduleC6PdfBuffer(report: ScheduleC6Report): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderScheduleC6PdfToStream(report, collector);
  return Buffer.concat(chunks);
}

export async function renderScheduleC6Pdf(
  report: ScheduleC6Report,
  outputPath: string,
): Promise<void> {
  await renderScheduleC6PdfToStream(report, createWriteStream(outputPath));
}

async function renderScheduleC6PdfToStream(
  report: ScheduleC6Report,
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

    doc.font("Helvetica-Bold").fontSize(10).text("Debentures by Institution", MARGIN, y + 8);
    const slices = slicesFromValues(
      report.rows.map((r) => r.institution),
      report.rows.map((r) => r.amount.toNumber()),
    );
    drawPieChart(doc, MARGIN + 100, y + 80, 65, slices);

    drawPageNumber(doc, report.pageNumber);
    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}

function drawTable(doc: PdfDoc, report: ScheduleC6Report, y: number): number {
  const cols = [
    { label: "Institution", w: 200 },
    { label: "Amount (Rs.)", w: 140, align: "right" as const },
    { label: "% of total Debentures", w: 120, align: "right" as const },
  ];
  doc.font("Helvetica-Bold").fontSize(FONT.tableHeader);
  let x = MARGIN;
  for (const col of cols) {
    doc.text(col.label, x, y, { width: col.w, align: col.align ?? "left" });
    x += col.w;
  }
  y += 14;
  drawTableRule(doc, y, CONTENT_W);
  y += 4;

  for (const row of report.rows) {
    x = MARGIN;
    doc.font("Helvetica").fontSize(FONT.tableData);
    doc.text(row.institution, x, y, { width: cols[0].w });
    doc.text(formatMoney(row.amount), x + cols[0].w, y, { width: cols[1].w, align: "right" });
    doc.text(formatPercent(row.share), x + cols[0].w + cols[1].w, y, {
      width: cols[2].w,
      align: "right",
    });
    y += 13;
  }
  doc.font("Helvetica-Bold");
  doc.text("Grand Total", MARGIN, y, { width: cols[0].w });
  doc.text(formatMoney(report.grandTotal), MARGIN + cols[0].w, y, {
    width: cols[1].w,
    align: "right",
  });
  doc.text(formatPercent(1), MARGIN + cols[0].w + cols[1].w, y, { width: cols[2].w, align: "right" });
  return y + 18;
}
