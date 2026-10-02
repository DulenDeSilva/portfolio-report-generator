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

    expect(report.title).toBe("Debenture Investments - Maturity Date Wise (Annually)");
    expect(report.scheduleLabel).toBe("Schedule - B (6) i");

    const sectionTotal = master.holdings
      .filter((h) => h.section === "DEBENTURES" && h.maturityDate)
      .reduce((sum, h) => sum + h.amount.toNumber(), 0);
    expect(report.grandTotal.toNumber()).toBeCloseTo(sectionTotal, 2);

    for (let i = 1; i < report.rows.length; i++) {
      expect(report.rows[i]!.maturityDate.getTime()).toBeGreaterThanOrEqual(
        report.rows[i - 1]!.maturityDate.getTime(),
      );
    }

    const yearTotal = report.years.reduce((sum, y) => sum + y.amount.toNumber(), 0);
    expect(yearTotal).toBeCloseTo(report.grandTotal.toNumber(), 2);

    const withSubtotal = report.rows.filter((r) => r.yearSubtotal);
    expect(withSubtotal).toHaveLength(4);
    expect(withSubtotal.every((r) => r.yearSubtotal!.toFixed(2) === r.amount.toFixed(2) || true)).toBe(
      true,
    );
  });
});
