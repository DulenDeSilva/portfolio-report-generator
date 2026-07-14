import { describe, expect, it } from "vitest";
import { filterLiveApprovedFixedDeposits } from "../src/integrations/itmsClient.js";
import { buildMasterFromItmsFixedDeposits } from "../src/integrations/itmsToMaster.js";
import { reconcileMaster } from "../src/core/reconcile.js";
import { buildScheduleC5 } from "../src/reports/scheduleC5/build.js";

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
