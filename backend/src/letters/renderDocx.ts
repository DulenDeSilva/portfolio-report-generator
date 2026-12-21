import {
  AlignmentType,
  BorderStyle,
  Document,
  Header,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
} from "docx";
import { formatAddresseeLines } from "./format.js";
import type { AuditLetterModel, LetterInvestmentLine, LetterProductSection } from "./types.js";
import { DEBENTURE_HOLDER, MSPS_LETTERHEAD } from "./types.js";

function p(
  text: string,
  opts?: {
    bold?: boolean;
    size?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    font?: string;
    underline?: boolean;
  },
): Paragraph {
  return new Paragraph({
    alignment: opts?.align,
    children: [
      new TextRun({
        text,
        bold: opts?.bold,
        size: opts?.size ?? 20,
        font: opts?.font ?? "Times New Roman",
        underline: opts?.underline ? { type: UnderlineType.SINGLE } : undefined,
      }),
    ],
  });
}

function blank(n = 1): Paragraph[] {
  return Array.from({ length: n }, () => new Paragraph({ children: [] }));
}

function addresseeParagraphs(model: AuditLetterModel): Paragraph[] {
  return formatAddresseeLines(model.addressee).map((line) => p(line));
}

function cell(text: string, width: number, bold = false): TableCell {
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
      left: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
      right: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
    },
    children: [
      new Paragraph({
        children: [new TextRun({ text, bold, size: 16, font: "Times New Roman" })],
      }),
    ],
  });
}

function debentureParagraphs(section: LetterProductSection): Array<Paragraph | Table> {
  const blocks: Array<Paragraph | Table> = [p(section.title, { bold: true })];
  for (const issue of section.issues ?? []) {
    blocks.push(
      ...blank(1),
      p(issue.title, { bold: true }),
      p(`${issue.quantityDisplay} debentures (Rs. 100/- per debenture)`),
      p(`Interest Rate Applicable – ${issue.rateDisplay} p.a.`),
      p(`Trustee to the Issue – ${issue.trustee || "________________"}`),
    );
  }
  return blocks;
}

function accountTable(section: LetterProductSection): Array<Paragraph | Table> {
  const widths = [3600, 2800, 2800];
  const header = new TableRow({
    children: [
      cell("Account Type", widths[0]!, true),
      cell("Account Number", widths[1]!, true),
      cell("Amount (Rs.)", widths[2]!, true),
    ],
  });
  const rows = (section.accounts ?? []).map(
    (account) =>
      new TableRow({
        children: [
          cell(account.accountType, widths[0]!),
          cell(account.accountNumber, widths[1]!),
          cell(account.amountDisplay, widths[2]!),
        ],
      }),
  );
  return [
    new Table({
      width: { size: 9200, type: WidthType.DXA },
      rows: [header, ...rows],
    }),
    ...blank(1),
  ];
}

function investmentTable(section: LetterProductSection): Array<Paragraph | Table> {
  if (section.product === "account") return accountTable(section);
  if (section.product === "debenture") return debentureParagraphs(section);
  if (section.product === "tbond") {
    return [p(`Treasury Bonds (Face Value) = Rs. ${section.faceValueDisplay ?? ""}`, { bold: true })];
  }
  const widths = [900, 1800, 1400, 1400, 1800, 900];
  const refHeader = section.product === "repo" ? "Ref No." : "Account No.";
  const header = new TableRow({
    children: [
      cell("Invest. Type", widths[0]!, true),
      cell(refHeader, widths[1]!, true),
      cell("Date of Deposit", widths[2]!, true),
      cell("Date of Maturity", widths[3]!, true),
      cell("Amount (Rs.)", widths[4]!, true),
      cell("Rate", widths[5]!, true),
    ],
  });
  const rows = section.lines.map(
    (line: LetterInvestmentLine) =>
      new TableRow({
        children: [
          cell(line.investType, widths[0]!),
          cell(line.accountOrRef, widths[1]!),
          cell(line.depositDate, widths[2]!),
          cell(line.maturityDate, widths[3]!),
          cell(line.amountDisplay, widths[4]!),
          cell(line.rateDisplay, widths[5]!),
        ],
      }),
  );
  return [
    p(section.title, { bold: true, size: 20 }),
    new Table({
      width: { size: 9200, type: WidthType.DXA },
      rows: [header, ...rows],
    }),
    ...blank(1),
  ];
}

