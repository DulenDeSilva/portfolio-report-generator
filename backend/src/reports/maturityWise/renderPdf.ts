import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatMoney } from "../../core/money.js";
import { formatDate, yearOf } from "../shared/dates.js";
import { FOOTER_LABELS, formatRate } from "../shared/formatting.js";
import {
  CONTENT_W,
  FONT,
  centeredTableLeft,
  fitColumnsToContent,
  TABLE_GAP_AFTER_HEADER_WITH_SUBTITLE,
  createA4PdfDocument,
  drawBlueRule,
  drawContinuationTableHeaders,
  drawDoubleTableRule,
  drawPageNumber,
  drawReportHeader,
  drawTableHeadersBelowReportHeader,
  drawYearGroupedBlock,
  drawYearGroupedFooterRow,
  ensureSpace,
  measureTableRowHeight,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import { drawPortfolioSummaryBlock } from "../shared/renderPortfolioSummary.js";
import type { MaturityWiseReport, MaturityWiseRow } from "./types.js";

const ROW_H = 14;
const HEADER_ROW_H = 22;
const HEADER_FONT = 6.5;
const YEAR_COL_W = 32;
const YEAR_TOTAL_W = 88;

const FITTED_COLS = fitColumnsToContent([
  { key: "fileNo", label: "FILE NO", w: 28, align: "center" as const, headerAlign: "center" as const },
  { key: "institution", label: "NAME OF INSTITUTION", w: 76, align: "left" as const, headerAlign: "center" as const },
  { key: "type", label: "TYPE OF INVESTMENT", w: 56, align: "left" as const, headerAlign: "center" as const },
  { key: "amount", label: "AMOUNT (Rs.)", w: 78, align: "right" as const, headerAlign: "center" as const },
  { key: "rate", label: "INT. RATE (%)", w: 38, align: "right" as const, headerAlign: "center" as const },
  { key: "period", label: "PERIOD", w: 34, align: "center" as const, headerAlign: "center" as const },
  { key: "start", label: "START DATE", w: 44, align: "center" as const, headerAlign: "center" as const },
  { key: "maturity", label: "MATURITY DATE", w: 44, align: "center" as const, headerAlign: "center" as const },
  { key: "year", label: "", w: YEAR_COL_W },
  { key: "yearTotal", label: "", w: YEAR_TOTAL_W },
]);
const DATA_COLS: PdfColumn[] = FITTED_COLS.slice(0, 8);
const YEAR_COL_W_FITTED = FITTED_COLS[8]!.w;
const YEAR_TOTAL_W_FITTED = FITTED_COLS[9]!.w;

const TABLE_COLS = DATA_COLS;
const TABLE_W = DATA_COLS.reduce((sum, col) => sum + col.w, 0) + YEAR_COL_W_FITTED + YEAR_TOTAL_W_FITTED;
const TABLE_LEFT = centeredTableLeft(TABLE_W);

function rowToCells(row: MaturityWiseRow): Record<string, string> {
  return {
    fileNo: row.fileNo,
    institution: row.institution,
    type: row.type,
    amount: formatMoney(row.amount),
    rate: formatRate(row.interestRate),
    period: row.period ?? "",
    start: row.startDate ? formatDate(row.startDate) : "",
    maturity: formatDate(row.maturityDate),
  };
}

function groupRowsByYear(rows: MaturityWiseRow[]): MaturityWiseRow[][] {
  const groups: MaturityWiseRow[][] = [];
  let current: MaturityWiseRow[] = [];
  let currentYear: number | null = null;
  for (const row of rows) {
    const y = yearOf(row.maturityDate);
    if (currentYear !== null && y !== currentYear) {
      groups.push(current);
      current = [];
    }
    currentYear = y;
    current.push(row);
  }
  if (current.length) groups.push(current);
  return groups;
}

function headerColsWithAnnex(): PdfColumn[] {
  return [
    ...TABLE_COLS,
    { key: "year", label: "", w: YEAR_COL_W_FITTED, align: "center", headerAlign: "center" },
    { key: "yearTotal", label: "", w: YEAR_TOTAL_W_FITTED, align: "center", headerAlign: "center" },
  ];
}

function redrawHeaders(doc: PdfDoc): number {
  return drawContinuationTableHeaders(doc, headerColsWithAnnex(), TABLE_W, {
    rowH: HEADER_ROW_H,
    fontSize: HEADER_FONT,
    left: TABLE_LEFT,
  });
}

export async function renderMaturityWisePdf(
  report: MaturityWiseReport,
  outputPath: string,
): Promise<void> {
  await renderMaturityWisePdfToStream(report, createWriteStream(outputPath));
}

export async function renderMaturityWisePdfBuffer(report: MaturityWiseReport): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderMaturityWisePdfToStream(report, collector);
  return Buffer.concat(chunks);
}

