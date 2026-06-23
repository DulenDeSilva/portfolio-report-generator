import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatWhole } from "../../core/money.js";
import { pieChartPng } from "../shared/chartImage.js";
import {
  CONTENT_W,
  MARGIN,
  createA4PdfDocument,
  drawBorderedDataRow,
  drawDoubleTableRule,
  drawPageNumber,
  drawReportHeader,
  drawSingleRowTableHeaders,
  formatPercent,
  type PdfDoc,
} from "../shared/layout.js";
import type { ScheduleC5Report } from "./types.js";

const ROW_H = 14;
const HEADER_H = 28;
const CHART_GAP = 16;

function buildColumns(report: ScheduleC5Report) {
  const rating1 = report.ratingPeriod1Label || "Rating (1)";
  const rating2 = report.ratingPeriod2Label || "Rating (2)";
  const instW = 130;
  const amountW = 100;
  const pctW = 72;
  const ratingW = 72;
  const tableW = CONTENT_W;
  const fixed = instW + amountW + pctW + ratingW * 2;
  const instExtra = Math.max(0, tableW - fixed);
  return [
    { key: "institution", label: "Name of Institution", w: instW + instExtra, align: "left" as const },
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
    const tableW = CONTENT_W;

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
      width: tableW,
      titleUnderline: true,
    });

    let y = drawSingleRowTableHeaders(doc, doc.y + 10, cols, tableW, {
      rowH: HEADER_H,
      fontSize: 7,
    });

    for (const row of report.rows) {
      y = drawBorderedDataRow(
        doc,
        y,
        cols,
        {
          institution: row.institution,
          amount: formatWhole(row.amount),
          share: formatPercent(row.share),
          rating1: row.ratingPeriod1 ?? "",
          rating2: row.ratingPeriod2 ?? "",
        },
        ROW_H,
      );
    }

    y = drawBorderedDataRow(
      doc,
      y,
      cols,
      {
        institution: "Total",
        amount: formatWhole(report.grandTotal),
        share: formatPercent(1),
        rating1: "",
        rating2: "",
      },
      ROW_H,
      true,
    );
    drawDoubleTableRule(doc, y, tableW);
    y += CHART_GAP;

    if (report.rows.length > 0) {
      const chart = pieChartPng(
        report.rows.map((r) => ({ label: r.institution, value: r.amount.toNumber() })),
        {
          width: 480,
          height: 260,
          title: `Fixed Deposits by Institution — ${report.asAtLabel}`,
        },
      );
      const chartX = MARGIN + (tableW - chart.width) / 2;
      y = ensureChartSpace(doc, y, chart.height);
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
