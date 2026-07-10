import { describe, expect, it } from "vitest";
import { filterLiveApprovedFixedDeposits } from "../src/integrations/itmsClient.js";
import { buildMasterFromItmsFixedDeposits } from "../src/integrations/itmsToMaster.js";
import { reconcileMaster } from "../src/core/reconcile.js";
import { buildScheduleC5 } from "../src/reports/scheduleC5/build.js";

describe("ITMS fixed deposit adapter", () => {
  const rows = [
    {
      file_number: "606",
      counterparty_name: "People's Bank",
      requested_amount: 1000000,
      target_yield: 7.5,
      value_date: "2025-01-01",
      maturity_date: "2027-01-01",
      status: "Approved",
      current_approval_level: "final_approved",
    },
    {
      file_number: "607",
      counterparty_name: "BOC",
      requested_amount: 500000,
      value_date: "2025-06-01",
      maturity_date: "2026-01-15",
      status: "Approved",
      current_approval_level: "final_approved",
    },
    {
      file_number: "608",
      counterparty_name: "Pending deal",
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

  it("builds a reconciled FD-only master portfolio", () => {
    const filtered = filterLiveApprovedFixedDeposits(rows, "2026-02-28");
    const master = buildMasterFromItmsFixedDeposits(filtered, {
      asAtDate: "2026-02-28",
      entityName: "Test Entity",
    });

    expect(master.holdings).toHaveLength(1);
    expect(master.holdings[0]?.institution).toBe("People's Bank");
    expect(master.asAtLabel).toBe("28.02.2026");
    expect(reconcileMaster(master).ok).toBe(true);

    const report = buildScheduleC5(master);
    expect(report.rows).toHaveLength(1);
    expect(report.grandTotal.toFixed(2)).toBe("1000000.00");
  });
});
