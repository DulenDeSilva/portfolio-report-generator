import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseMasterFile } from "../src/core/parseMaster.js";
import { buildMonthMaturitySummary } from "../src/reports/monthMaturitySummary/build.js";

const here = dirname(fileURLToPath(import.meta.url));
const MASTER_PATH = resolve(here, "../../samples/Inv Portfolio 28.02.2026.xlsx");
const hasMaster = existsSync(MASTER_PATH);

describe.skipIf(!hasMaster)("Month Maturity Summary golden (2026)", () => {
  it("builds month × type summary with chart data and board labels", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildMonthMaturitySummary(master, { year: 2026 });

    expect(report.title).toBe("Investments to be matured in 2026 (Month wise)");
    expect(report.scheduleLabel).toBe("Schedule B (3) i");
    expect(report.summary.types.map((t) => t.label)).toEqual([
      "Fixed Deposits",
      "Repos",
      "Debentures",
    ]);
    expect(report.summary.months.map((m) => m.monthName)).toEqual([
      "March",
      "April",
      "June",
      "July",
      "August",
      "September",
    ]);
    expect(report.grandTotal.toFixed(2)).toBe("8422495449.95");
    expect(report.summary.total.toFixed(2)).toBe("8422495449.95");
  });
});