export async function renderAuditLetterDocx(model: AuditLetterModel): Promise<Buffer> {
  const auditorBlock = [model.auditor.name, ...model.auditor.addressLines].filter(Boolean);

  const children: Array<Paragraph | Table> = [
    p(MSPS_LETTERHEAD.title, {
      size: 44,
      align: AlignmentType.CENTER,
      font: "Old English Text MT",
    }),
    p(MSPS_LETTERHEAD.trustees, { size: 20, align: AlignmentType.CENTER }),
    ...MSPS_LETTERHEAD.addressLines.map((l) => p(l, { size: 18, align: AlignmentType.RIGHT })),
    ...MSPS_LETTERHEAD.phones.map((l) => p(l, { size: 18, align: AlignmentType.RIGHT })),
    p(MSPS_LETTERHEAD.website, { size: 18, align: AlignmentType.RIGHT }),
    ...blank(1),
    p(model.letterDateLabel),
    ...blank(1),
    p("Private & Confidential"),
    ...blank(1),
    p("URGENT", { bold: true, align: AlignmentType.CENTER }),
    ...blank(2),
    p(`Our Ref. ${model.ourRef}`),
    ...blank(1),
    ...addresseeParagraphs(model),
    ...blank(1),
    p(`Dear ${model.addressee.salutation || "Sir / Madam"},`),
    ...blank(1),
    p("Audit Confirmation of Balance due to Mercantile Service Provident Society", { bold: true, underline: true }),
    p(`as at ${model.asAtLabel}`, { bold: true, underline: true }),
    ...blank(1),
    p(
      `Please return the attached slip directly to our Auditors M/s ${model.auditor.name} with a copy to us indicating whether or not you agree with the balance shown below. In the event of disagreement, please record the balance shown in your records and provide the Auditors with details of the difference.`,
    ),
    ...blank(1),
    p(`Postal address of ${model.auditor.name}:`, { bold: true }),
    ...auditorBlock.map((l) => p(l)),
    ...blank(1),
    p("Email address of MSPS:", { bold: true }),
    p(model.mspsEmail),
    ...(model.sections.some((section) => section.product === "debenture")
      ? [
          ...blank(1),
          p(`Debenture Holder’s Name :- ${DEBENTURE_HOLDER.name}`),
          p(DEBENTURE_HOLDER.careOf),
          p(`CDS Account No. :- ${DEBENTURE_HOLDER.cdsAccountNo}`),
        ]
      : []),
    ...blank(2),
    p("Yours faithfully,"),
    ...blank(3),
    p("-/rp"),
    ...blank(2),
    p("————————————————————————————"),
    ...blank(1),
    p(`To: M/s. ${model.auditor.name}`, { bold: true }),
    ...model.auditor.addressLines.map((l) => p(l)),
    ...blank(1),
    p("From:", { bold: true }),
    ...addresseeParagraphs(model),
    ...blank(1),
    p("Dear Sir,"),
    ...blank(1),
    p("Audit Confirmation of Balance due to Mercantile Service Provident Society", { bold: true, underline: true }),
    p(`as at ${model.asAtLabel}`, { bold: true, underline: true }),
    ...(model.sections.some((section) => section.product === "debenture")
      ? [p(DEBENTURE_HOLDER.slipAccount)]
      : []),
    ...blank(1),
    p("Please strike out A or B."),
    ...blank(1),
    p("A  We confirm that the balance due to the above Provident Society as at date above was"),
    ...blank(1),
  ];

  for (const section of model.sections) {
    children.push(...investmentTable(section));
  }

  children.push(
    ...blank(1),
    p(
      "B  According to our records, the amount due by us to / due to us by* the above Provident Society as at the above date was      LKR.",
    ),
    p("(See details of difference attached / overleaf)."),
    ...blank(2),
    p("Yours faithfully,"),
    ...blank(2),
    p("Signature :"),
    p("Position :"),
    p("Date :"),
  );

  const document = new Document({
    sections: [
      {
        properties: {},
        headers: {
          default: new Header({
            children: [],
          }),
        },
        children,
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(document));
}
