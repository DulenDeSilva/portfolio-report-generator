import PDFDocument from "pdfkit";
import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatMoney } from "../../core/money.js";
import { formatDate, monthOf } from "../shared/dates.js";
import { formatRate } from "../shared/formatting.js";
import {
  CONTENT_W,
  MARGIN,
  drawBorderedSummaryRow,
  drawMonthTableBlock,
  drawPageNumber,
  drawReportHeader,
  drawSingleRowTableHeaders,
  ensureSpace,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import type { ScheduleC3Report, ScheduleC3Row } from "./types.js";

const A4_PORTRAIT: [number, number] = [595.28, 841.89];
const ROW_H = 14;

/** Eight columns spanning full A4 content width. */
const COLS: PdfColumn[] = [
  { key: "fileNo", label: "FILE NO", w: 34, align: "center", headerAlign: "center" },
  { key: "institution", label: "NAME OF INSTITUTION", w: 98, align: "left", headerAlign: "center" },
  { key: "type", label: "TYPE OF INVESTMENT", w: 62, align: "left", headerAlign: "center" },
  { key: "rate", label: "INTEREST RATE (%)", w: 48, align: "right", headerAlign: "center" },
  { key: "period", label: "PERIOD", w: 46, align: "center", headerAlign: "center" },
  { key: "maturity", label: "MATURITY DATE", w: 54, align: "center", headerAlign: "center" },
  { key: "amount", label: "AMOUNT (Rs.)", w: 78, align: "right", headerAlign: "center" },
  { key: "total", label: "TOTAL AMOUNT (Rs.)", w: 119, align: "right", headerAlign: "center" },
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
  return drawSingleRowTableHeaders(doc, MARGIN, TABLE_COLS, TABLE_W);
}

function rowToCells(row: ScheduleC3Row): Record<string, string> {
  return {
    fileNo: row.fileNo,
    institution: row.institution,
    type: row.type,
    rate: formatRate(row.interestRate),
    period: row.period ?? "",
    maturity: formatDate(row.maturityDate),
    amount: formatMoney(row.amount),
    total: row.monthSubtotal !== undefined ? formatMoney(row.monthSubtotal) : "",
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
    const doc = new PDFDocument({ size: A4_PORTRAIT, margin: MARGIN });
    doc.pipe(stream);

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
      width: TABLE_W,
      titleUnderline: true,
    });
    let y = drawSingleRowTableHeaders(doc, doc.y + 10, TABLE_COLS, TABLE_W);

    for (const group of groupRowsByMonth(report.rows)) {
      const blockH = group.length * ROW_H;
      y = ensureSpace(doc, y, blockH + 2, () => redrawTableHeaders(doc));
      y = drawMonthTableBlock(
        doc,
        y,
        TABLE_COLS,
        group.map(rowToCells),
        ROW_H,
      );
    }

    y = ensureSpace(doc, y, ROW_H + 2, () => redrawTableHeaders(doc));
    y = drawBorderedSummaryRow(
      doc,
      y,
      TABLE_COLS,
      7,
      "Total (Rs.)",
      formatMoney(report.grandTotal),
      ROW_H,
    );

    drawPageNumber(doc, report.pageNumber, TABLE_W);
    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}
