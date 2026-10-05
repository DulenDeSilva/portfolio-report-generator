import type { Holding, MasterPortfolio } from "../../core/types.js";
import { monthName, monthOf, yearOf } from "../shared/dates.js";
import { effectiveRatePercent } from "../shared/rates.js";
import type {
  InvestmentMaturitiesMonthSection,
  InvestmentMaturitiesParams,
  InvestmentMaturitiesReport,
  InvestmentMaturityRow,
  MonthwiseSort,
} from "./types.js";

export function sectionTitle(month: number, year: number): string {
  return `Investments Maturities for ${monthName(month)} ${year}`;
}

export function buildInvestmentMaturities(
  master: MasterPortfolio,
  params: InvestmentMaturitiesParams,
): InvestmentMaturitiesReport {
  const scope = params.scope ?? "month";
  const sort: MonthwiseSort = scope === "all-months" && params.sort === "all" ? "all" : "year";
  const year = params.year;

  if (scope === "month" && params.month === undefined) {
    throw new Error("Month is required when scope is \"month\".");
  }

  const eligible = master.holdings
    .filter((h): h is Holding & { maturityDate: Date } => {
      if (h.maturityDate === undefined) return false;
      if (sort === "all") return true;
      return yearOf(h.maturityDate) === year;
    })
    .sort((a, b) => a.maturityDate.getTime() - b.maturityDate.getTime());

  const groups = new Map<string, InvestmentMaturitiesMonthSection>();
  for (const h of eligible) {
    const rowYear = yearOf(h.maturityDate);
    const rowMonth = monthOf(h.maturityDate);
    if (scope === "month" && rowMonth !== params.month) continue;
    const key = `${rowYear}-${rowMonth}`;
    let section = groups.get(key);
    if (!section) {
      section = {
        month: rowMonth,
        year: rowYear,
        monthName: monthName(rowMonth),
        title: sectionTitle(rowMonth, rowYear),
        rows: [],
      };
      groups.set(key, section);
    }
    section.rows.push(toRow(h));
  }

  let sections: InvestmentMaturitiesMonthSection[];
  if (scope === "month") {
    const key = `${year}-${params.month}`;
    sections = [
      groups.get(key) ?? {
        month: params.month!,
        year,
        monthName: monthName(params.month!),
        title: sectionTitle(params.month!, year),
        rows: [],
      },
    ];
  } else {
    sections = [...groups.values()].sort((a, b) => a.year - b.year || a.month - b.month);
  }

  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    year: sort === "all" ? 0 : year,
    scope,
    sort,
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
