import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { assertReconciled, parseMasterFile } from "../core/index.js";
import {
  buildMaturityWise,
  describeMaturityWise,
  renderMaturityWiseExcel,
  renderMaturityWisePdf,
} from "../reports/maturityWise/index.js";

/**
 * Generate the "Maturity Date wise" report from the master portfolio file.
 *
 * Usage:
 *   npm run generate:maturity-wise -w backend
 *   npm run generate:maturity-wise -w backend -- "<master.xlsx>" [outDir]
 */
async function main(): Promise<void> {
  const masterPath = process.argv[2] ?? "../samples/Inv Portfolio 28.02.2026.xlsx";
  const outDir = resolve(process.argv[3] ?? "../output/maturity-wise");

  const master = await parseMasterFile(masterPath);
  assertReconciled(master);

  const report = buildMaturityWise(master, { pageNumber: 22 });

  await mkdir(outDir, { recursive: true });
  const base = "Maturity-Date-Wise";
  const xlsxPath = resolve(outDir, `${base}.xlsx`);
  const pdfPath = resolve(outDir, `${base}.pdf`);
  const txtPath = resolve(outDir, `${base}.txt`);

  await renderMaturityWiseExcel(report, xlsxPath);
  await renderMaturityWisePdf(report, pdfPath);
  await writeFile(txtPath, describeMaturityWise(report), "utf8");

  console.log(describeMaturityWise(report));
  console.log("");
  console.log(`Excel: ${xlsxPath}`);
  console.log(`PDF:   ${pdfPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
