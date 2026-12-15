import { Writable } from "node:stream";
import { PLOT_BG_KEYS } from "../shared/charts.js";
import { ratewiseBarChartPng } from "../shared/chartImage.js";
import {
  CONTENT_W,
  MARGIN,
  createA4PdfDocument,
  drawBorderedDataRow,
  drawDoubleTableRule,
  drawPageNumber,
  drawReportHeader,
  drawSingleRowTableHeaders,
  ensureBlockFits,
  tableStartYAfterHeader,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import { ratewiseBandGroupKey } from "./build.js";
import type { RatewiseReport } from "./types.js";

const ROW_H = 16;

const LEFT_COLS: PdfColumn[] = [
  { key: "rate", label: "Interest Rate", w: 150, align: "center", headerAlign: "center" },
  { key: "amount", label: "Total Investments - Rs.", w: 180, align: "right", headerAlign: "center" },
];
const INTERVAL_COL: PdfColumn = { key: "interval", label: "Rate Interval", w: 100, align: "center", headerAlign: "center" };
const SHARE_COL: PdfColumn = { key: "share", label: "% of total", w: 90, align: "right", headerAlign: "center" };
const BAND_COLS: PdfColumn[] = [...LEFT_COLS, INTERVAL_COL, SHARE_COL];
const LEFT_W = LEFT_COLS.reduce((sum, col) => sum + col.w, 0);
const TABLE_W = BAND_COLS.reduce((sum, col) => sum + col.w, 0);
const INTERVAL_X = MARGIN + LEFT_W;
const SHARE_X = INTERVAL_X + INTERVAL_COL.w;

export async function renderRatewisePdfBuffer(report: RatewiseReport): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  const doc = createA4PdfDocument(false);
  doc.pipe(collector);
  drawReport(doc, report);
  doc.end();
  await new Promise<void>((resolve, reject) => {
    collector.on("finish", () => resolve());
    collector.on("error", reject);
    doc.on("error", reject);
  });
  return Buffer.concat(chunks);
}

function drawReport(doc: PdfDoc, report: RatewiseReport): void {
  drawReportHeader(doc, report.entity, report.title, {
    scheduleLabel: report.scheduleLabel,
    width: CONTENT_W,
    titleUnderline: true,
  });
  let y = tableStartYAfterHeader(doc);
  y = drawSingleRowTableHeaders(doc, y, BAND_COLS, TABLE_W, { rowH: 22, fontSize: 8 });

  const shareTop = y;
  const shareRows: { share: string; interval: string; bold: boolean; height: number; groupKey: string }[] = [];

  for (const band of report.bands) {
    y = ensureBlockFits(doc, y, ROW_H);
    const rowTop = y;
    y = drawLeftRow(doc, y, {
      rate: band.label,
      amount: formatWholeNumber(band.amount),
    });
    const groupKey = ratewiseBandGroupKey(band.floor);
    shareRows.push({
      share: intervalShare(report, groupKey),
      interval: groupKey,
      bold: false,
      height: y - rowTop,
      groupKey,
    });
  }

  y = ensureBlockFits(doc, y, ROW_H);
  const totalTop = y;
  y = drawLeftRow(
    doc,
    y,
    { rate: "Grand Total", amount: formatWholeNumber(report.grandTotal) },
    true,
  );
  shareRows.push({ share: "100.00%", interval: "", bold: true, height: y - totalTop, groupKey: "grand-total" });
  drawShareColumn(doc, shareTop, y, shareRows);
  drawIntervalColumn(doc, shareTop, y, shareRows);
  drawDoubleTableRule(doc, y, LEFT_W);
  y += 16;

  if (report.bands.length > 0) {
    const chart = ratewiseBarChartPng(
      report.bands.map((band) => ({ label: band.chartLabel, value: band.amount })),
      {
        width: 520,
        height: 340,
        title: "Total Investments",
        color: "#2F5597",
        colors: chartColors(report),
      },
    );
    y = ensureBlockFits(doc, y, chart.height + 8);
    const chartX = MARGIN + Math.max(0, (CONTENT_W - chart.width) / 2);
    doc.image(chart.buffer, chartX, y, { width: chart.width, height: chart.height });
  }

  if (report.pageNumber > 0) drawPageNumber(doc, report.pageNumber, CONTENT_W);
}

