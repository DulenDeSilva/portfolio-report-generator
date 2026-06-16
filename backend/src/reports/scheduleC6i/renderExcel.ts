import ExcelJS from "exceljs";
import { formatDate } from "../shared/dates.js";
import type { ScheduleC6iReport } from "./types.js";
import { BLUE, PAGE_SETUP, embedChart, moneyCell, writeTitleBlock } from "../shared/excelStyle.js";
import { barChartPng } from "../shared/chartImage.js";

export async function renderScheduleC6iExcelBuffer(report: ScheduleC6iReport): Promise<Buffer> {
  return Buffer.from((await buildWorkbook(report).xlsx.writeBuffer()) as ArrayBuffer);
}

export async function renderScheduleC6iExcel(
  report: ScheduleC6iReport,
  outputPath: string,
): Promise<void> {
  await buildWorkbook(report).xlsx.writeFile(outputPath);
}

function buildWorkbook(report: ScheduleC6iReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Schedule C6i", { pageSetup: PAGE_SETUP });
  ws.getColumn(2).width = 8;
  ws.getColumn(3).width = 20;
  ws.getColumn(4).width = 12;
  ws.getColumn(5).width = 10;
  ws.getColumn(6).width = 12;
  ws.getColumn(7).width = 16;
  ws.getColumn(8).width = 16;

  let r = writeTitleBlock(ws, report.entity, report.title, 8, {
    scheduleLabel: report.scheduleLabel,
  });
  const hr = ws.getRow(r);
  ["File No.", "Name of Institution", "Interest Rate %", "Period", "Maturity Date", "Amount (Rs.)", "Total (Rs.)"].forEach(
    (h, i) => (hr.getCell(i + 2).value = h),
  );
  hr.font = { bold: true };
  r++;

  for (const group of report.groups) {
    const start = r;
    for (const row of group.rows) {
      const rr = ws.getRow(r);
      rr.getCell(2).value = Number(row.fileNo) || row.fileNo;
      rr.getCell(3).value = row.institution;
      if (row.interestRate !== undefined) rr.getCell(4).value = row.interestRate;
      rr.getCell(5).value = row.period ?? "";
      rr.getCell(6).value = formatDate(row.maturityDate);
      moneyCell(rr.getCell(7), row.amount.toNumber());
      r++;
    }
    const end = r - 1;
    if (end >= start) ws.mergeCells(start, 8, end, 8);
    moneyCell(ws.getCell(start, 8), group.subtotal.toNumber(), true);
    ws.getCell(start, 8).alignment = { vertical: "middle", horizontal: "right" };
    for (let c = 2; c <= 8; c++) {
      ws.getCell(end, c).border = { bottom: { style: "thin", color: { argb: BLUE } } };
    }
  }

  const total = ws.getRow(r);
  total.getCell(2).value = "Total";
  total.font = { bold: true };
  moneyCell(total.getCell(8), report.grandTotal.toNumber(), true);
  r += 3;

  ws.getRow(r).getCell(2).value = "Year";
  ws.getRow(r).getCell(3).value = "Amount";
  ws.getRow(r).font = { bold: true };
  r++;
  for (const c of report.chart) {
    ws.getRow(r).getCell(2).value = c.year;
    moneyCell(ws.getRow(r).getCell(3), c.amount.toNumber());
    r++;
  }
  moneyCell(ws.getRow(r).getCell(3), report.grandTotal.toNumber(), true);
  r += 2;

  const png = barChartPng(
    report.chart.map((c) => ({ label: String(c.year), value: c.amount.toNumber() })),
    { title: "Debenture Maturities by Year" },
  );
  embedChart(wb, ws, png, 1, r);

  ws.getCell(r + 15, 8).value = `Page - ${report.pageNumber}`;
  return wb;
}
