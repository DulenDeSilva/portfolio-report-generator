import { describe, expect, it } from "vitest";
import {
  filterLiveApprovedFixedDeposits,
  filterLiveDebentures,
  filterLiveGsecs,
  filterLiveRepos,
  normalizeGsecHoldingRow,
} from "../src/integrations/itmsClient.js";
import {
  buildMasterFromItmsFixedDeposits,
  buildMasterFromItmsHoldings,
} from "../src/integrations/itmsToMaster.js";
import { reconcileMaster } from "../src/core/reconcile.js";
import { buildScheduleC5 } from "../src/reports/scheduleC5/build.js";
import { buildScheduleC6 } from "../src/reports/scheduleC6/build.js";

describe("ITMS fixed deposit adapter", () => {
  const rows = [
    {
      file_number: "606",
      portfolio: "National Development Bank FD",
      counterparty_name: "ID:12",
      requested_amount: 1000000,
      target_yield: 7.5,
      value_date: "2025-01-01",
      maturity_date: "2027-01-01",
      status: "Approved",
      current_approval_level: "final_approved",
    },
    {
      file_number: "607",
      portfolio: "Bank of Ceylon FD",
      requested_amount: 500000,
      value_date: "2025-06-01",
      maturity_date: "2026-01-15",
      status: "Approved",
      current_approval_level: "final_approved",
    },
    {
      file_number: "608",
      portfolio: "Pending Bank FD",
      requested_amount: 999,
      value_date: "2025-01-01",
      maturity_date: "2027-01-01",
      status: "pending",
      current_approval_level: "back_office_final",
    },
  ];

  it("keeps only approved live holdings on the as-at date", () => {
    const filtered = filterLiveApprovedFixedDeposits(rows, "2026-02-28");
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.file_number).toBe("606");
  });

  it("uses Portfolio column for institution name (not counterparty ID)", () => {
    const filtered = filterLiveApprovedFixedDeposits(rows, "2026-02-28");
    const master = buildMasterFromItmsFixedDeposits(filtered, {
      asAtDate: "2026-02-28",
      entityName: "Test Entity",
    });

    expect(master.holdings).toHaveLength(1);
    expect(master.holdings[0]?.institution).toBe("National Development Bank");
    expect(master.asAtLabel).toBe("28.02.2026");
    expect(reconcileMaster(master).ok).toBe(true);

    const report = buildScheduleC5(master);
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0]?.institution).toBe("National Development Bank");
    expect(report.grandTotal.toFixed(2)).toBe("1000000.00");
  });
});

