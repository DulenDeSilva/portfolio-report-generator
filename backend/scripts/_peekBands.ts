import { parseMasterFile } from "../src/core/parseMaster.js";
import { wholeRupees } from "../src/core/money.js";
import { ratePercentPoints } from "../src/reports/shared/rates.js";
import { buildRatewise } from "../src/reports/ratewise/build.js";

const file =
  "C:/Users/dulen/OneDrive/Documents/GitHub/portfolio-report-generator/inv portfolios/Page 07 - 10 - Sch B - Inv Port. 15.09.2026 - colour.xlsx";

const master = await parseMasterFile(file);

function pct(rate: number | undefined): number | undefined {
  if (rate === undefined || !Number.isFinite(rate)) return undefined;
  const n = ratePercentPoints(rate);
  return n >= 0 ? n : undefined;
}

function floorOf(rate: number | undefined): number | undefined {
  if (rate === undefined) return undefined;
  if (rate >= 30) return 30;
  return Math.floor(rate);
}

const gen = buildRatewise(master);
console.log("generator bands");
for (const b of gen.bands) console.log(b.label, b.amount);

const target = new Set([10, 11, 12]);
console.log("\n--- holdings whose yield floor or coupon floor is 10, 11, or 12 ---");
for (const h of master.holdings) {
  const y = pct(h.interestRate);
  const c = pct(h.couponRate);
  const yf = floorOf(y);
  const cf = floorOf(c);
  if ((yf !== undefined && target.has(yf)) || (cf !== undefined && target.has(cf))) {
    console.log(
      [
        h.fileNo,
        h.type,
        h.institution,
        h.isin ?? "",
        wholeRupees(h.amount),
        y === undefined ? "" : y.toFixed(4),
        c === undefined ? "" : c.toFixed(4),
        yf ?? "",
        cf ?? "",
      ].join(" | "),
    );
  }
}

const sums = { y10: 0, y11: 0, y12: 0, c10: 0, c11: 0, c12: 0 };
for (const h of master.holdings) {
  const yf = floorOf(pct(h.interestRate));
  const cf = floorOf(pct(h.couponRate));
  const amt = wholeRupees(h.amount);
  if (yf === 10) sums.y10 += amt;
  if (yf === 11) sums.y11 += amt;
  if (yf === 12) sums.y12 += amt;
  if (cf === 10) sums.c10 += amt;
  if (cf === 11) sums.c11 += amt;
  if (cf === 12) sums.c12 += amt;
}
console.log("\nyield floors", sums.y10, sums.y11, sums.y12);
console.log("coupon floors", sums.c10, sums.c11, sums.c12);
