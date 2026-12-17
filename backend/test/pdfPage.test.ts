import { describe, expect, it } from "vitest";
import {
  A4_LANDSCAPE,
  A4_PORTRAIT,
  CONTENT_W,
  CONTENT_W_LANDSCAPE,
  MARGIN,
  MARGIN_LEFT,
  TABLE_GAP_AFTER_HEADER_WITH_SUBTITLE,
  createA4PdfDocument,
  drawReportHeader,
  drawTableHeadersBelowReportHeader,
} from "../src/reports/shared/layout.js";

describe("A4 PDF page setup", () => {
  it("defines ISO A4 dimensions in points", () => {
    expect(A4_PORTRAIT).toEqual([595.28, 841.89]);
    expect(A4_LANDSCAPE).toEqual([841.89, 595.28]);
  });

  it("derives content widths from A4 page size and the 2cm left margin", () => {
    expect(CONTENT_W).toBeCloseTo(A4_PORTRAIT[0] - MARGIN_LEFT - MARGIN, 5);
    expect(CONTENT_W_LANDSCAPE).toBeCloseTo(A4_LANDSCAPE[0] - MARGIN_LEFT - MARGIN, 5);
    expect(MARGIN_LEFT).toBeCloseTo((72 / 2.54) * 2, 5);
  });

  it("createA4PdfDocument uses portrait A4 by default", () => {
    const doc = createA4PdfDocument();
    expect(doc.page.width).toBe(A4_PORTRAIT[0]);
    expect(doc.page.height).toBe(A4_PORTRAIT[1]);
    expect(doc.page.margins.left).toBeCloseTo(MARGIN_LEFT, 2);
    doc.end();
  });

  it("createA4PdfDocument uses landscape A4 when requested", () => {
    const doc = createA4PdfDocument(true);
    expect(doc.page.width).toBe(A4_LANDSCAPE[0]);
    expect(doc.page.height).toBe(A4_LANDSCAPE[1]);
    doc.end();
  });

  it("table headers start below the report title block, not at the top margin", () => {
    const doc = createA4PdfDocument(true);
    const cols = [{ key: "a", label: "Col", w: CONTENT_W_LANDSCAPE }];
    drawReportHeader(doc, "Entity", "Title", {
      subtitle: "Subtitle",
      width: CONTENT_W_LANDSCAPE,
    });
    const headerTop = doc.y + TABLE_GAP_AFTER_HEADER_WITH_SUBTITLE;
    const yBelow = drawTableHeadersBelowReportHeader(doc, cols, CONTENT_W_LANDSCAPE, {
      gap: TABLE_GAP_AFTER_HEADER_WITH_SUBTITLE,
    });
    expect(yBelow).toBeGreaterThan(headerTop);
    expect(yBelow).toBeGreaterThan(MARGIN + 40);
    doc.end();
  });
});
