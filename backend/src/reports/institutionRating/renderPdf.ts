import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatWhole, type Money } from "../../core/money.js";
import { pieChartPng } from "../shared/chartImage.js";
import {
  CONTENT_W_LANDSCAPE,
  MARGIN,
  centeredTableLeft,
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
import { headingWithAgency } from "../shared/ratingAgency.js";
import type { InstitutionRatingReport } from "./types.js";

const ROW_H = 12;
const HEADER_H = 44;
const CHART_GAP = 12;

function moneyCell(value: Money): string {
  return value.isZero() ? "" : formatWhole(value);
}

function buildColumns(ratingAgency?: string) {
  const instW = 120;
  const currentW = 58;
  const agreedW = 52;
  const pctW = 56;
  const amountW = 70;
  return [
    { key: "institution", label: "Institution", w: instW, align: "left" as const },
    { key: "currentRating", label: headingWithAgency("Current Rating", ratingAgency), w: currentW, align: "center" as const, headerAlign: "center" as const },
    { key: "agreedRating", label: "Agreed Rating", w: agreedW, align: "center" as const, headerAlign: "center" as const },
    { key: "total", label: "Total Investments Rs.", w: amountW, align: "right" as const },
    { key: "fixedDeposit", label: "Fixed Deposit Rs.", w: amountW, align: "right" as const },
    { key: "debenture", label: "Debenture Rs.", w: amountW, align: "right" as const },
    { key: "repo", label: "Repo Rs.", w: amountW, align: "right" as const },
    { key: "treasuryBond", label: "Treasury Bond Rs.", w: amountW, align: "right" as const },
    { key: "moneyMarket", label: "Money Market Rs.", w: amountW, align: "right" as const },
    { key: "loansToMembers", label: "Loans To Members Rs.", w: amountW, align: "right" as const },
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

/** Type-share line sits under the table, aligned to the amount columns, with no cell borders. */
function drawTypeShareLine(
  doc: ReturnType<typeof createA4PdfDocument>,
  y: number,
  cols: ReturnType<typeof buildColumns>,
  cells: Record<string, string>,
  left: number,
): number {
  const labelKeys = new Set(["institution", "currentRating", "agreedRating", "total"]);
  const labelW = cols.filter((c) => labelKeys.has(c.key)).reduce((s, c) => s + c.w, 0);
  doc.font("Helvetica").fontSize(6.5).fillColor("black");
  doc.text("As a percentage of Investment", left + 2, y + 3, {
    width: labelW - 4,
    align: "left",
    lineBreak: false,
  });
  let x = left;
  for (const col of cols) {
    const text = labelKeys.has(col.key) ? "" : (cells[col.key] ?? "");
    if (text) {
      doc.text(text, x + 2, y + 3, {
        width: col.w - 4,
        align: "right",
        lineBreak: false,
      });
    }
    x += col.w;
  }
  return y + ROW_H;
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

    const cols = buildColumns(report.ratingAgency);
    const tableW = cols.reduce((sum, col) => sum + col.w, 0);
    const left = centeredTableLeft(tableW, CONTENT_W_LANDSCAPE);

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
      width: CONTENT_W_LANDSCAPE,
      titleUnderline: true,
    });

    let y = drawTableHeadersBelowReportHeader(doc, cols, tableW, {
      rowH: HEADER_H,
      fontSize: 6,
      left,
    });

    for (const row of report.rows) {
      y = drawBorderedDataRow(doc, y, cols, rowCells(row), ROW_H, false, 7, left);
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
        share: "100%",
      },
      ROW_H,
      true,
      7,
      left,
    );
    drawDoubleTableRule(doc, y, tableW, left);
    const typeShare = (share: number, amount: Money) =>
      amount.isZero() ? "" : formatPortfolioShare(share);
    y = drawTypeShareLine(doc, y + 4, cols, {
      fixedDeposit: typeShare(report.typeShares.fixedDeposit, report.columnTotals.fixedDeposit),
      debenture: typeShare(report.typeShares.debenture, report.columnTotals.debenture),
      repo: typeShare(report.typeShares.repo, report.columnTotals.repo),
      treasuryBond: typeShare(report.typeShares.treasuryBond, report.columnTotals.treasuryBond),
      moneyMarket: typeShare(report.typeShares.moneyMarket, report.columnTotals.moneyMarket),
      loansToMembers: typeShare(report.typeShares.loansToMembers, report.columnTotals.loansToMembers),
    }, left);
    y += CHART_GAP;

    if (report.rows.length > 0) {
      const chart = pieChartPng(
        report.rows.map((r) => ({ label: r.institution, value: r.total.toNumber() })),
        {
          width: 520,
          height: 240,
          title: `Investment Portfolio by Institution — ${report.asAtLabel}`,
          colors: report.chartColors,
        },
      );
      y = ensureBlockFits(doc, y, chart.height);
      const chartX = MARGIN + (CONTENT_W_LANDSCAPE - chart.width) / 2;
      doc.image(chart.buffer, chartX, y, { width: chart.width, height: chart.height });
    }

    if (report.pageNumber > 0) {
      drawPageNumber(doc, report.pageNumber, CONTENT_W_LANDSCAPE);
    }

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}
