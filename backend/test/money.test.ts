import { describe, expect, it } from "vitest";
import { Decimal, formatMoney, money, moneyEquals, round2, sum } from "../src/core/money.js";

describe("money", () => {
  it("formats with thousands separators and 2 dp", () => {
    expect(formatMoney(money("28990210296.03"))).toBe("28,990,210,296.03");
    expect(formatMoney(money("1000000"))).toBe("1,000,000.00");
    expect(formatMoney(money("0"))).toBe("0.00");
    expect(formatMoney(money("-250000000"))).toBe("-250,000,000.00");
  });

  it("sums without float drift", () => {
    const total = sum([money("690260273.97"), money("690260273.97"), money("137674902.01")]);
    expect(total.toFixed(2)).toBe("1518195449.95");
  });

  it("compares within tolerance", () => {
    expect(moneyEquals(money("100.00"), money("100.005"))).toBe(true);
    expect(moneyEquals(money("100.00"), money("100.02"))).toBe(false);
  });

  it("rounds half up to 2dp", () => {
    expect(round2(money("1.005")).toString()).toBe("1.01");
    expect(round2(new Decimal("2.344")).toString()).toBe("2.34");
  });
});