async function renderMaturityWisePdfToStream(
  report: MaturityWiseReport,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = createA4PdfDocument();
    doc.pipe(stream);

    drawReportHeader(doc, report.entity, report.title, {
      subtitle: report.subtitle,
      scheduleLabel: report.scheduleLabel,
      width: CONTENT_W,
      titleUnderline: false,
    });
    let y = drawTableHeadersBelowReportHeader(doc, headerColsWithAnnex(), TABLE_W, {
      rowH: HEADER_ROW_H,
      fontSize: HEADER_FONT,
      gap: TABLE_GAP_AFTER_HEADER_WITH_SUBTITLE,
      left: TABLE_LEFT,
    });

    const groups = groupRowsByYear(report.rows);
    for (let gi = 0; gi < groups.length; gi++) {
      const group = groups[gi];
      const cells = group.map(rowToCells);
      const blockH = cells.reduce(
        (sum, row) => sum + measureTableRowHeight(doc, TABLE_COLS, row, ROW_H),
        0,
      );
      y = ensureSpace(doc, y, blockH + 6, redrawHeaders);
      const year = yearOf(group[0].maturityDate);
      const subtotal = group[group.length - 1].yearSubtotal!;
      y = drawYearGroupedBlock(
        doc,
        y,
        TABLE_COLS,
        cells,
        ROW_H,
        year,
        formatMoney(subtotal),
        YEAR_COL_W_FITTED,
        YEAR_TOTAL_W_FITTED,
        TABLE_LEFT,
      );
      if (gi < groups.length - 1) {
        drawBlueRule(doc, y + 2, TABLE_W, TABLE_LEFT);
        y += 5;
      }
    }

    y += 8;
    drawDoubleTableRule(doc, y, TABLE_W, TABLE_LEFT);
    y += 6;
    y = drawFooterRows(doc, report, y);

    if (report.couponNoteLines.length) {
      y += 8;
      doc.fontSize(FONT.footer).font("Helvetica").fillColor("black");
      for (const line of report.couponNoteLines) {
        y = ensureSpace(doc, y, 12, redrawHeaders);
        doc.text(line, TABLE_LEFT, y, { width: TABLE_W });
        y += 10;
      }
    }

    y += 12;
    y = drawPortfolioSummaryBlock(
      doc,
      y,
      report.portfolioBreakdown,
      report.asAtLabel,
      CONTENT_W,
      report.chartColors,
    );

    drawPageNumber(doc, report.pageNumber, CONTENT_W);
    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}

function drawFooterRows(doc: PdfDoc, report: MaturityWiseReport, y: number): number {
  const { footer } = report;
  const rows: Array<{ label: string; value: string; bold?: boolean }> = [
    { label: FOOTER_LABELS.subtotal, value: formatMoney(footer.subtotal), bold: true },
  ];
  if (footer.savings) {
    rows.push({ label: FOOTER_LABELS.savings, value: formatMoney(footer.savings) });
  }
  if (footer.loans) {
    rows.push({ label: FOOTER_LABELS.loans, value: formatMoney(footer.loans) });
  }
  if (footer.totalPortfolio) {
    rows.push({
      label: FOOTER_LABELS.totalPortfolio,
      value: formatMoney(footer.totalPortfolio),
      bold: true,
    });
  }

  for (const row of rows) {
    y = ensureSpace(doc, y, ROW_H + 2, redrawHeaders);
    y = drawYearGroupedFooterRow(
      doc,
      y,
      TABLE_COLS,
      YEAR_COL_W_FITTED,
      YEAR_TOTAL_W_FITTED,
      row.label,
      row.value,
      ROW_H,
      row.bold,
      TABLE_LEFT,
    );
  }
  return y;
}
