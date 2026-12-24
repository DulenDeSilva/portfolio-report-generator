import ExcelJS from "exceljs";
import { wholeRupees } from "../../core/money.js";
import { PAGE_MARGINS, PCT_FMT, RATE_FMT, THIN, WHOLE_FMT, writeExcelBuffer, writeExcelFile } from "../shared/excelStyle.js";
import { rateFraction, ratePercentPoints } from "../shared/rates.js";
import { calendarParts } from "../shared/dates.js";
import type { InvestmentPortfolioReport } from "./types.js";
import type { SectionKind } from "../../core/types.js";

const THIN_BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const MONEY = WHOLE_FMT;

/** Amount in D, totals in the next column (E), matching the September portfolio. */
export async function renderInvestmentPortfolioExcelBuffer(
  report: InvestmentPortfolioReport,
): Promise<Buffer> {
  return writeExcelBuffer(buildWorkbook(report));
}

export async function renderInvestmentPortfolioExcel(
  report: InvestmentPortfolioReport,
  outputPath: string,
): Promise<void> {
  await writeExcelFile(buildWorkbook(report), outputPath);
}

function buildWorkbook(report: InvestmentPortfolioReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(report.sheetName, {
    pageSetup: {
      paperSize: 9,
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: PAGE_MARGINS,
    },
    views: [{ showGridLines: false, state: "frozen", ySplit: 6 }],
  });

  // Widths fit the longest institution names, whole-rupee totals, dates, and ISINs.
  ws.getColumn(1).width = 12;
  ws.getColumn(2).width = 32;
  ws.getColumn(3).width = 16;
  ws.getColumn(4).width = 20;
  ws.getColumn(5).width = 22;
  ws.getColumn(6).width = 12;
  ws.getColumn(7).width = 12;
  ws.getColumn(8).width = 14;
  ws.getColumn(9).width = 14;
  ws.getColumn(10).width = 15;
  ws.getColumn(11).width = 16;

  ws.mergeCells(2, 1, 2, 11);
  ws.mergeCells(3, 1, 3, 11);
  const schedule = ws.getCell(1, 11);
  schedule.value = "Schedule - B";
  schedule.font = { bold: true, size: 11 };
  schedule.alignment = { horizontal: "right" };
  const entity = ws.getCell(2, 1);
  entity.value = report.entity;
  entity.font = { bold: true, size: 14 };
  entity.alignment = { horizontal: "center" };
  const title = ws.getCell(3, 1);
  title.value = report.title;
  title.font = { bold: true, size: 13 };
  title.alignment = { horizontal: "center" };

  writeHeaders(ws, 5);

  let row = 7;
  const sectionRows = new Map<SectionKind, number>();
  for (const section of report.sections) {
    writeSectionBanner(ws, row, section.summaryLabel);
    row++;
    const subtotalRows: number[] = [];
    for (const group of section.groups) {
      const start = row;
      for (const line of group.rows) {
        writeHolding(ws, row, line);
        row++;
      }
      const formula = `SUM(D${start}:D${row - 1})`;
      const result = group.rows.reduce((sum, line) => sum + wholeRupees(line.amount), 0);
      ws.mergeCells(row, 2, row, 4);
      const subtotalLabel = ws.getCell(row, 2);
      subtotalLabel.value = `Total - ${group.institution}`;
      subtotalLabel.font = { bold: true, size: 11 };
      subtotalLabel.alignment = { horizontal: "left", vertical: "middle" };
      moneyFormula(ws.getCell(row, 5), formula, result, true);
      paintTotalRow(ws, row, { height: 22, amountCols: [5] });
      subtotalRows.push(row);
      row++;
    }
    const totalFormula = subtotalRows.map((r) => `E${r}`).join("+");
    const totalResult = section.groups.reduce(
      (sum, group) => sum + group.rows.reduce((inner, line) => inner + wholeRupees(line.amount), 0),
      0,
    );
    ws.mergeCells(row, 2, row, 4);
    const label = ws.getCell(row, 2);
    label.value = section.totalLabel;
    label.font = { bold: true, size: 11 };
    moneyFormula(ws.getCell(row, 5), totalFormula, totalResult, true);
    paintTotalRow(ws, row, { height: 26, amountCols: [5] });
    sectionRows.set(section.kind, row);
    row += 2;
  }

  const investmentsFormula = [...sectionRows.values()].map((r) => `E${r}`).join("+");
  const investmentsResult = [...sectionRows.values()].reduce((sum, r) => {
    const value = ws.getCell(r, 5).value;
    const result = value && typeof value === "object" && "result" in value ? Number(value.result) : 0;
    return sum + result;
  }, 0);
  writeFooterLabel(ws, row, "Total Investments");
  moneyFormula(ws.getCell(row, 5), investmentsFormula || "0", investmentsResult, true);
  paintTotalRow(ws, row, { height: 30, strong: true, amountCols: [5] });
  const investmentsRow = row;
  row += 2;

  writeFooterLabel(ws, row, "Savings A/C - DFCC BANK");
  const savings = report.savings ? wholeRupees(report.savings) : 0;
  moneyValue(ws.getCell(row, 5), savings, true);
  paintTotalRow(ws, row, { height: 26, amountCols: [5] });
  const savingsRow = row;
  row += 2;

  writeFooterLabel(ws, row, "Sub Total");
  moneyFormula(ws.getCell(row, 5), `E${investmentsRow}+E${savingsRow}`, investmentsResult + savings, true);
  paintTotalRow(ws, row, { height: 30, strong: true, amountCols: [5] });
  const subTotalRow = row;
  row += 1;

  writeFooterLabel(ws, row, "Loans to Members");
  const loans = report.loans ? wholeRupees(report.loans) : 0;
  moneyValue(ws.getCell(row, 5), loans, true);
  paintTotalRow(ws, row, { height: 26, amountCols: [5] });
  const loansRow = row;
  row += 2;

  writeFooterLabel(ws, row, "Total Portfolio");
  moneyFormula(ws.getCell(row, 5), `E${subTotalRow}+E${loansRow}`, investmentsResult + savings + loans, true);
  paintTotalRow(ws, row, { height: 30, strong: true, amountCols: [5] });
  const portfolioRow = row;
  row += 3;

  ws.mergeCells(row, 2, row, 7);
  const summaryTitle = ws.getCell(row, 2);
  summaryTitle.value = `Portfolio Summary as at ${report.asAtLabel}`;
  summaryTitle.font = { bold: true, size: 13 };
  summaryTitle.alignment = { horizontal: "center" };
  row += 2;

  writeSummaryHeader(ws, row);
  row++;

  const summaryLines: { label: string; source: string; result: number }[] = [
    lineFor(report, sectionRows, "FIXED_DEPOSITS", "Fixed Deposits"),
    lineFor(report, sectionRows, "REPOS", "Repo"),
    lineFor(report, sectionRows, "TREASURY_BONDS", "Treasury Bonds"),
    lineFor(report, sectionRows, "DEBENTURES", "Debentures"),
    { label: "Loans to Members", source: `E${loansRow}`, result: loans },
    { label: "Savings A/C", source: `E${savingsRow}`, result: savings },
  ];
  const summaryStart = row;
  for (const line of summaryLines) {
    writeSummaryLine(ws, row, line.label, line.source, line.result, portfolioRow, investmentsResult + savings + loans);
    row++;
  }
  writeSummaryLine(
    ws,
    row,
    "Total Portfolio",
    `SUM(E${summaryStart}:E${row - 1})`,
    investmentsResult + savings + loans,
    portfolioRow,
    investmentsResult + savings + loans,
    true,
  );
  const shareTotal = ws.getCell(row, 6);
  shareTotal.value = { formula: `SUM(F${summaryStart}:F${row - 1})`, result: 1 };
  shareTotal.numFmt = "0.00%";

  ws.pageSetup.printArea = `A1:K${row}`;
  ws.pageSetup.printTitlesRow = "5:6";
  return wb;
}

