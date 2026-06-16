import ExcelJS from "exceljs";
import type { ScheduleHReport } from "./types.js";
import { PAGE_SETUP, embedChart, moneyCell, pctCell, writeTitleBlock } from "../shared/excelStyle.js";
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

function buildWorkbook(report: ScheduleHReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Schedule H", { pageSetup: PAGE_SETUP });
  ws.getColumn(3).width = 32;
  ws.getColumn(6).width = 18;
  ws.getColumn(8).width = 18;
  ws.getColumn(9).width = 10;
  ws.getColumn(10).width = 10;

  let r = writeTitleBlock(ws, report.entity, report.title, 10, {
    scheduleLabel: report.scheduleLabel,
  });
  ws.getRow(r).getCell(8).value = "Rs.";
  ws.getRow(r).getCell(9).value = "%";
  ws.getRow(r).getCell(10).value = "%";
  ws.getRow(r).font = { bold: true };
  r++;

  r = block(ws, r, "Investments in Government Institutions", [
    { label: "Treasury Bonds", amount: report.government.treasuryBonds },
    ...report.government.fixedDeposits.map((x) => ({ label: x.institution, amount: x.amount, indent: true, group: "Fixed Deposits" })),
    ...report.government.repos.map((x) => ({ label: x.institution, amount: x.amount, indent: true, group: "Repo" })),
  ], report.government.subtotal, report.government.pctPortfolio, report.government.pctInvestments);

  r = blockTitle(ws, r, report.commercialFixedDeposits.title);
  for (const row of report.commercialFixedDeposits.rows) {
    r = amountRow(ws, r, row.institution, row.amount, true);
  }
  r = blockTotal(ws, r, report.commercialFixedDeposits.subtotal, report.commercialFixedDeposits.pctPortfolio, report.commercialFixedDeposits.pctInvestments);

  r = blockTitle(ws, r, report.commercialRepos.title);
  for (const row of report.commercialRepos.rows) r = amountRow(ws, r, row.institution, row.amount, true);
  r = blockTotal(ws, r, report.commercialRepos.subtotal, report.commercialRepos.pctPortfolio, report.commercialRepos.pctInvestments);

  r = blockTitle(ws, r, report.commercialDebentures.title);
  for (const row of report.commercialDebentures.rows) r = amountRow(ws, r, row.institution, row.amount, true);
  r = blockTotal(ws, r, report.commercialDebentures.subtotal, report.commercialDebentures.pctPortfolio, report.commercialDebentures.pctInvestments);

  r = summary(ws, r, "Savings A/C - DFCC Bank (Money Market A/C)", report.savings.amount, report.savings.pctPortfolio, report.savings.pctInvestments);
  r = summary(ws, r, "Total Investments", report.totalInvestments, undefined, 1, true);
  r = summary(ws, r, "Loans to Members", report.loans.amount, report.loans.pctPortfolio);
  r = summary(ws, r, "Total Portfolio", report.totalPortfolio, 1, undefined, true);
  r += 1;

  const png = pieChartPng(
    report.chart.map((c) => ({ label: c.label, value: c.amount.toNumber() })),
    { title: "Portfolio composition", width: 460 },
  );
  embedChart(wb, ws, png, 1, r);

  ws.getCell(r + 15, 10).value = `Page - ${report.pageNumber}`;
  return wb;
}

type Line = { label: string; amount: import("../../core/money.js").Money; indent?: boolean; group?: string };

function block(
  ws: ExcelJS.Worksheet,
  r: number,
  title: string,
  lines: Line[],
  subtotal: import("../../core/money.js").Money,
  pctPort: number,
  pctInv: number,
): number {
  r = blockTitle(ws, r, title);
  let lastGroup = "";
  for (const line of lines) {
    if (line.group && line.group !== lastGroup) {
      ws.getRow(r).getCell(3).value = line.group;
      ws.getRow(r).font = { bold: true };
      r++;
      lastGroup = line.group;
    }
    r = amountRow(ws, r, line.label, line.amount, !!line.indent);
  }
  return blockTotal(ws, r, subtotal, pctPort, pctInv);
}

function blockTitle(ws: ExcelJS.Worksheet, r: number, title: string): number {
  ws.getRow(r).getCell(2).value = title;
  ws.getRow(r).font = { bold: true };
  return r + 1;
}

function amountRow(
  ws: ExcelJS.Worksheet,
  r: number,
  label: string,
  amount: import("../../core/money.js").Money,
  indent: boolean,
): number {
  const row = ws.getRow(r);
  row.getCell(indent ? 4 : 3).value = label;
  moneyCell(row.getCell(6), amount.toNumber());
  return r + 1;
}

function blockTotal(
  ws: ExcelJS.Worksheet,
  r: number,
  amount: import("../../core/money.js").Money,
  pctPort: number,
  pctInv: number,
): number {
  const row = ws.getRow(r);
  moneyCell(row.getCell(8), amount.toNumber(), true);
  pctCell(row.getCell(9), pctPort);
  pctCell(row.getCell(10), pctInv);
  return r + 1;
}

function summary(
  ws: ExcelJS.Worksheet,
  r: number,
  label: string,
  amount: import("../../core/money.js").Money,
  pctPort?: number,
  pctInv?: number,
  bold = false,
): number {
  const row = ws.getRow(r);
  row.getCell(2).value = label;
  if (bold) row.font = { bold: true };
  moneyCell(row.getCell(8), amount.toNumber(), bold);
  if (pctPort !== undefined) pctCell(row.getCell(9), pctPort);
  if (pctInv !== undefined) pctCell(row.getCell(10), pctInv);
  return r + 1;
}
