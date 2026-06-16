import ExcelJS from "exceljs";
import type { Money } from "../../core/money.js";
import type { ScheduleHReport } from "./types.js";
import { PAGE_SETUP, embedChart, pctCell, wholeCell, writeTitleBlock } from "../shared/excelStyle.js";
import { pieChartPng } from "../shared/chartImage.js";

export async function renderScheduleHExcelBuffer(report: ScheduleHReport): Promise<Buffer> {
  return Buffer.from((await buildWorkbook(report).xlsx.writeBuffer()) as ArrayBuffer);
}

export async function renderScheduleHExcel(
  report: ScheduleHReport,
  outputPath: string,
): Promise<void> {
  await buildWorkbook(report).xlsx.writeFile(outputPath);
}

// Column map: B/C/D label, E "=", F amount, H subtotal, I %port, J %inv, L note.
const C_EQ = 5;
const C_AMT = 6;
const C_SUB = 8;
const C_PORT = 9;
const C_INV = 10;

function buildWorkbook(report: ScheduleHReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Schedule H", { pageSetup: PAGE_SETUP });
  ws.getColumn(2).width = 4;
  ws.getColumn(3).width = 22;
  ws.getColumn(4).width = 18;
  ws.getColumn(5).width = 3;
  ws.getColumn(6).width = 16;
  ws.getColumn(8).width = 16;
  ws.getColumn(9).width = 9;
  ws.getColumn(10).width = 9;
  ws.getColumn(12).width = 12;

  let r = writeTitleBlock(ws, report.entity, report.title, 10, {
    scheduleLabel: report.scheduleLabel,
  });
  ws.getRow(r).getCell(C_SUB).value = "Rs.";
  ws.getRow(r).getCell(C_PORT).value = "%";
  ws.getRow(r).getCell(C_INV).value = "%";
  ws.getRow(r).font = { bold: true, italic: true };
  ws.getRow(r).getCell(C_SUB).alignment = { horizontal: "right" };
  r++;

  // Government Institutions.
  blockTitle(ws, r, "Investments in Government Institutions");
  const govTop = r;
  r++;
  r = amountRow(ws, r, "Treasury Bonds", report.government.treasuryBonds, 3);
  if (report.government.fixedDeposits.length) {
    subLabel(ws, r++, "Fixed Deposits", 3);
    for (const x of report.government.fixedDeposits) r = amountRow(ws, r, x.institution, x.amount, 4);
  }
  if (report.government.repos.length) {
    subLabel(ws, r++, "Repo", 3);
    for (const x of report.government.repos) r = amountRow(ws, r, x.institution, x.amount, 4);
  }
  r = blockTotal(ws, r, report.government.subtotal, report.government.pctPortfolio, report.government.pctInvestments);
  // Minimum-limit annotation aligned to the government subtotal row.
  const govSubRow = r - 1;
  ws.getCell(govSubRow, 12).value = `Min. limit (Govt. Regulations): ${pct(report.minimumGovtLimit)}`;
  ws.getCell(govSubRow, 12).font = { bold: true, size: 9, color: { argb: "FF555555" } };

  // Commercial blocks.
  for (const block of [report.commercialFixedDeposits, report.commercialRepos, report.commercialDebentures]) {
    blockTitle(ws, r++, block.title);
    for (const row of block.rows) r = amountRow(ws, r, row.institution, row.amount, 3);
    r = blockTotal(ws, r, block.subtotal, block.pctPortfolio, block.pctInvestments);
  }

  // Closing summary rows.
  r = summaryRow(ws, r, "Savings A/C - DFCC Bank (Money Market A/C)", report.savings.amount, {
    pctPort: report.savings.pctPortfolio,
    pctInv: report.savings.pctInvestments,
  });
  r = summaryRow(ws, r, "Total Investments", report.totalInvestments, { pctInv: 1, bold: true });
  r = summaryRow(ws, r, "Loans to Members", report.loans.amount, { pctPort: report.loans.pctPortfolio });
  r = summaryRow(ws, r, "Total Portfolio", report.totalPortfolio, { pctPort: 1, bold: true });
  r += 2;

  // "Investments as a % of Total Portfolio" summary table.
  ws.getCell(r, 2).value = "Investments as a % of Total Portfolio";
  ws.getCell(r, 2).font = { bold: true, italic: true, underline: true };
  r++;
  ws.getCell(r, 6).value = "Rs.";
  ws.getCell(r, 8).value = "Percentage";
  ws.getRow(r).font = { bold: true, italic: true };
  ws.getCell(r, 6).alignment = { horizontal: "right" };
  ws.getCell(r, 8).alignment = { horizontal: "right" };
  r++;
  for (const row of report.summary) {
    ws.getCell(r, 2).value = row.label;
    ws.getCell(r, 2).font = { bold: true, italic: true };
    wholeCell(ws.getCell(r, 6), row.amount.toNumber(), { italic: true });
    pctCell(ws.getCell(r, 8), row.share);
    ws.getCell(r, 8).font = { italic: true };
    r++;
  }
  ws.getCell(r, 2).value = "Grand Total";
  ws.getCell(r, 2).font = { bold: true, italic: true };
  wholeCell(ws.getCell(r, 6), report.totalPortfolio.toNumber(), { bold: true, italic: true });
  pctCell(ws.getCell(r, 8), 1);
  ws.getCell(r, 8).font = { bold: true, italic: true };
  r += 2;

  const png = pieChartPng(
    report.summary.map((s) => ({ label: s.label, value: s.amount.toNumber() })),
    { title: "Investments as a % of Total Portfolio", width: 460 },
  );
  embedChart(wb, ws, png, 1, r);

  ws.getCell(r + 15, 10).value = `Page - ${report.pageNumber}`;
  return wb;
}

