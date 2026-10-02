import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatMoney } from "../../core/money.js";
import { periodWiseMaturityBarChartPng } from "../shared/chartImage.js";
import {
  CONTENT_W,
  MARGIN,
  createA4PdfDocument,
  drawBorderedDataRow,
  drawDoubleTableRule,
  drawPageNumber,
  drawReportHeader,
  drawTableHeadersBelowReportHeader,
  ensureBlockFits,
  type PdfDoc,
} from "../shared/layout.js";
import type { ScheduleC4Report } from "./types.js";

const ROW_H = 14;
const HEADER_H = 22;
const CHART_GAP = 18;
const YEAR_COL_W = 100;

function drawLoansComparison(doc: PdfDoc, report: ScheduleC4Report, startY: number): number {
  const cmp = report.loansComparison;
  if (!cmp) return startY;

  const labelW = 200;
  const amountW = 130;
  const width = labelW + amountW;
  const rowH = 16;
  const blockH = 18 + rowH * 3 + 10;
  let y = ensureBlockFits(doc, startY + 16, blockH);

  doc.font("Helvetica-Bold").fontSize(10).fillColor("black");
  doc.text("Loans to Members", MARGIN, y, { width: labelW, underline: true });
  doc.text("Rs.", MARGIN + labelW, y, { width: amountW, align: "right", underline: true });
  y += 18;

  doc.font("Helvetica").fontSize(9);
  for (const row of [
    { label: `As at ${cmp.asAtLabel}`, amount: formatMoney(cmp.asAtAmount) },
    { label: `As at ${cmp.compareLabel}`, amount: formatMoney(cmp.compareAmount) },
  ]) {
    doc.text(row.label, MARGIN, y, { width: labelW, lineBreak: false });
    doc.text(row.amount, MARGIN + labelW, y, { width: amountW, align: "right", lineBreak: false });
    y += rowH;
  }

  doc.moveTo(MARGIN, y).lineTo(MARGIN + width, y).lineWidth(0.6).stroke();
  y += 4;
  doc.font("Helvetica-Bold").fontSize(9);
  doc.text(cmp.direction, MARGIN, y, { width: labelW, lineBreak: false });
  doc.text(formatMoney(cmp.difference), MARGIN + labelW, y, {
    width: amountW,
    align: "right",
    lineBreak: false,
  });
  y += rowH;
  drawDoubleTableRule(doc, y, width);
  return y + 4;
}

function buildColumns(tableW: number) {
  return [
    { key: "year", label: "Maturing in", w: YEAR_COL_W, align: "left" as const },
    {
      key: "amount",
      label: "Total Maturity (Rs.)",
      w: tableW - YEAR_COL_W,
      align: "right" as const,
    },
  ];
}

export async function renderScheduleC4PdfBuffer(report: ScheduleC4Report): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderScheduleC4PdfToStream(report, collector);
  return Buffer.concat(chunks);
}

export async function renderScheduleC4Pdf(
  report: ScheduleC4Report,
  outputPath: string,
): Promise<void> {
  await renderScheduleC4PdfToStream(report, createWriteStream(outputPath));
}

async function renderScheduleC4PdfToStream(
  report: ScheduleC4Report,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = createA4PdfDocument();
    doc.pipe(stream);
    const tableW = CONTENT_W;
    const cols = buildColumns(tableW);

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
      width: tableW,
      titleUnderline: true,
    });

    let y = drawTableHeadersBelowReportHeader(doc, cols, tableW, {
      rowH: HEADER_H,
      fontSize: 7,
    });

    for (const row of report.years) {
      y = drawBorderedDataRow(
        doc,
        y,
        cols,
        { year: String(row.year), amount: formatMoney(row.amount) },
        ROW_H,
      );
    }

    y = drawBorderedDataRow(
      doc,
      y,
      cols,
      { year: "Total", amount: formatMoney(report.totalMaturities) },
      ROW_H,
      true,
    );
    drawDoubleTableRule(doc, y, tableW);
    y += 6;

    const footerRows: { label: string; amount?: string; bold?: boolean; double?: boolean }[] = [
      { label: "Savings A/C", amount: report.savings ? formatMoney(report.savings) : "" },
      {
        label: "Loans to Members at 10%",
        amount: report.loans ? formatMoney(report.loans) : "",
      },
      {
        label: "Total Investments",
        amount: report.totalPortfolio ? formatMoney(report.totalPortfolio) : "",
        bold: true,
        double: true,
      },
    ];

    for (const row of footerRows) {
      y = drawBorderedDataRow(
        doc,
        y,
        cols,
        { year: row.label, amount: row.amount ?? "" },
        ROW_H,
        row.bold,
      );
      if (row.double) drawDoubleTableRule(doc, y, tableW);
    }

    y += CHART_GAP;

    if (report.years.length > 0) {
      const chart = periodWiseMaturityBarChartPng(
        report.years.map((y) => ({ year: y.year, total: y.amount.toNumber() })),
        { width: 500, height: 300, colors: report.chartColors },
      );
      y = ensureBlockFits(doc, y, chart.height);
      const chartX = MARGIN + (tableW - chart.width) / 2;
      doc.image(chart.buffer, chartX, y, { width: chart.width, height: chart.height });
      y += chart.height;
    }

    y = drawLoansComparison(doc, report, y);

    if (report.pageNumber > 0) {
      drawPageNumber(doc, report.pageNumber, tableW);
    }

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}
