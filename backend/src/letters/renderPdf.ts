import PDFDocument from "pdfkit";
import type { AuditLetterModel, LetterProductSection } from "./types.js";
import { DEBENTURE_HOLDER, MSPS_LETTERHEAD } from "./types.js";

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
  const a = model.addressee;
  for (const line of [a.contactName, a.contactTitle, a.organization, ...a.addressLines]) {
    if (line?.trim()) doc.text(line.trim());
  }
}

function writeInvestmentTable(doc: PDFKit.PDFDocument, section: LetterProductSection): void {
  doc.moveDown(0.4);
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

  const rightX = 320;
  doc.font("Times-Bold").fontSize(12).text(MSPS_LETTERHEAD.title, 50, 50, { width: 250 });
  doc.font("Times-Roman").fontSize(9).text(MSPS_LETTERHEAD.trustees, 50, doc.y + 2, { width: 250 });
  let y = 50;
  doc.font("Times-Roman").fontSize(9);
  for (const line of [
    ...MSPS_LETTERHEAD.addressLines,
    ...MSPS_LETTERHEAD.phones,
    MSPS_LETTERHEAD.website,
  ]) {
    doc.text(line, rightX, y, { width: 220, align: "right" });
    y += 12;
  }

  doc.moveDown(2);
  doc.x = 50;
  doc.fontSize(10);
  doc.text(model.letterDateLabel);
  doc.text("Private & Confidential");
  doc.font("Times-Bold").text("URGENT");
  doc.font("Times-Roman").text(`Our Ref. ${model.ourRef}`);
  doc.moveDown(0.8);
  writeAddressee(doc, model);
  doc.moveDown(0.8);
  doc.text(`Dear ${model.addressee.salutation || "Sir / Madam"},`);
  doc.moveDown(0.5);
  doc.font("Times-Bold").text("Audit Confirmation of Balance due to Mercantile Service Provident Society");
  doc.text(`as at ${model.asAtLabel}`);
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
  doc.font("Times-Bold").text("Audit Confirmation of Balance due to Mercantile Service Provident Society");
  doc.text(`as at ${model.asAtLabel}`);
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
