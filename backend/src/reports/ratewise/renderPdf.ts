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
import type { RatewiseReport } from "./types.js";

const ROW_H = 16;
const BAND_W = 300;
const SIDE_X = MARGIN + BAND_W + 16;

const BAND_COLS: PdfColumn[] = [
  { key: "rate", label: "Interest Rate", w: 130, align: "center", headerAlign: "center" },
  { key: "amount", label: "Total Investments - Rs.", w: 170, align: "right", headerAlign: "center" },
];

const SIDE_COLS: PdfColumn[] = [
  { key: "share", label: "", w: 46, align: "right", headerAlign: "center" },
  { key: "label", label: "", w: 78, align: "center", headerAlign: "center" },
  { key: "amount", label: "Rs.", w: 90, align: "right", headerAlign: "center" },
];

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
  const headerY = y;
  y = drawSingleRowTableHeaders(doc, y, BAND_COLS, BAND_W, { rowH: 22, fontSize: 8 });
  const sideHeaderY = headerY;
  drawSideHeaders(doc, sideHeaderY);

  let sideY = sideHeaderY + 22;
  for (const group of report.groups) {
    sideY = drawShiftedRow(doc, sideY, SIDE_COLS, {
      share: `${(group.share * 100).toFixed(2)}%`,
      label: group.label,
      amount: formatWholeNumber(group.amount),
    });
  }

  for (const band of report.bands) {
    y = ensureBlockFits(doc, y, ROW_H);
    y = drawBorderedDataRow(doc, y, BAND_COLS, {
      rate: band.label,
      amount: formatWholeNumber(band.amount),
    }, ROW_H);
  }

  y = ensureBlockFits(doc, y, ROW_H);
  y = drawBorderedDataRow(
    doc,
    y,
    BAND_COLS,
    { rate: "Grand Total", amount: formatWholeNumber(report.grandTotal) },
    ROW_H,
    true,
  );
  drawDoubleTableRule(doc, y, BAND_W);
  doc.font("Helvetica-Bold").fontSize(8).fillColor("black");
  doc.text("100.00%", MARGIN + BAND_W + 6, y - ROW_H + 4, { width: 52, align: "left", lineBreak: false });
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

function drawSideHeaders(doc: PdfDoc, y: number): void {
  const width = SIDE_COLS.reduce((sum, col) => sum + col.w, 0);
  doc.save();
  doc.lineWidth(0.5).strokeColor("black");
  doc.rect(SIDE_X, y, width, 22).stroke();
  doc.font("Helvetica-Bold").fontSize(8).fillColor("black");
  doc.text("Rs.", SIDE_X + SIDE_COLS[0].w + SIDE_COLS[1].w, y + 6, {
    width: SIDE_COLS[2].w - 4,
    align: "right",
    lineBreak: false,
  });
  doc.restore();
}

function drawShiftedRow(
  doc: PdfDoc,
  y: number,
  cols: PdfColumn[],
  cells: Record<string, string>,
): number {
  const width = cols.reduce((sum, col) => sum + col.w, 0);
  doc.save();
  doc.lineWidth(0.5).strokeColor("black").rect(SIDE_X, y, width, ROW_H).stroke();
  let x = SIDE_X;
  doc.font("Helvetica").fontSize(8).fillColor("black");
  for (let i = 0; i < cols.length; i++) {
    const col = cols[i]!;
    if (i < cols.length - 1) {
      doc.moveTo(x + col.w, y).lineTo(x + col.w, y + ROW_H).stroke();
    }
    const value = cells[col.key] ?? "";
    if (value) {
      doc.text(value, x + 2, y + 4, { width: col.w - 4, align: col.align ?? "left", lineBreak: false });
    }
    x += col.w;
  }
  doc.restore();
  return y + ROW_H;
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

function formatWholeNumber(value: number): string {
  const negative = value < 0;
  const digits = Math.abs(Math.round(value)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${digits}`;
}
