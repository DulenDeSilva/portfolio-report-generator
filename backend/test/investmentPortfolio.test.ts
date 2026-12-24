import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { money } from "../src/core/money.js";
import { parseMasterWorkbook } from "../src/core/parseMaster.js";
import type { Holding, MasterPortfolio, SectionKind } from "../src/core/types.js";
import { buildInvestmentPortfolio } from "../src/reports/investmentPortfolio/build.js";
import { renderInvestmentPortfolioExcelBuffer } from "../src/reports/investmentPortfolio/renderExcel.js";
import { renderInvestmentPortfolioPdfBuffer } from "../src/reports/investmentPortfolio/renderPdf.js";

function holding(
  section: SectionKind,
  institution: string,
  amount: string,
  fileNo: string,
  type: string,
): Holding {
  return {
    fileNo,
    institution,
    type,
    amount: money(amount),
    section,
    sourceRow: 1,
    interestRate: 10,
    maturityDate: new Date(Date.UTC(2028, 4, 2)),
  };
}

function master(): MasterPortfolio {
  const holdings = [
    holding("FIXED_DEPOSITS", "DFCC Bank", "50.60", "2", "FD"),
    holding("FIXED_DEPOSITS", "Bank of Ceylon", "100", "1", "FD"),
    holding("REPOS", "National Savings Bank", "40", "3", "Repo"),
    {
      ...holding("TREASURY_BONDS", "Central Bank", "80", "4", "T/Bond"),
      interestRate: 11.25,
      couponRate: 12,
    },
    holding("DEBENTURES", "DFCC Bank", "30", "5", "Debenture"),
  ];
  return {
    entity: "The Mercantile Service Provident Society",
    asAtLabel: "15.06.2026",
    asAtDate: new Date(Date.UTC(2026, 5, 15)),
    sheetName: "ITMS",
    holdings,
    blockSubtotals: [],
    couponRules: [],
    sections: [],
    summary: {
      totalInvestments: money(300),
      savings: money(10),
      loans: money(5),
      comparisons: [],
    },
  };
}

describe("investment portfolio from ITMS", () => {
  it("orders sections and institutions like the board workbook", () => {
    const report = buildInvestmentPortfolio(master());
    expect(report.title).toBe("Investment Portfolio - 15th June 2026");
    expect(report.sections.map((s) => s.totalLabel)).toEqual([
      "Total Fixed Deposits",
      "Total Repo",
      "Total Treasury Bond",
      "Total Debentures",
    ]);
    expect(report.sections[0]?.groups.map((g) => g.institution)).toEqual(["Bank of Ceylon", "DFCC Bank"]);
  });

  it("writes a Schedule B workbook the portfolio parser can read", async () => {
    const buffer = await renderInvestmentPortfolioExcelBuffer(buildInvestmentPortfolio(master()));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const parsed = parseMasterWorkbook(wb, { sheetName: "Schedule - B" });

    expect(parsed.asAtLabel).toBe("15th June 2026");
    expect(parsed.holdings).toHaveLength(5);
    expect(parsed.summary.totalInvestments?.toFixed(2)).toBe("301.00");
    expect(parsed.summary.savings?.toFixed(2)).toBe("10.00");
    expect(parsed.summary.loans?.toFixed(2)).toBe("5.00");
    expect(parsed.summary.totalPortfolio?.toFixed(2)).toBe("316.00");
    expect(parsed.sections.find((s) => s.kind === "FIXED_DEPOSITS")?.computedTotal.toFixed(2)).toBe("151.00");
    const dfcc = parsed.sections.find((s) => s.kind === "FIXED_DEPOSITS")?.holdings.find((h) => h.fileNo === "2");
    expect(dfcc?.amount.toFixed(2)).toBe("51.00");
    const bond = parsed.sections.find((s) => s.kind === "TREASURY_BONDS")?.holdings[0];
    expect(bond?.type).toBe("T/Bond");
    expect(bond?.interestRate).toBeCloseTo(11.25, 2);
    expect(bond?.couponRate).toBeCloseTo(0.12, 5);
    const sheet = wb.getWorksheet("Schedule - B")!;
    const bondRow = sheet.getRow(bond!.sourceRow);
    expect(bondRow.getCell(8).numFmt).toBe("0.00%");
    expect(sheet.getColumn(5).width).toBeGreaterThanOrEqual(22);
    const bocTotal = sheet.getRows(7, 20)?.find((excelRow) => excelRow.getCell(2).value === "Total - Bank of Ceylon" && excelRow.getCell(5).value != null && excelRow.getCell(1).value == null);
    expect(bocTotal?.getCell(2).value).toBe("Total - Bank of Ceylon");
    expect(sheet.getColumn(2).width).toBeGreaterThanOrEqual(32);
  });

  it("renders a pdf", async () => {
    const pdf = await renderInvestmentPortfolioPdfBuffer(buildInvestmentPortfolio(master()));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
