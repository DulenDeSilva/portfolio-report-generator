import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConvertPortfolio } from "./ConvertPortfolio.js";
import {
  MONTH_OPTIONS,
  REPORTS,
  type InvestmentMaturitiesPreviewResult,
  type MasterInspectResult,
  type MonthMaturitySummaryPreviewResult,
  type MaturityWisePreviewResult,
  type ReportFormat,
  type ReportGenerateOptions,
  type ReportId,
  type ReportPreviewResult,
  type ScheduleC3PreviewResult,
  type ScheduleC4PreviewResult,
  type ScheduleC5PreviewResult,
  type ScheduleC6PreviewResult,
  type ScheduleC6iPreviewResult,
  type PortfolioSharePreviewResult,
  type InstitutionRatingPreviewResult,
  downloadBlob,
  generateReport,
  generateScheduleC5FromItms,
  inspectItmsPortfolio,
  inspectMaster,
  loginToItms,
  clearStoredItmsSession,
  getStoredItmsToken,
  getStoredItmsUsername,
  previewReport,
  previewScheduleC5FromItms,
  previewReportPdf,
  formatRatingPeriodLabel,
  defaultChartColorForSegment,
  yearFromAsAtLabel,
  type ChartColorMap,
} from "./api.js";

type Status = { kind: "idle" | "loading" | "error" | "ready"; message?: string };

function isC3Preview(meta: ReportPreviewResult): meta is ScheduleC3PreviewResult {
  return "maturityYear" in meta;
}

function isMaturityWisePreview(meta: ReportPreviewResult): meta is MaturityWisePreviewResult {
  return "yearCount" in meta;
}

function isInvestmentMaturitiesPreview(
  meta: ReportPreviewResult,
): meta is InvestmentMaturitiesPreviewResult {
  return "scope" in meta && "sections" in meta;
}

function isMonthMaturitySummaryPreview(
  meta: ReportPreviewResult,
): meta is MonthMaturitySummaryPreviewResult {
  return "scheduleLabel" in meta && "months" in meta && !("scope" in meta);
}

function isScheduleC4Preview(meta: ReportPreviewResult): meta is ScheduleC4PreviewResult {
  return "years" in meta && "totalMaturities" in meta && !("institutions" in meta);
}

function isPortfolioSharePreview(meta: ReportPreviewResult): meta is PortfolioSharePreviewResult {
  return "lines" in meta && "totalPortfolio" in meta && !("rowCount" in meta) && !("institutions" in meta);
}

function isScheduleC6iPreview(meta: ReportPreviewResult): meta is ScheduleC6iPreviewResult {
  return "years" in meta && "rowCount" in meta && "grandTotal" in meta && !("totalMaturities" in meta);
}

function isInstitutionRatingPreview(meta: ReportPreviewResult): meta is InstitutionRatingPreviewResult {
  return "institutionTotal" in meta && "rows" in meta;
}

function isScheduleC6Preview(meta: ReportPreviewResult): meta is ScheduleC6PreviewResult {
  return "institutions" in meta && !("ratingPeriod1Label" in meta);
}

function isScheduleC5Preview(meta: ReportPreviewResult): meta is ScheduleC5PreviewResult {
  return "institutions" in meta && "ratingPeriod1Label" in meta;
}

