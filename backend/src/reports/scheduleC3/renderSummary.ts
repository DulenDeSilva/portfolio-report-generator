import { formatWhole } from "../../core/money.js";
import type { Money } from "../../core/money.js";
import {
  CONTENT_W,
  FONT,
  MARGIN,
  drawBorderedDataRow,
  drawContinuationTwoRowTableHeaders,
  drawDoubleTableRule,
  drawTwoRowTableHeaders,
  ensureBlockFits,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import { layoutPx } from "../shared/reportFont.js";
import type { ScheduleC3Report, ScheduleC3Summary } from "./types.js";

const SUMMARY_GAP = 22;
const ROW_H = 14;
const TITLE_GAP = 16;

function buildSummaryColumns(summary: ScheduleC3Summary): PdfColumn[] {
  const monthW = 72;
  const totalW = 78;
  const typeCount = summary.types.length;
  const typeW =
    typeCount > 0 ? Math.floor((CONTENT_W - monthW - totalW) / typeCount) : 0;
  const cols: PdfColumn[] = [
    {
      key: "month",
      label: "Maturities in",
      label2: String(summary.year),
      w: monthW,
      align: "left",
      headerAlign: "center",
    },
  ];
  for (const t of summary.types) {
    cols.push({
      key: t.type,
      label: t.label,
      label2: "(Rs.)",
      w: typeW,
      align: "right",
      headerAlign: "center",
    });
  }
  const used = cols.reduce((s, c) => s + c.w, 0);
  cols.push({
    key: "total",
    label: "Total",
    label2: "(Rs.)",
    w: CONTENT_W - used,
    align: "right",
    headerAlign: "center",
  });
  return cols;
}

function monthRowCells(
  summary: ScheduleC3Summary,
  monthName: string,
  byType: Record<string, Money>,
  total: Money,
): Record<string, string> {
  const cells: Record<string, string> = { month: monthName };
  for (const t of summary.types) {
    const amt = byType[t.type];
    cells[t.type] = amt.isZero() ? "" : formatWhole(amt);
  }
  cells.total = formatWhole(total);
  return cells;
}

function estimateSummaryHeight(summary: ScheduleC3Summary): number {
  const headerH = 22;
  const rows = summary.months.length + 1;
  return TITLE_GAP + headerH + rows * ROW_H + 8;
}

/** Draw the Summary cross-tab below the main maturity table. Returns y below the section. */
export function drawScheduleC3Summary(
  doc: PdfDoc,
  report: ScheduleC3Report,
  startY: number,
): number {
  if (report.summary.months.length === 0) return startY;

  const summary = report.summary;
  const cols = buildSummaryColumns(summary);
  const tableW = CONTENT_W;
  const needed = estimateSummaryHeight(summary);

  let y = ensureBlockFits(doc, startY + SUMMARY_GAP, needed, () => MARGIN + SUMMARY_GAP);

  doc.font("Helvetica-Bold").fontSize(FONT.title).fillColor("black");
  doc.text("Summary", MARGIN, y, { width: tableW, align: "center" });
  y += TITLE_GAP;

  y = drawTwoRowTableHeaders(doc, y, cols, tableW);

  for (const m of summary.months) {
    y = ensureBlockFits(doc, y, layoutPx(ROW_H) + 2, () =>
      drawContinuationTwoRowTableHeaders(doc, cols, tableW),
    );
    y = drawBorderedDataRow(doc, y, cols, monthRowCells(summary, m.monthName, m.byType, m.total), ROW_H);
  }

  y = ensureBlockFits(doc, y, layoutPx(ROW_H) + 8, () => drawContinuationTwoRowTableHeaders(doc, cols, tableW));
  const totalCells: Record<string, string> = { month: "Total" };
  for (const t of summary.types) {
    const amt = summary.totalsByType[t.type];
    totalCells[t.type] = amt.isZero() ? "" : formatWhole(amt);
  }
  totalCells.total = formatWhole(summary.total);
  y = drawBorderedDataRow(doc, y, cols, totalCells, ROW_H, true);
  drawDoubleTableRule(doc, y, tableW);

  return y;
}
