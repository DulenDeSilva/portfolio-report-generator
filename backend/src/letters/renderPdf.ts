import { existsSync } from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { formatAddresseeLines } from "./format.js";
import {
  LETTER_LEFT_MARGIN_PT,
  LETTER_PDF_CONTENT_WIDTH_PT,
  LETTER_PDF_RIGHT_EDGE_PT,
  LETTER_PDF_RIGHT_MARGIN_PT,
} from "./layout.js";
import { resolveLetterBodyFont, type LetterFontFaces } from "./letterFont.js";
import type { AuditLetterModel, LetterProductSection } from "./types.js";
import { DEBENTURE_HOLDER, MSPS_LETTERHEAD } from "./types.js";

/** Installed Old English Text MT — the letterhead face. Not bundled; it is a system font. */
function oldEnglishFontPath(): string | undefined {
  const windir = process.env.WINDIR ?? "C:\\Windows";
  const candidates = [
    path.join(windir, "Fonts", "OLDENGL.TTF"),
    "/Library/Fonts/OLDENGL.TTF",
    "/usr/share/fonts/truetype/msttcorefonts/OLDENGL.TTF",
  ];
  return candidates.find((file) => existsSync(file));
}

function collect(
  doc: PDFKit.PDFDocument,
  chunks: Buffer[],
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
}

function writeAddressee(doc: PDFKit.PDFDocument, model: AuditLetterModel): void {
  for (const line of formatAddresseeLines(model.addressee)) {
    doc.text(line);
  }
}

function registerBodyFonts(doc: PDFKit.PDFDocument, font: LetterFontFaces): { regular: string; bold: string } {
  if (font.pdf.regularFile && font.pdf.boldFile) {
    doc.registerFont("LetterBody", font.pdf.regularFile, font.pdf.regularFamily);
    doc.registerFont("LetterBody-Bold", font.pdf.boldFile, font.pdf.boldFamily);
    return { regular: "LetterBody", bold: "LetterBody-Bold" };
  }
  return { regular: font.pdf.regular, bold: font.pdf.bold };
}

interface PdfTableColumn {
  header: string;
  width: number;
  align?: "left" | "right";
}

function columnWidths(weights: number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => (LETTER_PDF_CONTENT_WIDTH_PT * weight) / total);
}

function drawPdfTable(
  doc: PDFKit.PDFDocument,
  fonts: { regular: string; bold: string },
  fontSize: number,
  columns: PdfTableColumn[],
  rows: string[][],
): void {
  const left = LETTER_LEFT_MARGIN_PT;
  const padX = 4;
  const padY = 3;
  let y = doc.y + 6;

  const drawRow = (values: string[], bold: boolean) => {
    doc.font(bold ? fonts.bold : fonts.regular).fontSize(fontSize);
    const textHeights = values.map((value, index) =>
      doc.heightOfString(value || " ", { width: Math.max(12, columns[index]!.width - padX * 2) }),
    );
    const rowHeight = Math.max(fontSize + padY * 2, ...textHeights.map((height) => height + padY * 2));
    if (y + rowHeight > doc.page.height - doc.page.margins.bottom) {
      doc.addPage();
      y = doc.page.margins.top;
    }
    let x = left;
    doc.lineWidth(0.6).strokeColor("#000000");
    for (let index = 0; index < columns.length; index++) {
      const column = columns[index]!;
      doc.rect(x, y, column.width, rowHeight).stroke();
      doc.fillColor("#000000").text(values[index] ?? "", x + padX, y + padY, {
        width: Math.max(12, column.width - padX * 2),
        align: column.align ?? "left",
      });
      x += column.width;
    }
    y += rowHeight;
  };

  drawRow(
    columns.map((column) => column.header),
    true,
  );
  for (const row of rows) drawRow(row, false);

  doc.x = left;
  doc.y = y + 8;
}

