import { describe, expect, it } from "vitest";
import {
  buildCounterpartyLookup,
  buildCounterpartyNameLookup,
  counterpartiesForLetters,
  resolveLetterCounterpartyLabel,
} from "../src/integrations/itmsCounterpartyLookup.js";
import { buildOurRef } from "../src/letters/buildLetter.js";
import {
  formatLetterAmount,
  formatLetterDateLabel,
  formatLetterRate,
} from "../src/letters/format.js";
import { groupLetterCounterparties } from "../src/letters/groupHoldings.js";

const catalog = [
  {
    unique_id: "c12",
    original_id: 12,
    short_name: "People's Bank",
    long_name: "People's Bank PLC",
    type: "corporate",
  },
  {
    unique_id: "c3",
    original_id: 3,
    short_name: "BOC",
    long_name: "Bank of Ceylon",
    type: "corporate",
  },
  {
    unique_id: "i9",
    original_id: 9,
    short_name: "Some Individual",
    long_name: "Some Individual",
    type: "individual",
  },
];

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

  it("groups FD and Repo under counterparty catalog names only", () => {
    const groups = groupLetterCounterparties(
      {
        fixedDeposits: [
          {
            counterparty_id: 3,
            counterparty_name: "ID:3",
            portfolio: "Hatton National Bank FD",
            file_number: "90683829",
            value_date: "2023-05-02",
            maturity_date: "2028-05-02",
            requested_amount: 100,
            target_yield: 10,
            status: "Approved",
            current_approval_level: "final_approved",
          },
          {
            // Issuer-like free text with no catalog match — must be ignored.
            counterparty_name: "Hatton National Bank Debenture Issuer",
            portfolio: "Hatton National Bank FD",
            requested_amount: 50,
            status: "Approved",
            current_approval_level: "final_approved",
          },
        ],
        repos: [
          {
            counterparty_id: 12,
            counterpartyName: "People's Bank",
            deal_number: "CusRepo-1-202500003375",
            valueDate: "2025-12-08",
            maturityDate: "2026-01-08",
            principalAmount: 500,
            interestRate: 8.05,
          },
        ],
        debentures: [],
        gsecs: [],
      },
      catalog,
    );

    expect(groups).toHaveLength(2);
    expect(groups.map((g) => g.label).sort()).toEqual(["Bank of Ceylon", "People's Bank PLC"]);
    expect(groups.find((g) => g.label === "Bank of Ceylon")?.fds).toHaveLength(1);
    expect(groups.find((g) => g.label === "People's Bank PLC")?.repos).toHaveLength(1);
    expect(groups.some((g) => /issuer|hatton/i.test(g.label))).toBe(false);
  });

  it("prefers corporate counterparties for letter catalog", () => {
    const letterCatalog = counterpartiesForLetters(catalog);
    expect(letterCatalog.every((cp) => String(cp.unique_id).startsWith("c"))).toBe(true);
  });

  it("resolves letter labels only via catalog", () => {
    const letterCatalog = counterpartiesForLetters(catalog);
    const idLookup = buildCounterpartyLookup(letterCatalog);
    const nameLookup = buildCounterpartyNameLookup(letterCatalog);
    expect(
      resolveLetterCounterpartyLabel(
        { counterparty_id: 3, counterparty_name: "ID:3" },
        idLookup,
        nameLookup,
      ),
    ).toBe("Bank of Ceylon");
    expect(
      resolveLetterCounterpartyLabel(
        { counterparty_name: "Random Issuer Name" },
        idLookup,
        nameLookup,
      ),
    ).toBeUndefined();
  });
});
