import ExcelJS from "exceljs";
import { asDate, asNumber, asString } from "./cells.js";
import { formatMoney, money } from "./money.js";
import { reconcileMaster } from "./reconcile.js";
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
const PREFERRED_SHEET_NAMES = [
  "Schedule - B",
  "Schedule-B",
  "Schedule B",
  "Sch B",
  "Investment Portfolio",
];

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
  return A === "FILE" || A === "NO" || A === "NO." || B === "NAME OF" || B === "INSTITUTION";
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
function detectColumns(ws: ExcelJS.Worksheet): {
  columns: ColumnMap;
  headerRow: number;
  /** True when a recognizable column header band was found (not the positional fallback). */
  detected: boolean;
} {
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

    // Header band must start on this row (skip blank rows above the real header).
    const rowA = asString(ws.getRow(r).getCell(1).value).toUpperCase().replace(/\s+/g, " ").trim();
    if (rowA !== "FILE" && rowA !== "NO" && rowA !== "NO.") continue;

    const find = (pred: (t: string) => boolean, fallback: number): number => {
      for (let c = 1; c <= MAX_SCAN_COL; c++) if (band[c] && pred(band[c])) return c;
      return fallback;
    };

    const accountCol = find((t) => t.includes("ACCOUNT"), 0);
    const amountCol = find((t) => t.includes("AMOUNT"), DEFAULT_COLUMNS.amount);
    const totalCol = find((t) => /\bTOTAL\b/.test(t) && !t.includes("AMOUNT"), DEFAULT_COLUMNS.total);

    const columns: ColumnMap = {
      fileNo: find((t) => t.includes("FILE"), DEFAULT_COLUMNS.fileNo),
      institution: find((t) => t.includes("INSTITUTION") || t.includes("NAME OF"), DEFAULT_COLUMNS.institution),
      type: find((t) => /\bTYPE\b/.test(t) || t.includes("INVESTMENT"), DEFAULT_COLUMNS.type),
      accountIsin: accountCol || DEFAULT_COLUMNS.accountIsin,
      amount: amountCol,
      total: totalCol,
      isin: find((t) => t.includes("ISIN") && !t.includes("ACCOUNT"), DEFAULT_COLUMNS.isin),
      intRate: find((t) => t.includes("INT") && t.includes("RATE"), DEFAULT_COLUMNS.intRate),
      period: find((t) => t.includes("PERIOD") && !t.includes("COUPON"), DEFAULT_COLUMNS.period),
      couponRate: find((t) => t.includes("COUPON") && t.includes("RATE") && !t.includes("MATURITY"), DEFAULT_COLUMNS.couponRate),
      startDate: find((t) => t.includes("START"), DEFAULT_COLUMNS.startDate),
      maturityDate: find((t) => t.includes("MATURITY") && !t.includes("COUPON"), DEFAULT_COLUMNS.maturityDate),
    };
    // The header band may span this row and the next; data starts after it.
    const headerRow = band.some((t) => t.includes("(RS)") || t.includes("INSTITUTION")) ? r + 1 : r;
    return { columns, headerRow, detected: true };
  }

  return { columns: DEFAULT_COLUMNS, headerRow: 6, detected: false };
}

function normalizeSheetName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

function getWorksheetByName(wb: ExcelJS.Workbook, target: string): ExcelJS.Worksheet | undefined {
  const norm = normalizeSheetName(target).toLowerCase();
  return wb.worksheets.find((w) => normalizeSheetName(w.name).toLowerCase() === norm);
}

export interface WorksheetScore {
  name: string;
  score: number;
  headerRow: number;
  dataRows: number;
  sectionTotals: number;
  hasTotalInvestments: boolean;
  hasAmountHeader: boolean;
  looksLikeReportOutput: boolean;
  selected: boolean;
}

