import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { money } from "../src/core/money.js";
import type { Holding, MasterPortfolio } from "../src/core/types.js";
import { buildScheduleC4 } from "../src/reports/scheduleC4/build.js";
import { renderScheduleC4ExcelBuffer } from "../src/reports/scheduleC4/renderExcel.js";
import { renderScheduleC4PdfBuffer } from "../src/reports/scheduleC4/renderPdf.js";

function master(): MasterPortfolio {
  const holding: Holding = {
    fileNo: "",
    institution: "Bank of Ceylon",
    type: "FD",
    amount: money("100"),
    section: "FIXED_DEPOSITS",
    sourceRow: 1,
    maturityDate: new Date(Date.UTC(2027, 5, 30)),
  };
  return {
    entity: "The Mercantile Service Provident Society",
    asAtLabel: "15th June 2026",
    asAtDate: new Date(Date.UTC(2026, 5, 15)),
    sheetName: "Schedule - B",
    holdings: [holding],
    blockSubtotals: [],
    couponRules: [],
    sections: [],
    summary: { comparisons: [] },
  };
}

describe("Schedule C4 loans to members comparison", () => {
  it("labels a higher as-at balance as an increase", () => {
    const report = buildScheduleC4(master(), {
      loansAsAtDate: "2026-08-31",
      loansAsAtAmount: "6,480,221,631.22",
      loansCompareDate: "2026-06-15",
      loansCompareAmount: "6401188443",
    });

    expect(report.loansComparison?.asAtLabel).toBe("31.08.2026");
    expect(report.loansComparison?.compareLabel).toBe("15.06.2026");
    expect(report.loansComparison?.direction).toBe("Increase");
    expect(report.loansComparison?.difference.toFixed(2)).toBe("79033188.22");
  });

  it("labels a lower as-at balance as a decrease", () => {
    const report = buildScheduleC4(master(), {
      loansAsAtAmount: "100",
      loansCompareDate: "2025-12-31",
      loansCompareAmount: "250.50",
    });

    expect(report.loansComparison?.asAtLabel).toBe("15.06.2026");
    expect(report.loansComparison?.compareLabel).toBe("31.12.2025");
    expect(report.loansComparison?.direction).toBe("Decrease");
    expect(report.loansComparison?.difference.toFixed(2)).toBe("150.50");
  });

  it("omits the comparison when either balance is blank", () => {
    expect(buildScheduleC4(master()).loansComparison).toBeUndefined();
    expect(
      buildScheduleC4(master(), { loansAsAtAmount: "10" }).loansComparison,
    ).toBeUndefined();
  });

  it("renders the comparison under the chart in PDF and Excel", async () => {
    const report = buildScheduleC4(master(), {
      loansAsAtDate: "2026-02-28",
      loansAsAtAmount: "6261934140",
      loansCompareDate: "2025-12-31",
      loansCompareAmount: "6051920826",
    });
    const pdf = await renderScheduleC4PdfBuffer(report);
    const xlsx = await renderScheduleC4ExcelBuffer(report);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(xlsx.length).toBeGreaterThan(100);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsx);
    const sheet = wb.getWorksheet("Period wise")!;
    expect(sheet.getCell(1, 1).value).toBe("The Mercantile Service Provident Society");
    expect(sheet.getCell(1, 6).value).toBe("Schedule - B (4)");
    expect(sheet.getCell(2, 1).value).toBe("Total Investments as at 15th June 2026 - Period wise");
    expect(sheet.getCell(5, 3).border?.left?.style).toBe("thin");
    const labels = sheet.getColumn(2).values.map((value) => String(value ?? ""));
    expect(labels).toContain("Loans to Members");
    expect(labels).toContain("Increase");
  });

  it("prints the comparison as whole rupees", async () => {
    const report = buildScheduleC4(master(), {
      loansAsAtDate: "2026-09-15",
      loansAsAtAmount: "6508701637",
      loansCompareDate: "2026-06-15",
      loansCompareAmount: "6401188443",
    });
    const pdf = await renderScheduleC4PdfBuffer(report);
    const { PDFParse } = await import("pdf-parse");
    const parsed = await new PDFParse({ data: pdf }).getText();
    expect(parsed.text).toContain("Loans to Members");
    expect(parsed.text).toContain("As at 15.09.2026");
    expect(parsed.text).toContain("6,508,701,637");
    expect(parsed.text).toContain("As at 15.06.2026");
    expect(parsed.text).toContain("6,401,188,443");
    expect(parsed.text).toContain("Increase");
    expect(parsed.text).toContain("107,513,194");
    expect(parsed.text).not.toContain("6,508,701,637.00");
  });

  it("keeps the period-wise report on one page with the loans comparison", async () => {
    const holdings = Array.from({ length: 13 }, (_, i) => ({
      fileNo: "",
      institution: "Bank of Ceylon",
      type: "FD",
      amount: money("100"),
      section: "FIXED_DEPOSITS" as const,
      sourceRow: i + 1,
      maturityDate: new Date(Date.UTC(2026 + i, 5, 30)),
    }));
    const report = buildScheduleC4(
      { ...master(), holdings, asAtLabel: "15th September 2026" },
      {
        loansAsAtDate: "2026-09-15",
        loansAsAtAmount: "6508701637",
        loansCompareDate: "2026-06-15",
        loansCompareAmount: "6401188443",
      },
    );
    const pdf = await renderScheduleC4PdfBuffer(report);
    const { PDFParse } = await import("pdf-parse");
    const parsed = await new PDFParse({ data: pdf }).getText();
    expect(parsed.text).toContain("-- 1 of 1 --");
    expect(parsed.text).toContain("Increase");
    expect(parsed.text).not.toContain("-- 2 of 2 --");
  });
});
