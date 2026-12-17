import { Writable } from "node:stream";
import { PLOT_BG_KEYS } from "../shared/charts.js";
import { ratewiseBarChartPng } from "../shared/chartImage.js";
import {
  CONTENT_W,
  MARGIN_LEFT,
  createA4PdfDocument,
  fittedChartBox,
  drawBorderedDataRow,
  drawDoubleTableRule,
  drawPageNumber,
  drawReportHeader,
  ensureBlockFits,
  tableStartYAfterHeader,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import { ratewiseBandGroupKey } from "./build.js";
import type { RatewiseReport } from "./types.js";

const ROW_H = 16;

const LEFT_COLS: PdfColumn[] = [
  { key: "rate", label: "Interest Rate", w: 68, align: "center", headerAlign: "center" },
  { key: "amount", label: "Total Investments - Rs.", w: 76, align: "right", headerAlign: "center" },
];
const INTERVAL_COL: PdfColumn = { key: "interval", label: "Rate Interval", w: 64, align: "center", headerAlign: "center" };
const SHARE_COL: PdfColumn = { key: "share", label: "% of total", w: 50, align: "right", headerAlign: "center" };
const TOTAL_COL: PdfColumn = { key: "intervalTotal", label: "Rs.", w: 76, align: "right", headerAlign: "center" };
const BAND_COLS: PdfColumn[] = [...LEFT_COLS, INTERVAL_COL, SHARE_COL, TOTAL_COL];
const LEFT_W = LEFT_COLS.reduce((sum, col) => sum + col.w, 0);
const TABLE_W = BAND_COLS.reduce((sum, col) => sum + col.w, 0);
const TABLE_X = MARGIN_LEFT + Math.max(0, (CONTENT_W - TABLE_W) / 2);
const INTERVAL_X = TABLE_X + LEFT_W;
const SHARE_X = INTERVAL_X + INTERVAL_COL.w;
const TOTAL_X = SHARE_X + SHARE_COL.w;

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
  y = drawRatewiseHeaders(doc, y);

  const shareTop = y;
  const shareRows: {
    share: string;
    interval: string;
    total: string;
    bold: boolean;
    height: number;
    groupKey: string;
  }[] = [];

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
      total: intervalTotal(report, groupKey),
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
  shareRows.push({
    share: "100.00%",
    interval: "",
    total: formatWholeNumber(report.grandTotal),
    bold: true,
    height: y - totalTop,
    groupKey: "grand-total",
  });
  drawGroupedColumn(doc, INTERVAL_X, INTERVAL_COL.w, shareTop, y, shareRows, (row) => row.interval, "center");
  drawGroupedColumn(doc, SHARE_X, SHARE_COL.w, shareTop, y, shareRows, (row) => row.share, "right");
  drawGroupedColumn(doc, TOTAL_X, TOTAL_COL.w, shareTop, y, shareRows, (row) => row.total, "right");
  drawDoubleTableRule(doc, y, LEFT_W, TABLE_X);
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
    const box = fittedChartBox(chart.width, chart.height);
    doc.image(chart.buffer, box.x, y, { width: box.width, height: box.height });
  }

  if (report.pageNumber > 0) drawPageNumber(doc, report.pageNumber, CONTENT_W);
}

const HEADER_H = 28;

/** Same 8pt type. The long amount heading wraps so the column can stay close to the figures. */
function drawRatewiseHeaders(doc: PdfDoc, y: number): number {
  doc.save();
  doc.lineWidth(0.5).strokeColor("black");
  doc.rect(TABLE_X, y, TABLE_W, HEADER_H).stroke();
  doc.font("Helvetica-Bold").fontSize(8).fillColor("black");
  let x = TABLE_X;
  for (const col of BAND_COLS) {
    if (x > TABLE_X) doc.moveTo(x, y).lineTo(x, y + HEADER_H).stroke();
    const inner = col.w - 4;
    const textH = doc.heightOfString(col.label, { width: inner, align: "center" });
    doc.text(col.label, x + 2, y + Math.max(2, (HEADER_H - textH) / 2), {
      width: inner,
      align: "center",
      lineBreak: true,
    });
    x += col.w;
  }
  doc.restore();
  return y + HEADER_H;
}

/** Row borders stop before the grouped columns. */
function drawLeftRow(
  doc: PdfDoc,
  y: number,
  cells: Record<string, string>,
  bold = false,
): number {
  const next = drawBorderedDataRow(doc, y, LEFT_COLS, cells, ROW_H, bold, 8, TABLE_X);
  return next;
}

type GroupedRow = { bold: boolean; height: number; groupKey: string };

/** One value, centred in each rate-interval block. Empty values leave the block blank. */
function drawGroupedColumn<T extends GroupedRow>(
  doc: PdfDoc,
  x: number,
  width: number,
  top: number,
  bottom: number,
  rows: T[],
  valueOf: (row: T) => string,
  align: "left" | "center" | "right",
): void {
  doc.save();
  doc.lineWidth(0.5).strokeColor("black");
  doc.rect(x, top, width, bottom - top).stroke();

  let y = top;
  let groupTop = top;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    y += row.height;
    const next = rows[i + 1];
    if (next && next.groupKey === row.groupKey) continue;
    const value = valueOf(row);
    if (value) {
      const blockH = y - groupTop;
      doc.font(row.bold ? "Helvetica-Bold" : "Helvetica").fontSize(8).fillColor("black");
      const textH = doc.heightOfString(value, { width: width - 4, align });
      doc.text(value, x + 2, groupTop + Math.max(2, (blockH - textH) / 2), {
        width: width - 4,
        align,
        lineBreak: false,
      });
    }
    if (next) doc.moveTo(x, y).lineTo(x + width, y).stroke();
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

function intervalTotal(report: RatewiseReport, groupKey: string): string {
  const group = report.groups.find((item) => item.label === groupKey);
  return formatWholeNumber(group?.amount ?? 0);
}

function formatWholeNumber(value: number): string {
  const negative = value < 0;
  const digits = Math.abs(Math.round(value)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${digits}`;
}
