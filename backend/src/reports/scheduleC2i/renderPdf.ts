import PDFDocument from "pdfkit";
import { Writable } from "node:stream";
import { createWriteStream } from "node:fs";
import { formatMoney, formatWhole, type Money } from "../../core/money.js";
import { barChartPng } from "../shared/chartImage.js";
import { formatDate } from "../shared/dates.js";
import {
  CONTENT_W,
  FONT,
  MARGIN,
  drawColumnHeaders,
  drawDataCells,
  drawPageNumber,
  drawReportHeader,
  drawTableRule,
  ensureSpace,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import type { C2iCalcRow, C2iMaturityColumn, ScheduleC2iReport } from "./types.js";

const LOANS_LABEL = "Loans to members";
const SAVINGS_LABEL = "Savings A/C";
const ROW_H = 11;
const COL_GAP = 6;
const MATRIX_FONT = 5.5;

const A4_PORTRAIT: [number, number] = [595.28, 841.89];
const A4_LANDSCAPE: [number, number] = [841.89, 595.28];

const CALC_COLS: PdfColumn[] = [
  { key: "institution", label: "INSTITUTION", w: 100, align: "left" },
  { key: "type", label: "TYPE", w: 52, align: "left" },
  { key: "amount", label: "AMOUNT", w: 78, align: "right" },
  { key: "rate", label: "RATE%", w: 36, align: "right" },
  { key: "maturity", label: "MATURITY", w: 52, align: "left" },
  { key: "subtotal", label: "BAND TOTAL", w: 78, align: "right" },
];
const CALC_TABLE_W = CALC_COLS.reduce((s, c) => s + c.w, 0);

export async function renderScheduleC2iPdfBuffer(report: ScheduleC2iReport): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderScheduleC2iPdfToStream(report, collector);
  return Buffer.concat(chunks);
}

export async function renderScheduleC2iPdf(
  report: ScheduleC2iReport,
  outputPath: string,
): Promise<void> {
  await renderScheduleC2iPdfToStream(report, createWriteStream(outputPath));
}

async function renderScheduleC2iPdfToStream(
  report: ScheduleC2iReport,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ size: A4_LANDSCAPE, margin: MARGIN });
    doc.pipe(stream);

    const matrixW = matrixLayout(report, true).tableW;

    // 1 — Sheet1 (type-wise).
    drawReportHeader(doc, report.entity, report.sheet1Title, {
      scheduleLabel: report.scheduleLabel,
      width: matrixW,
    });
    drawTypeWiseTable(doc, report, doc.y + 8);
    drawPageNumber(doc, report.pageNumbers.sheet1, matrixW);

    // 2 — calculation sheet.
    doc.addPage({ size: A4_PORTRAIT, margin: MARGIN });
    drawCalculationPdf(doc, report, {
      title: report.portfolioTitle,
      pageNumber: report.pageNumbers.calculationSheet,
    });

    // 3 — Calculation (Schedule B layout).
    doc.addPage({ size: A4_PORTRAIT, margin: MARGIN });
    drawCalculationPdf(doc, report, {
      title: report.portfolioTitle,
      pageNumber: report.pageNumbers.calculation,
      scheduleB: true,
      showPortfolioTotal: true,
    });

    // 4 — Sheet2 (rate-wise).
    doc.addPage({ size: A4_LANDSCAPE, margin: MARGIN });
    drawReportHeader(doc, report.entity, report.portfolioTitle, {
      subtitle: report.subtitle,
      scheduleLabel: report.scheduleLabel,
      width: matrixW,
    });
    drawRateWiseTable(doc, report, doc.y + 8);
    drawPageNumber(doc, report.pageNumbers.sheet2, matrixW);

    // 5 — Pie Chart - pg 21 (fine-band table + bar chart).
    doc.addPage({ size: A4_PORTRAIT, margin: MARGIN });
    drawReportHeader(doc, report.entity, report.title, {
      subtitle: report.subtitle,
      scheduleLabel: report.scheduleLabel,
    });
    drawChartPage(doc, report, doc.y + 12);
    drawPageNumber(doc, report.pageNumbers.pieChart);

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}

function landscapeContentW(): number {
  return A4_LANDSCAPE[0] - 2 * MARGIN;
}

interface MatrixCols {
  labelX: number;
  labelW: number;
  totalX: number;
  totalW: number;
  rateX: number;
  rateW: number;
  yearX: number;
  yearW: number;
  tableW: number;
}

function matrixLayout(report: ScheduleC2iReport, includeRateCol: boolean): MatrixCols {
  const pageW = landscapeContentW();
  const labelW = includeRateCol ? 76 : 58;
  const totalW = 102;
  const rateW = includeRateCol ? 44 : 0;
  const labelX = MARGIN;
  const totalX = labelX + labelW + COL_GAP;
  const rateX = totalX + totalW + COL_GAP;
  const yearX = includeRateCol ? rateX + rateW + COL_GAP : totalX + totalW + COL_GAP;
  const fixed = yearX - MARGIN;
  const yearW = Math.floor((pageW - fixed) / Math.max(report.maturityYears.length, 1));
  return { labelX, labelW, totalX, totalW, rateX, rateW, yearX, yearW, tableW: fixed + yearW * report.maturityYears.length };
}

