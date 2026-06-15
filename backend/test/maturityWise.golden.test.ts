import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseMasterFile } from "../src/core/parseMaster.js";
import { buildMaturityWise } from "../src/reports/maturityWise/build.js";

const here = dirname(fileURLToPath(import.meta.url));
const MASTER_PATH = resolve(here, "../../samples/Inv Portfolio 28.02.2026.xlsx");
const hasMaster = existsSync(MASTER_PATH);

// Verified year subtotals (PROJECT_CONTEXT §4) — built from the master file.
const GOLDEN_YEARS: Record<number, string> = {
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

const GOLDEN_FOOTER = {
  subtotal: "28990210296.03",
  savings: "1239402702.93",
  loans: "6261934139.80",
  totalPortfolio: "36491547138.76",
};

describe.skipIf(!hasMaster)("Maturity Date wise golden", () => {
  it("groups by year with verified subtotals", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildMaturityWise(master, { pageNumber: 22 });

    const got = Object.fromEntries(report.groups.map((g) => [g.year, g.subtotal.toFixed(2)]));
    for (const [year, expected] of Object.entries(GOLDEN_YEARS)) {
      expect(got[Number(year)], `year ${year}`).toBe(Number(expected).toFixed(2));
    }
  });

  it("covers exactly years 2026..2038 in ascending order", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildMaturityWise(master, { pageNumber: 22 });
    expect(report.groups.map((g) => g.year)).toEqual(
      Object.keys(GOLDEN_YEARS).map(Number).sort((a, b) => a - b),
    );
  });

  it("rows within each year are sorted ascending by maturity date", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildMaturityWise(master, { pageNumber: 22 });
    for (const g of report.groups) {
      for (let i = 1; i < g.rows.length; i++) {
        expect(g.rows[i].maturityDate.getTime()).toBeGreaterThanOrEqual(
          g.rows[i - 1].maturityDate.getTime(),
        );
      }
    }
  });

  it("subtotal of all years equals Total Investments and the footer chain holds", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildMaturityWise(master, { pageNumber: 22 });

    expect(report.footer.subtotal.toFixed(2)).toBe(Number(GOLDEN_FOOTER.subtotal).toFixed(2));
    expect(report.footer.savings?.toFixed(2)).toBe(Number(GOLDEN_FOOTER.savings).toFixed(2));
    expect(report.footer.loans?.toFixed(2)).toBe(Number(GOLDEN_FOOTER.loans).toFixed(2));
    expect(report.footer.totalPortfolio?.toFixed(2)).toBe(
      Number(GOLDEN_FOOTER.totalPortfolio).toFixed(2),
    );

    // subtotal + savings + loans = total portfolio
    const chain = report.footer.subtotal
      .plus(report.footer.savings!)
      .plus(report.footer.loans!);
    expect(chain.toFixed(2)).toBe(report.footer.totalPortfolio!.toFixed(2));
  });

  it("excludes Savings A/C and Loans from the year groups", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildMaturityWise(master, { pageNumber: 22 });
    const allRows = report.groups.flatMap((g) => g.rows);
    expect(allRows.some((r) => /savings/i.test(r.institution))).toBe(false);
    expect(allRows.some((r) => /loans/i.test(r.institution))).toBe(false);
  });

  it("includes Repo, GSS Bond and T/Bond holdings", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildMaturityWise(master, { pageNumber: 22 });
    const allRows = report.groups.flatMap((g) => g.rows);
    expect(allRows.some((r) => r.type === "Repo")).toBe(true);
    expect(allRows.some((r) => r.type === "GSS Bond")).toBe(true);
    expect(allRows.some((r) => r.type === "T/Bond")).toBe(true);
  });
});