function lineFor(
  report: InvestmentPortfolioReport,
  sectionRows: Map<SectionKind, number>,
  kind: SectionKind,
  label: string,
): { label: string; source: string; result: number } {
  const sourceRow = sectionRows.get(kind);
  const section = report.sections.find((s) => s.kind === kind);
  const result = section
    ? section.groups.reduce(
        (sum, group) => sum + group.rows.reduce((inner, line) => inner + wholeRupees(line.amount), 0),
        0,
      )
    : 0;
  return { label, source: sourceRow ? `E${sourceRow}` : "0", result };
}

function portfolioShare(amount: number, total: number): number {
  return total > 0 ? amount / total : 0;
}

function writeHeaders(ws: ExcelJS.Worksheet, row: number): void {
  const top: Record<number, string> = {
    1: "FILE",
    2: "NAME OF",
    3: "TYPE OF",
    4: "AMOUNT",
    5: "TOTAL",
    6: "INT.",
    7: "PERIOD",
    8: "COUPON",
    9: "START",
    10: "MATURITY",
    11: "ISIN No.",
  };
  const bottom: Record<number, string> = {
    1: "NO.",
    2: "INSTITUTION",
    3: "INVESTMENT",
    4: "(Rs)",
    5: "(Rs)",
    6: "RATE (%)",
    8: "RATE (%)",
    9: "DATE",
    10: "DATE",
  };
  ws.getRow(row).height = 20;
  ws.getRow(row + 1).height = 20;
  for (let col = 1; col <= 11; col++) {
    for (const headerRow of [row, row + 1]) {
      const cell = ws.getCell(headerRow, col);
      cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: false };
      cell.border = THIN_BORDER;
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } };
    }
  }
  for (const [col, value] of Object.entries(top)) {
    ws.getCell(row, Number(col)).value = value;
  }
  for (const [col, value] of Object.entries(bottom)) {
    ws.getCell(row + 1, Number(col)).value = value;
  }
}

