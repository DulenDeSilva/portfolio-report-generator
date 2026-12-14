import type { ItmsFixedDepositRow, ItmsRepoRow } from "./itmsClient.js";

export interface ItmsCounterparty {
  unique_id: string;
  original_id: number;
  short_name?: string | null;
  long_name?: string | null;
  type?: string;
}

function normalizeNameKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function preferredCounterpartyLabel(cp: ItmsCounterparty): string {
  return (cp.long_name?.trim() || cp.short_name?.trim() || "").trim();
}

/**
 * Audit letters should only use the ITMS counterparty catalog (not issuer master /
 * portfolio institution labels). Prefer corporate banks for FD/Repo deals.
 */
export function counterpartiesForLetters(catalog: ItmsCounterparty[]): ItmsCounterparty[] {
  const corporate = catalog.filter((cp) => {
    const type = String(cp.type ?? "").toLowerCase();
    const unique = String(cp.unique_id ?? "").toLowerCase();
    if (type.includes("corporate") || unique.startsWith("c")) return true;
    // Keep untyped catalog rows that still look corporate (c-prefix handled above).
    return !type.includes("individual") && !type.includes("joint") && !unique.startsWith("i") && !unique.startsWith("j");
  });
  return corporate.length > 0 ? corporate : catalog;
}

/** Build a lookup from ITMS counterparty catalog (unique_id, numeric id, ID:nnn). */
export function buildCounterpartyLookup(catalog: ItmsCounterparty[]): Map<string, string> {
  const map = new Map<string, string>();

  for (const cp of catalog) {
    const name = (cp.short_name?.trim() || cp.long_name?.trim() || "").trim();
    if (!name) continue;

    const id = String(cp.original_id);
    const unique = String(cp.unique_id).toLowerCase();

    map.set(unique, name);
    map.set(`id:${id}`.toLowerCase(), name);

    if (unique.startsWith("c")) map.set(`c${id}`, name);
    else if (unique.startsWith("i")) map.set(`i${id}`, name);
    else if (unique.startsWith("j")) map.set(`j${id}`, name);
  }

  return map;
}

/** Name → preferred catalog label, for matching free-text counterparty fields. */
export function buildCounterpartyNameLookup(catalog: ItmsCounterparty[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const cp of catalog) {
    const preferred = preferredCounterpartyLabel(cp);
    if (!preferred) continue;
    for (const candidate of [cp.short_name, cp.long_name, preferred]) {
      const key = normalizeNameKey(String(candidate ?? ""));
      if (key) map.set(key, preferred);
    }
  }
  return map;
}

function lookupName(lookup: Map<string, string>, key: string): string | undefined {
  return lookup.get(key.toLowerCase());
}

/** True when the label is an id token, not a real institution name. */
function isIdLikeLabel(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  if (/^ID:\s*.+$/i.test(v)) return true;
  if (/^[cij]\d+$/i.test(v)) return true;
  if (/^\d+$/.test(v)) return true;
  return false;
}

function lookupCandidates(id: string): string[] {
  const trimmed = id.trim();
  if (!trimmed) return [];
  const bare = trimmed.replace(/^ID:\s*/i, "");
  if (/^[cij]\d+$/i.test(bare)) return [bare];
  // FD banks are usually corporate — try c-prefix first for bare numeric ids.
  return [`c${bare}`, bare, `i${bare}`, `j${bare}`];
}

function lookupFirst(lookup: Map<string, string>, candidates: string[]): string | undefined {
  for (const key of candidates) {
    const hit = lookupName(lookup, key);
    if (hit) return hit;
  }
  return undefined;
}

type CounterpartyNameFields = {
  counterparty_id?: string | number | null;
  counterparty_name?: string | null;
  counterparty_long_name?: string | null;
  counterpartyName?: string | null;
};

/** Resolve a display name for a fixed-deposit row using counterparty_id and catalog. */
export function resolveCounterpartyDisplayName(
  row: Pick<
    ItmsFixedDepositRow,
    "counterparty_id" | "counterparty_name" | "counterparty_long_name"
  >,
  lookup: Map<string, string>,
): string | undefined {
  const longName = row.counterparty_long_name?.trim();
  const rawName = row.counterparty_name?.trim();

  if (rawName && !isIdLikeLabel(rawName)) {
    return rawName;
  }

  if (row.counterparty_id != null && String(row.counterparty_id).trim() !== "") {
    const hit = lookupFirst(lookup, lookupCandidates(String(row.counterparty_id)));
    if (hit) return hit;
  }

  if (rawName) {
    const hit = lookupFirst(lookup, lookupCandidates(rawName));
    if (hit) return hit;
  }

  return longName || undefined;
}

/**
 * Letter grouping: only accept names that exist in the counterparty catalog.
 * Never falls back to portfolio / institution / issuer labels.
 */
export function resolveLetterCounterpartyLabel(
  row: CounterpartyNameFields,
  idLookup: Map<string, string>,
  nameLookup: Map<string, string>,
): string | undefined {
  if (row.counterparty_id != null && String(row.counterparty_id).trim() !== "") {
    const hit = lookupFirst(idLookup, lookupCandidates(String(row.counterparty_id)));
    if (hit) return nameLookup.get(normalizeNameKey(hit)) ?? hit;
  }

  const nameCandidates = [
    row.counterpartyName,
    row.counterparty_name,
    row.counterparty_long_name,
  ];
  for (const raw of nameCandidates) {
    const text = String(raw ?? "").trim();
    if (!text) continue;
    if (isIdLikeLabel(text)) {
      const hit = lookupFirst(idLookup, lookupCandidates(text));
      if (hit) return nameLookup.get(normalizeNameKey(hit)) ?? hit;
      continue;
    }
    const byName = nameLookup.get(normalizeNameKey(text));
    if (byName) return byName;
  }

  return undefined;
}

export function enrichFixedDepositCounterpartyNames(
  rows: ItmsFixedDepositRow[],
  lookup: Map<string, string>,
): ItmsFixedDepositRow[] {
  return rows.map((row) => {
    const resolved = resolveCounterpartyDisplayName(row, lookup);
    if (!resolved) return row;
    return {
      ...row,
      counterparty_name: resolved,
      counterparty_long_name: row.counterparty_long_name?.trim() || resolved,
    };
  });
}

export function repoCounterpartyFields(row: ItmsRepoRow): CounterpartyNameFields {
  return {
    counterparty_id: (row as ItmsRepoRow & { counterparty_id?: string | number | null }).counterparty_id,
    counterpartyName: row.counterpartyName,
    counterparty_name: row.counterparty_name,
    counterparty_long_name: row.counterparty_long_name,
  };
}