function writeInvestmentTable(
  doc: PDFKit.PDFDocument,
  section: LetterProductSection,
  fonts: { regular: string; bold: string },
  bodySize: number,
  tableSize: number,
): void {
  doc.moveDown(0.4);
  if (section.product === "account") {
    const widths = columnWidths([2.2, 1.7, 1.5]);
    drawPdfTable(
      doc,
      fonts,
      tableSize,
      [
        { header: "Account Type", width: widths[0]! },
        { header: "Account Number", width: widths[1]! },
        { header: "Amount (Rs.)", width: widths[2]!, align: "right" },
      ],
      (section.accounts ?? []).map((account) => [
        account.accountType,
        account.accountNumber,
        account.amountDisplay,
      ]),
    );
    return;
  }
  if (section.product === "cds") {
    const widths = columnWidths([1.1, 2.2, 1.1, 1.3, 1.4]);
    drawPdfTable(
      doc,
      fonts,
      tableSize,
      [
        { header: "Debenture Issue year", width: widths[0]! },
        { header: "Institute", width: widths[1]! },
        { header: "Coupon Rate", width: widths[2]!, align: "right" },
        { header: "Maturity Date", width: widths[3]! },
        { header: "Balance", width: widths[4]!, align: "right" },
      ],
      (section.cdsRows ?? []).map((row) => [
        row.issueYear,
        row.institute,
        row.couponRate,
        row.maturityDate,
        row.balance,
      ]),
    );
    return;
  }
  if (section.product === "debenture") {
    doc.font(fonts.bold).fontSize(bodySize).text(section.title);
    for (const issue of section.issues ?? []) {
      doc.moveDown(0.3);
      doc.font(fonts.bold).fontSize(bodySize).text(issue.title);
      doc.font(fonts.regular).text(`Rs.${issue.quantityDisplay} (Rs. 100/- per debenture)`);
      doc.text(`Interest Rate Applicable – ${issue.rateDisplay} p.a.`);
      doc.text(`Trustee to the Issue – ${issue.trustee || "________________"}`);
    }
    return;
  }
  if (section.product === "tbond") {
    doc.font(fonts.bold).fontSize(bodySize).text(`Treasury Bonds (Face Value) = Rs. ${section.faceValueDisplay ?? ""}`);
    return;
  }
  doc.font(fonts.bold).fontSize(bodySize).text(section.title);
  const refHeader = section.product === "repo" ? "Ref No." : "Account No.";
  const widths = columnWidths([0.9, 1.7, 1.3, 1.3, 1.6, 0.9]);
  drawPdfTable(
    doc,
    fonts,
    tableSize,
    [
      { header: "Invest. Type", width: widths[0]! },
      { header: refHeader, width: widths[1]! },
      { header: "Date of Deposit", width: widths[2]! },
      { header: "Date of Maturity", width: widths[3]! },
      { header: "Amount (Rs.)", width: widths[4]!, align: "right" },
      { header: "Rate", width: widths[5]!, align: "right" },
    ],
    section.lines.map((line) => [
      line.investType,
      line.accountOrRef,
      line.depositDate,
      line.maturityDate,
      line.amountDisplay,
      line.rateDisplay,
    ]),
  );
}

