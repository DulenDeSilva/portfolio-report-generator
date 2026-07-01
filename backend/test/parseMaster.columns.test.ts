import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseMasterFile } from "../src/core/parseMaster.js";

const here = dirname(fileURLToPath(import.meta.url));
const GRID_V3 = resolve(
  here,
  "../../samples/Inv Portfolio 28.02.2026 - Standard Template (with ISIN) - grid-v3.xlsx",
);
const hasGrid = existsSync(GRID_V3);

describe.skipIf(!hasGrid)("standard template column detection", () => {
  it("reads amounts and maturity dates from the correct columns", async () => {
    const master = await parseMasterFile(GRID_V3);
    const boc = master.holdings.find((h) => h.fileNo === "606");
    expect(boc).toBeDefined();
    expect(boc!.institution).toMatch(/Bank of Ceylon/i);
    expect(boc!.amount.toFixed(2)).toBe("601251780.82");
    expect(boc!.interestRate).toBe(30);
    expect(boc!.maturityDate?.getUTCFullYear()).toBe(2028);
    expect(boc!.maturityDate?.getUTCMonth()).toBe(4);
    expect(boc!.maturityDate?.getUTCDate()).toBe(2);
  });
});