function blockTitle(ws: ExcelJS.Worksheet, r: number, title: string): void {
  ws.getCell(r, 2).value = title;
  ws.getCell(r, 2).font = { bold: true };
}

function subLabel(ws: ExcelJS.Worksheet, r: number, title: string, col: number): void {
  ws.getCell(r, col).value = title;
  ws.getCell(r, col).font = { bold: true };
}

function amountRow(ws: ExcelJS.Worksheet, r: number, label: string, amount: Money, col: number): number {
  ws.getCell(r, col).value = label;
  ws.getCell(r, C_EQ).value = "=";
  wholeCell(ws.getCell(r, C_AMT), amount.toNumber(), { italic: true });
  return r + 1;
}

function blockTotal(ws: ExcelJS.Worksheet, r: number, amount: Money, pctPort: number, pctInv: number): number {
  wholeCell(ws.getCell(r, C_SUB), amount.toNumber(), { bold: true });
  ws.getCell(r, C_SUB).border = { top: { style: "thin" } };
  pctCell(ws.getCell(r, C_PORT), pctPort);
  pctCell(ws.getCell(r, C_INV), pctInv);
  return r + 1;
}

function summaryRow(
  ws: ExcelJS.Worksheet,
  r: number,
  label: string,
  amount: Money,
  opts: { pctPort?: number; pctInv?: number; bold?: boolean } = {},
): number {
  ws.getCell(r, 2).value = label;
  if (opts.bold) ws.getCell(r, 2).font = { bold: true };
  ws.getCell(r, C_EQ).value = "=";
  wholeCell(ws.getCell(r, C_SUB), amount.toNumber(), { bold: opts.bold });
  if (opts.bold) ws.getCell(r, C_SUB).border = { top: { style: "thin" } };
  if (opts.pctPort !== undefined) pctCell(ws.getCell(r, C_PORT), opts.pctPort);
  if (opts.pctInv !== undefined) pctCell(ws.getCell(r, C_INV), opts.pctInv);
  return r + 1;
}

function pct(share: number): string {
  return `${(share * 100).toFixed(share * 100 % 1 === 0 ? 0 : 2)}%`;
}
