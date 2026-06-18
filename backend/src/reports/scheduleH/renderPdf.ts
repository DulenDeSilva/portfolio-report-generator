import PDFDocument from "pdfkit";
import { Writable } from "node:stream";
import { createWriteStream } from "node:fs";
import { type Money, formatWhole } from "../../core/money.js";
import type { ScheduleHReport } from "./types.js";
import { drawPieChart, slicesFromValues } from "../shared/charts.js";
import {
  MARGIN,
  drawPageNumber,
  drawReportHeader,
  formatPercent,
  type PdfDoc,
} from "../shared/layout.js";

// Column geometry (A4 portrait, content 28..567).
const LABEL_X = MARGIN;
const EQ_X = 198;
const AMT_X = 206;
const AMT_W = 86; // ends 292
const SUB_X = 298;
const SUB_W = 92; // ends 390
const PCT_PORT_X = 394;
const PCT_INV_X = 436;
const PCT_W = 38;
const CALLOUT_X = 482;
const ROW_H = 12;

export async function renderScheduleHPdfBuffer(report: ScheduleHReport): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderScheduleHPdfToStream(report, collector);
  return Buffer.concat(chunks);
}

export async function renderScheduleHPdf(
  report: ScheduleHReport,
  outputPath: string,
): Promise<void> {
  await renderScheduleHPdfToStream(report, createWriteStream(outputPath));
}

async function renderScheduleHPdfToStream(
  report: ScheduleHReport,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: MARGIN });
    doc.pipe(stream);

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
    });
    let y = doc.y + 10;

    // Column headers.
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor("black");
    doc.text("Rs.", SUB_X, y, { width: SUB_W, align: "right" });
    doc.text("%", PCT_PORT_X, y, { width: PCT_W, align: "right" });
    doc.text("%", PCT_INV_X, y, { width: PCT_W, align: "right" });
    y += ROW_H + 2;

    // --- Government Institutions block ---
    const govTop = y;
    y = sectionHeader(doc, y, "Investments in Government Institutions");
    y = amountRow(doc, y, "Treasury Bonds", report.government.treasuryBonds, 8);
    if (report.government.fixedDeposits.length) {
      y = subHeader(doc, y, "Fixed Deposits");
      for (const row of report.government.fixedDeposits) y = amountRow(doc, y, row.institution, row.amount, 16);
    }
    if (report.government.repos.length) {
      y = subHeader(doc, y, "Repo");
      for (const row of report.government.repos) y = amountRow(doc, y, row.institution, row.amount, 16);
    }
    const govSubY = y;
    y = subtotalRow(doc, y, report.government.subtotal, report.government.pctPortfolio, report.government.pctInvestments);
    drawGovtCallout(doc, govTop, govSubY, report.minimumGovtLimit);

    // --- Commercial blocks ---
    y = commercialBlock(doc, y, report.commercialFixedDeposits);
    y = commercialBlock(doc, y, report.commercialRepos);
    y = commercialBlock(doc, y, report.commercialDebentures);

    // --- Closing summary rows ---
    y += 4;
    y = summaryRow(doc, y, "Savings A/C - DFCC Bank (Money Market A/C)", report.savings.amount, {
      pctPort: report.savings.pctPortfolio,
      pctInv: report.savings.pctInvestments,
    });
    y = summaryRow(doc, y, "Total Investments", report.totalInvestments, { pctInv: 1, bold: true, rule: true });
    y = summaryRow(doc, y, "Loans to Members", report.loans.amount, { pctPort: report.loans.pctPortfolio });
    y = summaryRow(doc, y, "Total Portfolio", report.totalPortfolio, { pctPort: 1, bold: true, rule: true });

    drawPageNumber(doc, report.pageNumber);

    // --- Page 2: % of Total Portfolio summary + pie chart ---
    doc.addPage();
    drawSummaryPage(doc, report);
    drawPageNumber(doc, report.pageNumber, 539, 1);

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}

function sectionHeader(doc: PdfDoc, y: number, title: string): number {
  doc.font("Helvetica-Bold").fontSize(8).fillColor("black").text(title, LABEL_X, y);
  return y + ROW_H;
}

function subHeader(doc: PdfDoc, y: number, title: string): number {
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor("black").text(title, LABEL_X + 8, y);
  return y + ROW_H;
}

function amountRow(doc: PdfDoc, y: number, label: string, amount: Money, indent: number): number {
  doc.font("Helvetica").fontSize(7.5).fillColor("black");
  doc.text(label, LABEL_X + indent, y, { width: EQ_X - LABEL_X - indent - 2 });
  doc.text("=", EQ_X, y);
  doc.font("Helvetica-Oblique").fontSize(7.5);
  doc.text(formatWhole(amount), AMT_X, y, { width: AMT_W, align: "right" });
  return y + ROW_H;
}

function subtotalRow(doc: PdfDoc, y: number, amount: Money, pctPort: number, pctInv: number): number {
  // Rule above the subtotal amount.
  doc.moveTo(SUB_X, y - 1).lineTo(SUB_X + SUB_W, y - 1).strokeColor("black").lineWidth(0.5).stroke();
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor("black");
  doc.text(formatWhole(amount), SUB_X, y + 1, { width: SUB_W, align: "right" });
  doc.text(formatPercent(pctPort), PCT_PORT_X, y + 1, { width: PCT_W, align: "right" });
  doc.text(formatPercent(pctInv), PCT_INV_X, y + 1, { width: PCT_W, align: "right" });
  return y + ROW_H + 4;
}

