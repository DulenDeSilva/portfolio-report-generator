import { describe, expect, it } from "vitest";
import { asDate, asNumber, asString } from "../src/core/cells.js";

describe("cells", () => {
  it("parses dd.mm.yyyy text dates (day-first)", () => {
    const d = asDate("25.03.2022");
    expect(d?.getUTCFullYear()).toBe(2022);
    expect(d?.getUTCMonth()).toBe(2); // March
    expect(d?.getUTCDate()).toBe(25);
  });

  it("parses dd/mm/yyyy text dates", () => {
    const d = asDate("15/04/2034");
    expect(d?.getUTCFullYear()).toBe(2034);
    expect(d?.getUTCMonth()).toBe(3); // April
    expect(d?.getUTCDate()).toBe(15);
  });

  it("passes through Date values", () => {
    const src = new Date(Date.UTC(2026, 1, 28));
    expect(asDate(src)?.getTime()).toBe(src.getTime());
  });

  it("unwraps formula results", () => {
    expect(asNumber({ formula: "SUM(A1:A2)", result: 1234.5 } as never)).toBe(1234.5);
    expect(asString({ richText: [{ text: "Total " }, { text: "Repos" }] } as never)).toBe(
      "Total Repos",
    );
  });

  it("coerces numeric strings with commas", () => {
    expect(asNumber("1,239,402,702.93")).toBe(1239402702.93);
    expect(asNumber("")).toBeUndefined();
  });
});
