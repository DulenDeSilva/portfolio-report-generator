import { describe, expect, it } from "vitest";
import { money } from "../src/core/money.js";
import type { Holding, MasterPortfolio, SectionKind } from "../src/core/types.js";
import { buildRatewise, ratewiseBandGroupKey } from "../src/reports/ratewise/build.js";
import { renderRatewiseExcelBuffer } from "../src/reports/ratewise/renderExcel.js";
import { renderRatewisePdfBuffer } from "../src/reports/ratewise/renderPdf.js";

function holding(
  amount: string,
  interestRate: number | undefined,
  section: SectionKind = "FIXED_DEPOSITS",
  type = "FD",
  couponRate?: number,
): Holding {
  return {
    fileNo: "1",
    institution: "Bank",
    type,
    amount: money(amount),
    section,
    sourceRow: 1,
    interestRate,
    couponRate,
  };
}

function master(holdings: Holding[]): MasterPortfolio {
  return {
    entity: "The Mercantile Service Provident Society",
    asAtLabel: "15th September 2026",
    sheetName: "Schedule - B",
    holdings,
    blockSubtotals: [],
    couponRules: [],
    sections: [],
    summary: { comparisons: [] },
  };
}

describe("total investments rate wise", () => {
  it("bands holdings by yield, and T/Bonds by coupon", () => {
    const report = buildRatewise(
      master([
        holding("100.40", 8.5),
        holding("50.60", 10),
        holding("80", 11.25, "TREASURY_BONDS", "T/Bond", 12),
        holding("30", 29.2),
        holding("40", 30),
        holding("15", 14.2),
        holding("999", undefined, "TREASURY_BONDS", "T/Bond", 9),
        holding("7", undefined),
      ]),
    );

    expect(report.bands.map((b) => b.label)).toEqual([
      "8% <= 9%",
      "9% <= 10%",
      "10% <= 11%",
      "12% <= 13%",
      "14% <= 15%",
      "29% <= 30%",
      "30% <=",
    ]);
    expect(report.bands.map((b) => b.amount)).toEqual([100, 999, 51, 80, 15, 30, 40]);
    expect(report.grandTotal).toBe(1315);
    expect(report.unratedCount).toBe(1);
    expect(report.groups.find((g) => g.label === "10% <= 14%")?.amount).toBe(131);
    expect(report.groups.find((g) => g.label === "5% <= 10%")?.share).toBeCloseTo(1099 / 1315, 5);
  });

  it("falls back to yield when a T/Bond has no coupon", () => {
    const report = buildRatewise(master([holding("50", 11.25, "TREASURY_BONDS", "T/Bond")]));
    expect(report.bands.map((b) => b.label)).toEqual(["11% <= 12%"]);
  });

  it("adds the savings account at 8% and loans to members at 10%", () => {
    const report = buildRatewise(master([holding("100", 8.5), holding("50", 12)]), {
      savings: 200,
      loans: 300,
    });

    expect(report.bands.map((b) => [b.label, b.amount])).toEqual([
      ["8% <= 9%", 300],
      ["10% <= 11%", 300],
      ["12% <= 13%", 50],
    ]);
    expect(report.grandTotal).toBe(650);
    expect(report.groups.find((g) => g.label === "5% <= 10%")?.amount).toBe(300);
    expect(report.groups.find((g) => g.label === "10% <= 14%")?.amount).toBe(350);
  });

  it("places one-percent bands in the board rate intervals", () => {
    expect(ratewiseBandGroupKey(8)).toBe("5% <= 10%");
    expect(ratewiseBandGroupKey(9)).toBe("5% <= 10%");
    expect(ratewiseBandGroupKey(10)).toBe("10% <= 14%");
    expect(ratewiseBandGroupKey(13)).toBe("10% <= 14%");
    expect(ratewiseBandGroupKey(15)).toBe("15% <= 16%");
    expect(ratewiseBandGroupKey(26)).toBe("26% <= 30%");
    expect(ratewiseBandGroupKey(29)).toBe("26% <= 30%");
    expect(ratewiseBandGroupKey(30)).toBe("30% <=");
    expect(ratewiseBandGroupKey(14)).toBe("14% <= 15%");
  });

  it("renders pdf and excel", async () => {
    const report = buildRatewise(master([holding("100", 8.2), holding("200", 30)]));
    const pdf = await renderRatewisePdfBuffer(report);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const xlsx = await renderRatewiseExcelBuffer(report);
    expect(xlsx.subarray(0, 2).toString()).toBe("PK");
  });
});