function commercialBlock(
  doc: PdfDoc,
  y: number,
  block: { title: string; rows: { institution: string; amount: Money }[]; subtotal: Money; pctPortfolio: number; pctInvestments: number },
): number {
  y = sectionHeader(doc, y, block.title);
  for (const row of block.rows) y = amountRow(doc, y, row.institution, row.amount, 8);
  return subtotalRow(doc, y, block.subtotal, block.pctPortfolio, block.pctInvestments);
}

function summaryRow(
  doc: PdfDoc,
  y: number,
  label: string,
  amount: Money,
  opts: { pctPort?: number; pctInv?: number; bold?: boolean; rule?: boolean } = {},
): number {
  if (opts.rule) {
    doc.moveTo(SUB_X, y - 1).lineTo(SUB_X + SUB_W, y - 1).strokeColor("black").lineWidth(0.5).stroke();
  }
  doc.font(opts.bold ? "Helvetica-Bold" : "Helvetica").fontSize(7.5).fillColor("black");
  doc.text(label, LABEL_X, y, { width: EQ_X - LABEL_X - 2 });
  doc.text("=", EQ_X, y);
  doc.text(formatWhole(amount), SUB_X, y, { width: SUB_W, align: "right" });
  if (opts.pctPort !== undefined) doc.text(formatPercent(opts.pctPort), PCT_PORT_X, y, { width: PCT_W, align: "right" });
  if (opts.pctInv !== undefined) doc.text(formatPercent(opts.pctInv), PCT_INV_X, y, { width: PCT_W, align: "right" });
  return y + ROW_H + (opts.rule ? 2 : 0);
}

/** Vertical "Minimum Limit as per Govt. Regulations" label + arrow + limit. */
function drawGovtCallout(doc: PdfDoc, topY: number, subY: number, limit: number): void {
  const cx = CALLOUT_X + 26;
  const cy = (topY + subY) / 2;
  const span = Math.max(subY - topY, 50);

  doc.save();
  doc.rotate(-90, { origin: [cx, cy] });
  doc.font("Helvetica-Bold").fontSize(5.5).fillColor("#555");
  doc.text("Minimum Limit as per Govt. Regulations", cx - span / 2, cy - 14, {
    width: span,
    align: "center",
  });
  doc.restore();

  // Down arrow pointing to the limit value, drawn at the subtotal row.
  const ax = CALLOUT_X + 14;
  doc.save();
  doc.fillColor("#555");
  doc.moveTo(ax, subY - 10).lineTo(ax + 10, subY - 10).lineTo(ax + 5, subY - 3).closePath().fill();
  doc.restore();

  doc.font("Helvetica-Bold").fontSize(8).fillColor("black");
  doc.text(`${formatPercent(limit).replace(".00", "")}`, CALLOUT_X + 22, subY, { width: 50, align: "left" });
}

function drawSummaryPage(doc: PdfDoc, report: ScheduleHReport): void {
  doc.fillColor("black").font("Helvetica-Bold").fontSize(11);
  doc.text(report.entity, MARGIN, MARGIN, { width: 539, align: "center" });
  doc.fontSize(10).text(report.title, { width: 539, align: "center" });

  let y = doc.y + 18;
  doc.font("Helvetica-Bold").fontSize(10).text("Investments as a % of Total Portfolio", MARGIN, y, {
    underline: true,
  });
  y += 22;

  const colLabel = MARGIN;
  const colRsRight = 360;
  const colRsX = 250;
  const colPctX = 380;
  const colPctW = 90;

  doc.font("Helvetica-Bold").fontSize(8);
  doc.text("Rs.", colRsX, y, { width: colRsRight - colRsX, align: "right" });
  doc.text("Percentage", colPctX, y, { width: colPctW, align: "right" });
  y += 16;
  doc.moveTo(MARGIN, y - 2).lineTo(colPctX + colPctW, y - 2).strokeColor("black").lineWidth(0.5).stroke();

  for (const row of report.summary) {
    doc.font("Helvetica-Bold").fontSize(8).text(row.label, colLabel, y, { width: colRsX - colLabel - 6 });
    doc.font("Helvetica-Oblique").text(formatWhole(row.amount), colRsX, y, {
      width: colRsRight - colRsX,
      align: "right",
    });
    doc.font("Helvetica-Oblique").text(formatPercent(row.share), colPctX, y, {
      width: colPctW,
      align: "right",
    });
    y += 15;
  }

  doc.moveTo(MARGIN, y - 1).lineTo(colPctX + colPctW, y - 1).strokeColor("black").lineWidth(0.5).stroke();
  doc.font("Helvetica-Bold").fontSize(8.5);
  doc.text("Grand Total", colLabel, y + 2, { width: colRsX - colLabel - 6 });
  doc.text(formatWhole(report.totalPortfolio), colRsX, y + 2, { width: colRsRight - colRsX, align: "right" });
  doc.text(formatPercent(1), colPctX, y + 2, { width: colPctW, align: "right" });
  y += 28;

  // Pie chart titled like the source sheet.
  doc.font("Helvetica-Bold").fontSize(10).fillColor("black");
  doc.text("Investments as a % of Total Portfolio", MARGIN, y);
  y += 18;
  const slices = slicesFromValues(
    report.summary.map((s) => s.label),
    report.summary.map((s) => s.amount.toNumber()),
  );
  drawPieChart(doc, MARGIN + 95, y + 95, 90, slices);
}
