/**
 * Compare samples/comparison PDFs against reports rebuilt from the Inv Portfolio.
 *
 * Usage (from backend/):
 *   npx tsx src/cli/compareComparisonFolder.ts
 */
import { createRequire } from "node:module";
import { readdir, readFile } from "node:fs/promises";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMasterFile } from "../core/parseMaster.js";
import { reconcileMaster } from "../core/reconcile.js";
import { buildScheduleC3 } from "../reports/scheduleC3/build.js";
import { buildMaturityWise } from "../reports/maturityWise/build.js";
import { buildScheduleC4 } from "../reports/scheduleC4/build.js";
import { buildScheduleC5 } from "../reports/scheduleC5/build.js";
import { buildScheduleC6 } from "../reports/scheduleC6/build.js";
import { buildScheduleC6i } from "../reports/scheduleC6i/build.js";
import { buildInstitutionRating } from "../reports/institutionRating/build.js";
import { isDebentureHolding } from "../reports/shared/classify.js";
import { money } from "../core/money.js";

const here = dirname(fileURLToPath(import.meta.url));
const comparisonDir = resolve(here, "../../../samples/comparison");
const masterPath = join(comparisonDir, "Inv Portfolio 31.08.2026.xlsx");

type MoneyLike = { toFixed(n: number): string; toNumber(): number };

function fmt(m: MoneyLike | number | undefined | null): string {
  if (m == null) return "—";
  if (typeof m === "number") return m.toFixed(2);
  return m.toFixed(2);
}

function normalizeMoneyText(s: string): string {
  return s.replace(/,/g, "").replace(/\s+/g, "");
}

/** Find amounts in PDF text that match a target (allowing commas / spaces / rupee rounding). */
function pdfContainsAmount(pdfText: string, amount: MoneyLike | number): boolean {
  const plain = normalizeMoneyText(pdfText);
  const n = typeof amount === "number" ? amount : amount.toNumber();
  const candidates = [
    n.toFixed(2),
    Math.round(n).toFixed(2),
    Math.round(n).toString(),
    Math.floor(n).toString(),
    Math.ceil(n).toString(),
  ];
  for (const c of candidates) {
    const targetPlain = normalizeMoneyText(c);
    if (plain.includes(targetPlain)) return true;
    if (targetPlain.endsWith(".00") && plain.includes(targetPlain.slice(0, -3))) return true;
  }
  return false;
}

async function extractPdfText(path: string): Promise<string> {
  const require = createRequire(import.meta.url);
  const { PDFParse } = require("pdf-parse") as {
    PDFParse: new (opts: { data: Buffer }) => {
      getText: () => Promise<{ text?: string }>;
    };
  };
  const buf = await readFile(path);
  const parser = new PDFParse({ data: buf });
  const result = await parser.getText();
  return result.text ?? "";
}

function findPdf(files: string[], ...needles: string[]): string | undefined {
  const lower = files.map((f) => ({ f, l: f.toLowerCase() }));
  for (const needle of needles) {
    const hit = lower.find((x) => x.l.includes(needle.toLowerCase()) && x.l.endsWith(".pdf"));
    if (hit) return join(comparisonDir, hit.f);
  }
  return undefined;
}

type Check = { name: string; ok: boolean; detail: string };

