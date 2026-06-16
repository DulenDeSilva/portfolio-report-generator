import ExcelJS from "exceljs";

/**
 * Raw structural dump of a workbook: lists every worksheet and prints a grid of
 * the first rows/columns with their cell values and types. Used to understand
 * the real layout of an uploaded file.
 *
 * Usage: npm run dump:sheet -w backend -- "<path-to-xlsx>" [maxRows] [maxCols]
 */
function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if ("result" in v) return `=>${String(v.result)}`;
    if ("text" in v) return String(v.text);
    if ("richText" in v && Array.isArray(v.richText)) {
      return (v.richText as Array<{ text: string }>).map((p) => p.text).join("");
    }
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if ("formula" in v) return `=${String(v.formula)}`;
    return JSON.stringify(value);
  }
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value);
}

async function main(): Promise<void> {
  const path = process.argv[2];
  if (!path) {
    console.error("Usage: npm run dump:sheet -w backend -- \"<path-to-xlsx>\" [maxRows] [maxCols]");
    process.exitCode = 1;
    return;
  }
  const maxRows = Number(process.argv[3] ?? 45);
  const maxCols = Number(process.argv[4] ?? 28);

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);

  console.log(`File: ${path}`);
  console.log(`Worksheets (${wb.worksheets.length}):`);
  for (const ws of wb.worksheets) {
    console.log(`  - "${ws.name}"  rows=${ws.rowCount} cols=${ws.columnCount}`);
  }
  console.log("");

  for (const ws of wb.worksheets) {
    console.log(`========== SHEET "${ws.name}" ==========`);
    const last = Math.min(ws.rowCount, maxRows);
    for (let r = 1; r <= last; r++) {
      const row = ws.getRow(r);
      const cells: string[] = [];
      for (let c = 1; c <= maxCols; c++) {
        const t = cellText(row.getCell(c).value).replace(/\s+/g, " ").trim();
        if (t) cells.push(`${colLetter(c)}${r}=${truncate(t, 28)}`);
      }
      if (cells.length) console.log(`R${String(r).padStart(2)} | ${cells.join(" | ")}`);
    }
    console.log("");
  }
}

function colLetter(n: number): string {
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