function drawTypeWiseTable(doc: PdfDoc, report: ScheduleC2iReport, y: number): number {
  const cols = matrixLayout(report, true);
  doc.font("Helvetica-Bold").fontSize(FONT.tableHeader);
  drawCell(doc, "Type of investment", cols.labelX, y, cols.labelW, "left");
  drawCell(doc, "Total Amount", cols.totalX, y, cols.totalW, "right");
  drawCell(doc, "Rate of Interest", cols.rateX, y, cols.rateW, "left");
  let x = cols.yearX;
  for (const year of report.maturityYears) {
    drawCell(doc, String(year), x, y, cols.yearW, "right");
    x += cols.yearW;
  }
  y += 13;
  drawTableRule(doc, y, cols.tableW);
  y += 3;

  for (const section of report.typeSections) {
    let first = true;
    for (const row of section.rows) {
      drawMatrixRow(
        doc,
        y,
        {
          label: first ? section.label : "",
          total: formatMoney(row.total),
          rate: row.rateBand,
          byYear: row.byYear,
        },
        report.maturityYears,
        cols,
      );
      first = false;
      y += ROW_H;
    }
    drawMatrixRow(
      doc,
      y,
      { label: "", total: formatMoney(section.subtotal), rate: "", byYear: section.byYear },
      report.maturityYears,
      cols,
      true,
    );
    y += ROW_H + 2;
  }

  if (!report.loans.isZero()) {
    drawMatrixRow(
      doc,
      y,
      {
        label: LOANS_LABEL,
        total: formatMoney(report.loans),
        rate: report.savings.displayRateBand,
        byYear: [],
      },
      report.maturityYears,
      cols,
    );
    y += ROW_H;
  }
  if (!report.savings.amount.isZero()) {
    drawMatrixRow(
      doc,
      y,
      {
        label: SAVINGS_LABEL,
        total: formatMoney(report.savings.amount),
        rate: report.savings.displayRateBand,
        byYear: report.savings.byYear,
      },
      report.maturityYears,
      cols,
    );
    y += ROW_H;
  }

  drawMatrixRow(
    doc,
    y,
    {
      label: "TOTAL",
      total: formatMoney(report.grandTotal),
      rate: "",
      byYear: report.columnTotals,
    },
    report.maturityYears,
    cols,
    true,
  );
  return y + ROW_H;
}

function drawRateWiseTable(doc: PdfDoc, report: ScheduleC2iReport, y: number): number {
  const cols = matrixLayout(report, false);
  doc.font("Helvetica-Bold").fontSize(FONT.tableHeader);
  drawCell(doc, "Interest Rate", cols.labelX, y, cols.labelW, "left");
  drawCell(doc, "Total Invested", cols.totalX, y, cols.totalW, "right");
  let x = cols.yearX;
  for (const year of report.maturityYears) {
    drawCell(doc, String(year), x, y, cols.yearW, "right");
    x += cols.yearW;
  }
  y += 13;
  drawTableRule(doc, y, cols.tableW);
  y += 3;

  for (const row of report.rateWiseDisplay) {
    drawMatrixRow(
      doc,
      y,
      { label: row.rateBand, total: formatMoney(row.total), rate: "", byYear: row.byYear },
      report.maturityYears,
      cols,
    );
    y += ROW_H;
  }

  y += 4;
  drawMatrixRow(
    doc,
    y,
    {
      label: "Grand Total",
      total: formatMoney(report.grandTotal),
      rate: "",
      byYear: report.columnTotals,
    },
    report.maturityYears,
    cols,
    true,
  );
  return y + ROW_H;
}

interface MatrixRow {
  label: string;
  total: string;
  rate: string;
  byYear: C2iMaturityColumn[];
}

function drawMatrixRow(
  doc: PdfDoc,
  y: number,
  row: MatrixRow,
  years: number[],
  cols: MatrixCols,
  bold = false,
): void {
  const font = bold ? "Helvetica-Bold" : "Helvetica";
  doc.font(font).fontSize(FONT.tableData).fillColor("black");
  if (row.label) drawCell(doc, row.label, cols.labelX, y, cols.labelW, "left", font);
  if (row.total) drawFitCell(doc, row.total, cols.totalX, y, cols.totalW, "right", font, FONT.tableData);
  if (cols.rateW > 0 && row.rate) drawCell(doc, row.rate, cols.rateX, y, cols.rateW, "left", font);

  doc.font(font).fontSize(MATRIX_FONT);
  let x = cols.yearX;
  for (const year of years) {
    const cell = row.byYear.find((c) => c.year === year);
    const text =
      cell && !cell.amount.isZero() ? formatYearAmount(cell.amount) : "-";
    drawFitCell(doc, text, x, y, cols.yearW, "right", font, MATRIX_FONT);
    x += cols.yearW;
  }
}