/** Quick structural score — used to pick the portfolio sheet among many worksheets. */
export function scorePortfolioSheet(ws: ExcelJS.Worksheet): WorksheetScore | null {
  const { columns: cols, headerRow, detected } = detectColumns(ws);
  if (!detected) return null;

  let dataRows = 0;
  let sectionTotals = 0;
  let hasTotalInvestments = false;
  let looksLikeReportOutput = false;

  const lastRow = Math.min(ws.rowCount, headerRow + 400);
  for (let r = 1; r < headerRow; r++) {
    const row = ws.getRow(r);
    for (let c = 1; c <= 12; c++) {
      const t = asString(row.getCell(c).value);
      if (/investments?\s+to\s+be\s+matured/i.test(t)) looksLikeReportOutput = true;
      if (/maturity\s+date\s+wise/i.test(t)) looksLikeReportOutput = true;
    }
  }

  for (let r = headerRow + 1; r <= lastRow; r++) {
    const row = ws.getRow(r);
    const a = asString(row.getCell(cols.fileNo).value);
    const b = asString(row.getCell(cols.institution).value);
    const c = asString(row.getCell(cols.type).value);
    const amount = asNumber(row.getCell(cols.amount).value);
    const total = asNumber(row.getCell(cols.total).value);
    const aNum = asNumber(row.getCell(cols.fileNo).value);
    const rowLabel = `${a} ${b}`.replace(/\s+/g, " ").trim();

    if (isHeaderRow(a, b)) continue;
    if (matchSectionTotal(rowLabel)) {
      sectionTotals += 1;
      continue;
    }
    if (/total\s+investments/i.test(rowLabel)) {
      hasTotalInvestments = true;
      continue;
    }

    const fileNo = aNum !== undefined ? String(aNum) : a.trim();
    if (fileNo !== "" && c !== "" && amount !== undefined) dataRows += 1;
    else if (total !== undefined && a === "" && c === "" && b === "") {
      // institution subtotal row
    }
  }

  if (dataRows < 3 && !hasTotalInvestments) return null;

  const normName = normalizeSheetName(ws.name).toLowerCase();
  let score = dataRows * 10 + sectionTotals * 80;
  if (hasTotalInvestments) score += 400;
  if (detected) score += 100;
  if (looksLikeReportOutput) score -= 5_000;
  if (PREFERRED_SHEET_NAMES.some((n) => normalizeSheetName(n).toLowerCase() === normName)) score += 250;
  if (normName === "sheet1") score -= 50;

  return {
    name: ws.name,
    score,
    headerRow,
    dataRows,
    sectionTotals,
    hasTotalInvestments,
    hasAmountHeader: detected,
    looksLikeReportOutput,
    selected: false,
  };
}

export function listWorksheetScores(wb: ExcelJS.Workbook): WorksheetScore[] {
  return wb.worksheets
    .map((ws) => scorePortfolioSheet(ws))
    .filter((s): s is WorksheetScore => s !== null)
    .sort((a, b) => b.score - a.score);
}

export function findPortfolioSheet(wb: ExcelJS.Workbook, sheetName?: string): ExcelJS.Worksheet {
  if (!sheetName) {
    throw new Error("findPortfolioSheet requires an explicit sheet name; use parseMasterWorkbook for auto-detection.");
  }
  const ws = getWorksheetByName(wb, sheetName);
  if (!ws) {
    throw new Error(
      `Worksheet "${sheetName}" not found. Available sheets: ${wb.worksheets.map((w) => w.name).join(", ")}.`,
    );
  }
  return ws;
}

function masterParseScore(master: MasterPortfolio): number {
  const recon = reconcileMaster(master);
  const sectionMatches = master.sections.filter(
    (s) => s.declaredTotal.toFixed(2) === s.computedTotal.toFixed(2),
  ).length;
  return (
    master.holdings.length * 10 +
    sectionMatches * 80 +
    master.sections.length * 40 +
    (master.summary.totalInvestments ? 300 : 0) +
    (recon.ok ? 600 : 0)
  );
}

function ensureReadableMaster(master: MasterPortfolio): void {
  if (master.holdings.length >= 3) return;
  throw new Error(
    `Could not read investment holdings from "${master.sheetName}" (${master.holdings.length} rows). ` +
      `Upload the monthly Inv Portfolio master workbook (the file with Schedule - B and section totals ` +
      `like "Total Fixed Deposits"), not a generated report such as Schedule C3.`,
  );
}

