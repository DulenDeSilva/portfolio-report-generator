import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import type { Money } from "../src/core/money.js";
import { parseMasterFile } from "../src/core/parseMaster.js";
import type { MasterPortfolio } from "../src/core/types.js";
import { buildScheduleC4 } from "../src/reports/scheduleC4/build.js";
import { buildScheduleC5 } from "../src/reports/scheduleC5/build.js";
import { buildScheduleC6 } from "../src/reports/scheduleC6/build.js";
import { buildScheduleC6i } from "../src/reports/scheduleC6i/build.js";
import { buildScheduleH } from "../src/reports/scheduleH/build.js";

const here = dirname(fileURLToPath(import.meta.url));
const MASTER_PATH = resolve(here, "../../samples/Inv Portfolio 28.02.2026.xlsx");
const hasMaster = existsSync(MASTER_PATH);

/** Rupee-level equality (absorbs T-bond rounding noise in the source sheet). */
function near(got: Money, expected: string | number, tol = 1): void {
  expect(got.minus(expected).abs().toNumber()).toBeLessThanOrEqual(tol);
}

describe.skipIf(!hasMaster)("new schedules golden (C4/C5/C6/C6i/H)", () => {
  let master: MasterPortfolio;
  beforeAll(async () => {
    master = await parseMasterFile(MASTER_PATH);
  });

  // ---- Schedule C4: Period wise ----
  describe("Schedule C4", () => {
    const YEARS: Record<number, string> = {
      2026: "8422495449.95",
      2027: "6185574279.26",
      2028: "3485914306.82",
      2029: "1795263526",
      2030: "3034662526",
      2031: "3317292526",
      2032: "566952526",
      2033: "284662526",
      2034: "284662526",
      2035: "758742526",
      2036: "284662526",
      2037: "284662526",
      2038: "284662526",
    };

    it("year totals match the sheet", () => {
      const r = buildScheduleC4(master);
      const got = Object.fromEntries(r.years.map((y) => [y.year, y.amount.toFixed(2)]));
      for (const [year, exp] of Object.entries(YEARS)) {
        expect(got[Number(year)], `year ${year}`).toBe(Number(exp).toFixed(2));
      }
    });

    it("totals + loans comparison", () => {
      const r = buildScheduleC4(master);
      near(r.totalInvestments, "28990210296.03");
      near(r.totalPortfolio, "36491547138.76");
      near(r.loansComparison.current, "6261934139.80");
      near(r.loansComparison.prior!, "6051920826", 1);
      // Sheet shows an increase of ~210,013,314.
      near(r.loansComparison.increase!, "210013314", 1);
    });
  });

  // ---- Schedule C5: FDs by institution ----
  describe("Schedule C5", () => {
    it("institutions, ascending amounts, shares", () => {
      const r = buildScheduleC5(master);
      near(r.grandTotal, "16970358966.77");
      expect(r.rows.map((x) => x.institution)).toEqual([
        "Seylan Bank",
        "Bank of Ceylon",
        "National Savings Bank",
        "National Development Bank",
        "DFCC Bank",
        "People's Bank",
      ]);
      const byName = Object.fromEntries(r.rows.map((x) => [x.institution, x]));
      near(byName["People's Bank"].amount, "5665604748");
      expect(byName["People's Bank"].share).toBeCloseTo(0.33385, 4);
      expect(r.rows.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1, 6);
    });

    it("merges optional ratings by institution", () => {
      const r = buildScheduleC5(master, {
        ratings: { "People's Bank": { prior: "AA-", current: "AA-" } },
      });
      const peoples = r.rows.find((x) => x.institution === "People's Bank")!;
      expect(peoples.currentRating).toBe("AA-");
    });
  });

  // ---- Schedule C6: Debentures by institution ----
  describe("Schedule C6", () => {
    it("institutions, ascending amounts, shares", () => {
      const r = buildScheduleC6(master);
      near(r.grandTotal, "6603901000");
      expect(r.rows.map((x) => x.institution)).toEqual([
        "Seylan Bank",
        "Sampath Bank",
        "Hatton National Bank",
        "DFCC Bank",
      ]);
      const dfcc = r.rows.find((x) => x.institution === "DFCC Bank")!;
      near(dfcc.amount, "3060601000");
      expect(dfcc.share).toBeCloseTo(0.46345, 4);
    });
  });

  // ---- Schedule C6i: Debenture maturities ----
  describe("Schedule C6i", () => {
    const YEARS: Record<number, string> = {
      2026: "754300000",
      2028: "1000000000",
      2029: "310601000",
      2030: "750000000",
      2031: "3032630000",
      2032: "282290000",
      2035: "474080000",
    };

    it("year groups and grand total", () => {
      const r = buildScheduleC6i(master);
      near(r.grandTotal, "6603901000");
      const got = Object.fromEntries(r.groups.map((g) => [g.year, g.subtotal.toFixed(2)]));
      for (const [year, exp] of Object.entries(YEARS)) {
        expect(got[Number(year)], `year ${year}`).toBe(Number(exp).toFixed(2));
      }
      // Chart mirrors the year subtotals.
      expect(r.chart.map((c) => c.year)).toEqual(r.groups.map((g) => g.year));
    });
  });

  // ---- Schedule H: Govt vs Commercial ----
  describe("Schedule H", () => {
    it("block subtotals match the sheet", () => {
      const r = buildScheduleH(master);
      near(r.government.subtotal, "14782806857.82", 1);
      near(r.commercialFixedDeposits.subtotal, "7103502437.95");
      near(r.commercialRepos.subtotal, "500000000");
      near(r.commercialDebentures.subtotal, "6603901000");
      near(r.savings.amount, "1239402702.93");
      near(r.totalInvestments, "30229612998.96", 1);
      near(r.totalPortfolio, "36491547138.76", 1);
    });

    it("percentage bases: col I over portfolio, col J over investments", () => {
      const r = buildScheduleH(master);
      expect(r.government.pctPortfolio).toBeCloseTo(0.40510, 4);
      expect(r.government.pctInvestments).toBeCloseTo(0.48902, 4);
      expect(r.commercialFixedDeposits.pctPortfolio).toBeCloseTo(0.19466, 4);
      // Investment + savings shares (col J) sum to 1.
      const jSum =
        r.government.pctInvestments +
        r.commercialFixedDeposits.pctInvestments +
        r.commercialRepos.pctInvestments +
        r.commercialDebentures.pctInvestments +
        r.savings.pctInvestments;
      expect(jSum).toBeCloseTo(1, 5);
      // Pie slices (share of portfolio) sum to 1.
      expect(r.chart.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1, 5);
    });

    it("treasury bonds are government; debentures are commercial", () => {
      const r = buildScheduleH(master);
      expect(r.government.treasuryBonds.greaterThan(0)).toBe(true);
      expect(r.commercialDebentures.rows.length).toBeGreaterThan(0);
      // Government FDs are exactly the three state banks.
      expect(r.government.fixedDeposits.map((x) => x.institution).sort()).toEqual([
        "Bank of Ceylon",
        "National Savings Bank",
        "People's Bank",
      ]);
    });
  });
});
