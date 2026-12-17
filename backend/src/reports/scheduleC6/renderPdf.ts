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
} from "../shared/layout.js";
import type { ScheduleC6Report } from "./types.js";

const ROW_H = 18;
const HEADER_H = 32;
const TABLE_FONT = 9;
const CHART_GAP = 16;

function buildColumns() {
  const instW = 216;
  const amountW = 128;
  const pctW = 140;
  return [
    { key: "institution", label: "Institution", w: instW, align: "left" as const },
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

    for (const row of report.rows) {
      y = drawBorderedDataRow(
        doc,
        y,
        cols,
        {
          institution: row.institution,
          amount: formatMoney(row.amount),
          share: formatPercent(row.share),
        },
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
      {
        institution: "Grand Total",
        amount: formatMoney(report.grandTotal),
        share: formatPercent(1),
      },
      ROW_H,
      true,
      TABLE_FONT,
      left,
    );
    drawDoubleTableRule(doc, y, tableW, left);
    y += CHART_GAP;

    if (report.rows.length > 0) {
      const chart = pieChartPng(
        report.rows.map((r) => ({ label: r.institution, value: r.amount.toNumber() })),
        { width: 480, height: 260, title: "Debentures", colors: report.chartColors },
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
