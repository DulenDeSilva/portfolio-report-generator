import { money, sum } from "../core/money.js";
import type { Holding, MasterPortfolio, SectionKind, SectionSummary } from "../core/types.js";
import { institutionName } from "../reports/shared/institutions.js";
import type { ItmsFixedDepositRow } from "./itmsClient.js";

function parseDate(value: string | Date | null | undefined): Date | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return value;
  const s = String(value).slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return undefined;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function formatAsAtLabel(asAtDate: string): string {
  const d = parseDate(asAtDate);
  if (!d) return asAtDate;
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}.${month}.${year}`;
}

function formatPeriod(days: number | null | undefined, start?: Date, end?: Date): string | undefined {
  if (days != null && Number.isFinite(days)) {
    if (days >= 360) {
      const years = Math.round(days / 365);
      return years === 1 ? "1 Year" : `${years} Years`;
    }
    if (days >= 30) {
      const months = Math.round(days / 30);
      return months === 1 ? "1 Month" : `${months} Months`;
    }
    return `${days} Days`;
  }
  if (start && end) {
    const diff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    return formatPeriod(diff);
  }
  return undefined;
}

/**
 * Institution for Schedule C5 comes from ITMS Portfolio column
 * (e.g. "National Development Bank FD" → "National Development Bank").
 * Counterparty is only a fallback when portfolio is missing.
 */
export function institutionFromPortfolioLabel(portfolio: string): string {
  return portfolio
    .replace(/\s+FD\s*$/i, "")
    .replace(/\s+Fixed\s+Deposit\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function rowInstitution(row: ItmsFixedDepositRow): string {
  const portfolio = row.portfolio_name?.trim() || row.portfolio?.trim() || "";
  if (portfolio) {
    return institutionName(institutionFromPortfolioLabel(portfolio));
  }

  const raw =
    row.counterparty_name?.trim() ||
    row.counterparty_long_name?.trim() ||
    "Unknown";
  return institutionName(raw);
}

function toHolding(row: ItmsFixedDepositRow, index: number): Holding {
  const startDate = parseDate(row.value_date);
  const maturityDate = parseDate(row.maturity_date);
  const amount = money(row.requested_amount ?? 0);
  const rate = row.target_yield != null && row.target_yield !== "" ? Number(row.target_yield) : undefined;

  return {
    fileNo: String(row.file_number ?? row.request_no ?? index + 1),
    institution: rowInstitution(row),
    type: "FD",
    amount,
    interestRate: rate != null && Number.isFinite(rate) ? rate : undefined,
    period: formatPeriod(row.period_days, startDate, maturityDate),
    startDate,
    maturityDate,
    section: "FIXED_DEPOSITS",
    sourceRow: index + 1,
  };
}

function buildFdSection(holdings: Holding[]): SectionSummary {
  const computedTotal = sum(holdings.map((h) => h.amount));
  return {
    kind: "FIXED_DEPOSITS" as SectionKind,
    label: "Fixed Deposits",
    declaredTotal: computedTotal,
    computedTotal,
    holdings,
    sourceRow: 0,
  };
}

/** Map ITMS approved FD rows into the report-generator domain model. */
export function buildMasterFromItmsFixedDeposits(
  rows: ItmsFixedDepositRow[],
  options: { asAtDate: string; entityName: string },
): MasterPortfolio {
  const holdings = rows.map((row, index) => toHolding(row, index));
  const fdSection = buildFdSection(holdings);
  const totalInvestments = fdSection.computedTotal;

  return {
    entity: options.entityName,
    asAtLabel: formatAsAtLabel(options.asAtDate),
    asAtDate: parseDate(options.asAtDate),
    sheetName: "ITMS Fixed Deposits",
    holdings,
    sections: [fdSection],
    blockSubtotals: [],
    summary: {
      totalInvestments,
      comparisons: [],
    },
    couponRules: [],
  };
}
