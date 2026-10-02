import { money, sum } from "../../core/money.js";
import type { Money } from "../../core/money.js";
import type { Holding, MasterPortfolio, SectionKind } from "../../core/types.js";
import { SECTION_LABELS } from "../../core/types.js";
import { calendarParts } from "../shared/dates.js";
import { institutionShortName } from "../shared/institutions.js";

const TYPE_ORDER: SectionKind[] = [
  "FIXED_DEPOSITS",
  "REPOS",
  "TREASURY_BONDS",
  "DEBENTURES",
];

const MATURITY_LIMIT = 8;

export interface DashboardTypeSlice {
  label: string;
  amount: string;
  share: number;
  count: number;
}

export interface DashboardBankRow {
  institution: string;
  fixedDeposit: string;
  debenture: string;
  repo: string;
  treasuryBond: string;
  total: string;
  share: number;
}

export interface DashboardMaturity {
  maturityDate: string;
  institution: string;
  type: string;
  amount: string;
  daysUntil: number;
}

export interface DashboardInsight {
  entity: string;
  asAtLabel: string;
  portfolioValue: string;
  holdingsCount: number;
  types: DashboardTypeSlice[];
  banks: DashboardBankRow[];
  maturities: DashboardMaturity[];
}

interface BankBucket {
  institution: string;
  fixedDeposit: Money;
  debenture: Money;
  repo: Money;
  treasuryBond: Money;
}

/** Portfolio value, type mix, bank totals, and the next maturities. */
export function buildDashboard(master: MasterPortfolio): DashboardInsight {
  const portfolio = master.summary.totalInvestments ?? sum(master.holdings.map((h) => h.amount));
  const portfolioN = portfolio.toNumber();

  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    portfolioValue: portfolio.toFixed(2),
    holdingsCount: master.holdings.length,
    types: typeSlices(master, portfolioN),
    banks: bankRows(master, portfolioN),
    maturities: nearestMaturities(master),
  };
}

function typeSlices(master: MasterPortfolio, portfolioN: number): DashboardTypeSlice[] {
  return TYPE_ORDER.map((kind) => {
    const holdings = master.holdings.filter((h) => h.section === kind);
    const amount = sum(holdings.map((h) => h.amount));
    return {
      label: SECTION_LABELS[kind],
      amount: amount.toFixed(2),
      share: portfolioN > 0 ? amount.toNumber() / portfolioN : 0,
      count: holdings.length,
    };
  }).filter((row) => row.count > 0);
}

function bankRows(master: MasterPortfolio, portfolioN: number): DashboardBankRow[] {
  const banks = new Map<string, BankBucket>();
  for (const holding of master.holdings) {
    const name = institutionShortName(holding.institution) || "Unknown";
    const bucket = banks.get(name) ?? {
      institution: name,
      fixedDeposit: money(0),
      debenture: money(0),
      repo: money(0),
      treasuryBond: money(0),
    };
    addToBucket(bucket, holding);
    banks.set(name, bucket);
  }

  return [...banks.values()]
    .map((bucket) => {
      const total = bucket.fixedDeposit
        .plus(bucket.debenture)
        .plus(bucket.repo)
        .plus(bucket.treasuryBond);
      return {
        institution: bucket.institution,
        fixedDeposit: bucket.fixedDeposit.toFixed(2),
        debenture: bucket.debenture.toFixed(2),
        repo: bucket.repo.toFixed(2),
        treasuryBond: bucket.treasuryBond.toFixed(2),
        total: total.toFixed(2),
        share: portfolioN > 0 ? total.toNumber() / portfolioN : 0,
      };
    })
    .filter((row) => Number(row.total) !== 0)
    .sort((a, b) => Number(b.total) - Number(a.total) || a.institution.localeCompare(b.institution));
}

function addToBucket(bucket: BankBucket, holding: Holding): void {
  switch (holding.section) {
    case "FIXED_DEPOSITS":
      bucket.fixedDeposit = bucket.fixedDeposit.plus(holding.amount);
      break;
    case "DEBENTURES":
      bucket.debenture = bucket.debenture.plus(holding.amount);
      break;
    case "REPOS":
      bucket.repo = bucket.repo.plus(holding.amount);
      break;
    case "TREASURY_BONDS":
      bucket.treasuryBond = bucket.treasuryBond.plus(holding.amount);
      break;
    default:
      break;
  }
}

function nearestMaturities(master: MasterPortfolio): DashboardMaturity[] {
  const asAt = master.asAtDate;
  return master.holdings
    .filter((h): h is Holding & { maturityDate: Date } => h.maturityDate !== undefined)
    .filter((h) => (asAt ? daysBetween(asAt, h.maturityDate) >= 0 : true))
    .sort((a, b) => daysBetween(b.maturityDate, a.maturityDate))
    .slice(0, MATURITY_LIMIT)
    .map((h) => ({
      maturityDate: formatCalendar(h.maturityDate),
      institution: institutionShortName(h.institution) || h.institution,
      type: h.type,
      amount: h.amount.toFixed(2),
      daysUntil: asAt ? daysBetween(asAt, h.maturityDate) : 0,
    }));
}

function formatCalendar(d: Date): string {
  const parts = calendarParts(d);
  const day = String(parts.day).padStart(2, "0");
  const month = String(parts.month).padStart(2, "0");
  return `${day}.${month}.${parts.year}`;
}

function daysBetween(from: Date, to: Date): number {
  const a = calendarParts(from);
  const b = calendarParts(to);
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcB - utcA) / 86_400_000);
}
