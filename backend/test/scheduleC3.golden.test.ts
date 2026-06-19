import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseMasterFile } from "../src/core/parseMaster.js";
import { classifyForSummary } from "../src/reports/shared/classify.js";
import { buildScheduleC3, resolvePortfolioYear } from "../src/reports/scheduleC3/build.js";

const here = dirname(fileURLToPath(import.meta.url));
const MASTER_PATH = resolve(here, "../../samples/Inv Portfolio 28.02.2026.xlsx");
const hasMaster = existsSync(MASTER_PATH);

// Golden values from `Page 22 - Sch C3.xlsx` Schedule C3 sheet.
const GOLDEN_2026 = {
  grandTotal: "8422495449.95",
  rowCount: 18,
  summary: {
    fixedDeposits: "5668195449.95",
    repos: "2000000000",
    debentures: "754300000",
    total: "8422495449.95",
  },
  months: ["March", "April", "June", "July", "August", "September"],
  monthTotals: {
    March: "1000000000",
    April: "1880520547.94",
    June: "1137674902.01",
    July: "1500000000",
    August: "2650000000",
    September: "254300000",
  },
};

describe("classifyForSummary", () => {
  it("maps FD and Repo correctly", () => {
    expect(classifyForSummary("FD")).toBe("fixedDeposits");
    expect(classifyForSummary("Repo")).toBe("repos");
  });

  it("maps bond types to debentures bucket", () => {
    for (const t of ["Debenture", "Sustainable Bond", "Blue Bond", "GSS Bond", "T/Bond"]) {
      expect(classifyForSummary(t)).toBe("debentures");
    }
  });
});

describe.skipIf(!hasMaster)("Schedule C3 golden (2026)", () => {
  it("uses portfolio header year by default", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    expect(resolvePortfolioYear(master)).toBe(2026);
    const report = buildScheduleC3(master);
    expect(report.title).toBe("Investments to be matured in 2026 (Month wise)");
  });

  it("matches reference grand total and row count", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC3(master);

    expect(report.rows).toHaveLength(GOLDEN_2026.rowCount);
    expect(report.grandTotal.toFixed(2)).toBe(Number(GOLDEN_2026.grandTotal).toFixed(2));
    expect(report.title).toBe("Investments to be matured in 2026 (Month wise)");
  });

  it("matches summary cross-tab totals", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC3(master);
    const { totals } = report.summary;

    expect(totals.fixedDeposits.toFixed(2)).toBe(
      Number(GOLDEN_2026.summary.fixedDeposits).toFixed(2),
    );
    expect(totals.repos.toFixed(2)).toBe(Number(GOLDEN_2026.summary.repos).toFixed(2));
    expect(totals.debentures.toFixed(2)).toBe(
      Number(GOLDEN_2026.summary.debentures).toFixed(2),
    );
    expect(totals.total.toFixed(2)).toBe(Number(GOLDEN_2026.summary.total).toFixed(2));
  });

  it("matches per-month totals and month names", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC3(master);

    expect(report.summary.months.map((m) => m.monthName)).toEqual(GOLDEN_2026.months);

    for (const m of report.summary.months) {
      const expected =
        GOLDEN_2026.monthTotals[m.monthName as keyof typeof GOLDEN_2026.monthTotals];
      expect(m.total.toFixed(2), m.monthName).toBe(Number(expected).toFixed(2));
    }
  });

  it("places month subtotals on the last row of each month group", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC3(master);

    const withSubtotal = report.rows.filter((r) => r.monthSubtotal !== undefined);
    expect(withSubtotal).toHaveLength(GOLDEN_2026.months.length);

    for (const row of withSubtotal) {
      expect(row.monthSubtotal!.toNumber()).toBeGreaterThan(0);
    }

    // March: single Repo row.
    const march = report.rows.find((r) => r.fileNo === "705");
    expect(march?.monthSubtotal?.toFixed(2)).toBe("1000000000.00");

    // April: last row is 605 (People's Bank).
    const aprilLast = report.rows.find((r) => r.fileNo === "605");
    expect(aprilLast?.monthSubtotal?.toFixed(2)).toBe("1880520547.94");
  });

  it("summary column totals equal grand total", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC3(master);
    expect(report.summary.totals.total.toFixed(2)).toBe(report.grandTotal.toFixed(2));
  });
});
