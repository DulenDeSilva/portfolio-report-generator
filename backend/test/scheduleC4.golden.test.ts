import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseMasterFile } from "../src/core/parseMaster.js";
import { buildScheduleC4 } from "../src/reports/scheduleC4/build.js";

const here = dirname(fileURLToPath(import.meta.url));
const MASTER_PATH = resolve(here, "../../samples/Inv Portfolio 28.02.2026.xlsx");
const hasMaster = existsSync(MASTER_PATH);

const GOLDEN_YEAR_TOTALS: Record<number, string> = {
  2026: "8422495449.95",
  2027: "6185574279.26",
  2028: "3485914306.82",
  2029: "1795263526.00",
  2030: "3034662526.00",
  2031: "3317292526.00",
  2032: "566952526.00",
  2033: "284662526.00",
  2034: "284662526.00",
  2035: "758742526.00",
  2036: "284662526.00",
  2037: "284662526.00",
  2038: "284662526.00",
};

describe.skipIf(!hasMaster)("Schedule C4 golden (period wise)", () => {
  it("groups maturities by year with portfolio footer", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC4(master);

    expect(report.title).toContain("Period wise");
    expect(report.scheduleLabel).toBe("Schedule - B (4)");
    expect(report.years).toHaveLength(Object.keys(GOLDEN_YEAR_TOTALS).length);

    for (const row of report.years) {
      const expected = GOLDEN_YEAR_TOTALS[row.year];
      expect(expected, `year ${row.year}`).toBeDefined();
      expect(row.amount.toFixed(2)).toBe(Number(expected).toFixed(2));
    }

    expect(report.totalMaturities.toFixed(2)).toBe("28990210296.03");
    expect(report.savings?.toFixed(2)).toBe("1239402702.93");
    expect(report.loans?.toFixed(2)).toBe("6261934139.80");
    expect(report.totalPortfolio?.toFixed(2)).toBe("36491547138.76");
  });
});
