import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { formatMoney } from "../src/core/money.js";
import { parseMasterFile } from "../src/core/parseMaster.js";
import { buildScheduleC2i } from "../src/reports/scheduleC2i/build.js";

const here = dirname(fileURLToPath(import.meta.url));
const MASTER_PATH = resolve(here, "../../samples/Inv Portfolio 28.02.2026.xlsx");
const hasMaster = existsSync(MASTER_PATH);

// Golden values from Page 21 - Sch C (2) i colour workbook (Pie Chart sheet).
const GOLDEN = {
  grandTotal: "36491547138.76",
  rateBands: {
    "7% <= 8%": "2750000000.00",
    "8% <= 9%": "2877077604.94",
    "9% <= 10%": "4432630000.00",
    "12% <= 13%": "5070250329.00",
    "30% <= 31%": "3617079317.08",
  },
  pieGrouped: {
    "5% <= 10%": "10059707604.94",
    "10% <= 14%": "18329676016.74",
  },
};

describe.skipIf(!hasMaster)("Schedule C(2)i golden", () => {
  it("matches grand total and key rate bands from the sample", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC2i(master, { pageNumber: 21 });

    expect(report.grandTotal.toFixed(2)).toBe(Number(GOLDEN.grandTotal).toFixed(2));
    expect(report.scheduleLabel).toContain("C (2) i");

    for (const [band, expected] of Object.entries(GOLDEN.rateBands)) {
      const slice = report.pieFine.find((s) => s.label === band);
      expect(slice, `band ${band}`).toBeDefined();
      expect(slice!.amount.toFixed(2)).toBe(Number(expected).toFixed(2));
    }
  });

  it("builds grouped pie slices that sum to grand total", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC2i(master, { pageNumber: 21 });
    const pieSum = report.pieGrouped.reduce((s, p) => s + p.amount.toNumber(), 0);
    expect(pieSum.toFixed(2)).toBe(report.grandTotal.toFixed(2));

    for (const [label, expected] of Object.entries(GOLDEN.pieGrouped)) {
      const slice = report.pieGrouped.find((p) => p.label === label);
      expect(slice, `group ${label}`).toBeDefined();
      expect(slice!.amount.toFixed(2)).toBe(Number(expected).toFixed(2));
    }
  });

  it("builds all five workbook sheets", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildScheduleC2i(master, { pageNumber: 21 });
    const { renderScheduleC2iExcelBuffer } = await import("../src/reports/scheduleC2i/index.js");
    const xlsx = await renderScheduleC2iExcelBuffer(report);
    expect(xlsx.length).toBeGreaterThan(5000);
    expect(report.calculationRows.length).toBeGreaterThan(50);

    const ExcelJS = await import("exceljs");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsx);
    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      "Sheet1",
      "calculation sheet",
      "Calculation ",
      "Sheet2",
      "Pie Chart - pg 21",
    ]);
  });
});
