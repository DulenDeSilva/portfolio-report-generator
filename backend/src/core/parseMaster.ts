import ExcelJS from "exceljs";
import { asDate, asNumber, asString } from "./cells.js";
import { money } from "./money.js";
import {
  type BlockSubtotal,
  type ComparisonPeriod,
  type CouponRule,
  type Holding,
  type MasterPortfolio,
  type PortfolioSummary,
  SECTION_LABELS,
  type SectionKind,
  type SectionSummary,
} from "./types.js";

const DEFAULT_SHEET = "Schedule - B";

/** Positional order of sections in the master sheet. */
const SECTION_ORDER: SectionKind[] = [
  "FIXED_DEPOSITS",
  "REPOS",
  "DEBENTURES",
  "TREASURY_BONDS",
];

function matchSectionTotal(label: string): SectionKind | null {
  const s = label.toLowerCase();
  if (/total\s+fixed\s+deposits/.test(s)) return "FIXED_DEPOSITS";
  if (/total\s+repos/.test(s)) return "REPOS";
  if (/total\s+debentures/.test(s)) return "DEBENTURES";
  if (/total\s+treasury\s+bond/.test(s)) return "TREASURY_BONDS";
  return null;
}

function isHeaderRow(a: string, b: string): boolean {
  const A = a.toUpperCase();
  const B = b.toUpperCase();
  return A === "FILE" || A === "NO" || B === "NAME OF" || B === "INSTITUTION";
}

export interface ParseOptions {
  sheetName?: string;
}

export async function parseMasterFile(
  path: string,
  options: ParseOptions = {},
): Promise<MasterPortfolio> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  return parseMasterWorkbook(wb, options);
}

export function parseMasterWorkbook(
  wb: ExcelJS.Workbook,
  options: ParseOptions = {},
): MasterPortfolio {
  const sheetName = options.sheetName ?? DEFAULT_SHEET;
  let ws = wb.getWorksheet(sheetName);
  if (!ws) {
    // Fallback: first worksheet that isn't the stale "Sheet1" snapshot.
    ws = wb.worksheets.find((w) => w.name.trim() !== "Sheet1") ?? wb.worksheets[0];
  }
  if (!ws) throw new Error(`No worksheet found in workbook (looked for "${sheetName}").`);
  return parseScheduleB(ws);
}