/** Row borders stop before the % column. Interval lines are drawn on that column separately. */
function drawLeftRow(
  doc: PdfDoc,
  y: number,
  cells: Record<string, string>,
  bold = false,
): number {
  const next = drawBorderedDataRow(doc, y, LEFT_COLS, cells, ROW_H, bold, 8);
  return next;
}

/** One percentage, centred in the interval block. */
function drawShareColumn(
  doc: PdfDoc,
  top: number,
  bottom: number,
  rows: { share: string; bold: boolean; height: number; groupKey: string }[],
): void {
  doc.save();
  doc.lineWidth(0.5).strokeColor("black");
  doc.rect(SHARE_X, top, SHARE_COL.w, bottom - top).stroke();

  let y = top;
  let groupTop = top;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    y += row.height;
    const next = rows[i + 1];
    if (next && next.groupKey === row.groupKey) continue;
    const blockH = y - groupTop;
    doc.font(row.bold ? "Helvetica-Bold" : "Helvetica").fontSize(8).fillColor("black");
    const textH = doc.heightOfString(row.share, { width: SHARE_COL.w - 4, align: "right" });
    doc.text(row.share, SHARE_X + 2, groupTop + Math.max(2, (blockH - textH) / 2), {
      width: SHARE_COL.w - 4,
      align: "right",
      lineBreak: false,
    });
    if (next) doc.moveTo(SHARE_X, y).lineTo(SHARE_X + SHARE_COL.w, y).stroke();
    groupTop = y;
  }
  doc.restore();
}

/** One interval label, centred in the block of 1% rows that belong to it. */
function drawIntervalColumn(
  doc: PdfDoc,
  top: number,
  bottom: number,
  rows: { interval: string; height: number; groupKey: string }[],
): void {
  doc.save();
  doc.lineWidth(0.5).strokeColor("black");
  doc.rect(INTERVAL_X, top, INTERVAL_COL.w, bottom - top).stroke();

  let y = top;
  let groupTop = top;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    y += row.height;
    const next = rows[i + 1];
    if (next && next.groupKey === row.groupKey) continue;
    if (row.interval) {
      const blockH = y - groupTop;
      doc.font("Helvetica").fontSize(8).fillColor("black");
      const textH = doc.heightOfString(row.interval, { width: INTERVAL_COL.w - 4, align: "center" });
      doc.text(row.interval, INTERVAL_X + 2, groupTop + Math.max(2, (blockH - textH) / 2), {
        width: INTERVAL_COL.w - 4,
        align: "center",
        lineBreak: false,
      });
    }
    if (next) doc.moveTo(INTERVAL_X, y).lineTo(INTERVAL_X + INTERVAL_COL.w, y).stroke();
    groupTop = y;
  }
  doc.restore();
}

function chartColors(report: RatewiseReport): Record<string, string> {
  const colors: Record<string, string> = {
    [PLOT_BG_KEYS.outer]: "#F4E4B0",
    [PLOT_BG_KEYS.top]: "#F8E7A0",
    [PLOT_BG_KEYS.bottom]: "#E6C35C",
    [PLOT_BG_KEYS.border]: "#8B4513",
  };
  for (const band of report.bands) colors[band.chartLabel] = "#2F5597";
  return { ...colors, ...report.chartColors };
}

function intervalShare(report: RatewiseReport, groupKey: string): string {
  const group = report.groups.find((item) => item.label === groupKey);
  if (!group) return "0.00%";
  return `${(group.share * 100).toFixed(2)}%`;
}

function formatWholeNumber(value: number): string {
  const negative = value < 0;
  const digits = Math.abs(Math.round(value)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${digits}`;
}
