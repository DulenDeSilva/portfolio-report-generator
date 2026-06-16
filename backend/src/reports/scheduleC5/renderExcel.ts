import ExcelJS from "exceljs";
import type { ScheduleC5Report } from "./types.js";
import { PAGE_SETUP, embedChart, moneyCell, pctCell, writeTitleBlock } from "../shared/excelStyle.js";
import { pieChartPng } from "../shared/chartImage.js";

export async function renderScheduleC5ExcelBuffer(report: ScheduleC5Report): Promise<Buffer> {
  return Buffer.from((await buildWorkbook(report).xlsx.writeBuffer()) as ArrayBuffer);
}

export async function renderScheduleC5Excel(
  report: ScheduleC5Report,
  outputPath: string,
): Promise<void> {
  await buildWorkbook(report).xlsx.writeFile(outputPath);
}

function buildWorkbook(report: ScheduleC5Report): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Schedule C5", { pageSetup: PAGE_SETUP });
  ws.getColumn(2).width = 10;
  ws.getColumn(3).width = 10;
  ws.getColumn(4).width = 28;
  ws.getColumn(5).width = 18;
  ws.getColumn(6).width = 14;

  let r = writeTitleBlock(ws, report.entity, report.title, 6, {
    scheduleLabel: report.scheduleLabel,
  });
  r++;
  ws.getRow(r).getCell(2).value = report.priorRatingLabel;
  ws.getRow(r).getCell(3).value = report.currentRatingLabel;
  ws.getRow(r).getCell(4).value = "Institution";
  ws.getRow(r).getCell(5).value = "Amount";
  ws.getRow(r).getCell(6).value = "% of Total FDs";
  ws.getRow(r).font = { bold: true };
  r++;

  for (const row of report.rows) {
    const rr = ws.getRow(r);
    rr.getCell(2).value = row.priorRating ?? "";
    rr.getCell(3).value = row.currentRating ?? "";
    rr.getCell(4).value = row.institution;
    moneyCell(rr.getCell(5), row.amount.toNumber());
    pctCell(rr.getCell(6), row.share);
    r++;
  }
  const total = ws.getRow(r);
  total.getCell(4).value = "Grand Total";
  total.font = { bold: true };
  moneyCell(total.getCell(5), report.grandTotal.toNumber(), true);
  pctCell(total.getCell(6), 1);
  r += 1;

  const png = pieChartPng(
    report.rows.map((row) => ({ label: row.institution, value: row.amount.toNumber() })),
    { title: "Fixed Deposits by Institution" },
  );
  embedChart(wb, ws, png, 1, r);

  ws.getCell(r + 14, 6).value = `Page - ${report.pageNumber}`;
  return wb;
}
