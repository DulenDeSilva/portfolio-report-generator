import ExcelJS from "exceljs";
import { formatDateDots } from "../shared/dates.js";
import { PAGE_SETUP, THIN, moneyCell, writeExcelBuffer, writeExcelFile } from "../shared/excelStyle.js";
import type { InvestmentMaturitiesReport, InvestmentMaturityRow } from "./types.js";

const COL_START = 2; // column B
const COL_END = 9; // column I
const TABLE_BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const RATE_FMT = '0.00"%"';

const HEADERS = [
  "File No.",
  "Type of Investment",
  "Institution",
  "Invested Amount (Rs.)",
  "Interest Rate",
  "Period",
  "Date to be Received",
  "Type of Payment",
] as const;

export async function renderInvestmentMaturitiesExcel(
  report: InvestmentMaturitiesReport,
  outputPath: string,
): Promise<void> {
  await writeExcelFile(buildWorkbook(report), outputPath);
}

export async function renderInvestmentMaturitiesExcelBuffer(
  report: InvestmentMaturitiesReport,
): Promise<Buffer> {
  return writeExcelBuffer(buildWorkbook(report));
}

function buildWorkbook(report: InvestmentMaturitiesReport): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const sheetName =
    report.scope === "month"
      ? report.sections[0]?.monthName ?? "Month"
      : report.sort === "all"
        ? "All maturities"
        : `Maturities ${report.year}`;
  const ws = wb.addWorksheet(sheetName, { pageSetup: PAGE_SETUP });

  ws.getColumn(1).width = 2;
  ws.getColumn(2).width = 8;
  ws.getColumn(3).width = 16;
  ws.getColumn(4).width = 20;
  ws.getColumn(5).width = 18;
  ws.getColumn(6).width = 10;
  ws.getColumn(7).width = 10;
  ws.getColumn(8).width = 14;
  ws.getColumn(9).width = 14;

  let rowIdx = 1;
  for (let si = 0; si < report.sections.length; si++) {
    const section = report.sections[si];
    if (si > 0) rowIdx += 2;

    ws.mergeCells(rowIdx, COL_START, rowIdx, COL_END);
    const titleCell = ws.getCell(rowIdx, COL_START);
    titleCell.value = section.title;
    titleCell.font = { bold: true, underline: true, size: 11 };
    titleCell.alignment = { horizontal: "center", vertical: "middle" };
    rowIdx += 2;

    const headerTop = rowIdx;
    const headerBottom = rowIdx + 1;
    for (let c = 0; c < HEADERS.length; c++) {
      const col = COL_START + c;
      ws.mergeCells(headerTop, col, headerBottom, col);
      const cell = ws.getCell(headerTop, col);
      cell.value = HEADERS[c];
      cell.font = { bold: true, size: 9 };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = TABLE_BORDER;
    }
    rowIdx = headerBottom + 1;

    for (const row of section.rows) {
      writeDataRow(ws, rowIdx, row);
      rowIdx++;
    }
  }

  return wb;
}

function writeDataRow(ws: ExcelJS.Worksheet, rowIdx: number, row: InvestmentMaturityRow): void {
  const r = ws.getRow(rowIdx);
  const border = TABLE_BORDER;

  const cFile = r.getCell(COL_START);
  cFile.value = Number(row.fileNo) || row.fileNo;
  cFile.alignment = { horizontal: "center", vertical: "middle" };
  cFile.border = border;

  const cType = r.getCell(COL_START + 1);
  cType.value = row.type;
  cType.alignment = { horizontal: "left", vertical: "middle" };
  cType.border = border;

  const cInst = r.getCell(COL_START + 2);
  cInst.value = row.institution;
  cInst.alignment = { horizontal: "left", vertical: "middle" };
  cInst.border = border;

  const cInv = r.getCell(COL_START + 3);
  moneyCell(cInv, row.investedAmount.toNumber());
  cInv.border = border;

  const cRate = r.getCell(COL_START + 4);
  if (row.interestRate !== undefined) {
    cRate.value = row.interestRate;
    cRate.numFmt = RATE_FMT;
    cRate.alignment = { horizontal: "right", vertical: "middle" };
  }
  cRate.border = border;

  const cPeriod = r.getCell(COL_START + 5);
  cPeriod.value = row.period ?? "";
  cPeriod.alignment = { horizontal: "center", vertical: "middle" };
  cPeriod.border = border;

  const cDate = r.getCell(COL_START + 6);
  cDate.value = formatDateDots(row.dateToBeReceived);
  cDate.alignment = { horizontal: "center", vertical: "middle" };
  cDate.border = border;

  const cPay = r.getCell(COL_START + 7);
  cPay.value = row.typeOfPayment;
  cPay.alignment = { horizontal: "center", vertical: "middle" };
  cPay.border = border;
}
