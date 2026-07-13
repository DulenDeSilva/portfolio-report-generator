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
    map.set(id, name);
    map.set(`id:${id}`.toLowerCase(), name);

    if (cp.type === "corporate" || unique.startsWith("c")) {
      map.set(`c${id}`, name);
    }
    if (cp.type === "individual" || unique.startsWith("i")) {
      map.set(`i${id}`, name);
    }
    if (cp.type === "joint" || unique.startsWith("j")) {
      map.set(`j${id}`, name);
    }
  }

  return map;
}

function lookupName(lookup: Map<string, string>, key: string): string | undefined {
  return lookup.get(key.toLowerCase());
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

  if (rawName && !/^ID:/i.test(rawName)) {
    return rawName;
  }

  const id = row.counterparty_id;
  if (id != null && String(id).trim() !== "") {
    const idStr = String(id).trim();
    const candidates = [
      idStr,
      idStr.toLowerCase(),
      `c${idStr}`,
      `i${idStr}`,
      `j${idStr}`,
    ];
    for (const key of candidates) {
      const hit = lookupName(lookup, key);
      if (hit) return hit;
    }
  }

  const idFromLabel = rawName?.match(/^ID:\s*(.+)$/i)?.[1]?.trim();
  if (idFromLabel) {
    const candidates = [idFromLabel, `c${idFromLabel}`, `i${idFromLabel}`, `j${idFromLabel}`];
    for (const key of candidates) {
      const hit = lookupName(lookup, key);
      if (hit) return hit;
    }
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
