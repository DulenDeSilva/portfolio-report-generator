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
  if (/total\s+repos?/.test(s)) return "REPOS";
  if (/total\s+debentures/.test(s)) return "DEBENTURES";
  if (/total\s+treasury\s+bond/.test(s)) return "TREASURY_BONDS";
  return null;
}

function isHeaderRow(a: string, b: string): boolean {
  const A = a.toUpperCase();
  const B = b.toUpperCase();
  return A === "FILE" || A === "NO" || B === "NAME OF" || B === "INSTITUTION";
}

/** Column indices (1-based) for the master data table. */
interface ColumnMap {
  fileNo: number;
  institution: number;
  type: number;
  accountIsin: number;
  amount: number;
  total: number;
  isin: number;
  intRate: number;
  period: number;
  couponRate: number;
  startDate: number;
  maturityDate: number;
}

const DEFAULT_COLUMNS: ColumnMap = {
  fileNo: 1,
  institution: 2,
  type: 3,
  accountIsin: 4,
  amount: 5,
  total: 6,
  isin: 7,
  intRate: 8,
  period: 9,
  couponRate: 10,
  startDate: 11,
  maturityDate: 12,
};

const MAX_SCAN_COL = 30;

/**
 * Locate the column header band and map each logical field to its actual
 * column index. This makes parsing tolerant of files whose columns are shifted
 * (e.g. the "colour" print variant). Falls back to the default layout when no
 * recognizable header is found.
 */
function detectColumns(ws: ExcelJS.Worksheet): { columns: ColumnMap; headerRow: number } {
  const lastRow = Math.min(ws.rowCount, 40);

  for (let r = 1; r <= lastRow; r++) {
    // Combine this row with its neighbours: headers are split across 2 rows
    // (e.g. "NAME OF" / "INSTITUTION", "AMOUNT" / "(Rs)").
    const band: string[] = new Array(MAX_SCAN_COL + 1).fill("");
    for (const rr of [r, r + 1]) {
      const row = ws.getRow(rr);
      for (let c = 1; c <= MAX_SCAN_COL; c++) {
        const t = asString(row.getCell(c).value).toUpperCase().replace(/\s+/g, " ").trim();
        if (t) band[c] = `${band[c]} ${t}`.trim();
      }
    }

    const hasInstitution = band.some((t) => t.includes("INSTITUTION") || t.includes("NAME OF"));
    const hasAnchor = band.some((t) => t.includes("AMOUNT") || t.includes("MATURITY") || /\bTYPE\b/.test(t));
    if (!hasInstitution || !hasAnchor) continue;

    const find = (pred: (t: string) => boolean, fallback: number): number => {
      for (let c = 1; c <= MAX_SCAN_COL; c++) if (band[c] && pred(band[c])) return c;
      return fallback;
    };

    const columns: ColumnMap = {
      fileNo: find((t) => t.includes("FILE"), DEFAULT_COLUMNS.fileNo),
      institution: find((t) => t.includes("INSTITUTION") || t.includes("NAME OF"), DEFAULT_COLUMNS.institution),
      type: find((t) => /\bTYPE\b/.test(t) || t.includes("INVESTMENT"), DEFAULT_COLUMNS.type),
      accountIsin: find((t) => t.includes("ACCOUNT"), DEFAULT_COLUMNS.accountIsin),
      amount: find((t) => t.includes("AMOUNT"), DEFAULT_COLUMNS.amount),
      total: find((t) => /\bTOTAL\b/.test(t) && !t.includes("AMOUNT"), DEFAULT_COLUMNS.total),
      isin: find((t) => t.includes("ISIN") && !t.includes("ACCOUNT"), DEFAULT_COLUMNS.isin),
      intRate: find((t) => t.includes("INT") && t.includes("RATE"), DEFAULT_COLUMNS.intRate),
      period: find((t) => t.includes("PERIOD"), DEFAULT_COLUMNS.period),
      couponRate: find((t) => t.includes("COUPON"), DEFAULT_COLUMNS.couponRate),
      startDate: find((t) => t.includes("START"), DEFAULT_COLUMNS.startDate),
      maturityDate: find((t) => t.includes("MATURITY"), DEFAULT_COLUMNS.maturityDate),
    };
    // The header band may span this row and the next; data starts after it.
    const headerRow = band.some((t) => t.includes("(RS)") || t.includes("INSTITUTION")) ? r + 1 : r;
    return { columns, headerRow };
  }

  return { columns: DEFAULT_COLUMNS, headerRow: 6 };
}

