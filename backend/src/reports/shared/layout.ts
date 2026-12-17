import PDFDocument from "pdfkit";
import { mapStandardPdfFont, scaleFontSize, currentFontSizeScale, layoutPx } from "./reportFont.js";

export type PdfDoc = InstanceType<typeof PDFDocument>;

/** Top, right, and bottom margin (pt), about 1cm. */
export const MARGIN = 28;
/** Left binding margin: 2cm, so printed reports can be filed. */
export const MARGIN_LEFT = (72 / 2.54) * 2;
export const BLUE = "#1F4E78";

/** ISO A4 page size in PDF points (72 pt/in). Every report PDF must use these dimensions. */
export const A4_PORTRAIT: [number, number] = [595.28, 841.89];
export const A4_LANDSCAPE: [number, number] = [841.89, 595.28];

/** A4 portrait content width (page − 2cm left − right margin). */
export const CONTENT_W = A4_PORTRAIT[0] - MARGIN_LEFT - MARGIN;
/** A4 landscape content width (page − 2cm left − right margin). */
export const CONTENT_W_LANDSCAPE = A4_LANDSCAPE[0] - MARGIN_LEFT - MARGIN;

/** Create a PDFKit document on A4 — every report must use this (portrait or landscape). */
export function createA4PdfDocument(landscape = false): PdfDoc {
  const doc = new PDFDocument({
    size: landscape ? A4_LANDSCAPE : A4_PORTRAIT,
    margins: {
      top: MARGIN,
      bottom: MARGIN,
      left: MARGIN_LEFT,
      right: MARGIN,
    },
  });
  bindReportPdfFonts(doc);
  return doc;
}

/** Remap the font family and scale every fontSize() for this generation. */
function bindReportPdfFonts(doc: PdfDoc): void {
  const originalFont = doc.font.bind(doc);
  const originalFontSize = doc.fontSize.bind(doc);
  doc.fontSize = ((size: number) => originalFontSize(scaleFontSize(size))) as PdfDoc["fontSize"];
  doc.font = ((src?: string, family?: string | number, size?: number) => {
    const mapped = typeof src === "string" ? mapStandardPdfFont(src) : src;
    return originalFont(mapped as string, family as never, size as never);
  }) as PdfDoc["font"];
}

/** Board-report typography (pt). */
export const FONT = {
  entity: 12,
  title: 10,
  schedule: 10,
  tableHeader: 7.5,
  tableData: 7,
  footer: 7.5,
  page: 8,
} as const;

/** Vertical gap between the report title block and the first table header row. */
export const TABLE_GAP_AFTER_HEADER = 12;
/** Extra gap when the header includes a subtitle line (e.g. Maturity Date wise). */
export const TABLE_GAP_AFTER_HEADER_WITH_SUBTITLE = 16;

/** Space reserved below content for page numbers and footers. */
export const PAGE_CONTENT_BOTTOM_PAD = 24;

export function contentAreaBottom(doc: PdfDoc): number {
  return doc.page.height - MARGIN - PAGE_CONTENT_BOTTOM_PAD;
}

