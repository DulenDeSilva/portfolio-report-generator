import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import { formatMoney } from "../../core/money.js";
import {
  CONTENT_W_LANDSCAPE,
  FONT,
  MARGIN,
  centeredTableLeft,
  createA4PdfDocument,
  drawBorderedDataRow,
  drawContinuationTableHeaders,
  drawReportHeader,
  drawTableHeadersBelowReportHeader,
  ensureSpace,
  type PdfColumn,
  type PdfDoc,
} from "../shared/layout.js";
import { cellText, columnAlign, type ConfigurableReport } from "./report.js";
import type { ConfigurableColumnId } from "./types.js";
import { CONFIGURABLE_COLUMN_LABELS } from "./types.js";

const ROW_H = 14;
const HEADER_H = 24;
const HEADER_FONT = 7;
const SUMMARY_FONT = 8;

/** Relative widths; scaled to fill the landscape page whatever columns are chosen. */
const COLUMN_WEIGHT: Record<ConfigurableColumnId, number> = {
  fileNo: 36,
  institution: 120,
  type: 72,
  portfolio: 96,
  amount: 92,
  rate: 44,
  couponRate: 48,
  period: 56,
  start: 58,
  maturity: 58,
  rating: 50,
};

export function buildPdfColumns(ids: ConfigurableColumnId[], tableW: number): PdfColumn[] {
  const total = ids.reduce((sum, id) => sum + COLUMN_WEIGHT[id], 0);
  const cols = ids.map((id) => ({
    key: id,
    label: CONFIGURABLE_COLUMN_LABELS[id].toUpperCase(),
    w: Math.floor((COLUMN_WEIGHT[id] / total) * tableW),
    align: columnAlign(id),
    headerAlign: "center" as const,
  }));
  const drift = tableW - cols.reduce((sum, c) => sum + c.w, 0);
  cols[cols.length - 1] = { ...cols[cols.length - 1], w: cols[cols.length - 1].w + drift };
  return cols;
}

export async function renderConfigurablePdfBuffer(report: ConfigurableReport): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderConfigurablePdfToStream(report, collector);
  return Buffer.concat(chunks);
}

export async function renderConfigurablePdf(
  report: ConfigurableReport,
  outputPath: string,
): Promise<void> {
  await renderConfigurablePdfToStream(report, createWriteStream(outputPath));
}

/** A bordered row whose label spans every column before Amount, with the value under Amount. */
function drawTotalRow(
  doc: PdfDoc,
  y: number,
  cols: PdfColumn[],
  amountIndex: number,
  label: string,
  value: string,
  shaded: boolean,
  left: number,
): number {
  const tableW = cols.reduce((sum, c) => sum + c.w, 0);
  const labelW = cols.slice(0, amountIndex).reduce((sum, c) => sum + c.w, 0);
  const amountW = cols[amountIndex].w;
  doc.save();
  if (shaded) doc.rect(left, y, tableW, ROW_H).fillColor("#E8EEF5").fill();
  doc.lineWidth(0.5).strokeColor("black");
  doc.rect(left, y, tableW, ROW_H).stroke();
  doc.moveTo(left + labelW, y).lineTo(left + labelW, y + ROW_H).stroke();
  doc.moveTo(left + labelW + amountW, y).lineTo(left + labelW + amountW, y + ROW_H).stroke();
  doc.restore();
  doc.font("Helvetica-Bold").fontSize(FONT.tableData).fillColor("black");
  if (labelW > 6) {
    doc.text(label, left + 3, y + 3, { width: labelW - 6, align: "right", lineBreak: false });
  } else if (tableW - amountW > 6) {
    doc.text(label, left + amountW + 3, y + 3, { width: tableW - amountW - 6, align: "left", lineBreak: false });
  }
  doc.text(value, left + labelW + 3, y + 3, { width: amountW - 6, align: "right", lineBreak: false });
  return y + ROW_H;
}

/** A group heading that spans the whole table. */
function drawGroupHeading(doc: PdfDoc, y: number, tableW: number, label: string, left: number): number {
  doc.save();
  doc.rect(left, y, tableW, ROW_H).fillColor("#DCE6F1").fill();
  doc.lineWidth(0.5).strokeColor("black").rect(left, y, tableW, ROW_H).stroke();
  doc.restore();
  doc.font("Helvetica-Bold").fontSize(FONT.tableData).fillColor("black");
  doc.text(label, left + 3, y + 3, { width: tableW - 6, align: "left", lineBreak: false });
  return y + ROW_H;
}

async function renderConfigurablePdfToStream(
  report: ConfigurableReport,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = createA4PdfDocument(true);
    doc.pipe(stream);

    const tableW = report.columns.reduce((sum, id) => sum + COLUMN_WEIGHT[id], 0);
    const cols = buildPdfColumns(report.columns, tableW);
    const left = centeredTableLeft(tableW, CONTENT_W_LANDSCAPE);
    const amountIndex = report.columns.indexOf("amount");
    const redraw = (d: PdfDoc) =>
      drawContinuationTableHeaders(d, cols, tableW, { rowH: HEADER_H, fontSize: HEADER_FONT, left });

    drawReportHeader(doc, report.entity, report.title, { width: CONTENT_W_LANDSCAPE, titleUnderline: true });

    doc.font("Helvetica").fontSize(SUMMARY_FONT).fillColor("black");
    doc.moveDown(0.4);
    doc.text(report.filterSummary.join("   |   "), MARGIN, doc.y, { width: CONTENT_W_LANDSCAPE, align: "center" });

    let y = drawTableHeadersBelowReportHeader(doc, cols, tableW, {
      rowH: HEADER_H,
      fontSize: HEADER_FONT,
      left,
    });

    if (report.grouped.rowCount === 0) {
      doc.font("Helvetica-Oblique").fontSize(10).fillColor("black");
      doc.text("No investments match the selected filters.", left, y + 10, {
        width: tableW,
        align: "center",
      });
    }

    const grouped = report.groupBy !== "none";
    for (const group of report.grouped.groups) {
      if (grouped) {
        y = ensureSpace(doc, y, ROW_H * 2, redraw);
        y = drawGroupHeading(doc, y, tableW, group.label, left);
      }
      for (const row of group.rows) {
        y = ensureSpace(doc, y, ROW_H, redraw);
        const cells = Object.fromEntries(report.columns.map((id) => [id, cellText(row, id)]));
        y = drawBorderedDataRow(doc, y, cols, cells, ROW_H, false, 7, left);
      }
      if (grouped && report.showSubtotals) {
        y = ensureSpace(doc, y, ROW_H, redraw);
        y = drawTotalRow(doc, y, cols, amountIndex, `Subtotal - ${group.label}`, formatMoney(group.subtotal), true, left);
      }
    }

    if (report.showGrandTotal && report.grouped.rowCount > 0) {
      y = ensureSpace(doc, y + 4, ROW_H, redraw);
      drawTotalRow(doc, y, cols, amountIndex, "Grand Total", formatMoney(report.grouped.grandTotal), true, left);
    }

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}
