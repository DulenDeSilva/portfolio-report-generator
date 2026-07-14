import { loadItmsConfig, type ItmsConfig } from "./itmsConfig.js";

import {
  buildCounterpartyLookup,
  enrichFixedDepositCounterpartyNames,
  type ItmsCounterparty,
} from "./itmsCounterpartyLookup.js";

export interface ItmsFixedDepositRow {
  file_number?: string | null;
  request_no?: string | null;
  counterparty_id?: string | number | null;
  counterparty_name?: string | null;
  counterparty_long_name?: string | null;
  portfolio?: string | null;
  portfolio_name?: string | null;
  instrument_type?: string | null;
  value_date?: string | Date | null;
  maturity_date?: string | Date | null;
  period_days?: number | null;
  target_yield?: number | string | null;
  requested_amount?: number | string | null;
  status?: string | null;
  current_approval_level?: string | null;
}

export class ItmsClientError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ItmsClientError";
  }
}

async function readJson<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: string; message?: string };
  if (!res.ok) {
    const msg = body.error ?? body.message ?? res.statusText;
    throw new ItmsClientError(`ITMS request failed (${res.status}): ${msg}`, res.status);
  }
  return body;
}

async function login(config: ItmsConfig): Promise<string> {
  if (!config.username || !config.password) {
    throw new ItmsClientError(
      "ITMS_USERNAME and ITMS_PASSWORD are required in backend/.env to load fixed deposits with institution names.",
    );
  }

  const res = await fetch(`${config.baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: config.username, password: config.password }),
  });

  const body = await readJson<{ token?: string }>(res);
  if (!body.token) {
    throw new ItmsClientError("ITMS login succeeded but no token was returned.");
  }
  return body.token;
}

function parseIsoDate(value: string | Date | null | undefined): Date | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return value;
  const s = String(value).slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return undefined;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Approved, finally approved FDs still live on the as-at date. */
export function filterLiveApprovedFixedDeposits(
  rows: ItmsFixedDepositRow[],
  asAtDate: string,
): ItmsFixedDepositRow[] {
  const asAt = parseIsoDate(asAtDate);
  if (!asAt) {
    throw new ItmsClientError(`Invalid asAtDate "${asAtDate}" — use YYYY-MM-DD.`);
  }

  return rows.filter((row) => {
    const status = String(row.status ?? "").trim().toLowerCase();
    if (status !== "approved") return false;

    const level = String(row.current_approval_level ?? "").trim().toLowerCase();
    if (level && level !== "final_approved") return false;

    const valueDate = parseIsoDate(row.value_date);
    const maturityDate = parseIsoDate(row.maturity_date);
    if (!valueDate || !maturityDate) return false;
    if (valueDate > asAt) return false;
    if (maturityDate <= asAt) return false;

    const amount = Number(row.requested_amount ?? 0);
    return Number.isFinite(amount) && amount > 0;
  });
}

/**
 * Same data source as ITMS Fixed Deposit Report UI:
 * Portfolio column already contains the institution label (e.g. "National Development Bank FD").
 */
async function fetchFixedDepositReport(
  config: ItmsConfig,
  token: string,
  asAtDate: string,
): Promise<ItmsFixedDepositRow[]> {
  const url = new URL(`${config.baseUrl}/reports/fixed-deposit`);
  url.searchParams.set("status", "Approved");
  url.searchParams.set("asAtDate", asAtDate);

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await readJson<{ data?: ItmsFixedDepositRow[] }>(res);
  return Array.isArray(body.data) ? body.data : [];
}

async function fetchApprovedRequests(
  config: ItmsConfig,
  token: string,
): Promise<ItmsFixedDepositRow[]> {
  const res = await fetch(`${config.baseUrl}/fixed-deposit/requests?status=Approved`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const rows = await readJson<ItmsFixedDepositRow[]>(res);
  return Array.isArray(rows) ? rows : [];
}

async function fetchCounterpartyCatalog(
  config: ItmsConfig,
  token: string,
): Promise<ItmsCounterparty[]> {
  const res = await fetch(`${config.baseUrl}/counterparties`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await readJson<{ data?: ItmsCounterparty[] } | ItmsCounterparty[]>(res);
  if (Array.isArray(body)) return body;
  return body.data ?? [];
}

/** Ping ITMS API reachability. */
export async function pingItms(config: ItmsConfig = loadItmsConfig()): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch(`${config.baseUrl.replace(/\/api$/, "")}/api/test`);
    if (!res.ok) {
      return { ok: false, message: `ITMS responded with HTTP ${res.status}` };
    }
    return { ok: true, message: "ITMS API is reachable" };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Fetch approved fixed deposits from ITMS for a given as-at date. */
export async function fetchApprovedFixedDeposits(
  asAtDate: string,
  config: ItmsConfig = loadItmsConfig(),
): Promise<ItmsFixedDepositRow[]> {
  const token = await login(config);

  // Prefer FD report API (same Portfolio labels as ITMS Fixed Deposit Report screen).
  let rows = await fetchFixedDepositReport(config, token, asAtDate);

  // Fallback if report endpoint is empty/unavailable: requests + counterparty enrich.
  if (rows.length === 0) {
    const [requestRows, catalog] = await Promise.all([
      fetchApprovedRequests(config, token),
      fetchCounterpartyCatalog(config, token),
    ]);
    rows = enrichFixedDepositCounterpartyNames(requestRows, buildCounterpartyLookup(catalog));
  }

  return filterLiveApprovedFixedDeposits(rows, asAtDate);
}
