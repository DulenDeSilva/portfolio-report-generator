import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatWhole } from "../../core/money.js";
import { maturityMonthBarChartPng } from "../shared/chartImage.js";
import { formatDate, monthOf } from "../shared/dates.js";
import { formatRate } from "../shared/formatting.js";
import {
  CONTENT_W,
  MARGIN,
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

/** Eight columns spanning full A4 content width. */
const COLS: PdfColumn[] = [
  { key: "fileNo", label: "FILE NO", w: 32, align: "center", headerAlign: "center" },
  { key: "institution", label: "NAME OF INSTITUTION", w: 88, align: "left", headerAlign: "center" },
  { key: "type", label: "TYPE OF INVESTMENT", w: 72, align: "left", headerAlign: "center" },
  { key: "rate", label: "INTEREST RATE (%)", w: 56, align: "right", headerAlign: "center" },
  { key: "period", label: "PERIOD", w: 40, align: "center", headerAlign: "center" },
  { key: "maturity", label: "MATURITY DATE", w: 56, align: "center", headerAlign: "center" },
  { key: "amount", label: "AMOUNT (Rs.)", w: 80, align: "right", headerAlign: "center" },
  { key: "total", label: "TOTAL AMOUNT (Rs.)", w: 115, align: "right", headerAlign: "center" },
];
const TABLE_W = CONTENT_W;

function scaleColumns(cols: PdfColumn[], targetW: number): PdfColumn[] {
  const sum = cols.reduce((s, c) => s + c.w, 0);
  if (sum === targetW) return cols;
  const scaled = cols.map((c) => ({ ...c, w: Math.round((c.w / sum) * targetW) }));
  const drift = targetW - scaled.reduce((s, c) => s + c.w, 0);
  scaled[scaled.length - 1] = { ...scaled[scaled.length - 1], w: scaled[scaled.length - 1].w + drift };
  return scaled;
}

const TABLE_COLS = scaleColumns(COLS, TABLE_W);

function redrawTableHeaders(doc: PdfDoc): number {
  return drawContinuationTableHeaders(doc, TABLE_COLS, TABLE_W, {
    rowH: HEADER_ROW_H,
    fontSize: HEADER_FONT,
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
      width: TABLE_W,
      titleUnderline: true,
    });
    let y = drawTableHeadersBelowReportHeader(doc, TABLE_COLS, TABLE_W, {
      rowH: HEADER_ROW_H,
      fontSize: HEADER_FONT,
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
      const chartX = MARGIN + (TABLE_W - chart.width) / 2;
      doc.image(chart.buffer, chartX, y, { width: chart.width, height: chart.height });
    }

    drawPageNumber(doc, report.pageNumber, TABLE_W);
    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}
