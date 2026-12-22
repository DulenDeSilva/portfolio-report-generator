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
import { LETTER_LEFT_MARGIN_TWIPS } from "./layout.js";
import { resolveLetterBodyFont, type LetterFontFaces } from "./letterFont.js";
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
  body?: LetterFontFaces,
): Paragraph {
  return new Paragraph({
    alignment: opts?.align,
    children: [
      new TextRun({
        text,
        bold: opts?.bold,
        size: opts?.size ?? (body ? body.sizePt * 2 : 20),
        font: opts?.font ?? body?.docx ?? "Times New Roman",
        underline: opts?.underline ? { type: UnderlineType.SINGLE } : undefined,
      }),
    ],
  });
}

function blank(n = 1): Paragraph[] {
  return Array.from({ length: n }, () => new Paragraph({ children: [] }));
}

function addresseeParagraphs(model: AuditLetterModel, body: LetterFontFaces): Paragraph[] {
  return formatAddresseeLines(model.addressee).map((line) => p(line, undefined, body));
}

/** C/O MSPS sits under the account holder name, not under the label. */
function cdsHolderTable(body: LetterFontFaces): Table {
  const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const borders = { top: none, bottom: none, left: none, right: none };
  const labelWidth = 3200;
  const valueWidth = 6000;
  const line = (text: string, bold = false) =>
    new Paragraph({
      children: [
        new TextRun({
          text,
          bold,
          size: body.sizePt * 2,
          font: body.docx,
        }),
      ],
    });
  return new Table({
    width: { size: labelWidth + valueWidth, type: WidthType.DXA },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: labelWidth, type: WidthType.DXA },
            borders,
            children: [line("Account Holder’s Name :-", true)],
          }),
          new TableCell({
            width: { size: valueWidth, type: WidthType.DXA },
            borders,
            children: [line(DEBENTURE_HOLDER.name), line(DEBENTURE_HOLDER.careOf)],
          }),
        ],
      }),
    ],
  });
}

function cell(text: string, width: number, body: LetterFontFaces, bold = false): TableCell {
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
        children: [new TextRun({ text, bold, size: body.tableSizePt * 2, font: body.docx })],
      }),
    ],
  });
}

function debentureParagraphs(section: LetterProductSection, body: LetterFontFaces): Array<Paragraph | Table> {
  const blocks: Array<Paragraph | Table> = [p(section.title, { bold: true }, body)];
  for (const issue of section.issues ?? []) {
    blocks.push(
      ...blank(1),
      p(issue.title, { bold: true }, body),
      p(`Rs.${issue.quantityDisplay} (Rs. 100/- per debenture)`, undefined, body),
      p(`Interest Rate Applicable – ${issue.rateDisplay} p.a.`, undefined, body),
      p(`Trustee to the Issue – ${issue.trustee || "________________"}`, undefined, body),
    );
  }
  return blocks;
}

