import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseMasterFile } from "../src/core/parseMaster.js";
import { buildScheduleC5 } from "../src/reports/scheduleC5/build.js";

const here = dirname(fileURLToPath(import.meta.url));
const MASTER_PATH = resolve(here, "../../samples/Inv Portfolio 28.02.2026.xlsx");
const hasMaster = existsSync(MASTER_PATH);

describe.skipIf(!hasMaster)("Schedule C5 golden (FDs by institution)", () => {
  it("groups FDs by institution sorted by lowest % share first", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC5(master);

    expect(report.rows.length).toBe(6);
    expect(report.grandTotal.toFixed(2)).toBe("16970358967.03");

    for (let i = 1; i < report.rows.length; i++) {
      expect(report.rows[i]!.share).toBeGreaterThanOrEqual(report.rows[i - 1]!.share);
    }

    const peoples = report.rows.find((r) => r.institution === "People's Bank");
    expect(peoples).toBeDefined();
    expect(peoples!.share).toBeCloseTo(0.33385, 4);
  });

  it("merges optional user ratings by institution", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC5(master, {
      ratingPeriod1Label: "Dec-25",
      ratingPeriod2Label: "Feb-26",
      ratings: {
        "People's Bank": { period1: "A+", period2: "AA-" },
      },
    });

    const peoples = report.rows.find((r) => r.institution === "People's Bank");
    expect(peoples?.ratingPeriod1).toBe("A+");
    expect(peoples?.ratingPeriod2).toBe("AA-");
    expect(report.ratingPeriod1Label).toBe("Dec-25");
    expect(report.ratingPeriod2Label).toBe("Feb-26");
  });
});
