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

const TABLE_FONT = 10;
const CELL_PAD = 5;
const SUMMARY_ROW_H = 22;

/** Wider than the old 302pt table, still inside the portrait content width. */
function summaryColumnWidths(contentW: number): [number, number, number] {
  const target = Math.min(contentW, 490);
  const typeW = Math.round(target * 0.4);
  const amountW = Math.round(target * 0.36);
  const shareW = target - typeW - amountW;
  return [typeW, amountW, shareW];
}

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
  const colW = summaryColumnWidths(pageContentW);
  const tableW = colW[0] + colW[1] + colW[2];
  const tableX = MARGIN_LEFT + Math.max(0, (pageContentW - tableW) / 2);
  const headers = ["Type of Investment", "Amount (Rs.)", "% of Total Portfolio"];
  doc.font("Helvetica-Bold").fontSize(TABLE_FONT);
  let headerH = SUMMARY_ROW_H;
  for (let i = 0; i < headers.length; i++) {
    const textH = doc.heightOfString(headers[i], {
      width: colW[i] - CELL_PAD * 2,
      align: "center",
    });
    headerH = Math.max(headerH, Math.ceil(textH) + CELL_PAD * 2);
  }
  const blockH = headerH + SUMMARY_ROW_H * (breakdown.lines.length + 1) + 320;
  // Summary section — never redraw the main holdings table headers on a new page.
  y = ensureBlockFits(doc, y, blockH);

  strokeBox(doc, tableX, y, tableW, headerH);
  strokeColDividers(doc, tableX, y, colW, headerH);
  doc.font("Helvetica-Bold").fontSize(TABLE_FONT).fillColor("black");
  let cx = tableX;
  for (let i = 0; i < headers.length; i++) {
    const textW = colW[i] - CELL_PAD * 2;
    const textH = doc.heightOfString(headers[i], { width: textW, align: "center" });
    doc.text(headers[i], cx + CELL_PAD, y + Math.max(CELL_PAD, (headerH - textH) / 2), {
      width: textW,
      align: "center",
    });
    cx += colW[i];
  }
  y += headerH;

  const drawBodyRow = (label: string, amount: string, share: string, bold: boolean) => {
    strokeBox(doc, tableX, y, tableW, SUMMARY_ROW_H);
    strokeColDividers(doc, tableX, y, colW, SUMMARY_ROW_H);
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(TABLE_FONT).fillColor("black");
    const values = [label, amount, share];
    const aligns: Array<"left" | "right"> = ["left", "right", "right"];
    let x = tableX;
    for (let i = 0; i < values.length; i++) {
      const textW = colW[i] - CELL_PAD * 2;
      const textH = doc.heightOfString(values[i], { width: textW, align: aligns[i], lineBreak: false });
      doc.text(values[i], x + CELL_PAD, y + Math.max(CELL_PAD, (SUMMARY_ROW_H - textH) / 2), {
        width: textW,
        align: aligns[i],
        lineBreak: false,
      });
      x += colW[i];
    }
    y += SUMMARY_ROW_H;
  };

  for (const line of breakdown.lines) {
    drawBodyRow(line.label, formatAmountWholeRs(line.amount), formatPortfolioShare(line.share), false);
  }
  drawBodyRow("Total Portfolio", formatAmountWholeRs(breakdown.total), "100.0%", true);
  y += 16;

  const chart = portfolioBarChartPng(breakdownChartData(breakdown), portfolioChartTitle(asAtLabel), {
    width: 520,
    height: 300,
    colors: chartColors,
  });
  const box = fittedChartBox(chart.width, chart.height, pageContentW);
  y = ensureBlockFits(doc, y, box.height + 8);
  doc.image(chart.buffer, box.x, y, { width: box.width, height: box.height });
  return y + box.height + 8;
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
  hdr.height = 32;
  hdr.getCell(startCol).value = "Type of Investment";
  hdr.getCell(startCol + 1).value = "Amount (Rs.)";
  hdr.getCell(startCol + 2).value = "% of Total Portfolio";
  for (let c = startCol; c <= startCol + 2; c++) {
    const cell = hdr.getCell(c);
    cell.font = { bold: true, size: 12 };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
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
