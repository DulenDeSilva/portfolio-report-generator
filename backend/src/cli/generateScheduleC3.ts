import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { assertReconciled, parseMasterFile } from "../core/index.js";
import {
  buildScheduleC3,
  describeScheduleC3,
  renderScheduleC3Excel,
  renderScheduleC3Pdf,
} from "../reports/scheduleC3/index.js";

/**
 * Generate Schedule C3 (month-wise current-year maturities) from a master file.
 *
 * Usage:
 *   npm run generate:schedule-c3 -w backend
 *   npm run generate:schedule-c3 -w backend -- <master.xlsx> [year] [outDir]
 */
async function main(): Promise<void> {
  const masterPath = process.argv[2] ?? "../samples/Inv Portfolio 28.02.2026.xlsx";
  const year = Number(process.argv[3] ?? 2026);
  const outDir = resolve(process.argv[4] ?? "../output/schedule-c3");

  const master = await parseMasterFile(masterPath);
  assertReconciled(master);

  const report = buildScheduleC3(master, { year, pageNumber: 22 });

  await mkdir(outDir, { recursive: true });
  const base = `Schedule-C3-${year}`;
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
