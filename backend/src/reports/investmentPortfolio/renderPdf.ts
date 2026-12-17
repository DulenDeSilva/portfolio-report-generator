import { Writable } from "node:stream";
import { formatWhole, money, wholeRupees } from "../../core/money.js";
import { calendarParts } from "../shared/dates.js";
import {
  CONTENT_W,
  MARGIN,
  MARGIN_LEFT,
  measureTableRowHeight,
  centeredTableLeft,
  fitColumnsToContent,
  createA4PdfDocument,
  FONT,
  drawBorderedDataRow,
  drawTableDataCells,
  ensureBlockFits,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import { layoutPx } from "../shared/reportFont.js";
import { ratePercentPoints } from "../shared/rates.js";
import type { InvestmentPortfolioLine, InvestmentPortfolioReport } from "./types.js";

const ROW_H = 14;
const TOTAL_ROW_H = 26;
const GRAND_ROW_H = 30;
const TOTAL_GAP = 8;
const PAGE_W = CONTENT_W;
const SECTION_FILL = "#E8F0FA";
const SECTION_AMOUNT_FILL = "#C5D8F0";
const GRAND_FILL = "#D6E3F0";
const GRAND_AMOUNT_FILL = "#1F4E78";

const COLS: PdfColumn[] = fitColumnsToContent([
  { key: "file", label: "FILE", label2: "NO.", w: 46, align: "left", headerAlign: "center" },
  { key: "institution", label: "NAME OF", label2: "INSTITUTION", w: 88, align: "left", headerAlign: "center" },
  { key: "type", label: "TYPE OF", label2: "INVESTMENT", w: 57, align: "left", headerAlign: "center" },
  { key: "amount", label: "AMOUNT", label2: "(Rs)", w: 59, align: "right", headerAlign: "center" },
  { key: "total", label: "TOTAL", label2: "(Rs)", w: 74, align: "right", headerAlign: "center" },
  { key: "rate", label: "INT.", label2: "RATE (%)", w: 43, align: "right", headerAlign: "center" },
  { key: "period", label: "PERIOD", w: 40, align: "center", headerAlign: "center" },
  { key: "coupon", label: "COUPON", label2: "RATE (%)", w: 42, align: "right", headerAlign: "center" },
  { key: "start", label: "START", label2: "DATE", w: 42, align: "center", headerAlign: "center" },
  { key: "maturity", label: "MATURITY", label2: "DATE", w: 47, align: "center", headerAlign: "center" },
]);
const TABLE_W = COLS.reduce((sum, col) => sum + col.w, 0);
const TABLE_X = centeredTableLeft(TABLE_W, PAGE_W);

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
  const doc = createA4PdfDocument();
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
  doc.text(report.entity, MARGIN_LEFT, y, { width: PAGE_W, align: "center" });
  y += 16;
  doc.fontSize(11).text(report.title, MARGIN_LEFT, y, { width: PAGE_W, align: "center" });
  y += 20;
  y = drawPortfolioHeaders(doc, y);

  for (const section of report.sections) {
    let sectionTotal = 0;
    for (const group of section.groups) {
      let groupTotal = 0;
      for (const line of group.rows) {
        const cells = lineCells(line);
        const measured = measureTableRowHeight(doc, COLS, cells, ROW_H, false, 7);
        const rowH = measured > ROW_H + 4 ? measured : ROW_H;
        y = nextRow(doc, y, rowH);
        y = drawBorderedDataRow(doc, y, COLS, cells, rowH, false, 7, TABLE_X);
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
  y = ensureBlockFits(doc, y, gap + rowH, (page) => drawPortfolioHeaders(page, MARGIN));
  y += gap;

  const totalBox = columnBox("total");
  doc.save();
  if (kind !== "group") {
    doc.rect(TABLE_X, y, TABLE_W, rowH).fill(kind === "grand" ? GRAND_FILL : SECTION_FILL);
  }
  doc.rect(totalBox.x, y, totalBox.w, rowH).fill(kind === "grand" ? GRAND_AMOUNT_FILL : SECTION_AMOUNT_FILL);
  doc.restore();

  doc.save();
  doc.lineWidth(kind === "grand" ? 1 : 0.6).strokeColor("black");
  doc.rect(TABLE_X, y, TABLE_W, rowH).stroke();
  let x = TABLE_X;
  for (let i = 0; i < COLS.length - 1; i++) {
    x += COLS[i].w;
    doc.moveTo(x, y).lineTo(x, y + rowH).stroke();
  }
  doc.restore();

  drawTableDataCells(doc, y, COLS, cells, rowH, true, kind === "grand" ? 9 : FONT.tableData + 1, TABLE_X);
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

function nextRow(doc: PdfDoc, y: number, rowH = ROW_H): number {
  return ensureBlockFits(doc, y, rowH, (page) => drawPortfolioHeaders(page, MARGIN));
}

/** Two header lines, each label centered in its cell, matching the board portfolio. */
function drawPortfolioHeaders(doc: PdfDoc, y: number): number {
  const lineH = Math.max(layoutPx(14), 14);
  const height = lineH * 2;
  const pad = 4;
  const fontSize = fittedHeaderSize(doc, pad);

  doc.save();
  doc.lineWidth(0.6).strokeColor("black");
  doc.rect(TABLE_X, y, TABLE_W, height).stroke();
  let x = TABLE_X;
  for (let i = 0; i < COLS.length - 1; i++) {
    x += COLS[i].w;
    doc.moveTo(x, y).lineTo(x, y + height).stroke();
  }
  doc.moveTo(TABLE_X, y + lineH).lineTo(TABLE_X + TABLE_W, y + lineH).stroke();
  doc.restore();

  doc.font("Helvetica-Bold").fontSize(fontSize).fillColor("black");
  x = TABLE_X;
  for (const col of COLS) {
    const textW = col.w - pad * 2;
    placeHeaderLine(doc, col.label, x + pad, y, textW, lineH);
    if (col.label2) placeHeaderLine(doc, col.label2, x + pad, y + lineH, textW, lineH);
    x += col.w;
  }
  doc.font("Helvetica");
  return y + height;
}

function fittedHeaderSize(doc: PdfDoc, pad: number): number {
  let size = FONT.tableHeader;
  for (let attempt = 0; attempt < 8; attempt++) {
    doc.font("Helvetica-Bold").fontSize(size);
    const overflows = COLS.some((col) => {
      const maxW = col.w - pad * 2;
      return (
        doc.widthOfString(col.label) > maxW ||
        (col.label2 !== undefined && doc.widthOfString(col.label2) > maxW)
      );
    });
    if (!overflows) return size;
    size -= 0.5;
  }
  return size;
}

function placeHeaderLine(doc: PdfDoc, text: string, x: number, y: number, width: number, lineH: number): void {
  const textH = doc.heightOfString(text, { width, align: "center", lineBreak: false });
  doc.text(text, x, y + Math.max(1, (lineH - textH) / 2), {
    width,
    align: "center",
    lineBreak: false,
  });
}

function columnBox(key: string): { x: number; w: number } {
  let x = TABLE_X;
  for (const col of COLS) {
    if (col.key === key) return { x, w: col.w };
    x += col.w;
  }
  return { x: MARGIN_LEFT, w: 0 };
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
