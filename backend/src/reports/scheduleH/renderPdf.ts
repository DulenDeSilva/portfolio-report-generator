import PDFDocument from "pdfkit";
import { Writable } from "node:stream";
import { createWriteStream } from "node:fs";
import { formatMoney } from "../../core/money.js";
import type { ScheduleHReport } from "./types.js";
import { drawPieChart, slicesFromValues } from "../shared/charts.js";
import {
  CONTENT_W,
  MARGIN,
  drawPageNumber,
  drawReportHeader,
  formatPercent,
  type PdfDoc,
} from "../shared/layout.js";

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
    let y = doc.y + 8;

    doc.font("Helvetica-Bold").fontSize(7);
    doc.text("Rs.", MARGIN + 200, y, { width: 80, align: "right" });
    doc.text("%", MARGIN + 290, y, { width: 40, align: "right" });
    doc.text("%", MARGIN + 340, y, { width: 40, align: "right" });
    y += 12;

    y = sectionHeader(doc, y, "Investments in Government Institutions");
    y = lineItem(doc, y, "Treasury Bonds", report.government.treasuryBonds);
    if (report.government.fixedDeposits.length) {
      y = subHeader(doc, y, "Fixed Deposits");
      for (const row of report.government.fixedDeposits) y = lineItem(doc, y, row.institution, row.amount, 12);
    }
    if (report.government.repos.length) {
      y = subHeader(doc, y, "Repo");
      for (const row of report.government.repos) y = lineItem(doc, y, row.institution, row.amount, 12);
    }
    y = blockTotal(doc, y, report.government.subtotal, report.government.pctPortfolio, report.government.pctInvestments);

    y = sectionHeader(doc, y, report.commercialFixedDeposits.title);
    for (const row of report.commercialFixedDeposits.rows) {
      y = lineItem(doc, y, row.institution, row.amount, 8);
    }
    y = blockTotal(
      doc,
      y,
      report.commercialFixedDeposits.subtotal,
      report.commercialFixedDeposits.pctPortfolio,
      report.commercialFixedDeposits.pctInvestments,
    );

    y = sectionHeader(doc, y, report.commercialRepos.title);
    for (const row of report.commercialRepos.rows) y = lineItem(doc, y, row.institution, row.amount, 8);
    y = blockTotal(
      doc,
      y,
      report.commercialRepos.subtotal,
      report.commercialRepos.pctPortfolio,
      report.commercialRepos.pctInvestments,
    );

    y = sectionHeader(doc, y, report.commercialDebentures.title);
    for (const row of report.commercialDebentures.rows) y = lineItem(doc, y, row.institution, row.amount, 8);
    y = blockTotal(
      doc,
      y,
      report.commercialDebentures.subtotal,
      report.commercialDebentures.pctPortfolio,
      report.commercialDebentures.pctInvestments,
    );

    y = summaryRow(doc, y, "Savings A/C - DFCC Bank (Money Market A/C)", report.savings.amount, report.savings.pctPortfolio, report.savings.pctInvestments);
    y = summaryRow(doc, y, "Total Investments", report.totalInvestments, undefined, 1, true);
    y = summaryRow(doc, y, "Loans to Members", report.loans.amount, report.loans.pctPortfolio);
    y = summaryRow(doc, y, "Total Portfolio", report.totalPortfolio, 1, undefined, true);

    // Pie chart sits below the table so it never overlaps the figures.
    const slices = slicesFromValues(
      report.chart.map((c) => c.label),
      report.chart.map((c) => c.amount.toNumber()),
    );
    const chartTop = y + 30;
    doc.font("Helvetica-Bold").fontSize(8).fillColor("black");
    doc.text("Portfolio composition", MARGIN, chartTop - 14);
    drawPieChart(doc, MARGIN + 75, chartTop + 65, 60, slices);

    drawPageNumber(doc, report.pageNumber);
    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}

function sectionHeader(doc: PdfDoc, y: number, title: string): number {
  doc.font("Helvetica-Bold").fontSize(8).text(title, MARGIN, y);
  return y + 12;
}

function subHeader(doc: PdfDoc, y: number, title: string): number {
  doc.font("Helvetica-Bold").fontSize(7).text(title, MARGIN + 8, y);
  return y + 10;
}

function lineItem(
  doc: PdfDoc,
  y: number,
  label: string,
  amount: import("../../core/money.js").Money,
  indent = 0,
): number {
  doc.font("Helvetica").fontSize(7);
  doc.text(label, MARGIN + indent, y, { width: 190 - indent });
  doc.text(formatMoney(amount), MARGIN + 200, y, { width: 80, align: "right" });
  return y + 10;
}

function blockTotal(
  doc: PdfDoc,
  y: number,
  amount: import("../../core/money.js").Money,
  pctPort: number,
  pctInv: number,
): number {
  doc.font("Helvetica-Bold").fontSize(7);
  doc.text(formatMoney(amount), MARGIN + 200, y, { width: 80, align: "right" });
  doc.text(formatPercent(pctPort), MARGIN + 290, y, { width: 40, align: "right" });
  doc.text(formatPercent(pctInv), MARGIN + 340, y, { width: 40, align: "right" });
  return y + 12;
}

function summaryRow(
  doc: PdfDoc,
  y: number,
  label: string,
  amount: import("../../core/money.js").Money,
  pctPort?: number,
  pctInv?: number,
  bold = false,
): number {
  doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(7);
  doc.text(label, MARGIN, y, { width: 190 });
  doc.text(formatMoney(amount), MARGIN + 200, y, { width: 80, align: "right" });
  if (pctPort !== undefined) doc.text(formatPercent(pctPort), MARGIN + 290, y, { width: 40, align: "right" });
  if (pctInv !== undefined) doc.text(formatPercent(pctInv), MARGIN + 340, y, { width: 40, align: "right" });
  return y + 12;
}
