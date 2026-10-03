import { Writable } from "node:stream";
import { formatMoney, money } from "../../core/money.js";
import { calendarParts } from "../shared/dates.js";
import {
  CONTENT_W_LANDSCAPE,
  MARGIN,
  createA4PdfDocument,
  ensureBlockFits,
  type PdfDoc,
} from "../shared/layout.js";
import type { InvestmentPortfolioReport } from "./types.js";

const ROW_H = 13;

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
  const width = CONTENT_W_LANDSCAPE;
  let y = MARGIN;
  doc.font("Helvetica-Bold").fontSize(12).fillColor("black");
  doc.text(report.entity, MARGIN, y, { width, align: "center" });
  y += 16;
  doc.fontSize(11).text(report.title, MARGIN, y, { width, align: "center" });
  y += 22;
  y = drawHeader(doc, y);

  for (const section of report.sections) {
    let sectionTotal = 0;
    for (const group of section.groups) {
      for (const line of group.rows) {
        y = ensureBlockFits(doc, y, ROW_H);
        if (y === MARGIN) y = drawHeader(doc, y);
        writeRow(doc, y, [
          line.fileNo,
          line.institution,
          line.type,
          formatMoney(line.amount),
          line.interestRate !== undefined ? line.interestRate.toFixed(2) : "",
          line.period ?? "",
          line.maturityDate ? formatCalendar(line.maturityDate) : "",
        ]);
        y += ROW_H;
        sectionTotal += line.amount.toNumber();
      }
    }
    y = ensureBlockFits(doc, y, ROW_H);
    doc.font("Helvetica-Bold").fontSize(8);
    writeRow(doc, y, ["", section.totalLabel, "", formatMoney(money(sectionTotal)), "", "", ""], true);
    y += ROW_H + 6;
  }

  const investments = report.sections.reduce(
    (sum, section) =>
      sum + section.groups.reduce((inner, group) => inner + group.rows.reduce((n, row) => n + row.amount.toNumber(), 0), 0),
    0,
  );
  const savings = report.savings?.toNumber() ?? 0;
  const loans = report.loans?.toNumber() ?? 0;
  const footer = [
    ["Total Investments", investments],
    ["Savings A/C - DFCC BANK", savings],
    ["Sub Total", investments + savings],
    ["Loans to Members", loans],
    ["Total Portfolio", investments + savings + loans],
  ] as const;
  for (const [label, amount] of footer) {
    y = ensureBlockFits(doc, y, ROW_H);
    doc.font("Helvetica-Bold").fontSize(8);
    writeRow(doc, y, ["", label, "", formatMoney(money(amount)), "", "", ""], true);
    y += ROW_H;
  }
}

function drawHeader(doc: PdfDoc, y: number): number {
  doc.font("Helvetica-Bold").fontSize(8).fillColor("black");
  writeRow(doc, y, ["File", "Institution", "Type", "Amount (Rs.)", "Rate", "Period", "Maturity"], true);
  return y + ROW_H;
}

function writeRow(doc: PdfDoc, y: number, cells: string[], bold = false): void {
  const cols = [46, 170, 110, 100, 55, 80, 80];
  doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8);
  let x = MARGIN;
  cells.forEach((value, index) => {
    const align = index === 3 || index === 4 ? "right" : "left";
    doc.text(value, x, y, { width: cols[index]! - 4, align, lineBreak: false });
    x += cols[index]!;
  });
}

function formatCalendar(date: Date): string {
  const parts = calendarParts(date);
  return `${String(parts.day).padStart(2, "0")}/${String(parts.month).padStart(2, "0")}/${parts.year}`;
}
