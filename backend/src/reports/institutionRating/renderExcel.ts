import ExcelJS from "exceljs";
import { pieChartPng } from "../shared/chartImage.js";
import {
  PAGE_SETUP,
  THIN,
  embedChart,
  moneyCell,
  pctCell,
  writeExcelBuffer,
  writeExcelFile,
  writeTitleBlock,
} from "../shared/excelStyle.js";
import { formatPortfolioShare } from "../shared/portfolioBreakdown.js";
import { headingWithAgency } from "../shared/ratingAgency.js";
import type { MarketRateMovement } from "./marketRates.js";
import type { InstitutionRatingReport } from "./types.js";

const TABLE_BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const DOUBLE_BOTTOM = { bottom: { style: "double" as const } };

const WHOLE_FMT = "#,##0";

const COL = {
  institution: 2,
  currentRating: 3,
  agreedRating: 4,
  total: 5,
  fixedDeposit: 6,
  debenture: 7,
  repo: 8,
  treasuryBond: 9,
  moneyMarket: 10,
  loansToMembers: 11,
  share: 12,
} as const;

const LAST_COL = COL.share;

export async function renderInstitutionRatingExcelBuffer(
  report: InstitutionRatingReport,
): Promise<Buffer> {
  return writeExcelBuffer(buildWorkbook(report));
}

export async function renderInstitutionRatingExcel(
  report: InstitutionRatingReport,
  outputPath: string,
): Promise<void> {
  await writeExcelFile(buildWorkbook(report), outputPath);
}