function writeHolding(
  ws: ExcelJS.Worksheet,
  row: number,
  line: InvestmentPortfolioReport["sections"][number]["groups"][number]["rows"][number],
): void {
  const file = ws.getCell(row, 1);
  const numericFile = Number(line.fileNo);
  file.value = line.fileNo && Number.isFinite(numericFile) ? numericFile : line.fileNo || null;
  ws.getCell(row, 2).value = line.institution;
  ws.getCell(row, 3).value = line.type;
  moneyValue(ws.getCell(row, 4), wholeRupees(line.amount));
  if (line.interestRate !== undefined) rateValue(ws.getCell(row, 6), ratePercentPoints(line.interestRate));
  if (line.period) ws.getCell(row, 7).value = line.period;
  if (line.couponRate !== undefined) couponValue(ws.getCell(row, 8), rateFraction(line.couponRate));
  if (line.startDate) ws.getCell(row, 9).value = formatCalendar(line.startDate);
  if (line.maturityDate) ws.getCell(row, 10).value = formatCalendar(line.maturityDate);
  if (line.isin) ws.getCell(row, 11).value = line.isin;
  ws.getRow(row).height = 20;
  for (let col = 1; col <= 11; col++) {
    const cell = ws.getCell(row, col);
    cell.border = THIN_BORDER;
    cell.alignment = {
      horizontal: col === 1 || col === 7 || col === 9 || col === 10 ? "center" : cell.alignment?.horizontal ?? "left",
      vertical: "middle",
    };
  }
}

function paintTotalRow(
  ws: ExcelJS.Worksheet,
  row: number,
  opts: { height: number; strong?: boolean; amountCols?: number[]; fullRow?: boolean },
): void {
  const amountCols = opts.amountCols ?? [5];
  const fullRow = opts.fullRow !== false;
  const excelRow = ws.getRow(row);
  excelRow.height = opts.height;
  const rowFill: ExcelJS.Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: opts.strong ? "FFD6E3F0" : "FFE8F0FA" },
  };
  const amountFill: ExcelJS.Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: opts.strong ? "FF1F4E78" : "FFC5D8F0" },
  };
  const lastCol = fullRow ? 11 : 5;
  for (let col = 1; col <= lastCol; col++) {
    if (!fullRow && !amountCols.includes(col)) continue;
    const cell = ws.getCell(row, col);
    const isAmount = amountCols.includes(col) && cell.value != null;
    cell.fill = isAmount ? amountFill : rowFill;
    cell.alignment = {
      horizontal: cell.alignment?.horizontal ?? (col >= 4 ? "right" : "left"),
      vertical: "middle",
    };
    cell.border = THIN_BORDER;
    if (isAmount && opts.strong) {
      cell.font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
    } else if (cell.value != null) {
      cell.font = { bold: true, size: opts.strong ? 12 : 11 };
    }
  }
}

