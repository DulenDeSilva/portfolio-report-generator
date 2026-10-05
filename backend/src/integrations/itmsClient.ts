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

export interface ItmsRepoRow {
  id?: number | string | null;
  fileNumber?: string | null;
  file_number?: string | null;
  deal_number?: string | null;
  dealType?: string | null;
  deal_type?: string | null;
  counterpartyName?: string | null;
  counterparty_name?: string | null;
  counterparty_long_name?: string | null;
  valueDate?: string | Date | null;
  value_date?: string | Date | null;
  maturityDate?: string | Date | null;
  maturity_date?: string | Date | null;
  principalAmount?: number | string | null;
  principal_amount?: number | string | null;
  interestRate?: number | string | null;
  rate?: number | string | null;
  tenor?: number | string | null;
  status?: string | null;
  dealStatus?: string | null;
}

export interface ItmsDebentureRow {
  id?: number | string | null;
  fileNumber?: string | null;
  investmentId?: string | null;
  issuer?: string | null;
  issuerName?: string | null;
  investmentDate?: string | Date | null;
  valueDate?: string | Date | null;
  maturityDate?: string | Date | null;
  faceValue?: number | string | null;
  investedAmount?: number | string | null;
  requestedAmount?: number | string | null;
  couponRate?: number | string | null;
  targetYield?: number | string | null;
  tenor?: string | number | null;
  period?: string | null;
  debentureType?: string | null;
  instrumentType?: string | null;
  status?: string | null;
  approvalStatus?: string | null;
}

export interface ItmsGsecRow {
  id?: number | string | null;
  fileNumber?: string | null;
  file_number?: string | null;
  dealNumber?: string | null;
  deal_number?: string | null;
  isin?: string | null;
  isinNumber?: string | null;
  counterpartyName?: string | null;
  counterparty_name?: string | null;
  valueDate?: string | Date | null;
  value_date?: string | Date | null;
  maturityDate?: string | Date | null;
  maturity_date?: string | Date | null;
  faceValue?: number | string | null;
  holdingAmount?: number | string | null;
  yield?: number | string | null;
  yieldRate?: number | string | null;
  yield_rate?: number | string | null;
  couponRate?: number | string | null;
  coupon_rate?: number | string | null;
  status?: string | null;
  approvalStatus?: string | null;
}

export interface ItmsPortfolioHoldings {
  fixedDeposits: ItmsFixedDepositRow[];
  repos: ItmsRepoRow[];
  debentures: ItmsDebentureRow[];
  gsecs: ItmsGsecRow[];
}

