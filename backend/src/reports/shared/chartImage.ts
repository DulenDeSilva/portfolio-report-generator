import { createCanvas } from "@napi-rs/canvas";
import { CHART_COLORS } from "./charts.js";

const PCT = new Intl.NumberFormat("en-US", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export interface ChartDatum {
  label: string;
  value: number;
}

/** Render upscaled for a crisp embedded image. */
const SCALE = 2;

/**
 * Render a pie chart (with legend) to a PNG buffer for embedding in Excel.
 * Returns the buffer plus the logical (unscaled) width/height.
 */
export function pieChartPng(
  data: ChartDatum[],
  opts: { width?: number; height?: number; title?: string } = {},
): { buffer: Buffer; width: number; height: number } {
  const width = opts.width ?? 420;
  const height = opts.height ?? 240;
  const canvas = createCanvas(width * SCALE, height * SCALE);
  const ctx = canvas.getContext("2d");
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  let top = 8;
  if (opts.title) {
    ctx.fillStyle = "#000000";
    ctx.font = "bold 13px Arial";
    ctx.textBaseline = "top";
    ctx.fillText(opts.title, 8, top);
    top += 20;
  }

  const total = data.reduce((s, d) => s + d.value, 0);
  const radius = Math.min(height - top - 16, 180) / 2;
  const cx = radius + 16;
  const cy = top + radius + 4;

  let start = -Math.PI / 2;
  data.forEach((d, i) => {
    if (d.value <= 0 || total <= 0) return;
    const angle = (d.value / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, start, start + angle);
    ctx.closePath();
    ctx.fillStyle = CHART_COLORS[i % CHART_COLORS.length];
    ctx.fill();
    start += angle;
  });

  // Legend to the right of the pie.
  const lx = cx + radius + 24;
  let ly = top;
  ctx.font = "11px Arial";
  ctx.textBaseline = "middle";
  data.forEach((d, i) => {
    ctx.fillStyle = CHART_COLORS[i % CHART_COLORS.length];
    ctx.fillRect(lx, ly + 2, 11, 11);
    ctx.fillStyle = "#000000";
    const share = total > 0 ? PCT.format(d.value / total) : "";
    ctx.fillText(`${d.label}  ${share}`, lx + 16, ly + 8);
    ly += 18;
  });

  return { buffer: canvas.toBuffer("image/png"), width, height };
}

/** Render a vertical bar chart to a PNG buffer (used by Schedule C6i). */
export function barChartPng(
  data: ChartDatum[],
  opts: { width?: number; height?: number; title?: string; color?: string } = {},
): { buffer: Buffer; width: number; height: number } {
  const width = opts.width ?? 460;
  const height = opts.height ?? 240;
  const color = opts.color ?? CHART_COLORS[0];
  const canvas = createCanvas(width * SCALE, height * SCALE);
  const ctx = canvas.getContext("2d");
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  let top = 8;
  if (opts.title) {
    ctx.fillStyle = "#000000";
    ctx.font = "bold 13px Arial";
    ctx.textBaseline = "top";
    ctx.fillText(opts.title, 8, top);
    top += 22;
  }

  const padL = 8;
  const padR = 8;
  const axisY = height - 28;
  const plotTop = top + 6;
  const plotH = axisY - plotTop;
  const max = Math.max(...data.map((d) => d.value), 1);
  const n = data.length || 1;
  const gap = 10;
  const barW = (width - padL - padR - gap * (n + 1)) / n;

  ctx.font = "10px Arial";
  ctx.textBaseline = "alphabetic";
  data.forEach((d, i) => {
    const barH = (d.value / max) * plotH;
    const bx = padL + gap + i * (barW + gap);
    const by = axisY - barH;
    ctx.fillStyle = color;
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
