import { loadItmsConfig, type ItmsConfig } from "./itmsConfig.js";

import { institutionName } from "../reports/shared/institutions.js";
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
  /** FD account number entered on the fixed deposit request. Digits, kept as text. */
  account_number?: string | null;
  accountNumber?: string | null;
}

/** Account number stored on the FD request. Blank when the new column is empty. */
export function fdAccountNumber(row: ItmsFixedDepositRow): string {
  return String(row.account_number ?? row.accountNumber ?? "").trim();
}

/**
 * Copy each FD account number from the request register onto the report row.
 * Report rows are matched by request number, then by file number.
 */
export function attachFdAccountNumbers(
  rows: ItmsFixedDepositRow[],
  requests: ItmsFixedDepositRow[],
): ItmsFixedDepositRow[] {
  const byRequest = new Map<string, string>();
  const byFile = new Map<string, string>();
  for (const request of requests) {
    const account = fdAccountNumber(request);
    if (!account) continue;
    const requestNo = String(request.request_no ?? "").trim();
    const fileNo = String(request.file_number ?? "").trim();
    if (requestNo) byRequest.set(requestNo, account);
    if (fileNo) byFile.set(fileNo, account);
  }
  return rows.map((row) => {
    const existing = fdAccountNumber(row);
    if (existing) return { ...row, account_number: existing };
    const requestNo = String(row.request_no ?? "").trim();
    const fileNo = String(row.file_number ?? "").trim();
    const account =
      (requestNo ? byRequest.get(requestNo) : undefined) ??
      (fileNo ? byFile.get(fileNo) : undefined) ??
      "";
    return { ...row, account_number: account };
  });
}

