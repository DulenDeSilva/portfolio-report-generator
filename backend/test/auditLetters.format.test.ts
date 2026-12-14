import { describe, expect, it } from "vitest";
import { buildOurRef } from "../src/letters/buildLetter.js";
import {
  formatLetterAmount,
  formatLetterDateLabel,
  formatLetterRate,
  normalizePartyKey,
} from "../src/letters/format.js";
import { groupLetterCounterparties } from "../src/letters/groupHoldings.js";

describe("audit letter formatting", () => {
  it("formats letter dates with ordinals", () => {
    expect(formatLetterDateLabel("2025-12-31")).toBe("31st December 2025");
    expect(formatLetterDateLabel("2026-01-12")).toBe("12th January 2026");
  });

  it("formats amounts like the sample letters", () => {
    expect(formatLetterAmount(601_251_781)).toBe("601,251,781/-");
    expect(formatLetterAmount(1_027_097_867.34)).toBe("1,027,097,867/34");
  });

  it("formats rates and our ref", () => {
    expect(formatLetterRate(30)).toBe("30.00%");
    expect(buildOurRef("2026", "07")).toBe("MSPS/2026/07");
    expect(buildOurRef("2026", "13")).toBe("MSPS/2026/13");
  });

  it("groups FD and Repo holdings by counterparty label", () => {
    const groups = groupLetterCounterparties({
      fixedDeposits: [
        {
          counterparty_name: "Bank of Ceylon",
          file_number: "90683829",
          value_date: "2023-05-02",
          maturity_date: "2028-05-02",
          requested_amount: 100,
          target_yield: 10,
          status: "Approved",
          current_approval_level: "final_approved",
        },
      ],
      repos: [
        {
          counterpartyName: "NSB Fund Management Co. Ltd",
          deal_number: "CusRepo-1-202500003375",
          valueDate: "2025-12-08",
          maturityDate: "2026-01-08",
          principalAmount: 500,
          interestRate: 8.05,
        },
      ],
      debentures: [],
      gsecs: [],
    });
    expect(groups).toHaveLength(2);
    expect(normalizePartyKey(groups[0]!.label)).toBeTruthy();
    expect(groups.some((g) => g.fds.length === 1)).toBe(true);
    expect(groups.some((g) => g.repos.length === 1)).toBe(true);
  });
});
