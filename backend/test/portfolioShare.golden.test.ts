import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseMasterFile } from "../src/core/parseMaster.js";
import { buildPortfolioShare } from "../src/reports/portfolioShare/build.js";

const here = dirname(fileURLToPath(import.meta.url));
const GRID_V3_PATH = resolve(
  here,
  "../../samples/Inv Portfolio 28.02.2026 - Standard Template (with ISIN) - grid-v3.xlsx",
);
const LEGACY_PATH = resolve(here, "../../samples/Inv Portfolio 28.02.2026.xlsx");
const MASTER_PATH = existsSync(GRID_V3_PATH) ? GRID_V3_PATH : LEGACY_PATH;
const hasMaster = existsSync(MASTER_PATH);

describe.skipIf(!hasMaster)("Portfolio share golden", () => {
  it("matches maturity-wise portfolio breakdown totals", async () => {
    const master = await parseMasterFile(MASTER_PATH);
    const report = buildPortfolioShare(master);
    const b = report.breakdown;

    expect(report.title).toBe("Investments as a Percentage from Total Portfolio");
    expect(b.lines).toHaveLength(6);
    expect(b.lines.map((l) => l.label)).toEqual([
      "Fixed Deposits",
      "Repo",
      "Treasury Bonds",
      "Debentures",
      "Loans to Members",
      "Savings A/C",
    ]);
    expect(Math.round(b.total.toNumber())).toBe(36_491_547_139);
    expect(Math.round(b.lines[0]!.amount.toNumber())).toBe(16_970_358_967);
    expect(b.lines[0]!.share).toBeCloseTo(0.465, 2);
  });
});