function writeFooterLabel(ws: ExcelJS.Worksheet, row: number, label: string): void {
  ws.mergeCells(row, 2, row, 4);
  const cell = ws.getCell(row, 2);
  cell.value = label;
  cell.font = { bold: true };
  cell.alignment = { horizontal: "left", vertical: "middle" };
}

function writeSectionBanner(ws: ExcelJS.Worksheet, row: number, label: string): void {
  ws.mergeCells(row, 1, row, 11);
  const cell = ws.getCell(row, 1);
  cell.value = label;
  cell.font = { bold: true, size: 11, color: { argb: "FF1F4E78" } };
  cell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD6E3F0" } };
  ws.getRow(row).height = 22;
  for (let col = 1; col <= 11; col++) {
    ws.getCell(row, col).border = THIN_BORDER;
    ws.getCell(row, col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD6E3F0" } };
  }
}

function writeSummaryHeader(ws: ExcelJS.Worksheet, row: number): void {
  ws.mergeCells(row, 2, row, 4);
  ws.mergeCells(row, 6, row, 7);
  ws.getRow(row).height = 22;
  const headers: [number, string][] = [
    [2, "Type of Investment"],
    [5, "Amount (Rs.)"],
    [6, "% of Total Portfolio"],
  ];
  for (const [col, value] of headers) {
    const cell = ws.getCell(row, col);
    cell.value = value;
    cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } };
  }
  for (let col = 2; col <= 7; col++) {
    const cell = ws.getCell(row, col);
    cell.border = THIN_BORDER;
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } };
  }
}

function writeSummaryLine(
  ws: ExcelJS.Worksheet,
  row: number,
  label: string,
  source: string,
  result: number,
  portfolioRow: number,
  portfolioTotal: number,
  bold = false,
): void {
  ws.mergeCells(row, 2, row, 4);
  ws.mergeCells(row, 6, row, 7);
  ws.getRow(row).height = 20;
  const labelCell = ws.getCell(row, 2);
  labelCell.value = label;
  labelCell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
  if (bold) labelCell.font = { bold: true };
  moneyFormula(ws.getCell(row, 5), source, result, bold);
  const share = ws.getCell(row, 6);
  share.value = {
    formula: `IF(E${portfolioRow}=0,0,E${row}/E${portfolioRow})`,
    result: portfolioShare(result, portfolioTotal),
  };
  share.numFmt = "0.00%";
  share.alignment = { horizontal: "right", vertical: "middle" };
  if (bold) share.font = { bold: true };
  const fill: ExcelJS.Fill | undefined = bold
    ? { type: "pattern", pattern: "solid", fgColor: { argb: "FFD6E3F0" } }
    : undefined;
  for (let col = 2; col <= 7; col++) {
    const cell = ws.getCell(row, col);
    cell.border = THIN_BORDER;
    if (fill) cell.fill = fill;
  }
}

function moneyValue(cell: ExcelJS.Cell, value: number, bold = false): void {
  cell.value = value;
  cell.numFmt = MONEY;
  cell.alignment = { horizontal: "right" };
  cell.border = THIN_BORDER;
  if (bold) cell.font = { bold: true };
}

function moneyFormula(cell: ExcelJS.Cell, formula: string, result: number, bold = false): void {
  cell.value = { formula, result };
  cell.numFmt = MONEY;
  cell.alignment = { horizontal: "right" };
  cell.border = THIN_BORDER;
  if (bold) cell.font = { bold: true };
}

function rateValue(cell: ExcelJS.Cell, value: number): void {
  cell.value = value;
  cell.numFmt = RATE_FMT;
  cell.alignment = { horizontal: "right" };
}

function couponValue(cell: ExcelJS.Cell, fraction: number): void {
  cell.value = fraction;
  cell.numFmt = PCT_FMT;
  cell.alignment = { horizontal: "right" };
}

function formatCalendar(date: Date): string {
  const parts = calendarParts(date);
  return `${String(parts.day).padStart(2, "0")}/${String(parts.month).padStart(2, "0")}/${parts.year}`;
}
