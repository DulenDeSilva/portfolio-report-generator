import ExcelJS from "exceljs";
import { pieChartPng } from "../shared/chartImage.js";
import {
  PAGE_SETUP_A4_LANDSCAPE,
  THIN,
  embedChart,
  moneyCell,
  pctCell,
  writeTitleBlock,
} from "../shared/excelStyle.js";
import { formatPortfolioShare } from "../shared/portfolioBreakdown.js";
import type { InstitutionRatingReport } from "./types.js";

const TABLE_BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const DOUBLE_BOTTOM = { bottom: { style: "double" as const } };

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
  const data = await buildWorkbook(report).xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

export async function renderInstitutionRatingExcel(
  report: InstitutionRatingReport,
  outputPath: string,
): Promise<void> {
  await buildWorkbook(report).xlsx.writeFile(outputPath);
}

function buildWorkbook(report: InstitutionRatingReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Institution Wise", { pageSetup: PAGE_SETUP_A4_LANDSCAPE });

  ws.getColumn(COL.institution).width = 16;
  ws.getColumn(COL.currentRating).width = 11;
  ws.getColumn(COL.agreedRating).width = 12;
  for (let c = COL.total; c <= COL.loansToMembers; c++) ws.getColumn(c).width = 14;
  ws.getColumn(COL.share).width = 14;

  const headerRow = writeTitleBlock(ws, report.entity, report.title, LAST_COL, {
    scheduleLabel: report.scheduleLabel,
  });

  let rowIdx = headerRow;
  const h = ws.getRow(rowIdx);
  h.height = 28;
  h.getCell(COL.institution).value = "Institution";
  h.getCell(COL.currentRating).value = "Current Rating";
  h.getCell(COL.agreedRating).value = "Agreed Rating";
  h.getCell(COL.total).value = "Total Investments Rs.";
  h.getCell(COL.fixedDeposit).value = "Fixed Deposit Rs.";
  h.getCell(COL.debenture).value = "Debenture Rs.";
  h.getCell(COL.repo).value = "Repo Rs.";
  h.getCell(COL.treasuryBond).value = "Treasury Bond Rs.";
  h.getCell(COL.moneyMarket).value = "Money Market Rs.";
  h.getCell(COL.loansToMembers).value = "Loans To Members";
  h.getCell(COL.share).value = "As a % of Investment Portfolio";
  for (let c = COL.institution; c <= LAST_COL; c++) styleHeader(h.getCell(c));
  rowIdx++;

  const dataStartRow = rowIdx;

  for (const row of report.rows) {
    const r = ws.getRow(rowIdx);
    r.getCell(COL.institution).value = row.institution;
    styleBody(r.getCell(COL.institution), "left");
    r.getCell(COL.currentRating).value = row.currentRating ?? "";
    styleBody(r.getCell(COL.currentRating), "center");
    r.getCell(COL.agreedRating).value = row.agreedRating;
    styleBody(r.getCell(COL.agreedRating), "center");
    optionalMoneyCell(r.getCell(COL.total), row.total);
    optionalMoneyCell(r.getCell(COL.fixedDeposit), row.fixedDeposit);
    optionalMoneyCell(r.getCell(COL.debenture), row.debenture);
    optionalMoneyCell(r.getCell(COL.repo), row.repo);
    optionalMoneyCell(r.getCell(COL.treasuryBond), row.treasuryBond);
    optionalMoneyCell(r.getCell(COL.moneyMarket), row.moneyMarket);
    optionalMoneyCell(r.getCell(COL.loansToMembers), row.loansToMembers);
    pctCell(r.getCell(COL.share), row.share);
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
  totalRow.getCell(COL.share).numFmt = "0.00%";
  totalRow.getCell(COL.share).font = { bold: true };
  for (let c = COL.institution; c <= LAST_COL; c++) {
    totalRow.getCell(c).border = { ...TABLE_BORDER, ...DOUBLE_BOTTOM };
  }
  rowIdx++;

  const pctRow = ws.getRow(rowIdx);
  pctRow.getCell(COL.institution).value = "As a percentage of Investment";
  pctRow.getCell(COL.institution).font = { bold: true };
  styleBody(pctRow.getCell(COL.institution), "left");
  pctRow.getCell(COL.fixedDeposit).value = formatPortfolioShare(report.typeShares.fixedDeposit);
  pctRow.getCell(COL.debenture).value = formatPortfolioShare(report.typeShares.debenture);
  pctRow.getCell(COL.repo).value = formatPortfolioShare(report.typeShares.repo);
  pctRow.getCell(COL.treasuryBond).value = formatPortfolioShare(report.typeShares.treasuryBond);
  pctRow.getCell(COL.moneyMarket).value = formatPortfolioShare(report.typeShares.moneyMarket);
  pctRow.getCell(COL.loansToMembers).value = formatPortfolioShare(report.typeShares.loansToMembers);
  for (let c = COL.institution; c <= LAST_COL; c++) styleBody(pctRow.getCell(c), "left");
  rowIdx += 2;

  const chartRows = report.rows.filter((r) => r.share > 0);
  if (chartRows.length > 0) {
    const chart = pieChartPng(
      chartRows.map((r) => ({ label: r.institution, value: r.total.toNumber() })),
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

function styleHeader(cell: ExcelJS.Cell): void {
  cell.font = { bold: true, size: 8 };
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.border = TABLE_BORDER;
}

function styleBody(cell: ExcelJS.Cell, align: "left" | "right" | "center"): void {
  cell.alignment = { horizontal: align, vertical: "middle" };
  cell.border = TABLE_BORDER;
}

function optionalMoneyCell(cell: ExcelJS.Cell, value: { isZero(): boolean; toNumber(): number }): void {
  if (value.isZero()) {
    styleBody(cell, "right");
    return;
  }
  moneyCell(cell, value.toNumber());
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
  row.getCell(col).numFmt = "#,##0";
  row.getCell(col).font = { bold: true };
  styleBody(row.getCell(col), "right");
}

function colLetter(col: number): string {
  if (col <= 26) return String.fromCharCode(64 + col);
  return `A${String.fromCharCode(64 + col - 26)}`;
}
