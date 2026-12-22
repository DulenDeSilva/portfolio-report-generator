import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatMoney, formatWhole } from "../../core/money.js";
import { periodWiseMaturityBarChartPng } from "../shared/chartImage.js";
import {
  CONTENT_W,
  centeredTableLeft,
  fittedChartBox,
  contentAreaBottom,
  createA4PdfDocument,
  drawBorderedDataRow,
  drawDoubleTableRule,
  drawPageNumber,
  drawReportHeader,
  drawSingleRowTableHeaders,
  drawTableHeadersBelowReportHeader,
  type PdfDoc,
} from "../shared/layout.js";
import type { ScheduleC4Report } from "./types.js";

const ROW_H = 18;
const HEADER_H = 26;
const TABLE_FONT = 9;
const CHART_GAP = 12;
const CHART_W = 500;
const CHART_H = 300;
const MIN_CHART_H = 150;
const YEAR_COL_W = 180;
const AMOUNT_COL_W = 150;
const COMPARISON_ROW_H = 16;
const COMPARISON_GAP = 12;

function loansComparisonHeight(): number {
  return COMPARISON_GAP + COMPARISON_ROW_H * 4 + 8;
}

function drawLoansComparison(doc: PdfDoc, report: ScheduleC4Report, startY: number): number {
  const cmp = report.loansComparison;
  if (!cmp) return startY;

  const cols = [
    {
      key: "label",
      label: "Loans to Members",
      w: 150,
      align: "left" as const,
      headerAlign: "left" as const,
    },
    { key: "amount", label: "Rs.", w: 90, align: "right" as const, headerAlign: "right" as const },
  ];
  const width = cols.reduce((sum, col) => sum + col.w, 0);
  const left = centeredTableLeft(width);
  const rowH = COMPARISON_ROW_H;
  let y = startY + COMPARISON_GAP;

  y = drawSingleRowTableHeaders(doc, y, cols, width, { rowH, fontSize: 9, left });
  for (const row of [
    { label: `As at ${cmp.asAtLabel}`, amount: formatWhole(cmp.asAtAmount) },
    { label: `As at ${cmp.compareLabel}`, amount: formatWhole(cmp.compareAmount) },
  ]) {
    y = drawBorderedDataRow(doc, y, cols, row, rowH, false, 9, left);
  }
  y = drawBorderedDataRow(
    doc,
    y,
    cols,
    { label: cmp.direction, amount: formatWhole(cmp.difference) },
    rowH,
    true,
    9,
    left,
  );
  drawDoubleTableRule(doc, y, width, left);
  return y + 4;
}

function buildColumns() {
  return [
    { key: "year", label: "Maturing in", w: YEAR_COL_W, align: "left" as const },
    {
      key: "amount",
      label: "Total Maturity (Rs.)",
      w: AMOUNT_COL_W,
      align: "right" as const,
    },
  ];
}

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
    const doc = createA4PdfDocument();
    doc.pipe(stream);
    const cols = buildColumns();
    const tableW = cols.reduce((sum, col) => sum + col.w, 0);
    const left = centeredTableLeft(tableW);

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
      width: CONTENT_W,
      titleUnderline: true,
    });

    let y = drawTableHeadersBelowReportHeader(doc, cols, tableW, {
      rowH: HEADER_H,
      fontSize: TABLE_FONT,
      left,
    });

    for (const row of report.years) {
      y = drawBorderedDataRow(
        doc,
        y,
        cols,
        { year: String(row.year), amount: formatMoney(row.amount) },
        ROW_H,
        false,
        TABLE_FONT,
        left,
      );
    }

    y = drawBorderedDataRow(
      doc,
      y,
      cols,
      { year: "Total", amount: formatMoney(report.totalMaturities) },
      ROW_H,
      true,
      TABLE_FONT,
      left,
    );
    drawDoubleTableRule(doc, y, tableW, left);
    y += 6;

    const footerRows: { label: string; amount?: string; bold?: boolean; double?: boolean }[] = [
      { label: "Savings A/C", amount: report.savings ? formatMoney(report.savings) : "" },
      {
        label: "Loans to Members at 10%",
        amount: report.loans ? formatMoney(report.loans) : "",
      },
      {
        label: "Total Investments",
        amount: report.totalPortfolio ? formatMoney(report.totalPortfolio) : "",
        bold: true,
        double: true,
      },
    ];

    for (const row of footerRows) {
      y = drawBorderedDataRow(
        doc,
        y,
        cols,
        { year: row.label, amount: row.amount ?? "" },
        ROW_H,
        row.bold,
        TABLE_FONT,
        left,
      );
      if (row.double) drawDoubleTableRule(doc, y, tableW, left);
    }

    y += CHART_GAP;

    if (report.years.length > 0) {
      const reserved = report.loansComparison ? loansComparisonHeight() : 0;
      const available = contentAreaBottom(doc) - y - reserved;
      const chartHeight = Math.max(MIN_CHART_H, Math.min(CHART_H, Math.floor(available)));
      const chart = periodWiseMaturityBarChartPng(
        report.years.map((year) => ({ year: year.year, total: year.amount.toNumber() })),
        { width: CHART_W, height: chartHeight, colors: report.chartColors },
      );
      const box = fittedChartBox(chart.width, chart.height);
      doc.image(chart.buffer, box.x, y, { width: box.width, height: box.height });
      y += box.height;
    }

    y = drawLoansComparison(doc, report, y);

    if (report.pageNumber > 0) {
      drawPageNumber(doc, report.pageNumber, CONTENT_W);
    }

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}
