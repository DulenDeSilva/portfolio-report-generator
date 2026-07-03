import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { formatDate, yearOf } from "../shared/dates.js";
import { FOOTER_LABELS, formatRate } from "../shared/formatting.js";
import {
  PAGE_SETUP,
  THIN,
  moneyCell,
  rateCell,
  writeTitleBlock,
} from "../shared/excelStyle.js";
import { writePortfolioSummaryExcel } from "../shared/renderPortfolioSummary.js";
import type { MaturityWiseReport } from "./types.js";

const DATA_LAST_COL = 9;
const YEAR_COL = 10;
const TOTAL_COL = 11;
const TABLE_BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const THICK = { style: "medium" as const };

export async function renderMaturityWiseExcel(
  report: MaturityWiseReport,
  outputPath: string,
): Promise<void> {
  await buildWorkbook(report).xlsx.writeFile(outputPath);
}

export async function renderMaturityWiseExcelBuffer(report: MaturityWiseReport): Promise<Buffer> {
  const data = await buildWorkbook(report).xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

function buildWorkbook(report: MaturityWiseReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Maturity Date wise", { pageSetup: PAGE_SETUP });

  ws.getColumn(2).width = 8;
  ws.getColumn(3).width = 24;
  ws.getColumn(4).width = 18;
  ws.getColumn(5).width = 17;
  ws.getColumn(6).width = 11;
  ws.getColumn(7).width = 10;
  ws.getColumn(8).width = 12;
  ws.getColumn(9).width = 12;
  ws.getColumn(10).width = 7;
  ws.getColumn(11).width = 18;

  const headerRow = writeTitleBlock(ws, report.entity, report.title, TOTAL_COL, {
    subtitle: report.subtitle,
    scheduleLabel: report.scheduleLabel,
  });

  const h = ws.getRow(headerRow);
  h.height = 24;
  h.getCell(2).value = "FILE NO";
  h.getCell(3).value = "NAME OF INSTITUTION";
  h.getCell(4).value = "TYPE OF INVESTMENT";
  h.getCell(5).value = "AMOUNT (Rs.)";
  h.getCell(6).value = "INT. RATE (%)";
  h.getCell(7).value = "PERIOD";
  h.getCell(8).value = "START DATE";
  h.getCell(9).value = "MATURITY DATE";
  for (let c = 2; c <= DATA_LAST_COL; c++) styleHeader(h.getCell(c));

  let rowIdx = headerRow + 1;
  let i = 0;
  while (i < report.rows.length) {
    const year = yearOf(report.rows[i].maturityDate);
    const startRow = rowIdx;
    while (i < report.rows.length && yearOf(report.rows[i].maturityDate) === year) {
      const row = report.rows[i];
      const r = ws.getRow(rowIdx);
      const isFirst = rowIdx === startRow;
      const isLast = row.yearSubtotal !== undefined;
      const border = {
        left: THIN,
        right: THIN,
        top: isFirst ? THIN : undefined,
        bottom: isLast ? THIN : undefined,
      };

      r.getCell(2).value = Number(row.fileNo) || row.fileNo;
      styleBody(r.getCell(2), "center", border);
      r.getCell(3).value = row.institution;
      styleBody(r.getCell(3), "left", border, true);
      r.getCell(4).value = row.type;
      styleBody(r.getCell(4), "left", border, true);
      moneyCell(r.getCell(5), row.amount.toNumber());
      styleBody(r.getCell(5), "right", border);
      if (row.interestRate !== undefined) rateCell(r.getCell(6), row.interestRate);
      styleBody(r.getCell(6), "right", border);
      r.getCell(7).value = row.period ?? "";
      styleBody(r.getCell(7), "center", border);
      r.getCell(8).value = row.startDate ? formatDate(row.startDate) : "";
      styleBody(r.getCell(8), "center", border);
      r.getCell(9).value = formatDate(row.maturityDate);
      styleBody(r.getCell(9), "center", border);
      rowIdx++;
      i++;
    }

    const endRow = rowIdx - 1;
    ws.mergeCells(startRow, YEAR_COL, endRow, YEAR_COL);
    const yearCell = ws.getCell(startRow, YEAR_COL);
    yearCell.value = year;
    yearCell.font = { bold: true };
    yearCell.alignment = { horizontal: "center", vertical: "middle" };
    yearCell.border = { top: THIN, left: THICK, bottom: THIN, right: THIN };

    const lastRow = report.rows[i - 1];
    ws.mergeCells(startRow, TOTAL_COL, endRow, TOTAL_COL);
    const totalCell = ws.getCell(startRow, TOTAL_COL);
    moneyCell(totalCell, lastRow.yearSubtotal!.toNumber(), true);
    totalCell.alignment = { horizontal: "center", vertical: "middle" };
    totalCell.border = { top: THIN, left: THIN, bottom: THIN, right: THICK };
  }

  rowIdx += 1;
  writeFooterRow(ws, rowIdx++, FOOTER_LABELS.subtotal, report.footer.subtotal.toNumber(), true);
  if (report.footer.savings) {
    writeFooterRow(ws, rowIdx++, FOOTER_LABELS.savings, report.footer.savings.toNumber());
  }
  if (report.footer.loans) {
    writeFooterRow(ws, rowIdx++, FOOTER_LABELS.loans, report.footer.loans.toNumber());
  }
  if (report.footer.totalPortfolio) {
    writeFooterRow(ws, rowIdx++, FOOTER_LABELS.totalPortfolio, report.footer.totalPortfolio.toNumber(), true);
  }

  if (report.couponNoteLines.length) {
    rowIdx++;
    for (const line of report.couponNoteLines) {
      ws.mergeCells(rowIdx, 2, rowIdx, TOTAL_COL);
      ws.getCell(rowIdx, 2).value = line;
      rowIdx++;
    }
  }

  rowIdx = writePortfolioSummaryExcel(
    wb,
    ws,
    rowIdx,
    report.portfolioBreakdown,
    report.asAtLabel,
    report.chartColors,
  );

  rowIdx++;
  ws.getCell(rowIdx, TOTAL_COL).value = `Page - ${report.pageNumber}`;
  return wb;
}

function styleHeader(cell: ExcelJS.Cell): void {
  cell.font = { bold: true, size: 8 };
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.border = TABLE_BORDER;
}

function styleBody(
  cell: ExcelJS.Cell,
  align: "left" | "right" | "center",
  border: Partial<ExcelJS.Borders>,
  wrap = false,
): void {
  cell.alignment = { horizontal: align, vertical: "middle", wrapText: wrap };
  cell.border = border;
}

function writeFooterRow(
  ws: ExcelJS.Worksheet,
  rowIdx: number,
  label: string,
  value: number,
  bold = false,
): void {
  ws.mergeCells(rowIdx, 2, rowIdx, TOTAL_COL - 1);
  const labelCell = ws.getCell(rowIdx, 2);
  labelCell.value = label;
  labelCell.alignment = { horizontal: "right", vertical: "middle" };
  if (bold) labelCell.font = { bold: true };
  moneyCell(ws.getCell(rowIdx, TOTAL_COL), value, bold);
}

export function describeMaturityWise(report: MaturityWiseReport): string {
  return [
    report.entity,
    report.title,
    report.subtitle,
    `Years: ${report.years.length} | Holdings: ${report.rows.length}`,
    `Total investments: ${formatMoney(report.investmentsTotal)}`,
  ].join("\n");
}
