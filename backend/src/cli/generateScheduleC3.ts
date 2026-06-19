import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { assertReconciled, parseMasterFile } from "../core/index.js";
import {
  buildScheduleC3,
  describeScheduleC3,
  renderScheduleC3Excel,
  renderScheduleC3Pdf,
  resolvePortfolioYear,
} from "../reports/scheduleC3/index.js";

/**
 * Generate Schedule C3 (month-wise current-year maturities) from a master file.
 *
 * Usage:
 *   npm run generate:schedule-c3 -w backend
 *   npm run generate:schedule-c3 -w backend -- <master.xlsx> [year] [outDir]
 *
 * Year defaults to the portfolio header (as-at date) when omitted.
 */
async function main(): Promise<void> {
  const masterPath = process.argv[2] ?? "../samples/Inv Portfolio 28.02.2026.xlsx";
  const arg3 = process.argv[3];
  const arg4 = process.argv[4];

  const year = arg3 && /^\d{4}$/.test(arg3) ? Number(arg3) : undefined;
  const outDir = resolve(arg4 ?? (year !== undefined ? "../output/schedule-c3" : arg3 ?? "../output/schedule-c3"));

  const master = await parseMasterFile(masterPath);
  assertReconciled(master);

  const report = buildScheduleC3(master, { year, pageNumber: 22 });
  const maturityYear = resolvePortfolioYear(master, year);

  await mkdir(outDir, { recursive: true });
  const base = `Schedule-C3-${maturityYear}`;
  const xlsxPath = resolve(outDir, `${base}.xlsx`);
  const pdfPath = resolve(outDir, `${base}.pdf`);
  const txtPath = resolve(outDir, `${base}.txt`);

  await renderScheduleC3Excel(report, xlsxPath);
  await renderScheduleC3Pdf(report, pdfPath);
  await writeFile(txtPath, describeScheduleC3(report), "utf8");

  console.log(describeScheduleC3(report));
  console.log("");
  console.log(`Excel: ${xlsxPath}`);
  console.log(`PDF:   ${pdfPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
