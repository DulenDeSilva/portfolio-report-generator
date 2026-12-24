import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import {
  CHART_COLORS,
  type ChartColorMap,
  type BarPlotBackgroundStyle,
  colorForChartSegment,
  resolveBarPlotBackground,
} from "./charts.js";
import { registerChartFonts } from "./chartFonts.js";
import { canvasFont, canvasFontFamily, currentFontSizeScale, layoutPx, scaleFontSize } from "./reportFont.js";

registerChartFonts();

const PCT = new Intl.NumberFormat("en-US", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export interface ChartDatum {
  label: string;
  value: number;
}

export interface ChartColorOpts {
  colors?: ChartColorMap;
  /** Optional override for the shared bar-plot frame colours. */
  plotBackground?: Partial<BarPlotBackgroundStyle>;
}

type CanvasCtx = ReturnType<ReturnType<typeof createCanvas>["getContext"]>;

/** Outer canvas fill + peach→cream plot area with border (customisable). */
function paintBarChartFrame(
  ctx: CanvasCtx,
  width: number,
  height: number,
  plot: { x: number; y: number; w: number; h: number },
  colors?: ChartColorMap,
  override?: Partial<BarPlotBackgroundStyle>,
): BarPlotBackgroundStyle {
  const bg = resolveBarPlotBackground(colors, override);
  ctx.fillStyle = bg.outerBg;
  ctx.fillRect(0, 0, width, height);
  const plotGrad = ctx.createLinearGradient(plot.x, plot.y, plot.x, plot.y + plot.h);
  plotGrad.addColorStop(0, bg.topColor);
  plotGrad.addColorStop(1, bg.bottomColor);
  ctx.fillStyle = plotGrad;
  ctx.fillRect(plot.x, plot.y, plot.w, plot.h);
  ctx.strokeStyle = bg.borderColor;
  ctx.lineWidth = bg.borderWidth;
  ctx.strokeRect(plot.x, plot.y, plot.w, plot.h);
  return bg;
}

/** Render upscaled for a crisp embedded image. */
const SCALE = 2;

const ALL_MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** Thin stroke between pie slices so segments read clearly when colours are adjacent. */
const PIE_SLICE_STROKE = "#000000";
const PIE_SLICE_STROKE_WIDTH = 0.25;
/** Outer frame around the whole pie chart (pie + legend). */
const PIE_BOX_STROKE = "#000000";
const PIE_BOX_LINE_WIDTH = 2;
const PIE_BOX_PAD = 8;

/**
 * Returns the buffer plus the logical (unscaled) width/height.
 */
export function pieChartPng(
  data: ChartDatum[],
  opts: { width?: number; height?: number; title?: string } & ChartColorOpts = {},
): { buffer: Buffer; width: number; height: number } {
  const width = opts.width ?? 420;
  const legendStep = layoutPx(18);
  const titleBlock = opts.title ? layoutPx(20) : 0;
  const legendH = Math.max(data.length, 1) * legendStep;
  const designedHeight = opts.height ?? 240;
  const height =
    currentFontSizeScale() > 1
      ? Math.max(designedHeight, PIE_BOX_PAD * 2 + titleBlock + legendH + 12)
      : designedHeight;
  const canvas = createCanvas(width * SCALE, height * SCALE);
  const ctx = canvas.getContext("2d");
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  // Content inset so the outer box does not clip title / pie / legend.
  const inset = PIE_BOX_PAD;
  let top = inset + 4;
  if (opts.title) {
    ctx.fillStyle = "#000000";
    ctx.font = canvasFont(13, true);
    ctx.textBaseline = "top";
    ctx.fillText(opts.title, inset + 4, top);
    top += titleBlock || 20;
  }

  const total = data.reduce((s, d) => s + d.value, 0);
  const radius = Math.min(height - top - inset - 12, 180) / 2;
  const cx = inset + radius + 10;
  const cy = top + radius + 4;

  let start = -Math.PI / 2;
  data.forEach((d, i) => {
    if (d.value <= 0 || total <= 0) return;
    const angle = (d.value / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, start, start + angle);
    ctx.closePath();
    ctx.fillStyle = colorForChartSegment(i, d.label, opts.colors);
    ctx.fill();
    ctx.strokeStyle = PIE_SLICE_STROKE;
    ctx.lineWidth = PIE_SLICE_STROKE_WIDTH;
    ctx.stroke();
    start += angle;
  });

  // Legend to the right of the pie.
  const lx = cx + radius + 24;
  let ly = top;
  ctx.font = canvasFont(11);
  ctx.textBaseline = "middle";
  data.forEach((d, i) => {
    ctx.fillStyle = colorForChartSegment(i, d.label, opts.colors);
    ctx.fillRect(lx, ly + 2, 11, 11);
    ctx.fillStyle = "#000000";
    const share = total > 0 ? PCT.format(d.value / total) : "";
    ctx.fillText(`${d.label}  ${share}`, lx + 16, ly + 8);
    ly += legendStep;
  });

  // Box around the full pie chart (title, pie, and legend).
  ctx.strokeStyle = PIE_BOX_STROKE;
  ctx.lineWidth = PIE_BOX_LINE_WIDTH;
  const half = PIE_BOX_LINE_WIDTH / 2;
  ctx.strokeRect(half, half, width - PIE_BOX_LINE_WIDTH, height - PIE_BOX_LINE_WIDTH);

  return { buffer: canvas.toBuffer("image/png"), width, height };
}

/** Render a vertical bar chart to a PNG buffer (used by Schedule C6i). */
export function barChartPng(
  data: ChartDatum[],
  opts: { width?: number; height?: number; title?: string; color?: string } & ChartColorOpts = {},
): { buffer: Buffer; width: number; height: number } {
  const width = opts.width ?? 460;
  const height = opts.height ?? 240;
  const fallbackColor = opts.color ?? CHART_COLORS[0];
  const canvas = createCanvas(width * SCALE, height * SCALE);
  const ctx = canvas.getContext("2d");
  ctx.scale(SCALE, SCALE);

  let top = 8;
  if (opts.title) top += 22;
  const padL = 8;
  const padR = 8;
  const axisY = height - 28;
  const plotTop = top + 6;
  const plotH = axisY - plotTop;
  const plotX = padL;
  const plotW = width - padL - padR;
  paintBarChartFrame(
    ctx,
    width,
    height,
    { x: plotX, y: plotTop, w: plotW, h: plotH },
    opts.colors,
    opts.plotBackground,
  );

  if (opts.title) {
    ctx.fillStyle = "#000000";
    ctx.font = canvasFont(13, true);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(opts.title, 8, 8);
  }

  const max = Math.max(...data.map((d) => d.value), 1);
  const n = data.length || 1;
  const gap = 10;
  const barW = (width - padL - padR - gap * (n + 1)) / n;

  ctx.font = canvasFont(10);
  ctx.textBaseline = "alphabetic";
  data.forEach((d, i) => {
    const barH = (d.value / max) * plotH;
    const bx = padL + gap + i * (barW + gap);
    const by = axisY - barH;
    ctx.fillStyle = opts.colors
      ? colorForChartSegment(i, d.label, opts.colors)
      : fallbackColor;
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = "#000000";
    ctx.textAlign = "center";
    ctx.fillText(d.label, bx + barW / 2, axisY + 14);
  });

  ctx.strokeStyle = "#999999";
  ctx.beginPath();
  ctx.moveTo(padL, axisY);
  ctx.lineTo(width - padR, axisY);
  ctx.stroke();
  ctx.textAlign = "left";

  return { buffer: canvas.toBuffer("image/png"), width, height };
}

/** Rate-wise totals: y-axis in Rs. billions and a two-line rate label under each bar. */
export function ratewiseBarChartPng(
  data: ChartDatum[],
  opts: { width?: number; height?: number; title?: string; color?: string } & ChartColorOpts = {},
): { buffer: Buffer; width: number; height: number } {
  const width = opts.width ?? 640;
  const height = opts.height ?? 360;
  const fallbackColor = opts.color ?? "#2F5597";
  const canvas = createCanvas(width * SCALE, height * SCALE);
  const ctx = canvas.getContext("2d");
  ctx.scale(SCALE, SCALE);

  const marginL = layoutPx(72);
  const marginR = layoutPx(16);
  const marginT = layoutPx(40);
  const marginB = layoutPx(52);
  const plotW = width - marginL - marginR;
  const plotH = height - marginT - marginB;
  const plotX = marginL;
  const plotY = marginT;
  const bg = paintBarChartFrame(
    ctx,
    width,
    height,
    { x: plotX, y: plotY, w: plotW, h: plotH },
    opts.colors,
    opts.plotBackground,
  );

  ctx.fillStyle = "#000000";
  ctx.font = canvasFont(13, true);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(opts.title ?? "Total Investments", width / 2, 8);

  const maxVal = Math.max(...data.map((d) => d.value), 1);
  const yMax = niceMoneyAxisMax(maxVal);
  const step = pickMoneyTickStep(yMax);
  const n = data.length || 1;
  const gap = Math.max(8, Math.min(16, Math.floor(plotW / (n * 6))));
  const barW = Math.max(4, (plotW - gap * (n + 1)) / n);

  ctx.strokeStyle = bg.gridColor;
  ctx.lineWidth = 1;
  ctx.font = canvasFont(9);
  ctx.fillStyle = "#000000";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let tick = 0; tick <= yMax; tick += step) {
    const ty = plotY + plotH - (tick / yMax) * plotH;
    ctx.beginPath();
    ctx.moveTo(plotX, ty);
    ctx.lineTo(plotX + plotW, ty);
    ctx.stroke();
    ctx.fillText(formatAxisBillions(tick), plotX - 6, ty);
  }

  ctx.save();
  ctx.translate(16, plotY + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = canvasFont(10);
  ctx.fillText("Amount (Rs. Billions)", 0, 0);
  ctx.restore();

  data.forEach((d, i) => {
    const barH = (d.value / yMax) * plotH;
    const bx = plotX + gap + i * (barW + gap);
    const by = plotY + plotH - barH;
    ctx.fillStyle = opts.colors ? colorForChartSegment(i, d.label, opts.colors) : fallbackColor;
    if (barH > 0) ctx.fillRect(bx, by, barW, barH);

    const [top, bottom] = ratewiseAxisLines(d.label);
    ctx.fillStyle = "#000000";
    ctx.font = canvasFont(8);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const labelX = bx + barW / 2;
    ctx.fillText(top, labelX, plotY + plotH + 6);
    if (bottom) ctx.fillText(bottom, labelX, plotY + plotH + 18);
  });

  return { buffer: canvas.toBuffer("image/png"), width, height };
}

function ratewiseAxisLines(label: string): [string, string] {
  const open = label.match(/^(\d+)%<=$/);
  if (open) return [`${open[1]}%`, "<="];
  const pair = label.match(/^(\d+)-(\d+)$/);
  if (pair) return [`${pair[1]}%`, `${pair[2]}%`];
  return [label, ""];
}

/** Board-style portfolio bar chart (green bars, light-blue plot, red border). Values in billions. */
export function portfolioBarChartPng(
  data: ChartDatum[],
  title: string,
  opts: { width?: number; height?: number } & ChartColorOpts = {},
): { buffer: Buffer; width: number; height: number } {
  const width = opts.width ?? 520;
  const height = opts.height ?? 300;
  const canvas = createCanvas(width * SCALE, height * SCALE);
  const ctx = canvas.getContext("2d");
  ctx.scale(SCALE, SCALE);

  const marginL = layoutPx(52);
  const marginR = layoutPx(16);
  const marginT = layoutPx(36);
  const marginB = layoutPx(52);
  const plotW = width - marginL - marginR;
  const plotH = height - marginT - marginB;
  const plotX = marginL;
  const plotY = marginT;
  const bg = paintBarChartFrame(
    ctx,
    width,
    height,
    { x: plotX, y: plotY, w: plotW, h: plotH },
    opts.colors,
    opts.plotBackground,
  );

  ctx.fillStyle = "#000000";
  ctx.font = canvasFont(12, true);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(title, width / 2, 8);

  const maxB = Math.max(...data.map((d) => d.value), 0.1);
  const yMax = Math.max(2, Math.ceil(maxB / 2) * 2);
  const n = data.length || 1;
  const gap = 12;
  const barW = (plotW - gap * (n + 1)) / n;

  ctx.strokeStyle = bg.gridColor;
  ctx.lineWidth = 0.5;
  ctx.font = canvasFont(9);
  ctx.fillStyle = "#000000";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let tick = 0; tick <= yMax; tick += 2) {
    const ty = plotY + plotH - (tick / yMax) * plotH;
    ctx.beginPath();
    ctx.moveTo(plotX, ty);
    ctx.lineTo(plotX + plotW, ty);
    ctx.stroke();
    ctx.fillText(String(tick), plotX - 6, ty);
  }

  ctx.save();
  ctx.translate(14, plotY + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  ctx.font = canvasFont(10);
  ctx.fillText("Amount (Rs. - Billions)", 0, 0);
  ctx.restore();

  ctx.textBaseline = "alphabetic";
  data.forEach((d, i) => {
    const barH = (d.value / yMax) * plotH;
    const bx = plotX + gap + i * (barW + gap);
    const by = plotY + plotH - barH;
    ctx.fillStyle = opts.colors
      ? colorForChartSegment(i, d.label, opts.colors)
      : "#00B050";
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = "#000000";
    ctx.font = canvasFont(9, true);
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(`${d.value.toFixed(1)} Billion`, bx + barW / 2, by - 2);
    ctx.font = canvasFont(8);
    ctx.textBaseline = "top";
    const lines = wrapLabel(d.label, barW);
    let ly = plotY + plotH + 4;
    for (const line of lines) {
      ctx.fillText(line, bx + barW / 2, ly);
      ly += 10;
    }
  });

  ctx.font = canvasFont(10);
  ctx.textAlign = "center";
  ctx.fillText("Type of Investment", plotX + plotW / 2, height - 10);

  return { buffer: canvas.toBuffer("image/png"), width, height };
}

function wrapLabel(label: string, maxW: number): string[] {
  const ctx = createCanvas(1, 1).getContext("2d");
  ctx.font = canvasFont(8);
  const words = label.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [label];
}

/** Month-wise maturity totals — always shows Jan–Dec so sparse years still read clearly. */
export function maturityMonthBarChartPng(
  months: { monthName: string; total: number }[],
  year: number,
  opts: { width?: number; height?: number } & ChartColorOpts = {},
): { buffer: Buffer; width: number; height: number } {
  const width = opts.width ?? 520;
  const height = opts.height ?? 320;
  const canvas = createCanvas(width * SCALE, height * SCALE);
  const ctx = canvas.getContext("2d");
  ctx.scale(SCALE, SCALE);

  const marginL = layoutPx(72);
  const marginR = layoutPx(16);
  const marginT = layoutPx(36);
  const marginB = layoutPx(56);
  const plotW = width - marginL - marginR;
  const plotH = height - marginT - marginB;
  const plotX = marginL;
  const plotY = marginT;
  const bg = paintBarChartFrame(
    ctx,
    width,
    height,
    { x: plotX, y: plotY, w: plotW, h: plotH },
    opts.colors,
    opts.plotBackground,
  );

  const title = `Investment Maturities in ${year}`;
  ctx.fillStyle = "#000000";
  ctx.font = canvasFont(12, true);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(title, width / 2, 8);

  const byName = new Map(months.map((m) => [m.monthName, m.total]));
  const fullYear = ALL_MONTH_NAMES.map((monthName) => ({
    monthName,
    shortName: MONTH_SHORT_NAMES[ALL_MONTH_NAMES.indexOf(monthName)] ?? monthName.slice(0, 3),
    total: byName.get(monthName) ?? 0,
  }));

  const maxVal = Math.max(...fullYear.map((m) => m.total), 1);
  const yMax = Math.max(100_000_000, Math.ceil(maxVal / 100_000_000) * 100_000_000);
  const n = fullYear.length;
  const gap = 8;
  const barW = (plotW - gap * (n + 1)) / n;

  ctx.strokeStyle = bg.gridColor;
  ctx.lineWidth = 1;
  ctx.font = canvasFont(9);
  ctx.fillStyle = "#000000";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  const tickStep = yMax <= 500_000_000 ? 100_000_000 : 200_000_000;
  for (let tick = 0; tick <= yMax; tick += tickStep) {
    const ty = plotY + plotH - (tick / yMax) * plotH;
    ctx.beginPath();
    ctx.moveTo(plotX, ty);
    ctx.lineTo(plotX + plotW, ty);
    ctx.stroke();
    ctx.fillText(tick.toLocaleString("en-US"), plotX - 6, ty);
  }

  ctx.save();
  ctx.translate(16, plotY + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  ctx.font = canvasFont(10);
  ctx.fillText("Amount (Rs.)", 0, 0);
  ctx.restore();

  fullYear.forEach((m, i) => {
    const barH = (m.total / yMax) * plotH;
    const bx = plotX + gap + i * (barW + gap);
    const by = plotY + plotH - barH;
    if (m.total > 0) {
      const custom = opts.colors?.[m.monthName];
      if (custom) {
        ctx.fillStyle = colorForChartSegment(i, m.monthName, opts.colors);
        ctx.fillRect(bx, by, barW, barH);
      } else {
        const grad = ctx.createLinearGradient(bx, by, bx, plotY + plotH);
        grad.addColorStop(0, "#E26B6B");
        grad.addColorStop(1, "#C00000");
        ctx.fillStyle = grad;
        ctx.fillRect(bx, by, barW, barH);
      }
      ctx.fillStyle = "#000000";
      ctx.textAlign = "center";
      const valueLabel = formatChartMoney(m.total);
      const labelMaxWidth = barW + 8;
      const labelRoomAbove = by - plotY;
      const placeInsideBar = labelRoomAbove < 14;
      drawFittedCenteredText(
        ctx,
        valueLabel,
        bx + barW / 2,
        placeInsideBar ? Math.max(plotY + 8, by + 6) : by - 4,
        labelMaxWidth,
        {
          maxSize: 9,
          minSize: 6,
          baseline: placeInsideBar ? "top" : "bottom",
          fontFamily: canvasFontFamily(),
        },
      );
    }
    ctx.fillStyle = "#000000";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.font = canvasFont(8);
    ctx.fillText(m.shortName, bx + barW / 2, plotY + plotH + 4);
  });

  ctx.font = canvasFont(10);
  ctx.textAlign = "center";
  ctx.fillText("Maturing Month", plotX + plotW / 2, height - 12);

  return { buffer: canvas.toBuffer("image/png"), width, height };
}

/** Period-wise maturity totals by year — board Schedule B(4) styling. */
export function periodWiseMaturityBarChartPng(
  years: { year: number; total: number }[],
  opts: { width?: number; height?: number } & ChartColorOpts = {},
): { buffer: Buffer; width: number; height: number } {
  const width = opts.width ?? 540;
  const height = opts.height ?? 340;
  const canvas = createCanvas(width * SCALE, height * SCALE);
  const ctx = canvas.getContext("2d");
  ctx.scale(SCALE, SCALE);

  const marginL = layoutPx(72);
  const marginR = layoutPx(16);
  const marginT = layoutPx(44);
  const marginB = layoutPx(64);
  const plotW = width - marginL - marginR;
  const plotH = height - marginT - marginB;
  const plotX = marginL;
  const plotY = marginT;
  const bg = paintBarChartFrame(
    ctx,
    width,
    height,
    { x: plotX, y: plotY, w: plotW, h: plotH },
    opts.colors,
    opts.plotBackground,
  );

  ctx.fillStyle = "#000000";
  ctx.font = canvasFont(12, true);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("Total Maturities - Period wise", width / 2, 8);

  const maxVal = Math.max(...years.map((y) => y.total), 1);
  const yMax = Math.max(1_000_000_000, Math.ceil(maxVal / 1_000_000_000) * 1_000_000_000);
  const n = years.length || 1;
  const gap = Math.max(6, Math.min(14, Math.floor(plotW / (n * 8))));
  const barW = (plotW - gap * (n + 1)) / n;

  ctx.strokeStyle = bg.gridColor;
  ctx.lineWidth = 1;
  ctx.font = canvasFont(9);
  ctx.fillStyle = "#000000";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  const tickStep = yMax <= 7_000_000_000 ? 1_000_000_000 : 2_000_000_000;
  for (let tick = 0; tick <= yMax; tick += tickStep) {
    const ty = plotY + plotH - (tick / yMax) * plotH;
    ctx.beginPath();
    ctx.moveTo(plotX, ty);
    ctx.lineTo(plotX + plotW, ty);
    ctx.stroke();
    ctx.fillText(formatAxisBillions(tick), plotX - 6, ty);
  }

  ctx.save();
  ctx.translate(16, plotY + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  ctx.font = canvasFont(10);
  ctx.fillText("Amount (Rs. Billions)", 0, 0);
  ctx.restore();

  years.forEach((y, i) => {
    // Leave room above every bar so value labels never sit on dark fill.
    const labelHeadroom = 28;
    const barH = (y.total / yMax) * (plotH - labelHeadroom);
    const bx = plotX + gap + i * (barW + gap);
    const by = plotY + plotH - barH;
    const yearKey = String(y.year);
    const custom = opts.colors?.[yearKey];
    if (custom) {
      ctx.fillStyle = colorForChartSegment(i, yearKey, opts.colors);
      ctx.fillRect(bx, by, barW, barH);
    } else {
      const barGrad = ctx.createLinearGradient(bx, by, bx, plotY + plotH);
      barGrad.addColorStop(0, "#A52A2A");
      barGrad.addColorStop(1, "#800000");
      ctx.fillStyle = barGrad;
      ctx.fillRect(bx, by, barW, barH);
    }

    const slotW = Math.max(barW + gap - 2, 18);
    const longLabel = formatCompactChartMoney(y.total);
    ctx.font = canvasFont(7);
    const valueLabel = ctx.measureText(longLabel).width <= slotW ? longLabel : formatBillionsLabel(y.total);
    const shortFits = ctx.measureText(valueLabel).width <= slotW;
    drawFittedCenteredText(ctx, valueLabel, bx + barW / 2, by - 3 - (shortFits || i % 2 === 0 ? 0 : 11), slotW, {
      maxSize: 8,
      minSize: 6,
      baseline: "bottom",
      fontFamily: canvasFontFamily(),
    });

    ctx.save();
    ctx.translate(bx + barW / 2, plotY + plotH + 6);
    ctx.rotate(-Math.PI / 6);
    ctx.fillStyle = "#000000";
    ctx.textBaseline = "top";
    ctx.textAlign = "center";
    ctx.font = canvasFont(9);
    ctx.fillText(String(y.year), 0, 0);
    ctx.restore();
  });

  ctx.font = canvasFont(10);
  ctx.fillStyle = "#000000";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("Maturing in", plotX + plotW / 2, height - 10);

  return { buffer: canvas.toBuffer("image/png"), width, height };
}

/** Debenture maturity totals by year — board Schedule B(6)i styling. */
export function debentureMaturitiesBarChartPng(
  years: { year: number; total: number }[],
  opts: { width?: number; height?: number } & ChartColorOpts = {},
): { buffer: Buffer; width: number; height: number } {
  const width = opts.width ?? 560;
  const height = opts.height ?? 340;
  const canvas = createCanvas(width * SCALE, height * SCALE);
  const ctx = canvas.getContext("2d");
  ctx.scale(SCALE, SCALE);

  const maxVal = Math.max(...years.map((y) => y.total), 1);
  const yMax = niceMoneyAxisMax(maxVal);
  const tickStep = pickMoneyTickStep(yMax);
  ctx.font = canvasFont(9);
  let maxTickW = 0;
  for (let tick = 0; tick <= yMax; tick += tickStep) {
    maxTickW = Math.max(maxTickW, ctx.measureText(formatChartMoney(tick)).width);
  }
  // Rotated axis title sits in its own band, left of the tick numbers.
  const axisBand = layoutPx(18);
  const marginL = Math.ceil(axisBand + 10 + maxTickW + 8);
  const marginR = layoutPx(36);
  const marginT = layoutPx(40);
  const marginB = layoutPx(52);
  const plotW = Math.max(40, width - marginL - marginR);
  const plotH = height - marginT - marginB;
  const plotX = marginL;
  const plotY = marginT;
  const bg = paintBarChartFrame(
    ctx,
    width,
    height,
    { x: plotX, y: plotY, w: plotW, h: plotH },
    opts.colors,
    opts.plotBackground,
  );

  ctx.fillStyle = "#000000";
  ctx.font = canvasFont(13, true);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("Debenture Maturities", width / 2, 10);

  const n = years.length || 1;
  let gap = Math.max(8, Math.min(22, Math.floor(plotW / (n * 6))));
  let barW = (plotW - gap * (n + 1)) / n;
  if (barW < 14) {
    gap = 6;
    barW = Math.max(6, (plotW - gap * (n + 1)) / n);
  }

  ctx.strokeStyle = bg.gridColor;
  ctx.lineWidth = 1;
  ctx.font = canvasFont(9);
  ctx.fillStyle = "#333333";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let tick = 0; tick <= yMax; tick += tickStep) {
    const ty = plotY + plotH - (tick / yMax) * plotH;
    ctx.beginPath();
    ctx.moveTo(plotX, ty);
    ctx.lineTo(plotX + plotW, ty);
    ctx.stroke();
    ctx.fillText(formatChartMoney(tick), plotX - 8, ty);
  }

  ctx.save();
  ctx.translate(axisBand / 2, plotY + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  ctx.font = canvasFont(10);
  ctx.fillStyle = "#000000";
  ctx.fillText("Amount (Rs.)", 0, 0);
  ctx.restore();

  years.forEach((y, i) => {
    const barH = (y.total / yMax) * plotH;
    const bx = plotX + gap + i * (barW + gap);
    const by = plotY + plotH - barH;
    const label = String(y.year);
    const custom = opts.colors?.[label];
    if (custom) {
      ctx.fillStyle = colorForChartSegment(i, label, opts.colors);
      ctx.fillRect(bx, by, barW, barH);
    } else {
      const barGrad = ctx.createLinearGradient(bx, by, bx, plotY + plotH);
      barGrad.addColorStop(0, "#9B3048");
      barGrad.addColorStop(1, "#6E1F32");
      ctx.fillStyle = barGrad;
      ctx.fillRect(bx, by, barW, barH);
    }

    const valueLabel = formatChartMoney(y.total);
    ctx.font = canvasFont(8);
    const labelW = ctx.measureText(valueLabel).width;
    const half = labelW / 2 + 2;
    const labelCx = Math.min(width - half, Math.max(half, bx + barW / 2));
    const labelY = Math.max(plotY + 12, by - 4);
    drawFittedCenteredText(ctx, valueLabel, labelCx, labelY, Math.max(24, width - 4), {
      maxSize: 8,
      minSize: 6,
      baseline: "bottom",
    });

    ctx.fillStyle = "#000000";
    ctx.font = canvasFont(10);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(String(y.year), bx + barW / 2, plotY + plotH + 8);
  });

  ctx.font = canvasFont(10);
  ctx.fillStyle = "#000000";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("Year", plotX + plotW / 2, height - 12);

  return { buffer: canvas.toBuffer("image/png"), width, height };
}

function formatChartMoney(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/** Compact bar labels aligned with the billions axis (e.g. 9.79 Bn, 0.25 Bn). */
function formatCompactChartMoney(n: number): string {
  return `${formatBillionsLabel(n)} Bn`;
}

function formatBillionsLabel(n: number): string {
  return (n / 1_000_000_000).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Y-axis ticks in billions for the period-wise chart. */
function formatAxisBillions(n: number): string {
  if (n === 0) return "0";
  return (n / 1_000_000_000).toLocaleString("en-US", {
    maximumFractionDigits: 0,
  });
}

function niceMoneyAxisMax(maxVal: number): number {
  if (maxVal <= 0) return 1_000_000_000;
  const headroom = maxVal * 1.12;
  const steps = [
    100_000_000,
    200_000_000,
    500_000_000,
    1_000_000_000,
    2_000_000_000,
    5_000_000_000,
  ];
  for (const step of steps) {
    const ticks = Math.ceil(headroom / step);
    if (ticks <= 6) return ticks * step;
  }
  return Math.ceil(headroom / 1_000_000_000) * 1_000_000_000;
}

function pickMoneyTickStep(yMax: number): number {
  if (yMax <= 600_000_000) return 100_000_000;
  if (yMax <= 1_500_000_000) return 200_000_000;
  if (yMax <= 3_000_000_000) return 500_000_000;
  return 1_000_000_000;
}

function drawFittedCenteredText(
  ctx: SKRSContext2D,
  text: string,
  cx: number,
  y: number,
  maxWidth: number,
  opts: {
    maxSize: number;
    minSize: number;
    baseline: SKRSContext2D["textBaseline"];
    fontFamily?: string;
  },
): void {
  const family = opts.fontFamily ?? canvasFontFamily();
  let size = scaleFontSize(opts.maxSize);
  const minSize = scaleFontSize(opts.minSize);
  ctx.fillStyle = "#000000";
  ctx.textAlign = "center";
  ctx.textBaseline = opts.baseline;
  while (size > minSize) {
    ctx.font = `${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 0.5;
  }
  ctx.font = `${size}px ${family}`;
  ctx.fillText(text, cx, y);
}