function buildWorkbook(report: InstitutionRatingReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Institution Wise", { pageSetup: PAGE_SETUP });

  ws.getColumn(COL.institution).width = 26;
  ws.getColumn(COL.currentRating).width = 16;
  ws.getColumn(COL.agreedRating).width = 14;
  for (let c = COL.total; c <= COL.loansToMembers; c++) ws.getColumn(c).width = 16;
  ws.getColumn(COL.share).width = 14;

  const headerRow = writeTitleBlock(ws, report.entity, report.title, LAST_COL, {
    scheduleLabel: report.scheduleLabel,
  });

  let rowIdx = headerRow;
  const h = ws.getRow(rowIdx);
  h.height = 36;
  h.getCell(COL.institution).value = "Institution";
  h.getCell(COL.currentRating).value = headingWithAgency("Current Rating", report.ratingAgency);
  h.getCell(COL.agreedRating).value = "Agreed Rating";
  h.getCell(COL.total).value = "Total Investments Rs.";
  h.getCell(COL.fixedDeposit).value = "Fixed Deposit Rs.";
  h.getCell(COL.debenture).value = "Debenture Rs.";
  h.getCell(COL.repo).value = "Repo Rs.";
  h.getCell(COL.treasuryBond).value = "Treasury Bond Rs.";
  h.getCell(COL.moneyMarket).value = "Money Market Rs.";
  h.getCell(COL.loansToMembers).value = "Loans To Members Rs.";
  h.getCell(COL.share).value = "As a % of Investment Portfolio";
  for (let c = COL.institution; c <= LAST_COL; c++) styleHeader(h.getCell(c));
  rowIdx++;

  const dataStartRow = rowIdx;

  for (const row of report.rows) {
    const r = ws.getRow(rowIdx);
    r.height = 18;
    const institution = r.getCell(COL.institution);
    institution.value = row.institution;
    styleBody(institution, "left");
    const current = r.getCell(COL.currentRating);
    current.value = row.rateable ? (row.currentRating ?? "") : "";
    styleBody(current, "center");
    const agreed = r.getCell(COL.agreedRating);
    agreed.value = row.rateable ? row.agreedRating : "";
    styleBody(agreed, "center");
    optionalMoneyCell(r.getCell(COL.total), row.total);
    optionalMoneyCell(r.getCell(COL.fixedDeposit), row.fixedDeposit);
    optionalMoneyCell(r.getCell(COL.debenture), row.debenture);
    optionalMoneyCell(r.getCell(COL.repo), row.repo);
    optionalMoneyCell(r.getCell(COL.treasuryBond), row.treasuryBond);
    optionalMoneyCell(r.getCell(COL.moneyMarket), row.moneyMarket);
    optionalMoneyCell(r.getCell(COL.loansToMembers), row.loansToMembers);
    pctCell(r.getCell(COL.share), row.share);
    r.getCell(COL.share).border = TABLE_BORDER;
    r.getCell(COL.share).alignment = { horizontal: "right", vertical: "middle" };
    rowIdx++;
  }

  const dataEndRow = rowIdx - 1;
  const totalRow = ws.getRow(rowIdx);
  totalRow.getCell(COL.institution).value = "Total";
  totalRow.getCell(COL.institution).font = { bold: true };
  styleBody(totalRow.getCell(COL.institution), "left");
  sumMoneyColumn(totalRow, COL.total, dataStartRow, dataEndRow);
  sumMoneyColumn(totalRow, COL.fixedDeposit, dataStartRow, dataEndRow);
  sumMoneyColumn(totalRow, COL.debenture, dataStartRow, dataEndRow);
  sumMoneyColumn(totalRow, COL.repo, dataStartRow, dataEndRow);
  sumMoneyColumn(totalRow, COL.treasuryBond, dataStartRow, dataEndRow);
  sumMoneyColumn(totalRow, COL.moneyMarket, dataStartRow, dataEndRow);
  sumMoneyColumn(totalRow, COL.loansToMembers, dataStartRow, dataEndRow);
  totalRow.getCell(COL.share).value = 1;
  totalRow.getCell(COL.share).numFmt = "0%";
  totalRow.getCell(COL.share).font = { bold: true };
  for (let c = COL.institution; c <= LAST_COL; c++) {
    totalRow.getCell(c).border = { ...TABLE_BORDER, ...DOUBLE_BOTTOM };
  }
  rowIdx++;

  const pctRow = ws.getRow(rowIdx);
  ws.mergeCells(rowIdx, COL.institution, rowIdx, COL.total);
  const pctLabel = pctRow.getCell(COL.institution);
  pctLabel.value = "As a percentage of Investment";
  pctLabel.font = { size: 8 };
  pctLabel.alignment = { horizontal: "left", vertical: "middle" };
  typeShareCell(pctRow.getCell(COL.fixedDeposit), report.typeShares.fixedDeposit, report.columnTotals.fixedDeposit);
  typeShareCell(pctRow.getCell(COL.debenture), report.typeShares.debenture, report.columnTotals.debenture);
  typeShareCell(pctRow.getCell(COL.repo), report.typeShares.repo, report.columnTotals.repo);
  typeShareCell(pctRow.getCell(COL.treasuryBond), report.typeShares.treasuryBond, report.columnTotals.treasuryBond);
  typeShareCell(pctRow.getCell(COL.moneyMarket), report.typeShares.moneyMarket, report.columnTotals.moneyMarket);
  typeShareCell(
    pctRow.getCell(COL.loansToMembers),
    report.typeShares.loansToMembers,
    report.columnTotals.loansToMembers,
  );
  rowIdx += 2;
  rowIdx = writeMarketRateTable(ws, rowIdx, report.marketRates);
  rowIdx += 2;

  if (report.rows.length > 0) {
    const chart = pieChartPng(
      report.rows.map((r) => ({ label: r.institution, value: r.total.toNumber() })),
      {
        width: 560,
        height: 280,
        title: `Investment Portfolio by Institution — ${report.asAtLabel}`,
        colors: report.chartColors,
      },
    );
    embedChart(wb, ws, chart, COL.institution - 1, rowIdx - 1);
  }

  return wb;
}