/** Extract entity name and as-at label from the title rows above the header. */
function extractTitle(ws: ExcelJS.Worksheet, headerRow: number): { entity: string; asAtLabel: string } {
  let entity = "";
  let asAtLabel = "";
  let firstText = "";
  for (let r = 1; r < headerRow; r++) {
    const row = ws.getRow(r);
    for (let c = 1; c <= 12; c++) {
      const t = asString(row.getCell(c).value).trim();
      if (!t) continue;
      if (!firstText) firstText = t;
      if (!entity && /society|provident/i.test(t)) entity = t;
      if (!asAtLabel) {
        if (/as\s*at/i.test(t)) {
          const after = t.split(/as\s*at/i)[1]?.trim();
          asAtLabel = after && after.length > 0 ? after : t;
        } else if (
          /\b\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+\s+\d{4}\b/.test(t) ||
          /\b\d{1,2}[.\-/]\d{1,2}[.\-/]\d{4}\b/.test(t)
        ) {
          const dash = t.indexOf("-");
          asAtLabel = dash >= 0 ? t.slice(dash + 1).trim() : t.trim();
        }
      }
    }
  }
  if (!entity) entity = firstText;
  return { entity, asAtLabel };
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

  // Detect the column layout (tolerant of shifted columns) and title block.
  const { columns: cols, headerRow } = detectColumns(ws);
  const { entity, asAtLabel } = extractTitle(ws, headerRow);

  let sectionIdx = 0;
  let pendingHoldings: Holding[] = [];
  let pendingSubtotals: BlockSubtotal[] = [];

  let inCouponNote = false;

  const lastRow = ws.rowCount;
  for (let r = 1; r <= lastRow; r++) {
    const row = ws.getRow(r);
    const a = asString(row.getCell(cols.fileNo).value); // FILE NO
    const b = asString(row.getCell(cols.institution).value); // NAME OF INSTITUTION
    const c = asString(row.getCell(cols.type).value); // TYPE OF INVESTMENT
    const d = asString(row.getCell(cols.accountIsin).value); // ACCOUNT NO. / ISIN NO.
    const eNum = asNumber(row.getCell(cols.amount).value); // AMOUNT (Rs)
    const fNum = asNumber(row.getCell(cols.total).value); // TOTAL (Rs)
    const g = asString(row.getCell(cols.isin).value); // ISIN No.
    const hNum = asNumber(row.getCell(cols.intRate).value); // INT. RATE (%)
    const i = asString(row.getCell(cols.period).value); // PERIOD
    const jNum = asNumber(row.getCell(cols.couponRate).value); // COUPON RATE (%)
    const kDate = asDate(row.getCell(cols.startDate).value); // START DATE
    const lDate = asDate(row.getCell(cols.maturityDate).value); // MATURITY DATE
    const aNum = asNumber(row.getCell(cols.fileNo).value);

    // Combined label (handles section/summary labels in col A or institution col).
    const rowLabel = `${a} ${b}`.replace(/\s+/g, " ").trim();

    // Skip the title + header band at the top of the sheet.
    if (r <= headerRow) continue;

    // Coupon-rate note capture (near the bottom).
    if (/coupon\s+rates?\s+will\s+be/i.test(c) || /coupon\s+rates?\s+will\s+be/i.test(rowLabel)) {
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

    // Repeated column headers (multi-page colour variant).
    if (isHeaderRow(a, b)) continue;

    // Section total row, e.g. "Total Fixed Deposits".
    const secKind = matchSectionTotal(rowLabel);
    if (secKind) {
      finalizeSection(secKind, fNum, r);
      continue;
    }

    // Comparison columns on summary rows (positional, best-effort).
    const uNum = asNumber(row.getCell(21).value); // U prior-month value
    const xNum = asNumber(row.getCell(24).value); // X prior-year value

    // Bottom summary rows.
    if (/total\s+investments/i.test(rowLabel)) {
      summary.totalInvestments = money(fNum);
      // Period labels live on this row (cols V and Y).
      priorMonth.label = asString(row.getCell(22).value);
      priorYear.label = asString(row.getCell(25).value);
      if (uNum !== undefined) priorMonth.totalInvestments = money(uNum);
      if (xNum !== undefined) priorYear.totalInvestments = money(xNum);
      continue;
    }
    if (/sub\s*total/i.test(rowLabel)) {
      summary.subTotal = money(fNum);
      continue;
    }
    if (/savings\s+a\/c/i.test(rowLabel)) {
      summary.savings = money(fNum);
      if (uNum !== undefined) priorMonth.savings = money(uNum);
      if (xNum !== undefined) priorYear.savings = money(xNum);
      continue;
    }
    if (/loans\s+to\s+members/i.test(rowLabel)) {
      summary.loans = money(fNum);
      if (uNum !== undefined) priorMonth.loans = money(uNum);
      if (xNum !== undefined) priorYear.loans = money(xNum);
      continue;
    }
    if (/total\s+portfolio/i.test(rowLabel)) {
      summary.totalPortfolio = money(fNum);
      if (uNum !== undefined) priorMonth.totalPortfolio = money(uNum);
      if (xNum !== undefined) priorYear.totalPortfolio = money(xNum);
      continue;
    }

    // Data holding row: needs a file no, a type, and a per-holding amount.
    const fileNo = aNum !== undefined ? String(aNum) : a.trim();
    if (fileNo !== "" && c !== "" && eNum !== undefined) {
      pendingHoldings.push({
        fileNo,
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

    // Standalone institution subtotal row (only the total column populated).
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
