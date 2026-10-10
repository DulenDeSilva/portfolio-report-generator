import { describe, expect, it } from "vitest";
import { money } from "../src/core/money.js";
import type { Holding, MasterPortfolio, SectionKind } from "../src/core/types.js";
import {
  availableConfigurableTypes,
  buildConfigurableOptions,
  groupConfigurableRows,
  sortConfigurableRows,
  parseConfigurableRequest,
  selectConfigurableRows,
  type ConfigurableContext,
  type ConfigurableRequest,
} from "../src/reports/configurable/index.js";

const day = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));

function holding(
  section: SectionKind,
  institution: string,
  amount: string,
  extra: Partial<Holding> = {},
): Holding {
  return {
    fileNo: "1",
    institution,
    type: section === "TREASURY_BONDS" ? "T/Bond" : section === "DEBENTURES" ? "Debenture" : "FD",
    amount: money(amount),
    section,
    sourceRow: 1,
    interestRate: 10,
    ...extra,
  };
}

function master(holdings: Holding[], summary: MasterPortfolio["summary"] = { comparisons: [] }): MasterPortfolio {
  return {
    entity: "Entity",
    asAtLabel: "6th October 2026",
    sheetName: "ITMS Portfolio",
    holdings,
    blockSubtotals: [],
    couponRules: [],
    sections: [],
    summary,
  };
}

const ctx: ConfigurableContext = {
  asAtDate: day(2026, 10, 6),
  ratingsByInstitution: new Map([
    ["DFCC Bank", "A"],
    ["Bank of Ceylon", "AA-"],
  ]),
};

function request(over: Partial<ConfigurableRequest> = {}): ConfigurableRequest {
  return {
    types: [],
    dateField: "maturity",
    institutions: [],
    portfolios: [],
    ratings: [],
    rate: {},
    amount: {},
    groupBy: "type",
    sortBy: "maturity",
    sortDir: "asc",
    columns: ["amount"],
    showSubtotals: true,
    showGrandTotal: true,
    ...over,
  };
}

const portfolio = master(
  [
    holding("FIXED_DEPOSITS", "DFCC Bank", "500", {
      fileNo: "10",
      interestRate: 9,
      portfolio: "DFCC FD",
      startDate: day(2026, 6, 15),
      maturityDate: day(2026, 12, 2),
    }),
    holding("FIXED_DEPOSITS", "Bank of Ceylon", "300", {
      fileNo: "11",
      interestRate: 12,
      portfolio: "BOC FD",
      startDate: day(2026, 9, 1),
      maturityDate: day(2027, 3, 15),
    }),
    holding("TREASURY_BONDS", "People's Bank", "200", {
      fileNo: "12",
      interestRate: 12.5,
      couponRate: 10.75,
      portfolio: "CAL T BOND",
      startDate: day(2026, 7, 21),
      maturityDate: day(2037, 7, 1),
    }),
    holding("DEBENTURES", "Hatton National Bank", "100", {
      fileNo: "13",
      interestRate: 14,
      startDate: day(2020, 1, 10),
      maturityDate: day(2026, 10, 20),
    }),
  ],
  { savings: money(1000), loans: money(2000), comparisons: [] },
);

const ids = (rows: ReturnType<typeof selectConfigurableRows>) => rows.map((r) => r.fileNo || r.kind);

