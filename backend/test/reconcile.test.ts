import { describe, expect, it } from "vitest";
import { money } from "../src/core/money.js";
import { ReconciliationError, assertReconciled, reconcileMaster } from "../src/core/reconcile.js";
import type { MasterPortfolio } from "../src/core/types.js";

function buildMaster(overrides: Partial<MasterPortfolio> = {}): MasterPortfolio {
  return {
    entity: "Test",
    asAtLabel: "28th February 2026",
    sheetName: "Schedule - B",
    holdings: [],
    blockSubtotals: [],
    couponRules: [],
    sections: [
      {
        kind: "FIXED_DEPOSITS",
        label: "Fixed Deposits",
        declaredTotal: money("100"),
        computedTotal: money("100"),
        holdings: [],
        sourceRow: 1,
      },
      {
        kind: "REPOS",
        label: "Repos",
        declaredTotal: money("50"),
        computedTotal: money("50"),
        holdings: [],
        sourceRow: 2,
      },
    ],
    summary: {
      totalInvestments: money("150"),
      savings: money("10"),
      subTotal: money("160"),
      loans: money("40"),
      totalPortfolio: money("200"),
      comparisons: [],
    },
    ...overrides,
  };
}

describe("reconcileMaster", () => {
  it("passes a balanced master", () => {
    const result = reconcileMaster(buildMaster());
    expect(result.ok).toBe(true);
    expect(result.failures).toHaveLength(0);
  });

  it("detects a section sum mismatch", () => {
    const master = buildMaster();
    master.sections[0].computedTotal = money("99");
    const result = reconcileMaster(master);
    expect(result.ok).toBe(false);
    expect(result.failures.some((f) => f.name.includes("Fixed Deposits"))).toBe(true);
  });

  it("detects a broken portfolio chain", () => {
    const master = buildMaster();
    master.summary.totalPortfolio = money("999");
    expect(() => assertReconciled(master)).toThrow(ReconciliationError);
  });
});
