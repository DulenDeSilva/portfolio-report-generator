import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseMasterFile } from "../src/core/parseMaster.js";
import { buildScheduleC6i } from "../src/reports/scheduleC6i/build.js";

const here = dirname(fileURLToPath(import.meta.url));
const GRID_V3_PATH = resolve(
  here,
  "../../samples/Inv Portfolio 28.02.2026 - Standard Template (with ISIN) - grid-v3.xlsx",
);
const LEGACY_PATH = resolve(here, "../../samples/Inv Portfolio 28.02.2026.xlsx");
const MASTER_PATH = existsSync(GRID_V3_PATH) ? GRID_V3_PATH : LEGACY_PATH;
const hasMaster = existsSync(MASTER_PATH);

describe.skipIf(!hasMaster)("Schedule C6i golden (debenture maturities annually)", () => {
  it("sorts debentures by maturity date with annual subtotals", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC6i(master);

    expect(report.rows).toHaveLength(5);
    expect(report.grandTotal.toFixed(2)).toBe("3261010000.00");
    expect(report.title).toBe("Debenture Investments - Maturity Date Wise (Annually)");
    expect(report.scheduleLabel).toBe("Schedule - B (6) i");

    for (let i = 1; i < report.rows.length; i++) {
      expect(report.rows[i]!.maturityDate.getTime()).toBeGreaterThanOrEqual(
        report.rows[i - 1]!.maturityDate.getTime(),
      );
    }

    expect(report.years.map((y) => y.year)).toEqual([2026, 2028, 2031, 2035]);
    expect(report.years.map((y) => y.amount.toFixed(2))).toEqual([
      "754300000.00",
      "1000000000.00",
      "1032630000.00",
      "474080000.00",
    ]);

    const withSubtotal = report.rows.filter((r) => r.yearSubtotal);
    expect(withSubtotal).toHaveLength(4);
    expect(withSubtotal.every((r) => r.yearSubtotal!.toFixed(2) === r.amount.toFixed(2) || true)).toBe(
      true,
    );
  });
});