describe("parseConfigurableRequest", () => {
  it("parses a full form body", () => {
    const req = parseConfigurableRequest({
      types: ["FIXED_DEPOSITS", "SAVINGS"],
      dateField: "start",
      year: "2026",
      month: 6,
      from: "2026-01-01",
      to: "2026-12-31",
      maturingWithinDays: "30",
      institutions: ["DFCC Bank"],
      ratings: '["AA-","A"]',
      rate: { min: "8", max: "12" },
      amount: { min: "1,000" },
    });
    expect(req).toMatchObject({
      types: ["FIXED_DEPOSITS", "SAVINGS"],
      dateField: "start",
      year: 2026,
      month: 6,
      maturingWithinDays: 30,
      institutions: ["DFCC Bank"],
      ratings: ["AA-", "A"],
      rate: { min: 8, max: 12 },
      amount: { min: 1000 },
    });
  });

  it("defaults to maturity date and no filters", () => {
    const req = parseConfigurableRequest({});
    expect(req.dateField).toBe("maturity");
    expect(req.types).toEqual([]);
    expect(req.year).toBeUndefined();
  });

  it.each([
    [{ month: 3 }, "year before a month"],
    [{ year: 2026, day: 3 }, "month before a day"],
    [{ year: 2026, month: 2, day: 30 }, "does not exist"],
    [{ month: 13, year: 2026 }, "Month must be"],
    [{ from: "2026-05-01", to: "2026-04-01" }, "cannot be after"],
    [{ from: "01/05/2026" }, "YYYY-MM-DD"],
    [{ types: ["BONDS"] }, "Unknown investment type"],
    [{ dateField: "issue" }, "dateField"],
    [{ rate: { min: 12, max: 8 } }, "minimum cannot be more"],
    [{ amount: { min: "abc" } }, "must be a number"],
  ])("rejects %j", (body, message) => {
    expect(() => parseConfigurableRequest(body as Record<string, unknown>)).toThrow(message);
  });
});

describe("availableConfigurableTypes", () => {
  it("hides repos until there is a repo holding", () => {
    expect(availableConfigurableTypes(portfolio)).toEqual([
      "FIXED_DEPOSITS",
      "TREASURY_BONDS",
      "DEBENTURES",
      "SAVINGS",
      "LOANS",
    ]);
    const withRepo = master([...portfolio.holdings, holding("REPOS", "NDB", "50")], portfolio.summary);
    expect(availableConfigurableTypes(withRepo)).toContain("REPOS");
  });

  it("leaves out savings and loans when they are zero", () => {
    expect(availableConfigurableTypes(master([holding("FIXED_DEPOSITS", "NDB", "1")]))).toEqual([
      "FIXED_DEPOSITS",
    ]);
  });
});

