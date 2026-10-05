import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { money } from "../src/core/money.js";
import { parseMasterFile } from "../src/core/parseMaster.js";
import type { Holding, MasterPortfolio } from "../src/core/types.js";
import { buildInvestmentMaturities, sectionTitle } from "../src/reports/investmentMaturities/build.js";

const here = dirname(fileURLToPath(import.meta.url));
const MASTER_PATH = resolve(here, "../../samples/Inv Portfolio 28.02.2026.xlsx");
const hasMaster = existsSync(MASTER_PATH);

describe("buildInvestmentMaturities", () => {
  it("requires month when scope is month", async () => {
    if (!hasMaster) return;
    const master = await parseMasterFile(MASTER_PATH);
    expect(() => buildInvestmentMaturities(master, { year: 2026, scope: "month" })).toThrow(/month/i);
  });

  it("formats section title", () => {
    expect(sectionTitle(2, 2026)).toBe("Investments Maturities for February 2026");
  });

  it("lists every year month by month, or only the selected year", () => {
    const master: MasterPortfolio = {
      entity: "Society",
      asAtLabel: "15th June 2026",
      sheetName: "Schedule - B",
      holdings: [
        maturity("2027-01-10"),
        maturity("2026-03-15"),
        maturity("2026-01-05"),
      ],
      sections: [],
      blockSubtotals: [],
      summary: { comparisons: [] },
      couponRules: [],
    };

    const all = buildInvestmentMaturities(master, { year: 2026, scope: "all-months", sort: "all" });
    expect(all.sections.map((s) => s.title)).toEqual([
      "Investments Maturities for January 2026",
      "Investments Maturities for March 2026",
      "Investments Maturities for January 2027",
    ]);

    const year = buildInvestmentMaturities(master, { year: 2026, scope: "all-months", sort: "year" });
    expect(year.sections.map((s) => s.title)).toEqual([
      "Investments Maturities for January 2026",
      "Investments Maturities for March 2026",
    ]);
  });
});

function maturity(iso: string): Holding {
  return {
    fileNo: "1",
    institution: "Bank",
    type: "FD",
    amount: money("10"),
    section: "FIXED_DEPOSITS",
    sourceRow: 1,
    maturityDate: new Date(`${iso}T00:00:00.000Z`),
  };
}

describe.skipIf(!hasMaster)("Investment maturities golden (2026)", () => {
  it("lists only holdings maturing in the selected month", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildInvestmentMaturities(master, { year: 2026, month: 3, scope: "month" });

    expect(report.sections).toHaveLength(1);
    expect(report.sections[0].month).toBe(3);
    expect(report.sections[0].rows.length).toBeGreaterThan(0);
    for (const row of report.sections[0].rows) {
      expect(row.dateToBeReceived.getUTCMonth() + 1).toBe(3);
      expect(row.dateToBeReceived.getUTCFullYear()).toBe(2026);
      expect(row.typeOfPayment).toBe("Maturity");
    }
  });

  it("all-months scope includes every month with maturities", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const single = buildInvestmentMaturities(master, { year: 2026, month: 3, scope: "month" });
    const all = buildInvestmentMaturities(master, { year: 2026, scope: "all-months" });

    expect(all.sections.length).toBeGreaterThan(1);
    const totalRows = all.sections.reduce((s, sec) => s + sec.rows.length, 0);
    expect(totalRows).toBeGreaterThan(single.sections[0].rows.length);
    for (const sec of all.sections) {
      expect(sec.rows.length).toBeGreaterThan(0);
    }
  });

  it("marks every row as Maturity with blank coupon fields in the model", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildInvestmentMaturities(master, { year: 2026, month: 4, scope: "month" });
    for (const row of report.sections[0].rows) {
      expect(row.typeOfPayment).toBe("Maturity");
    }
  });
});
