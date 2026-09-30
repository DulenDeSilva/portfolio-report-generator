import { createCanvas } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import { registerChartFonts } from "../src/reports/shared/chartFonts.js";

function darkPixelCount(font: string, text: string): number {
  const canvas = createCanvas(520, 48);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 520, 48);
  ctx.fillStyle = "#000000";
  ctx.font = font;
  ctx.textBaseline = "top";
  ctx.fillText(text, 4, 8);
  const img = ctx.getImageData(0, 0, 520, 48);
  let ink = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i]! < 250) ink++;
  }
  return ink;
}

describe("bundled chart fonts", () => {
  it("draws Arial, Times, and Courier labels used by every chart image", () => {
    registerChartFonts();
    expect(darkPixelCount("bold 16px Arial", "Debenture Maturities 1,352,000,000")).toBeGreaterThan(150);
    expect(darkPixelCount('12px "Times New Roman"', "2028 2031 2035")).toBeGreaterThan(80);
    expect(darkPixelCount('bold 12px "Courier New"', "Amount (Rs.)")).toBeGreaterThan(80);
  });
});