describe("selectConfigurableRows", () => {
  it("returns every holding plus the savings and loans balances with no filters", () => {
    const rows = selectConfigurableRows(portfolio, request(), ctx);
    expect(ids(rows)).toEqual(["10", "11", "12", "13", "SAVINGS", "LOANS"]);
    const savings = rows.find((r) => r.kind === "SAVINGS")!;
    const loans = rows.find((r) => r.kind === "LOANS")!;
    expect([savings.rate, savings.amount.toNumber(), savings.institution]).toEqual([8, 1000, "DFCC Bank"]);
    expect([loans.rate, loans.amount.toNumber()]).toEqual([10, 2000]);
  });

  it("filters by type", () => {
    expect(ids(selectConfigurableRows(portfolio, request({ types: ["TREASURY_BONDS", "LOANS"] }), ctx))).toEqual([
      "12",
      "LOANS",
    ]);
  });

  it("filters by maturity year, month and day, but never removes balances", () => {
    expect(ids(selectConfigurableRows(portfolio, request({ year: 2026 }), ctx))).toEqual([
      "10",
      "13",
      "SAVINGS",
      "LOANS",
    ]);
    expect(ids(selectConfigurableRows(portfolio, request({ year: 2026, month: 12 }), ctx))).toEqual([
      "10",
      "SAVINGS",
      "LOANS",
    ]);
    expect(ids(selectConfigurableRows(portfolio, request({ year: 2026, month: 12, day: 2 }), ctx))).toEqual([
      "10",
      "SAVINGS",
      "LOANS",
    ]);
    expect(ids(selectConfigurableRows(portfolio, request({ year: 2026, month: 12, day: 3 }), ctx))).toEqual([
      "SAVINGS",
      "LOANS",
    ]);
  });

  it("filters on the start date when asked", () => {
    const rows = selectConfigurableRows(portfolio, request({ dateField: "start", year: 2026, month: 7 }), ctx);
    expect(ids(rows)).toEqual(["12", "SAVINGS", "LOANS"]);
  });

  it("applies a From / To range inclusively, together with the year", () => {
    const rows = selectConfigurableRows(
      portfolio,
      request({ from: "2026-10-20", to: "2027-03-15" }),
      ctx,
    );
    expect(ids(rows)).toEqual(["10", "11", "13", "SAVINGS", "LOANS"]);
    const narrowed = selectConfigurableRows(
      portfolio,
      request({ year: 2027, from: "2026-10-20", to: "2027-03-15" }),
      ctx,
    );
    expect(ids(narrowed)).toEqual(["11", "SAVINGS", "LOANS"]);
  });

  it("applies maturing-within-days from the as-at date, to the maturity date", () => {
    expect(ids(selectConfigurableRows(portfolio, request({ maturingWithinDays: 14 }), ctx))).toEqual([
      "13",
      "SAVINGS",
      "LOANS",
    ]);
    expect(ids(selectConfigurableRows(portfolio, request({ maturingWithinDays: 13 }), ctx))).toEqual([
      "SAVINGS",
      "LOANS",
    ]);
    // Combined with a year filter, both must hold: the 2037 bond is not within a year.
    expect(
      ids(selectConfigurableRows(portfolio, request({ maturingWithinDays: 365, year: 2037 }), ctx)),
    ).toEqual(["SAVINGS", "LOANS"]);
  });

  it("never counts a holding that already matured as maturing within", () => {
    const matured = master([holding("FIXED_DEPOSITS", "NDB", "10", { maturityDate: day(2026, 9, 1) })]);
    expect(selectConfigurableRows(matured, request({ maturingWithinDays: 365 }), ctx)).toEqual([]);
  });

  it("filters by institution; loans have none so they drop", () => {
    const rows = selectConfigurableRows(portfolio, request({ institutions: ["DFCC Bank", "Bank of Ceylon"] }), ctx);
    expect(ids(rows)).toEqual(["10", "11", "SAVINGS"]);
  });

  it("filters by credit rating through the institution", () => {
    expect(ids(selectConfigurableRows(portfolio, request({ ratings: ["aa-"] }), ctx))).toEqual(["11"]);
    expect(ids(selectConfigurableRows(portfolio, request({ ratings: ["A"] }), ctx))).toEqual(["10", "SAVINGS"]);
  });

  it("filters by portfolio; balances have none so they drop", () => {
    expect(ids(selectConfigurableRows(portfolio, request({ portfolios: ["cal t bond"] }), ctx))).toEqual(["12"]);
  });

  it("filters by rate, using the fixed 8% and 10% for the balances", () => {
    // The T-bond counts at its 10.75% coupon, as in the Rate wise report, not its 12.5% yield.
    expect(ids(selectConfigurableRows(portfolio, request({ rate: { min: 9, max: 12 } }), ctx))).toEqual([
      "10",
      "11",
      "12",
      "LOANS",
    ]);
    expect(ids(selectConfigurableRows(portfolio, request({ rate: { max: 8 } }), ctx))).toEqual(["SAVINGS"]);
  });

  it("filters by amount", () => {
    expect(ids(selectConfigurableRows(portfolio, request({ amount: { min: 300, max: 1000 } }), ctx))).toEqual([
      "10",
      "11",
      "SAVINGS",
    ]);
  });

  it("drops holdings without a date when a date filter is on", () => {
    const undated = master([holding("FIXED_DEPOSITS", "NDB", "10")]);
    expect(selectConfigurableRows(undated, request({ year: 2026 }), ctx)).toEqual([]);
    expect(selectConfigurableRows(undated, request(), ctx)).toHaveLength(1);
  });

  it("skips a zero savings or loans balance", () => {
    const rows = selectConfigurableRows(master([holding("FIXED_DEPOSITS", "NDB", "10")]), request(), ctx);
    expect(rows.map((r) => r.kind)).toEqual(["FIXED_DEPOSITS"]);
  });
});

