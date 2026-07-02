import { money, sum } from "../../core/money.js";
import type { Holding, MasterPortfolio } from "../../core/types.js";
import { yearOf } from "../shared/dates.js";
import { buildPortfolioBreakdown } from "../shared/portfolioBreakdown.js";
import { effectiveRatePercent } from "../shared/rates.js";
import type {
  MaturityWiseParams,
  MaturityWiseReport,
  MaturityWiseRow,
  MaturityWiseYearGroup,
} from "./types.js";

export function buildMaturityWise(
  master: MasterPortfolio,
  params: MaturityWiseParams = {},
): MaturityWiseReport {
  const eligible = master.holdings
    .filter((h): h is Holding & { maturityDate: Date } => h.maturityDate !== undefined)
    .sort((a, b) => a.maturityDate.getTime() - b.maturityDate.getTime());

  const rows = attachYearSubtotals(eligible.map(toRow));
  const years = buildYearGroups(rows);
  const investmentsTotal = sum(rows.map((r) => r.amount));

  const couponNoteLines = buildCouponNoteLines(master);

  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    title: `Investment Portfolio - ${master.asAtLabel}`,
    subtitle: "Maturity Date wise",
    scheduleLabel: params.scheduleLabel,
    pageNumber: params.pageNumber ?? 22,
    chartColors: params.chartColors,
    rows,
    years,
    investmentsTotal,
    footer: {
      subtotal: investmentsTotal,
      savings: master.summary.savings,
      loans: master.summary.loans,
      totalPortfolio: master.summary.totalPortfolio,
    },
    couponNoteLines,
    portfolioBreakdown: buildPortfolioBreakdown(master),
  };
}

function toRow(h: Holding): MaturityWiseRow {
  const rate = h.type.trim().toLowerCase() === "t/bond" ? undefined : effectiveRatePercent(h);
  return {
    fileNo: h.fileNo,
    institution: h.institution,
    type: h.type,
    amount: h.amount,
    interestRate: rate,
    period: h.period,
    startDate: h.startDate,
    maturityDate: h.maturityDate!,
  };
}

function attachYearSubtotals(rows: MaturityWiseRow[]): MaturityWiseRow[] {
  if (rows.length === 0) return [];

  let groupStart = 0;
  let currentYear = yearOf(rows[0].maturityDate);

  for (let i = 1; i <= rows.length; i++) {
    const atEnd = i === rows.length;
    const y = atEnd ? -1 : yearOf(rows[i].maturityDate);
    if (atEnd || y !== currentYear) {
      const groupAmounts = rows.slice(groupStart, i).map((r) => r.amount);
      rows[i - 1].yearSubtotal = sum(groupAmounts);
      if (!atEnd) {
        groupStart = i;
        currentYear = y;
      }
    }
  }
  return rows;
}

function buildYearGroups(rows: MaturityWiseRow[]): MaturityWiseYearGroup[] {
  const groups: MaturityWiseYearGroup[] = [];
  let i = 0;
  while (i < rows.length) {
    const year = yearOf(rows[i].maturityDate);
    let j = i + 1;
    while (j < rows.length && yearOf(rows[j].maturityDate) === year) j++;
    const slice = rows.slice(i, j);
    groups.push({
      year,
      subtotal: sum(slice.map((r) => r.amount)),
      rowCount: slice.length,
    });
    i = j;
  }
  return groups;
}

function buildCouponNoteLines(master: MasterPortfolio): string[] {
  if (master.couponRules.length === 0) return [];
  const lines = ["Note :- All Treasury Bond Coupon Rates will be"];
  for (const rule of master.couponRules) {
    const pct = rule.rate <= 1 ? rule.rate * 100 : rule.rate;
    lines.push(`${rule.fromText} to ${rule.toText} [= ${pct}%]`);
  }
  return lines;
}
