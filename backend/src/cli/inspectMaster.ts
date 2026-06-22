import { formatMoney } from "../core/money.js";
import { listWorksheetScores, parseMasterFile } from "../core/parseMaster.js";
import { reconcileMaster } from "../core/reconcile.js";

/**
 * Quick CLI to parse a master workbook and print a parse + reconciliation
 * summary. Usage: npm run inspect:master -w backend -- "<path-to-xlsx>"
 */
async function main(): Promise<void> {
  const path = process.argv[2] ?? "../samples/Inv Portfolio 28.02.2026.xlsx";
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);

  const scores = listWorksheetScores(wb);
  if (scores.length) {
    console.log("Worksheet scores:");
    for (const s of scores) {
      console.log(
        `  ${s.name.padEnd(28)} score=${String(s.score).padStart(5)} rows=${String(s.dataRows).padStart(3)} ` +
          `sections=${s.sectionTotals} totalInv=${s.hasTotalInvestments ? "yes" : "no"}`,
      );
    }
    console.log("");
  }

  const master = await parseMasterFile(path);

  console.log(`Entity:   ${master.entity}`);
  console.log(`As at:    ${master.asAtLabel}`);
  console.log(`Sheet:    ${master.sheetName}`);
  console.log(`Holdings: ${master.holdings.length}`);
  console.log("");

  console.log("Sections:");
  for (const s of master.sections) {
    console.log(
      `  ${s.label.padEnd(16)} holdings=${String(s.holdings.length).padStart(3)}  ` +
        `computed=${formatMoney(s.computedTotal).padStart(20)}  ` +
        `declared=${formatMoney(s.declaredTotal).padStart(20)}`,
    );
  }
  console.log("");

  const sum = master.summary;
  const fmt = (v?: import("../core/money.js").Money) => (v ? formatMoney(v) : "—");
  console.log("Summary:");
  console.log(`  Total Investments: ${fmt(sum.totalInvestments)}`);
  console.log(`  Savings A/C:       ${fmt(sum.savings)}`);
  console.log(`  Sub Total:         ${fmt(sum.subTotal)}`);
  console.log(`  Loans to Members:  ${fmt(sum.loans)}`);
  console.log(`  Total Portfolio:   ${fmt(sum.totalPortfolio)}`);
  console.log("");

  const recon = reconcileMaster(master);
  console.log(`Reconciliation: ${recon.ok ? "PASS" : "FAIL"}`);
  for (const c of recon.checks) {
    console.log(`  [${c.ok ? "ok" : "XX"}] ${c.name}` + (c.ok ? "" : ` (diff ${formatMoney(c.difference)})`));
  }

  if (master.couponRules.length) {
    console.log("\nCoupon rules:");
    for (const r of master.couponRules) {
      console.log(`  ${r.fromText} to ${r.toText} = ${(r.rate * 100).toFixed(2)}%`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