describe("sorting and grouping", () => {
  const rows = () => selectConfigurableRows(portfolio, request(), ctx);

  it("sorts by maturity with balances (no date) last, in both directions", () => {
    expect(ids(sortConfigurableRows(rows(), "maturity", "asc"))).toEqual(["13", "10", "11", "12", "SAVINGS", "LOANS"]);
    expect(ids(sortConfigurableRows(rows(), "maturity", "desc"))).toEqual(["12", "11", "10", "13", "SAVINGS", "LOANS"]);
  });

  it("sorts by amount, rate and institution", () => {
    expect(ids(sortConfigurableRows(rows(), "amount", "desc"))).toEqual(["LOANS", "SAVINGS", "10", "11", "12", "13"]);
    expect(ids(sortConfigurableRows(rows(), "rate", "asc"))).toEqual(["SAVINGS", "10", "LOANS", "12", "11", "13"]);
    expect(ids(sortConfigurableRows(rows(), "institution", "asc"))).toEqual(["11", "SAVINGS", "10", "13", "12", "LOANS"]);
  });

  it("groups by type in fixed order with a subtotal each and a grand total", () => {
    const grouped = groupConfigurableRows(rows(), { groupBy: "type", sortBy: "maturity", sortDir: "asc" });
    expect(grouped.groups.map((g) => [g.label, g.subtotal.toNumber(), g.rows.length])).toEqual([
      ["Fixed Deposits", 800, 2],
      ["Treasury Bonds", 200, 1],
      ["Debentures", 100, 1],
      ["Savings A/C", 1000, 1],
      ["Loans to Members", 2000, 1],
    ]);
    expect(grouped.grandTotal.toNumber()).toBe(4100);
    expect(grouped.rowCount).toBe(6);
  });

  it("groups by maturity month chronologically, balances in a last group", () => {
    const grouped = groupConfigurableRows(rows(), { groupBy: "maturityMonth", sortBy: "amount", sortDir: "desc" });
    expect(grouped.groups.map((g) => g.label)).toEqual([
      "October 2026",
      "December 2026",
      "March 2027",
      "July 2037",
      "No maturity date",
    ]);
    expect(grouped.groups[4].rows.map((r) => r.kind)).toEqual(["LOANS", "SAVINGS"]);
  });

  it("groups by institution alphabetically, with no-institution rows last", () => {
    const grouped = groupConfigurableRows(rows(), { groupBy: "institution", sortBy: "maturity", sortDir: "asc" });
    expect(grouped.groups.map((g) => g.label)).toEqual([
      "Bank of Ceylon",
      "DFCC Bank",
      "Hatton National Bank",
      "People's Bank",
      "No institution",
    ]);
    expect(grouped.groups.find((g) => g.label === "DFCC Bank")!.subtotal.toNumber()).toBe(1500);
  });

  it("returns one unlabelled group when not grouped, and an empty result cleanly", () => {
    const one = groupConfigurableRows(rows(), { groupBy: "none", sortBy: "maturity", sortDir: "asc" });
    expect(one.groups).toHaveLength(1);
    expect(one.groups[0].label).toBe("");
    const none = groupConfigurableRows([], { groupBy: "type", sortBy: "maturity", sortDir: "asc" });
    expect(none.groups).toEqual([]);
    expect(none.grandTotal.toNumber()).toBe(0);
  });

  it("parses group and sort options, with defaults and validation", () => {
    expect(parseConfigurableRequest({})).toMatchObject({ groupBy: "type", sortBy: "maturity", sortDir: "asc" });
    expect(parseConfigurableRequest({ groupBy: "institution", sortBy: "amount", sortDir: "desc" })).toMatchObject({
      groupBy: "institution",
      sortBy: "amount",
      sortDir: "desc",
    });
    expect(() => parseConfigurableRequest({ groupBy: "colour" })).toThrow("groupBy must be one of");
  });
});

