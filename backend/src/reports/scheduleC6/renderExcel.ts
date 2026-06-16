import ExcelJS from "exceljs";
import type { ScheduleC6Report } from "./types.js";
import { PAGE_SETUP, embedChart, moneyCell, pctCell, writeTitleBlock } from "../shared/excelStyle.js";
import { pieChartPng } from "../shared/chartImage.js";

export async function renderScheduleC6ExcelBuffer(report: ScheduleC6Report): Promise<Buffer> {
  return Buffer.from((await buildWorkbook(report).xlsx.writeBuffer()) as ArrayBuffer);
}

export async function renderScheduleC6Excel(
  report: ScheduleC6Report,
  outputPath: string,
): Promise<void> {
  await buildWorkbook(report).xlsx.writeFile(outputPath);
}

function buildWorkbook(report: ScheduleC6Report): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Schedule C6", { pageSetup: PAGE_SETUP });
  ws.getColumn(2).width = 28;
  ws.getColumn(3).width = 18;
  ws.getColumn(4).width = 16;

  let r = writeTitleBlock(ws, report.entity, report.title, 4, {
    scheduleLabel: report.scheduleLabel,
  });
  r++;
  ws.getRow(r).getCell(2).value = "Institution";
  ws.getRow(r).getCell(3).value = "Amount";
  ws.getRow(r).getCell(4).value = "% of total Debentures";
  ws.getRow(r).font = { bold: true };
  r++;

  for (const row of report.rows) {
    const rr = ws.getRow(r);
    rr.getCell(2).value = row.institution;
    moneyCell(rr.getCell(3), row.amount.toNumber());
    pctCell(rr.getCell(4), row.share);
    r++;
  }
  const total = ws.getRow(r);
  total.getCell(2).value = "Grand Total";
  total.font = { bold: true };
  moneyCell(total.getCell(3), report.grandTotal.toNumber(), true);
  pctCell(total.getCell(4), 1);
  r += 1;

  const png = pieChartPng(
    report.rows.map((row) => ({ label: row.institution, value: row.amount.toNumber() })),
    { title: "Debentures by Institution" },
  );
  embedChart(wb, ws, png, 1, r);

  ws.getCell(r + 14, 4).value = `Page - ${report.pageNumber}`;
  return wb;
}