function writeMarketRateTable(
  ws: ExcelJS.Worksheet,
  startRow: number,
  movement: MarketRateMovement,
): number {
  const productCol = 2;
  const tenorCol = 3;
  const firstMonth = 4;
  const monthCount = movement.monthLabels.length;
  const lastCol = firstMonth + monthCount - 1;
  let row = startRow;

  ws.mergeCells(row, productCol, row, lastCol);
  const title = ws.getCell(row, productCol);
  title.value = movement.title;
  title.font = { bold: true, underline: true, size: 11 };
  title.alignment = { horizontal: "center", vertical: "middle" };
  row += 1;

  const yearRow = row;
  const monthRow = row + 1;
  ws.mergeCells(yearRow, productCol, monthRow, tenorCol);
  ws.getCell(yearRow, productCol).border = TABLE_BORDER;
  ws.getCell(yearRow, tenorCol).border = TABLE_BORDER;
  ws.getCell(monthRow, productCol).border = TABLE_BORDER;
  ws.getCell(monthRow, tenorCol).border = TABLE_BORDER;

  let col = firstMonth;
  for (const span of movement.yearSpans) {
    if (span.count > 1) ws.mergeCells(yearRow, col, yearRow, col + span.count - 1);
    const yearCell = ws.getCell(yearRow, col);
    yearCell.value = span.year;
    yearCell.font = { bold: true };
    yearCell.alignment = { horizontal: "center", vertical: "middle" };
    for (let i = 0; i < span.count; i++) ws.getCell(yearRow, col + i).border = TABLE_BORDER;
    col += span.count;
  }
  movement.monthLabels.forEach((label, index) => {
    const cell = ws.getCell(monthRow, firstMonth + index);
    cell.value = label;
    cell.font = { bold: true, size: 9 };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = TABLE_BORDER;
  });
  row = monthRow + 1;

  let index = 0;
  while (index < movement.lines.length) {
    const product = movement.lines[index]!.product;
    let end = index + 1;
    while (end < movement.lines.length && movement.lines[end]!.product === product) end += 1;
    const span = end - index;
    if (span > 1) ws.mergeCells(row, productCol, row + span - 1, productCol);
    const productCell = ws.getCell(row, productCol);
    productCell.value = product;
    productCell.alignment = { horizontal: "left", vertical: "middle" };
    productCell.border = TABLE_BORDER;
    for (let lineIndex = 0; lineIndex < span; lineIndex++) {
      const line = movement.lines[index + lineIndex]!;
      const lineRow = ws.getRow(row + lineIndex);
      const tenor = lineRow.getCell(tenorCol);
      tenor.value = line.tenor;
      tenor.alignment = { horizontal: "center", vertical: "middle" };
      tenor.border = TABLE_BORDER;
      lineRow.getCell(productCol).border = TABLE_BORDER;
      line.cells.forEach((value, cellIndex) => {
        const cell = lineRow.getCell(firstMonth + cellIndex);
        cell.value = value;
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = TABLE_BORDER;
      });
    }
    row += span;
    index = end;
  }
  return row;
}

function styleHeader(cell: ExcelJS.Cell): void {
  cell.font = { bold: true, size: 8 };
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.border = TABLE_BORDER;
}

function styleBody(cell: ExcelJS.Cell, align: "left" | "right" | "center"): void {
  cell.alignment = { horizontal: align, vertical: "middle", wrapText: false };
  cell.border = TABLE_BORDER;
}

function optionalMoneyCell(cell: ExcelJS.Cell, value: { isZero(): boolean; toNumber(): number }): void {
  if (value.isZero()) {
    styleBody(cell, "right");
    return;
  }
  moneyCell(cell, value.toNumber());
  cell.numFmt = WHOLE_FMT;
  cell.border = TABLE_BORDER;
  cell.alignment = { horizontal: "right", vertical: "middle" };
}

function typeShareCell(
  cell: ExcelJS.Cell,
  share: number,
  amount: { isZero(): boolean },
): void {
  if (amount.isZero()) return;
  cell.value = formatPortfolioShare(share);
  cell.font = { size: 8 };
  cell.alignment = { horizontal: "right", vertical: "middle" };
}

function sumMoneyColumn(
  row: ExcelJS.Row,
  col: number,
  startRow: number,
  endRow: number,
): void {
  const letter = colLetter(col);
  row.getCell(col).value = {
    formula: `SUM(${letter}${startRow}:${letter}${endRow})`,
  };
  row.getCell(col).numFmt = WHOLE_FMT;
  row.getCell(col).font = { bold: true };
  styleBody(row.getCell(col), "right");
}

function colLetter(col: number): string {
  if (col <= 26) return String.fromCharCode(64 + col);
  return `A${String.fromCharCode(64 + col - 26)}`;
}
