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
  drawTableHeadersBelowReportHeader,
  ensureBlockFits,
  formatPercent,
} from "../shared/layout.js";
import type { ScheduleC6Report } from "./types.js";

const ROW_H = 14;
const HEADER_H = 28;
const CHART_GAP = 16;

function buildColumns() {
  const instW = 180;
  const amountW = 120;
  const pctW = 100;
  const tableW = CONTENT_W;
  const fixed = instW + amountW + pctW;
  const instExtra = Math.max(0, tableW - fixed);
  return [
    { key: "institution", label: "Institution", w: instW + instExtra, align: "left" as const },
    { key: "amount", label: "Amount Rs.", w: amountW, align: "right" as const },
    {
      key: "share",
      label: "% of total Debentures",
      w: pctW,
      align: "right" as const,
      headerAlign: "center" as const,
    },
  ];
}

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
    const doc = createA4PdfDocument();
    doc.pipe(stream);

    const cols = buildColumns();
    const tableW = CONTENT_W;

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
      width: tableW,
      titleUnderline: true,
    });

    let y = drawTableHeadersBelowReportHeader(doc, cols, tableW, {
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
        },
        ROW_H,
      );
    }

    y = drawBorderedDataRow(
      doc,
      y,
      cols,
      {
        institution: "Grand Total",
        amount: formatWhole(report.grandTotal),
        share: formatPercent(1),
      },
      ROW_H,
      true,
    );
    drawDoubleTableRule(doc, y, tableW);
    y += CHART_GAP;

    if (report.rows.length > 0) {
      const chart = pieChartPng(
        report.rows.map((r) => ({ label: r.institution, value: r.amount.toNumber() })),
        { width: 480, height: 260, title: "Debentures", colors: report.chartColors },
      );
      y = ensureBlockFits(doc, y, chart.height);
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
