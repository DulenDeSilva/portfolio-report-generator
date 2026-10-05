import { Writable } from "node:stream";
import { formatWhole, money, wholeRupees } from "../../core/money.js";
import { calendarParts } from "../shared/dates.js";
import {
  CONTENT_W_LANDSCAPE,
  MARGIN,
  createA4PdfDocument,
  FONT,
  drawBorderedDataRow,
  drawTableDataCells,
  drawTwoRowTableHeaders,
  ensureBlockFits,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import { ratePercentPoints } from "../shared/rates.js";
import type { InvestmentPortfolioLine, InvestmentPortfolioReport } from "./types.js";

const ROW_H = 14;
const TOTAL_ROW_H = 26;
const GRAND_ROW_H = 30;
const TOTAL_GAP = 8;
const TABLE_W = CONTENT_W_LANDSCAPE;
const SECTION_FILL = "#E8F0FA";
const SECTION_AMOUNT_FILL = "#C5D8F0";
const GRAND_FILL = "#D6E3F0";
const GRAND_AMOUNT_FILL = "#1F4E78";

const COLS: PdfColumn[] = [
  { key: "file", label: "FILE", label2: "NO.", w: 40, align: "left", headerAlign: "center" },
  { key: "institution", label: "NAME OF", label2: "INSTITUTION", w: 150, align: "left", headerAlign: "center" },
  { key: "type", label: "TYPE OF", label2: "INVESTMENT", w: 64, align: "left", headerAlign: "center" },
  { key: "amount", label: "AMOUNT", label2: "(Rs.)", w: 88, align: "right", headerAlign: "center" },
  { key: "total", label: "TOTAL", label2: "(Rs.)", w: 88, align: "right", headerAlign: "center" },
  { key: "rate", label: "INT.", label2: "RATE (%)", w: 48, align: "right", headerAlign: "center" },
  { key: "period", label: "PERIOD", w: 70, align: "center", headerAlign: "center" },
  { key: "coupon", label: "COUPON", label2: "RATE (%)", w: 54, align: "right", headerAlign: "center" },
  { key: "start", label: "START", label2: "DATE", w: 80, align: "center", headerAlign: "center" },
  { key: "maturity", label: "MATURITY", label2: "DATE", w: 103.89, align: "center", headerAlign: "center" },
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
      let groupTotal = 0;
      for (const line of group.rows) {
        y = nextRow(doc, y);
        y = drawBorderedDataRow(doc, y, COLS, lineCells(line), ROW_H);
        const rupees = wholeRupees(line.amount);
        groupTotal += rupees;
        sectionTotal += rupees;
      }
      y = drawTotalRow(doc, y, totalCells("", groupTotal), "group");
    }
    y = drawTotalRow(doc, y, totalCells(section.totalLabel, sectionTotal), "section");
  }

  const investments = report.sections.reduce(
    (sum, section) =>
      sum +
      section.groups.reduce(
        (inner, group) => inner + group.rows.reduce((n, row) => n + wholeRupees(row.amount), 0),
        0,
      ),
    0,
  );
  const savings = report.savings ? wholeRupees(report.savings) : 0;
  const loans = report.loans ? wholeRupees(report.loans) : 0;
  const footer: [string, number, TotalKind][] = [
    ["Total Investments", investments, "grand"],
    ["Savings A/C - DFCC BANK", savings, "section"],
    ["Sub Total", investments + savings, "grand"],
    ["Loans to Members", loans, "section"],
    ["Total Portfolio", investments + savings + loans, "grand"],
  ];
  for (const [label, amount, kind] of footer) {
    y = drawTotalRow(doc, y, totalCells(label, amount), kind);
  }
}

type TotalKind = "group" | "section" | "grand";

function drawTotalRow(
  doc: PdfDoc,
  y: number,
  cells: Record<string, string>,
  kind: TotalKind,
): number {
  const rowH = kind === "group" ? 20 : kind === "grand" ? GRAND_ROW_H : TOTAL_ROW_H;
  const gap = kind === "group" ? 0 : TOTAL_GAP;
  y = ensureBlockFits(doc, y, gap + rowH, (page) => drawTwoRowTableHeaders(page, MARGIN, COLS, TABLE_W));
  y += gap;

  const totalBox = columnBox("total");
  doc.save();
  if (kind !== "group") {
    doc.rect(MARGIN, y, TABLE_W, rowH).fill(kind === "grand" ? GRAND_FILL : SECTION_FILL);
  }
  doc.rect(totalBox.x, y, totalBox.w, rowH).fill(kind === "grand" ? GRAND_AMOUNT_FILL : SECTION_AMOUNT_FILL);
  doc.restore();

  doc.save();
  doc.lineWidth(kind === "grand" ? 1 : 0.6).strokeColor("black");
  doc.rect(MARGIN, y, TABLE_W, rowH).stroke();
  let x = MARGIN;
  for (let i = 0; i < COLS.length - 1; i++) {
    x += COLS[i].w;
    doc.moveTo(x, y).lineTo(x, y + rowH).stroke();
  }
  doc.restore();

  drawTableDataCells(doc, y, COLS, cells, rowH, true, kind === "grand" ? 9 : FONT.tableData + 1);
  if (kind === "grand" && cells.total) {
    doc.font("Helvetica-Bold").fontSize(9).fillColor("white");
    const textH = doc.heightOfString(cells.total, { width: totalBox.w - 6, align: "right", lineBreak: false });
    doc.text(cells.total, totalBox.x + 3, y + Math.max(3, (rowH - textH) / 2), {
      width: totalBox.w - 6,
      align: "right",
      lineBreak: false,
    });
    doc.fillColor("black");
  }
  return y + rowH;
}

function nextRow(doc: PdfDoc, y: number): number {
  return ensureBlockFits(doc, y, ROW_H, (page) => drawTwoRowTableHeaders(page, MARGIN, COLS, TABLE_W));
}

function columnBox(key: string): { x: number; w: number } {
  let x = MARGIN;
  for (const col of COLS) {
    if (col.key === key) return { x, w: col.w };
    x += col.w;
  }
  return { x: MARGIN, w: 0 };
}

function lineCells(line: InvestmentPortfolioLine): Record<string, string> {
  return {
    file: line.fileNo,
    institution: line.institution,
    type: line.type,
    amount: formatWhole(line.amount),
    total: "",
    rate: line.interestRate !== undefined ? ratePercentPoints(line.interestRate).toFixed(2) : "",
    period: line.period ?? "",
    coupon: line.couponRate !== undefined ? `${ratePercentPoints(line.couponRate).toFixed(2)}%` : "",
    start: line.startDate ? formatCalendar(line.startDate) : "",
    maturity: line.maturityDate ? formatCalendar(line.maturityDate) : "",
  };
}

function totalCells(label: string, amount: number): Record<string, string> {
  return {
    file: "",
    institution: label,
    type: "",
    amount: "",
    total: formatWhole(money(amount)),
    rate: "",
    period: "",
    coupon: "",
    start: "",
    maturity: "",
  };
}

function formatCalendar(date: Date): string {
  const parts = calendarParts(date);
  return `${String(parts.day).padStart(2, "0")}/${String(parts.month).padStart(2, "0")}/${parts.year}`;
}
