import { describe, expect, it } from "vitest";
import { money } from "../src/core/money.js";
import type { Holding, MasterPortfolio } from "../src/core/types.js";
import { buildInstitutionRating } from "../src/reports/institutionRating/build.js";
import { buildScheduleC5 } from "../src/reports/scheduleC5/build.js";
import { renderInstitutionRatingPdfBuffer } from "../src/reports/institutionRating/renderPdf.js";
import { renderScheduleC5PdfBuffer } from "../src/reports/scheduleC5/renderPdf.js";

function fd(institution: string, amount: string): Holding {
  return { fileNo: "1", institution, type: "FD", amount: money(amount), section: "FIXED_DEPOSITS", sourceRow: 1 };
}

const master: MasterPortfolio = {
  entity: "Entity",
  asAtLabel: "15th September 2026",
  sheetName: "ITMS Portfolio",
  holdings: [fd("Bank of Ceylon", "100"), fd("DFCC Bank", "200")],
  blockSubtotals: [],
  couponRules: [],
  sections: [],
  summary: { comparisons: [] },
};

describe("rating agency on rating reports", () => {
  it("puts a single agency in the heading, not on each rating", () => {
    const ratings = {
      "Bank of Ceylon": { current: "AA-", agency: "Fitch Ratings" },
      "DFCC Bank": { current: "A", agency: "Fitch Ratings" },
    };
    const report = buildInstitutionRating(master, { ratings });
    expect(report.ratingAgency).toBe("Fitch Ratings");
    expect(report.rows.map((r) => r.currentRating)).toEqual(["AA-", "A"]);

    const c5 = buildScheduleC5(master, {
      ratings: {
        "Bank of Ceylon": { period1: "AA-", period2: "AA-", agency: "Fitch Ratings" },
        "DFCC Bank": { period1: "", period2: "A", agency: "Fitch Ratings" },
      },
    });
    expect(c5.ratingAgency).toBe("Fitch Ratings");
    expect(c5.rows.map((r) => r.ratingPeriod2).sort()).toEqual(["A", "AA-"]);
  });

  it("tags each rating when the agencies differ", () => {
    const report = buildInstitutionRating(master, {
      ratings: {
        "Bank of Ceylon": { current: "AA-", agency: "Fitch Ratings" },
        "DFCC Bank": { current: "A", agency: "S&P Global" },
      },
    });
    expect(report.ratingAgency).toBeUndefined();
    expect(report.rows.map((r) => r.currentRating).sort()).toEqual(["A (S&P)", "AA- (Fitch)"]);
  });

  it("has no agency when nothing is rated, and the reports still render", async () => {
    const report = buildInstitutionRating(master, {});
    expect(report.ratingAgency).toBeUndefined();
    const withAgency = buildInstitutionRating(master, {
      ratings: { "Bank of Ceylon": { current: "AA-", agency: "Fitch Ratings" } },
    });
    expect((await renderInstitutionRatingPdfBuffer(withAgency)).length).toBeGreaterThan(1000);
    const c5 = buildScheduleC5(master, {
      ratingPeriod1Label: "15-Aug-26",
      ratings: { "Bank of Ceylon": { period1: "AA-", agency: "Fitch Ratings" } },
    });
    expect((await renderScheduleC5PdfBuffer(c5)).length).toBeGreaterThan(1000);
  });
});
