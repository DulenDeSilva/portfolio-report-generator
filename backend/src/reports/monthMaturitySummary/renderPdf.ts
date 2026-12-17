import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { maturityMonthBarChartPng } from "../shared/chartImage.js";
import {
  CONTENT_W,
  fitColumnsToContent,
  fittedChartBox,
  centeredTableLeft,
  createA4PdfDocument,
  drawBorderedDataRow,
  drawDoubleTableRule,
  drawReportHeader,
  drawTableHeadersBelowReportHeader,
  drawPageNumber,
  ensureBlockFits,
  type PdfDoc,
} from "../shared/layout.js";
import { formatMoney } from "../../core/money.js";
import { buildSummaryPdfColumns, monthSummaryRowCells, summaryAmountCell } from "./table.js";
import type { MonthMaturitySummaryReport } from "./types.js";

const ROW_H = 14;
const HEADER_H = 22;
const CHART_GAP = 20;

export async function renderMonthMaturitySummaryPdf(
  report: MonthMaturitySummaryReport,
  outputPath: string,
): Promise<void> {
  await renderMonthMaturitySummaryPdfToStream(report, createWriteStream(outputPath));
}

export async function renderMonthMaturitySummaryPdfBuffer(
  report: MonthMaturitySummaryReport,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderMonthMaturitySummaryPdfToStream(report, collector);
  return Buffer.concat(chunks);
}

async function renderMonthMaturitySummaryPdfToStream(
  report: MonthMaturitySummaryReport,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = createA4PdfDocument();
    doc.pipe(stream);

    const summary = report.summary;
    const cols = fitColumnsToContent(
      buildSummaryPdfColumns(summary).map((c) => ({
        ...c,
        headerAlign: "center" as const,
      })),
    );
    const tableW = cols.reduce((sum, col) => sum + col.w, 0);
    const left = centeredTableLeft(tableW);

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
      width: CONTENT_W,
      titleUnderline: true,
    });

    let y = drawTableHeadersBelowReportHeader(doc, cols, tableW, {
      rowH: HEADER_H,
      fontSize: 7,
      left,
    });

    for (const m of summary.months) {
      y = drawBorderedDataRow(
        doc,
        y,
        cols,
        monthSummaryRowCells(summary, m.monthName, m.byType, m.total),
        ROW_H,
        false,
        7,
        left,
      );
    }

    const totalCells: Record<string, string> = { month: "Total" };
    for (const t of summary.types) {
      totalCells[t.type] = summaryAmountCell(summary.totalsByType[t.type]);
    }
    totalCells.total = formatMoney(summary.total);
    y = drawBorderedDataRow(doc, y, cols, totalCells, ROW_H, true, 7, left);
    drawDoubleTableRule(doc, y, tableW, left);
    y += CHART_GAP;

    if (summary.months.length > 0) {
      const chartData = summary.months.map((m) => ({
        monthName: m.monthName,
        total: m.total.toNumber(),
      }));
      const chart = maturityMonthBarChartPng(chartData, report.year, {
        width: 500,
        height: 300,
        colors: report.chartColors,
      });
      const box = fittedChartBox(chart.width, chart.height);
      y = ensureBlockFits(doc, y, box.height);
      doc.image(chart.buffer, box.x, y, { width: box.width, height: box.height });
    }

    if (report.pageNumber > 0) {
      drawPageNumber(doc, report.pageNumber, CONTENT_W);
    }

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}
