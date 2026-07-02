import { money, sum } from "../../core/money.js";
import type { MasterPortfolio } from "../../core/types.js";
import { institutionName, institutionShortName } from "../shared/institutions.js";
import { buildPortfolioBreakdown } from "../shared/portfolioBreakdown.js";
import type {
  InstitutionCurrentRatings,
  InstitutionRatingColumnTotals,
  InstitutionRatingParams,
  InstitutionRatingReport,
  InstitutionRatingRow,
  InstitutionRatingTypeShares,
} from "./types.js";

const DEFAULT_SCHEDULE = "";
const DEFAULT_PAGE = 0;
const DEFAULT_AGREED = "A & above";
const GOVERNMENT_SECURITIES = "Government Securities";
const LOANS_TO_MEMBERS = "Loans to Members";
const SAVINGS_BANK = "DFCC Bank";

interface BankBucket {
  canonical: string;
  display: string;
  fixedDeposit: ReturnType<typeof money>;
  debenture: ReturnType<typeof money>;
  repo: ReturnType<typeof money>;
  moneyMarket: ReturnType<typeof money>;
}

function emptyBucket(canonical: string, display: string): BankBucket {
  return {
    canonical,
    display,
    fixedDeposit: money(0),
    debenture: money(0),
    repo: money(0),
    moneyMarket: money(0),
  };
}

function rowTotal(row: Pick<InstitutionRatingRow, "fixedDeposit" | "debenture" | "repo" | "treasuryBond" | "moneyMarket" | "loansToMembers">) {
  return row.fixedDeposit
    .plus(row.debenture)
    .plus(row.repo)
    .plus(row.treasuryBond)
    .plus(row.moneyMarket)
    .plus(row.loansToMembers);
}

/**
 * Institution-wise investment matrix with rating columns, portfolio % row,
 * and pie-chart slices (share of total portfolio).
 */
export function buildInstitutionRating(
  master: MasterPortfolio,
  params: InstitutionRatingParams = {},
): InstitutionRatingReport {
  const ratings: InstitutionCurrentRatings = params.ratings ?? {};
  const agreedRatingLabel = params.agreedRatingLabel?.trim() || DEFAULT_AGREED;
  const totalPortfolio = buildPortfolioBreakdown(master).total;
  const portfolioDenom = totalPortfolio.isZero() ? money(1) : totalPortfolio;

  const banks = new Map<string, BankBucket>();
  let treasuryTotal = money(0);

  for (const h of master.holdings) {
    if (h.section === "TREASURY_BONDS") {
      treasuryTotal = treasuryTotal.plus(h.amount);
      continue;
    }
    const canonical = institutionName(h.institution);
    const display = institutionShortName(h.institution);
    const bucket = banks.get(canonical) ?? emptyBucket(canonical, display);
    switch (h.section) {
      case "FIXED_DEPOSITS":
        bucket.fixedDeposit = bucket.fixedDeposit.plus(h.amount);
        break;
      case "REPOS":
        bucket.repo = bucket.repo.plus(h.amount);
        break;
      case "DEBENTURES":
        bucket.debenture = bucket.debenture.plus(h.amount);
        break;
      default:
        break;
    }
    banks.set(canonical, bucket);
  }

  const savings = master.summary.savings ?? money(0);
  if (!savings.isZero()) {
    const bucket = banks.get(SAVINGS_BANK) ?? emptyBucket(SAVINGS_BANK, SAVINGS_BANK);
    bucket.moneyMarket = bucket.moneyMarket.plus(savings);
    banks.set(SAVINGS_BANK, bucket);
  }

  const bankRows: InstitutionRatingRow[] = [...banks.values()]
    .map((b) => {
      const base = {
        institution: b.display,
        kind: "bank" as const,
        currentRating: ratings[b.display]?.current?.trim() || ratings[b.canonical]?.current?.trim() || undefined,
        agreedRating: agreedRatingLabel,
        fixedDeposit: b.fixedDeposit,
        debenture: b.debenture,
        repo: b.repo,
        treasuryBond: money(0),
        moneyMarket: b.moneyMarket,
        loansToMembers: money(0),
      };
      const total = rowTotal(base);
      return {
        ...base,
        total,
        share: total.div(portfolioDenom).toNumber(),
      };
    })
    .filter((r) => !r.total.isZero())
    .sort((a, b) => a.institution.localeCompare(b.institution, "en"));

  const rows: InstitutionRatingRow[] = [...bankRows];

  if (!treasuryTotal.isZero()) {
    const gov = {
      institution: GOVERNMENT_SECURITIES,
      kind: "governmentSecurities" as const,
      currentRating: undefined,
      agreedRating: "",
      fixedDeposit: money(0),
      debenture: money(0),
      repo: money(0),
      treasuryBond: treasuryTotal,
      moneyMarket: money(0),
      loansToMembers: money(0),
    };
    const total = rowTotal(gov);
    rows.push({ ...gov, total, share: total.div(portfolioDenom).toNumber() });
  }

  const loans = master.summary.loans ?? money(0);
  if (!loans.isZero()) {
    const loanRow = {
      institution: LOANS_TO_MEMBERS,
      kind: "loansToMembers" as const,
      currentRating: undefined,
      agreedRating: "",
      fixedDeposit: money(0),
      debenture: money(0),
      repo: money(0),
      treasuryBond: money(0),
      moneyMarket: money(0),
      loansToMembers: loans,
    };
    rows.push({ ...loanRow, total: loans, share: loans.div(portfolioDenom).toNumber() });
  }

  const columnTotals: InstitutionRatingColumnTotals = {
    fixedDeposit: sum(rows.map((r) => r.fixedDeposit)),
    debenture: sum(rows.map((r) => r.debenture)),
    repo: sum(rows.map((r) => r.repo)),
    treasuryBond: sum(rows.map((r) => r.treasuryBond)),
    moneyMarket: sum(rows.map((r) => r.moneyMarket)),
    loansToMembers: sum(rows.map((r) => r.loansToMembers)),
    total: sum(rows.map((r) => r.total)),
  };

  const typeShares: InstitutionRatingTypeShares = {
    fixedDeposit: columnTotals.fixedDeposit.div(portfolioDenom).toNumber(),
    debenture: columnTotals.debenture.div(portfolioDenom).toNumber(),
    repo: columnTotals.repo.div(portfolioDenom).toNumber(),
    treasuryBond: columnTotals.treasuryBond.div(portfolioDenom).toNumber(),
    moneyMarket: columnTotals.moneyMarket.div(portfolioDenom).toNumber(),
    loansToMembers: columnTotals.loansToMembers.div(portfolioDenom).toNumber(),
  };

  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    title: `Investments as at ${master.asAtLabel} (Institution Wise) - Rating Assessment`,
    scheduleLabel: params.scheduleLabel ?? DEFAULT_SCHEDULE,
    pageNumber: params.pageNumber ?? DEFAULT_PAGE,
    agreedRatingLabel,
    rows,
    columnTotals,
    typeShares,
    totalPortfolio,
    chartColors: params.chartColors,
  };
}
