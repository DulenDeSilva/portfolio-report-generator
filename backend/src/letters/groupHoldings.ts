import type { Holding, MasterPortfolio, SectionKind } from "../core/types.js";
import type { ItmsPortfolioHoldings } from "../integrations/itmsClient.js";
import { compareInvestmentHoldings } from "../reports/investmentPortfolio/build.js";
import { formatLetterAmount, formatLetterQuantity, formatLetterRate, formatTableDate, normalizePartyKey } from "./format.js";
import type {
  CdsDebentureRow,
  DebentureIssueBlock,
  LetterCounterpartySummary,
  LetterInvestmentLine,
} from "./types.js";

export interface CounterpartyHoldings {
  id: string;
  label: string;
  fds: Holding[];
  repos: Holding[];
  debentures: Holding[];
  tbonds: Holding[];
  /** Original ITMS repo rows, keyed by holding.sourceRow, for deal/ref numbers. */
  repoRefs: Map<number, string>;
  debentureIssues: DebentureIssueBlock[];
  tbondFaceValue: number;
}

function moneyNumber(value: Holding["amount"]): number {
  const n = Number(value.toString());
  return Number.isFinite(n) ? n : 0;
}

export function holdingToLetterLine(
  holding: Holding,
  investType: "FD" | "Repo",
  accountOrRef: string,
): LetterInvestmentLine {
  return {
    investType,
    accountOrRef,
    depositDate: formatTableDate(holding.startDate),
    maturityDate: formatTableDate(holding.maturityDate),
    amountDisplay: formatLetterAmount(moneyNumber(holding.amount)),
    rateDisplay: formatLetterRate(holding.interestRate),
  };
}

function repoRefForHolding(holding: Holding, holdings: ItmsPortfolioHoldings): string {
  if (holding.fileNo.trim()) return holding.fileNo.trim();
  const row = holdings.repos[holding.sourceRow - 1];
  return String(row?.deal_number ?? row?.fileNumber ?? row?.file_number ?? "").trim();
}

function positiveNumber(...values: Array<number | string | null | undefined>): number {
  for (const value of values) {
    if (value == null || value === "") continue;
    const n = typeof value === "number" ? value : Number(String(value).replace(/,/g, "").trim());
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

/** Sample letters count debentures at Rs. 100 par from face value. */
function debentureQuantity(holding: Holding, holdings: ItmsPortfolioHoldings): number {
  const row = holdings.debentures[holding.sourceRow - 1];
  const face = positiveNumber(row?.faceValue, holding.amount.toString());
  return face > 0 ? face / 100 : 0;
}

function issueYear(holding: Holding): string {
  return holding.startDate ? String(holding.startDate.getFullYear()) : "";
}

export function debentureIssueFromHolding(
  holding: Holding,
  holdings: ItmsPortfolioHoldings,
  trustee = "",
): DebentureIssueBlock {
  const year = issueYear(holding);
  const kind = holding.type && holding.type !== "Debenture" ? holding.type : "Debenture";
  const title = year
    ? `${holding.institution} – ${kind} Issue ${year}`
    : `${holding.institution} – ${kind}`;
  return {
    id: `${normalizePartyKey(holding.institution)}-${kind}-${year}-${holding.sourceRow}`,
    title,
    quantityDisplay: formatLetterQuantity(debentureQuantity(holding, holdings)),
    rateDisplay: formatLetterRate(holding.interestRate),
    trustee,
  };
}

function tbondFace(holding: Holding, holdings: ItmsPortfolioHoldings): number {
  const row = holdings.gsecs[holding.sourceRow - 1];
  return positiveNumber(row?.faceValue, row?.face_value, holding.amount.toString());
}

const REPORT_SECTIONS: SectionKind[] = [
  "FIXED_DEPOSITS",
  "REPOS",
  "TREASURY_BONDS",
  "DEBENTURES",
];

/**
 * Every live deal from the Investment Portfolio report, in that report's
 * section order and sort (institution, file number, maturity).
 */
export function groupLetterInstitutions(
  master: MasterPortfolio,
  itmsHoldings: ItmsPortfolioHoldings,
): CounterpartyHoldings[] {
  const map = new Map<string, CounterpartyHoldings>();

  const ensure = (label: string): CounterpartyHoldings => {
    const id = normalizePartyKey(label) || "unknown";
    let entry = map.get(id);
    if (!entry) {
      entry = {
        id,
        label,
        fds: [],
        repos: [],
        debentures: [],
        tbonds: [],
        repoRefs: new Map(),
        debentureIssues: [],
        tbondFaceValue: 0,
      };
      map.set(id, entry);
    }
    return entry;
  };

  const ordered = REPORT_SECTIONS.flatMap((kind) =>
    master.holdings.filter((holding) => holding.section === kind).sort(compareInvestmentHoldings),
  );

  for (const holding of ordered) {
    if (holding.section === "FIXED_DEPOSITS") {
      ensure(holding.institution).fds.push(holding);
    } else if (holding.section === "REPOS") {
      const group = ensure(holding.institution);
      group.repos.push(holding);
      group.repoRefs.set(holding.sourceRow, repoRefForHolding(holding, itmsHoldings));
    } else if (holding.section === "DEBENTURES") {
      const group = ensure(holding.institution);
      group.debentures.push(holding);
      group.debentureIssues.push(debentureIssueFromHolding(holding, itmsHoldings));
    } else if (holding.section === "TREASURY_BONDS") {
      const group = ensure(holding.institution);
      group.tbonds.push(holding);
      group.tbondFaceValue += tbondFace(holding, itmsHoldings);
    }
  }

  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label, "en"));
}