describe("ITMS multi-product master", () => {
  it("filters live repos / debentures / gsecs and leaves GSec+Repo file numbers blank", () => {
    const repos = filterLiveRepos(
      [
        {
          deal_type: "Repo",
          counterparty_name: "NSB",
          principal_amount: 2_000_000_000,
          rate: 8.5,
          value_date: "2025-12-01",
          maturity_date: "2026-06-01",
          status: "Active",
        },
        {
          deal_type: "Reverse Repo",
          counterparty_name: "CBSL",
          principal_amount: 100,
          value_date: "2025-12-01",
          maturity_date: "2026-06-01",
          status: "Active",
        },
        {
          deal_type: "Repo",
          counterparty_name: "Cancelled Bank",
          principal_amount: 50,
          value_date: "2025-12-01",
          maturity_date: "2026-06-01",
          status: "Cancelled",
        },
      ],
      "2026-02-28",
    );
    expect(repos).toHaveLength(1);

    const debentures = filterLiveDebentures(
      [
        {
          fileNumber: "701",
          issuerName: "HNB",
          investedAmount: 254_300_000,
          couponRate: 12.8,
          investmentDate: "2019-09-23",
          maturityDate: "2026-09-23",
          status: "Pending Approval",
        },
        {
          fileNumber: "706",
          issuerName: "NDB GSS+BOND",
          investedAmount: 0,
          faceValue: 1_000_000_000,
          couponRate: 11.5,
          investmentDate: "2025-03-16",
          maturityDate: "2031-03-16",
          debentureType: "GSS+ Bond",
          status: "Pending Approval",
        },
        {
          fileNumber: "702",
          issuerName: "Old Deb",
          investedAmount: 1,
          investmentDate: "2018-01-01",
          maturityDate: "2025-01-01",
          status: "Approved",
        },
        {
          fileNumber: "703",
          issuerName: "Cancelled Deb",
          investedAmount: 50,
          investmentDate: "2020-01-01",
          maturityDate: "2030-01-01",
          status: "Cancelled",
        },
      ],
      "2026-02-28",
    );
    expect(debentures).toHaveLength(2);

    const gsecs = filterLiveGsecs(
      [
        {
          isin: "LKK00427C155",
          counterpartyName: "CBSL",
          holdingAmount: 500_000_000,
          couponRate: 12,
          yield: 11.25,
          deal_number: "20240101/GSEC/0001",
          valueDate: "2024-01-01",
          maturityDate: "2030-03-15",
          status: "final_approved",
        },
        {
          isin: "SOLD",
          counterpartyName: "CBSL",
          holdingAmount: 0,
          valueDate: "2024-01-01",
          maturityDate: "2030-03-15",
          status: "final_approved",
        },
      ],
      "2026-02-28",
    );
    expect(gsecs).toHaveLength(1);

    // ITMS often leaves value_date blank and only fills trade_date.
    const byTradeDate = filterLiveGsecs(
      [
        {
          isin: "LKB01237G019",
          counterparty_name: "NSB",
          holding_amount: 488_293_648,
          trade_date: "2026-07-18",
          value_date: "NULL",
          maturity_date: "2037-07-01",
          status: "final_approved",
        },
        {
          isin: "FUTURE",
          holding_amount: 100,
          trade_date: "2026-12-01",
          maturity_date: "2030-01-01",
          status: "final_approved",
        },
      ],
      "2026-11-30",
    );
    expect(byTradeDate).toHaveLength(1);
    expect(byTradeDate[0]?.isin).toBe("LKB01237G019");

    // ITMS GSec report rows use comma amounts and a `counterparty` label.
    const reportRow = normalizeGsecHoldingRow({
      isin: "LKK00427C155",
      counterparty: "HNB SECURITIES",
      face_value: "88,049,207.00",
      available_balance: "88,049,207.0000",
      value_date: "2026-03-15",
      maturity_date: "2027-03-15",
      transaction_type: "Buy",
      deal_number: "20260303/GSEC/0001",
      yield: "12.0000",
      coupon_rate: "12.0000",
    });
    const reportHoldings = filterLiveGsecs(
      [
        reportRow,
        {
          isin: "SOLD",
          face_value: "10,000,000.00",
          value_date: "2026-03-15",
          maturity_date: "2027-03-15",
          transaction_type: "Sell",
        },
      ],
      "2026-12-22",
    );
    expect(reportHoldings).toHaveLength(1);
    expect(reportHoldings[0]?.holding_amount).toBe(88049207);
    const reportMaster = buildMasterFromItmsHoldings(
      { fixedDeposits: [], repos: [], debentures: [], gsecs: reportHoldings },
      { asAtDate: "2026-12-22", entityName: "Test Entity" },
    );
    expect(reportMaster.holdings).toHaveLength(1);
    expect(reportMaster.holdings[0]?.amount.toFixed(2)).toBe("88049207.00");
    expect(reportMaster.holdings[0]?.institution).toBe("Hatton National Bank");
    expect(reportMaster.sections.map((s) => s.kind)).toEqual(["TREASURY_BONDS"]);

    const master = buildMasterFromItmsHoldings(
      {
        fixedDeposits: [
          {
            file_number: "606",
            portfolio: "National Development Bank FD",
            requested_amount: 1_000_000,
            target_yield: 7.5,
            value_date: "2025-01-01",
            maturity_date: "2027-01-01",
            status: "Approved",
            current_approval_level: "final_approved",
          },
        ],
        repos,
        debentures,
        gsecs,
      },
      {
        asAtDate: "2026-02-28",
        entityName: "Test Entity",
        savings: 1_000_000,
        loans: 2_000_000,
      },
    );

    expect(master.holdings).toHaveLength(5);
    expect(master.summary.savings?.toFixed(2)).toBe("1000000.00");
    expect(master.summary.loans?.toFixed(2)).toBe("2000000.00");
    expect(master.summary.totalPortfolio?.toFixed(2)).toBe(
      master.summary.totalInvestments!.plus(master.summary.savings!).plus(master.summary.loans!).toFixed(2),
    );
    expect(master.sections.map((s) => s.kind)).toEqual([
      "FIXED_DEPOSITS",
      "REPOS",
      "DEBENTURES",
      "TREASURY_BONDS",
    ]);
    expect(reconcileMaster(master).ok).toBe(true);

    const repo = master.holdings.find((h) => h.type === "Repo");
    const gsec = master.holdings.find((h) => h.type === "T/Bond");
    const deb = master.holdings.find((h) => h.fileNo === "701");
    const gss = master.holdings.find((h) => h.fileNo === "706");
    expect(repo?.fileNo).toBe("");
    expect(gsec?.fileNo).toBe(""); // no file_number filled in; the deal number is not used
    expect(gsec?.interestRate).toBe(11.25);
    expect(gsec?.couponRate).toBe(12);
    expect(deb?.type).toBe("Debenture");
    expect(deb?.institution).toBe("Hatton National Bank");
    expect(gss?.type).toBe("GSS+ Bond");
    expect(gss?.amount.toFixed(2)).toBe("1000000000.00");
    expect(gss?.institution).toBe("National Development Bank");

    const c6 = buildScheduleC6(master);
    expect(c6.grandTotal.toFixed(2)).toBe("1254300000.00");
    expect(c6.rows.map((r) => r.institution)).toEqual([
      "Hatton National Bank",
      "National Development Bank",
    ]);
  });
});

