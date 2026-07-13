import { describe, expect, it } from "vitest";
import {
  buildCounterpartyLookup,
  enrichFixedDepositCounterpartyNames,
  resolveCounterpartyDisplayName,
} from "../src/integrations/itmsCounterpartyLookup.js";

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
];

describe("ITMS counterparty lookup", () => {
  const lookup = buildCounterpartyLookup(catalog);

  it("resolves ID:nnn labels via counterparty catalog", () => {
    expect(
      resolveCounterpartyDisplayName(
        { counterparty_id: 12, counterparty_name: "ID:12", counterparty_long_name: null },
        lookup,
      ),
    ).toBe("People's Bank");
  });

  it("resolves bare numeric counterparty_name labels", () => {
    expect(
      resolveCounterpartyDisplayName(
        { counterparty_id: 12, counterparty_name: "12", counterparty_long_name: null },
        lookup,
      ),
    ).toBe("People's Bank");
  });

  it("resolves prefixed counterparty_name labels", () => {
    expect(
      resolveCounterpartyDisplayName(
        { counterparty_id: "c3", counterparty_name: "c3", counterparty_long_name: null },
        lookup,
      ),
    ).toBe("BOC");
  });

  it("enriches rows before mapping to holdings", () => {
    const [enriched] = enrichFixedDepositCounterpartyNames(
      [
        {
          counterparty_id: 12,
          counterparty_name: "ID:12",
          requested_amount: 1000,
          status: "Approved",
        },
      ],
      lookup,
    );
    expect(enriched.counterparty_name).toBe("People's Bank");
  });
});