export function summarizeInstitutions(groups: CounterpartyHoldings[]): LetterCounterpartySummary[] {
  return groups
    .filter((g) => g.fds.length > 0 || g.repos.length > 0 || g.debentures.length > 0 || g.tbonds.length > 0)
    .map((g) => ({
      id: g.id,
      label: g.label,
      fdCount: g.fds.length,
      repoCount: g.repos.length,
      debentureCount: g.debentures.length,
      tbondCount: g.tbonds.length,
      hasAccounts: g.label === "DFCC Bank",
      debentureIssues: g.debentureIssues.map(({ id, title, quantityDisplay, rateDisplay }) => ({
        id,
        title,
        quantityDisplay,
        rateDisplay,
      })),
    }));
}

export function findInstitutionGroup(
  groups: CounterpartyHoldings[],
  institutionId: string,
): CounterpartyHoldings | undefined {
  const key = normalizePartyKey(institutionId);
  return groups.find((g) => g.id === key || normalizePartyKey(g.label) === key);
}

export function sortHoldings(rows: Holding[]): Holding[] {
  return [...rows].sort(compareInvestmentHoldings);
}

/** Every live debenture, for the CDS letter. Balance is the debenture count at Rs. 100 par. */
export function cdsDebentureRows(
  master: MasterPortfolio,
  holdings: ItmsPortfolioHoldings,
): CdsDebentureRow[] {
  const rows: CdsDebentureRow[] = [];
  for (const group of groupLetterInstitutions(master, holdings)) {
    for (const holding of group.debentures) {
      const issue = debentureIssueFromHolding(holding, holdings);
      rows.push({
        issueYear: issueYear(holding),
        institute: holding.institution,
        couponRate: issue.rateDisplay,
        maturityDate: formatTableDate(holding.maturityDate),
        balance: issue.quantityDisplay,
      });
    }
  }
  return rows.sort((a, b) => {
    const byInstitute = a.institute.localeCompare(b.institute, "en");
    if (byInstitute !== 0) return byInstitute;
    const byYear = a.issueYear.localeCompare(b.issueYear, "en");
    if (byYear !== 0) return byYear;
    return a.maturityDate.localeCompare(b.maturityDate, "en");
  });
}
