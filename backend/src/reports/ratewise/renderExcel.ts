import ExcelJS from "exceljs";
import { PLOT_BG_KEYS } from "../shared/charts.js";
import { ratewiseBarChartPng } from "../shared/chartImage.js";
import {
  PAGE_SETUP,
  THIN,
  WHOLE_FMT,
  embedChart,
  writeExcelBuffer,
  writeExcelFile,
} from "../shared/excelStyle.js";
import { ratewiseBandGroupKey } from "./build.js";
import type { RatewiseReport } from "./types.js";

const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

export async function renderRatewiseExcelBuffer(report: RatewiseReport): Promise<Buffer> {
  return writeExcelBuffer(buildWorkbook(report));
}

export async function renderRatewiseExcel(report: RatewiseReport, outputPath: string): Promise<void> {
  await writeExcelFile(buildWorkbook(report), outputPath);
}

function buildWorkbook(report: RatewiseReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Rate wise", { pageSetup: PAGE_SETUP, views: [{ showGridLines: false }] });
  ws.getColumn(1).width = 16;
  ws.getColumn(2).width = 18;
  ws.getColumn(3).width = 14;
  ws.getColumn(4).width = 12;
  ws.getColumn(5).width = 16;
  ws.getRow(3).height = 30;

  ws.mergeCells(1, 1, 1, 4);
  const title = ws.getCell(1, 1);
  title.value = report.title;
  title.font = { bold: true, size: 14 };
  title.alignment = { horizontal: "center" };
  if (report.scheduleLabel) {
    ws.getCell(1, 5).value = report.scheduleLabel;
    ws.getCell(1, 5).font = { bold: true };
    ws.getCell(1, 5).alignment = { horizontal: "right" };
  }

  header(ws, 3, 1, "Interest Rate");
  header(ws, 3, 2, "Total Investments - Rs.");
  header(ws, 3, 3, "Rate Interval");
  header(ws, 3, 4, "% of total");
  header(ws, 3, 5, "Rs.");

  let row = 4;
  let groupStart = 4;
  for (let i = 0; i < report.bands.length; i++) {
    const band = report.bands[i]!;
    const next = report.bands[i + 1];
    const interval = ratewiseBandGroupKey(band.floor);
    const intervalEnds = !next || ratewiseBandGroupKey(next.floor) !== interval;
    text(ws, row, 1, band.label, false);
    money(ws, row, 2, band.amount, false);
    groupedBorder(ws, row, 3, intervalEnds);
    groupedBorder(ws, row, 4, intervalEnds);
    groupedBorder(ws, row, 5, intervalEnds);
    if (intervalEnds) {
      if (row > groupStart) {
        ws.mergeCells(groupStart, 3, row, 3);
        ws.mergeCells(groupStart, 4, row, 4);
        ws.mergeCells(groupStart, 5, row, 5);
      }
      const label = ws.getCell(groupStart, 3);
      label.value = interval;
      label.font = { size: 10 };
      label.alignment = { horizontal: "center", vertical: "middle" };
      label.border = { left: THIN, right: THIN, bottom: THIN };
      const share = ws.getCell(groupStart, 4);
      share.value = intervalShare(report, interval);
      share.font = { size: 10 };
      share.alignment = { horizontal: "right", vertical: "middle" };
      share.border = { left: THIN, right: THIN, bottom: THIN };
      const total = ws.getCell(groupStart, 5);
      total.value = intervalAmount(report, interval);
      total.numFmt = WHOLE_FMT;
      total.font = { size: 10 };
      total.alignment = { horizontal: "right", vertical: "middle" };
      total.border = { left: THIN, right: THIN, bottom: THIN };
      groupStart = row + 1;
    }
    row++;
  }
  text(ws, row, 1, "Grand Total", true);
  money(ws, row, 2, report.grandTotal, true);
  const totalCell = ws.getCell(row, 2);
  totalCell.border = { ...BORDER, bottom: { style: "double" } };
  groupedBorder(ws, row, 3, true);
  const totalShare = ws.getCell(row, 4);
  totalShare.value = "100.00%";
  totalShare.font = { bold: true, size: 10 };
  totalShare.alignment = { horizontal: "right", vertical: "middle" };
  totalShare.border = { left: THIN, right: THIN, bottom: THIN };
  const intervalGrand = ws.getCell(row, 5);
  intervalGrand.value = report.grandTotal;
  intervalGrand.numFmt = WHOLE_FMT;
  intervalGrand.font = { bold: true, size: 10 };
  intervalGrand.alignment = { horizontal: "right", vertical: "middle" };
  intervalGrand.border = { left: THIN, right: THIN, bottom: THIN };

  if (report.bands.length > 0) {
    const chart = ratewiseBarChartPng(
      report.bands.map((band) => ({ label: band.chartLabel, value: band.amount })),
      {
        width: 680,
        height: 380,
        title: "Total Investments",
        color: "#2F5597",
        colors: chartColors(report),
      },
    );
    const chartRow = row + 2;
    embedChart(wb, ws, chart, 0, chartRow - 1);
  }

  return wb;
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

function header(ws: ExcelJS.Worksheet, row: number, col: number, value: string): void {
  const cell = ws.getCell(row, col);
  cell.value = value;
  cell.font = { bold: true, size: 10 };
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.border = BORDER;
}

function text(ws: ExcelJS.Worksheet, row: number, col: number, value: string, bold: boolean): void {
  const cell = ws.getCell(row, col);
  cell.value = value;
  cell.font = { bold, size: 10 };
  cell.alignment = { horizontal: col === 2 || col === 3 ? "right" : "center" };
  cell.border = BORDER;
}

/** Side borders on every row. A horizontal line only where a rate interval ends. */
function groupedBorder(ws: ExcelJS.Worksheet, row: number, col: number, closeInterval: boolean): void {
  ws.getCell(row, col).border = {
    left: THIN,
    right: THIN,
    ...(closeInterval ? { bottom: THIN } : {}),
  };
}

function intervalShare(report: RatewiseReport, groupKey: string): string {
  const group = report.groups.find((item) => item.label === groupKey);
  if (!group) return "0.00%";
  return `${(group.share * 100).toFixed(2)}%`;
}

function intervalAmount(report: RatewiseReport, groupKey: string): number {
  return report.groups.find((item) => item.label === groupKey)?.amount ?? 0;
}

function money(ws: ExcelJS.Worksheet, row: number, col: number, value: number, bold: boolean): void {
  const cell = ws.getCell(row, col);
  cell.value = value;
  cell.numFmt = WHOLE_FMT;
  cell.font = { bold, size: 10 };
  cell.alignment = { horizontal: "right" };
  cell.border = BORDER;
}
