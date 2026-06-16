import { type Money, money, sum } from "../../core/money.js";
import type { Holding, MasterPortfolio } from "../../core/types.js";
import { classifyInstitution } from "../shared/institutions.js";
import type { ScheduleHParams, ScheduleHReport, SchHBlock, SchHRow } from "./types.js";

const DEFAULT_SCHEDULE = "Schedule H";
const DEFAULT_PAGE = 31;

/**
 * Schedule H - Government vs Commercial breakdown.
 *
 * Treasury Bonds are always Government; Debentures always Commercial; Fixed
 * Deposits and Repos are split by the bank's government flag. Percentages use
 * two bases: col I over Total Portfolio, col J over Total Investments (which in
 * this schedule includes the Savings A/C).
 */
export function buildScheduleH(
  master: MasterPortfolio,
  params: ScheduleHParams = {},
): ScheduleHReport {
  const inSection = (kind: Holding["section"]) =>
    master.holdings.filter((h) => h.section === kind);

  const treasuryBonds = sum(inSection("TREASURY_BONDS").map((h) => h.amount));

  const fds = inSection("FIXED_DEPOSITS");
  // Government institutions are listed ascending by amount in the source sheet.
  const govtFds = groupRows(fds.filter((h) => classifyInstitution(h.institution).government), "asc");
  const commFds = groupRows(fds.filter((h) => !classifyInstitution(h.institution).government));

  const repos = inSection("REPOS");
  const govtRepos = groupRows(repos.filter((h) => classifyInstitution(h.institution).government), "asc");
  const commRepos = groupRows(repos.filter((h) => !classifyInstitution(h.institution).government));

  const debentures = groupRows(inSection("DEBENTURES"));

  const govtSubtotal = sum([
    treasuryBonds,
    ...govtFds.map((r) => r.amount),
    ...govtRepos.map((r) => r.amount),
  ]);
  const commFdTotal = sum(commFds.map((r) => r.amount));
  const commRepoTotal = sum(commRepos.map((r) => r.amount));
  const debTotal = sum(debentures.map((r) => r.amount));
  const savings = master.summary.savings ?? money(0);
  const loans = master.summary.loans ?? money(0);

  // H29 includes savings; H31 adds loans.
  const totalInvestments = sum([govtSubtotal, commFdTotal, commRepoTotal, debTotal, savings]);
  const totalPortfolio = totalInvestments.plus(loans);

  const pPort = (a: Money) => share(a, totalPortfolio);
  const pInv = (a: Money) => share(a, totalInvestments);
  const block = (title: string, rows: SchHRow[]): SchHBlock => {
    const subtotal = sum(rows.map((r) => r.amount));
    return { title, rows, subtotal, pctPortfolio: pPort(subtotal), pctInvestments: pInv(subtotal) };
  };

  const asAtLabel = params.asAtLabel ?? master.asAtLabel;

  return {
    entity: master.entity,
    asAtLabel,
    title: `Investments as at ${asAtLabel}`,
    scheduleLabel: params.scheduleLabel ?? DEFAULT_SCHEDULE,
    pageNumber: params.pageNumber ?? DEFAULT_PAGE,
    government: {
      treasuryBonds,
      fixedDeposits: govtFds,
      repos: govtRepos,
      subtotal: govtSubtotal,
      pctPortfolio: pPort(govtSubtotal),
      pctInvestments: pInv(govtSubtotal),
    },
    commercialFixedDeposits: block("Fixed Deposits in Commercial Banks", commFds),
    commercialRepos: block("Repos in Commercial Banks", commRepos),
    commercialDebentures: block("Debentures in Commercial Banks", debentures),
    savings: { amount: savings, pctPortfolio: pPort(savings), pctInvestments: pInv(savings) },
    totalInvestments,
    loans: { amount: loans, pctPortfolio: pPort(loans) },
    totalPortfolio,
    minimumGovtLimit: params.minimumGovtLimit ?? 0.4,
    summary: [
      { label: "Investments in Government Institutions", amount: govtSubtotal },
      { label: "Fixed Deposits", amount: commFdTotal },
      { label: "Repos in Commercial Bank", amount: commRepoTotal },
      { label: "Debentures", amount: debTotal },
      { label: "Savings A/C", amount: savings },
      { label: "Loans to Members", amount: loans },
    ].map((s) => ({ ...s, share: pPort(s.amount) })),
    chart: [
      { label: "Investments in Government Institutions", amount: govtSubtotal },
      { label: "Fixed Deposits", amount: commFdTotal },
      { label: "Repos in Commercial Bank", amount: commRepoTotal },
      { label: "Debentures", amount: debTotal },
      { label: "Savings A/C", amount: savings },
      { label: "Loans to Members", amount: loans },
    ].map((s) => ({ ...s, share: pPort(s.amount) })),
  };
}

function groupRows(holdings: Holding[], order: "asc" | "desc" = "desc"): SchHRow[] {
  const map = new Map<string, Money>();
  for (const h of holdings) {
    const name = classifyInstitution(h.institution).name;
    map.set(name, (map.get(name) ?? money(0)).plus(h.amount));
  }
  return [...map.entries()]
    .map(([institution, amount]) => ({ institution, amount }))
    .sort((a, b) => (order === "asc" ? a.amount.comparedTo(b.amount) : b.amount.comparedTo(a.amount)));
}

function share(amount: Money, base: Money): number {
  return base.isZero() ? 0 : amount.div(base).toNumber();
}