export async function renderAuditLetterPdf(model: AuditLetterModel): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margins: {
      top: 50,
      bottom: 50,
      left: LETTER_LEFT_MARGIN_PT,
      right: LETTER_PDF_RIGHT_MARGIN_PT,
    },
  });
  const chunks: Buffer[] = [];
  const done = collect(doc, chunks);

  const oldEnglish = oldEnglishFontPath();
  if (oldEnglish) doc.registerFont("OldEnglish", oldEnglish);
  const bodyFont = resolveLetterBodyFont(model.bodyFont);
  const fonts = registerBodyFonts(doc, bodyFont);
  doc.font(oldEnglish ? "OldEnglish" : "Times-Bold").fontSize(22);
  doc.text(MSPS_LETTERHEAD.title, LETTER_LEFT_MARGIN_PT, 46, {
    width: LETTER_PDF_CONTENT_WIDTH_PT,
    align: "center",
  });
  doc.font("Times-Roman").fontSize(10).text(MSPS_LETTERHEAD.trustees, LETTER_LEFT_MARGIN_PT, doc.y + 2, {
    width: LETTER_PDF_CONTENT_WIDTH_PT,
    align: "center",
  });
  let y = doc.y + 8;
  doc.font("Times-Roman").fontSize(9);
  for (const line of [
    ...MSPS_LETTERHEAD.addressLines,
    ...MSPS_LETTERHEAD.phones,
    MSPS_LETTERHEAD.website,
  ]) {
    doc.text(line, LETTER_LEFT_MARGIN_PT, y, { width: LETTER_PDF_CONTENT_WIDTH_PT, align: "right" });
    y += 12;
  }

  doc.x = LETTER_LEFT_MARGIN_PT;
  doc.y = y + 10;
  doc.moveDown(0.4);
  doc.font(fonts.regular).fontSize(bodyFont.sizePt);
  doc.text(model.letterDateLabel);
  doc.moveDown(1);
  doc.text("Private & Confidential");
  doc.moveDown(1);
  doc.font(fonts.bold).text("URGENT", LETTER_LEFT_MARGIN_PT, doc.y, {
    width: LETTER_PDF_CONTENT_WIDTH_PT,
    align: "center",
  });
  doc.moveDown(1);
  doc.moveDown(1);
  doc.font(fonts.regular).text(`Our Ref. ${model.ourRef}`, LETTER_LEFT_MARGIN_PT, doc.y);
  doc.moveDown(0.8);
  writeAddressee(doc, model);
  doc.moveDown(0.8);
  doc.text(`Dear ${model.addressee.salutation || "Sir / Madam"},`);
  doc.moveDown(0.5);
  doc.font(fonts.bold).text("Audit Confirmation of Balance due to Mercantile Service Provident Society", { underline: true });
  doc.text(`as at ${model.asAtLabel}`, { underline: true });
  doc.moveDown(0.5);
  doc.font(fonts.regular).fontSize(bodyFont.sizePt);
  doc.text(
    `Please return the attached slip directly to our Auditors M/s ${model.auditor.name} with a copy to us indicating whether or not you agree with the balance shown below. In the event of disagreement, please record the balance shown in your records and provide the Auditors with details of the difference.`,
    { align: "justify" },
  );
  doc.moveDown(0.5);
  if (model.product === "cds") {
    const holderLabel = "Account Holder’s Name :- ";
    doc.font(fonts.regular).fontSize(bodyFont.sizePt);
    const nameX = LETTER_LEFT_MARGIN_PT + doc.widthOfString(holderLabel);
    const holderY = doc.y;
    doc.text(holderLabel, LETTER_LEFT_MARGIN_PT, holderY, { lineBreak: false });
    doc.text(DEBENTURE_HOLDER.name, nameX, holderY, {
      width: LETTER_PDF_CONTENT_WIDTH_PT - (nameX - LETTER_LEFT_MARGIN_PT),
    });
    doc.text(DEBENTURE_HOLDER.careOf, nameX, doc.y);
    doc.x = LETTER_LEFT_MARGIN_PT;
    doc.moveDown(0.3);
    doc.text(`CDS Account No. :- ${DEBENTURE_HOLDER.cdsAccountNo}`);
    doc.moveDown(0.4);
  }
  doc.text(`Postal address of ${model.auditor.name}:`);
  doc.text(model.auditor.name);
  for (const line of model.auditor.addressLines) doc.text(line);
  doc.moveDown(0.3);
  doc.text("Email address of MSPS:");
  doc.text(model.mspsEmail);
  if (model.product !== "cds" && model.sections.some((section) => section.product === "debenture")) {
    doc.moveDown(0.4);
    doc.text(`Debenture Holder’s Name :- ${DEBENTURE_HOLDER.name}`);
    doc.text(DEBENTURE_HOLDER.careOf);
    doc.text(`CDS Account No. :- ${DEBENTURE_HOLDER.cdsAccountNo}`);
  }
  doc.moveDown(1);
  doc.text("Yours faithfully,");
  doc.moveDown(2);
  doc.text("-/rp");

  doc.moveDown(1.5);
  doc
    .moveTo(LETTER_LEFT_MARGIN_PT, doc.y)
    .lineTo(LETTER_PDF_RIGHT_EDGE_PT, doc.y)
    .dash(3, { space: 3 })
    .stroke()
    .undash();
  doc.moveDown(1);

  doc.font(fonts.bold).text(`To: M/s. ${model.auditor.name}`);
  doc.font(fonts.regular);
  for (const line of model.auditor.addressLines) doc.text(line);
  doc.moveDown(0.5);
  doc.font(fonts.bold).text("From:");
  doc.font(fonts.regular);
  writeAddressee(doc, model);
  doc.moveDown(0.5);
  doc.text("Dear Sir,");
  doc.moveDown(0.3);
  doc.font(fonts.bold).text("Audit Confirmation of Balance due to Mercantile Service Provident Society", { underline: true });
  doc.text(`as at ${model.asAtLabel}`, { underline: true });
  if (model.sections.some((section) => section.product === "debenture")) {
    doc.font(fonts.regular).text(DEBENTURE_HOLDER.slipAccount);
  }
  doc.font(fonts.regular).moveDown(0.4);
  doc.text("Please strike out A or B.");
  doc.moveDown(0.3);
  doc.text(
    "A  We confirm that the balance due to the above Provident Society as at date above was",
  );
  for (const section of model.sections) {
    writeInvestmentTable(doc, section, fonts, bodyFont.sizePt, bodyFont.tableSizePt);
  }
  doc.font(fonts.regular).fontSize(bodyFont.sizePt);
  doc.moveDown(0.6);
  doc.text(
    "B  According to our records, the amount due by us to / due to us by* the above Provident Society as at the above date was      LKR.",
  );
  doc.text("(See details of difference attached / overleaf).");
  doc.moveDown(1);
  doc.text("Yours faithfully,");
  doc.moveDown(1);
  doc.text("Signature :");
  doc.text("Position :");
  doc.text("Date :");

  doc.end();
  return done;
}
