import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { PAGE_SETUP, writeTitleBlock } from "../shared/excelStyle.js";
import { writePortfolioSummaryExcel } from "../shared/renderPortfolioSummary.js";
import type { PortfolioShareReport } from "./types.js";

export async function renderPortfolioShareExcelBuffer(report: PortfolioShareReport): Promise<Buffer> {
  const data = await buildWorkbook(report).xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

export async function renderPortfolioShareExcel(
  report: PortfolioShareReport,
  outputPath: string,
): Promise<void> {
  await buildWorkbook(report).xlsx.writeFile(outputPath);
}

function buildWorkbook(report: PortfolioShareReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Portfolio Share", { pageSetup: PAGE_SETUP });
  const lastCol = 4;

  ws.getColumn(2).width = 28;
  ws.getColumn(3).width = 20;
  ws.getColumn(4).width = 18;

  const headerRow = writeTitleBlock(ws, report.entity, report.title, lastCol, {
    scheduleLabel: report.scheduleLabel,
  });

  writePortfolioSummaryExcel(wb, ws, headerRow, report.breakdown, report.asAtLabel, report.chartColors);
  return wb;
}

export function describePortfolioShare(report: PortfolioShareReport): string {
  return [
    report.entity,
    report.title,
    report.scheduleLabel ?? "",
    `Total portfolio: ${formatMoney(report.breakdown.total)}`,
  ].join("\n");
}
