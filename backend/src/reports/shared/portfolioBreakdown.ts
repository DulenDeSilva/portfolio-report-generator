import { money } from "../../core/money.js";
import type { MasterPortfolio, SectionKind } from "../../core/types.js";
import type { Money } from "../../core/money.js";

export interface PortfolioBreakdownLine {
  label: string;
  amount: Money;
  /** Share of total portfolio (0–1). */
  share: number;
}

export interface PortfolioBreakdown {
  lines: PortfolioBreakdownLine[];
  total: Money;
}

const ORDER: Array<
  { kind: SectionKind; label: string } | { summary: "loans" | "savings"; label: string }
> = [
  { kind: "FIXED_DEPOSITS", label: "Fixed Deposits" },
  { kind: "REPOS", label: "Repo" },
  { kind: "TREASURY_BONDS", label: "Treasury Bonds" },
  { kind: "DEBENTURES", label: "Debentures" },
  { summary: "loans", label: "Loans to Members" },
  { summary: "savings", label: "Savings A/C" },
];

export function buildPortfolioBreakdown(master: MasterPortfolio): PortfolioBreakdown {
  const lines = ORDER.map((def) => {
    let amount = money(0);
    if ("kind" in def) {
      const sec = master.sections.find((s) => s.kind === def.kind);
      amount = sec?.computedTotal ?? money(0);
    } else if (def.summary === "loans") {
      amount = master.summary.loans ?? money(0);
    } else {
      amount = master.summary.savings ?? money(0);
    }
    return { label: def.label, amount };
  });

  const total = master.summary.totalPortfolio ?? money(0);
  const totalN = total.toNumber();
  return {
    lines: lines.map((l) => ({
      ...l,
      share: totalN > 0 ? l.amount.toNumber() / totalN : 0,
    })),
    total,
  };
}

/** Whole rupees with grouping — matches the board summary table. */
export function formatAmountWholeRs(value: Money): string {
  return Math.round(value.toNumber()).toLocaleString("en-US");
}

/** One decimal place, e.g. 46.5% */
export function formatPortfolioShare(share: number): string {
  return `${(share * 100).toFixed(1)}%`;
}
