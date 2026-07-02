import ExcelJS from "exceljs";
import { formatMoney } from "../../core/money.js";
import { maturityMonthBarChartPng } from "../shared/chartImage.js";
import {
  PAGE_SETUP,
  THIN,
  embedChart,
  wholeCell,
  wholeFormulaCell,
  writeTitleBlock,
} from "../shared/excelStyle.js";
import { monthSummaryColumnHeader } from "./labels.js";
import type { MonthMaturitySummaryReport } from "./types.js";

const TABLE_BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const DOUBLE_BOTTOM = { bottom: { style: "double" as const } };

export async function renderMonthMaturitySummaryExcel(
  report: MonthMaturitySummaryReport,
  outputPath: string,
): Promise<void> {
  await buildWorkbook(report).xlsx.writeFile(outputPath);
}

export async function renderMonthMaturitySummaryExcelBuffer(
  report: MonthMaturitySummaryReport,
): Promise<Buffer> {
  const data = await buildWorkbook(report).xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

function buildWorkbook(report: MonthMaturitySummaryReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Month wise", { pageSetup: PAGE_SETUP });
  const summary = report.summary;
  const firstCol = 2;
  const typeStartCol = firstCol + 1;
  const lastCol = typeStartCol + summary.types.length;
  const typeEndCol = lastCol - 1;

  ws.getColumn(firstCol).width = 14;
  for (let c = typeStartCol; c <= lastCol; c++) ws.getColumn(c).width = 18;

  const headerRow = writeTitleBlock(ws, report.entity, report.title, lastCol, {
    scheduleLabel: report.scheduleLabel,
  });

  let rowIdx = headerRow;
  const h = ws.getRow(rowIdx);
  h.height = 20;
  h.getCell(firstCol).value = "Maturing in";
  let c = typeStartCol;
  for (const t of summary.types) {
    h.getCell(c).value = monthSummaryColumnHeader(t.label);
    c++;
  }
  h.getCell(lastCol).value = "Total Rs.";
  for (let col = firstCol; col <= lastCol; col++) styleHeader(h.getCell(col));
  rowIdx++;

  const dataStartRow = rowIdx;
  const typeStartLetter = colLetter(typeStartCol);
  const typeEndLetter = colLetter(typeEndCol);
  const totalLetter = colLetter(lastCol);

  for (const m of summary.months) {
    const r = ws.getRow(rowIdx);
    r.getCell(firstCol).value = m.monthName;
    styleBody(r.getCell(firstCol), "left");
    c = typeStartCol;
    for (const t of summary.types) {
      const amt = m.byType[t.type];
      const cell = r.getCell(c);
      if (!amt.isZero()) {
        wholeCell(cell, amt.toNumber());
      } else {
        cell.value = "-";
        cell.alignment = { horizontal: "center" };
      }
      styleBody(cell, "right");
      c++;
    }
    wholeFormulaCell(r.getCell(lastCol), `SUM(${typeStartLetter}${rowIdx}:${typeEndLetter}${rowIdx})`);
    styleBody(r.getCell(lastCol), "right");
    rowIdx++;
  }

  const dataEndRow = rowIdx - 1;
  const totalRow = ws.getRow(rowIdx);
  totalRow.getCell(firstCol).value = "Total";
  totalRow.getCell(firstCol).font = { bold: true };
  styleBody(totalRow.getCell(firstCol), "left");
  c = typeStartCol;
  for (const t of summary.types) {
    const letter = colLetter(c);
    wholeFormulaCell(
      totalRow.getCell(c),
      `SUM(${letter}${dataStartRow}:${letter}${dataEndRow})`,
      { bold: true },
    );
    styleBody(totalRow.getCell(c), "right");
    c++;
  }
  wholeFormulaCell(
    totalRow.getCell(lastCol),
    `SUM(${totalLetter}${dataStartRow}:${totalLetter}${dataEndRow})`,
    { bold: true },
  );
  styleBody(totalRow.getCell(lastCol), "right");
  for (let col = firstCol; col <= lastCol; col++) {
    totalRow.getCell(col).border = { ...TABLE_BORDER, ...DOUBLE_BOTTOM };
  }
  rowIdx += 2;

  if (summary.months.length > 0) {
    const chart = maturityMonthBarChartPng(
      summary.months.map((m) => ({ monthName: m.monthName, total: m.total.toNumber() })),
      report.year,
      { width: 520, height: 320, colors: report.chartColors },
    );
    embedChart(wb, ws, chart, firstCol - 1, rowIdx - 1);
  }

  return wb;
}

function styleHeader(cell: ExcelJS.Cell): void {
  cell.font = { bold: true, size: 9 };
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.border = TABLE_BORDER;
}

function styleBody(cell: ExcelJS.Cell, align: "left" | "right"): void {
  cell.alignment = { horizontal: align, vertical: "middle" };
  cell.border = TABLE_BORDER;
}

function colLetter(col: number): string {
  return String.fromCharCode(64 + col);
}

export function describeMonthMaturitySummary(report: MonthMaturitySummaryReport): string {
  return [
    report.entity,
    report.title,
    report.scheduleLabel,
    `Months: ${report.summary.months.length} | Total: ${formatMoney(report.grandTotal)}`,
  ].join("\n");
}
