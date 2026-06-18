import PDFDocument from "pdfkit";
import { Writable } from "node:stream";
import { createWriteStream } from "node:fs";
import { formatMoney } from "../../core/money.js";
import { drawPieChart, slicesFromValues } from "../shared/charts.js";
import { FOOTER_LABELS } from "../shared/formatting.js";
import {
  CONTENT_W,
  FONT,
  MARGIN,
  drawPageNumber,
  drawReportHeader,
  drawTableRule,
  type PdfDoc,
} from "../shared/layout.js";
import type { C2iRateRow, ScheduleC2iReport } from "./types.js";

export async function renderScheduleC2iPdfBuffer(report: ScheduleC2iReport): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderScheduleC2iPdfToStream(report, collector);
  return Buffer.concat(chunks);
}

export async function renderScheduleC2iPdf(
  report: ScheduleC2iReport,
  outputPath: string,
): Promise<void> {
  await renderScheduleC2iPdfToStream(report, createWriteStream(outputPath));
}

async function renderScheduleC2iPdfToStream(
  report: ScheduleC2iReport,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: MARGIN });
    doc.pipe(stream);

    drawReportHeader(doc, report.entity, report.title, {
      subtitle: report.subtitle,
      scheduleLabel: report.scheduleLabel,
    });
    let y = doc.y + 10;
    y = drawMatrix(doc, report, y, report.rateWise);

    if (!report.savings.amount.isZero()) {
      y = drawSpecialRow(doc, report, y, FOOTER_LABELS.savings, report.savings.amount, report.savings.byYear);
    }
    if (!report.loans.isZero()) {
      y = drawSpecialRow(doc, report, y, FOOTER_LABELS.loans, report.loans, null, report.loansLabel);
    }

    y = drawMatrixGrandTotal(doc, report, y);
    y += 20;

    doc.font("Helvetica-Bold").fontSize(FONT.title).text("Portfolio by Interest Rate", MARGIN, y);
    y += 18;
    const slices = slicesFromValues(
      report.pieGrouped.map((s) => s.label),
      report.pieGrouped.map((s) => s.amount.toNumber()),
    );
    drawPieChart(doc, MARGIN + 100, y + 90, 75, slices);

    drawPageNumber(doc, report.pageNumber);
    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}

function colLayout(report: ScheduleC2iReport): {
  labelW: number;
  totalW: number;
  yearW: number;
  tableW: number;
} {
  const labelW = 72;
  const totalW = 82;
  const years = report.maturityYears.length;
  const yearW = Math.min(50, Math.floor((CONTENT_W - labelW - totalW) / Math.max(years, 1)));
  return { labelW, totalW, yearW, tableW: labelW + totalW + yearW * years };
}

function drawMatrixHeader(doc: PdfDoc, report: ScheduleC2iReport, y: number): number {
  const { labelW, totalW, yearW } = colLayout(report);
  doc.font("Helvetica-Bold").fontSize(FONT.tableHeader);
  doc.text("Interest Rate", MARGIN, y, { width: labelW });
  doc.text("Total Invested", MARGIN + labelW, y, { width: totalW, align: "right" });
  let x = MARGIN + labelW + totalW;
  for (const year of report.maturityYears) {
    doc.text(String(year), x, y, { width: yearW, align: "right" });
    x += yearW;
  }
  return y + 14;
}

function drawMatrix(
  doc: PdfDoc,
  report: ScheduleC2iReport,
  y: number,
  rows: C2iRateRow[],
): number {
  const { labelW, totalW, yearW, tableW } = colLayout(report);
  y = drawMatrixHeader(doc, report, y);
  drawTableRule(doc, y, tableW);
  y += 4;

  for (const row of rows) {
    doc.font("Helvetica").fontSize(FONT.tableData);
    doc.text(row.rateBand, MARGIN, y, { width: labelW });
    doc.text(formatMoney(row.total), MARGIN + labelW, y, { width: totalW, align: "right" });
    let x = MARGIN + labelW + totalW;
    for (const year of report.maturityYears) {
      const cell = row.byYear.find((c) => c.year === year);
      const text = cell && !cell.amount.isZero() ? formatMoney(cell.amount) : "";
      doc.text(text, x, y, { width: yearW, align: "right" });
      x += yearW;
    }
    y += 12;
  }
  return y;
}

function drawSpecialRow(
  doc: PdfDoc,
  report: ScheduleC2iReport,
  y: number,
  label: string,
  total: import("../../core/money.js").Money,
  byYear: C2iRateRow["byYear"] | null,
  yearText?: string,
): number {
  const { labelW, totalW, yearW } = colLayout(report);
  doc.font("Helvetica").fontSize(FONT.tableData);
  doc.text(label, MARGIN, y, { width: labelW });
  doc.text(formatMoney(total), MARGIN + labelW, y, { width: totalW, align: "right" });
  let x = MARGIN + labelW + totalW;
  for (const year of report.maturityYears) {
    let text = "";
    if (yearText) text = yearText;
    else if (byYear) {
      const cell = byYear.find((c) => c.year === year);
      if (cell && !cell.amount.isZero()) text = formatMoney(cell.amount);
    }
    doc.text(text, x, y, { width: yearW, align: "right" });
    x += yearW;
  }
  return y + 12;
}

function drawMatrixGrandTotal(doc: PdfDoc, report: ScheduleC2iReport, y: number): number {
  const { labelW, totalW, yearW, tableW } = colLayout(report);
  drawTableRule(doc, y, tableW);
  y += 4;
  doc.font("Helvetica-Bold").fontSize(FONT.tableData);
  doc.text("Grand Total", MARGIN, y, { width: labelW });
  doc.text(formatMoney(report.grandTotal), MARGIN + labelW, y, { width: totalW, align: "right" });
  let x = MARGIN + labelW + totalW;
  for (const year of report.maturityYears) {
    const cell = report.columnTotals.find((c) => c.year === year);
    const text = cell && !cell.amount.isZero() ? formatMoney(cell.amount) : "";
    doc.text(text, x, y, { width: yearW, align: "right" });
    x += yearW;
  }
  return y + 12;
}
