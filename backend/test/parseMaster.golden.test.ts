import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { formatMoney } from "../src/core/money.js";
import { parseMasterFile } from "../src/core/parseMaster.js";
import { reconcileMaster } from "../src/core/reconcile.js";
import type { MasterPortfolio } from "../src/core/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const MASTER_PATH = resolve(here, "../../samples/Inv Portfolio 28.02.2026.xlsx");
const COLOUR_PATH = resolve(
  here,
  "../../samples/Page 6 - 9 - Sch B - Inv Port. 31.12.2025 - colour (1).xlsx",
);
const hasMaster = existsSync(MASTER_PATH);
const hasColour = existsSync(COLOUR_PATH);
const C3_OUTPUT_PATH = resolve(here, "../../samples/Page 22 - Sch C3.xlsx");
const hasC3Output = existsSync(C3_OUTPUT_PATH);

// Golden values verified directly from the master file (see PROJECT_CONTEXT §3.1).
const GOLDEN = {
  sections: {
    FIXED_DEPOSITS: "16970358967.03",
    REPOS: "2000000000",
    DEBENTURES: "6603901000",
    TREASURY_BONDS: "3415950329",
  },
  totalInvestments: "28990210296.03",
  savings: "1239402702.93",
  subTotal: "30229612998.96",
  loans: "6261934139.80",
  totalPortfolio: "36491547138.76",
};

describe.skipIf(!hasMaster)("master golden file", () => {
  let master: MasterPortfolio;

  it("parses the workbook", async () => {
    master = await parseMasterFile(MASTER_PATH);
    expect(master.entity).toMatch(/Mercantile Service Provident Society/i);
    expect(master.asAtLabel).toMatch(/2026/);
    expect(master.holdings.length).toBeGreaterThan(80);
    expect(master.sections).toHaveLength(4);
  });

  it("each section's holdings sum to its declared total", async () => {
    master ??= await parseMasterFile(MASTER_PATH);
    for (const s of master.sections) {
      expect(
        s.computedTotal.toFixed(2),
        `section ${s.label} computed vs declared`,
      ).toBe(s.declaredTotal.toFixed(2));
    }
  });

  it("matches golden section totals", async () => {
    master ??= await parseMasterFile(MASTER_PATH);
    for (const s of master.sections) {
      const golden = GOLDEN.sections[s.kind];
      expect(s.declaredTotal.toFixed(2), s.label).toBe(Number(golden).toFixed(2));
    }
  });

  it("matches golden summary chain", async () => {
    master ??= await parseMasterFile(MASTER_PATH);
    expect(master.summary.totalInvestments?.toFixed(2)).toBe(Number(GOLDEN.totalInvestments).toFixed(2));
    expect(master.summary.savings?.toFixed(2)).toBe(Number(GOLDEN.savings).toFixed(2));
    expect(master.summary.subTotal?.toFixed(2)).toBe(Number(GOLDEN.subTotal).toFixed(2));
    expect(master.summary.loans?.toFixed(2)).toBe(Number(GOLDEN.loans).toFixed(2));
    expect(master.summary.totalPortfolio?.toFixed(2)).toBe(Number(GOLDEN.totalPortfolio).toFixed(2));
  });

  it("fully reconciles", async () => {
    master ??= await parseMasterFile(MASTER_PATH);
    const recon = reconcileMaster(master);
    const detail = recon.failures
      .map((f) => `${f.name}: diff ${formatMoney(f.difference)}`)
      .join("; ");
    expect(recon.ok, detail).toBe(true);
  });

  it("captures special holdings (Repo, GSS Bond, ISIN-bearing T/Bond)", async () => {
    master ??= await parseMasterFile(MASTER_PATH);

    const repo705 = master.holdings.find((h) => h.fileNo === "705");
    expect(repo705?.type).toBe("Repo");
    expect(repo705?.section).toBe("REPOS");
    expect(repo705?.amount.toFixed(2)).toBe("1000000000.00");

    const gss = master.holdings.find((h) => h.type === "GSS Bond");
    expect(gss?.fileNo).toBe("704");
    expect(gss?.section).toBe("DEBENTURES");

    const tbond = master.holdings.find((h) => h.type === "T/Bond" && h.isin);
    expect(tbond?.isin).toMatch(/^LKK/);
    expect(tbond?.couponRate).toBeCloseTo(0.12, 5);
  });

  it("parses the coupon-rate note", async () => {
    master ??= await parseMasterFile(MASTER_PATH);
    expect(master.couponRules.length).toBeGreaterThanOrEqual(1);
    expect(master.couponRules.some((r) => Math.abs(r.rate - 0.12) < 1e-9)).toBe(true);
  });
});

describe.skipIf(!hasColour)("colour variant master (Dec 2025)", () => {
  it("parses all four sections and reconciles", async () => {
    const master = await parseMasterFile(COLOUR_PATH);
    expect(master.sheetName).toBe("Schedule - B");
    expect(master.asAtLabel).toMatch(/December 2025/i);
    expect(master.sections).toHaveLength(4);
    expect(master.sections.map((s) => s.kind)).toEqual([
      "FIXED_DEPOSITS",
      "REPOS",
      "TREASURY_BONDS",
      "DEBENTURES",
    ]);
    const recon = reconcileMaster(master);
    expect(recon.ok, recon.failures.map((f) => f.name).join("; ")).toBe(true);
  });

  it("auto-selects Schedule - B over Sheet1", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(COLOUR_PATH);
    const { listWorksheetScores } = await import("../src/core/parseMaster.js");
    const scores = listWorksheetScores(wb);
    expect(scores.length).toBeGreaterThanOrEqual(1);
    expect(scores[0].name).toBe("Schedule - B");
    expect(scores[0].dataRows).toBeGreaterThan(50);
  });
});

describe.skipIf(!hasC3Output)("report output workbook (not a master upload)", () => {
  it("reads holdings from an embedded calculation sheet when section totals are absent", async () => {
    const master = await parseMasterFile(C3_OUTPUT_PATH);
    expect(master.sheetName).not.toBe("Schedule C3");
    expect(master.holdings.length).toBeGreaterThan(20);
  });
});