async function main(): Promise<void> {
  const files = await readdir(comparisonDir);
  console.log("Comparison folder:", comparisonDir);
  console.log("Files:", files.join(", "));
  console.log("");

  const master = await parseMasterFile(masterPath);
  const recon = reconcileMaster(master);
  console.log(`Master: ${master.asAtLabel} · ${master.holdings.length} holdings`);
  console.log(`Reconciliation: ${recon.ok ? "PASS" : "FAIL"}`);
  if (!recon.ok) {
    for (const f of recon.failures) {
      console.log(`  FAIL ${f.name} diff=${f.difference.toFixed(2)}`);
    }
  }
  console.log("");

  const c3 = buildScheduleC3(master);
  const maturityWise = buildMaturityWise(master);
  const c4 = buildScheduleC4(master);
  const c5 = buildScheduleC5(master);
  const c6 = buildScheduleC6(master);
  const c6i = buildScheduleC6i(master);
  const instRating = buildInstitutionRating(master);

  console.log("=== Rebuilt from Inv Portfolio (source of truth) ===");
  console.log(`C3 grandTotal:              ${fmt(c3.grandTotal)}  rows=${c3.rows.length}`);
  console.log(`Maturity-wise investments:  ${fmt(maturityWise.investmentsTotal)}  years=${maturityWise.years.length}`);
  console.log(`C4 total maturities:        ${fmt(c4.totalMaturities)}  years=${c4.years.length}`);
  console.log(`C5 FD total:                ${fmt(c5.grandTotal)}  institutions=${c5.rows.length}`);
  console.log(`C6 Debenture total:         ${fmt(c6.grandTotal)}  institutions=${c6.rows.length}`);
  console.log(`C6i Debenture maturities:   ${fmt(c6i.grandTotal)}  rows=${c6i.rows.length}`);
  console.log(
    `Institution rating total:   ${fmt(instRating.institutionTotal)}  rows=${instRating.rows.length}`,
  );
  console.log("");

  const pdfMap: Array<{
    label: string;
    path?: string;
    amounts: Array<{ label: string; value: MoneyLike | number | undefined | null }>;
  }> = [
    {
      label: "Schedule C3",
      path: findPdf(files, "schedule-c3", "schedule c3"),
      amounts: [
        { label: "grandTotal", value: c3.grandTotal },
        { label: "summary.total", value: c3.summary.total },
        ...c3.summary.months.slice(0, 3).map((m) => ({
          label: `month:${m.monthName}`,
          value: m.total,
        })),
      ],
    },
    {
      label: "Maturity Date wise",
      path: findPdf(files, "maturity-date-wise", "maturity date"),
      amounts: [
        { label: "investmentsTotal", value: maturityWise.investmentsTotal },
        { label: "savings", value: maturityWise.footer.savings },
        { label: "loans", value: maturityWise.footer.loans },
        { label: "totalPortfolio", value: maturityWise.footer.totalPortfolio },
        ...maturityWise.years.slice(0, 4).map((y) => ({
          label: `year:${y.year}`,
          value: y.subtotal,
        })),
      ],
    },
    {
      label: "Total Investments Period wise (C4)",
      path: findPdf(files, "total-investments-period", "period-wise", "period wise"),
      amounts: [
        { label: "totalMaturities", value: c4.totalMaturities },
        { label: "savings", value: c4.savings },
        { label: "loans", value: c4.loans },
        { label: "totalPortfolio", value: c4.totalPortfolio },
        ...c4.years.slice(0, 5).map((y) => ({
          label: `year:${y.year}`,
          value: y.amount,
        })),
      ],
    },
    {
      label: "Fixed Deposits by Institution (C5)",
      path: findPdf(files, "fixed-deposits-by-institution", "fixed deposits"),
      amounts: [
        { label: "grandTotal", value: c5.grandTotal },
        ...c5.rows.slice(0, 8).map((i) => ({
          label: `inst:${i.institution}`,
          value: i.amount,
        })),
      ],
    },
    {
      label: "Debentures by Institution (C6)",
      path: findPdf(files, "debentures-by-institution", "debentures-by"),
      amounts: [
        { label: "grandTotal", value: c6.grandTotal },
        ...c6.rows.slice(0, 8).map((i) => ({
          label: `inst:${i.institution}`,
          value: i.amount,
        })),
      ],
    },
    {
      label: "Debenture Maturities Annually (C6i)",
      path: findPdf(files, "debenture-maturities", "c6i"),
      amounts: [
        { label: "grandTotal", value: c6i.grandTotal },
      ],
    },
    {
      label: "Institution Wise Rating Assessment",
      path: findPdf(files, "institution-wise-rating", "rating-assessment"),
      amounts: [
        { label: "institutionTotal", value: instRating.institutionTotal },
        ...instRating.rows.slice(0, 5).map((r) => ({
          label: `inst:${r.institution}`,
          value: r.total,
        })),
      ],
    },
  ];

  const checks: Check[] = [
    {
      name: "Master reconciliation",
      ok: recon.ok,
      detail: recon.ok ? "all section/summary checks passed" : "see failures above",
    },
  ];

  // Internal consistency: C5 total should match FD section
  const fdSection = master.sections.find((s) => /fixed\s*deposit/i.test(s.label));
  if (fdSection) {
    const ok = fmt(c5.grandTotal) === fmt(fdSection.declaredTotal);
    checks.push({
      name: "C5 total = FD section total",
      ok,
      detail: `C5=${fmt(c5.grandTotal)} FD=${fmt(fdSection.declaredTotal)}`,
    });
  }
  const debSection = master.sections.find((s) => /debenture/i.test(s.label));
  if (debSection) {
    const sectionTotal = master.holdings
      .filter((h) => isDebentureHolding(h))
      .reduce((acc, h) => acc.plus(h.amount), money(0));
    const ok = fmt(c6.grandTotal) === fmt(sectionTotal);
    checks.push({
      name: "C6 total = Debentures section (incl. GSS+/Blue/Sustainable/Green)",
      ok,
      detail: `C6=${fmt(c6.grandTotal)} section=${fmt(sectionTotal)} declared=${fmt(debSection.declaredTotal)}`,
    });
  }

  console.log("=== PDF vs rebuilt totals ===");
  for (const report of pdfMap) {
    if (!report.path) {
      checks.push({
        name: `${report.label}: PDF present`,
        ok: false,
        detail: "PDF not found in comparison folder",
      });
      console.log(`\n${report.label}: PDF MISSING`);
      continue;
    }
    console.log(`\n${report.label}`);
    console.log(`  file: ${report.path}`);
    let text: string;
    try {
      text = await extractPdfText(report.path);
    } catch (err) {
      checks.push({
        name: `${report.label}: PDF readable`,
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      });
      console.log(`  ERROR reading PDF: ${err instanceof Error ? err.message : err}`);
      continue;
    }
    for (const a of report.amounts) {
      if (a.value == null) {
        checks.push({
          name: `${report.label} · ${a.label}`,
          ok: false,
          detail: "rebuilt value missing",
        });
        continue;
      }
      const ok = pdfContainsAmount(text, a.value);
      checks.push({
        name: `${report.label} · ${a.label} = ${fmt(a.value)}`,
        ok,
        detail: ok ? "found in PDF" : "NOT found in PDF text",
      });
      console.log(`  [${ok ? "OK" : "XX"}] ${a.label} = ${fmt(a.value)}`);
    }
  }

  console.log("\n=== SUMMARY ===");
  const failed = checks.filter((c) => !c.ok);
  const passed = checks.filter((c) => c.ok);
  console.log(`Passed: ${passed.length}`);
  console.log(`Failed: ${failed.length}`);
  if (failed.length) {
    console.log("\nFailures:");
    for (const f of failed) {
      console.log(`  - ${f.name}: ${f.detail}`);
    }
    process.exitCode = 1;
  } else {
    console.log("\nAll compared amounts from the Inv Portfolio were found in the generated PDFs.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
