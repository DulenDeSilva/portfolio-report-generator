import type { ItmsFixedDepositRow } from "./itmsClient.js";

export interface ItmsCounterparty {
  unique_id: string;
  original_id: number;
  short_name?: string | null;
  long_name?: string | null;
  type?: string;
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
