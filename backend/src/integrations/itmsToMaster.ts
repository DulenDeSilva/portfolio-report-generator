import { money, sum } from "../core/money.js";
import type { Holding, MasterPortfolio, SectionKind, SectionSummary } from "../core/types.js";
import { SECTION_LABELS } from "../core/types.js";
import { institutionName } from "../reports/shared/institutions.js";
import type {
  ItmsDebentureRow,
  ItmsFixedDepositRow,
  ItmsGsecRow,
  ItmsPortfolioHoldings,
  ItmsRepoRow,
} from "./itmsClient.js";
import { fdAccountNumber, firstPositiveAmount, parseIsoDate } from "./itmsClient.js";

function formatAsAtLabel(asAtDate: string): string {
  const d = parseIsoDate(asAtDate);
  if (!d) return asAtDate;
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}.${month}.${year}`;
}

function formatPeriod(
  days: number | null | undefined,
  start?: Date,
  end?: Date,
): string | undefined {
  if (days != null && Number.isFinite(days)) {
    if (days >= 360) {
      const years = Math.round(days / 365);
      return years === 1 ? "1 Year" : `${years} Years`;
    }
    if (days >= 30) {
      const months = Math.round(days / 30);
      return months === 1 ? "1 Month" : `${months} Months`;
    }
    return `${days} Days`;
  }
  if (start && end) {
    const diff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    return formatPeriod(diff);
  }
  return undefined;
}

function formatTenorLabel(tenor: string | number | null | undefined): string | undefined {
  if (tenor == null || tenor === "") return undefined;
  if (typeof tenor === "number" && Number.isFinite(tenor)) {
    return formatPeriod(tenor);
  }
  const raw = String(tenor).trim();
  if (!raw) return undefined;
  if (/year|month|day/i.test(raw)) return raw;
  const n = Number(raw);
  if (Number.isFinite(n)) return formatPeriod(n);
  return raw;
}

/** ITMS stores missing text as "" or the literal "NULL". */
function cleanLabel(value: string | null | undefined): string | undefined {
  const text = String(value ?? "").trim();
  return text && text.toUpperCase() !== "NULL" ? text : undefined;
}

function toNumber(value: number | string | null | undefined): number | undefined {
  if (value == null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Institution for Schedule C5 comes from ITMS Portfolio column
 * (e.g. "National Development Bank FD" → "National Development Bank").
 * Counterparty is only a fallback when portfolio is missing.
 */
export function institutionFromPortfolioLabel(portfolio: string): string {
  return portfolio
    .replace(/\s+FD\s*$/i, "")
    .replace(/\s+Fixed\s+Deposit\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function rowInstitution(row: ItmsFixedDepositRow): string {
  const portfolio = row.portfolio_name?.trim() || row.portfolio?.trim() || "";
  if (portfolio) {
    return institutionName(institutionFromPortfolioLabel(portfolio));
  }

  const raw =
    row.counterparty_name?.trim() ||
    row.counterparty_long_name?.trim() ||
    "Unknown";
  return institutionName(raw);
}

function fdToHolding(row: ItmsFixedDepositRow, index: number): Holding {
  const startDate = parseIsoDate(row.value_date);
  const maturityDate = parseIsoDate(row.maturity_date);
  const amount = money(row.requested_amount ?? 0);
  const rate = toNumber(row.target_yield);

  return {
    fileNo: String(row.file_number ?? row.request_no ?? "").trim(),
    institution: rowInstitution(row),
    type: "FD",
    accountOrIsin: fdAccountNumber(row) || undefined,
    amount,
    interestRate: rate,
    period: formatPeriod(row.period_days, startDate, maturityDate),
    startDate,
    maturityDate,
    portfolio: cleanLabel(row.portfolio_name ?? row.portfolio),
    section: "FIXED_DEPOSITS",
    sourceRow: index + 1,
  };
}

function repoToHolding(row: ItmsRepoRow, index: number): Holding {
  const startDate = parseIsoDate(row.valueDate ?? row.value_date);
  const maturityDate = parseIsoDate(row.maturityDate ?? row.maturity_date);
  const amount = money(row.principalAmount ?? row.principal_amount ?? 0);
  const rate = toNumber(row.interestRate ?? row.rate);
  const institution = institutionName(
    row.counterpartyName?.trim() ||
      row.counterparty_name?.trim() ||
      row.counterparty_long_name?.trim() ||
      "Unknown",
  );

  // Board file numbers are not persisted on ITMS repo deals yet — leave blank.
  return {
    fileNo: "",
    institution,
    type: "Repo",
    amount,
    interestRate: rate,
    period: formatTenorLabel(row.tenor) ?? formatPeriod(undefined, startDate, maturityDate),
    startDate,
    maturityDate,
    section: "REPOS",
    sourceRow: index + 1,
  };
}

function debentureInvestmentType(row: ItmsDebentureRow): string {
  const raw = `${row.debentureType ?? ""} ${row.instrumentType ?? ""} ${row.issuerName ?? ""} ${row.issuer ?? ""}`;
  const s = raw.toLowerCase();
  if (/gss\+/.test(s) || /gss\s*plus/.test(s)) return "GSS+ Bond";
  if (/blue\s*bond/.test(s)) return "Blue Bond";
  if (/sustainable/.test(s)) return "Sustainable Bond";
  if (/green\s*bond/.test(s)) return "Green Bond";
  return "Debenture";
}

function debentureInstitution(row: ItmsDebentureRow): string {
  const raw = row.issuerName?.trim() || row.issuer?.trim() || "Unknown";
  // Strip product suffixes so institution column matches board naming.
  const cleaned = raw
    .replace(/\s*gss\+?\s*bond\s*$/i, "")
    .replace(/\s*blue\s*bond\s*$/i, "")
    .replace(/\s*sustainable\s*bond\s*$/i, "")
    .replace(/\s*green\s*bond\s*$/i, "")
    .replace(/\s*debenture\s*$/i, "")
    .trim();
  return institutionName(cleaned || raw);
}

function debentureToHolding(row: ItmsDebentureRow, index: number): Holding {
  const startDate = parseIsoDate(row.valueDate ?? row.investmentDate);
  const maturityDate = parseIsoDate(row.maturityDate);
  const amount = money(
    firstPositiveAmount(row.investedAmount, row.requestedAmount, row.faceValue),
  );
  const rate = toNumber(row.couponRate ?? row.targetYield);

  return {
    fileNo: String(row.fileNumber ?? "").trim(),
    institution: debentureInstitution(row),
    type: debentureInvestmentType(row),
    amount,
    interestRate: rate,
    period: formatTenorLabel(row.period ?? row.tenor) ?? formatPeriod(undefined, startDate, maturityDate),
    startDate,
    maturityDate,
    section: "DEBENTURES",
    sourceRow: index + 1,
  };
}

/**
 * Board file number from the ITMS `gsec.file_number` column. Blank when not filled in:
 * ITMS stores missing values as "" or the text "NULL", and the deal number is not a file number.
 */
function gsecFileNo(row: ItmsGsecRow): string {
  const found = [row.fileNumber, row.file_number]
    .map((v) => String(v ?? "").trim())
    .find((v) => v !== "" && v.toUpperCase() !== "NULL");
  return found ?? "";
}

function gsecToHolding(row: ItmsGsecRow, index: number): Holding {
  // Start date is the deal's trade date; the value date is only a fallback when it is missing.
  const startDate =
    parseIsoDate(row.tradeDate ?? row.trade_date) ?? parseIsoDate(row.valueDate ?? row.value_date);
  const maturityDate = parseIsoDate(row.maturityDate ?? row.maturity_date);
  const amount = money(
    firstPositiveAmount(
      row.holdingAmount,
      row.holding_amount,
      row.availableBalance,
      row.available_balance,
      row.remainingFaceValue,
      row.remaining_face_value,
      row.faceValue,
      row.face_value,
    ),
  );
  // Deal rows hold "NULL" text for missing values; the ISIN master coupon is the fallback.
  const coupon = [row.couponRate, row.coupon_rate, row.isin_coupon_rate]
    .map(toNumber)
    .find((v) => v !== undefined);
  const yieldRate = toNumber(row.yield ?? row.yieldRate ?? row.yield_rate);
  const institution = institutionName(
    row.counterpartyName?.trim() ||
      row.counterparty_name?.trim() ||
      row.counterparty?.trim() ||
      "Unknown",
  );
  const isin = [row.isin_number, row.isinNumber, row.isin]
    .map((v) => v?.trim())
    .find((v) => v && v.toUpperCase() !== "NULL");

  return {
    fileNo: gsecFileNo(row),
    institution,
    type: "T/Bond",
    amount,
    isin,
    accountOrIsin: isin,
    // Board portfolio: INT. RATE is the deal yield; COUPON RATE is the bond coupon.
    interestRate: yieldRate,
    couponRate: coupon,
    period: formatPeriod(undefined, startDate, maturityDate),
    startDate,
    maturityDate,
    portfolio: cleanLabel(row.portfolio),
    section: "TREASURY_BONDS",
    sourceRow: index + 1,
  };
}

function buildSection(kind: SectionKind, holdings: Holding[]): SectionSummary | null {
  if (holdings.length === 0) return null;
  const computedTotal = sum(holdings.map((h) => h.amount));
  return {
    kind,
    label: SECTION_LABELS[kind],
    declaredTotal: computedTotal,
    computedTotal,
    holdings,
    sourceRow: 0,
  };
}

function assembleMaster(
  holdings: Holding[],
  sections: SectionSummary[],
  options: {
    asAtDate: string;
    entityName: string;
    sheetName: string;
    savings?: number;
    loans?: number;
  },
): MasterPortfolio {
  const totalInvestments = sum(sections.map((s) => s.computedTotal));
  const savings = options.savings != null ? money(options.savings) : undefined;
  const loans = options.loans != null ? money(options.loans) : undefined;
  const subTotal = savings !== undefined ? totalInvestments.plus(savings) : undefined;
  const totalPortfolio =
    subTotal !== undefined && loans !== undefined ? subTotal.plus(loans) : undefined;

  return {
    entity: options.entityName,
    asAtLabel: formatAsAtLabel(options.asAtDate),
    asAtDate: parseIsoDate(options.asAtDate),
    sheetName: options.sheetName,
    holdings,
    sections,
    blockSubtotals: [],
    summary: {
      totalInvestments,
      savings,
      loans,
      subTotal,
      totalPortfolio,
      comparisons: [],
    },
    couponRules: [],
  };
}

/** Map ITMS approved FD rows into the report-generator domain model. */
export function buildMasterFromItmsFixedDeposits(
  rows: ItmsFixedDepositRow[],
  options: { asAtDate: string; entityName: string; savings?: number; loans?: number },
): MasterPortfolio {
  const holdings = rows.map((row, index) => fdToHolding(row, index));
  const sections = [buildSection("FIXED_DEPOSITS", holdings)].filter(
    (s): s is SectionSummary => s != null,
  );

  return assembleMaster(holdings, sections, {
    ...options,
    sheetName: "ITMS Fixed Deposits",
  });
}

/** Map multi-product ITMS holdings into the report-generator domain model. */
export function buildMasterFromItmsHoldings(
  holdings: ItmsPortfolioHoldings,
  options: { asAtDate: string; entityName: string; savings?: number; loans?: number },
): MasterPortfolio {
  const fds = holdings.fixedDeposits.map((row, i) => fdToHolding(row, i));
  const repos = holdings.repos.map((row, i) => repoToHolding(row, i));
  const debentures = holdings.debentures.map((row, i) => debentureToHolding(row, i));
  const gsecs = holdings.gsecs.map((row, i) => gsecToHolding(row, i));

  const allHoldings = [...fds, ...repos, ...debentures, ...gsecs];
  const sections = [
    buildSection("FIXED_DEPOSITS", fds),
    buildSection("REPOS", repos),
    buildSection("DEBENTURES", debentures),
    buildSection("TREASURY_BONDS", gsecs),
  ].filter((s): s is SectionSummary => s != null);

  return assembleMaster(allHoldings, sections, {
    ...options,
    sheetName: "ITMS Portfolio",
  });
}
