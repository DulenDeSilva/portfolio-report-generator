import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { money } from "../src/core/money.js";
import { parseMasterFile } from "../src/core/parseMaster.js";
import type { Holding, MasterPortfolio, SectionKind } from "../src/core/types.js";
import { buildScheduleC3, resolvePortfolioYear } from "../src/reports/scheduleC3/build.js";
import { summaryTypeKey, summaryTypeLabel } from "../src/reports/scheduleC3/summaryLabels.js";

const here = dirname(fileURLToPath(import.meta.url));
const MASTER_PATH = resolve(here, "../../samples/Inv Portfolio 28.02.2026.xlsx");
const hasMaster = existsSync(MASTER_PATH);

// Full-year figures from `Page 22 - Sch C3.xlsx`, before the as-at cutoff.
// The report keeps maturities after the as-at date through the end of that year.
const GOLDEN_2026 = {
  grandTotal: "8422495449.95",
  rowCount: 18,
  summaryTypes: ["FD", "Repo", "Debenture"],
  summaryTotalsByType: {
    FD: "5668195449.95",
    Repo: "2000000000",
    Debenture: "754300000",
  },
  summaryTotal: "8422495449.95",
  months: ["March", "April", "June", "July", "August", "September"],
  monthTotals: {
    March: "1000000000",
    April: "1880520547.94",
    June: "1137674902.01",
    July: "1500000000",
    August: "2650000000",
    September: "254300000",
  },
  aprilByType: {
    FD: "1380520547.94",
    Debenture: "500000000",
  },
};

describe("summaryTypeLabel", () => {
  it("maps common portfolio types to board labels", () => {
    expect(summaryTypeLabel("FD")).toBe("Fixed Deposits");
    expect(summaryTypeLabel("Repo")).toBe("Repos");
    expect(summaryTypeLabel("Debenture")).toBe("Debentures");
  });

  it("rolls debenture variants into the Debentures column", () => {
    expect(summaryTypeKey("FD")).toBe("FD");
    expect(summaryTypeKey("Repo")).toBe("Repo");
    expect(summaryTypeKey("Debenture")).toBe("Debenture");
    expect(summaryTypeKey("GSS+ Bond")).toBe("Debenture");
    expect(summaryTypeKey("Blue Bond")).toBe("Debenture");
    expect(summaryTypeKey("Sustainable Bond")).toBe("Debenture");
    expect(summaryTypeKey("Green Bond")).toBe("Debenture");
  });
});

function holding(maturity: string, amount: string): Holding {
  const [y, m, d] = maturity.split("-").map(Number);
  return {
    fileNo: "1",
    institution: "DFCC Bank",
    type: "FD",
    amount: money(amount),
    maturityDate: new Date(Date.UTC(y, m - 1, d)),
    section: "FIXED_DEPOSITS" as SectionKind,
    sourceRow: 1,
  };
}

function master(asAt: string, holdings: Holding[]): MasterPortfolio {
  const [y, m, d] = asAt.split("-").map(Number);
  return {
    entity: "The Mercantile Service Provident Society",
    asAtLabel: "15th June 2026",
    asAtDate: new Date(Date.UTC(y, m - 1, d)),
    sheetName: "Schedule - B",
    holdings,
    blockSubtotals: [],
    couponRules: [],
    sections: [],
    summary: { comparisons: [] },
  };
}

describe("Schedule C3 maturity window", () => {
  it("keeps this year's maturities after the as-at date through year end", () => {
    const report = buildScheduleC3(
      master("2026-06-15", [
        holding("2026-06-10", "100"),
        holding("2026-06-15", "50"),
        holding("2026-06-30", "80"),
        holding("2026-12-31", "20"),
        holding("2025-12-01", "10"),
        holding("2027-01-01", "10"),
      ]),
    );

    expect(report.rows.map((r) => r.maturityDate.toISOString().slice(0, 10))).toEqual([
      "2026-06-30",
      "2026-12-31",
    ]);
    expect(report.grandTotal.toFixed(2)).toBe("100.00");
    expect(report.summary.months.map((m) => m.monthName)).toEqual(["June", "December"]);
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

  it("includes only investment types maturing this year", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC3(master);

    expect(report.summary.types.map((t) => t.type)).toEqual(GOLDEN_2026.summaryTypes);
    expect(report.summary.types.map((t) => t.label)).toEqual([
      "Fixed Deposits",
      "Repos",
      "Debentures",
    ]);
  });

  it("matches summary cross-tab totals by type", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC3(master);

    for (const [type, expected] of Object.entries(GOLDEN_2026.summaryTotalsByType)) {
      expect(report.summary.totalsByType[type].toFixed(2)).toBe(Number(expected).toFixed(2));
    }
    expect(report.summary.total.toFixed(2)).toBe(Number(GOLDEN_2026.summaryTotal).toFixed(2));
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

  it("leaves zero-type cells empty in month breakdown", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC3(master);
    const march = report.summary.months.find((m) => m.monthName === "March")!;
    expect(march.byType.Repo.toFixed(2)).toBe("1000000000.00");
    expect(march.byType.FD.isZero()).toBe(true);
    expect(march.byType.Debenture.isZero()).toBe(true);
  });

  it("matches April split across FD and Debenture", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC3(master);
    const april = report.summary.months.find((m) => m.monthName === "April")!;
    expect(april.byType.FD.toFixed(2)).toBe(Number(GOLDEN_2026.aprilByType.FD).toFixed(2));
    expect(april.byType.Debenture.toFixed(2)).toBe(
      Number(GOLDEN_2026.aprilByType.Debenture).toFixed(2),
    );
    expect(april.byType.Repo.isZero()).toBe(true);
  });

  it("places month subtotals on the last row of each month group", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC3(master);

    const withSubtotal = report.rows.filter((r) => r.monthSubtotal !== undefined);
    expect(withSubtotal).toHaveLength(GOLDEN_2026.months.length);

    for (const row of withSubtotal) {
      expect(row.monthSubtotal!.toNumber()).toBeGreaterThan(0);
    }

    const march = report.rows.find((r) => r.fileNo === "705");
    expect(march?.monthSubtotal?.toFixed(2)).toBe("1000000000.00");

    const aprilLast = report.rows.find((r) => r.fileNo === "605");
    expect(aprilLast?.monthSubtotal?.toFixed(2)).toBe("1880520547.94");
  });

  it("summary column totals equal grand total", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC3(master);
    expect(report.summary.total.toFixed(2)).toBe(report.grandTotal.toFixed(2));
  });
});
