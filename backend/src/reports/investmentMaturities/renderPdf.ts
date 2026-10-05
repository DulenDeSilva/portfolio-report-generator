import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatMoney } from "../../core/money.js";
import { formatDateDots } from "../shared/dates.js";
import {
  CONTENT_W,
  MARGIN,
  createA4PdfDocument,
  drawBorderedDataRow,
  drawContinuationTwoRowTableHeaders,
  drawTwoRowTableHeaders,
  ensureBlockFits,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import type { InvestmentMaturitiesReport, InvestmentMaturityRow } from "./types.js";

const ROW_H = 14;
const TITLE_GAP = 22;

const COLS: PdfColumn[] = [
  { key: "fileNo", label: "File", label2: "No.", w: 36, align: "center", headerAlign: "center" },
  { key: "type", label: "Type of", label2: "Investment", w: 54, align: "left", headerAlign: "center" },
  { key: "institution", label: "Institution", w: 78, align: "left", headerAlign: "center" },
  { key: "invested", label: "Invested", label2: "Amount (Rs.)", w: 78, align: "right", headerAlign: "center" },
  { key: "rate", label: "Interest", label2: "Rate", w: 46, align: "right", headerAlign: "center" },
  { key: "period", label: "Period", w: 44, align: "center", headerAlign: "center" },
  { key: "date", label: "Date to be", label2: "Received", w: 54, align: "center", headerAlign: "center" },
  { key: "payment", label: "Type of", label2: "Payment", w: 49, align: "center", headerAlign: "center" },
];

function scaleColumns(cols: PdfColumn[], targetW: number): PdfColumn[] {
  const sum = cols.reduce((s, c) => s + c.w, 0);
  const scaled = cols.map((c) => ({ ...c, w: Math.round((c.w / sum) * targetW) }));
  const drift = targetW - scaled.reduce((s, c) => s + c.w, 0);
  scaled[scaled.length - 1] = { ...scaled[scaled.length - 1], w: scaled[scaled.length - 1].w + drift };
  return scaled;
}

const TABLE_COLS = scaleColumns(COLS, CONTENT_W);
const TABLE_W = CONTENT_W;

function formatInterestRate(rate: number | undefined): string {
  if (rate === undefined) return "";
  return `${rate.toFixed(2)}%`;
}

function rowToCells(row: InvestmentMaturityRow): Record<string, string> {
  return {
    fileNo: row.fileNo,
    type: row.type,
    institution: row.institution,
    invested: formatMoney(row.investedAmount),
    rate: formatInterestRate(row.interestRate),
    period: row.period ?? "",
    date: formatDateDots(row.dateToBeReceived),
    payment: row.typeOfPayment,
  };
}

function drawSectionTitle(doc: PdfDoc, title: string, y: number): number {
  doc.font("Helvetica-Bold").fontSize(11).fillColor("black");
  doc.text(title, MARGIN, y, { width: TABLE_W, align: "center", underline: true, lineBreak: false });
  doc.font("Helvetica");
  return y + TITLE_GAP;
}

function redrawHeaders(doc: PdfDoc, y: number): number {
  return drawTwoRowTableHeaders(doc, y, TABLE_COLS, TABLE_W);
}

export async function renderInvestmentMaturitiesPdf(
  report: InvestmentMaturitiesReport,
  outputPath: string,
): Promise<void> {
  await renderInvestmentMaturitiesPdfToStream(report, createWriteStream(outputPath));
}

export async function renderInvestmentMaturitiesPdfBuffer(
  report: InvestmentMaturitiesReport,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderInvestmentMaturitiesPdfToStream(report, collector);
  return Buffer.concat(chunks);
}

async function renderInvestmentMaturitiesPdfToStream(
  report: InvestmentMaturitiesReport,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = createA4PdfDocument();
    doc.pipe(stream);

    let y = MARGIN;

    for (let si = 0; si < report.sections.length; si++) {
      const section = report.sections[si];
      if (si > 0) y += 18;
      // Keep the month title with its table. A new page starts only when this block does not fit.
      y = ensureBlockFits(doc, y, TITLE_GAP + 28 + ROW_H);

      y = drawSectionTitle(doc, section.title, y);
      y = redrawHeaders(doc, y);
      y += 2;

      const rows = section.rows.length > 0 ? section.rows : [];
      if (rows.length === 0) {
        y = drawBorderedDataRow(
          doc,
          y,
          TABLE_COLS,
          Object.fromEntries(COLS.map((c) => [c.key, ""])),
          ROW_H,
        );
      } else {
        for (const row of rows) {
          y = ensureBlockFits(doc, y, ROW_H + 2, (d) =>
            drawContinuationTwoRowTableHeaders(d, TABLE_COLS, TABLE_W),
          );
          y = drawBorderedDataRow(doc, y, TABLE_COLS, rowToCells(row), ROW_H);
        }
      }

      y += 12;
    }

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}