export interface ItmsRepoRow {
  id?: number | string | null;
  fileNumber?: string | null;
  file_number?: string | null;
  deal_number?: string | null;
  dealType?: string | null;
  deal_type?: string | null;
  counterparty_id?: string | number | null;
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
  isin_number?: string | null;
  /** Coupon from the ISIN master, in percent points (e.g. 10.75). */
  isin_coupon_rate?: number | string | null;
  portfolio?: string | null;
  counterpartyName?: string | null;
  counterparty_name?: string | null;
  /** GSec holdings report label for the counterparty short name. */
  counterparty?: string | null;
  transactionType?: string | null;
  transaction_type?: string | null;
  valueDate?: string | Date | null;
  value_date?: string | Date | null;
  tradeDate?: string | Date | null;
  trade_date?: string | Date | null;
  maturityDate?: string | Date | null;
  maturity_date?: string | Date | null;
  faceValue?: number | string | null;
  face_value?: number | string | null;
  holdingAmount?: number | string | null;
  holding_amount?: number | string | null;
  remainingFaceValue?: number | string | null;
  remaining_face_value?: number | string | null;
  availableBalance?: number | string | null;
  available_balance?: number | string | null;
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

export interface ItmsSavingsAccountRow {
  id: number;
  account_name?: string | null;
  bank_name?: string | null;
  account_number?: string | null;
  currency?: string | null;
  opening_balance?: number | string | null;
  current_balance?: number | string | null;
  created_at?: string | Date | null;
}

export interface ItmsSavingsAccountBalance {
  accountType: string;
  accountNumber: string;
  bankName: string;
  balance: number;
  /** False when ITMS has no entry on or before the as-at date and the opening balance is still zero. */
  balanceRecorded: boolean;
}

export interface ItmsSavingsEntryRow {
  id: number;
  entry_date: string | Date | null;
  balance_after: number | string | null;
}

export interface ItmsBalances {
  savings: number;
  loans: number;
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

/** ITMS report screens format amounts with thousands separators. */
function parseItmsNumber(value: number | string | null | undefined): number | undefined {
  if (value == null || value === "") return undefined;
  const n = typeof value === "number" ? value : Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : undefined;
}

/** First finite amount > 0 (0/null/empty do not block later fallbacks). */
export function firstPositiveAmount(
  ...values: Array<number | string | null | undefined>
): number {
  for (const value of values) {
    const n = parseItmsNumber(value);
    if (n !== undefined && n > 0) return n;
  }
  return 0;
}

function gsecDealNumber(row: ItmsGsecRow): string {
  return String(row.deal_number ?? row.dealNumber ?? "").trim();
}

function gsecCounterparty(row: ItmsGsecRow): string | undefined {
  return (
    cleanText(row.counterpartyName) ??
    cleanText(row.counterparty_name) ??
    cleanText(row.counterparty)
  );
}

/**
 * GSec holdings report rows use display labels and comma amounts.
 * Copy those onto the deal fields the live filter and master mapper read.
 */
export function normalizeGsecHoldingRow(row: ItmsGsecRow): ItmsGsecRow {
  const remaining = firstPositiveAmount(
    row.holdingAmount,
    row.holding_amount,
    row.availableBalance,
    row.available_balance,
    row.remainingFaceValue,
    row.remaining_face_value,
    row.faceValue,
    row.face_value,
  );
  const counterparty = gsecCounterparty(row);
  return {
    ...row,
    counterparty_name: counterparty ?? row.counterparty_name,
    holding_amount: remaining > 0 ? remaining : row.holding_amount,
    face_value: remaining > 0 ? remaining : row.face_value,
  };
}

/** Copy blotter file numbers and trade dates onto holdings report rows, matched by deal number. */
export function mergeGsecBlotterDetails(holdings: ItmsGsecRow[], blotter: ItmsGsecRow[]): ItmsGsecRow[] {
  const byDeal = new Map<string, ItmsGsecRow>();
  for (const row of blotter) {
    const deal = gsecDealNumber(row);
    if (deal) byDeal.set(deal, row);
  }
  return holdings.map((row) => {
    const blotterRow = byDeal.get(gsecDealNumber(row));
    if (!blotterRow) return row;
    return {
      ...row,
      file_number: row.file_number ?? blotterRow.file_number ?? blotterRow.fileNumber,
      fileNumber: row.fileNumber ?? blotterRow.fileNumber ?? blotterRow.file_number,
      trade_date: row.trade_date ?? blotterRow.trade_date ?? blotterRow.tradeDate,
      tradeDate: row.tradeDate ?? blotterRow.tradeDate ?? blotterRow.trade_date,
    };
  });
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

/**
 * Start / settlement date used for the as-at live check.
 * ITMS often fills trade_date and leaves value_date as null/"NULL".
 */
function gsecStartDate(row: ItmsGsecRow): Date | undefined {
  return (
    parseIsoDate(row.tradeDate ?? row.trade_date) ??
    parseIsoDate(row.valueDate ?? row.value_date)
  );
}

/** Approved GSec buy holdings with remaining face on the as-at date. */
export function filterLiveGsecs(rows: ItmsGsecRow[], asAtDate: string): ItmsGsecRow[] {
  const asAt = requireAsAt(asAtDate);

  return rows.filter((row) => {
    if (isCancelledStatus(row.status ?? row.approvalStatus)) return false;

    const dealType = String(row.transaction_type ?? row.transactionType ?? "")
      .trim()
      .toLowerCase();
    if (dealType && dealType !== "buy") return false;

    const startDate = gsecStartDate(row);
    const maturityDate = parseIsoDate(row.maturityDate ?? row.maturity_date);
    if (!isLiveOnAsAt(startDate, maturityDate, asAt)) return false;

    const amount = firstPositiveAmount(
      row.holdingAmount,
      row.holding_amount,
      row.availableBalance,
      row.available_balance,
      row.remainingFaceValue,
      row.remaining_face_value,
      row.faceValue,
      row.face_value,
    );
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

/** Same holdings list as the ITMS GSec report screen, including remaining face. */
async function fetchGsecReportHoldings(
  config: ItmsConfig,
  token: string,
  asAtDate: string,
): Promise<ItmsGsecRow[]> {
  const url = new URL(`${config.baseUrl}/reports/gsec`);
  url.searchParams.set("asAtDate", asAtDate);

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await readJson<unknown>(res);
  return unwrapDataArray<ItmsGsecRow>(body).map(normalizeGsecHoldingRow);
}

async function fetchRecentGsecs(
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
  return unwrapDataArray<ItmsGsecRow>(body).map(normalizeGsecHoldingRow);
}

async function fetchGsecs(
  config: ItmsConfig,
  token: string,
  asAtDate: string,
): Promise<ItmsGsecRow[]> {
  try {
    const holdings = await fetchGsecReportHoldings(config, token, asAtDate);
    try {
      const blotter = await fetchRecentGsecs(config, token, asAtDate);
      return mergeGsecBlotterDetails(holdings, blotter);
    } catch (err) {
      console.warn(`[ITMS] GSec blotter details unavailable: ${errorText(err)}`);
      return holdings;
    }
  } catch (err) {
    console.warn(`[ITMS] GSec holdings report unavailable: ${errorText(err)}`);
    return fetchRecentGsecs(config, token, asAtDate);
  }
}

/** ITMS stores missing values on GSec deals as the literal string "NULL". */
function cleanText(value: string | null | undefined): string | undefined {
  const text = String(value ?? "").trim();
  return text && text.toUpperCase() !== "NULL" ? text : undefined;
}

/** ISIN master coupon rates (percent points) keyed by ISIN number. */
async function fetchIsinCoupons(
  config: ItmsConfig,
  token: string,
): Promise<Map<string, number>> {
  const res = await fetch(`${config.baseUrl}/isin-master`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const rows = unwrapDataArray<{ isin_number?: string | null; coupon_rate?: number | string | null }>(
    await readJson<unknown>(res),
  );
  const coupons = new Map<string, number>();
  for (const row of rows) {
    const isin = cleanText(row.isin_number);
    const coupon = Number(row.coupon_rate);
    if (isin && row.coupon_rate != null && Number.isFinite(coupon)) {
      coupons.set(isin.toUpperCase(), coupon);
    }
  }
  return coupons;
}

/** Fill each GSec row's coupon from the ISIN master, looked up by ISIN number. */
export function applyIsinCoupons(
  rows: ItmsGsecRow[],
  coupons: Map<string, number>,
): ItmsGsecRow[] {
  return rows.map((row) => {
    const isin = cleanText(row.isin_number) ?? cleanText(row.isinNumber) ?? cleanText(row.isin);
    const coupon = isin ? coupons.get(isin.toUpperCase()) : undefined;
    return coupon === undefined ? row : { ...row, isin_coupon_rate: coupon };
  });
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

  // The FD report does not return account_number. Letters need the request column.
  try {
    const requests = await fetchApprovedRequests(config, token);
    rows = attachFdAccountNumbers(rows, requests);
  } catch (err) {
    console.warn(`[ITMS] FD account numbers unavailable: ${errorText(err)}`);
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
    fetchGsecs(config, token, asAtDate)
      .then(async (rows) => {
        const coupons = await fetchIsinCoupons(config, token).catch((err) => {
          console.warn(`[ITMS] ISIN master coupons unavailable: ${errorText(err)}`);
          return new Map<string, number>();
        });
        return applyIsinCoupons(rows, coupons);
      })
      .then(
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

  const repos = repoResult.ok ? filterLiveRepos(repoResult.rows, asAtDate) : [];
  const debentures = debentureResult.ok ? filterLiveDebentures(debentureResult.rows, asAtDate) : [];
  const gsecs = gsecResult.ok ? filterLiveGsecs(gsecResult.rows, asAtDate) : [];

  if (gsecResult.ok && gsecResult.rows.length > 0 && gsecs.length === 0) {
    warnings.push(
      `GSec: ITMS returned ${gsecResult.rows.length} row(s) but none were live on ${asAtDate} after date/amount filters.`,
    );
  }

  if (warnings.length > 0) {
    console.warn(`[ITMS] Optional product fetch issues: ${warnings.join("; ")}`);
  }

  return {
    fixedDeposits,
    repos,
    debentures,
    gsecs,
  };
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Report currency. Savings accounts in any other currency are left out of the balance. */
const REPORT_CURRENCY = "LKR";

/**
 * Balance of one savings account on the as-at date: `balance_after` of the last entry
 * dated on or before it. With no such entry the opening balance applies (ITMS gives the
 * opening balance no date, so it counts for every as-at date).
 */
export function savingsBalanceStatus(
  account: ItmsSavingsAccountRow,
  entries: ItmsSavingsEntryRow[],
  asAtDate: string,
): { balance: number; recorded: boolean } {
  const asAt = requireAsAt(asAtDate);
  let last: { date: Date; id: number; balance: number } | undefined;
  for (const entry of entries) {
    const date = parseIsoDate(entry.entry_date);
    const balance = Number(entry.balance_after);
    if (!date || date > asAt || !Number.isFinite(balance)) continue;
    if (!last || date > last.date || (date.getTime() === last.date.getTime() && entry.id > last.id)) {
      last = { date, id: entry.id, balance };
    }
  }
  if (last) return { balance: last.balance, recorded: true };

  const opening = Number(account.opening_balance ?? 0);
  if (!Number.isFinite(opening) || opening === 0) return { balance: 0, recorded: false };
  return { balance: opening, recorded: true };
}

export function savingsBalanceAsAt(
  account: ItmsSavingsAccountRow,
  entries: ItmsSavingsEntryRow[],
  asAtDate: string,
): number {
  return savingsBalanceStatus(account, entries, asAtDate).balance;
}

/** Current accounts stored in the ITMS savings register are not part of the savings balance. */
export function isCurrentBankAccount(account: Pick<ItmsSavingsAccountRow, "account_name" | "account_number">): boolean {
  const number = String(account.account_number ?? "").replace(/\s/g, "");
  const name = String(account.account_name ?? "");
  return number === "101045423272" || /current/i.test(name);
}

/** Total savings balance across all LKR accounts on the as-at date, from the ITMS savings register. */
export async function fetchSavingsBalance(
  asAtDate: string,
  config: ItmsConfig = loadItmsConfig(),
  accessToken?: string,
): Promise<number> {
  requireAsAt(asAtDate);
  const token = await resolveItmsToken(accessToken, config);
  const headers = { Authorization: `Bearer ${token}` };

  const accounts = unwrapDataArray<ItmsSavingsAccountRow>(
    await readJson<unknown>(await fetch(`${config.baseUrl}/savings-accounts`, { headers })),
  );

  const included = accounts.filter((a) => {
    if (isCurrentBankAccount(a)) return false;
    const currency = String(a.currency ?? REPORT_CURRENCY).trim().toUpperCase();
    if (currency === REPORT_CURRENCY) return true;
    console.warn(
      `[ITMS] Savings account "${a.account_name ?? a.id}" is in ${currency}; excluded from the savings balance.`,
    );
    return false;
  });

  const balances = await Promise.all(
    included.map(async (account) => {
      const body = await readJson<{ entries?: ItmsSavingsEntryRow[] }>(
        await fetch(`${config.baseUrl}/savings-accounts/${account.id}/entries`, { headers }),
      );
      return savingsBalanceAsAt(account, Array.isArray(body.entries) ? body.entries : [], asAtDate);
    }),
  );
  return balances.reduce((total, b) => total + b, 0);
}

/** LKR savings accounts with the balance on the as-at date, for the DFCC account letter. */
export async function fetchSavingsAccountBalances(
  asAtDate: string,
  config: ItmsConfig = loadItmsConfig(),
  accessToken?: string,
): Promise<ItmsSavingsAccountBalance[]> {
  requireAsAt(asAtDate);
  const token = await resolveItmsToken(accessToken, config);
  const headers = { Authorization: `Bearer ${token}` };

  const accounts = unwrapDataArray<ItmsSavingsAccountRow>(
    await readJson<unknown>(await fetch(`${config.baseUrl}/savings-accounts`, { headers })),
  );

  const included = accounts.filter((account) => {
    const currency = String(account.currency ?? REPORT_CURRENCY).trim().toUpperCase();
    return currency === REPORT_CURRENCY;
  });

  return Promise.all(
    included.map(async (account) => {
      const body = await readJson<{ entries?: ItmsSavingsEntryRow[] }>(
        await fetch(`${config.baseUrl}/savings-accounts/${account.id}/entries`, { headers }),
      );
      const status = savingsBalanceStatus(
        account,
        Array.isArray(body.entries) ? body.entries : [],
        asAtDate,
      );
      return {
        accountType: String(account.account_name ?? "").trim() || "Savings",
        accountNumber: String(account.account_number ?? "").trim(),
        bankName: String(account.bank_name ?? "").trim(),
        balance: status.balance,
        balanceRecorded: status.recorded,
      };
    }),
  );
}

export interface ItmsMemberLoanEntry {
  loan_date?: string | Date | null;
  loan_amount?: number | string | null;
  figure_type?: string | null;
}

/** Member loan balance entries, including whether each one is a Committee Meeting Figure. */
export async function fetchMemberLoanEntries(
  config: ItmsConfig = loadItmsConfig(),
  accessToken?: string,
): Promise<ItmsMemberLoanEntry[]> {
  const token = await resolveItmsToken(accessToken, config);
  return unwrapDataArray<ItmsMemberLoanEntry>(
    await readJson<unknown>(
      await fetch(`${config.baseUrl}/member-loans`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ),
  );
}

/** Loans to members outstanding on the as-at date, from the ITMS member loan register. */
export async function fetchLoansToMembers(
  asAtDate: string,
  config: ItmsConfig = loadItmsConfig(),
  accessToken?: string,
): Promise<number> {
  requireAsAt(asAtDate);
  const token = await resolveItmsToken(accessToken, config);
  const url = new URL(`${config.baseUrl}/member-loans/outstanding`);
  url.searchParams.set("asAtDate", asAtDate);

  const body = await readJson<{ outstanding?: { total_outstanding?: number | string | null } | null }>(
    await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } }),
  );
  const total = Number(body.outstanding?.total_outstanding);
  if (!Number.isFinite(total)) {
    throw new ItmsClientError("ITMS member loans response had no outstanding total.");
  }
  return total;
}

/** Savings account balance and loans to members from ITMS. Either failing fails the report. */
export async function fetchItmsBalances(
  asAtDate: string,
  config: ItmsConfig = loadItmsConfig(),
  accessToken?: string,
): Promise<ItmsBalances> {
  const token = await resolveItmsToken(accessToken, config);
  const [savings, loans] = await Promise.all([
    fetchSavingsBalance(asAtDate, config, token).catch((err) => {
      throw new ItmsClientError(`Savings account balance from ITMS: ${errorText(err)}`);
    }),
    fetchLoansToMembers(asAtDate, config, token).catch((err) => {
      throw new ItmsClientError(`Loans to members from ITMS: ${errorText(err)}`);
    }),
  ]);
  return { savings, loans };
}

export interface ItmsIssuerRow {
  id?: number;
  issuer_id?: string | null;
  company_name?: string | null;
  short_name?: string | null;
  long_name?: string | null;
  rating_agency?: string | null;
  credit_rating?: string | null;
  rating_outlook?: string | null;
  rating_date?: string | Date | null;
  rating_notch_rank?: number | string | null;
}

export interface ItmsIssuerRating {
  rating: string;
  /** 1 is the highest rating (AAA). Used to order ratings in lists. */
  notchRank?: number;
  agency?: string;
  outlook?: string;
  ratingDate?: string;
}

/**
 * Current credit rating per institution from the ITMS Issuer Master, keyed by the report's
 * canonical institution name. Issuers sharing a canonical name (e.g. "HNB" and
 * "HNB SUSTAINABLE BOND") resolve to the bank itself over a bond programme, then to the
 * most recently rated one. Unrated issuers are skipped.
 */
export function issuerRatingsByInstitution(rows: ItmsIssuerRow[]): Map<string, ItmsIssuerRating> {
  const result = new Map<string, ItmsIssuerRating & { sort: string }>();
  for (const row of rows) {
    const rating = cleanText(row.credit_rating);
    if (!rating) continue;
    const date = row.rating_date ? String(row.rating_date).slice(0, 10) : "";
    // Bond programmes (e.g. "HNB SUSTAINABLE BOND") rank below the institution's own entry.
    const sort = `${/bond/i.test(`${row.issuer_id ?? ""} ${row.short_name ?? ""}`) ? 0 : 1}${date}`;
    const names = [row.short_name, row.company_name, row.long_name, row.issuer_id?.replace(/\s+FD$/i, "")];
    const keys = new Set(
      names.map((n) => cleanText(n)).filter((n): n is string => !!n).map((n) => institutionName(n)),
    );
    for (const key of keys) {
      const existing = result.get(key);
      if (existing && existing.sort >= sort) continue;
      result.set(key, {
        rating,
        notchRank: Number.isFinite(Number(row.rating_notch_rank)) && row.rating_notch_rank != null ? Number(row.rating_notch_rank) : undefined,
        agency: cleanText(row.rating_agency),
        outlook: cleanText(row.rating_outlook),
        ratingDate: date || undefined,
        sort,
      });
    }
  }
  return result;
}

/** Fetch institution credit ratings from the ITMS Issuer Master. */
export async function fetchIssuerRatings(
  config: ItmsConfig = loadItmsConfig(),
  accessToken?: string,
): Promise<Map<string, ItmsIssuerRating>> {
  const token = await resolveItmsToken(accessToken, config);
  const res = await fetch(`${config.baseUrl}/issuer-master`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return issuerRatingsByInstitution(unwrapDataArray<ItmsIssuerRow>(await readJson<unknown>(res)));
}

/**
 * ITMS keeps one rating per issuer, so a period shows it only once its rating date has been
 * reached. A rating with no date is assumed to apply. No period selected gives a blank.
 */
export function issuerRatingForPeriod(
  rating: ItmsIssuerRating,
  period: Date | undefined,
): string {
  if (!period) return "";
  const ratedOn = parseIsoDate(rating.ratingDate);
  return !ratedOn || ratedOn <= period ? rating.rating : "";
}

/**
 * Latest savings balance and total member loans, with no as-at date: the sum of every LKR
 * account's current balance and of every loan on the ITMS member loan register.
 */
export async function fetchLatestItmsBalances(
  config: ItmsConfig = loadItmsConfig(),
  accessToken?: string,
): Promise<ItmsBalances> {
  const token = await resolveItmsToken(accessToken, config);
  const headers = { Authorization: `Bearer ${token}` };
  const [accounts, loans] = await Promise.all([
    readJson<unknown>(await fetch(`${config.baseUrl}/savings-accounts`, { headers })),
    readJson<unknown>(await fetch(`${config.baseUrl}/member-loans`, { headers })),
  ]);
  const savings = unwrapDataArray<ItmsSavingsAccountRow>(accounts)
    .filter(
      (a) =>
        !isCurrentBankAccount(a) &&
        String(a.currency ?? REPORT_CURRENCY).trim().toUpperCase() === REPORT_CURRENCY,
    )
    .reduce((total, a) => total + (Number(a.current_balance) || 0), 0);
  const loansTotal = unwrapDataArray<{ loan_amount?: number | string | null }>(loans).reduce(
    (total, l) => total + (Number(l.loan_amount) || 0),
    0,
  );
  return { savings, loans: loansTotal };
}

/** All counterparties in the ITMS counterparty catalog (corporate, individual and joint). */
export async function fetchItmsCounterparties(
  config: ItmsConfig = loadItmsConfig(),
  accessToken?: string,
): Promise<ItmsCounterparty[]> {
  const token = await resolveItmsToken(accessToken, config);
  return fetchCounterpartyCatalog(config, token);
}

/** Every issuer in the ITMS Issuer Master (not only rated ones). */
export async function fetchItmsIssuers(
  config: ItmsConfig = loadItmsConfig(),
  accessToken?: string,
): Promise<ItmsIssuerRow[]> {
  const token = await resolveItmsToken(accessToken, config);
  const res = await fetch(`${config.baseUrl}/issuer-master`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return unwrapDataArray<ItmsIssuerRow>(await readJson<unknown>(res));
}
