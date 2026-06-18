import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { formatDate } from "../shared/dates.js";
import {
  PAGE_SETUP,
  moneyCell,
  rateCell,
  writeTitleBlock,
} from "../shared/excelStyle.js";
import type { ScheduleC3Report } from "./types.js";

const LAST_COL = 9;

export async function renderScheduleC3Excel(
  report: ScheduleC3Report,
  outputPath: string,
): Promise<void> {
  const wb = buildScheduleC3Workbook(report);
  await wb.xlsx.writeFile(outputPath);
}

export async function renderScheduleC3ExcelBuffer(report: ScheduleC3Report): Promise<Buffer> {
  const wb = buildScheduleC3Workbook(report);
  const data = await wb.xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

function buildScheduleC3Workbook(report: ScheduleC3Report): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Schedule C3", { pageSetup: PAGE_SETUP });

  ws.getColumn(1).width = 3;
  ws.getColumn(2).width = 10;
  ws.getColumn(3).width = 24;
  ws.getColumn(4).width = 16;
  ws.getColumn(5).width = 12;
  ws.getColumn(6).width = 12;
  ws.getColumn(7).width = 14;
  ws.getColumn(8).width = 18;
  ws.getColumn(9).width = 18;

  const headerRow = writeTitleBlock(ws, report.entity, report.title, LAST_COL, {
    scheduleLabel: report.scheduleLabel,
  });

  const h1 = ws.getRow(headerRow);
  h1.getCell(2).value = "FILE";
  h1.getCell(3).value = "NAME OF";
  h1.getCell(4).value = "TYPE OF";
  h1.getCell(5).value = "INTEREST";
  h1.getCell(6).value = "PERIOD";
  h1.getCell(7).value = "MATURITY";
  h1.getCell(8).value = "AMOUNT";
  h1.getCell(9).value = "TOTAL";
  h1.font = { bold: true };

  const h2 = ws.getRow(headerRow + 1);
  h2.getCell(2).value = "NO";
  h2.getCell(3).value = "INSTITUTION";
  h2.getCell(4).value = "INVESTMENT";
  h2.getCell(5).value = "RATE (%)";
  h2.getCell(7).value = "DATE";
  h2.getCell(8).value = "(Rs.)";
  h2.getCell(9).value = "AMOUNT (Rs.)";
  h2.font = { bold: true };

  let rowIdx = headerRow + 2;
  for (const row of report.rows) {
    const r = ws.getRow(rowIdx);
    r.getCell(2).value = Number(row.fileNo) || row.fileNo;
    r.getCell(3).value = row.institution;
    r.getCell(4).value = row.type;
    rateCell(r.getCell(5), row.interestRate);
    r.getCell(6).value = row.period ?? "";
    r.getCell(7).value = formatDate(row.maturityDate);
    moneyCell(r.getCell(8), row.amount.toNumber());
    if (row.monthSubtotal !== undefined) moneyCell(r.getCell(9), row.monthSubtotal.toNumber());
    rowIdx++;
  }

  ws.mergeCells(`B${rowIdx}:G${rowIdx}`);
  ws.getCell(`B${rowIdx}`).value = "Total (Rs.)";
  ws.getCell(`B${rowIdx}`).font = { bold: true };
  moneyCell(ws.getCell(`I${rowIdx}`), report.grandTotal.toNumber(), true);
  rowIdx += 3;

  ws.getRow(rowIdx).getCell(3).value = "Summary";
  ws.getRow(rowIdx).font = { bold: true };
  rowIdx++;

  const sumHdr = ws.getRow(rowIdx);
  sumHdr.getCell(3).value = "Maturities in";
  sumHdr.getCell(4).value = "Fixed Deposits";
  sumHdr.getCell(5).value = "Repos";
  sumHdr.getCell(6).value = "Debentures";
  sumHdr.getCell(7).value = "Total";
  sumHdr.font = { bold: true };
  rowIdx++;

  const sumHdr2 = ws.getRow(rowIdx);
  sumHdr2.getCell(3).value = report.summary.year;
  sumHdr2.getCell(4).value = "(Rs.)";
  sumHdr2.getCell(5).value = "(Rs.)";
  sumHdr2.getCell(6).value = "(Rs.)";
  sumHdr2.getCell(7).value = "(Rs.)";
  rowIdx++;

  for (const m of report.summary.months) {
    const r = ws.getRow(rowIdx);
    r.getCell(3).value = m.monthName;
    if (!m.fixedDeposits.isZero()) moneyCell(r.getCell(4), m.fixedDeposits.toNumber());
    if (!m.repos.isZero()) moneyCell(r.getCell(5), m.repos.toNumber());
    if (!m.debentures.isZero()) moneyCell(r.getCell(6), m.debentures.toNumber());
    moneyCell(r.getCell(7), m.total.toNumber());
    rowIdx++;
  }

  const totRow = ws.getRow(rowIdx);
  totRow.getCell(3).value = "Total";
  totRow.font = { bold: true };
  moneyCell(totRow.getCell(4), report.summary.totals.fixedDeposits.toNumber(), true);
  moneyCell(totRow.getCell(5), report.summary.totals.repos.toNumber(), true);
  moneyCell(totRow.getCell(6), report.summary.totals.debentures.toNumber(), true);
  moneyCell(totRow.getCell(7), report.summary.totals.total.toNumber(), true);
  rowIdx += 4;

  ws.getCell(rowIdx, LAST_COL).value = `Page - ${report.pageNumber}`;
  return wb;
}

/** Serialize report metadata + totals as plain text (for quick inspection). */
export function describeScheduleC3(report: ScheduleC3Report): string {
  const lines = [
    `${report.entity}`,
    `${report.title}`,
    `${report.scheduleLabel}  |  Page ${report.pageNumber}`,
    `Rows: ${report.rows.length}  |  Grand total: ${formatMoney(report.grandTotal)}`,
    "",
    "Summary:",
    `  Fixed Deposits: ${formatMoney(report.summary.totals.fixedDeposits)}`,
    `  Repos:          ${formatMoney(report.summary.totals.repos)}`,
    `  Debentures:     ${formatMoney(report.summary.totals.debentures)}`,
    `  Total:          ${formatMoney(report.summary.totals.total)}`,
  ];
  return lines.join("\n");
}
