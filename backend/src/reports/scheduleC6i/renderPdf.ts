import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatMoney } from "../../core/money.js";
import { debentureMaturitiesBarChartPng } from "../shared/chartImage.js";
import { formatDate } from "../shared/dates.js";
import { formatRate } from "../shared/formatting.js";
import {
  CONTENT_W,
  MARGIN,
  createA4PdfDocument,
  drawBorderedDataRow,
  drawBorderedSummaryRow,
  drawContinuationTableHeaders,
  drawDoubleTableRule,
  drawPageNumber,
  drawReportHeader,
  drawTableHeadersBelowReportHeader,
  ensureSpace,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import type { ScheduleC6iReport } from "./types.js";

const ROW_H = 13;
const HEADER_H = 26;
const CHART_GAP = 16;

function buildColumns(tableW: number): PdfColumn[] {
  const fileW = 34;
  const instW = 80;
  const rateW = 42;
  const periodW = 42;
  const matW = 50;
  // Wide enough for values like 1,032,630,000.00 (2 d.p.)
  const amountW = 80;
  const totalW = 80;
  const fixed = fileW + instW + rateW + periodW + matW + amountW + totalW;
  const instExtra = Math.max(0, tableW - fixed);
  return [
    { key: "fileNo", label: "File No.", w: fileW, align: "center", headerAlign: "center" },
    { key: "institution", label: "Name of Institution", w: instW + instExtra, align: "left" },
    { key: "rate", label: "Interest Rate %", w: rateW, align: "right", headerAlign: "center" },
    { key: "period", label: "Period", w: periodW, align: "center", headerAlign: "center" },
    { key: "maturity", label: "Maturity Date", w: matW, align: "center", headerAlign: "center" },
    { key: "amount", label: "Amount (Rs.)", w: amountW, align: "right", headerAlign: "center" },
    { key: "total", label: "Total (Rs.)", w: totalW, align: "right", headerAlign: "center" },
  ];
}

function redrawHeaders(doc: PdfDoc, cols: PdfColumn[], tableW: number): number {
  return drawContinuationTableHeaders(doc, cols, tableW, {
    rowH: HEADER_H,
    fontSize: 6.5,
  });
}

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
    const doc = createA4PdfDocument();
    doc.pipe(stream);
    const tableW = CONTENT_W;
    const cols = buildColumns(tableW);

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
      width: tableW,
      titleUnderline: true,
    });

    let y = drawTableHeadersBelowReportHeader(doc, cols, tableW, {
      rowH: HEADER_H,
      fontSize: 6.5,
    });

    const redraw = () => redrawHeaders(doc, cols, tableW);

    for (const row of report.rows) {
      y = ensureSpace(doc, y, ROW_H + 2, redraw);
      y = drawBorderedDataRow(
        doc,
        y,
        cols,
        {
          fileNo: row.fileNo,
          institution: row.institution,
          rate: formatRate(row.interestRate),
          period: row.period ?? "",
          maturity: formatDate(row.maturityDate),
          amount: formatMoney(row.amount),
          total: row.yearSubtotal ? formatMoney(row.yearSubtotal) : "",
        },
        ROW_H,
      );
    }

    y = ensureSpace(doc, y, ROW_H + 4, redraw);
    y = drawBorderedSummaryRow(
      doc,
      y,
      cols,
      cols.length - 1,
      "Grand Total",
      formatMoney(report.grandTotal),
      ROW_H,
      "right",
    );
    drawDoubleTableRule(doc, y, tableW);
    y += CHART_GAP;

    if (report.years.length > 0) {
      const chart = debentureMaturitiesBarChartPng(
        report.years.map((y) => ({ year: y.year, total: y.amount.toNumber() })),
        { width: 540, height: 340, colors: report.chartColors },
      );
      y = ensureSpace(doc, y, chart.height, redraw);
      const chartX = MARGIN + (tableW - chart.width) / 2;
      doc.image(chart.buffer, chartX, y, { width: chart.width, height: chart.height });
    }

    if (report.pageNumber > 0) {
      drawPageNumber(doc, report.pageNumber, tableW);
    }

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}
