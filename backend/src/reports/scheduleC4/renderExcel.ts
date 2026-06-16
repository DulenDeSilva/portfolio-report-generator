import ExcelJS from "exceljs";
import type { ScheduleC4Report } from "./types.js";
import { BLUE, PAGE_SETUP, moneyCell, writeTitleBlock } from "../shared/excelStyle.js";

export async function renderScheduleC4ExcelBuffer(report: ScheduleC4Report): Promise<Buffer> {
  const wb = buildWorkbook(report);
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

export async function renderScheduleC4Excel(
  report: ScheduleC4Report,
  outputPath: string,
): Promise<void> {
  await buildWorkbook(report).xlsx.writeFile(outputPath);
}

function buildWorkbook(report: ScheduleC4Report): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Schedule C4", { pageSetup: PAGE_SETUP });
  ws.getColumn(3).width = 16;
  ws.getColumn(5).width = 22;

  let r = writeTitleBlock(ws, report.entity, report.title, 5, {
    scheduleLabel: report.scheduleLabel,
  });
  r += 1;
  ws.getRow(r).getCell(3).value = "Maturing in";
  ws.getRow(r).getCell(5).value = "Total Maturity (Rs.)";
  ws.getRow(r).font = { bold: true };
  r++;

  for (const row of report.years) {
    ws.getRow(r).getCell(3).value = row.year;
    moneyCell(ws.getRow(r).getCell(5), row.amount.toNumber());
    r++;
  }
  ws.getRow(r).getCell(3).value = "Total";
  ws.getRow(r).font = { bold: true };
  moneyCell(ws.getRow(r).getCell(5), report.totalInvestments.toNumber(), true);
  for (let c = 3; c <= 5; c++) ws.getRow(r).getCell(c).border = { bottom: { style: "thin", color: { argb: BLUE } } };
  r++;

  if (report.savings) {
    ws.getRow(r).getCell(3).value = "Savings A/C";
    moneyCell(ws.getRow(r).getCell(5), report.savings.toNumber());
    r++;
  }
  if (report.loans) {
    ws.getRow(r).getCell(3).value = "Loans to Members at 10%";
    moneyCell(ws.getRow(r).getCell(5), report.loans.toNumber());
    r++;
  }
  ws.getRow(r).getCell(3).value = "Total Investments";
  ws.getRow(r).font = { bold: true };
  moneyCell(ws.getRow(r).getCell(5), report.totalPortfolio.toNumber(), true);
  r += 3;

  ws.getRow(r).getCell(3).value = "Loans to Members";
  ws.getRow(r).font = { bold: true };
  r++;
  ws.getRow(r).getCell(3).value = report.loansComparison.currentLabel;
  moneyCell(ws.getRow(r).getCell(5), report.loansComparison.current.toNumber());
  r++;
  if (report.loansComparison.prior) {
    ws.getRow(r).getCell(3).value = report.loansComparison.priorLabel;
    moneyCell(ws.getRow(r).getCell(5), report.loansComparison.prior.toNumber());
    r++;
  }
  if (report.loansComparison.increase) {
    ws.getRow(r).getCell(3).value = "Increase";
    moneyCell(ws.getRow(r).getCell(5), report.loansComparison.increase.toNumber(), true);
    r++;
  }

  ws.getCell(r + 2, 5).value = `Page - ${report.pageNumber}`;
  return wb;
}
