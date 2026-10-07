import { describe, expect, it } from "vitest";
import { money } from "../src/core/money.js";
import type { MasterPortfolio, SectionKind } from "../src/core/types.js";
import { buildPortfolioShare } from "../src/reports/portfolioShare/build.js";
import { renderPortfolioSharePdfBuffer } from "../src/reports/portfolioShare/renderPdf.js";

function section(kind: SectionKind, total: string) {
  return {
    kind,
    label: kind,
    declaredTotal: money(total),
    computedTotal: money(total),
    holdings: [],
    sourceRow: 0,
  };
}

const master: MasterPortfolio = {
  entity: "Entity",
  asAtLabel: "15th September 2026",
  sheetName: "ITMS Portfolio",
  holdings: [],
  blockSubtotals: [],
  couponRules: [],
  sections: [section("FIXED_DEPOSITS", "600"), section("TREASURY_BONDS", "300"), section("REPOS", "0")],
  summary: { savings: money(100), loans: money(0), totalPortfolio: money(1000), comparisons: [] },
};

describe("portfolio share report", () => {
  it("leaves out investment types whose value is zero, keeping the total", () => {
    const { breakdown } = buildPortfolioShare(master);
    expect(breakdown.lines.map((l) => l.label)).toEqual([
      "Fixed Deposits",
      "Treasury Bonds",
      "Savings A/C",
    ]);
    expect(breakdown.total.toNumber()).toBe(1000);
  });

  it("still renders", async () => {
    const buf = await renderPortfolioSharePdfBuffer(buildPortfolioShare(master));
    expect(buf.length).toBeGreaterThan(1000);
  });
});
