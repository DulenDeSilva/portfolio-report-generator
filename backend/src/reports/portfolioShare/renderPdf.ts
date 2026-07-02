import { createWriteStream } from "node:fs";
import { Writable } from "node:stream";
import {
  CONTENT_W,
  TABLE_GAP_AFTER_HEADER,
  createA4PdfDocument,
  drawPageNumber,
  drawReportHeader,
  tableStartYAfterHeader,
} from "../shared/layout.js";
import { drawPortfolioSummaryBlock } from "../shared/renderPortfolioSummary.js";
import type { PortfolioShareReport } from "./types.js";

export async function renderPortfolioSharePdfBuffer(report: PortfolioShareReport): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const collector = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  });
  await renderPortfolioSharePdfToStream(report, collector);
  return Buffer.concat(chunks);
}

export async function renderPortfolioSharePdf(
  report: PortfolioShareReport,
  outputPath: string,
): Promise<void> {
  await renderPortfolioSharePdfToStream(report, createWriteStream(outputPath));
}

async function renderPortfolioSharePdfToStream(
  report: PortfolioShareReport,
  stream: NodeJS.WritableStream,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = createA4PdfDocument();
    doc.pipe(stream);
    const tableW = CONTENT_W;

    drawReportHeader(doc, report.entity, report.title, {
      scheduleLabel: report.scheduleLabel,
      width: tableW,
      titleUnderline: true,
    });

    const y = tableStartYAfterHeader(doc, TABLE_GAP_AFTER_HEADER);
    drawPortfolioSummaryBlock(doc, y, report.breakdown, report.asAtLabel, tableW, report.chartColors);

    if (report.pageNumber > 0) {
      drawPageNumber(doc, report.pageNumber, tableW);
    }

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}
