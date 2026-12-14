import type { ItmsFixedDepositRow, ItmsPortfolioHoldings, ItmsRepoRow } from "../integrations/itmsClient.js";
import { firstPositiveAmount, parseIsoDate } from "../integrations/itmsClient.js";
import {
  buildCounterpartyLookup,
  buildCounterpartyNameLookup,
  counterpartiesForLetters,
  repoCounterpartyFields,
  resolveLetterCounterpartyLabel,
  type ItmsCounterparty,
} from "../integrations/itmsCounterpartyLookup.js";
import {
  formatLetterAmount,
  formatLetterRate,
  formatTableDate,
  normalizePartyKey,
} from "./format.js";
import type { LetterCounterpartySummary, LetterInvestmentLine } from "./types.js";

function cleanLabel(value: string | null | undefined): string | undefined {
  const text = String(value ?? "").trim();
  return text && text.toUpperCase() !== "NULL" ? text : undefined;
}

function toNumber(value: number | string | null | undefined): number | undefined {
  if (value == null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export function fdToLetterLine(row: ItmsFixedDepositRow): LetterInvestmentLine {
  const amount = firstPositiveAmount(row.requested_amount) ?? 0;
  return {
    investType: "FD",
    accountOrRef: String(row.file_number ?? row.request_no ?? "").trim(),
    depositDate: formatTableDate(row.value_date ?? undefined),
    maturityDate: formatTableDate(row.maturity_date ?? undefined),
    amountDisplay: formatLetterAmount(amount),
    rateDisplay: formatLetterRate(toNumber(row.target_yield)),
  };
}

export function repoToLetterLine(row: ItmsRepoRow): LetterInvestmentLine {
  const amount =
    firstPositiveAmount(row.principalAmount, row.principal_amount) ??
    toNumber(row.principalAmount) ??
    toNumber(row.principal_amount) ??
    0;
  const ref =
    cleanLabel(row.deal_number) ||
    cleanLabel(row.fileNumber) ||
    cleanLabel(row.file_number) ||
    "";
  return {
    investType: "Repo",
    accountOrRef: ref,
    depositDate: formatTableDate(row.valueDate ?? row.value_date ?? undefined),
    maturityDate: formatTableDate(row.maturityDate ?? row.maturity_date ?? undefined),
    amountDisplay: formatLetterAmount(amount),
    rateDisplay: formatLetterRate(toNumber(row.interestRate ?? row.rate)),
  };
}

export interface CounterpartyHoldings {
  id: string;
  label: string;
  fds: ItmsFixedDepositRow[];
  repos: ItmsRepoRow[];
}

/**
 * Group live FD/Repo holdings under ITMS counterparties only.
 * Portfolio / institution / issuer labels are never used as the grouping key.
 */
export function groupLetterCounterparties(
  holdings: ItmsPortfolioHoldings,
  catalog: ItmsCounterparty[],
): CounterpartyHoldings[] {
  const letterCatalog = counterpartiesForLetters(catalog);
  const idLookup = buildCounterpartyLookup(letterCatalog);
  const nameLookup = buildCounterpartyNameLookup(letterCatalog);
  const map = new Map<string, CounterpartyHoldings>();

  const ensure = (label: string): CounterpartyHoldings => {
    const id = normalizePartyKey(label) || "unknown";
    let entry = map.get(id);
    if (!entry) {
      entry = { id, label, fds: [], repos: [] };
      map.set(id, entry);
    }
    return entry;
  };

  for (const row of holdings.fixedDeposits) {
    const label = resolveLetterCounterpartyLabel(row, idLookup, nameLookup);
    if (!label) continue;
    ensure(label).fds.push(row);
  }
  for (const row of holdings.repos) {
    const label = resolveLetterCounterpartyLabel(repoCounterpartyFields(row), idLookup, nameLookup);
    if (!label) continue;
    ensure(label).repos.push(row);
  }

  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export function summarizeCounterparties(groups: CounterpartyHoldings[]): LetterCounterpartySummary[] {
  return groups
    .filter((g) => g.fds.length > 0 || g.repos.length > 0)
    .map((g) => ({
      id: g.id,
      label: g.label,
      fdCount: g.fds.length,
      repoCount: g.repos.length,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function findCounterpartyGroup(
  groups: CounterpartyHoldings[],
  counterpartyId: string,
): CounterpartyHoldings | undefined {
  const key = normalizePartyKey(counterpartyId);
  return groups.find((g) => g.id === key || normalizePartyKey(g.label) === key);
}

/** Stable sort for letter tables. */
export function sortFdRows(rows: ItmsFixedDepositRow[]): ItmsFixedDepositRow[] {
  return [...rows].sort((a, b) => {
    const da = parseIsoDate(a.value_date)?.getTime() ?? 0;
    const db = parseIsoDate(b.value_date)?.getTime() ?? 0;
    if (da !== db) return da - db;
    return String(a.file_number ?? a.request_no ?? "").localeCompare(
      String(b.file_number ?? b.request_no ?? ""),
    );
  });
}

export function sortRepoRows(rows: ItmsRepoRow[]): ItmsRepoRow[] {
  return [...rows].sort((a, b) => {
    const da = parseIsoDate(a.valueDate ?? a.value_date)?.getTime() ?? 0;
    const db = parseIsoDate(b.valueDate ?? b.value_date)?.getTime() ?? 0;
    if (da !== db) return da - db;
    return String(a.deal_number ?? "").localeCompare(String(b.deal_number ?? ""));
  });
}
