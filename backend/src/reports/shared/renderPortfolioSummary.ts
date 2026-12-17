import type { ChartColorMap } from "./charts.js";
import type { PortfolioBreakdown } from "./portfolioBreakdown.js";
import {
  formatAmountWholeRs,
  formatPortfolioShare,
} from "./portfolioBreakdown.js";
import { portfolioBarChartPng } from "./chartImage.js";
import type ExcelJS from "exceljs";
import { MARGIN_LEFT, ensureBlockFits, fittedChartBox, type PdfDoc } from "./layout.js";
import { THIN, NUM_FMT, embedChart, pctCell } from "./excelStyle.js";

const TABLE_LINE = 0.5;

function strokeBox(doc: PdfDoc, x: number, y: number, w: number, h: number): void {
  doc.save();
  doc.lineWidth(TABLE_LINE).strokeColor("black");
  doc.rect(x, y, w, h).stroke();
  doc.restore();
}

function strokeColDividers(doc: PdfDoc, x: number, y: number, colWidths: number[], h: number): void {
  doc.save();
  doc.lineWidth(TABLE_LINE).strokeColor("black");
  let cx = x;
  for (let i = 0; i < colWidths.length - 1; i++) {
    cx += colWidths[i];
    doc.moveTo(cx, y).lineTo(cx, y + h).stroke();
  }
  doc.restore();
}

const COL_W = [150, 88, 64];
const SUMMARY_TABLE_W = COL_W.reduce((sum, w) => sum + w, 0);
const SUMMARY_ROW_H = 14;

export function portfolioChartTitle(asAtLabel: string): string {
  return `Investment Portfolio as at ${asAtLabel}`;
}

export function breakdownChartData(breakdown: PortfolioBreakdown) {
  return breakdown.lines.map((l) => ({
    label: l.label,
    value: l.amount.toNumber() / 1_000_000_000,
  }));
}

export function drawPortfolioSummaryBlock(
  doc: PdfDoc,
  y: number,
  breakdown: PortfolioBreakdown,
  asAtLabel: string,
  pageContentW: number,
  chartColors?: ChartColorMap,
): number {
  const tableX = MARGIN_LEFT + (pageContentW - SUMMARY_TABLE_W) / 2;
  const blockH = SUMMARY_ROW_H * (breakdown.lines.length + 2) + 300;
  // Summary section — never redraw the main holdings table headers on a new page.
  y = ensureBlockFits(doc, y, blockH);

  const headers = ["Type of Investment", "Amount (Rs.)", "% of Total Portfolio"];
  strokeBox(doc, tableX, y, SUMMARY_TABLE_W, SUMMARY_ROW_H);
  strokeColDividers(doc, tableX, y, COL_W, SUMMARY_ROW_H);
  doc.font("Helvetica-Bold").fontSize(7).fillColor("black");
  let cx = tableX;
  for (let i = 0; i < headers.length; i++) {
    doc.text(headers[i], cx + 3, y + 3, { width: COL_W[i] - 6, align: i === 0 ? "left" : "right" });
    cx += COL_W[i];
  }
  y += SUMMARY_ROW_H;

  for (const line of breakdown.lines) {
    strokeBox(doc, tableX, y, SUMMARY_TABLE_W, SUMMARY_ROW_H);
    strokeColDividers(doc, tableX, y, COL_W, SUMMARY_ROW_H);
    doc.font("Helvetica").fontSize(7);
    doc.text(line.label, tableX + 3, y + 3, { width: COL_W[0] - 6, align: "left" });
    doc.text(formatAmountWholeRs(line.amount), tableX + COL_W[0] + 3, y + 3, {
      width: COL_W[1] - 6,
      align: "right",
    });
    doc.text(formatPortfolioShare(line.share), tableX + COL_W[0] + COL_W[1] + 3, y + 3, {
      width: COL_W[2] - 6,
      align: "right",
    });
    y += SUMMARY_ROW_H;
  }

  strokeBox(doc, tableX, y, SUMMARY_TABLE_W, SUMMARY_ROW_H);
  strokeColDividers(doc, tableX, y, COL_W, SUMMARY_ROW_H);
  doc.font("Helvetica-Bold").fontSize(7);
  doc.text("Total Portfolio", tableX + 3, y + 3, { width: COL_W[0] - 6, align: "left" });
  doc.text(formatAmountWholeRs(breakdown.total), tableX + COL_W[0] + 3, y + 3, {
    width: COL_W[1] - 6,
    align: "right",
  });
  doc.text("100.0%", tableX + COL_W[0] + COL_W[1] + 3, y + 3, {
    width: COL_W[2] - 6,
    align: "right",
  });
  y += SUMMARY_ROW_H + 14;

  const chart = portfolioBarChartPng(breakdownChartData(breakdown), portfolioChartTitle(asAtLabel), {
    width: 520,
    height: 300,
    colors: chartColors,
  });
  const box = fittedChartBox(chart.width, chart.height, pageContentW);
  y = ensureBlockFits(doc, y, box.height + 8);
  doc.image(chart.buffer, box.x, y, { width: box.width, height: box.height });
  return y + chart.height + 8;
}

