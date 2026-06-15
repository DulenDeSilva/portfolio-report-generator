import PDFDocument from "pdfkit";
import { createWriteStream } from "node:fs";
import { formatMoney } from "../../core/money.js";
import { formatDate } from "../shared/dates.js";
import type { ScheduleC3Report } from "./types.js";

type PdfDoc = InstanceType<typeof PDFDocument>;

const PAGE_W = 595.28; // A4 portrait pt
const MARGIN = 40;
const CONTENT_W = PAGE_W - MARGIN * 2;

export async function renderScheduleC3Pdf(
  report: ScheduleC3Report,
  outputPath: string,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: MARGIN });
    const stream = createWriteStream(outputPath);
    doc.pipe(stream);

    doc.fontSize(9).text(report.scheduleLabel, MARGIN, MARGIN, {
      width: CONTENT_W,
      align: "right",
    });

    doc.moveDown(0.5);
    doc.fontSize(12).text(report.entity, { align: "center" });
    doc.fontSize(11).text(report.title, { align: "center" });
    doc.moveDown(1);

    drawTable(doc, report);

    doc.moveDown(1.5);
    doc.fontSize(10).text("Summary", { underline: true });
    doc.moveDown(0.3);
    drawSummary(doc, report);

    doc.fontSize(9).text(`Page - ${report.pageNumber}`, MARGIN, doc.page.height - MARGIN - 12, {
      width: CONTENT_W,
      align: "right",
    });

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });
}

function drawTable(doc: PdfDoc, report: ScheduleC3Report): void {
  const cols = [
    { label: "FILE NO", w: 38 },
    { label: "INSTITUTION", w: 95 },
    { label: "TYPE", w: 58 },
    { label: "RATE%", w: 38 },
    { label: "PERIOD", w: 48 },
    { label: "MATURITY", w: 58 },
    { label: "AMOUNT (Rs)", w: 72 },
    { label: "TOTAL (Rs)", w: 72 },
  ];

  const startX = MARGIN;
  let y = doc.y;
  const rowH = 14;
  const headerH = 24;

  doc.fontSize(7).font("Helvetica-Bold");
  let x = startX;
  for (const col of cols) {
    doc.text(col.label, x, y, { width: col.w, align: "left" });
    x += col.w;
  }
  y += headerH;
  doc.font("Helvetica");

  for (const row of report.rows) {
    if (y > doc.page.height - MARGIN - 80) {
      doc.addPage();
      y = MARGIN;
    }
    x = startX;
    const cells = [
      row.fileNo,
      row.institution,
      row.type,
      row.interestRate !== undefined ? String(row.interestRate) : "",
      row.period ?? "",
      formatDate(row.maturityDate),
      formatMoney(row.amount),
      row.monthSubtotal !== undefined ? formatMoney(row.monthSubtotal) : "",
    ];
    doc.fontSize(6.5);
    for (let i = 0; i < cols.length; i++) {
      doc.text(cells[i], x, y, { width: cols[i].w, align: "left", lineBreak: false });
      x += cols[i].w;
    }
    y += rowH;
  }

  doc.font("Helvetica-Bold").fontSize(7);
  doc.text("Total (Rs.)", startX, y, { width: cols[0].w + cols[1].w + cols[2].w + cols[3].w + cols[4].w + cols[5].w });
  doc.text(formatMoney(report.grandTotal), startX + cols.slice(0, 7).reduce((s, c) => s + c.w, 0), y, {
    width: cols[7].w,
  });
  doc.font("Helvetica");
  doc.y = y + rowH;
}

function drawSummary(doc: PdfDoc, report: ScheduleC3Report): void {
  const { summary } = report;
  doc.fontSize(7);

  const headers = ["Month", "Fixed Deposits", "Repos", "Debentures", "Total"];
  const colW = [70, 90, 80, 90, 90];
  let x = MARGIN;
  let y = doc.y;
  doc.font("Helvetica-Bold");
  for (let i = 0; i < headers.length; i++) {
    doc.text(headers[i], x, y, { width: colW[i] });
    x += colW[i];
  }
  y += 14;
  doc.font("Helvetica");

  for (const m of summary.months) {
    x = MARGIN;
    const vals = [
      m.monthName,
      m.fixedDeposits.isZero() ? "" : formatMoney(m.fixedDeposits),
      m.repos.isZero() ? "" : formatMoney(m.repos),
      m.debentures.isZero() ? "" : formatMoney(m.debentures),
      formatMoney(m.total),
    ];
    for (let i = 0; i < vals.length; i++) {
      doc.text(vals[i], x, y, { width: colW[i] });
      x += colW[i];
    }
    y += 12;
  }

  doc.font("Helvetica-Bold");
  x = MARGIN;
  const totals = [
    "Total",
    formatMoney(summary.totals.fixedDeposits),
    formatMoney(summary.totals.repos),
    formatMoney(summary.totals.debentures),
    formatMoney(summary.totals.total),
  ];
  for (let i = 0; i < totals.length; i++) {
    doc.text(totals[i], x, y, { width: colW[i] });
    x += colW[i];
  }
  doc.font("Helvetica");
  doc.y = y + 14;
}
