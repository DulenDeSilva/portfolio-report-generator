import type { ChartColorMap } from "../reports/shared/charts.js";

/** Default schedule header labels per report (overridable via form field `scheduleLabel`). */
export const SCHEDULE_LABEL_DEFAULTS = {
  "schedule-c3": "Schedule - C (3)",
  "maturity-wise": "",
  "month-maturity-summary": "Schedule B (3) i",
  "schedule-c5": "Schedule C(5)",
  "schedule-c6": "Schedule - B (6)",
  "schedule-c6i": "Schedule - B (6) i",
  "portfolio-share": "",
  "institution-rating": "",
  "schedule-c4": "Schedule - B (4)",
  ratewise: "",
} as const;

export type ScheduleLabelReportSlug = keyof typeof SCHEDULE_LABEL_DEFAULTS;

export function chartColorsFromBody(body: Record<string, unknown>): ChartColorMap | undefined {
  const raw = body.chartColors;
  if (raw === undefined || raw === "") return undefined;
  let parsed: Record<string, string>;
  if (typeof raw === "string") {
    parsed = JSON.parse(raw) as Record<string, string>;
  } else if (typeof raw === "object" && raw !== null) {
    parsed = raw as Record<string, string>;
  } else {
    return undefined;
  }
  const entries = Object.entries(parsed).filter(([, v]) => String(v).trim() !== "");
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

export function scheduleLabelFromBody(
  body: Record<string, unknown>,
  reportSlug: ScheduleLabelReportSlug,
): string | undefined {
  const fallback = SCHEDULE_LABEL_DEFAULTS[reportSlug];
  const raw = body.scheduleLabel ?? body.scheduleNumber;
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return fallback || undefined;
  }
  return String(raw).trim();
}
