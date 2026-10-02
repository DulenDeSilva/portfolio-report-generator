import { describe, expect, it } from "vitest";
import { money } from "../src/core/money.js";
import type { Holding, MasterPortfolio, SectionKind } from "../src/core/types.js";
import { buildDashboard } from "../src/reports/dashboard/build.js";

function holding(
  section: SectionKind,
  institution: string,
  amount: string,
  maturity: string,
  type?: string,
): Holding {
  const [y, m, d] = maturity.split("-").map(Number);
  return {
    fileNo: "",
    institution,
    type: type ?? section,
    amount: money(amount),
    section,
    sourceRow: 1,
    maturityDate: new Date(Date.UTC(y!, m! - 1, d)),
  };
}

function master(holdings: Holding[], asAt = "2026-06-15"): MasterPortfolio {
  const [y, m, d] = asAt.split("-").map(Number);
  return {
    entity: "The Mercantile Service Provident Society",
    asAtLabel: "15.06.2026",
    asAtDate: new Date(Date.UTC(y!, m! - 1, d)),
    sheetName: "ITMS",
    holdings,
    blockSubtotals: [],
    couponRules: [],
    sections: [],
    summary: {
      totalInvestments: holdings.reduce((acc, h) => acc.plus(h.amount), money(0)),
      comparisons: [],
    },
  };
}

describe("portfolio dashboard", () => {
  const report = buildDashboard(
    master([
      holding("FIXED_DEPOSITS", "Bank of Ceylon", "100", "2026-06-20"),
      holding("FIXED_DEPOSITS", "DFCC Bank", "50", "2026-07-01"),
      holding("REPOS", "National Savings Bank", "40", "2026-06-15"),
      holding("DEBENTURES", "DFCC Bank", "30", "2026-05-01", "Debenture"),
      holding("TREASURY_BONDS", "Central Bank", "80", "2026-12-31", "T/Bond"),
    ]),
  );

  it("totals the live portfolio and splits it by investment type", () => {
    expect(report.portfolioValue).toBe("300.00");
    expect(report.holdingsCount).toBe(5);
    expect(report.types.map((t) => t.label)).toEqual([
      "Fixed Deposits",
      "Repos",
      "Treasury Bond",
      "Debentures",
    ]);
    expect(report.types[0]?.amount).toBe("150.00");
    expect(report.types[0]?.share).toBeCloseTo(0.5);
  });

  it("compares every bank across investment types", () => {
    expect(report.banks.map((b) => b.institution)).toEqual(["BOC", "Central Bank", "DFCC Bank", "NSB"]);
    const dfcc = report.banks.find((b) => b.institution === "DFCC Bank");
    expect(dfcc?.fixedDeposit).toBe("50.00");
    expect(dfcc?.debenture).toBe("30.00");
    expect(dfcc?.total).toBe("80.00");
  });

  it("lists maturities on or after the as-at date, soonest first", () => {
    expect(report.maturities.map((m) => m.maturityDate)).toEqual([
      "15.06.2026",
      "20.06.2026",
      "01.07.2026",
      "31.12.2026",
    ]);
    expect(report.maturities[0]?.daysUntil).toBe(0);
    expect(report.maturities[1]?.institution).toBe("BOC");
  });
});
