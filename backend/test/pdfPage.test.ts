import { describe, expect, it } from "vitest";
import {
  A4_LANDSCAPE,
  A4_PORTRAIT,
  CONTENT_W,
  CONTENT_W_LANDSCAPE,
  MARGIN,
  createA4PdfDocument,
} from "../src/reports/shared/layout.js";

describe("A4 PDF page setup", () => {
  it("defines ISO A4 dimensions in points", () => {
    expect(A4_PORTRAIT).toEqual([595.28, 841.89]);
    expect(A4_LANDSCAPE).toEqual([841.89, 595.28]);
  });

  it("derives content widths from A4 page size and margin", () => {
    expect(CONTENT_W).toBe(A4_PORTRAIT[0] - MARGIN * 2);
    expect(CONTENT_W_LANDSCAPE).toBe(A4_LANDSCAPE[0] - MARGIN * 2);
  });

  it("createA4PdfDocument uses portrait A4 by default", () => {
    const doc = createA4PdfDocument();
    expect(doc.page.width).toBe(A4_PORTRAIT[0]);
    expect(doc.page.height).toBe(A4_PORTRAIT[1]);
    doc.end();
  });

  it("createA4PdfDocument uses landscape A4 when requested", () => {
    const doc = createA4PdfDocument(true);
    expect(doc.page.width).toBe(A4_LANDSCAPE[0]);
    expect(doc.page.height).toBe(A4_LANDSCAPE[1]);
    doc.end();
  });
});
