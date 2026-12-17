import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatMoney } from "../../core/money.js";
import { pieChartPng } from "../shared/chartImage.js";
import {
  CONTENT_W,
  centeredTableLeft,
  fittedChartBox,
  createA4PdfDocument,
  drawBorderedDataRow,
  drawDoubleTableRule,
  drawPageNumber,
  drawReportHeader,
  drawTableHeadersBelowReportHeader,
  ensureBlockFits,
  formatPercent,
  type PdfDoc,
} from "../shared/layout.js";
import { headingWithAgency } from "../shared/ratingAgency.js";
import type { ScheduleC5Report } from "./types.js";

const ROW_H = 22;
const HEADER_H = 40;
const TABLE_HEADER_FONT = 12;
const TABLE_DATA_FONT = 11;
const CHART_GAP = 72;

function buildColumns(report: ScheduleC5Report) {
  const rating1 = headingWithAgency(report.ratingPeriod1Label || "Rating (1)", report.ratingAgency);
  const rating2 = headingWithAgency(report.ratingPeriod2Label || "Rating (2)", report.ratingAgency);
  const instW = 148;
  // Wide enough for a bold total such as 16,672,725,467.73 without wrapping.
  const amountW = 122;
  const pctW = 68;
  const ratingW = 78;
  return [
    { key: "institution", label: "Name of Institution", w: instW, align: "left" as const },
    { key: "amount", label: "Amount (Rs.)", w: amountW, align: "right" as const },
    { key: "share", label: "% of Total", w: pctW, align: "right" as const },
    { key: "rating1", label: rating1, w: ratingW, align: "center" as const, headerAlign: "center" as const },
    { key: "rating2", label: rating2, w: ratingW, align: "center" as const, headerAlign: "center" as const },
  ];
}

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
    const doc = createA4PdfDocument();
    doc.pipe(stream);

    const cols = buildColumns(report);
    const tableW = cols.reduce((sum, col) => sum + col.w, 0);
    const left = centeredTableLeft(tableW);

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
      width: CONTENT_W,
      titleUnderline: true,
    });

    let y = drawTableHeadersBelowReportHeader(doc, cols, tableW, {
      rowH: HEADER_H,
      fontSize: TABLE_HEADER_FONT,
      left,
    });

    for (const row of report.rows) {
      y = drawBorderedDataRow(
        doc,
        y,
        cols,
        {
          institution: row.institution,
          amount: formatMoney(row.amount),
          share: formatPercent(row.share),
          rating1: row.ratingPeriod1 ?? "",
          rating2: row.ratingPeriod2 ?? "",
        },
        ROW_H,
        false,
        TABLE_DATA_FONT,
        left,
      );
    }

    y = drawBorderedDataRow(
      doc,
      y,
      cols,
      {
        institution: "Total",
        amount: formatMoney(report.grandTotal),
        share: formatPercent(1),
        rating1: "",
        rating2: "",
      },
      ROW_H,
      true,
      TABLE_DATA_FONT,
      left,
    );
    drawDoubleTableRule(doc, y, tableW, left);
    y += CHART_GAP;

    if (report.rows.length > 0) {
      const chart = pieChartPng(
        report.rows.map((r) => ({ label: r.institution, value: r.amount.toNumber() })),
        {
          width: 480,
          height: 260,
          title: `Fixed Deposits by Institution — ${report.asAtLabel}`,
          colors: report.chartColors,
        },
      );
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
