import { describe, expect, it } from "vitest";
import { money } from "../src/core/money.js";
import type { Holding, MasterPortfolio, SectionKind } from "../src/core/types.js";
import {
  availableConfigurableTypes,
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
