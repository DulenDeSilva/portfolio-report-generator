import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { formatDate } from "../shared/dates.js";
import type { ScheduleC3Report } from "./types.js";

const NUM_FMT = "#,##0.00";

export async function renderScheduleC3Excel(
  report: ScheduleC3Report,
  outputPath: string,
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Schedule C3");

  ws.getColumn(1).width = 3;
  ws.getColumn(2).width = 10;
  ws.getColumn(3).width = 22;
  ws.getColumn(4).width = 16;
  ws.getColumn(5).width = 12;
  ws.getColumn(6).width = 12;
  ws.getColumn(7).width = 14;
  ws.getColumn(8).width = 18;
  ws.getColumn(9).width = 18;

  // Schedule marker (top-right).
  ws.getCell("I2").value = report.scheduleLabel;

  // Title block.
  ws.mergeCells("B4:I4");
  ws.getCell("B4").value = report.entity;
  ws.getCell("B4").alignment = { horizontal: "center" };

  ws.mergeCells("B5:I5");
  ws.getCell("B5").value = report.title;
  ws.getCell("B5").alignment = { horizontal: "center" };

  // Column headers (rows 7–8).
  const h1 = ws.getRow(7);
  h1.getCell(2).value = "FILE";
  h1.getCell(3).value = "NAME OF";
  h1.getCell(4).value = "TYPE OF";
  h1.getCell(5).value = "INTEREST";
  h1.getCell(6).value = " PERIOD";
  h1.getCell(7).value = "MATURITY";
  h1.getCell(8).value = "      AMOUNT";
  h1.getCell(9).value = "TOTAL";
  h1.font = { bold: true };

  const h2 = ws.getRow(8);
  h2.getCell(2).value = "NO";
  h2.getCell(3).value = "INSTITUTION";
  h2.getCell(4).value = "INVESTMENT";
  h2.getCell(5).value = "RATE (%)";
  h2.getCell(7).value = "DATE";
  h2.getCell(8).value = "         (Rs.)";
  h2.getCell(9).value = "AMOUNT (Rs.)";
  h2.font = { bold: true };

  let rowIdx = 9;
  for (const row of report.rows) {
    const r = ws.getRow(rowIdx);
    r.getCell(2).value = Number(row.fileNo) || row.fileNo;
    r.getCell(3).value = row.institution;
    r.getCell(4).value = row.type;
    if (row.interestRate !== undefined) r.getCell(5).value = row.interestRate;
    r.getCell(6).value = row.period ?? "";
    r.getCell(7).value = formatDate(row.maturityDate);
    const amt = r.getCell(8);
    amt.value = row.amount.toNumber();
    amt.numFmt = NUM_FMT;
    if (row.monthSubtotal !== undefined) {
      const sub = r.getCell(9);
      sub.value = row.monthSubtotal.toNumber();
      sub.numFmt = NUM_FMT;
    }
    rowIdx++;
  }

  // Grand total row.
  ws.mergeCells(`B${rowIdx}:H${rowIdx}`);
  ws.getCell(`B${rowIdx}`).value = "Total (Rs.)";
  ws.getCell(`B${rowIdx}`).font = { bold: true };
  const totalCell = ws.getCell(`I${rowIdx}`);
  totalCell.value = report.grandTotal.toNumber();
  totalCell.numFmt = NUM_FMT;
  totalCell.font = { bold: true };
  rowIdx += 3;

  // Summary cross-tab.
  const sumTitle = ws.getRow(rowIdx);
  sumTitle.getCell(3).value = "Summary";
  sumTitle.font = { bold: true };
  rowIdx++;

  const sumHdr = ws.getRow(rowIdx);
  sumHdr.getCell(3).value = "Maturities in ";
  sumHdr.getCell(4).value = "Fixed Deposits";
  sumHdr.getCell(5).value = "Repos";
  sumHdr.getCell(6).value = "Debentures";
  sumHdr.getCell(7).value = " Total ";
  sumHdr.font = { bold: true };
  rowIdx++;

  const sumHdr2 = ws.getRow(rowIdx);
  sumHdr2.getCell(3).value = report.summary.year;
  sumHdr2.getCell(4).value = "(Rs.)";
  sumHdr2.getCell(5).value = "(Rs.)";
  sumHdr2.getCell(6).value = "(Rs.)";
  sumHdr2.getCell(7).value = " (Rs.) ";
  rowIdx++;

  for (const m of report.summary.months) {
    const r = ws.getRow(rowIdx);
    r.getCell(3).value = m.monthName;
    if (!m.fixedDeposits.isZero()) {
      const c = r.getCell(4);
      c.value = m.fixedDeposits.toNumber();
      c.numFmt = NUM_FMT;
    }
    if (!m.repos.isZero()) {
      const c = r.getCell(5);
      c.value = m.repos.toNumber();
      c.numFmt = NUM_FMT;
    }
    if (!m.debentures.isZero()) {
      const c = r.getCell(6);
      c.value = m.debentures.toNumber();
      c.numFmt = NUM_FMT;
    }
    const t = r.getCell(7);
    t.value = m.total.toNumber();
    t.numFmt = NUM_FMT;
    rowIdx++;
  }

  const totRow = ws.getRow(rowIdx);
  totRow.getCell(3).value = "Total";
  totRow.font = { bold: true };
  totRow.getCell(4).value = report.summary.totals.fixedDeposits.toNumber();
  totRow.getCell(4).numFmt = NUM_FMT;
  totRow.getCell(5).value = report.summary.totals.repos.toNumber();
  totRow.getCell(5).numFmt = NUM_FMT;
  totRow.getCell(6).value = report.summary.totals.debentures.toNumber();
  totRow.getCell(6).numFmt = NUM_FMT;
  totRow.getCell(7).value = report.summary.totals.total.toNumber();
  totRow.getCell(7).numFmt = NUM_FMT;
  rowIdx += 8;

  ws.getCell(`I${rowIdx}`).value = `Page - ${report.pageNumber}`;

  await wb.xlsx.writeFile(outputPath);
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
