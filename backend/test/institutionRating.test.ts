import { describe, expect, it } from "vitest";
import { money } from "../src/core/money.js";
import type { Holding, MasterPortfolio, SectionKind } from "../src/core/types.js";
import { buildInstitutionRating } from "../src/reports/institutionRating/build.js";
import { renderInstitutionRatingExcelBuffer } from "../src/reports/institutionRating/renderExcel.js";
import { renderInstitutionRatingPdfBuffer } from "../src/reports/institutionRating/renderPdf.js";

function holding(section: SectionKind, institution: string, amount: string): Holding {
  return {
    fileNo: "",
    institution,
    type: section,
    amount: money(amount),
    section,
    sourceRow: 1,
  };
}

function master(holdings: Holding[], extras: { savings?: string; loans?: string } = {}): MasterPortfolio {
  return {
    entity: "The Mercantile Service Provident Society",
    asAtLabel: "15th June 2026",
    sheetName: "Schedule - B",
    holdings,
    blockSubtotals: [],
    couponRules: [],
    sections: [],
    summary: {
      savings: extras.savings ? money(extras.savings) : money(0),
      loans: extras.loans ? money(extras.loans) : money(0),
      comparisons: [],
    },
  };
}

describe("institution-wise rating assessment", () => {
  it("lists banks, then government securities and loans, with shares of the full portfolio", async () => {
    const report = buildInstitutionRating(
      master(
        [
          holding("FIXED_DEPOSITS", "Bank of Ceylon", "100"),
          holding("DEBENTURES", "DFCC Bank", "50"),
          holding("TREASURY_BONDS", "CBSL", "80"),
          holding("TREASURY_BONDS", "CBSL", "120"),
          holding("REPOS", "National Savings Bank", "40"),
        ],
        { savings: "10", loans: "40" },
      ),
    );

    expect(report.rows.map((r) => r.institution)).toEqual([
      "BOC",
      "DFCC Bank",
      "NSB",
      "Government Securities",
      "Loans to Members",
    ]);

    const boc = report.rows[0]!;
    expect(boc.fixedDeposit.toFixed(2)).toBe("100.00");
    expect(boc.agreedRating).toBe("A & above");
    expect(boc.rateable).toBe(true);
    expect(boc.share).toBeCloseTo(100 / 440);

    const dfcc = report.rows[1]!;
    expect(dfcc.debenture.toFixed(2)).toBe("50.00");
    expect(dfcc.moneyMarket.toFixed(2)).toBe("10.00");
    expect(dfcc.total.toFixed(2)).toBe("60.00");

    const gsec = report.rows[3]!;
    expect(gsec.treasuryBond.toFixed(2)).toBe("200.00");
    expect(gsec.agreedRating).toBe("");
    expect(gsec.rateable).toBe(false);

    const loans = report.rows[4]!;
    expect(loans.loansToMembers.toFixed(2)).toBe("40.00");
    expect(loans.rateable).toBe(false);

    expect(report.institutionTotal.toFixed(2)).toBe("440.00");
    expect(report.columnTotals.treasuryBond.toFixed(2)).toBe("200.00");
    expect(report.columnTotals.loansToMembers.toFixed(2)).toBe("40.00");
    expect(report.typeShares.fixedDeposit).toBeCloseTo(100 / 440);
    expect(report.typeShares.treasuryBond).toBeCloseTo(200 / 440);
    expect(report.typeShares.loansToMembers).toBeCloseTo(40 / 440);
    expect(report.rows.reduce((s, r) => s + r.share, 0)).toBeCloseTo(1);

    const pdf = await renderInstitutionRatingPdfBuffer(report);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const xlsx = await renderInstitutionRatingExcelBuffer(report);
    expect(xlsx.length).toBeGreaterThan(100);
  });

  it("fills market-rate cells from the deal month and tenor, and leaves the rest empty", () => {
    const report = buildInstitutionRating({
      ...master([
        {
          ...holding("FIXED_DEPOSITS", "Bank of Ceylon", "500"),
          interestRate: 9.5,
          period: "5 Years",
          startDate: new Date(2026, 4, 2),
        },
        {
          ...holding("FIXED_DEPOSITS", "Bank of Ceylon", "100"),
          interestRate: 8,
          period: "5 Years",
          startDate: new Date(2026, 4, 20),
        },
        {
          ...holding("REPOS", "NSB", "200"),
          interestRate: 9.3,
          period: "3 Months",
          startDate: new Date(2026, 5, 6),
        },
        {
          ...holding("TREASURY_BONDS", "CBSL", "300"),
          interestRate: 9.9,
          period: "91 Days",
          startDate: new Date(2026, 6, 1),
        },
      ]),
      asAtDate: new Date(2026, 8, 30),
    });

    expect(report.marketRates.title).toBe("Movement in market rates for the period May - Sep 2026");
    expect(report.marketRates.monthLabels).toEqual(["May", "Jun", "July", "August", "September"]);
    const fd = report.marketRates.lines.find((line) => line.product === "Fixed Deposit" && line.tenor === "5 Years")!;
    expect(fd.cells).toEqual(["9.50%", "-", "-", "-", "-"]);
    const repo = report.marketRates.lines.find((line) => line.product === "Repo" && line.tenor === "3 Months")!;
    expect(repo.cells[1]).toBe("9.30%");
    const bill = report.marketRates.lines.find((line) => line.product === "Treasury Bill" && line.tenor === "3 Months")!;
    expect(bill.cells[2]).toBe("9.90%");
    const moneyMarket = report.marketRates.lines.find((line) => line.product === "Money Market")!;
    expect(moneyMarket.cells.every((cell) => cell === "-")).toBe(true);
  });
});