export interface ItmsLoginResult {
  token: string;
  user?: { id?: number; username?: string; role?: string };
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

function unwrapDataArray<T>(body: unknown): T[] {
  if (Array.isArray(body)) return body as T[];
  if (body && typeof body === "object" && Array.isArray((body as { data?: unknown }).data)) {
    return (body as { data: T[] }).data;
  }
  return [];
}

/** Login to ITMS with user-supplied credentials (preferred — not stored on disk). */
export async function loginItmsWithCredentials(
  username: string,
  password: string,
  config: ItmsConfig = loadItmsConfig(),
): Promise<ItmsLoginResult> {
  const user = username.trim();
  if (!user || !password) {
    throw new ItmsClientError("ITMS username and password are required.");
  }

  const res = await fetch(`${config.baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: user, password }),
  });

  const body = await readJson<{
    token?: string;
    user?: { id?: number; username?: string; role?: string };
    success?: boolean;
  }>(res);

  if (!body.token) {
    throw new ItmsClientError("ITMS login succeeded but no token was returned.");
  }

  return { token: body.token, user: body.user };
}

/** Optional env-credential fallback for automation only — prefer user login. */
async function loginFromEnv(config: ItmsConfig): Promise<string> {
  if (!config.username || !config.password) {
    throw new ItmsClientError(
      "Sign in to ITMS from the report UI, or set ITMS_USERNAME / ITMS_PASSWORD in backend/.env as a fallback.",
    );
  }

  const result = await loginItmsWithCredentials(config.username, config.password, config);
  return result.token;
}

export async function resolveItmsToken(
  providedToken: string | undefined,
  config: ItmsConfig = loadItmsConfig(),
): Promise<string> {
  const token = providedToken?.trim();
  if (token) return token;
  return loginFromEnv(config);
}

export function parseIsoDate(value: string | Date | null | undefined): Date | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return value;
  const s = String(value).slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return undefined;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function requireAsAt(asAtDate: string): Date {
  const asAt = parseIsoDate(asAtDate);
  if (!asAt) {
    throw new ItmsClientError(`Invalid asAtDate "${asAtDate}" — use YYYY-MM-DD.`);
  }
  return asAt;
}

function isLiveOnAsAt(
  valueDate: Date | undefined,
  maturityDate: Date | undefined,
  asAt: Date,
): boolean {
  if (!valueDate || !maturityDate) return false;
  if (valueDate > asAt) return false;
  // Match ITMS as-at semantics: still live on the maturity date itself.
  if (maturityDate < asAt) return false;
  return true;
}

function statusNorm(value: string | null | undefined): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function isCancelledStatus(value: string | null | undefined): boolean {
  const s = statusNorm(value);
  return /(cancel|void|reject)/.test(s);
}

/** First finite amount > 0 (0/null/empty do not block later fallbacks). */
export function firstPositiveAmount(
  ...values: Array<number | string | null | undefined>
): number {
  for (const value of values) {
    if (value == null || value === "") continue;
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

/** Approved, finally approved FDs still live on the as-at date. */
export function filterLiveApprovedFixedDeposits(
  rows: ItmsFixedDepositRow[],
  asAtDate: string,
): ItmsFixedDepositRow[] {
  const asAt = requireAsAt(asAtDate);

  return rows.filter((row) => {
    const status = statusNorm(row.status);
    if (status !== "approved") return false;

    const level = statusNorm(row.current_approval_level);
    if (level && level !== "final_approved") return false;

    const valueDate = parseIsoDate(row.value_date);
    const maturityDate = parseIsoDate(row.maturity_date);
    if (!isLiveOnAsAt(valueDate, maturityDate, asAt)) return false;

    const amount = Number(row.requested_amount ?? 0);
    return Number.isFinite(amount) && amount > 0;
  });
}

/** Repo (not reverse repo) holdings live on the as-at date. */
export function filterLiveRepos(rows: ItmsRepoRow[], asAtDate: string): ItmsRepoRow[] {
  const asAt = requireAsAt(asAtDate);

  return rows.filter((row) => {
    const dealType = String(row.dealType ?? row.deal_type ?? "")
      .trim()
      .toLowerCase();
    if (dealType.includes("reverse")) return false;
    if (dealType && dealType !== "repo") return false;

    if (isCancelledStatus(row.status ?? row.dealStatus)) return false;

    const valueDate = parseIsoDate(row.valueDate ?? row.value_date);
    const maturityDate = parseIsoDate(row.maturityDate ?? row.maturity_date);
    if (!isLiveOnAsAt(valueDate, maturityDate, asAt)) return false;

    const amount = Number(row.principalAmount ?? row.principal_amount ?? 0);
    return Number.isFinite(amount) && amount > 0;
  });
}

/**
 * Debenture / bond investments live on the as-at date.
 * ITMS often stores blotter rows as "Pending Approval" even for live holdings,
 * so only exclude cancelled/rejected — date filter is the live check.
 */
export function filterLiveDebentures(
  rows: ItmsDebentureRow[],
  asAtDate: string,
): ItmsDebentureRow[] {
  const asAt = requireAsAt(asAtDate);

  return rows.filter((row) => {
    if (isCancelledStatus(row.status ?? row.approvalStatus)) return false;

    const valueDate = parseIsoDate(row.valueDate ?? row.investmentDate);
    const maturityDate = parseIsoDate(row.maturityDate);
    if (!isLiveOnAsAt(valueDate, maturityDate, asAt)) return false;

    const amount = firstPositiveAmount(
      row.investedAmount,
      row.requestedAmount,
      row.faceValue,
    );
    return amount > 0;
  });
}

/** Approved GSec buy holdings with remaining face on the as-at date. */
export function filterLiveGsecs(rows: ItmsGsecRow[], asAtDate: string): ItmsGsecRow[] {
  const asAt = requireAsAt(asAtDate);

  return rows.filter((row) => {
    if (isCancelledStatus(row.status ?? row.approvalStatus)) return false;

    const valueDate = parseIsoDate(row.valueDate ?? row.value_date);
    const maturityDate = parseIsoDate(row.maturityDate ?? row.maturity_date);
    if (!isLiveOnAsAt(valueDate, maturityDate, asAt)) return false;

    const amount = firstPositiveAmount(row.holdingAmount, row.faceValue);
    return amount > 0;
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

async function fetchRepos(
  config: ItmsConfig,
  token: string,
  asAtDate: string,
): Promise<ItmsRepoRow[]> {
  const url = new URL(`${config.baseUrl}/repo-deals`);
  url.searchParams.set("asAtDate", asAtDate);
  url.searchParams.set("dealType", "Repo");
  url.searchParams.set("limit", "500");

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await readJson<unknown>(res);
  return unwrapDataArray<ItmsRepoRow>(body);
}

async function fetchDebentures(
  config: ItmsConfig,
  token: string,
): Promise<ItmsDebentureRow[]> {
  const url = new URL(`${config.baseUrl}/debenture/investments`);
  url.searchParams.set("limit", "200");

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await readJson<unknown>(res);
  return unwrapDataArray<ItmsDebentureRow>(body);
}

async function fetchGsecs(
  config: ItmsConfig,
  token: string,
  asAtDate: string,
): Promise<ItmsGsecRow[]> {
  const url = new URL(`${config.baseUrl}/isin-master/gsec/recent`);
  url.searchParams.set("asAtDate", asAtDate);
  url.searchParams.set("approvedHoldings", "true");
  url.searchParams.set("limit", "500");

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await readJson<unknown>(res);
  return unwrapDataArray<ItmsGsecRow>(body);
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
  accessToken?: string,
): Promise<ItmsFixedDepositRow[]> {
  const token = await resolveItmsToken(accessToken, config);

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

/**
 * Fetch as-at portfolio holdings from ITMS product APIs.
 * Failures on optional products are isolated so FD-only environments still work.
 */
export async function fetchItmsPortfolioHoldings(
  asAtDate: string,
  config: ItmsConfig = loadItmsConfig(),
  accessToken?: string,
): Promise<ItmsPortfolioHoldings> {
  const token = await resolveItmsToken(accessToken, config);

  const [fixedDeposits, repoResult, debentureResult, gsecResult] = await Promise.all([
    fetchApprovedFixedDeposits(asAtDate, config, token),
    fetchRepos(config, token, asAtDate).then(
      (rows) => ({ ok: true as const, rows }),
      (err) => ({ ok: false as const, err }),
    ),
    fetchDebentures(config, token).then(
      (rows) => ({ ok: true as const, rows }),
      (err) => ({ ok: false as const, err }),
    ),
    fetchGsecs(config, token, asAtDate).then(
      (rows) => ({ ok: true as const, rows }),
      (err) => ({ ok: false as const, err }),
    ),
  ]);

  const warnings: string[] = [];
  if (!repoResult.ok) {
    warnings.push(`Repo: ${errorText(repoResult.err)}`);
  }
  if (!debentureResult.ok) {
    warnings.push(`Debenture: ${errorText(debentureResult.err)}`);
  }
  if (!gsecResult.ok) {
    warnings.push(`GSec: ${errorText(gsecResult.err)}`);
  }
  if (warnings.length > 0) {
    console.warn(`[ITMS] Optional product fetch issues: ${warnings.join("; ")}`);
  }

  return {
    fixedDeposits,
    repos: repoResult.ok ? filterLiveRepos(repoResult.rows, asAtDate) : [],
    debentures: debentureResult.ok ? filterLiveDebentures(debentureResult.rows, asAtDate) : [],
    gsecs: gsecResult.ok ? filterLiveGsecs(gsecResult.rows, asAtDate) : [],
  };
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
