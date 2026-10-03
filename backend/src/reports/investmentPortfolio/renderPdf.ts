import { Writable } from "node:stream";
import { formatMoney, money } from "../../core/money.js";
import { calendarParts } from "../shared/dates.js";
import {
  CONTENT_W_LANDSCAPE,
  MARGIN,
  createA4PdfDocument,
  drawBorderedDataRow,
  drawTwoRowTableHeaders,
  ensureBlockFits,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import type { InvestmentPortfolioLine, InvestmentPortfolioReport } from "./types.js";

const ROW_H = 14;
const TABLE_W = CONTENT_W_LANDSCAPE;

const COLS: PdfColumn[] = [
  { key: "file", label: "FILE", label2: "NO.", w: 48, align: "left", headerAlign: "center" },
  { key: "institution", label: "NAME OF", label2: "INSTITUTION", w: 175, align: "left", headerAlign: "center" },
  { key: "type", label: "TYPE OF", label2: "INVESTMENT", w: 95, align: "left", headerAlign: "center" },
  { key: "amount", label: "AMOUNT", label2: "(Rs.)", w: 108, align: "right", headerAlign: "center" },
  { key: "rate", label: "INT.", label2: "RATE (%)", w: 58, align: "right", headerAlign: "center" },
  { key: "period", label: "PERIOD", w: 90, align: "center", headerAlign: "center" },
  { key: "start", label: "START", label2: "DATE", w: 106, align: "center", headerAlign: "center" },
  { key: "maturity", label: "MATURITY", label2: "DATE", w: 105.89, align: "center", headerAlign: "center" },
];

export async function renderInvestmentPortfolioPdfBuffer(
  report: InvestmentPortfolioReport,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  const doc = createA4PdfDocument(true);
  doc.pipe(collector);
  drawPortfolio(doc, report);
  doc.end();
  await new Promise<void>((resolve, reject) => {
    collector.on("finish", () => resolve());
    collector.on("error", reject);
    doc.on("error", reject);
  });
  return Buffer.concat(chunks);
}

function drawPortfolio(doc: PdfDoc, report: InvestmentPortfolioReport): void {
  let y = MARGIN;
  doc.font("Helvetica-Bold").fontSize(12).fillColor("black");
  doc.text(report.entity, MARGIN, y, { width: TABLE_W, align: "center" });
  y += 16;
  doc.fontSize(11).text(report.title, MARGIN, y, { width: TABLE_W, align: "center" });
  y += 20;
  y = drawTwoRowTableHeaders(doc, y, COLS, TABLE_W);

  for (const section of report.sections) {
    let sectionTotal = 0;
    for (const group of section.groups) {
      for (const line of group.rows) {
        y = nextRow(doc, y);
        y = drawBorderedDataRow(doc, y, COLS, lineCells(line), ROW_H);
        sectionTotal += line.amount.toNumber();
      }
    }
    y = nextRow(doc, y);
    y = drawBorderedDataRow(
      doc,
      y,
      COLS,
      totalCells(section.totalLabel, sectionTotal),
      ROW_H,
      true,
    );
  }

  const investments = report.sections.reduce(
    (sum, section) =>
      sum +
      section.groups.reduce(
        (inner, group) => inner + group.rows.reduce((n, row) => n + row.amount.toNumber(), 0),
        0,
      ),
    0,
  );
  const savings = report.savings?.toNumber() ?? 0;
  const loans = report.loans?.toNumber() ?? 0;
  const footer: [string, number][] = [
    ["Total Investments", investments],
    ["Savings A/C - DFCC BANK", savings],
    ["Sub Total", investments + savings],
    ["Loans to Members", loans],
    ["Total Portfolio", investments + savings + loans],
  ];
  for (const [label, amount] of footer) {
    y = nextRow(doc, y);
    y = drawBorderedDataRow(doc, y, COLS, totalCells(label, amount), ROW_H, true);
  }
}

function nextRow(doc: PdfDoc, y: number): number {
  return ensureBlockFits(doc, y, ROW_H, (page) => drawTwoRowTableHeaders(page, MARGIN, COLS, TABLE_W));
}

function lineCells(line: InvestmentPortfolioLine): Record<string, string> {
  return {
    file: line.fileNo,
    institution: line.institution,
    type: line.type,
    amount: formatMoney(line.amount),
    rate: line.interestRate !== undefined ? line.interestRate.toFixed(2) : "",
    period: line.period ?? "",
    start: line.startDate ? formatCalendar(line.startDate) : "",
    maturity: line.maturityDate ? formatCalendar(line.maturityDate) : "",
  };
}

function totalCells(label: string, amount: number): Record<string, string> {
  return {
    file: "",
    institution: label,
    type: "",
    amount: formatMoney(money(amount)),
    rate: "",
    period: "",
    start: "",
    maturity: "",
  };
}

function formatCalendar(date: Date): string {
  const parts = calendarParts(date);
  return `${String(parts.day).padStart(2, "0")}/${String(parts.month).padStart(2, "0")}/${parts.year}`;
}