export function writePortfolioSummaryExcel(
  wb: ExcelJS.Workbook,
  ws: ExcelJS.Worksheet,
  rowIdx: number,
  breakdown: PortfolioBreakdown,
  asAtLabel: string,
  chartColors?: ChartColorMap,
): number {
  rowIdx += 2;
  const startCol = 2;
  const border = { top: THIN, left: THIN, bottom: THIN, right: THIN };

  const hdr = ws.getRow(rowIdx);
  hdr.getCell(startCol).value = "Type of Investment";
  hdr.getCell(startCol + 1).value = "Amount (Rs.)";
  hdr.getCell(startCol + 2).value = "% of Total Portfolio";
  for (let c = startCol; c <= startCol + 2; c++) {
    const cell = hdr.getCell(c);
    cell.font = { bold: true };
    cell.alignment = { horizontal: c === startCol ? "left" : "right", vertical: "middle" };
    cell.border = border;
  }
  rowIdx++;

  for (const line of breakdown.lines) {
    const r = ws.getRow(rowIdx);
    r.getCell(startCol).value = line.label;
    r.getCell(startCol + 1).value = Number(line.amount.toFixed(2));
    r.getCell(startCol + 1).numFmt = NUM_FMT;
    pctCell(r.getCell(startCol + 2), line.share);
    for (let c = startCol; c <= startCol + 2; c++) {
      const cell = r.getCell(c);
      cell.alignment = { horizontal: c === startCol ? "left" : "right", vertical: "middle" };
      cell.border = border;
    }
    rowIdx++;
  }

  const totalRow = ws.getRow(rowIdx);
  totalRow.getCell(startCol).value = "Total Portfolio";
  totalRow.getCell(startCol).font = { bold: true };
  totalRow.getCell(startCol + 1).value = Number(breakdown.total.toFixed(2));
  totalRow.getCell(startCol + 1).numFmt = NUM_FMT;
  totalRow.getCell(startCol + 1).font = { bold: true };
  totalRow.getCell(startCol + 2).value = 1;
  totalRow.getCell(startCol + 2).numFmt = "0.0%";
  totalRow.getCell(startCol + 2).font = { bold: true };
  for (let c = startCol; c <= startCol + 2; c++) {
    const cell = totalRow.getCell(c);
    cell.alignment = { horizontal: c === startCol ? "left" : "right", vertical: "middle" };
    cell.border = border;
  }
  rowIdx += 2;

  const chart = portfolioBarChartPng(breakdownChartData(breakdown), portfolioChartTitle(asAtLabel), {
    width: 520,
    height: 300,
    colors: chartColors,
  });
  embedChart(wb, ws, chart, startCol - 1, rowIdx - 1);
  rowIdx += 18;

  return rowIdx;
}
