/** Default schedule header labels per report (overridable via form field `scheduleLabel`). */
export const SCHEDULE_LABEL_DEFAULTS = {
  "schedule-c3": "Schedule - C (3)",
  "maturity-wise": "",
  "month-maturity-summary": "Schedule B (3) i",
  "schedule-c5": "Schedule C(5)",
  "schedule-c6": "Schedule - B (6)",
  "schedule-c6i": "Schedule - B (6) i",
  "portfolio-share": "",
  "schedule-c4": "Schedule - B (4)",
} as const;

export type ScheduleLabelReportSlug = keyof typeof SCHEDULE_LABEL_DEFAULTS;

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
