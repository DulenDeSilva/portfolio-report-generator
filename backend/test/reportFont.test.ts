import { describe, expect, it } from "vitest";
import {
  fontSizeFromBody,
  fontStyleFromBody,
  mapStandardPdfFont,
  runWithReportFont,
  scaleFontSize,
} from "../src/reports/shared/reportFont.js";

describe("report font selection", () => {
  it("parses known fontStyle values and defaults to helvetica", () => {
    expect(fontStyleFromBody({})).toBe("helvetica");
    expect(fontStyleFromBody({ fontStyle: "times" })).toBe("times");
    expect(fontStyleFromBody({ fontStyle: "Times New Roman" })).toBe("times");
    expect(fontStyleFromBody({ fontStyle: "courier" })).toBe("courier");
    expect(fontStyleFromBody({ font: "serif" })).toBe("times");
  });

  it("maps Helvetica faces onto the selected PDF standard font", () => {
    runWithReportFont("times", () => {
      expect(mapStandardPdfFont("Helvetica")).toBe("Times-Roman");
      expect(mapStandardPdfFont("Helvetica-Bold")).toBe("Times-Bold");
      expect(mapStandardPdfFont("Helvetica-Oblique")).toBe("Times-Italic");
    });
    runWithReportFont("courier", () => {
      expect(mapStandardPdfFont("Helvetica-Bold")).toBe("Courier-Bold");
    });
    expect(mapStandardPdfFont("Helvetica")).toBe("Helvetica");
  });

  it("parses font size steps and scales point sizes", () => {
    expect(fontSizeFromBody({})).toBe("default");
    expect(fontSizeFromBody({ fontSize: "small" })).toBe("small");
    expect(fontSizeFromBody({ fontSize: "Large" })).toBe("large");
    expect(scaleFontSize(10)).toBe(10);
    runWithReportFont("helvetica", () => {
      expect(scaleFontSize(10)).toBe(8.5);
    }, "small");
    runWithReportFont("helvetica", () => {
      expect(scaleFontSize(10)).toBe(11.5);
    }, "large");
  });
});