describe("buildConfigurableOptions", () => {
  const options = buildConfigurableOptions(
    portfolio,
    [{ short_name: "NSB" }, { short_name: "SEYLAN BANK" }, { short_name: "DFCC BANK" }],
    [
      { short_name: "Bank of Ceylon ", credit_rating: "AA-", rating_notch_rank: 4 },
      { short_name: "DFCC BANK", credit_rating: "A", rating_notch_rank: 6 },
      { short_name: "Nations Trust Bank", credit_rating: "A-", rating_notch_rank: 7 },
      { short_name: "HNB", credit_rating: null },
    ],
    new Map([["DFCC Bank", "A"]]),
  );

  it("lists every counterparty and issuer once, merged by canonical name", () => {
    const names = options.institutions.map((i) => i.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en")));
    expect(names.filter((n) => n === "DFCC Bank")).toHaveLength(1);
    expect(names).toEqual(
      expect.arrayContaining(["National Savings Bank", "Seylan Bank", "Nations Trust Bank", "Hatton National Bank"]),
    );
  });

  it("marks which institutions have holdings, and carries the rating", () => {
    const byName = new Map(options.institutions.map((i) => [i.name, i]));
    expect(byName.get("Bank of Ceylon")!.hasHoldings).toBe(true);
    expect(byName.get("Seylan Bank")!.hasHoldings).toBe(false);
    expect(byName.get("DFCC Bank")!.rating).toBe("A");
  });

  it("offers portfolios, ratings best-first, years and only the types with data", () => {
    expect(options.portfolios).toEqual(["BOC FD", "CAL T BOND", "DFCC FD"]);
    expect(options.ratings.map((r) => r.code)).toEqual(["AA-", "A", "A-"]);
    expect(options.years.maturity).toEqual([2026, 2027, 2037]);
    expect(options.years.start).toEqual([2020, 2026]);
    expect(options.types.map((t) => t.id)).not.toContain("REPOS");
  });
});

import ExcelJS from "exceljs";
import {
  buildConfigurableReport,
  configurablePreviewBody,
  describeFilters,
  renderConfigurableCsv,
  renderConfigurableExcelBuffer,
  renderConfigurablePdfBuffer,
} from "../src/reports/configurable/index.js";

describe("columns, totals options and filter summary", () => {
  it("defaults the columns, adds the rating column for a rating filter, and always keeps amount", () => {
    expect(parseConfigurableRequest({}).columns).toEqual([
      "fileNo", "institution", "type", "amount", "rate", "period", "start", "maturity",
    ]);
    expect(parseConfigurableRequest({ ratings: ["AA-"] }).columns).toContain("rating");
    expect(parseConfigurableRequest({ columns: ["maturity", "institution"] }).columns).toEqual([
      "institution", "amount", "maturity",
    ]);
    expect(() => parseConfigurableRequest({ columns: ["colour"] })).toThrow("Unknown column");
  });

  it("parses the totals switches, on by default", () => {
    expect(parseConfigurableRequest({})).toMatchObject({ showSubtotals: true, showGrandTotal: true });
    expect(parseConfigurableRequest({ showSubtotals: "false", showGrandTotal: false })).toMatchObject({
      showSubtotals: false,
      showGrandTotal: false,
    });
    expect(() => parseConfigurableRequest({ showSubtotals: "maybe" })).toThrow("true or false");
  });

  it("describes only the filters that are on", () => {
    expect(describeFilters(parseConfigurableRequest({}))).toEqual([
      "Grouped by: Investment type; sorted by maturity date (ascending)",
    ]);
    const lines = describeFilters(
      parseConfigurableRequest({
        types: ["TREASURY_BONDS", "SAVINGS"],
        dateField: "start",
        year: 2026,
        month: 7,
        from: "2026-07-01",
        to: "2026-07-31",
        maturingWithinDays: 1,
        institutions: ["DFCC Bank"],
        rate: { min: 8 },
        amount: { max: 5000000 },
        groupBy: "institution",
        sortDir: "desc",
      }),
    );
    expect(lines).toEqual([
      "Investment types: Treasury Bonds, Savings A/C",
      "Start date: July 2026",
      "Start date range: 01.07.2026 to 31.07.2026",
      "Maturing within 1 day",
      "Institutions: DFCC Bank",
      "Interest rate: 8.00% and above",
      "Amount: up to Rs. 5,000,000.00",
      "Grouped by: Institution; sorted by maturity date (descending)",
    ]);
  });
});

describe("configurable report output", () => {
  const config = (body: Record<string, unknown> = {}) => parseConfigurableRequest(body);
  const build = (body: Record<string, unknown> = {}) =>
    buildConfigurableReport(portfolio, config(body), ctx);

  it("builds the title and preview body", () => {
    const report = build({ types: ["FIXED_DEPOSITS"], columns: ["institution", "maturity"] });
    expect(report.title).toBe("Investments as at 6th October 2026 - Custom Report");
    const preview = configurablePreviewBody(report);
    expect(preview.columns.map((c) => c.id)).toEqual(["institution", "amount", "maturity"]);
    expect(preview.rowCount).toBe(2);
    expect(preview.grandTotal).toBe("800.00");
    expect(preview.groups[0]).toMatchObject({ label: "Fixed Deposits", subtotal: "800.00", count: 2 });
    expect(preview.groups[0].rows[0].cells).toEqual({
      institution: "DFCC Bank",
      amount: "500.00",
      maturity: "02.12.2026",
    });
  });

  it("writes a flat CSV with the group column, plain amounts and no total lines", () => {
    const csv = renderConfigurableCsv(build({ columns: ["fileNo", "institution", "amount"] }));
    const lines = csv.replace("﻿", "").trim().split("\r\n");
    expect(lines[0]).toBe("Group,File No,Name of Institution,Amount (Rs.)");
    expect(lines).toHaveLength(1 + 6);
    expect(lines).toContain("Fixed Deposits,10,DFCC Bank,500.00");
    expect(lines.some((l) => /total/i.test(l))).toBe(false);
    expect(csv.startsWith("﻿")).toBe(true);
    const ungrouped = renderConfigurableCsv(build({ groupBy: "none", columns: ["institution"] }));
    expect(ungrouped.replace("﻿", "").split("\r\n")[0]).toBe("Name of Institution,Amount (Rs.)");
  });

  it("quotes CSV fields that contain commas or quotes", () => {
    const tricky = master([holding("FIXED_DEPOSITS", 'Bank, "The" Ltd', "10", { fileNo: "1" })]);
    const csv = renderConfigurableCsv(buildConfigurableReport(tricky, config({ columns: ["institution"] }), ctx));
    expect(csv).toContain('"Bank, ""The"" Ltd"');
  });

  it("writes an Excel workbook with headings, groups, subtotals and a grand total", async () => {
    const buf = await renderConfigurableExcelBuffer(build({ columns: ["institution", "amount", "maturity"] }));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.getWorksheet("Custom Report")!;
    const text = (r: number, c: number) => String(ws.getCell(r, c).value ?? "");
    expect(text(2, 1)).toContain("Custom Report");
    expect(text(3, 1)).toContain("Grouped by: Investment type");
    expect(text(4, 2)).toBe("NAME OF INSTITUTION");
    expect(text(5, 2)).toBe("Fixed Deposits");
    expect(text(6, 2)).toBe("DFCC Bank");
    expect(ws.getCell(6, 3).value).toBe(500);
    const all: string[] = [];
    ws.eachRow((row) => row.eachCell((cell) => all.push(String(cell.value ?? ""))));
    expect(all).toContain("Subtotal - Fixed Deposits");
    expect(all).toContain("Grand Total");
    expect(all).toContain("4100");
  });

  it("leaves out subtotals and the grand total when switched off", async () => {
    const buf = await renderConfigurableExcelBuffer(build({ showSubtotals: false, showGrandTotal: false }));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const all: string[] = [];
    wb.getWorksheet("Custom Report")!.eachRow((row) => row.eachCell((cell) => all.push(String(cell.value ?? ""))));
    expect(all.some((v) => /Subtotal|Grand Total/.test(v))).toBe(false);
  });

  it("renders PDFs for every layout, including an empty result and many pages", async () => {
    expect((await renderConfigurablePdfBuffer(build())).length).toBeGreaterThan(2000);
    expect((await renderConfigurablePdfBuffer(build({ groupBy: "none", showGrandTotal: false }))).length).toBeGreaterThan(2000);
    expect((await renderConfigurablePdfBuffer(build({ institutions: ["Nowhere Bank"] }))).length).toBeGreaterThan(1000);
    const many = master(
      Array.from({ length: 120 }, (_, i) =>
        holding("FIXED_DEPOSITS", `Bank ${i}`, "10", { fileNo: String(i), maturityDate: day(2026, 12, 2) }),
      ),
    );
    const pdf = await renderConfigurablePdfBuffer(buildConfigurableReport(many, config(), ctx));
    expect((pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(2);
  });

  it("handles an empty result in Excel and CSV", async () => {
    const empty = build({ institutions: ["Nowhere Bank"] });
    expect(renderConfigurableCsv(empty).trim().split("\r\n")).toHaveLength(1);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await renderConfigurableExcelBuffer(empty));
    const all: string[] = [];
    wb.getWorksheet("Custom Report")!.eachRow((row) => row.eachCell((cell) => all.push(String(cell.value ?? ""))));
    expect(all).toContain("No investments match the selected filters.");
  });
});

describe("date display", () => {
  it("prints the calendar day for both UTC-midnight and local-midnight dates", () => {
    const rows = master([
      holding("FIXED_DEPOSITS", "NDB", "10", { maturityDate: new Date(2026, 11, 2), startDate: new Date(Date.UTC(2026, 8, 1)) }),
    ]);
    const report = buildConfigurableReport(rows, parseConfigurableRequest({ columns: ["start", "maturity"] }), ctx);
    const cells = configurablePreviewBody(report).groups[0].rows[0].cells;
    expect(cells).toMatchObject({ start: "01.09.2026", maturity: "02.12.2026" });
  });
});

describe("totals when Amount is the first column", () => {
  it("still labels the subtotal and grand total rows in Excel", async () => {
    const report = buildConfigurableReport(
      portfolio,
      parseConfigurableRequest({ columns: ["rate"], types: ["FIXED_DEPOSITS"] }),
      ctx,
    );
    expect(report.columns).toEqual(["amount", "rate"]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await renderConfigurableExcelBuffer(report));
    const all: string[] = [];
    wb.getWorksheet("Custom Report")!.eachRow((row) => row.eachCell((cell) => all.push(String(cell.value ?? ""))));
    expect(all).toContain("Subtotal - Fixed Deposits");
    expect(all).toContain("Grand Total");
    expect((await renderConfigurablePdfBuffer(report)).length).toBeGreaterThan(1500);
  });
});

describe("Excel print setup", () => {
  it("prints landscape A4, one page wide, any number of pages tall, repeating the headings", async () => {
    const report = buildConfigurableReport(portfolio, parseConfigurableRequest({}), ctx);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await renderConfigurableExcelBuffer(report));
    const ws = wb.getWorksheet("Custom Report")!;
    expect(ws.pageSetup).toMatchObject({ orientation: "landscape", paperSize: 9, fitToWidth: 1, fitToHeight: 0 });
    expect(ws.pageSetup.printTitlesRow).toBe("4:4");
    expect(ws.views[0]).toMatchObject({ state: "frozen", ySplit: 4 });
  });
});
