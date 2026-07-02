import type { PdfDoc } from "./layout.js";

export type ChartColorMap = Record<string, string>;

export interface ChartSlice {
  label: string;
  value: number;
  color: string;
}

/** Excel-style palette used in the reference colour schedules. */
export const CHART_COLORS = [
  "#4472C4",
  "#ED7D31",
  "#A5A5A5",
  "#FFC000",
  "#5B9BD5",
  "#70AD47",
  "#264478",
  "#9E480E",
  "#636363",
  "#997300",
];

export function normalizeChartColor(color: string): string {
  const t = color.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(t)) return t;
  if (/^[0-9A-Fa-f]{6}$/.test(t)) return `#${t}`;
  return t;
}

export function colorForChartSegment(
  index: number,
  label: string,
  colors?: ChartColorMap,
): string {
  const custom = colors?.[label];
  if (custom) return normalizeChartColor(custom);
  return CHART_COLORS[index % CHART_COLORS.length];
}

export function slicesFromValues(
  labels: string[],
  values: number[],
  colors?: ChartColorMap,
): ChartSlice[] {
  return labels.map((label, i) => ({
    label,
    value: values[i] ?? 0,
    color: colorForChartSegment(i, label, colors),
  }));
}

/** Draw a pie chart with a simple legend to the right. */
export function drawPieChart(
  doc: PdfDoc,
  cx: number,
  cy: number,
  radius: number,
  slices: ChartSlice[],
): void {
  const total = slices.reduce((s, x) => s + x.value, 0);
  if (total <= 0) return;

  let start = -Math.PI / 2;
  for (const slice of slices) {
    if (slice.value <= 0) continue;
    const angle = (slice.value / total) * Math.PI * 2;
    const end = start + angle;
    doc.save();
    doc.fillColor(slice.color);
    doc.moveTo(cx, cy);
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const a = start + ((end - start) * i) / steps;
      doc.lineTo(cx + radius * Math.cos(a), cy + radius * Math.sin(a));
    }
    doc.closePath().fill();
    doc.restore();
    start = end;
  }

  // Legend.
  const lx = cx + radius + 18;
  let ly = cy - radius;
  doc.font("Helvetica").fontSize(7);
  for (const slice of slices) {
    if (slice.value <= 0) continue;
    doc.rect(lx, ly, 8, 8).fillColor(slice.color).fill();
    doc.fillColor("black").text(slice.label, lx + 12, ly - 1, { width: 160, lineBreak: false });
    ly += 12;
  }
}

/** Vertical bar chart for maturity-year profiles (C6i). */
export function drawBarChart(
  doc: PdfDoc,
  x: number,
  y: number,
  width: number,
  height: number,
  labels: string[],
  values: number[],
  color = CHART_COLORS[0],
): void {
  const max = Math.max(...values, 1);
  const n = labels.length;
  if (n === 0) return;

  const gap = 8;
  const barW = (width - gap * (n + 1)) / n;

  doc.font("Helvetica").fontSize(7).fillColor("black");
  for (let i = 0; i < n; i++) {
    const barH = (values[i] / max) * (height - 16);
    const bx = x + gap + i * (barW + gap);
    const by = y + height - barH - 14;
    doc.rect(bx, by, barW, barH).fillColor(color).fill();
    doc.fillColor("black").text(labels[i], bx, y + height - 10, {
      width: barW,
      align: "center",
      lineBreak: false,
    });
  }
  doc.moveTo(x, y + height - 14).lineTo(x + width, y + height - 14).strokeColor("#999").stroke();
}
