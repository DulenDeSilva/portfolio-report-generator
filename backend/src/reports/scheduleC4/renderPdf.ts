import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatWhole } from "../../core/money.js";
import { periodWiseMaturityBarChartPng } from "../shared/chartImage.js";
import {
  CONTENT_W,
  MARGIN,
  createA4PdfDocument,
  drawBorderedDataRow,
  drawDoubleTableRule,
  drawPageNumber,
  drawReportHeader,
  drawSingleRowTableHeaders,
  type PdfDoc,
} from "../shared/layout.js";
import type { ScheduleC4Report } from "./types.js";

const ROW_H = 14;
const HEADER_H = 22;
const CHART_GAP = 18;
const YEAR_COL_W = 100;

function buildColumns(tableW: number) {
  return [
    { key: "year", label: "Maturing in", w: YEAR_COL_W, align: "left" as const },
    {
      key: "amount",
      label: "Total Maturity (Rs.)",
      w: tableW - YEAR_COL_W,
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
    const tableW = CONTENT_W;
    const cols = buildColumns(tableW);

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
      width: tableW,
      titleUnderline: true,
    });

    let y = drawSingleRowTableHeaders(doc, doc.y + 10, cols, tableW, {
      rowH: HEADER_H,
      fontSize: 7,
    });

    for (const row of report.years) {
      y = drawBorderedDataRow(
        doc,
        y,
        cols,
        { year: String(row.year), amount: formatWhole(row.amount) },
        ROW_H,
      );
    }

    y = drawBorderedDataRow(
      doc,
      y,
      cols,
      { year: "Total", amount: formatWhole(report.totalMaturities) },
      ROW_H,
      true,
    );
    drawDoubleTableRule(doc, y, tableW);
    y += 6;

    const footerRows: { label: string; amount?: string; bold?: boolean; double?: boolean }[] = [
      { label: "Savings A/C", amount: report.savings ? formatWhole(report.savings) : "" },
      {
        label: "Loans to Members at 10%",
        amount: report.loans ? formatWhole(report.loans) : "",
      },
      {
        label: "Total Investments",
        amount: report.totalPortfolio ? formatWhole(report.totalPortfolio) : "",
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
      );
      if (row.double) drawDoubleTableRule(doc, y, tableW);
    }

    y += CHART_GAP;

    if (report.years.length > 0) {
      const chart = periodWiseMaturityBarChartPng(
        report.years.map((y) => ({ year: y.year, total: y.amount.toNumber() })),
        { width: 500, height: 300 },
      );
      y = ensureChartSpace(doc, y, chart.height);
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

function ensureChartSpace(doc: PdfDoc, y: number, chartH: number): number {
  const bottom = doc.page.height - MARGIN - 24;
  if (y + chartH > bottom) {
    doc.addPage();
    return MARGIN;
  }
  return y;
}
