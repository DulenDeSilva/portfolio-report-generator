import { money, sum } from "../../core/money.js";
import type { MasterPortfolio } from "../../core/types.js";
import { resolveRatingAgency, withAgency } from "../shared/ratingAgency.js";
import { buildMarketRateMovement } from "./marketRates.js";
import { institutionName, institutionShortName } from "../shared/institutions.js";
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
const SAVINGS_BANK = "DFCC Bank";

const GOVERNMENT_SECURITIES = "Government Securities";
const LOANS_TO_MEMBERS = "Loans to Members";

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

function rowTotal(
  row: Pick<
    InstitutionRatingRow,
    "fixedDeposit" | "debenture" | "repo" | "treasuryBond" | "moneyMarket" | "loansToMembers"
  >,
) {
  return row.fixedDeposit
    .plus(row.debenture)
    .plus(row.repo)
    .plus(row.treasuryBond)
    .plus(row.moneyMarket)
    .plus(row.loansToMembers);
}

/**
 * Institution-wise investment matrix with rating columns.
 * Banks are listed alphabetically. Treasury bonds roll into one Government
 * Securities row, and Loans to Members is its own row. Shares and the type
 * footer are of the full portfolio.
 */
export function buildInstitutionRating(
  master: MasterPortfolio,
  params: InstitutionRatingParams = {},
): InstitutionRatingReport {
  const ratings: InstitutionCurrentRatings = params.ratings ?? {};
  const agreedRatingLabel = params.agreedRatingLabel?.trim() || DEFAULT_AGREED;

  const banks = new Map<string, BankBucket>();
  let treasuryBond = money(0);

  for (const h of master.holdings) {
    if (h.section === "TREASURY_BONDS") {
      treasuryBond = treasuryBond.plus(h.amount);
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

  const entryFor = (b: BankBucket) => {
    const entry = ratings[b.display]?.current?.trim() ? ratings[b.display] : ratings[b.canonical];
    return { rating: entry?.current?.trim() || undefined, agency: entry?.agency?.trim() || undefined };
  };
  const presentBanks = [...banks.values()].filter((b) => !rowTotal({
    fixedDeposit: b.fixedDeposit, debenture: b.debenture, repo: b.repo, treasuryBond: money(0),
    moneyMarket: b.moneyMarket, loansToMembers: money(0),
  }).isZero());
  const agencyUse = resolveRatingAgency(presentBanks.map(entryFor));

  const rows: InstitutionRatingRow[] = [...banks.values()]
    .map((b) => {
      const entry = entryFor(b);
      const base = {
        institution: b.display,
        currentRating: entry.rating ? withAgency(entry.rating, entry.agency, agencyUse.tagEach) : undefined,
        agreedRating: agreedRatingLabel,
        fixedDeposit: b.fixedDeposit,
        debenture: b.debenture,
        repo: b.repo,
        treasuryBond: money(0),
        moneyMarket: b.moneyMarket,
        loansToMembers: money(0),
        rateable: true,
      };
      return { ...base, total: rowTotal(base), share: 0 };
    })
    .filter((r) => !r.total.isZero())
    .sort((a, b) => a.institution.localeCompare(b.institution, "en"));

  if (!treasuryBond.isZero()) {
    const base = {
      institution: GOVERNMENT_SECURITIES,
      agreedRating: "",
      fixedDeposit: money(0),
      debenture: money(0),
      repo: money(0),
      treasuryBond,
      moneyMarket: money(0),
      loansToMembers: money(0),
      rateable: false,
    };
    rows.push({ ...base, total: rowTotal(base), share: 0 });
  }

  const loans = master.summary.loans ?? money(0);
  if (!loans.isZero()) {
    const base = {
      institution: LOANS_TO_MEMBERS,
      agreedRating: "",
      fixedDeposit: money(0),
      debenture: money(0),
      repo: money(0),
      treasuryBond: money(0),
      moneyMarket: money(0),
      loansToMembers: loans,
      rateable: false,
    };
    rows.push({ ...base, total: rowTotal(base), share: 0 });
  }

  const institutionTotal = sum(rows.map((r) => r.total));
  const shareDenom = institutionTotal.isZero() ? money(1) : institutionTotal;
  for (const row of rows) {
    row.share = row.total.div(shareDenom).toNumber();
  }

  const columnTotals: InstitutionRatingColumnTotals = {
    fixedDeposit: sum(rows.map((r) => r.fixedDeposit)),
    debenture: sum(rows.map((r) => r.debenture)),
    repo: sum(rows.map((r) => r.repo)),
    treasuryBond: sum(rows.map((r) => r.treasuryBond)),
    moneyMarket: sum(rows.map((r) => r.moneyMarket)),
    loansToMembers: sum(rows.map((r) => r.loansToMembers)),
    total: institutionTotal,
  };

  const typeShares: InstitutionRatingTypeShares = {
    fixedDeposit: columnTotals.fixedDeposit.div(shareDenom).toNumber(),
    debenture: columnTotals.debenture.div(shareDenom).toNumber(),
    repo: columnTotals.repo.div(shareDenom).toNumber(),
    treasuryBond: columnTotals.treasuryBond.div(shareDenom).toNumber(),
    moneyMarket: columnTotals.moneyMarket.div(shareDenom).toNumber(),
    loansToMembers: columnTotals.loansToMembers.div(shareDenom).toNumber(),
  };

  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    title: `Investments as at ${master.asAtLabel} (Institution Wise) - Rating Assessment`,
    scheduleLabel: params.scheduleLabel ?? DEFAULT_SCHEDULE,
    pageNumber: params.pageNumber ?? DEFAULT_PAGE,
    agreedRatingLabel,
    ratingAgency: agencyUse.heading,
    rows,
    columnTotals,
    typeShares,
    institutionTotal,
    marketRates: buildMarketRateMovement(master),
    chartColors: params.chartColors,
  };
}