export function parseScheduleB(ws: ExcelJS.Worksheet): MasterPortfolio {
  const holdings: Holding[] = [];
  const sections: SectionSummary[] = [];
  const blockSubtotals: BlockSubtotal[] = [];
  const summary: PortfolioSummary = { comparisons: [] };
  const couponRules: CouponRule[] = [];

  // Comparison columns: U (21) = prior month, X (24) = prior year; labels in
  // V (22) and Y (25), found on the "Total Investments" row.
  const priorMonth: ComparisonPeriod = { label: "" };
  const priorYear: ComparisonPeriod = { label: "" };

  let entity = "";
  let asAtLabel = "";

  let sectionIdx = 0;
  let pendingHoldings: Holding[] = [];
  let pendingSubtotals: BlockSubtotal[] = [];

  let inCouponNote = false;

  const lastRow = ws.rowCount;
  for (let r = 1; r <= lastRow; r++) {
    const row = ws.getRow(r);
    const a = asString(row.getCell(1).value); // A FILE NO
    const b = asString(row.getCell(2).value); // B NAME OF INSTITUTION
    const c = asString(row.getCell(3).value); // C TYPE OF INVESTMENT
    const d = asString(row.getCell(4).value); // D ACCOUNT NO. / ISIN NO.
    const eNum = asNumber(row.getCell(5).value); // E AMOUNT (Rs)
    const fNum = asNumber(row.getCell(6).value); // F TOTAL (Rs)
    const g = asString(row.getCell(7).value); // G ISIN No.
    const hNum = asNumber(row.getCell(8).value); // H INT. RATE (%)
    const i = asString(row.getCell(9).value); // I PERIOD
    const jNum = asNumber(row.getCell(10).value); // J COUPON RATE (%)
    const kDate = asDate(row.getCell(11).value); // K START DATE
    const lDate = asDate(row.getCell(12).value); // L MATURITY DATE
    const aNum = asNumber(row.getCell(1).value);

    // Title block (top of sheet).
    if (r <= 6) {
      if (r === 2 && a) entity = a;
      if (r === 3 && a) {
        const dash = a.indexOf("-");
        asAtLabel = dash >= 0 ? a.slice(dash + 1).trim() : a.trim();
      }
      continue;
    }

    // Coupon-rate note capture (near the bottom).
    if (/coupon\s+rates?\s+will\s+be/i.test(c) || /coupon\s+rates?\s+will\s+be/i.test(b)) {
      inCouponNote = true;
      continue;
    }
    if (inCouponNote) {
      const m = c.match(/(.+?)\s+to\s+(.+)/i);
      if (m && fNum !== undefined) {
        couponRules.push({ fromText: m[1].trim(), toText: m[2].trim(), rate: fNum });
        continue;
      }
    }

    // Repeated column headers.
    if (isHeaderRow(a, b)) continue;

    // Section total row, e.g. "Total Fixed Deposits".
    const secKind = matchSectionTotal(b);
    if (secKind) {
      finalizeSection(secKind, fNum, r);
      continue;
    }

    // Comparison columns on summary rows.
    const uNum = asNumber(row.getCell(21).value); // U prior-month value
    const xNum = asNumber(row.getCell(24).value); // X prior-year value

    // Bottom summary rows.
    if (/total\s+investments/i.test(b)) {
      summary.totalInvestments = money(fNum);
      // Period labels live on this row (cols V and Y).
      priorMonth.label = asString(row.getCell(22).value);
      priorYear.label = asString(row.getCell(25).value);
      if (uNum !== undefined) priorMonth.totalInvestments = money(uNum);
      if (xNum !== undefined) priorYear.totalInvestments = money(xNum);
      continue;
    }
    if (/sub\s*total/i.test(a) || /sub\s*total/i.test(b)) {
      summary.subTotal = money(fNum);
      continue;
    }
    if (/savings\s+a\/c/i.test(b)) {
      summary.savings = money(fNum);
      if (uNum !== undefined) priorMonth.savings = money(uNum);
      if (xNum !== undefined) priorYear.savings = money(xNum);
      continue;
    }
    if (/loans\s+to\s+members/i.test(b)) {
      summary.loans = money(fNum);
      if (uNum !== undefined) priorMonth.loans = money(uNum);
      if (xNum !== undefined) priorYear.loans = money(xNum);
      continue;
    }
    if (/total\s+portfolio/i.test(a) || /total\s+portfolio/i.test(b)) {
      summary.totalPortfolio = money(fNum);
      if (uNum !== undefined) priorMonth.totalPortfolio = money(uNum);
      if (xNum !== undefined) priorYear.totalPortfolio = money(xNum);
      continue;
    }

    // Data holding row: needs a file no and a per-holding amount in col E.
    if (aNum !== undefined && c !== "" && eNum !== undefined) {
      pendingHoldings.push({
        fileNo: String(aNum),
        institution: b.replace(/\s+/g, " ").trim(),
        type: c,
        accountOrIsin: d || undefined,
        amount: money(eNum),
        isin: g || undefined,
        interestRate: hNum,
        period: i || undefined,
        couponRate: jNum,
        startDate: kDate,
        maturityDate: lDate,
        section: SECTION_ORDER[Math.min(sectionIdx, SECTION_ORDER.length - 1)],
        sourceRow: r,
      });
      continue;
    }

    // Standalone institution subtotal row (only col F populated).
    if (fNum !== undefined && a === "" && c === "") {
      pendingSubtotals.push({
        section: SECTION_ORDER[Math.min(sectionIdx, SECTION_ORDER.length - 1)],
        declared: money(fNum),
        sourceRow: r,
      });
      continue;
    }
    // Everything else (blank rows, stray notes) is ignored.
  }

  for (const cmp of [priorMonth, priorYear]) {
    if (cmp.label) {
      cmp.date = parseDottedDate(cmp.label);
      summary.comparisons.push(cmp);
    }
  }

  return {
    entity,
    asAtLabel,
    asAtDate: parseAsAtDate(asAtLabel),
    sheetName: ws.name,
    holdings,
    sections,
    blockSubtotals,
    summary,
    couponRules,
  };

  function finalizeSection(kind: SectionKind, declared: number | undefined, sourceRow: number): void {
    const stamped = pendingHoldings.map((h) => ({ ...h, section: kind }));
    let computed = money(0);
    for (const h of stamped) computed = computed.plus(h.amount);
    sections.push({
      kind,
      label: SECTION_LABELS[kind],
      declaredTotal: money(declared),
      computedTotal: computed,
      holdings: stamped,
      sourceRow,
    });
    holdings.push(...stamped);
    for (const sub of pendingSubtotals) blockSubtotals.push({ ...sub, section: kind });
    pendingHoldings = [];
    pendingSubtotals = [];
    sectionIdx += 1;
  }
}

/** Parse a label like "as at 31.12.2025" or "31.12.2025" into a UTC date. */
function parseDottedDate(label: string): Date | undefined {
  const m = label.match(/(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})/);
  if (!m) return undefined;
  return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
}

function parseAsAtDate(label: string): Date | undefined {
  // e.g. "28th February 2026"
  const m = label.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})/);
  if (!m) return undefined;
  const day = Number(m[1]);
  const monthName = m[2].toLowerCase();
  const year = Number(m[3]);
  const months = [
    "january", "february", "march", "april", "may", "june",
    "july", "august", "september", "october", "november", "december",
  ];
  const month = months.findIndex((mm) => mm.startsWith(monthName.slice(0, 3)));
  if (month < 0) return undefined;
  return new Date(Date.UTC(year, month, day));
}
