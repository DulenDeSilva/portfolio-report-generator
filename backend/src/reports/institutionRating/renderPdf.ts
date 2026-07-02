import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatWhole, type Money } from "../../core/money.js";
import { pieChartPng } from "../shared/chartImage.js";
import {
  CONTENT_W_LANDSCAPE,
  MARGIN,
  createA4PdfDocument,
  drawBorderedDataRow,
  drawDoubleTableRule,
  drawPageNumber,
  drawReportHeader,
  drawTableHeadersBelowReportHeader,
  ensureBlockFits,
  formatPercent,
} from "../shared/layout.js";
import { formatPortfolioShare } from "../shared/portfolioBreakdown.js";
import type { InstitutionRatingReport } from "./types.js";

const ROW_H = 12;
const HEADER_H = 32;
const CHART_GAP = 12;

function moneyCell(value: Money): string {
  return value.isZero() ? "" : formatWhole(value);
}

function buildColumns() {
  const tableW = CONTENT_W_LANDSCAPE;
  const instW = 78;
  const ratingW = 44;
  const agreedW = 48;
  const amountW = 62;
  const pctW = 52;
  const fixed = instW + ratingW * 2 + amountW * 7 + pctW;
  const instExtra = Math.max(0, tableW - fixed);
  return [
    { key: "institution", label: "Institution", w: instW + instExtra, align: "left" as const },
    { key: "currentRating", label: "Current Rating", w: ratingW, align: "center" as const, headerAlign: "center" as const },
    { key: "agreedRating", label: "Agreed Rating", w: agreedW, align: "center" as const, headerAlign: "center" as const },
    { key: "total", label: "Total Investments Rs.", w: amountW, align: "right" as const },
    { key: "fixedDeposit", label: "Fixed Deposit Rs.", w: amountW, align: "right" as const },
    { key: "debenture", label: "Debenture Rs.", w: amountW, align: "right" as const },
    { key: "repo", label: "Repo Rs.", w: amountW, align: "right" as const },
    { key: "treasuryBond", label: "Treasury Bond Rs.", w: amountW, align: "right" as const },
    { key: "moneyMarket", label: "Money Market Rs.", w: amountW, align: "right" as const },
    { key: "loansToMembers", label: "Loans To Members", w: amountW, align: "right" as const },
    { key: "share", label: "As a % of Investment Portfolio", w: pctW, align: "right" as const },
  ];
}

function rowCells(row: {
  institution: string;
  currentRating?: string;
  agreedRating: string;
  total: Money;
  fixedDeposit: Money;
  debenture: Money;
  repo: Money;
  treasuryBond: Money;
  moneyMarket: Money;
  loansToMembers: Money;
  share: number;
}) {
  return {
    institution: row.institution,
    currentRating: row.currentRating ?? "",
    agreedRating: row.agreedRating,
    total: moneyCell(row.total),
    fixedDeposit: moneyCell(row.fixedDeposit),
    debenture: moneyCell(row.debenture),
    repo: moneyCell(row.repo),
    treasuryBond: moneyCell(row.treasuryBond),
    moneyMarket: moneyCell(row.moneyMarket),
    loansToMembers: moneyCell(row.loansToMembers),
    share: formatPercent(row.share),
  };
}

export async function renderInstitutionRatingPdfBuffer(report: InstitutionRatingReport): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderInstitutionRatingPdfToStream(report, collector);
  return Buffer.concat(chunks);
}

export async function renderInstitutionRatingPdf(
  report: InstitutionRatingReport,
  outputPath: string,
): Promise<void> {
  await renderInstitutionRatingPdfToStream(report, createWriteStream(outputPath));
}

async function renderInstitutionRatingPdfToStream(
  report: InstitutionRatingReport,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = createA4PdfDocument(true);
    doc.pipe(stream);

    const cols = buildColumns();
    const tableW = CONTENT_W_LANDSCAPE;

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
      width: tableW,
      titleUnderline: true,
    });

    let y = drawTableHeadersBelowReportHeader(doc, cols, tableW, {
      rowH: HEADER_H,
      fontSize: 6,
    });

    for (const row of report.rows) {
      y = drawBorderedDataRow(doc, y, cols, rowCells(row), ROW_H);
    }

    y = drawBorderedDataRow(
      doc,
      y,
      cols,
      {
        institution: "Total",
        currentRating: "",
        agreedRating: "",
        total: formatWhole(report.columnTotals.total),
        fixedDeposit: formatWhole(report.columnTotals.fixedDeposit),
        debenture: formatWhole(report.columnTotals.debenture),
        repo: formatWhole(report.columnTotals.repo),
        treasuryBond: formatWhole(report.columnTotals.treasuryBond),
        moneyMarket: formatWhole(report.columnTotals.moneyMarket),
        loansToMembers: formatWhole(report.columnTotals.loansToMembers),
        share: formatPercent(1),
      },
      ROW_H,
      true,
    );

    y = drawBorderedDataRow(
      doc,
      y,
      cols,
      {
        institution: "As a percentage of Investment",
        currentRating: "",
        agreedRating: "",
        total: "",
        fixedDeposit: formatPortfolioShare(report.typeShares.fixedDeposit),
        debenture: formatPortfolioShare(report.typeShares.debenture),
        repo: formatPortfolioShare(report.typeShares.repo),
        treasuryBond: formatPortfolioShare(report.typeShares.treasuryBond),
        moneyMarket: formatPortfolioShare(report.typeShares.moneyMarket),
        loansToMembers: formatPortfolioShare(report.typeShares.loansToMembers),
        share: "",
      },
      ROW_H,
    );
    drawDoubleTableRule(doc, y, tableW);
    y += CHART_GAP;

    const chartRows = report.rows.filter((r) => r.share > 0);
    if (chartRows.length > 0) {
      const chart = pieChartPng(
        chartRows.map((r) => ({ label: r.institution, value: r.total.toNumber() })),
        {
          width: 520,
          height: 240,
          title: `Investment Portfolio by Institution — ${report.asAtLabel}`,
          colors: report.chartColors,
        },
      );
      y = ensureBlockFits(doc, y, chart.height);
      const chartX = MARGIN + (tableW - chart.width) / 2;
      doc.image(chart.buffer, chartX, y, { width: chart.width, height: chart.height });
    }

    if (report.pageNumber > 0) {
      drawPageNumber(doc, report.pageNumber, tableW);
    }

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}
