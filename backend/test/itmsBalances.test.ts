import { describe, expect, it } from "vitest";
import { isCurrentBankAccount, savingsBalanceAsAt, savingsBalanceStatus } from "../src/integrations/itmsClient.js";

const account = { id: 1, opening_balance: "1000.00", created_at: "2026-01-01T00:00:00.000Z" };

describe("savingsBalanceAsAt", () => {
  const entries = [
    { id: 1, entry_date: "2026-02-01", balance_after: "1500.00" },
    { id: 3, entry_date: "2026-03-01", balance_after: "900.00" },
    { id: 2, entry_date: "2026-03-01", balance_after: "2000.00" },
    { id: 4, entry_date: "2026-05-01", balance_after: "700.00" },
  ];

  it("uses the last entry on or before the as-at date", () => {
    expect(savingsBalanceAsAt(account, entries, "2026-02-15")).toBe(1500);
    expect(savingsBalanceAsAt(account, entries, "2026-12-31")).toBe(700);
  });

  it("breaks same-day ties by highest entry id", () => {
    expect(savingsBalanceAsAt(account, entries, "2026-03-01")).toBe(900);
  });

  it("falls back to the opening balance before any entry", () => {
    expect(savingsBalanceAsAt(account, entries, "2026-01-15")).toBe(1000);
  });

  it("counts the opening balance even for dates before the account was created", () => {
    expect(savingsBalanceAsAt(account, [], "2025-12-31")).toBe(1000);
  });

  it("treats a zero opening balance with no entries as not yet recorded", () => {
    expect(savingsBalanceStatus({ id: 2, opening_balance: "0.00" }, [], "2025-12-31")).toEqual({
      balance: 0,
      recorded: false,
    });
  });

  it("recognises the DFCC current account in the savings register", () => {
    expect(isCurrentBankAccount({ account_name: "Current - Ordinary", account_number: "101045423272" })).toBe(true);
    expect(isCurrentBankAccount({ account_name: "Vardhana Xtreme Saver", account_number: "102081096535" })).toBe(false);
  });
});

import {
  attachFdAccountNumbers,
  issuerRatingForPeriod,
  issuerRatingsByInstitution,
} from "../src/integrations/itmsClient.js";

describe("attachFdAccountNumbers", () => {
  it("copies the request account number onto the FD report row", () => {
    const rows = attachFdAccountNumbers(
      [{ file_number: "202", request_no: "FD-202" }],
      [{ file_number: "202", request_no: "FD-202", account_number: "001234567890" }],
    );
    expect(rows[0]?.account_number).toBe("001234567890");
  });
});

describe("issuerRatingsByInstitution", () => {
  const rows = [
    { issuer_id: "DFCC FD", short_name: "DFCC BANK", company_name: "DFCC BANK PLC", credit_rating: "AA-", rating_agency: "Fitch Ratings", rating_date: "2026-09-01T00:00:00.000Z" },
    { issuer_id: "NDB FD", short_name: "NDB", credit_rating: "A+", rating_date: "2026-08-01" },
    { issuer_id: "HNB", short_name: "HNB", credit_rating: "AA-", rating_date: "2026-01-01" },
    { issuer_id: "HNB SUSTAINABLE BOND", short_name: "HNB SUSTAINABLE BOND", credit_rating: "AA", rating_date: "2026-06-01" },
    { issuer_id: "BOC FD", short_name: "Bank of Ceylon ", credit_rating: null },
  ];

  it("keys ratings by report institution name and skips unrated issuers", () => {
    const map = issuerRatingsByInstitution(rows);
    expect(map.get("DFCC Bank")?.rating).toBe("AA-");
    expect(map.get("DFCC Bank")?.agency).toBe("Fitch Ratings");
    expect(map.get("National Development Bank")?.rating).toBe("A+");
    expect(map.has("Bank of Ceylon")).toBe(false);
  });

  it("prefers the bank over a bond programme sharing its name", () => {
    expect(issuerRatingsByInstitution(rows).get("Hatton National Bank")?.rating).toBe("AA-");
  });
});

describe("issuerRatingForPeriod", () => {
  const rating = { rating: "AA-", ratingDate: "2026-09-01" };

  it("shows the rating once its rating date has been reached", () => {
    expect(issuerRatingForPeriod(rating, new Date(2026, 8, 1))).toBe("AA-");
    expect(issuerRatingForPeriod(rating, new Date(2026, 11, 31))).toBe("AA-");
  });

  it("is blank for a period before the rating date or with no period", () => {
    expect(issuerRatingForPeriod(rating, new Date(2026, 5, 30))).toBe("");
    expect(issuerRatingForPeriod(rating, undefined)).toBe("");
  });

  it("applies an undated rating", () => {
    expect(issuerRatingForPeriod({ rating: "A" }, new Date(2020, 0, 1))).toBe("A");
  });
});