describe("T/Bond coupon from the ISIN master", () => {
  it("looks the coupon up by isin_number and ignores 'NULL' deal text", async () => {
    const { applyIsinCoupons } = await import("../src/integrations/itmsClient.js");
    const { buildMasterFromItmsHoldings } = await import("../src/integrations/itmsToMaster.js");
    const rows = applyIsinCoupons(
      [{ isin: "NULL", isin_number: "LKB01237G019", coupon_rate: "NULL", yield: 12.55, holdingAmount: 100, valueDate: "2026-07-21", maturityDate: "2037-07-01" } as never],
      new Map([["LKB01237G019", 10.75]]),
    );
    const master = buildMasterFromItmsHoldings(
      { fixedDeposits: [], repos: [], debentures: [], gsecs: rows },
      { asAtDate: "2026-10-06", entityName: "x" },
    );
    expect(master.holdings[0].couponRate).toBe(10.75);
    expect(master.holdings[0].interestRate).toBe(12.55);
    expect(master.holdings[0].isin).toBe("LKB01237G019");
  });
});

describe("T/Bond file number from gsec.file_number", () => {
  it("uses file_number, and is blank (not the deal number) when it is missing", async () => {
    const { buildMasterFromItmsHoldings } = await import("../src/integrations/itmsToMaster.js");
    const row = (extra: object) =>
      ({ deal_number: "20260721/GSEC/0001", holdingAmount: 100, valueDate: "2026-07-21", maturityDate: "2037-07-01", ...extra }) as never;
    const master = buildMasterFromItmsHoldings(
      {
        fixedDeposits: [],
        repos: [],
        debentures: [],
        gsecs: [row({ file_number: "657" }), row({ file_number: "" }), row({ file_number: "NULL" }), row({})],
      },
      { asAtDate: "2026-10-06", entityName: "x" },
    );
    expect(master.holdings.map((h) => h.fileNo)).toEqual(["657", "", "", ""]);
  });
});

describe("T/Bond start date from trade_date", () => {
  it("uses trade_date, falling back to value_date when it is missing or 'NULL'", async () => {
    const { buildMasterFromItmsHoldings } = await import("../src/integrations/itmsToMaster.js");
    const row = (extra: object) =>
      ({ holdingAmount: 100, valueDate: "2026-07-21", maturityDate: "2037-07-01", ...extra }) as never;
    const master = buildMasterFromItmsHoldings(
      {
        fixedDeposits: [],
        repos: [],
        debentures: [],
        gsecs: [row({ trade_date: "2026-07-18" }), row({ trade_date: "NULL" }), row({})],
      },
      { asAtDate: "2026-10-06", entityName: "x" },
    );
    const day = (d?: Date) => (d ? `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` : undefined);
    expect(master.holdings.map((h) => day(h.startDate))).toEqual(["2026-7-18", "2026-7-21", "2026-7-21"]);
  });
});