export function App() {
  const [mode, setMode] = useState<"reports" | "convert">("reports");
  const [file, setFile] = useState<File | null>(null);
  const [reportId, setReportId] = useState<ReportId>("maturity-wise");
  const [pageNumber, setPageNumber] = useState(22);
  const [scheduleLabel, setScheduleLabel] = useState("");
  const [chartSegments, setChartSegments] = useState<string[]>([]);
  const [chartColors, setChartColors] = useState<ChartColorMap>({});
  const [maturityYear, setMaturityYear] = useState(2026);
  const [maturityMonth, setMaturityMonth] = useState(3);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMeta, setPreviewMeta] = useState<ReportPreviewResult | null>(null);
  const [inspectResult, setInspectResult] = useState<MasterInspectResult | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [busyFormat, setBusyFormat] = useState<ReportFormat | null>(null);
  const [busyAllMonths, setBusyAllMonths] = useState<ReportFormat | null>(null);
  const [ratingPeriod1Date, setRatingPeriod1Date] = useState("");
  const [ratingPeriod2Date, setRatingPeriod2Date] = useState("");
  const [institutionRatings, setInstitutionRatings] = useState<
    Record<string, { period1: string; period2: string }>
  >({});
  const [fdInstitutionRows, setFdInstitutionRows] = useState<
    { institution: string; amount: string; share: string }[]
  >([]);
  const [agreedRatingLabel, setAgreedRatingLabel] = useState("A & above");
  const [institutionCurrentRatings, setInstitutionCurrentRatings] = useState<
    Record<string, string>
  >({});
  const [institutionRatingRows, setInstitutionRatingRows] = useState<
    { institution: string; total: string; share: string }[]
  >([]);
  const [dragging, setDragging] = useState(false);
  const [dataSource, setDataSource] = useState<"excel" | "itms">("excel");
  const [itmsAsAtDate, setItmsAsAtDate] = useState("");
  const [itmsUsername, setItmsUsername] = useState(() => getStoredItmsUsername() ?? "");
  const [itmsPassword, setItmsPassword] = useState("");
  const [itmsSignedIn, setItmsSignedIn] = useState(() => Boolean(getStoredItmsToken()));
  const [itmsSigningIn, setItmsSigningIn] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  const report = useMemo(() => REPORTS.find((r) => r.id === reportId)!, [reportId]);
  const maturityOptions = useMemo(
    () => ({ year: maturityYear, month: maturityMonth, scope: "month" as const }),
    [maturityYear, maturityMonth],
  );
  const reportYearOptions = useMemo(() => {
    if (!report.usesYearPicker && !report.usesMaturityPeriod) return undefined;
    if (report.usesMaturityPeriod) return maturityOptions;
    return { year: maturityYear };
  }, [report, maturityOptions, maturityYear]);

  const ratingPeriod1Label = useMemo(
    () => formatRatingPeriodLabel(ratingPeriod1Date),
    [ratingPeriod1Date],
  );
  const ratingPeriod2Label = useMemo(
    () => formatRatingPeriodLabel(ratingPeriod2Date),
    [ratingPeriod2Date],
  );

  const reportGenerateOptions = useMemo((): ReportGenerateOptions | undefined => {
    const opts: ReportGenerateOptions = { ...(reportYearOptions ?? {}) };
    if (report.usesChartColors && Object.keys(chartColors).length > 0) {
      opts.chartColors = chartColors;
    }
    if (report.usesFdRatings) {
      opts.ratingPeriod1 = ratingPeriod1Label;
      opts.ratingPeriod2 = ratingPeriod2Label;
      opts.ratings = Object.fromEntries(
        fdInstitutionRows.map((row) => [
          row.institution,
          {
            period1: institutionRatings[row.institution]?.period1 ?? "",
            period2: institutionRatings[row.institution]?.period2 ?? "",
          },
        ]),
      );
    }
    if (report.usesInstitutionRatings) {
      opts.agreedRatingLabel = agreedRatingLabel;
      opts.ratings = Object.fromEntries(
        institutionRatingRows.map((row) => [
          row.institution,
          { current: institutionCurrentRatings[row.institution] ?? "" },
        ]),
      );
    }
    return Object.keys(opts).length > 0 ? opts : undefined;
  }, [
    report,
    reportYearOptions,
    chartColors,
    ratingPeriod1Label,
    ratingPeriod2Label,
    fdInstitutionRows,
    institutionRatings,
    agreedRatingLabel,
    institutionRatingRows,
    institutionCurrentRatings,
  ]);

  const setPreview = useCallback((url: string | null) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = url;
    setPreviewUrl(url);
  }, []);

  useEffect(() => {
    setPreview(null);
    setPreviewMeta(null);
    setStatus({ kind: "idle" });
  }, [
    file,
    pageNumber,
    scheduleLabel,
    chartColors,
    reportId,
    maturityYear,
    maturityMonth,
    ratingPeriod1Date,
    ratingPeriod2Date,
    dataSource,
    itmsAsAtDate,
    setPreview,
  ]);

  useEffect(() => {
    // Excel path only — ITMS Schedule C5 sets chart segments after Load from ITMS.
    if (dataSource === "itms") return;
    if (!file || !inspectResult || !report.usesChartColors) {
      setChartSegments([]);
      return;
    }
    let cancelled = false;
    previewReport(reportId, file, pageNumber, scheduleLabel, reportYearOptions)
      .then((meta) => {
        if (cancelled) return;
        const segments =
          meta && typeof meta === "object" && "chartSegments" in meta && Array.isArray(meta.chartSegments)
            ? meta.chartSegments
            : [];
        setChartSegments(segments);
        setChartColors((prev) => {
          const next: ChartColorMap = {};
          segments.forEach((label, i) => {
            next[label] = prev[label] ?? defaultChartColorForSegment(reportId, i);
          });
          return next;
        });
      })
      .catch(() => {
        if (!cancelled) setChartSegments([]);
      });
    return () => {
      cancelled = true;
    };
  }, [file, inspectResult, report, reportId, pageNumber, scheduleLabel, reportYearOptions, dataSource]);

  useEffect(() => {
    if (!file || reportId !== "institution-rating" || !inspectResult) {
      setInstitutionRatingRows([]);
      return;
    }
    let cancelled = false;
    previewReport("institution-rating", file, pageNumber, scheduleLabel, {
      agreedRatingLabel,
    })
      .then((meta) => {
        if (cancelled || !isInstitutionRatingPreview(meta)) return;
        const rows = meta.rows.map((r) => ({
          institution: r.institution,
          total: r.total,
          share: r.share,
        }));
        setInstitutionRatingRows(rows);
        setInstitutionCurrentRatings((prev) => {
          const next = { ...prev };
          for (const row of meta.rows) {
            if (next[row.institution] === undefined) {
              next[row.institution] = row.currentRating;
            }
          }
          const names = meta.rows.map((r) => r.institution);
          for (const key of Object.keys(next)) {
            if (!names.includes(key)) delete next[key];
          }
          return next;
        });
      })
      .catch(() => {
        if (!cancelled) setInstitutionRatingRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [file, reportId, inspectResult, pageNumber, scheduleLabel, agreedRatingLabel]);

  useEffect(() => {
    if (!file || reportId !== "schedule-c5" || !inspectResult || dataSource !== "excel") {
      if (dataSource === "excel") setFdInstitutionRows([]);
      return;
    }
    let cancelled = false;
    previewReport("schedule-c5", file, pageNumber, scheduleLabel, {
      ratingPeriod1: ratingPeriod1Label,
      ratingPeriod2: ratingPeriod2Label,
    })
      .then((meta) => {
        if (cancelled || !isScheduleC5Preview(meta)) return;
        const rows = meta.institutions.map((r) => ({
          institution: r.institution,
          amount: r.amount,
          share: r.share,
        }));
        setFdInstitutionRows(rows);
        const names = rows.map((r) => r.institution);
        setInstitutionRatings((prev) => {
          const next = { ...prev };
          for (const row of meta.institutions) {
            if (!next[row.institution]) {
              next[row.institution] = {
                period1: row.ratingPeriod1,
                period2: row.ratingPeriod2,
              };
            }
          }
          for (const key of Object.keys(next)) {
            if (!names.includes(key)) delete next[key];
          }
          return next;
        });
      })
      .catch(() => {
        if (!cancelled) setFdInstitutionRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [file, reportId, inspectResult, pageNumber, scheduleLabel, ratingPeriod1Label, ratingPeriod2Label, dataSource]);

  useEffect(() => {
    if (reportId !== "schedule-c5" || !inspectResult || dataSource !== "itms" || !itmsAsAtDate) {
      if (dataSource === "itms") setFdInstitutionRows([]);
      return;
    }
    let cancelled = false;
    previewScheduleC5FromItms(itmsAsAtDate, pageNumber, scheduleLabel, {
      ratingPeriod1: ratingPeriod1Label,
      ratingPeriod2: ratingPeriod2Label,
    })
      .then((meta) => {
        if (cancelled) return;
        const rows = meta.institutions.map((r) => ({
          institution: r.institution,
          amount: r.amount,
          share: r.share,
        }));
        setFdInstitutionRows(rows);
        const names = rows.map((r) => r.institution);
        setInstitutionRatings((prev) => {
          const next = { ...prev };
          for (const row of meta.institutions) {
            if (!next[row.institution]) {
              next[row.institution] = {
                period1: row.ratingPeriod1,
                period2: row.ratingPeriod2,
              };
            }
          }
          for (const key of Object.keys(next)) {
            if (!names.includes(key)) delete next[key];
          }
          return next;
        });
        // Same chart-colour pickers as Excel C5 — one colour per institution pie slice.
        if (meta.chartSegments?.length) {
          const segments = meta.chartSegments;
          setChartSegments(segments);
          setChartColors((prev) => {
            const next: ChartColorMap = {};
            segments.forEach((label, i) => {
              next[label] = prev[label] ?? defaultChartColorForSegment("schedule-c5", i);
            });
            return next;
          });
        } else {
          setChartSegments(names);
          setChartColors((prev) => {
            const next: ChartColorMap = {};
            names.forEach((label, i) => {
              next[label] = prev[label] ?? defaultChartColorForSegment("schedule-c5", i);
            });
            return next;
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFdInstitutionRows([]);
          setChartSegments([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    reportId,
    inspectResult,
    dataSource,
    itmsAsAtDate,
    pageNumber,
    scheduleLabel,
    ratingPeriod1Label,
    ratingPeriod2Label,
  ]);

  useEffect(() => {
    if (reportId !== "schedule-c5") {
      setDataSource("excel");
      setItmsAsAtDate("");
      setRatingPeriod1Date("");
      setRatingPeriod2Date("");
      setInstitutionRatings({});
      setFdInstitutionRows([]);
    }
    if (reportId !== "institution-rating") {
      setAgreedRatingLabel("A & above");
      setInstitutionCurrentRatings({});
      setInstitutionRatingRows([]);
    }
  }, [reportId, file]);

  useEffect(() => {
    if (dataSource !== "excel") {
      return;
    }
    if (!file) {
      setInspectResult(null);
      return;
    }
    let cancelled = false;
    setInspecting(true);
    setStatus({ kind: "loading", message: "Reading portfolio…" });
    inspectMaster(file)
      .then((result) => {
        if (cancelled) return;
        setInspectResult(result);
        const y = yearFromAsAtLabel(result.asAtLabel);
        if (y) setMaturityYear(y);
        if (!result.reconciliation.ok) {
          setStatus({
            kind: "error",
            message:
              "Portfolio parsed but totals do not reconcile — preview is available; PDF/Excel download will be blocked until the file structure matches.",
          });
        } else {
          setStatus({ kind: "ready" });
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setInspectResult(null);
        setStatus({
          kind: "error",
          message: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => {
        if (!cancelled) setInspecting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [file, dataSource]);

  const loadFromItms = useCallback(async () => {
    if (!itmsAsAtDate) {
      setStatus({ kind: "error", message: "Choose an as-at date before loading from ITMS." });
      return;
    }
    if (!getStoredItmsToken()) {
      setStatus({
        kind: "error",
        message: "Sign in to ITMS first (same username and password as the ITMS application).",
      });
      setItmsSignedIn(false);
      return;
    }
    setInspecting(true);
    setStatus({ kind: "loading", message: "Loading approved fixed deposits from ITMS…" });
    try {
      const result = await inspectItmsPortfolio(itmsAsAtDate);
      setInspectResult(result);
      const y = yearFromAsAtLabel(result.asAtLabel);
      if (y) setMaturityYear(y);
      setStatus({ kind: "ready" });
    } catch (err) {
      setInspectResult(null);
      const message = err instanceof Error ? err.message : String(err);
      if (/401|invalid token|sign in|login/i.test(message)) {
        clearStoredItmsSession();
        setItmsSignedIn(false);
        setStatus({
          kind: "error",
          message: "ITMS session expired. Sign in again, then Load from ITMS.",
        });
      } else {
        setStatus({ kind: "error", message });
      }
    } finally {
      setInspecting(false);
    }
  }, [itmsAsAtDate]);

  const signInToItms = useCallback(async () => {
    if (!itmsUsername.trim() || !itmsPassword) {
      setStatus({ kind: "error", message: "Enter your ITMS username and password." });
      return;
    }
    setItmsSigningIn(true);
    setStatus({ kind: "loading", message: "Signing in to ITMS…" });
    try {
      const result = await loginToItms(itmsUsername, itmsPassword);
      setItmsPassword("");
      setItmsSignedIn(true);
      setStatus({
        kind: "ready",
        message: `Signed in to ITMS as ${result.user?.username ?? itmsUsername.trim()}.`,
      });
    } catch (err) {
      setItmsSignedIn(false);
      setStatus({
        kind: "error",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setItmsSigningIn(false);
    }
  }, [itmsUsername, itmsPassword]);

  const signOutItms = useCallback(() => {
    clearStoredItmsSession();
    setItmsSignedIn(false);
    setItmsPassword("");
    setInspectResult(null);
    setFdInstitutionRows([]);
    setChartSegments([]);
    setStatus({ kind: "idle", message: "Signed out of ITMS." });
  }, []);

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  const handleFiles = useCallback((files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    if (!/\.xlsx$/i.test(f.name)) {
      setStatus({ kind: "error", message: "Please select a .xlsx master file." });
      return;
    }
    setFile(f);
  }, []);

  const onReportChange = useCallback((id: ReportId) => {
    const meta = REPORTS.find((r) => r.id === id)!;
    setReportId(id);
    if (meta.usesPageNumber) setPageNumber(meta.defaultPage);
    if (meta.usesScheduleNumber) setScheduleLabel(meta.defaultSchedule);
    setChartSegments([]);
    setChartColors({});
  }, []);

  const runPreview = useCallback(async () => {
    const portfolioReady =
      dataSource === "excel" ? Boolean(file && inspectResult) : Boolean(itmsAsAtDate && inspectResult);
    if (!portfolioReady) return;
    setPreviewing(true);
    setStatus({ kind: "loading", message: "Generating preview…" });
    try {
      const opts = reportGenerateOptions;
      if (dataSource === "itms" && reportId === "schedule-c5") {
        const meta = await previewScheduleC5FromItms(
          itmsAsAtDate,
          pageNumber,
          scheduleLabel,
          opts,
        );
        const { blob } = await generateScheduleC5FromItms(
          itmsAsAtDate,
          pageNumber,
          scheduleLabel,
          "pdf",
          opts,
          true,
        );
        const url = URL.createObjectURL(blob);
        setPreviewMeta(meta);
        setPreview(url);
      } else if (file) {
        const [meta, url] = await Promise.all([
          previewReport(reportId, file, pageNumber, scheduleLabel, opts),
          previewReportPdf(reportId, file, pageNumber, scheduleLabel, opts),
        ]);
        setPreviewMeta(meta);
        setPreview(url);
      }
      setStatus({ kind: "ready" });
    } catch (err) {
      setPreview(null);
      setPreviewMeta(null);
      setStatus({ kind: "error", message: err instanceof Error ? err.message : String(err) });
    } finally {
      setPreviewing(false);
    }
  }, [
    file,
    pageNumber,
    scheduleLabel,
    reportId,
    reportGenerateOptions,
    setPreview,
    dataSource,
    itmsAsAtDate,
    inspectResult,
  ]);

  const runDownload = useCallback(
    async (format: ReportFormat) => {
      const portfolioReady =
        dataSource === "excel" ? Boolean(file) : Boolean(itmsAsAtDate && inspectResult);
      if (!portfolioReady) return;
      setBusyFormat(format);
      setStatus({ kind: "loading", message: `Generating ${format.toUpperCase()}…` });
      try {
        const opts = reportGenerateOptions;
        const { blob, filename } =
          dataSource === "itms" && reportId === "schedule-c5"
            ? await generateScheduleC5FromItms(
                itmsAsAtDate,
                pageNumber,
                scheduleLabel,
                format,
                opts,
              )
            : await generateReport(reportId, file!, pageNumber, scheduleLabel, format, opts);
        downloadBlob(blob, filename);
        setStatus({ kind: "ready" });
      } catch (err) {
        setStatus({ kind: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        setBusyFormat(null);
      }
    },
    [
      file,
      pageNumber,
      scheduleLabel,
      reportId,
      reportGenerateOptions,
      dataSource,
      itmsAsAtDate,
      inspectResult,
    ],
  );

  const runDownloadAllMonths = useCallback(
    async (format: ReportFormat) => {
      if (!file) return;
      setBusyAllMonths(format);
      setStatus({ kind: "loading", message: `Generating all months (${format.toUpperCase()})…` });
      try {
        const { blob, filename } = await generateReport(
          reportId,
          file,
          pageNumber,
          scheduleLabel,
          format,
          {
            year: maturityYear,
            month: maturityMonth,
            scope: "all-months",
          },
        );
        downloadBlob(blob, filename);
        setStatus({ kind: "ready" });
      } catch (err) {
        setStatus({ kind: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        setBusyAllMonths(null);
      }
    },
    [file, maturityMonth, maturityYear, pageNumber, scheduleLabel, reportId],
  );

  const canGenerate =
    dataSource === "excel"
      ? Boolean(file && inspectResult && !inspecting)
      : Boolean(itmsAsAtDate && inspectResult && !inspecting);
  const canDownload = canGenerate && inspectResult?.reconciliation.ok;

  const inspectSummary = inspectResult ? (
    <div className={`inspect-panel${inspectResult.reconciliation.ok ? "" : " warn"}`}>
      <div className="inspect-head">
        <strong>{inspectResult.entity}</strong>
        <span className="muted">{inspectResult.asAtLabel}</span>
      </div>
      <div className="inspect-meta muted">
        Sheet: <code>{inspectResult.sheetName}</code> · {inspectResult.holdings} holdings ·{" "}
        {inspectResult.sections.length} sections ·{" "}
        {inspectResult.reconciliation.ok ? "totals reconcile" : "reconciliation failed"}
      </div>
      {!inspectResult.reconciliation.ok && (
        <ul className="inspect-failures">
          {inspectResult.reconciliation.failures.map((f) => (
            <li key={f.name}>
              {f.name} (diff Rs. {Number(f.difference).toLocaleString("en-LK")})
            </li>
          ))}
        </ul>
      )}
    </div>
  ) : null;

  const previewSummary = previewMeta ? (
    <div className="preview-summary muted">
      <span>{previewMeta.asAtLabel}</span>
      {isC3Preview(previewMeta) ? (
        <span>
          Maturity year: {previewMeta.maturityYear} · {previewMeta.rowCount} rows · Total Rs.{" "}
          {Number(previewMeta.grandTotal).toLocaleString("en-LK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      ) : isInvestmentMaturitiesPreview(previewMeta) ? (
        <span>
          {previewMeta.year} · {previewMeta.sections[0]?.title ?? "No section"} ·{" "}
          {previewMeta.sections[0]?.rowCount ?? 0} maturities
        </span>
      ) : isMonthMaturitySummaryPreview(previewMeta) ? (
        <span>
          {previewMeta.year} · {previewMeta.months.length} months · Total Rs.{" "}
          {Number(previewMeta.grandTotal).toLocaleString("en-LK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      ) : isScheduleC4Preview(previewMeta) ? (
        <span>
          {previewMeta.years.length} years · Maturities Rs.{" "}
          {Number(previewMeta.totalMaturities).toLocaleString("en-LK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      ) : isPortfolioSharePreview(previewMeta) ? (
        <span>
          {previewMeta.lines.length} categories · Total portfolio Rs.{" "}
          {Number(previewMeta.totalPortfolio).toLocaleString("en-LK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      ) : isScheduleC6iPreview(previewMeta) ? (
        <span>
          {previewMeta.rowCount} debentures · {previewMeta.years.length} years · Total Rs.{" "}
          {Number(previewMeta.grandTotal).toLocaleString("en-LK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      ) : isScheduleC6Preview(previewMeta) ? (
        <span>
          {previewMeta.institutions.length} institutions · Total Debentures Rs.{" "}
          {Number(previewMeta.grandTotal).toLocaleString("en-LK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      ) : isScheduleC5Preview(previewMeta) ? (
        <span>
          {previewMeta.institutions.length} institutions · Total FDs Rs.{" "}
          {Number(previewMeta.grandTotal).toLocaleString("en-LK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      ) : isInstitutionRatingPreview(previewMeta) ? (
        <span>
          {previewMeta.rows.length} institutions · Total Rs.{" "}
          {Number(previewMeta.institutionTotal).toLocaleString("en-LK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      ) : isMaturityWisePreview(previewMeta) ? (
        <span>
          {previewMeta.yearCount} years · {previewMeta.rowCount} holdings · Total Rs.{" "}
          {Number(previewMeta.investmentsTotal).toLocaleString("en-LK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      ) : null}
    </div>
  ) : null;

  return (
    <div className="page">
      <header className="masthead">
        <h1>Portfolio Report Generator</h1>
        <p>The Mercantile Service Provident Society</p>
      </header>

      <main className="card">
        <nav className="mode-tabs" aria-label="Application mode">
          <button
            type="button"
            className={`mode-tab${mode === "reports" ? " active" : ""}`}
            onClick={() => setMode("reports")}
          >
            Generate reports
          </button>
          <button
            type="button"
            className={`mode-tab${mode === "convert" ? " active" : ""}`}
            onClick={() => setMode("convert")}
          >
            Convert portfolio
          </button>
        </nav>

        {mode === "convert" ? (
          <ConvertPortfolio
            onUseForReports={(converted) => {
              setFile(converted);
              setMode("reports");
            }}
          />
        ) : (
          <>
        <section className="workflow-section">
          <h3 className="section-title">1. Choose report</h3>
          <label className="field report-picker grow">
            <span>Report type</span>
            <select value={reportId} onChange={(e) => onReportChange(e.target.value as ReportId)}>
              {REPORTS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          <p className="lede muted report-desc">{report.description}</p>
        </section>

        {reportId === "schedule-c5" && (
          <section className="workflow-section">
            <h3 className="section-title">2. Choose data source</h3>
            <div className="source-cards" role="radiogroup" aria-label="Data source">
              <button
                type="button"
                className={`source-card${dataSource === "excel" ? " selected" : ""}`}
                onClick={() => {
                  setDataSource("excel");
                  setInspectResult(null);
                  setChartSegments([]);
                  setChartColors({});
                  setPreview(null);
                  setPreviewMeta(null);
                }}
              >
                <span className="source-card-title">Master Excel</span>
                <span className="source-card-desc muted">
                  Upload the Schedule B Inv Portfolio file (all report types).
                </span>
              </button>
              <button
                type="button"
                className={`source-card${dataSource === "itms" ? " selected" : ""}`}
                onClick={() => {
                  setDataSource("itms");
                  setFile(null);
                  setInspectResult(null);
                  setChartSegments([]);
                  setChartColors({});
                  setFdInstitutionRows([]);
                  setPreview(null);
                  setPreviewMeta(null);
                }}
              >
                <span className="source-card-title">ITMS live data</span>
                <span className="source-card-desc muted">
                  Load approved fixed deposits from ITMS for this report.
                </span>
              </button>
            </div>
          </section>
        )}

        {reportId === "schedule-c5" && dataSource === "itms" ? (
          <section className="workflow-section itms-panel">
            <h3 className="section-title">3. Connect to ITMS &amp; load holdings</h3>

            <ol className="itms-steps">
              <li className={`itms-step${itmsSignedIn ? " done" : " active"}`}>
                <div className="itms-step-head">
                  <span className="itms-step-num">1</span>
                  <div>
                    <strong>Sign in</strong>
                    <p className="muted step-hint">Use the same username and password as the ITMS application. Password is not saved.</p>
                  </div>
                </div>
                {itmsSignedIn ? (
                  <div className="itms-session">
                    <span className="session-badge">Connected</span>
                    <span>
                      Signed in as <strong>{getStoredItmsUsername() ?? "ITMS user"}</strong>
                    </span>
                    <button type="button" className="btn ghost small" onClick={signOutItms}>
                      Sign out
                    </button>
                  </div>
                ) : (
                  <div className="itms-login-grid">
                    <label className="field grow">
                      <span>Username</span>
                      <input
                        type="text"
                        autoComplete="username"
                        value={itmsUsername}
                        onChange={(e) => setItmsUsername(e.target.value)}
                        placeholder="ITMS username"
                      />
                    </label>
                    <label className="field grow">
                      <span>Password</span>
                      <input
                        type="password"
                        autoComplete="current-password"
                        value={itmsPassword}
                        onChange={(e) => setItmsPassword(e.target.value)}
                        placeholder="ITMS password"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void signInToItms();
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void signInToItms()}
                      disabled={itmsSigningIn}
                    >
                      {itmsSigningIn ? "Signing in…" : "Sign in"}
                    </button>
                  </div>
                )}
              </li>

              <li className={`itms-step${itmsSignedIn && !inspectResult ? " active" : ""}${inspectResult ? " done" : ""}${!itmsSignedIn ? " locked" : ""}`}>
                <div className="itms-step-head">
                  <span className="itms-step-num">2</span>
                  <div>
                    <strong>As-at date &amp; load</strong>
                    <p className="muted step-hint">
                      Holdings that were live on this date (started on or before, not yet matured).
                    </p>
                  </div>
                </div>
                <div className="itms-load-row">
                  <label className="field">
                    <span>Portfolio as-at date</span>
                    <input
                      type="date"
                      value={itmsAsAtDate}
                      disabled={!itmsSignedIn}
                      onChange={(e) => {
                        setItmsAsAtDate(e.target.value);
                        setInspectResult(null);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void loadFromItms()}
                    disabled={!itmsAsAtDate || !itmsSignedIn || inspecting}
                  >
                    {inspecting ? "Loading…" : "Load holdings"}
                  </button>
                </div>
              </li>

              <li className={`itms-step${inspectResult ? " done active" : " locked"}`}>
                <div className="itms-step-head">
                  <span className="itms-step-num">3</span>
                  <div>
                    <strong>Review &amp; generate</strong>
                    <p className="muted step-hint">
                      Optional ratings and chart colours below, then Preview or Download.
                    </p>
                  </div>
                </div>
              </li>
            </ol>
          </section>
        ) : (
          <section className="workflow-section">
            {reportId !== "schedule-c5" && (
              <h3 className="section-title">2. Upload master file</h3>
            )}
            {reportId === "schedule-c5" && dataSource === "excel" && (
              <h3 className="section-title">3. Upload master file</h3>
            )}
        <div
          className={`dropzone${dragging ? " dragging" : ""}${file ? " has-file" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx"
            hidden
            onChange={(e) => handleFiles(e.target.files)}
          />
          {file ? (
            <div className="file-info">
              <span className="file-name">{file.name}</span>
              <span className="muted">{(file.size / 1024).toFixed(0)} KB — click to replace</span>
            </div>
          ) : (
            <div className="dz-hint">
              <strong>Drop the master .xlsx here</strong>
              <span className="muted">or click to browse</span>
            </div>
          )}
        </div>
          </section>
        )}

        {inspectSummary}

        {report.usesFdRatings && fdInstitutionRows.length > 0 && (
          <section className="ratings-panel">
            <h3>Credit ratings</h3>
            <p className="muted ratings-hint">
              Pick the rating as-at dates and enter each bank&apos;s rating. Ratings are optional
              and are not stored — they apply only to this generation.
            </p>
            <div className="ratings-periods">
              <label className="field">
                <span>Rating period 1</span>
                <input
                  type="date"
                  value={ratingPeriod1Date}
                  onChange={(e) => setRatingPeriod1Date(e.target.value)}
                />
                {ratingPeriod1Label ? (
                  <span className="muted period-preview">Column: {ratingPeriod1Label}</span>
                ) : null}
              </label>
              <label className="field">
                <span>Rating period 2</span>
                <input
                  type="date"
                  value={ratingPeriod2Date}
                  onChange={(e) => setRatingPeriod2Date(e.target.value)}
                />
                {ratingPeriod2Label ? (
                  <span className="muted period-preview">Column: {ratingPeriod2Label}</span>
                ) : null}
              </label>
            </div>
            <div className="ratings-table-wrap">
              <table className="grid ratings-table">
                <thead>
                  <tr>
                    <th>Institution</th>
                    <th className="num">Amount (Rs.)</th>
                    <th>{ratingPeriod1Label || "Period 1"}</th>
                    <th>{ratingPeriod2Label || "Period 2"}</th>
                  </tr>
                </thead>
                <tbody>
                  {fdInstitutionRows.map((row) => (
                    <tr key={row.institution}>
                      <td>{row.institution}</td>
                      <td className="num">
                        {Number(row.amount).toLocaleString("en-LK", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td>
                        <input
                          className="rating-input"
                          type="text"
                          placeholder="e.g. A+"
                          value={institutionRatings[row.institution]?.period1 ?? ""}
                          onChange={(e) =>
                            setInstitutionRatings((prev) => ({
                              ...prev,
                              [row.institution]: {
                                ...prev[row.institution],
                                period1: e.target.value,
                                period2: prev[row.institution]?.period2 ?? "",
                              },
                            }))
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="rating-input"
                          type="text"
                          placeholder="e.g. AA-"
                          value={institutionRatings[row.institution]?.period2 ?? ""}
                          onChange={(e) =>
                            setInstitutionRatings((prev) => ({
                              ...prev,
                              [row.institution]: {
                                period1: prev[row.institution]?.period1 ?? "",
                                period2: e.target.value,
                              },
                            }))
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {report.usesInstitutionRatings && institutionRatingRows.length > 0 && (
          <section className="ratings-panel">
            <h3>Credit ratings</h3>
            <p className="muted ratings-hint">
              Enter each bank&apos;s current rating. Ratings are optional and apply only to this
              generation.
            </p>
            <label className="field">
              <span>Agreed rating (target)</span>
              <input
                type="text"
                value={agreedRatingLabel}
                onChange={(e) => setAgreedRatingLabel(e.target.value)}
                placeholder="A & above"
              />
            </label>
            <div className="ratings-table-wrap">
              <table className="grid ratings-table">
                <thead>
                  <tr>
                    <th>Institution</th>
                    <th className="num">Total (Rs.)</th>
                    <th>Current rating</th>
                  </tr>
                </thead>
                <tbody>
                  {institutionRatingRows.map((row) => (
                    <tr key={row.institution}>
                      <td>{row.institution}</td>
                      <td className="num">
                        {Number(row.total).toLocaleString("en-LK", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td>
                        <input
                          className="rating-input"
                          type="text"
                          placeholder="e.g. AA-"
                          value={institutionCurrentRatings[row.institution] ?? ""}
                          onChange={(e) =>
                            setInstitutionCurrentRatings((prev) => ({
                              ...prev,
                              [row.institution]: e.target.value,
                            }))
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {report.usesChartColors && chartSegments.length > 0 && (
          <section className="chart-colors-panel">
            <h3>Chart colours</h3>
            <p className="chart-colors-hint muted">
              Pick a colour for each chart segment (bar or pie slice).
            </p>
            <div className="chart-colors-grid">
              {chartSegments.map((segment, index) => (
                <label key={segment} className="chart-color-row">
                  <span className="chart-color-label" title={segment}>
                    {segment}
                  </span>
                  <input
                    type="color"
                    value={chartColors[segment] ?? defaultChartColorForSegment(reportId, index)}
                    onChange={(e) =>
                      setChartColors((prev) => ({ ...prev, [segment]: e.target.value }))
                    }
                  />
                </label>
              ))}
            </div>
          </section>
        )}

        <section className="workflow-section generate-section">
          <h3 className="section-title">
            {reportId === "schedule-c5" ? "4. Generate" : "3. Generate"}
          </h3>
          <p className="muted section-hint">
            {!canGenerate
              ? dataSource === "itms" && reportId === "schedule-c5"
                ? "Sign in and load holdings before preview or download."
                : "Upload a master Excel file before preview or download."
              : "Optional ratings and colours above apply only to this run."}
          </p>
        <div className="controls">
          {report.usesYearPicker && (
            <label className="field">
              <span>Year</span>
              <input
                type="number"
                min={2000}
                max={2100}
                value={maturityYear}
                onChange={(e) => setMaturityYear(Number(e.target.value) || 2026)}
              />
            </label>
          )}
          {report.usesMaturityPeriod && (
            <label className="field">
              <span>Month</span>
              <select
                value={maturityMonth}
                onChange={(e) => setMaturityMonth(Number(e.target.value))}
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {report.usesScheduleNumber && (
            <label className="field">
              <span>Schedule number</span>
              <input
                type="text"
                value={scheduleLabel}
                onChange={(e) => setScheduleLabel(e.target.value)}
                placeholder={report.defaultSchedule || "e.g. Schedule - C (3)"}
              />
            </label>
          )}

          {report.usesPageNumber && (
            <label className="field">
              <span>Page number</span>
              <input
                type="number"
                min={1}
                value={pageNumber}
                onChange={(e) => setPageNumber(Number(e.target.value) || 1)}
              />
            </label>
          )}

          <div className="actions">
            <button className="btn ghost" disabled={!canGenerate || previewing} onClick={runPreview}>
              {previewing ? "Generating…" : "Preview"}
            </button>
            <button
              className="btn"
              disabled={!canDownload || busyFormat !== null}
              onClick={() => runDownload("pdf")}
              title={!canDownload ? "Fix portfolio parsing/reconciliation before download" : undefined}
            >
              {busyFormat === "pdf" ? "Generating…" : "Download PDF"}
            </button>
            <button
              className="btn"
              disabled={!canDownload || busyFormat !== null}
              onClick={() => runDownload("xlsx")}
              title={!canDownload ? "Fix portfolio parsing/reconciliation before download" : undefined}
            >
              {busyFormat === "xlsx" ? "Generating…" : "Download Excel"}
            </button>
          </div>

          {report.usesMaturityPeriod && (
            <div className="actions secondary-actions">
              <span className="muted action-hint">All months in {maturityYear}:</span>
              <button
                className="btn ghost"
                disabled={!canDownload || busyAllMonths !== null}
                onClick={() => runDownloadAllMonths("pdf")}
              >
                {busyAllMonths === "pdf" ? "Generating…" : "All months PDF"}
              </button>
              <button
                className="btn ghost"
                disabled={!canDownload || busyAllMonths !== null}
                onClick={() => runDownloadAllMonths("xlsx")}
              >
                {busyAllMonths === "xlsx" ? "Generating…" : "All months Excel"}
              </button>
            </div>
          )}
        </div>
        </section>

        {previewSummary}

        {status.kind === "error" && <div className="banner error">{status.message}</div>}
        {status.kind === "loading" && <div className="banner info">{status.message}</div>}
        {status.kind === "ready" && status.message && (
          <div className="banner ok">{status.message}</div>
        )}

        {previewUrl && (
          <section className="pdf-preview">
            <div className="preview-bar">
              <span className="muted">Preview — {report.label}</span>
              <div className="preview-actions">
                <button className="btn ghost small" onClick={() => runDownload("pdf")}>
                  Download PDF
                </button>
                <button className="btn ghost small" onClick={() => runDownload("xlsx")}>
                  Download Excel
                </button>
              </div>
            </div>
            <iframe className="preview-frame" title="Report preview" src={previewUrl} />
          </section>
        )}
          </>
        )}
      </main>

      <footer className="foot muted">Runs offline · no data is stored on the server.</footer>
    </div>
  );
}
