import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatWhole } from "../../core/money.js";
import { maturityMonthBarChartPng } from "../shared/chartImage.js";
import { formatDate, monthOf } from "../shared/dates.js";
import { formatRate } from "../shared/formatting.js";
import {
  CONTENT_W,
  centeredTableLeft,
  fittedChartBox,
  createA4PdfDocument,
  drawBorderedSummaryRow,
  drawContinuationTableHeaders,
  drawMonthTableBlock,
  drawPageNumber,
  drawReportHeader,
  drawTableHeadersBelowReportHeader,
  ensureBlockFits,
  ensureSpace,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import { layoutPx } from "../shared/reportFont.js";
import type { ScheduleC3Report, ScheduleC3Row } from "./types.js";
import { drawScheduleC3Summary } from "./renderSummary.js";

const ROW_H = 14;
const HEADER_ROW_H = 24;
const HEADER_FONT = 6.5;
const CHART_GAP = 16;

const COLS: PdfColumn[] = [
  { key: "fileNo", label: "FILE NO", w: 36, align: "center", headerAlign: "center" },
  { key: "institution", label: "NAME OF INSTITUTION", w: 96, align: "left", headerAlign: "center" },
  { key: "type", label: "TYPE OF INVESTMENT", w: 68, align: "left", headerAlign: "center" },
  { key: "rate", label: "INTEREST RATE (%)", w: 52, align: "right", headerAlign: "center" },
  { key: "period", label: "PERIOD", w: 40, align: "center", headerAlign: "center" },
  { key: "maturity", label: "MATURITY DATE", w: 58, align: "center", headerAlign: "center" },
  { key: "amount", label: "AMOUNT (Rs.)", w: 78, align: "right", headerAlign: "center" },
  { key: "total", label: "TOTAL AMOUNT (Rs.)", w: 82, align: "right", headerAlign: "center" },
];
const TABLE_COLS = COLS;
const TABLE_W = COLS.reduce((sum, col) => sum + col.w, 0);
const TABLE_LEFT = centeredTableLeft(TABLE_W);

function redrawTableHeaders(doc: PdfDoc): number {
  return drawContinuationTableHeaders(doc, TABLE_COLS, TABLE_W, {
    rowH: HEADER_ROW_H,
    fontSize: HEADER_FONT,
    left: TABLE_LEFT,
  });
}

function rowToCells(row: ScheduleC3Row): Record<string, string> {
  return {
    fileNo: row.fileNo,
    institution: row.institution,
    type: row.type,
    rate: formatRate(row.interestRate),
    period: row.period ?? "",
    maturity: formatDate(row.maturityDate),
    amount: formatWhole(row.amount),
    total: row.monthSubtotal !== undefined ? formatWhole(row.monthSubtotal) : "",
  };
}

/** Split rows into month groups (each group shares the same maturity month). */
function groupRowsByMonth(rows: ScheduleC3Row[]): ScheduleC3Row[][] {
  const groups: ScheduleC3Row[][] = [];
  let current: ScheduleC3Row[] = [];
  let currentMonth: number | null = null;

  for (const row of rows) {
    const m = monthOf(row.maturityDate);
    if (currentMonth !== null && m !== currentMonth) {
      groups.push(current);
      current = [];
    }
    currentMonth = m;
    current.push(row);
  }
  if (current.length) groups.push(current);
  return groups;
}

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
    const doc = createA4PdfDocument();
    doc.pipe(stream);

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
      width: CONTENT_W,
      titleUnderline: true,
    });
    let y = drawTableHeadersBelowReportHeader(doc, TABLE_COLS, TABLE_W, {
      rowH: HEADER_ROW_H,
      fontSize: HEADER_FONT,
      left: TABLE_LEFT,
    });

    for (const group of groupRowsByMonth(report.rows)) {
      const blockH = group.length * layoutPx(ROW_H);
      y = ensureSpace(doc, y, blockH + 2, redrawTableHeaders);
      y = drawMonthTableBlock(
        doc,
        y,
        TABLE_COLS,
        group.map(rowToCells),
        ROW_H,
        TABLE_LEFT,
      );
    }

    y = ensureSpace(doc, y, layoutPx(ROW_H) + 2, redrawTableHeaders);
    y = drawBorderedSummaryRow(
      doc,
      y,
      TABLE_COLS,
      7,
      "Total (Rs.)",
      formatWhole(report.grandTotal),
      ROW_H,
      "left",
      TABLE_LEFT,
    );

    y = drawScheduleC3Summary(doc, report, y);

    {
      const chartData = report.summary.months.map((m) => ({
        monthName: m.monthName,
        total: m.total.toNumber(),
      }));
      const chart = maturityMonthBarChartPng(chartData, report.year, {
        width: 500,
        height: 300,
        colors: report.chartColors,
      });
      y += CHART_GAP;
      y = ensureBlockFits(doc, y, chart.height);
      const box = fittedChartBox(chart.width, chart.height);
      doc.image(chart.buffer, box.x, y, { width: box.width, height: box.height });
    }

    drawPageNumber(doc, report.pageNumber, CONTENT_W);
    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}
