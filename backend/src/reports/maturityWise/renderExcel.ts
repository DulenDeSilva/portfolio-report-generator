import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { formatDate } from "../shared/dates.js";
import {
  BLUE,
  PAGE_SETUP,
  THIN,
  moneyCell,
  rateCell,
  writeTitleBlock,
} from "../shared/excelStyle.js";
import { FOOTER_LABELS } from "../shared/formatting.js";
import type { MaturityWiseReport } from "./types.js";

const LAST_COL = 10;

export async function renderMaturityWiseExcel(
  report: MaturityWiseReport,
  outputPath: string,
): Promise<void> {
  const wb = buildMaturityWiseWorkbook(report);
  await wb.xlsx.writeFile(outputPath);
}

export async function renderMaturityWiseExcelBuffer(
  report: MaturityWiseReport,
): Promise<Buffer> {
  const wb = buildMaturityWiseWorkbook(report);
  const data = await wb.xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

export function buildMaturityWiseWorkbook(report: MaturityWiseReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Maturity Date wise", { pageSetup: PAGE_SETUP });

  ws.getColumn(1).width = 8;
  ws.getColumn(2).width = 22;
  ws.getColumn(3).width = 14;
  ws.getColumn(4).width = 18;
  ws.getColumn(5).width = 10;
  ws.getColumn(6).width = 12;
  ws.getColumn(7).width = 13;
  ws.getColumn(8).width = 13;
  ws.getColumn(9).width = 8;
  ws.getColumn(10).width = 20;

  const headerRow = writeTitleBlock(ws, report.entity, report.title, LAST_COL, {
    subtitle: report.subtitle,
    scheduleLabel: report.scheduleLabel,
  });

  const hr1 = ws.getRow(headerRow);
  const hr2 = ws.getRow(headerRow + 1);
  const headers1 = ["FILE", "NAME OF", "TYPE OF", "AMOUNT", "INT.", "PERIOD", "START", "MATURITY", "", ""];
  const headers2 = ["NO", "INSTITUTION", "INVESTMENT", "(Rs)", "RATE (%)", "", "DATE", "DATE", "YEAR", "SUBTOTAL (Rs)"];
  headers1.forEach((h, i) => (hr1.getCell(i + 1).value = h));
  headers2.forEach((h, i) => (hr2.getCell(i + 1).value = h));
  hr1.font = { bold: true };
  hr2.font = { bold: true };
  for (let c = 1; c <= 8; c++) {
    hr1.getCell(c).border = { top: THIN, left: THIN, right: THIN };
    hr2.getCell(c).border = { bottom: THIN, left: THIN, right: THIN };
  }

  let r = headerRow + 2;
  for (const group of report.groups) {
    const groupStart = r;
    for (const row of group.rows) {
      const rr = ws.getRow(r);
      rr.getCell(1).value = Number(row.fileNo) || row.fileNo;
      rr.getCell(2).value = row.institution;
      rr.getCell(3).value = row.type;
      moneyCell(rr.getCell(4), row.amount.toNumber());
      rateCell(rr.getCell(5), row.interestRate);
      rr.getCell(6).value = row.period ?? "";
      if (row.startDate) rr.getCell(7).value = formatDate(row.startDate);
      rr.getCell(8).value = formatDate(row.maturityDate);
      r++;
    }
    const groupEnd = r - 1;

    if (groupEnd >= groupStart) {
      ws.mergeCells(groupStart, 9, groupEnd, 9);
      ws.mergeCells(groupStart, 10, groupEnd, 10);
    }
    const yearCell = ws.getCell(groupStart, 9);
    yearCell.value = group.year;
    yearCell.alignment = { vertical: "middle", horizontal: "center" };
    yearCell.font = { bold: true };

    const subCell = ws.getCell(groupStart, 10);
    moneyCell(subCell, group.subtotal.toNumber(), true);

    for (let c = 1; c <= 10; c++) {
      ws.getCell(groupEnd, c).border = { bottom: { style: "thin", color: { argb: BLUE } } };
    }
  }

  r += 1;
  writeFooterRow(ws, r++, FOOTER_LABELS.subtotal, report.footer.subtotal, true);
  if (report.footer.savings) writeFooterRow(ws, r++, FOOTER_LABELS.savings, report.footer.savings, false);
  if (report.footer.loans) writeFooterRow(ws, r++, FOOTER_LABELS.loans, report.footer.loans, false);
  if (report.footer.totalPortfolio) {
    writeFooterRow(ws, r++, FOOTER_LABELS.totalPortfolio, report.footer.totalPortfolio, true);
  }

  if (report.couponNotes.length > 0) {
    r += 2;
    ws.getCell(r++, 2).value = "Note :- All Treasury Bond Coupon Rates will be";
    for (const note of report.couponNotes) {
      const rate = note.rate !== undefined ? `  @ ${note.rate}` : "";
      ws.getCell(r++, 3).value = `${note.fromText} to ${note.toText}${rate}`;
    }
  }

  ws.getCell(r + 1, LAST_COL).value = `Page - ${report.pageNumber}`;
  return wb;
}

function writeFooterRow(
  ws: ExcelJS.Worksheet,
  rowIdx: number,
  label: string,
  amount: import("../../core/money.js").Money,
  bold: boolean,
): void {
  const row = ws.getRow(rowIdx);
  row.getCell(2).value = label;
  moneyCell(row.getCell(4), amount.toNumber(), bold);
  if (bold) row.getCell(2).font = { bold: true };
}

export function describeMaturityWise(report: MaturityWiseReport): string {
  const lines = [
    report.entity,
    report.title,
    report.subtitle,
    `${report.scheduleLabel}  |  Page ${report.pageNumber}`,
    "",
    "Year subtotals:",
  ];
  for (const g of report.groups) {
    lines.push(`  ${g.year}: ${formatMoney(g.subtotal).padStart(22)}  (${g.rows.length} holdings)`);
  }
  lines.push("");
  lines.push(`  Subtotal (Total Investments): ${formatMoney(report.footer.subtotal)}`);
  if (report.footer.savings) lines.push(`  ${FOOTER_LABELS.savings}:      ${formatMoney(report.footer.savings)}`);
  if (report.footer.loans) lines.push(`  ${FOOTER_LABELS.loans}:             ${formatMoney(report.footer.loans)}`);
  if (report.footer.totalPortfolio) {
    lines.push(`  ${FOOTER_LABELS.totalPortfolio}:              ${formatMoney(report.footer.totalPortfolio)}`);
  }
  return lines.join("\n");
}
