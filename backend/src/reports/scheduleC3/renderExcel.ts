import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { formatDate, monthOf } from "../shared/dates.js";
import {
  PAGE_SETUP,
  THIN,
  moneyCell,
  rateCell,
  writeTitleBlock,
} from "../shared/excelStyle.js";
import type { ScheduleC3Report } from "./types.js";

const LAST_COL = 9;
const TABLE_BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

function styleHeaderCell(cell: ExcelJS.Cell): void {
  cell.font = { bold: true, size: 9 };
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.border = TABLE_BORDER;
}

/** Vertical borders always; horizontal only at month-group boundaries. */
function styleBodyCell(
  cell: ExcelJS.Cell,
  align: "left" | "right" | "center" = "left",
  opts: { top?: boolean; bottom?: boolean } = {},
): void {
  cell.alignment = { horizontal: align, vertical: "middle" };
  cell.border = {
    left: THIN,
    right: THIN,
    top: opts.top ? THIN : undefined,
    bottom: opts.bottom ? THIN : undefined,
  };
}

export async function renderScheduleC3Excel(
  report: ScheduleC3Report,
  outputPath: string,
): Promise<void> {
  await buildScheduleC3Workbook(report).xlsx.writeFile(outputPath);
}

export async function renderScheduleC3ExcelBuffer(report: ScheduleC3Report): Promise<Buffer> {
  const data = await buildScheduleC3Workbook(report).xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

function buildScheduleC3Workbook(report: ScheduleC3Report): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Schedule C3", { pageSetup: PAGE_SETUP });

  ws.getColumn(2).width = 10;
  ws.getColumn(3).width = 26;
  ws.getColumn(4).width = 16;
  ws.getColumn(5).width = 14;
  ws.getColumn(6).width = 12;
  ws.getColumn(7).width = 14;
  ws.getColumn(8).width = 18;
  ws.getColumn(9).width = 18;

  const headerRow = writeTitleBlock(ws, report.entity, report.title, LAST_COL, {
    scheduleLabel: report.scheduleLabel,
  });

  const h = ws.getRow(headerRow);
  h.height = 20;
  h.getCell(2).value = "FILE NO";
  h.getCell(3).value = "NAME OF INSTITUTION";
  h.getCell(4).value = "TYPE OF INVESTMENT";
  h.getCell(5).value = "INTEREST RATE (%)";
  h.getCell(6).value = "PERIOD";
  h.getCell(7).value = "MATURITY DATE";
  h.getCell(8).value = "AMOUNT (Rs.)";
  h.getCell(9).value = "TOTAL AMOUNT (Rs.)";
  for (let c = 2; c <= 9; c++) styleHeaderCell(h.getCell(c));

  let rowIdx = headerRow + 1;
  for (let i = 0; i < report.rows.length; i++) {
    const row = report.rows[i];
    const prevMonth = i > 0 ? monthOf(report.rows[i - 1].maturityDate) : null;
    const month = monthOf(row.maturityDate);
    const isFirstInMonth = prevMonth === null || month !== prevMonth;
    const isLastInMonth = row.monthSubtotal !== undefined;

    const r = ws.getRow(rowIdx);
    r.getCell(2).value = Number(row.fileNo) || row.fileNo;
    styleBodyCell(r.getCell(2), "center", { top: isFirstInMonth, bottom: isLastInMonth });
    r.getCell(3).value = row.institution;
    styleBodyCell(r.getCell(3), "left", { top: isFirstInMonth, bottom: isLastInMonth });
    r.getCell(4).value = row.type;
    styleBodyCell(r.getCell(4), "left", { top: isFirstInMonth, bottom: isLastInMonth });
    rateCell(r.getCell(5), row.interestRate);
    styleBodyCell(r.getCell(5), "right", { top: isFirstInMonth, bottom: isLastInMonth });
    r.getCell(6).value = row.period ?? "";
    styleBodyCell(r.getCell(6), "center", { top: isFirstInMonth, bottom: isLastInMonth });
    r.getCell(7).value = formatDate(row.maturityDate);
    styleBodyCell(r.getCell(7), "center", { top: isFirstInMonth, bottom: isLastInMonth });
    moneyCell(r.getCell(8), row.amount.toNumber());
    styleBodyCell(r.getCell(8), "right", { top: isFirstInMonth, bottom: isLastInMonth });
    if (row.monthSubtotal !== undefined) moneyCell(r.getCell(9), row.monthSubtotal.toNumber());
    styleBodyCell(r.getCell(9), "right", { top: isFirstInMonth, bottom: isLastInMonth });
    rowIdx++;
  }

  ws.mergeCells(`B${rowIdx}:H${rowIdx}`);
  ws.getCell(`B${rowIdx}`).value = "Total (Rs.)";
  ws.getCell(`B${rowIdx}`).alignment = { horizontal: "right", vertical: "middle" };
  ws.getCell(`B${rowIdx}`).font = { bold: true };
  ws.getCell(`B${rowIdx}`).border = TABLE_BORDER;
  moneyCell(ws.getCell(`I${rowIdx}`), report.grandTotal.toNumber(), true);
  styleBodyCell(ws.getCell(`I${rowIdx}`), "right");
  rowIdx += 2;

  ws.getCell(rowIdx, LAST_COL).value = `Page - ${report.pageNumber}`;
  return wb;
}

export function describeScheduleC3(report: ScheduleC3Report): string {
  return [
    report.entity,
    report.title,
    `${report.scheduleLabel} | Page ${report.pageNumber}`,
    `Rows: ${report.rows.length} | Grand total: ${formatMoney(report.grandTotal)}`,
  ].join("\n");
}