function accountTable(section: LetterProductSection, body: LetterFontFaces): Array<Paragraph | Table> {
  const widths = [3600, 2800, 2800];
  const header = new TableRow({
    children: [
      cell("Account Type", widths[0]!, body, true),
      cell("Account Number", widths[1]!, body, true),
      cell("Amount (Rs.)", widths[2]!, body, true),
    ],
  });
  const rows = (section.accounts ?? []).map(
    (account) =>
      new TableRow({
        children: [
          cell(account.accountType, widths[0]!, body),
          cell(account.accountNumber, widths[1]!, body),
          cell(account.amountDisplay, widths[2]!, body),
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

function cdsTable(section: LetterProductSection, body: LetterFontFaces): Array<Paragraph | Table> {
  const widths = [1400, 2800, 1400, 1800, 1800];
  const header = new TableRow({
    children: [
      cell("Debenture Issue year", widths[0]!, body, true),
      cell("Institute", widths[1]!, body, true),
      cell("Coupon Rate", widths[2]!, body, true),
      cell("Maturity Date", widths[3]!, body, true),
      cell("Balance", widths[4]!, body, true),
    ],
  });
  const rows = (section.cdsRows ?? []).map(
    (row) =>
      new TableRow({
        children: [
          cell(row.issueYear, widths[0]!, body),
          cell(row.institute, widths[1]!, body),
          cell(row.couponRate, widths[2]!, body),
          cell(row.maturityDate, widths[3]!, body),
          cell(row.balance, widths[4]!, body),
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

function investmentTable(section: LetterProductSection, body: LetterFontFaces): Array<Paragraph | Table> {
  if (section.product === "account") return accountTable(section, body);
  if (section.product === "cds") return cdsTable(section, body);
  if (section.product === "debenture") return debentureParagraphs(section, body);
  if (section.product === "tbond") {
    return [p(`Treasury Bonds (Face Value) = Rs. ${section.faceValueDisplay ?? ""}`, { bold: true }, body)];
  }
  const widths = [900, 1800, 1400, 1400, 1800, 900];
  const refHeader = section.product === "repo" ? "Ref No." : "Account No.";
  const header = new TableRow({
    children: [
      cell("Invest. Type", widths[0]!, body, true),
      cell(refHeader, widths[1]!, body, true),
      cell("Date of Deposit", widths[2]!, body, true),
      cell("Date of Maturity", widths[3]!, body, true),
      cell("Amount (Rs.)", widths[4]!, body, true),
      cell("Rate", widths[5]!, body, true),
    ],
  });
  const rows = section.lines.map(
    (line: LetterInvestmentLine) =>
      new TableRow({
        children: [
          cell(line.investType, widths[0]!, body),
          cell(line.accountOrRef, widths[1]!, body),
          cell(line.depositDate, widths[2]!, body),
          cell(line.maturityDate, widths[3]!, body),
          cell(line.amountDisplay, widths[4]!, body),
          cell(line.rateDisplay, widths[5]!, body),
        ],
      }),
  );
  return [
    p(section.title, { bold: true }, body),
    new Table({
      width: { size: 9200, type: WidthType.DXA },
      rows: [header, ...rows],
    }),
    ...blank(1),
  ];
}

export async function renderAuditLetterDocx(model: AuditLetterModel): Promise<Buffer> {
  const auditorBlock = [model.auditor.name, ...model.auditor.addressLines].filter(Boolean);
  const body = resolveLetterBodyFont(model.bodyFont);
  const bp = (
    text: string,
    opts?: {
      bold?: boolean;
      size?: number;
      align?: (typeof AlignmentType)[keyof typeof AlignmentType];
      font?: string;
      underline?: boolean;
    },
  ) => p(text, opts, body);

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
    bp(model.letterDateLabel),
    ...blank(1),
    bp("Private & Confidential"),
    ...blank(1),
    bp("URGENT", { bold: true, align: AlignmentType.CENTER }),
    ...blank(2),
    bp(`Our Ref. ${model.ourRef}`),
    ...blank(1),
    ...addresseeParagraphs(model, body),
    ...blank(1),
    bp(`Dear ${model.addressee.salutation || "Sir / Madam"},`),
    ...blank(1),
    bp("Audit Confirmation of Balance due to Mercantile Service Provident Society", { bold: true, underline: true }),
    bp(`as at ${model.asAtLabel}`, { bold: true, underline: true }),
    ...blank(1),
    bp(
      `Please return the attached slip directly to our Auditors M/s ${model.auditor.name} with a copy to us indicating whether or not you agree with the balance shown below. In the event of disagreement, please record the balance shown in your records and provide the Auditors with details of the difference.`,
    ),
    ...blank(1),
    ...(model.product === "cds"
      ? [
          cdsHolderTable(body),
          ...blank(1),
          bp(`CDS Account No. :- ${DEBENTURE_HOLDER.cdsAccountNo}`),
          ...blank(1),
        ]
      : []),
    bp(`Postal address of ${model.auditor.name}:`, { bold: true }),
    ...auditorBlock.map((l) => bp(l)),
    ...blank(1),
    bp("Email address of MSPS:", { bold: true }),
    bp(model.mspsEmail),
    ...(model.product !== "cds" && model.sections.some((section) => section.product === "debenture")
      ? [
          ...blank(1),
          bp(`Debenture Holder’s Name :- ${DEBENTURE_HOLDER.name}`),
          bp(DEBENTURE_HOLDER.careOf),
          bp(`CDS Account No. :- ${DEBENTURE_HOLDER.cdsAccountNo}`),
        ]
      : []),
    ...blank(2),
    bp("Yours faithfully,"),
    ...blank(3),
    bp("-/rp"),
    ...blank(2),
    bp("————————————————————————————"),
    ...blank(1),
    bp(`To: M/s. ${model.auditor.name}`, { bold: true }),
    ...model.auditor.addressLines.map((l) => bp(l)),
    ...blank(1),
    bp("From:", { bold: true }),
    ...addresseeParagraphs(model, body),
    ...blank(1),
    bp("Dear Sir,"),
    ...blank(1),
    bp("Audit Confirmation of Balance due to Mercantile Service Provident Society", { bold: true, underline: true }),
    bp(`as at ${model.asAtLabel}`, { bold: true, underline: true }),
    ...(model.sections.some((section) => section.product === "debenture")
      ? [bp(DEBENTURE_HOLDER.slipAccount)]
      : []),
    ...blank(1),
    bp("Please strike out A or B."),
    ...blank(1),
    bp("A  We confirm that the balance due to the above Provident Society as at date above was"),
    ...blank(1),
  ];

  for (const section of model.sections) {
    children.push(...investmentTable(section, body));
  }

  children.push(
    ...blank(1),
    bp(
      "B  According to our records, the amount due by us to / due to us by* the above Provident Society as at the above date was      LKR.",
    ),
    bp("(See details of difference attached / overleaf)."),
    ...blank(2),
    bp("Yours faithfully,"),
    ...blank(2),
    bp("Signature :"),
    bp("Position :"),
    bp("Date :"),
  );

  const document = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              left: LETTER_LEFT_MARGIN_TWIPS,
            },
          },
        },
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