function drawCalculationPdf(
  doc: PdfDoc,
  report: ScheduleC2iReport,
  opts: { title: string; pageNumber: number; scheduleB?: boolean; showPortfolioTotal?: boolean },
): void {
  drawReportHeader(doc, report.entity, opts.title, {
    scheduleLabel: opts.scheduleB ? "Schedule - B" : report.scheduleLabel,
    width: CALC_TABLE_W,
  });
  let y = drawColumnHeaders(doc, doc.y + 8, CALC_COLS, CALC_TABLE_W);

  for (const row of report.calculationRows) {
    y = ensureSpace(doc, y, ROW_H + 4, () =>
      drawColumnHeaders(doc, MARGIN, CALC_COLS, CALC_TABLE_W),
    );
    drawDataCells(doc, y, CALC_COLS, calcRowCells(row));
    y += ROW_H;
    if (row.bandSubtotal) {
      drawTableRule(doc, y, CALC_TABLE_W);
      y += 3;
    }
  }

  if (opts.showPortfolioTotal) {
    y = ensureSpace(doc, y, ROW_H + 20, () =>
      drawColumnHeaders(doc, MARGIN, CALC_COLS, CALC_TABLE_W),
    );
    drawDataCells(
      doc,
      y,
      CALC_COLS,
      {
        institution: "Total Portfolio",
        type: "",
        amount: formatMoney(report.grandTotal),
        rate: "",
        maturity: "",
        subtotal: formatMoney(report.grandTotal),
      },
      true,
    );
    y += ROW_H + 12;
    doc.font("Helvetica").fontSize(FONT.tableData);
    doc.text("* Note - Treasury Bonds coupon rate is 12.00% up to 31/12/2026", MARGIN, y, {
      width: CALC_TABLE_W,
    });
    doc.text("From 01/01/2027 Treasury Bond coupon rate is 9.00% till maturity.", MARGIN, y + 12, {
      width: CALC_TABLE_W,
    });
  }

  drawPageNumber(doc, opts.pageNumber, CALC_TABLE_W);
}

function calcRowCells(row: C2iCalcRow): Record<string, string> {
  return {
    institution: row.institution,
    type: row.type ?? "",
    amount: formatMoney(row.amount),
    rate: row.interestRate !== undefined ? String(row.interestRate) : "",
    maturity: row.maturityDate ? formatDate(row.maturityDate) : "",
    subtotal: row.bandSubtotal ? formatMoney(row.bandSubtotal) : "",
  };
}

function drawChartPage(doc: PdfDoc, report: ScheduleC2iReport, y: number): number {
  doc.font("Helvetica-Bold").fontSize(FONT.tableHeader);
  doc.text("Interest Rate", MARGIN, y, { width: 90, lineBreak: false });
  doc.text("Total Investments - Rs.", MARGIN + 95, y, { width: 120, lineBreak: false });
  doc.text("%", MARGIN + 220, y, { width: 30, align: "right", lineBreak: false });
  y += 14;
  drawTableRule(doc, y, CONTENT_W);
  y += 4;

  for (const slice of report.pieFine) {
    doc.font("Helvetica").fontSize(FONT.tableData);
    doc.text(slice.label, MARGIN, y, { width: 90, lineBreak: false });
    doc.text(formatMoney(slice.amount), MARGIN + 95, y, { width: 120, align: "right", lineBreak: false });
    doc.text(`${(slice.share * 100).toFixed(2)}%`, MARGIN + 220, y, { width: 30, align: "right", lineBreak: false });
    y += ROW_H;
  }
  doc.font("Helvetica-Bold");
  doc.text("Grand Total", MARGIN, y, { width: 90, lineBreak: false });
  doc.text(formatMoney(report.grandTotal), MARGIN + 95, y, { width: 120, align: "right", lineBreak: false });
  doc.text("100.00%", MARGIN + 220, y, { width: 30, align: "right", lineBreak: false });
  y += 20;

  const chart = barChartPng(
    report.pieFine.map((s) => ({ label: s.label, value: s.amount.toNumber() })),
    { title: "Total Investments", width: CONTENT_W, height: 220 },
  );
  doc.image(chart.buffer, MARGIN, y, { width: chart.width });
  return y + chart.height;
}

function drawFitCell(
  doc: PdfDoc,
  text: string,
  x: number,
  y: number,
  w: number,
  align: "left" | "right",
  font: string,
  startSize: number,
): void {
  const pad = 2;
  const maxW = w - pad * 2;
  let size = startSize;
  doc.font(font).fontSize(size);
  while (size > 4.5 && doc.widthOfString(text) > maxW) {
    size -= 0.25;
    doc.fontSize(size);
  }
  doc.text(text, x + pad, y, { width: maxW, align, lineBreak: false });
}

function drawCell(
  doc: PdfDoc,
  text: string,
  x: number,
  y: number,
  w: number,
  align: "left" | "right",
  font = "Helvetica-Bold",
): void {
  doc.font(font).fillColor("black");
  doc.text(text, x + 2, y, { width: w - 4, align, lineBreak: false });
}

function formatYearAmount(value: Money): string {
  return formatWhole(value);
}
