import { describe, expect, it } from "vitest";
import { buildMasterFromItmsHoldings } from "../src/integrations/itmsToMaster.js";
import {
  accountLetterLines,
  buildCdsLetterModel,
  buildOurRef,
  emptyDfccGroup,
  listCdsDebentureRows,
} from "../src/letters/buildLetter.js";
import { renderAuditLetterHtml } from "../src/letters/renderHtml.js";
import { buildAuditLetterModel } from "../src/letters/buildLetter.js";
import { letterBodyFontFromBody } from "../src/letters/letterFont.js";
import { LETTER_LEFT_MARGIN_CM, LETTER_LEFT_MARGIN_TWIPS } from "../src/letters/layout.js";
import {
  formatAccountAmount,
  formatAddresseeLines,
  formatLetterAmount,
  formatLetterDateLabel,
  formatLetterRate,
} from "../src/letters/format.js";
import { groupLetterInstitutions } from "../src/letters/groupHoldings.js";

describe("audit letter formatting", () => {
  it("formats letter dates with ordinals", () => {
    expect(formatLetterDateLabel("2025-12-31")).toBe("31st December 2025");
    expect(formatLetterDateLabel("2026-01-12")).toBe("12th January 2026");
  });

  it("formats amounts like the sample letters", () => {
    expect(formatLetterAmount(601_251_781)).toBe("601,251,781/-");
    expect(formatLetterAmount(1_027_097_867.34)).toBe("1,027,097,867/34");
  });

  it("formats the recipient address like the sample letter", () => {
    expect(
      formatAddresseeLines({
        contactName: "Ms. Brenda Makeetharan",
        contactTitle: "Manager",
        organization: "Bank of Ceylon",
        addressLines: ["Supra Grade Branch", "Union Place", "Colombo 02"],
      }),
    ).toEqual([
      "Ms. Brenda Makeetharan",
      "Manager,",
      "Bank of Ceylon,",
      "Supra Grade Branch,",
      "Union Place,",
      "Colombo 02.",
    ]);
    expect(
      formatAddresseeLines({
        contactName: "Ravin",
        contactTitle: "Manager,",
        organization: "Bank of Ceylon,",
        addressLines: ["Colombo 02."],
      }),
    ).toEqual(["Ravin", "Manager,", "Bank of Ceylon,", "Colombo 02."]);
  });

  it("puts Current - Ordinary and the ITMS savings accounts on the DFCC account letter", () => {
    expect(formatAccountAmount(23_488_074.34)).toBe("23,488,074.34");
    expect(
      accountLetterLines(
        [
          {
            accountType: "DFCC Savings",
            accountNumber: "",
            bankName: "DFCC Bank",
            balance: 1_274_357_833.52,
          },
        ],
        23_488_074.34,
      ),
    ).toEqual([
      {
        accountType: "Current - Ordinary",
        accountNumber: "101045423272",
        amountDisplay: "23,488,074.34",
      },
      {
        accountType: "Vardhana Xtreme Saver",
        accountNumber: "102081096535",
        amountDisplay: "1,274,357,833.52",
      },
    ]);

    const model = buildAuditLetterModel(
      {
        asAtDate: "2025-12-31",
        letterDate: "2026-01-13",
        ourRefSeq: "23",
        addressee: {
          contactName: "Mr. Sanjeewa Subasinghe",
          contactTitle: "Branch Manager",
          organization: "DFCC Bank PLC",
          addressLines: ["Colombo 02"],
          salutation: "Sir",
        },
        auditor: { name: "KPMG", addressLines: ["Colombo 03"] },
        group: emptyDfccGroup(),
        savingsAccounts: [
          {
            accountType: "DFCC Savings",
            accountNumber: "",
            bankName: "DFCC Bank",
            balance: 1_274_357_833.52,
          },
        ],
        currentOrdinaryBalance: 23_488_074.34,
      },
      "account",
    );
    const html = renderAuditLetterHtml(model!);
    expect(html).toContain("Current - Ordinary");
    expect(html).toContain("101045423272");
    expect(html).toContain("23,488,074.34");
    expect(html).toContain("Vardhana Xtreme Saver");
    expect(html).toContain("102081096535");
    expect(html).toContain("1,274,357,833.52");
  });

  it("shows the debenture quantity as a rupee amount", () => {
    const html = renderAuditLetterHtml({
      letterDateLabel: "13th January 2026",
      asAtLabel: "31st December 2025",
      ourRef: "MSPS/2026/23",
      addressee: {
        contactName: "Manager",
        contactTitle: "",
        organization: "Hatton National Bank",
        addressLines: ["Colombo"],
        salutation: "Sir",
      },
      auditor: { name: "KPMG", addressLines: ["Colombo 03"] },
      mspsEmail: "msps@sltnet.lk",
      product: "debenture",
      sections: [
        {
          product: "debenture",
          title: "Debentures",
          lines: [],
          issues: [
            {
              id: "hnb-2019",
              title: "Hatton National Bank – Debenture Issue 2019",
              quantityDisplay: "2,543,000",
              rateDisplay: "12.80%",
              trustee: "Bank of Ceylon",
            },
          ],
        },
      ],
    });
    expect(html).toContain("Rs.2,543,000 (Rs. 100/- per debenture)");
    expect(html).not.toContain("2,543,000 debentures");
  });

  it("uses the chosen letter body font and size", () => {
    expect(letterBodyFontFromBody({ fontStyle: "arial", fontSize: "12" })).toEqual({
      style: "arial",
      sizePt: 12,
    });
    expect(letterBodyFontFromBody({ fontStyle: "Cambria", fontSize: "11" })).toEqual({
      style: "cambria",
      sizePt: 11,
    });
    expect(letterBodyFontFromBody({})).toEqual({ style: "times", sizePt: 12 });

    const model = buildAuditLetterModel(
      {
        asAtDate: "2025-12-31",
        letterDate: "2026-01-13",
        ourRefSeq: "23",
        addressee: {
          contactName: "Mr. Sanjeewa Subasinghe",
          contactTitle: "Branch Manager",
          organization: "DFCC Bank PLC",
          addressLines: ["Colombo 02"],
          salutation: "Sir",
        },
        auditor: { name: "KPMG", addressLines: ["Colombo 03"] },
        group: emptyDfccGroup(),
        savingsAccounts: [
          {
            accountType: "DFCC Savings",
            accountNumber: "",
            bankName: "DFCC Bank",
            balance: 1_274_357_833.52,
          },
        ],
        currentOrdinaryBalance: 23_488_074.34,
        bodyFont: { style: "georgia", sizePt: 12 },
      },
      "account",
    );
    const html = renderAuditLetterHtml(model!);
    expect(html).toContain('font-family: Georgia, \'Times New Roman\', serif');
    expect(html).toContain("font-size: 12pt");
    expect(html).toContain(".letter-content { font-family: Georgia, 'Times New Roman', serif; font-size: 12pt; }");
    expect(html).toContain("Old English Text MT");
  });

  it("sets a 2 cm left margin on the letter", () => {
    expect(LETTER_LEFT_MARGIN_CM).toBe(2);
    expect(LETTER_LEFT_MARGIN_TWIPS).toBe(1134);
    const model = buildAuditLetterModel(
      {
        asAtDate: "2025-12-31",
        letterDate: "2026-01-13",
        ourRefSeq: "23",
        addressee: {
          contactName: "Mr. Sanjeewa Subasinghe",
          contactTitle: "Branch Manager",
          organization: "DFCC Bank PLC",
          addressLines: ["Colombo 02"],
          salutation: "Sir",
        },
        auditor: { name: "KPMG", addressLines: ["Colombo 03"] },
        group: emptyDfccGroup(),
        savingsAccounts: [
          {
            accountType: "DFCC Savings",
            accountNumber: "",
            bankName: "DFCC Bank",
            balance: 1_274_357_833.52,
          },
        ],
        currentOrdinaryBalance: 23_488_074.34,
      },
      "account",
    );
    const html = renderAuditLetterHtml(model!);
    expect(html).toContain("padding: 24px 24px 24px 2cm");
    expect(html).toContain("margin: 1.5cm 1.5cm 1.5cm 2cm");
  });

  it("formats rates and our ref", () => {
    expect(formatLetterRate(30)).toBe("30.00%");
    expect(buildOurRef("2026", "07")).toBe("MSPS/2026/07");
    expect(buildOurRef("2026", "13")).toBe("MSPS/2026/13");
  });

  it("groups letter holdings by the same institution names as the investment portfolio", () => {
    const itmsHoldings = {
      fixedDeposits: [
        {
          portfolio: "DFCC BANK FD",
          counterparty_name: "DFCC BANK",
          file_number: "101",
          value_date: "2023-05-02",
          maturity_date: "2028-05-02",
          requested_amount: 100,
          target_yield: 10,
          status: "Approved",
          current_approval_level: "final_approved",
        },
        {
          portfolio: "Hatton National Bank FD",
          file_number: "202",
          value_date: "2024-01-01",
          maturity_date: "2026-01-01",
          requested_amount: 50,
          target_yield: 9,
          status: "Approved",
          current_approval_level: "final_approved",
        },
      ],
      repos: [
        {
          counterpartyName: "NATIONAL SAVINGS BANK",
          deal_number: "CusRepo-1-202500003375",
          valueDate: "2025-12-08",
          maturityDate: "2026-01-08",
          principalAmount: 500,
          interestRate: 8.05,
        },
      ],
      debentures: [
        {
          issuer: "Hatton National Bank",
          investmentDate: "2019-09-23",
          maturityDate: "2026-09-23",
          faceValue: 254_300_000,
          couponRate: 12.8,
          debentureType: "Debenture",
          status: "Approved",
        },
      ],
      gsecs: [
        {
          counterpartyName: "Commercial Bank of Ceylon PLC",
          face_value: 1_000_000_000,
          holding_amount: 980_000_000,
          trade_date: "2024-01-15",
          maturity_date: "2030-01-15",
          status: "Approved",
        },
        {
          counterpartyName: "Commercial Bank",
          faceValue: 840_000_000,
          tradeDate: "2024-06-01",
          maturityDate: "2031-06-01",
          status: "Approved",
        },
      ],
    };

    const master = buildMasterFromItmsHoldings(itmsHoldings, {
      asAtDate: "2025-12-31",
      entityName: "MSPS",
    });
    const groups = groupLetterInstitutions(master, itmsHoldings);

    expect(groups.map((g) => g.label).sort()).toEqual([
      "Commercial Bank",
      "DFCC Bank",
      "Hatton National Bank",
      "National Savings Bank",
    ]);
    expect(groups.find((g) => g.label === "DFCC Bank")?.fds).toHaveLength(1);
    const hnb = groups.find((g) => g.label === "Hatton National Bank");
    expect(hnb?.fds).toHaveLength(1);
    expect(hnb?.debentureIssues[0]?.title).toBe("Hatton National Bank – Debenture Issue 2019");
    expect(hnb?.debentureIssues[0]?.quantityDisplay).toBe("2,543,000");
    expect(hnb?.debentureIssues[0]?.rateDisplay).toBe("12.80%");
    expect(groups.find((g) => g.label === "National Savings Bank")?.repos).toHaveLength(1);
    expect(groups.find((g) => g.label === "Commercial Bank")?.tbondFaceValue).toBe(1_840_000_000);
    expect(
      groups.find((g) => g.label === "National Savings Bank")?.repoRefs.get(1),
    ).toBe("CusRepo-1-202500003375");
  });

  it("prints the FD account number on the letter, not the file number", () => {
    const itmsHoldings = {
      fixedDeposits: [
        {
          portfolio: "Hatton National Bank FD",
          file_number: "202",
          request_no: "FD-202",
          account_number: "001234567890",
          value_date: "2024-01-01",
          maturity_date: "2026-01-01",
          requested_amount: 50,
          target_yield: 9,
          status: "Approved",
          current_approval_level: "final_approved",
        },
      ],
      repos: [],
      debentures: [],
      gsecs: [],
    };
    const master = buildMasterFromItmsHoldings(itmsHoldings, {
      asAtDate: "2025-12-31",
      entityName: "MSPS",
    });
    const group = groupLetterInstitutions(master, itmsHoldings)[0]!;
    const model = buildAuditLetterModel(
      {
        asAtDate: "2025-12-31",
        letterDate: "2026-01-13",
        ourRefSeq: "23",
        addressee: {
          contactName: "",
          contactTitle: "",
          organization: "Hatton National Bank",
          addressLines: [],
          salutation: "Sir / Madam",
        },
        auditor: { name: "KPMG", addressLines: ["Colombo 03"] },
        group,
      },
      "fd",
    );
    const html = renderAuditLetterHtml(model!);
    expect(model?.sections[0]?.lines[0]?.accountOrRef).toBe("001234567890");
    expect(html).toContain("001234567890");
    expect(html).not.toContain(">202<");
  });

  it("builds the CDS letter with every debenture and the fixed holder details", () => {
    const itmsHoldings = {
      fixedDeposits: [],
      repos: [],
      debentures: [
        {
          issuer: "Hatton National Bank",
          investmentDate: "2019-09-23",
          maturityDate: "2026-09-23",
          faceValue: 254_300_000,
          couponRate: 12.8,
          debentureType: "Debenture",
          status: "Approved",
        },
        {
          issuer: "DFCC Bank",
          investmentDate: "2025-11-21",
          maturityDate: "2030-11-21",
          faceValue: 750_000_000,
          couponRate: 10.5,
          debentureType: "Debenture",
          status: "Approved",
        },
      ],
      gsecs: [],
    };
    const master = buildMasterFromItmsHoldings(itmsHoldings, {
      asAtDate: "2025-12-31",
      entityName: "MSPS",
    });
    const rows = listCdsDebentureRows(master, itmsHoldings);
    expect(rows).toEqual([
      {
        issueYear: "2025",
        institute: "DFCC Bank",
        couponRate: "10.50%",
        maturityDate: "21/11/2030",
        balance: "7,500,000",
      },
      {
        issueYear: "2019",
        institute: "Hatton National Bank",
        couponRate: "12.80%",
        maturityDate: "23/09/2026",
        balance: "2,543,000",
      },
    ]);

    const model = buildCdsLetterModel({
      asAtDate: "2025-12-31",
      letterDate: "2026-01-22",
      ourRefSeq: "25",
      auditor: { name: "KPMG", addressLines: ["Colombo 03"] },
      cdsRows: rows,
    });
    const html = renderAuditLetterHtml(model!);
    expect(html).toContain("Central Depository Systems (Pvt) Ltd");
    expect(html).toContain("Account Holder");
    expect(html).toContain("The Ceylon Chamber of Commerce Account No. 02");
    expect(html).toContain("C/O    MSPS");
    expect(html).toContain('class="holder-value"');
    expect(html).toMatch(/holder-value[^>]*>The Ceylon Chamber of Commerce Account No\. 02<br\/>C\/O {4}MSPS/);
    expect(html).toContain("MSB-000002602-LC-00");
    expect(html).toContain("Debenture Issue year");
    expect(html).toContain("2,543,000");
    expect(html).toContain("7,500,000");
    expect(html).toContain("Hatton National Bank");
    expect(html).toContain("DFCC Bank");
  });
});
