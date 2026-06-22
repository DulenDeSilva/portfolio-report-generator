import type { Holding, MasterPortfolio } from "../../core/types.js";
import { monthName, monthOf, yearOf } from "../shared/dates.js";
import { effectiveRatePercent } from "../shared/rates.js";
import type {
  InvestmentMaturitiesMonthSection,
  InvestmentMaturitiesParams,
  InvestmentMaturitiesReport,
  InvestmentMaturityRow,
} from "./types.js";

export function sectionTitle(month: number, year: number): string {
  return `Investments Maturities for ${monthName(month)} ${year}`;
}

export function buildInvestmentMaturities(
  master: MasterPortfolio,
  params: InvestmentMaturitiesParams,
): InvestmentMaturitiesReport {
  const scope = params.scope ?? "month";
  const year = params.year;

  if (scope === "month" && params.month === undefined) {
    throw new Error("Month is required when scope is \"month\".");
  }

  const eligible = master.holdings
    .filter((h): h is Holding & { maturityDate: Date } => {
      return h.maturityDate !== undefined && yearOf(h.maturityDate) === year;
    })
    .sort((a, b) => a.maturityDate.getTime() - b.maturityDate.getTime());

  const byMonth = new Map<number, InvestmentMaturityRow[]>();
  for (const h of eligible) {
    const m = monthOf(h.maturityDate);
    let bucket = byMonth.get(m);
    if (!bucket) {
      bucket = [];
      byMonth.set(m, bucket);
    }
    bucket.push(toRow(h));
  }

  let monthNumbers: number[];
  if (scope === "month") {
    monthNumbers = [params.month!];
  } else {
    monthNumbers = [...byMonth.keys()].sort((a, b) => a - b);
  }

  const sections: InvestmentMaturitiesMonthSection[] = monthNumbers.map((month) => ({
    month,
    monthName: monthName(month),
    title: sectionTitle(month, year),
    rows: byMonth.get(month) ?? [],
  }));

  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    year,
    scope,
    sections,
  };
}

function toRow(h: Holding & { maturityDate: Date }): InvestmentMaturityRow {
  const isTBond = h.type.trim().toLowerCase() === "t/bond";
  return {
    fileNo: h.fileNo,
    type: h.type,
    institution: h.institution,
    investedAmount: h.amount,
    interestRate: isTBond ? undefined : effectiveRatePercent(h),
    period: h.period,
    dateToBeReceived: h.maturityDate,
    typeOfPayment: "Maturity",
  };
}