const PCT_FMT = new Intl.NumberFormat("en-US", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatPercent(share: number): string {
  return PCT_FMT.format(share);
}

export function drawReportHeader(
  doc: PdfDoc,
  entity: string,
  title: string,
  opts: { subtitle?: string; scheduleLabel?: string; width?: number; left?: number; titleUnderline?: boolean } = {},
): number {
  const left = opts.left ?? MARGIN_LEFT;
  const w = opts.width ?? CONTENT_W;
  const titleY = MARGIN + (opts.scheduleLabel ? 14 : 0);
  doc.fillColor("black");
  if (opts.scheduleLabel) {
    doc.fontSize(FONT.schedule).font("Helvetica-Bold").text(opts.scheduleLabel, left, MARGIN, {
      width: w,
      align: "right",
    });
  }
  doc.fontSize(FONT.entity).font("Helvetica-Bold").text(entity, left, titleY, {
    width: w,
    align: "center",
  });
  doc.fontSize(FONT.title).font("Helvetica-Bold").text(title, left, doc.y + 2, {
    width: w,
    align: "center",
    underline: opts.titleUnderline ?? false,
  });
  if (opts.subtitle) {
    doc.text(opts.subtitle, { width: w, align: "center", underline: true });
  }
  doc.font("Helvetica");
  return doc.y;
}

/** Y for the first table header row on page 1, below a report title block. */
export function tableStartYAfterHeader(doc: PdfDoc, gap = TABLE_GAP_AFTER_HEADER): number {
  return doc.y + gap;
}

/** Left edge that places a table in the middle of the content width. */
export function centeredTableLeft(tableW: number, contentW = CONTENT_W): number {
  return MARGIN_LEFT + Math.max(0, (contentW - tableW) / 2);
}

/**
 * Shrink column widths only when the table is wider than the content area.
 * Tables that already fit are returned unchanged.
 */
export function fitColumnsToContent<T extends { w: number }>(cols: T[], contentW = CONTENT_W): T[] {
  const total = cols.reduce((sum, col) => sum + col.w, 0);
  if (total <= contentW) return cols;
  const scale = contentW / total;
  const fitted = cols.map((col) => ({ ...col, w: Math.floor(col.w * scale * 100) / 100 }));
  const used = fitted.reduce((sum, col) => sum + col.w, 0);
  const last = fitted[fitted.length - 1];
  if (last) last.w = Math.round((last.w + (contentW - used)) * 100) / 100;
  return fitted;
}

/** Place a chart inside the content area, scaling it down only if it would cross the right margin. */
export function fittedChartBox(
  designedW: number,
  designedH: number,
  contentW = CONTENT_W,
): { x: number; width: number; height: number } {
  const scale = designedW > contentW ? contentW / designedW : 1;
  const width = designedW * scale;
  const height = designedH * scale;
  return { x: MARGIN_LEFT + (contentW - width) / 2, width, height };
}

/** Single-row table headers on a continuation page (no title block). */
export function drawContinuationTableHeaders(
  doc: PdfDoc,
  cols: PdfColumn[],
  tableW: number,
  opts: { rowH?: number; fontSize?: number; left?: number } = {},
): number {
  return drawSingleRowTableHeaders(doc, MARGIN, cols, tableW, opts);
}

/** Single-row table headers immediately below the report title on page 1. */
export function drawTableHeadersBelowReportHeader(
  doc: PdfDoc,
  cols: PdfColumn[],
  tableW: number,
  opts: { rowH?: number; fontSize?: number; gap?: number; left?: number } = {},
): number {
  const y = tableStartYAfterHeader(doc, opts.gap ?? TABLE_GAP_AFTER_HEADER);
  return drawSingleRowTableHeaders(doc, y, cols, tableW, {
    rowH: opts.rowH,
    fontSize: opts.fontSize,
    left: opts.left,
  });
}

/** Ensure a block fits on the page; optional redraw for continuation pages. */
export function ensureBlockFits(
  doc: PdfDoc,
  y: number,
  blockHeight: number,
  redraw?: (doc: PdfDoc) => number,
): number {
  if (y + blockHeight <= contentAreaBottom(doc)) return y;
  doc.addPage();
  return redraw ? redraw(doc) : MARGIN;
}

export function drawPageNumber(
  doc: PdfDoc,
  pageNumber: number,
  width = CONTENT_W,
  pageOffset = 0,
  left = MARGIN_LEFT,
): void {
  doc.fontSize(FONT.page).fillColor("black").text(
    `Page - ${pageNumber + pageOffset}`,
    left,
    doc.page.height - MARGIN - 10,
    { width, align: "right" },
  );
}

export function drawTableRule(
  doc: PdfDoc,
  y: number,
  width: number,
  color = "black",
  left = MARGIN_LEFT,
): void {
  doc.moveTo(left, y).lineTo(left + width, y).strokeColor(color).lineWidth(0.5).stroke();
  doc.strokeColor("black");
}

/** Double horizontal rule (footer underline). */
export function drawDoubleTableRule(
  doc: PdfDoc,
  y: number,
  width: number,
  left = MARGIN_LEFT,
): void {
  doc.save();
  doc.strokeColor("black").lineWidth(0.5);
  doc.moveTo(left, y).lineTo(left + width, y).stroke();
  doc.moveTo(left, y + 2.5).lineTo(left + width, y + 2.5).stroke();
  doc.restore();
}

/** Prominent blue separator used between year/section groups. */
export function drawBlueRule(doc: PdfDoc, y: number, width: number, left = MARGIN_LEFT): void {
  doc.moveTo(left, y).lineTo(left + width, y).strokeColor(BLUE).lineWidth(1).stroke();
  doc.strokeColor("black").lineWidth(0.5);
}

export interface PdfColumn {
  key: string;
  label: string;
  /** Second header line (e.g. "NO" under "FILE"). */
  label2?: string;
  w: number;
  align?: "left" | "right" | "center";
  headerAlign?: "left" | "right" | "center";
}

const TABLE_LINE = 0.5;
const HEADER_LINE_H = 11;

function strokeRect(doc: PdfDoc, x: number, y: number, w: number, h: number): void {
  doc.save();
  doc.lineWidth(TABLE_LINE).strokeColor("black");
  doc.rect(x, y, w, h).stroke();
  doc.restore();
}

function strokeColumnDividers(
  doc: PdfDoc,
  x: number,
  y: number,
  colWidths: number[],
  h: number,
): void {
  doc.save();
  doc.lineWidth(TABLE_LINE).strokeColor("black");
  let cx = x;
  for (let i = 0; i < colWidths.length - 1; i++) {
    cx += colWidths[i];
    doc.moveTo(cx, y).lineTo(cx, y + h).stroke();
  }
  doc.restore();
}

/** Single-row bordered column header band; returns y below the header. */
export function drawSingleRowTableHeaders(
  doc: PdfDoc,
  y: number,
  cols: PdfColumn[],
  tableW: number,
  opts: { rowH?: number; fontSize?: number; left?: number } = {},
): number {
  const fontSize = opts.fontSize ?? FONT.tableHeader;
  const designed = opts.rowH ?? 22;
  const left = opts.left ?? MARGIN_LEFT;
  const pad = 2;
  doc.font("Helvetica-Bold").fontSize(fontSize).fillColor("black");
  let textH = 0;
  if (currentFontSizeScale() > 1) {
    for (const col of cols) {
      const ha = col.headerAlign ?? col.align ?? "center";
      textH = Math.max(
        textH,
        doc.heightOfString(col.label, { width: col.w - pad * 2, align: ha }),
      );
    }
  }
  const rowH = Math.max(layoutPx(designed), Math.ceil(textH) + 8);
  strokeRect(doc, left, y, tableW, rowH);
  strokeColumnDividers(
    doc,
    left,
    y,
    cols.map((c) => c.w),
    rowH,
  );

  let x = left;
  for (const col of cols) {
    const ha = col.headerAlign ?? col.align ?? "center";
    doc.text(col.label, x + pad, y + 4, {
      width: col.w - pad * 2,
      align: ha,
      lineBreak: true,
    });
    x += col.w;
  }
  doc.font("Helvetica");
  return y + rowH;
}

/** Two-row bordered column header band; returns y below the header. */
export function drawTwoRowTableHeaders(
  doc: PdfDoc,
  y: number,
  cols: PdfColumn[],
  tableW: number,
  left = MARGIN_LEFT,
): number {
  const lineH = layoutPx(HEADER_LINE_H);
  const h = lineH * 2;
  strokeRect(doc, left, y, tableW, h);
  strokeColumnDividers(
    doc,
    left,
    y,
    cols.map((c) => c.w),
    h,
  );
  doc.save();
  doc.lineWidth(TABLE_LINE).strokeColor("black");
  doc.moveTo(left, y + lineH).lineTo(left + tableW, y + lineH).stroke();
  doc.restore();

  doc.font("Helvetica-Bold").fontSize(FONT.tableHeader).fillColor("black");
  let x = left;
  const pad = 2;
  for (const col of cols) {
    const ha = col.headerAlign ?? col.align ?? "center";
    if (col.label2) {
      doc.text(col.label, x + pad, y + 2, {
        width: col.w - pad * 2,
        align: ha,
        lineBreak: false,
      });
      doc.text(col.label2, x + pad, y + lineH + 1, {
        width: col.w - pad * 2,
        align: ha,
        lineBreak: false,
      });
    } else {
      doc.text(col.label, x + pad, y + lineH / 2 - 1, {
        width: col.w - pad * 2,
        align: ha,
        lineBreak: false,
      });
    }
    x += col.w;
  }
  doc.font("Helvetica");
  return y + h;
}

/** Two-row table headers on a continuation page (no title block). */
export function drawContinuationTwoRowTableHeaders(
  doc: PdfDoc,
  cols: PdfColumn[],
  tableW: number,
  left = MARGIN_LEFT,
): number {
  return drawTwoRowTableHeaders(doc, MARGIN, cols, tableW, left);
}

/** Bordered row with a merged label cell and one value cell (grand total). */
export function drawBorderedSummaryRow(
  doc: PdfDoc,
  y: number,
  cols: PdfColumn[],
  labelColCount: number,
  label: string,
  value: string,
  rowH: number,
  labelAlign: "left" | "right" = "right",
  left = MARGIN_LEFT,
): number {
  rowH = layoutPx(rowH);
  const tableW = cols.reduce((s, c) => s + c.w, 0);
  const labelW = cols.slice(0, labelColCount).reduce((s, c) => s + c.w, 0);
  strokeRect(doc, left, y, tableW, rowH);
  doc.save();
  doc.lineWidth(TABLE_LINE).strokeColor("black");
  doc.moveTo(left + labelW, y).lineTo(left + labelW, y + rowH).stroke();
  doc.restore();

  doc.font("Helvetica-Bold").fontSize(FONT.tableData).fillColor("black");
  doc.text(label, left + 3, y + 3, { width: labelW - 6, align: labelAlign, lineBreak: false });
  doc.text(value, left + labelW + 3, y + 3, {
    width: cols[labelColCount].w - 6,
    align: "right",
    lineBreak: false,
  });
  return y + rowH;
}

/** Bordered data row; returns y below the row. */
export function drawBorderedDataRow(
  doc: PdfDoc,
  y: number,
  cols: PdfColumn[],
  cells: Record<string, string>,
  rowH: number,
  bold = false,
  fontSize: number = FONT.tableData,
  left = MARGIN_LEFT,
): number {
  const height = fittedRowHeight(doc, cols, cells, rowH, bold, fontSize);
  const tableW = cols.reduce((s, c) => s + c.w, 0);
  strokeRect(doc, left, y, tableW, height);
  strokeColumnDividers(
    doc,
    left,
    y,
    cols.map((c) => c.w),
    height,
  );
  drawTableDataCells(doc, y, cols, cells, height, bold, fontSize, left);
  return y + height;
}

/** Row box tall enough for the scaled font, including wrapped names. */
function fittedRowHeight(
  doc: PdfDoc,
  cols: PdfColumn[],
  cells: Record<string, string>,
  rowH: number,
  bold: boolean,
  fontSize: number,
): number {
  const minH = layoutPx(rowH);
  if (currentFontSizeScale() <= 1) return rowH;
  const pad = 3;
  doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(fontSize);
  let maxH = minH;
  for (const col of cols) {
    const v = cells[col.key] ?? "";
    if (!v) continue;
    const allowWrap = (col.align ?? "left") !== "right";
    const h = doc.heightOfString(v, {
      width: col.w - pad * 2,
      align: col.align ?? "left",
      lineBreak: allowWrap,
    });
    maxH = Math.max(maxH, Math.ceil(h) + pad * 2);
  }
  return maxH;
}

/** Minimum row height from wrapped cell text. */
export function measureTableRowHeight(
  doc: PdfDoc,
  cols: PdfColumn[],
  cells: Record<string, string>,
  minRowH: number,
  bold = false,
  fontSize: number = FONT.tableData,
): number {
  const pad = 3;
  doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(fontSize);
  let maxH = layoutPx(minRowH);
  for (const col of cols) {
    const v = cells[col.key] ?? "";
    if (!v) continue;
    const h = doc.heightOfString(v, {
      width: col.w - pad * 2,
      align: col.align ?? "left",
      lineBreak: true,
    });
    maxH = Math.max(maxH, Math.ceil(h) + pad * 2);
  }
  return maxH;
}

/** Draw cell text only (no borders). */
export function drawTableDataCells(
  doc: PdfDoc,
  y: number,
  cols: PdfColumn[],
  cells: Record<string, string>,
  rowH: number,
  bold = false,
  fontSize: number = FONT.tableData,
  left = MARGIN_LEFT,
): void {
  const pad = 3;
  doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(fontSize).fillColor("black");
  let x = left;
  for (const col of cols) {
    const v = cells[col.key] ?? "";
    if (v) {
      const textW = col.w - pad * 2;
      // Right-aligned amounts must not wrap — wrapping caused overlapping ".00" digits.
      const allowWrap = (col.align ?? "left") !== "right";
      if (!allowWrap && textW > 0) {
        const natural = doc.widthOfString(v);
        if (natural > textW) {
          // fontSize() applies the report size scale, so pass a designed size.
          doc.fontSize(Math.max(6, fontSize * (textW / natural)));
        }
      }
      const textH = doc.heightOfString(v, {
        width: textW,
        align: col.align ?? "left",
        lineBreak: allowWrap,
      });
      const ty = y + Math.max(pad, (rowH - textH) / 2);
      doc.text(v, x + pad, ty, {
        width: textW,
        align: col.align ?? "left",
        lineBreak: allowWrap,
      });
      if (!allowWrap) doc.fontSize(fontSize);
    }
    x += col.w;
  }
}

/**
 * Draw a month group: outer horizontal borders only (top + bottom), vertical column
 * dividers spanning the full block — no horizontal lines between rows in the group.
 */
export function drawMonthTableBlock(
  doc: PdfDoc,
  y: number,
  cols: PdfColumn[],
  rowCells: Record<string, string>[],
  rowH: number,
  left = MARGIN_LEFT,
): number {
  if (rowCells.length === 0) return y;
  const heights = rowCells.map((cells) =>
    fittedRowHeight(doc, cols, cells, rowH, false, FONT.tableData),
  );
  const tableW = cols.reduce((s, c) => s + c.w, 0);
  const blockH = heights.reduce((sum, h) => sum + h, 0);

  strokeRect(doc, left, y, tableW, blockH);
  strokeColumnDividers(
    doc,
    left,
    y,
    cols.map((c) => c.w),
    blockH,
  );

  let rowY = y;
  for (let i = 0; i < rowCells.length; i++) {
    drawTableDataCells(doc, rowY, cols, rowCells[i]!, heights[i]!, false, FONT.tableData, left);
    rowY += heights[i]!;
  }
  return y + blockH;
}

/**
 * Year-grouped table block: main data columns plus merged year / year-total annex
 * on the right (no horizontal lines between rows within the group).
 */
export function drawYearGroupedBlock(
  doc: PdfDoc,
  y: number,
  dataCols: PdfColumn[],
  rowCells: Record<string, string>[],
  minRowH: number,
  year: number,
  yearTotal: string,
  yearColW: number,
  totalColW: number,
  left = MARGIN_LEFT,
): number {
  if (rowCells.length === 0) return y;
  const dataW = dataCols.reduce((s, c) => s + c.w, 0);
  const annexW = yearColW + totalColW;
  const tableW = dataW + annexW;
  const rowHeights = rowCells.map((cells) =>
    measureTableRowHeight(doc, dataCols, cells, minRowH),
  );
  let blockH = rowHeights.reduce((s, h) => s + h, 0);

  const yearX = left + dataW;
  const annexPad = 3;
  doc.font("Helvetica-Bold").fontSize(FONT.tableData);
  const yearTextH = doc.heightOfString(String(year), {
    width: yearColW - annexPad * 2,
    align: "center",
    lineBreak: false,
  });
  const totalTextH = doc.heightOfString(yearTotal, {
    width: totalColW - annexPad * 2,
    align: "right",
    lineBreak: true,
  });
  blockH = Math.max(blockH, Math.ceil(Math.max(yearTextH, totalTextH)) + annexPad * 2);

  strokeRect(doc, left, y, tableW, blockH);
  strokeColumnDividers(
    doc,
    left,
    y,
    [...dataCols.map((c) => c.w), yearColW, totalColW],
    blockH,
  );

  let rowY = y;
  for (let i = 0; i < rowCells.length; i++) {
    drawTableDataCells(doc, rowY, dataCols, rowCells[i], rowHeights[i], false, FONT.tableData, left);
    rowY += rowHeights[i];
  }

  const annexTextH = Math.max(yearTextH, totalTextH);
  const annexY = y + Math.max(annexPad, (blockH - annexTextH) / 2);
  doc.font("Helvetica-Bold").fontSize(FONT.tableData).fillColor("black");
  doc.text(String(year), yearX + annexPad, annexY, {
    width: yearColW - annexPad * 2,
    align: "center",
    lineBreak: false,
  });
  doc.text(yearTotal, yearX + yearColW + annexPad, annexY, {
    width: totalColW - annexPad * 2,
    align: "right",
    lineBreak: true,
  });
  doc.font("Helvetica");

  return y + blockH;
}

/**
 * Footer row aligned to a year-grouped table: label right-aligned through the year
 * column, amount in the year-total column.
 */
export function drawYearGroupedFooterRow(
  doc: PdfDoc,
  y: number,
  dataCols: PdfColumn[],
  yearColW: number,
  totalColW: number,
  label: string,
  value: string,
  rowH: number,
  bold = false,
  left = MARGIN_LEFT,
): number {
  rowH = layoutPx(rowH);
  const dataW = dataCols.reduce((s, c) => s + c.w, 0);
  const labelW = dataW + yearColW;
  const tableW = labelW + totalColW;
  const pad = 3;

  strokeRect(doc, left, y, tableW, rowH);
  doc.save();
  doc.lineWidth(TABLE_LINE).strokeColor("black");
  doc.moveTo(left + labelW, y).lineTo(left + labelW, y + rowH).stroke();
  doc.restore();

  doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(FONT.tableData).fillColor("black");
  doc.text(label, left + pad, y + pad, {
    width: labelW - pad * 2,
    align: "right",
    lineBreak: false,
  });
  doc.text(value, left + labelW + pad, y + pad, {
    width: totalColW - pad * 2,
    align: "right",
    lineBreak: false,
  });
  return y + rowH;
}

/** Draw a single-row column header band; returns y below the rule. */
export function drawColumnHeaders(doc: PdfDoc, y: number, cols: PdfColumn[], tableW: number): number {
  doc.font("Helvetica-Bold").fontSize(FONT.tableHeader).fillColor("black");
  let x = MARGIN_LEFT;
  for (const col of cols) {
    doc.text(col.label, x + 1, y + 2, { width: col.w - 2, align: col.align ?? "left" });
    x += col.w;
  }
  const bottom = y + 14;
  drawTableRule(doc, bottom, tableW);
  doc.font("Helvetica");
  return bottom + 2;
}

/** Draw a data row from a key→value map. */
export function drawDataCells(
  doc: PdfDoc,
  y: number,
  cols: PdfColumn[],
  cells: Record<string, string>,
  bold = false,
): void {
  doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(FONT.tableData).fillColor("black");
  let x = MARGIN_LEFT;
  for (const col of cols) {
    const v = cells[col.key] ?? "";
    if (v) doc.text(v, x + 1, y, { width: col.w - 2, align: col.align ?? "left", lineBreak: false });
    x += col.w;
  }
}

export function ensureSpace(
  doc: PdfDoc,
  y: number,
  needed: number,
  redraw?: (doc: PdfDoc) => number,
): number {
  return ensureBlockFits(doc, y, needed, redraw);
}