export interface WorkbookInspection {
  sheetName: string;
  worksheets: WorksheetScore[];
  holdings: number;
  sections: { kind: string; label: string; holdings: number; declared: string; computed: string }[];
  entity: string;
  asAtLabel: string;
  reconciliation: { ok: boolean; failures: { name: string; difference: string }[] };
}

export function inspectWorkbook(wb: ExcelJS.Workbook, options: ParseOptions = {}): WorkbookInspection {
  const master = parseMasterWorkbook(wb, options);
  const ranked = listWorksheetScores(wb).map((s) => ({
    ...s,
    selected: normalizeSheetName(s.name) === normalizeSheetName(master.sheetName),
  }));
  const recon = reconcileMaster(master);

  return {
    sheetName: master.sheetName,
    worksheets: ranked,
    holdings: master.holdings.length,
    sections: master.sections.map((s) => ({
      kind: s.kind,
      label: s.label,
      holdings: s.holdings.length,
      declared: formatMoney(s.declaredTotal),
      computed: formatMoney(s.computedTotal),
    })),
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    reconciliation: {
      ok: recon.ok,
      failures: recon.failures.map((f) => ({
        name: f.name,
        difference: formatMoney(f.difference),
      })),
    },
  };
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
  if (options.sheetName) {
    const master = parseScheduleB(findPortfolioSheet(wb, options.sheetName));
    ensureReadableMaster(master);
    return master;
  }

  const ranked = listWorksheetScores(wb);
  if (ranked.length === 0) {
    throw new Error(
      `No investment portfolio sheet found in this workbook. ` +
        `Sheets present: ${wb.worksheets.map((w) => w.name).join(", ") || "(none)"}. ` +
        `Upload the monthly Inv Portfolio master (e.g. "Inv Portfolio … .xlsx" with a Schedule - B sheet), ` +
        `not a generated report workbook.`,
    );
  }

  const tryOrder: ExcelJS.Worksheet[] = [];
  const preferred = getWorksheetByName(wb, DEFAULT_SHEET);
  if (preferred) tryOrder.push(preferred);
  for (const s of ranked) {
    const ws = wb.getWorksheet(s.name);
    if (ws && !tryOrder.includes(ws)) tryOrder.push(ws);
  }

  let best: MasterPortfolio | null = null;
  let bestScore = -1;
  for (const ws of tryOrder) {
    const master = parseScheduleB(ws);
    if (master.holdings.length === 0) continue;
    const score = masterParseScore(master);
    if (score > bestScore) {
      bestScore = score;
      best = master;
    }
  }

  if (!best) {
    throw new Error(
      `Found portfolio-like sheets (${ranked.map((s) => s.name).join(", ")}) but could not read any holdings. ` +
        `Upload the full monthly Inv Portfolio master — not a Schedule C3/C4 report export.`,
    );
  }

  ensureReadableMaster(best);
  return best;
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
    const secKind = matchSectionTotal(rowLabel) ?? matchSectionTotal(b);
    if (secKind) {
      const declared = fNum ?? eNum;
      finalizeSection(secKind, declared, r);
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
    const holdingAmount = eNum ?? fNum;
    if (fileNo !== "" && c !== "" && holdingAmount !== undefined) {
      pendingHoldings.push({
        fileNo,
        institution: b.replace(/\s+/g, " ").trim(),
        type: c,
        accountOrIsin: d || undefined,
        amount: money(holdingAmount),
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

  if (pendingHoldings.length > 0) {
    finalizeSection(
      SECTION_ORDER[Math.min(sectionIdx, SECTION_ORDER.length - 1)],
      undefined,
      pendingHoldings[pendingHoldings.length - 1]!.sourceRow,
    );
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
    const declaredTotal = declared !== undefined ? money(declared) : computed;
    sections.push({
      kind,
      label: SECTION_LABELS[kind],
      declaredTotal,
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
