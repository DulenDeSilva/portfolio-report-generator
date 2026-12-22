import { describe, expect, it } from "vitest";
import { committeeMeetingLoansComparison } from "../src/reports/scheduleC4/committeeLoans.js";

const entries = [
  { loan_date: "2026-03-15", loan_amount: "1000000", figure_type: "normal" },
  { loan_date: "2026-06-15T00:00:00.000Z", loan_amount: "6401188443", figure_type: "committee_meeting" },
  { loan_date: "2026-08-01", loan_amount: "50000000", figure_type: "normal" },
  { loan_date: "2026-09-15", loan_amount: "57513194", figure_type: "Committee Meeting Figure" },
];

describe("committee meeting loans comparison", () => {
  it("compares the as-at committee figure with the previous committee figure", () => {
    const comparison = committeeMeetingLoansComparison(entries, "2026-09-15");
    expect(comparison).toEqual({
      asAtDate: "2026-09-15",
      asAtAmount: 6509701637,
      compareDate: "2026-06-15",
      compareAmount: 6402188443,
    });
  });

  it("rejects an as-at date that is not a committee meeting figure", () => {
    expect(() => committeeMeetingLoansComparison(entries, "2026-08-01")).toThrow(
      "Loans to members on 01.08.2026 is not a Committee Meeting Figure.",
    );
  });

  it("rejects a committee meeting figure with no earlier committee figure", () => {
    expect(() => committeeMeetingLoansComparison(entries, "2026-06-15")).toThrow(
      "No earlier Committee Meeting Figure is recorded for loans to members before 15.06.2026.",
    );
  });
});
