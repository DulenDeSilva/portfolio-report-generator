import type ExcelJS from "exceljs";
import { currentExcelFontName, layoutPx, scaleFontSize } from "./reportFont.js";

export const NUM_FMT = "#,##0.00";
export const WHOLE_FMT = "#,##0";
export const PCT_FMT = "0.00%";
export const RATE_FMT = "0.00";
export const THIN = { style: "thin" as const };
export const BLUE = "FF1F4E78";

/** Excel margins are inches. Left is 2cm so printed reports can be filed. */
export const PAGE_MARGINS: NonNullable<ExcelJS.PageSetup["margins"]> = {
  left: 2 / 2.54,
  right: 28 / 72,
  top: 28 / 72,
  bottom: 28 / 72,
  header: 0.3,
  footer: 0.3,
};

export const PAGE_SETUP: Partial<ExcelJS.PageSetup> = {
  /** Excel paper size 9 = ISO A4 — every report worksheet must use this or PAGE_SETUP_A4_LANDSCAPE. */
  paperSize: 9,
  orientation: "portrait",
  fitToPage: true,
  fitToWidth: 1,
  fitToHeight: 0,
  margins: PAGE_MARGINS,
};

/** A4 landscape — wide matrix tables (Schedule C2i Sheet1 / Sheet2). */
export const PAGE_SETUP_A4_LANDSCAPE: Partial<ExcelJS.PageSetup> = {
  paperSize: 9,
  orientation: "landscape",
  fitToPage: true,
  fitToWidth: 1,
  fitToHeight: 1,
  margins: PAGE_MARGINS,
};

export function writeTitleBlock(
  ws: ExcelJS.Worksheet,
  entity: string,
  title: string,
  lastCol: number,
  opts: { subtitle?: string; scheduleLabel?: string } = {},
): number {
  const col = String.fromCharCode(64 + lastCol);
  ws.mergeCells(`A1:${col}1`);
  ws.getCell("A1").value = entity;
  ws.getCell("A1").alignment = { horizontal: "center" };
  ws.getCell("A1").font = { bold: true, size: 12 };

  ws.mergeCells(`A2:${col}2`);
  ws.getCell("A2").value = title;
  ws.getCell("A2").alignment = { horizontal: "center" };
  ws.getCell("A2").font = { bold: true };

  let row = 3;
  if (opts.subtitle) {
    ws.mergeCells(`A3:${col}3`);
    ws.getCell("A3").value = opts.subtitle;
    ws.getCell("A3").alignment = { horizontal: "center" };
    ws.getCell("A3").font = { bold: true, underline: true };
    row = 4;
  }
  if (opts.scheduleLabel) {
    ws.getCell(1, lastCol).value = opts.scheduleLabel;
    ws.getCell(1, lastCol).alignment = { horizontal: "right" };
    ws.getCell(1, lastCol).font = { bold: true };
  }
  return row + 1;
}

export function rateCell(cell: ExcelJS.Cell, value: number | undefined): void {
  if (value === undefined) return;
  cell.value = value;
  cell.numFmt = RATE_FMT;
  cell.alignment = { horizontal: "right" };
}

export function moneyCell(cell: ExcelJS.Cell, value: number, bold = false): void {
  cell.value = value;
  cell.numFmt = NUM_FMT;
  cell.alignment = { horizontal: "right" };
  if (bold) cell.font = { bold: true };
}

export function pctCell(cell: ExcelJS.Cell, share: number): void {
  cell.value = share;
  cell.numFmt = PCT_FMT;
  cell.alignment = { horizontal: "right" };
}

/** Amount cell with 2 decimal places, optionally bold/italic. */
export function wholeCell(
  cell: ExcelJS.Cell,
  value: number,
  opts: { bold?: boolean; italic?: boolean } = {},
): void {
  cell.value = value;
  cell.numFmt = NUM_FMT;
  cell.alignment = { horizontal: "right" };
  if (opts.bold || opts.italic) cell.font = { bold: opts.bold, italic: opts.italic };
}

/** Amount cell driven by an Excel formula (2 decimal places). */
export function wholeFormulaCell(
  cell: ExcelJS.Cell,
  formula: string,
  opts: { bold?: boolean } = {},
): void {
  cell.value = { formula };
  cell.numFmt = NUM_FMT;
  cell.alignment = { horizontal: "right" };
  if (opts.bold) cell.font = { bold: true };
}

/** Apply the selected report font and size step to every used cell. */
export function applyWorkbookFont(wb: ExcelJS.Workbook): void {
  const name = currentExcelFontName();
  wb.eachSheet((ws) => {
    ws.eachRow((row) => {
      if (typeof row.height === "number") row.height = layoutPx(row.height);
      row.eachCell((cell) => {
        const size = cell.font?.size;
        cell.font = {
          ...(cell.font ?? {}),
          name,
          ...(typeof size === "number" ? { size: scaleFontSize(size) } : {}),
        };
      });
    });
  });
}

export async function writeExcelBuffer(wb: ExcelJS.Workbook): Promise<Buffer> {
  applyWorkbookFont(wb);
  const data = await wb.xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

export async function writeExcelFile(wb: ExcelJS.Workbook, outputPath: string): Promise<void> {
  applyWorkbookFont(wb);
  await wb.xlsx.writeFile(outputPath);
}

/**
 * Embed a PNG chart image anchored at a top-left cell (0-based col/row),
 * sized in pixels. ExcelJS draws the image floating over the grid.
 */
export function embedChart(
  wb: ExcelJS.Workbook,
  ws: ExcelJS.Worksheet,
  png: { buffer: Buffer; width: number; height: number },
  col: number,
  row: number,
): void {
  const imageId = wb.addImage({ buffer: png.buffer as unknown as ExcelJS.Buffer, extension: "png" });
  ws.addImage(imageId, {
    tl: { col, row },
    ext: { width: png.width, height: png.height },
  });
}
