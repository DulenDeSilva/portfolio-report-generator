import { existsSync } from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { formatAddresseeLines } from "./format.js";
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

function writeInvestmentTable(doc: PDFKit.PDFDocument, section: LetterProductSection): void {
  doc.moveDown(0.4);
  if (section.product === "account") {
    doc.font("Times-Bold").fontSize(9).text("Account Type          Account Number          Amount (Rs.)");
    doc.font("Times-Roman").fontSize(9);
    for (const account of section.accounts ?? []) {
      doc.text(`${account.accountType}          ${account.accountNumber}          ${account.amountDisplay}`);
    }
    return;
  }
  if (section.product === "debenture") {
    doc.font("Times-Bold").fontSize(10).text(section.title);
    for (const issue of section.issues ?? []) {
      doc.moveDown(0.3);
      doc.font("Times-Bold").fontSize(10).text(issue.title);
      doc.font("Times-Roman").text(`${issue.quantityDisplay} debentures (Rs. 100/- per debenture)`);
      doc.text(`Interest Rate Applicable – ${issue.rateDisplay} p.a.`);
      doc.text(`Trustee to the Issue – ${issue.trustee || "________________"}`);
    }
    return;
  }
  if (section.product === "tbond") {
    doc.font("Times-Bold").fontSize(10).text(`Treasury Bonds (Face Value) = Rs. ${section.faceValueDisplay ?? ""}`);
    return;
  }
  doc.font("Times-Bold").fontSize(10).text(section.title);
  doc.font("Times-Bold").fontSize(8);
  const refHeader = section.product === "repo" ? "Ref No." : "Account No.";
  doc.text(`Invest. Type | ${refHeader} | Deposit | Maturity | Amount (Rs.) | Rate`);
  doc.font("Times-Roman").fontSize(8);
  for (const line of section.lines) {
    doc.text(
      `${line.investType} | ${line.accountOrRef} | ${line.depositDate} | ${line.maturityDate} | ${line.amountDisplay} | ${line.rateDisplay}`,
    );
  }
}

export async function renderAuditLetterPdf(model: AuditLetterModel): Promise<Buffer> {
  const doc = new PDFDocument({ margin: 50, size: "A4" });
  const chunks: Buffer[] = [];
  const done = collect(doc, chunks);

  const oldEnglish = oldEnglishFontPath();
  if (oldEnglish) doc.registerFont("OldEnglish", oldEnglish);
  doc.font(oldEnglish ? "OldEnglish" : "Times-Bold").fontSize(22);
  doc.text(MSPS_LETTERHEAD.title, 50, 46, { width: 495, align: "center" });
  doc.font("Times-Roman").fontSize(10).text(MSPS_LETTERHEAD.trustees, 50, doc.y + 2, { width: 495, align: "center" });
  let y = doc.y + 8;
  doc.font("Times-Roman").fontSize(9);
  for (const line of [
    ...MSPS_LETTERHEAD.addressLines,
    ...MSPS_LETTERHEAD.phones,
    MSPS_LETTERHEAD.website,
  ]) {
    doc.text(line, 300, y, { width: 245, align: "right" });
    y += 12;
  }

  doc.x = 50;
  doc.y = y + 10;
  doc.moveDown(0.4);
  doc.fontSize(10);
  doc.text(model.letterDateLabel);
  doc.moveDown(1);
  doc.text("Private & Confidential");
  doc.moveDown(1);
  doc.font("Times-Bold").text("URGENT", 50, doc.y, { width: 495, align: "center" });
  doc.moveDown(1);
  doc.moveDown(1);
  doc.font("Times-Roman").text(`Our Ref. ${model.ourRef}`, 50, doc.y);
  doc.moveDown(0.8);
  writeAddressee(doc, model);
  doc.moveDown(0.8);
  doc.text(`Dear ${model.addressee.salutation || "Sir / Madam"},`);
  doc.moveDown(0.5);
  doc.font("Times-Bold").text("Audit Confirmation of Balance due to Mercantile Service Provident Society", { underline: true });
  doc.text(`as at ${model.asAtLabel}`, { underline: true });
  doc.moveDown(0.5);
  doc.font("Times-Roman").fontSize(10);
  doc.text(
    `Please return the attached slip directly to our Auditors M/s ${model.auditor.name} with a copy to us indicating whether or not you agree with the balance shown below. In the event of disagreement, please record the balance shown in your records and provide the Auditors with details of the difference.`,
    { align: "justify" },
  );
  doc.moveDown(0.5);
  doc.text(`Postal address of ${model.auditor.name}:`);
  doc.text(model.auditor.name);
  for (const line of model.auditor.addressLines) doc.text(line);
  doc.moveDown(0.3);
  doc.text("Email address of MSPS:");
  doc.text(model.mspsEmail);
  if (model.sections.some((section) => section.product === "debenture")) {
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
  doc.moveTo(50, doc.y).lineTo(545, doc.y).dash(3, { space: 3 }).stroke().undash();
  doc.moveDown(1);

  doc.font("Times-Bold").text(`To: M/s. ${model.auditor.name}`);
  doc.font("Times-Roman");
  for (const line of model.auditor.addressLines) doc.text(line);
  doc.moveDown(0.5);
  doc.font("Times-Bold").text("From:");
  doc.font("Times-Roman");
  writeAddressee(doc, model);
  doc.moveDown(0.5);
  doc.text("Dear Sir,");
  doc.moveDown(0.3);
  doc.font("Times-Bold").text("Audit Confirmation of Balance due to Mercantile Service Provident Society", { underline: true });
  doc.text(`as at ${model.asAtLabel}`, { underline: true });
  if (model.sections.some((section) => section.product === "debenture")) {
    doc.font("Times-Roman").text(DEBENTURE_HOLDER.slipAccount);
  }
  doc.font("Times-Roman").moveDown(0.4);
  doc.text("Please strike out A or B.");
  doc.moveDown(0.3);
  doc.text(
    "A  We confirm that the balance due to the above Provident Society as at date above was",
  );
  for (const section of model.sections) writeInvestmentTable(doc, section);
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
