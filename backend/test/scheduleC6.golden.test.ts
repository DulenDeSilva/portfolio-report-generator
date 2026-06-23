import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseMasterFile } from "../src/core/parseMaster.js";
import { buildScheduleC6 } from "../src/reports/scheduleC6/build.js";

const here = dirname(fileURLToPath(import.meta.url));
const GRID_V3_PATH = resolve(
  here,
  "../../samples/Inv Portfolio 28.02.2026 - Standard Template (with ISIN) - grid-v3.xlsx",
);
const LEGACY_PATH = resolve(here, "../../samples/Inv Portfolio 28.02.2026.xlsx");
const MASTER_PATH = existsSync(GRID_V3_PATH) ? GRID_V3_PATH : LEGACY_PATH;
const hasMaster = existsSync(MASTER_PATH);

describe.skipIf(!hasMaster)("Schedule C6 golden (Debentures by institution)", () => {
  it("groups debentures by institution sorted by lowest % share first", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC6(master);

    expect(report.rows.length).toBe(3);
    expect(report.grandTotal.toFixed(2)).toBe("3261010000.00");
    expect(report.title).toContain("Population of Debentures by Institution wise");
    expect(report.scheduleLabel).toBe("Schedule - B (6)");

    for (let i = 1; i < report.rows.length; i++) {
      expect(report.rows[i]!.share).toBeGreaterThanOrEqual(report.rows[i - 1]!.share);
    }

    const seylan = report.rows.find((r) => r.institution === "Seylan Bank");
    expect(seylan).toBeDefined();
    expect(seylan!.amount.toFixed(2)).toBe("974080000.00");
    expect(seylan!.share).toBeCloseTo(0.2987, 3);

    expect(report.rows.some((r) => r.institution === "DFCC Bank")).toBe(false);
  });

  it("excludes bond types that share the debentures sheet section", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const debentureHoldings = master.holdings.filter((h) => h.type.trim().toLowerCase() === "debenture");
    const bondHoldings = master.holdings.filter(
      (h) =>
        h.section === "DEBENTURES" &&
        !["debenture"].includes(h.type.trim().toLowerCase()),
    );

    expect(debentureHoldings).toHaveLength(5);
    expect(bondHoldings.length).toBeGreaterThan(0);

    const report = buildScheduleC6(master);
    const reportTotal = report.grandTotal.toNumber();
    const debentureOnlyTotal = debentureHoldings.reduce((s, h) => s + h.amount.toNumber(), 0);

    expect(reportTotal).toBe(debentureOnlyTotal);
    expect(reportTotal).not.toBe(
      bondHoldings.reduce((s, h) => s + h.amount.toNumber(), 0) + debentureOnlyTotal,
    );
  });
});
