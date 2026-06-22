import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseMasterFile } from "../src/core/parseMaster.js";
import { buildMaturityWise } from "../src/reports/maturityWise/build.js";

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

describe.skipIf(!hasMaster)("Maturity Date wise golden", () => {
  it("includes all holdings with a maturity date sorted by date", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildMaturityWise(master);
    const withMaturity = master.holdings.filter((h) => h.maturityDate);
    expect(report.rows).toHaveLength(withMaturity.length);
    for (let i = 1; i < report.rows.length; i++) {
      expect(report.rows[i].maturityDate.getTime()).toBeGreaterThanOrEqual(
        report.rows[i - 1].maturityDate.getTime(),
      );
    }
  });

  it("matches golden year subtotals", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildMaturityWise(master);
    expect(report.years).toHaveLength(Object.keys(GOLDEN_YEAR_TOTALS).length);
    for (const yg of report.years) {
      const expected = GOLDEN_YEAR_TOTALS[yg.year];
      expect(expected, `year ${yg.year}`).toBeDefined();
      expect(yg.subtotal.toFixed(2)).toBe(Number(expected).toFixed(2));
    }
  });

  it("year subtotals sum to total investments", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildMaturityWise(master);
    const sumYears = report.years.reduce((s, y) => s + y.subtotal.toNumber(), 0);
    expect(sumYears.toFixed(2)).toBe(report.investmentsTotal.toFixed(2));
    expect(report.investmentsTotal.toFixed(2)).toBe("28990210296.03");
  });

  it("places year subtotal on the last row of each year group", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildMaturityWise(master);
    const withSub = report.rows.filter((r) => r.yearSubtotal !== undefined);
    expect(withSub).toHaveLength(report.years.length);
  });

  it("includes footer totals from master", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildMaturityWise(master);
    expect(report.footer.savings?.toFixed(2)).toBe("1239402702.93");
    expect(report.footer.totalPortfolio?.toFixed(2)).toBe("36491547138.76");
  });

  it("includes portfolio breakdown for summary table and chart", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildMaturityWise(master);
    const { portfolioBreakdown: b } = report;
    expect(b.lines).toHaveLength(6);
    expect(b.lines[0].label).toBe("Fixed Deposits");
    expect(Math.round(b.lines[0].amount.toNumber())).toBe(16_970_358_967);
    expect(b.lines[1].label).toBe("Repo");
    expect(Math.round(b.lines[1].amount.toNumber())).toBe(2_000_000_000);
    expect(Math.round(b.lines[2].amount.toNumber())).toBe(3_415_950_329);
    expect(Math.round(b.lines[3].amount.toNumber())).toBe(6_603_901_000);
    expect(Math.round(b.lines[4].amount.toNumber())).toBe(6_261_934_140);
    expect(Math.round(b.lines[5].amount.toNumber())).toBe(1_239_402_703);
    expect(Math.round(b.total.toNumber())).toBe(36_491_547_139);
    expect(b.lines[0].share).toBeCloseTo(0.465, 2);
  });
});
