import type { Express, Request, Response } from "express";
import { assertReconciled, reconcileMaster } from "../core/index.js";
import {
  fetchItmsBalances,
  fetchLatestItmsBalances,
  fetchIssuerRatings,
  fetchItmsCounterparties,
  fetchItmsIssuers,
  issuerRatingsByInstitution,
  fetchItmsPortfolioHoldings,
  fetchLoansToMembers,
  fetchMemberLoanEntries,
  issuerRatingForPeriod,
  parseIsoDate,
  resolveItmsToken,
  loginItmsWithCredentials,
  pingItms,
  ItmsClientError,
} from "../integrations/itmsClient.js";
import { institutionShortName } from "../reports/shared/institutions.js";
import { loadItmsConfig } from "../integrations/itmsConfig.js";
import { buildMasterFromItmsHoldings } from "../integrations/itmsToMaster.js";
import {
  buildConfigurableOptions,
  buildConfigurableReport,
  configurablePreviewBody,
  parseConfigurableRequest,
  renderConfigurableCsv,
  renderConfigurableExcelBuffer,
  renderConfigurablePdfBuffer,
} from "../reports/configurable/index.js";
import { buildDashboard } from "../reports/dashboard/build.js";
import {
  buildInvestmentPortfolio,
  renderInvestmentPortfolioExcelBuffer,
  renderInvestmentPortfolioPdfBuffer,
} from "../reports/investmentPortfolio/index.js";
import { committeeMeetingLoansComparison } from "../reports/scheduleC4/committeeLoans.js";
import {
  buildScheduleC5,
  renderScheduleC5ExcelBuffer,
  renderScheduleC5PdfBuffer,
  type InstitutionRatings,
} from "../reports/scheduleC5/index.js";
import {
  buildScheduleC6,
  renderScheduleC6ExcelBuffer,
  renderScheduleC6PdfBuffer,
} from "../reports/scheduleC6/index.js";
import {
  buildScheduleC6i,
  renderScheduleC6iExcelBuffer,
  renderScheduleC6iPdfBuffer,
} from "../reports/scheduleC6i/index.js";
import {
  buildScheduleC3,
  renderScheduleC3ExcelBuffer,
  renderScheduleC3PdfBuffer,
  resolvePortfolioYear,
} from "../reports/scheduleC3/index.js";
import {
  buildMonthMaturitySummary,
  renderMonthMaturitySummaryExcelBuffer,
  renderMonthMaturitySummaryPdfBuffer,
} from "../reports/monthMaturitySummary/index.js";
import {
  buildInvestmentMaturities,
  renderInvestmentMaturitiesExcelBuffer,
  renderInvestmentMaturitiesPdfBuffer,
  type InvestmentMaturitiesScope,
} from "../reports/investmentMaturities/index.js";
import {
  buildMaturityWise,
  renderMaturityWiseExcelBuffer,
  renderMaturityWisePdfBuffer,
} from "../reports/maturityWise/index.js";
import {
  buildScheduleC4,
  renderScheduleC4ExcelBuffer,
  renderScheduleC4PdfBuffer,
  scheduleC4LoansParams,
} from "../reports/scheduleC4/index.js";
import {
  buildPortfolioShare,
  renderPortfolioShareExcelBuffer,
  renderPortfolioSharePdfBuffer,
} from "../reports/portfolioShare/index.js";
import {
  buildRatewise,
  ratewisePreviewBody,
  renderRatewiseExcelBuffer,
  renderRatewisePdfBuffer,
} from "../reports/ratewise/index.js";
import {
  buildInstitutionRating,
  renderInstitutionRatingExcelBuffer,
  renderInstitutionRatingPdfBuffer,
  type InstitutionCurrentRatings,
} from "../reports/institutionRating/index.js";
import { chartColorsFromBody, scheduleLabelFromBody } from "./reportParams.js";
import { usingRequestFont } from "../reports/shared/reportFont.js";

function errorMessage(err: unknown): string {
  if (err instanceof ItmsClientError) return err.message;
  if (err instanceof Error) return err.message;
  return String(err);
}

function isPreviewRequest(req: Request): boolean {
  return req.query.preview === "true";
}

function parseAsAtDate(body: Record<string, unknown>): string {
  const raw = String(body.asAtDate ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new ItmsClientError('asAtDate is required in YYYY-MM-DD format (e.g. "2026-02-28").');
  }
  return raw;
}

/** Prefer Authorization: Bearer token from the UI session; optional body.itmsToken. */
function extractItmsToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (typeof header === "string" && header.toLowerCase().startsWith("bearer ")) {
    const token = header.slice(7).trim();
    if (token) return token;
  }
  const fromBody = req.body?.itmsToken;
  if (typeof fromBody === "string" && fromBody.trim()) return fromBody.trim();
  return undefined;
}

function parseScheduleC5Body(req: Request): {
  pageNumber: number;
  scheduleLabel: string | undefined;
  chartColors: ReturnType<typeof chartColorsFromBody>;
  ratingPeriod1Label: string;
  ratingPeriod2Label: string;
  ratings: InstitutionRatings;
} {
  const pageNumber = Number(req.body.pageNumber ?? 24);
  const scheduleLabel = scheduleLabelFromBody(req.body, "schedule-c5");
  const chartColors = chartColorsFromBody(req.body);
  const ratingPeriod1Label = String(
    req.body.ratingPeriod1 ?? req.body.ratingPeriod1Label ?? "",
  ).trim();
  const ratingPeriod2Label = String(
    req.body.ratingPeriod2 ?? req.body.ratingPeriod2Label ?? "",
  ).trim();
  const raw = req.body.ratings;
  let ratings: InstitutionRatings = {};
  if (raw !== undefined && raw !== "") {
    if (typeof raw === "string") {
      ratings = JSON.parse(raw) as InstitutionRatings;
    } else if (typeof raw === "object") {
      ratings = raw as InstitutionRatings;
    }
  }
  return { pageNumber, scheduleLabel, chartColors, ratingPeriod1Label, ratingPeriod2Label, ratings };
}

/** Same ITMS fetch the Investment Portfolio report uses, plus the mapped master. */
export async function loadItmsReportSource(asAtDate: string, itmsToken?: string) {
  const config = loadItmsConfig();
  const token = await resolveItmsToken(itmsToken, config);
  const [holdings, balances] = await Promise.all([
    fetchItmsPortfolioHoldings(asAtDate, config, token),
    fetchItmsBalances(asAtDate, config, token),
  ]);
  const master = buildMasterFromItmsHoldings(holdings, {
    asAtDate,
    entityName: config.entityName,
    savings: balances.savings,
    loans: balances.loans,
  });
  return { holdings, master, balances };
}

async function loadMasterFromItms(asAtDate: string, itmsToken?: string) {
  return (await loadItmsReportSource(asAtDate, itmsToken)).master;
}

/**
 * Savings and loans always come from ITMS; any values in the request body are ignored.
 * Schedule B(4) loan comparison amounts are filled later from Committee Meeting Figures.
 */
async function loadMasterFromRequest(req: Request) {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const asAtDate = parseAsAtDate(body);
  const token = extractItmsToken(req);
  const master = await loadMasterFromItms(asAtDate, token);

  body.loansAsAtDate = asAtDate;
  body.loansAsAtAmount = master.summary.loans?.toString();
  const compareDate = typeof body.loansCompareDate === "string" ? body.loansCompareDate.trim() : "";
  if (compareDate) {
    body.loansCompareAmount = String(
      await fetchLoansToMembers(compareDate, loadItmsConfig(), token).catch((err) => {
        throw new ItmsClientError(`Loans to members from ITMS: ${errorMessage(err)}`);
      }),
    );
  } else {
    delete body.loansCompareAmount;
  }
  req.body = body;
  return { asAtDate, master };
}

/**
 * Everything the configurable report needs from ITMS: the live portfolio, every counterparty and
 * issuer, and each institution's current credit rating. Counterparties and issuers are optional
 * extras, so a failure there leaves the lists shorter instead of failing the report.
 */
async function loadConfigurableData(req: Request) {
  const { asAtDate, master } = await loadMasterFromRequest(req);
  const config = loadItmsConfig();
  const token = extractItmsToken(req);
  const [counterparties, issuers] = await Promise.all([
    fetchItmsCounterparties(config, token).catch((err) => {
      console.warn(`[ITMS] Counterparties unavailable: ${errorMessage(err)}`);
      return [];
    }),
    fetchItmsIssuers(config, token).catch((err) => {
      console.warn(`[ITMS] Issuer master unavailable: ${errorMessage(err)}`);
      return [];
    }),
  ]);
  const ratingsByInstitution = new Map(
    [...issuerRatingsByInstitution(issuers)].map(([name, issuer]) => [name, issuer.rating]),
  );
  return { asAtDate, master, counterparties, issuers, ratingsByInstitution };
}

/** The form selections are invalid (a 400, not an ITMS problem). */
class ConfigurableInputError extends Error {}

function inspectPayload(master: Awaited<ReturnType<typeof loadMasterFromItms>>) {
  const recon = reconcileMaster(master);
  return {
    sheetName: master.sheetName,
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    holdings: master.holdings.length,
    sections: master.sections.map((s) => ({
      kind: s.kind,
      label: s.label,
      holdings: s.holdings.length,
      declared: s.declaredTotal.toFixed(2),
      computed: s.computedTotal.toFixed(2),
    })),
    worksheets: [],
    reconciliation: {
      ok: recon.ok,
      failures: recon.failures.map((f) => ({
        name: f.name,
        difference: f.difference.toFixed(2),
      })),
    },
    source: "itms" as const,
  };
}

function scheduleC5PreviewPayload(
  master: Awaited<ReturnType<typeof loadMasterFromItms>>,
  params: ReturnType<typeof parseScheduleC5Body>,
) {
  const report = buildScheduleC5(master, params);
  const recon = reconcileMaster(master);
  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    sheetName: master.sheetName,
    holdingsCount: master.holdings.length,
    title: report.title,
    scheduleLabel: report.scheduleLabel,
    chartSegments: report.rows.map((r) => r.institution),
    grandTotal: report.grandTotal.toFixed(2),
    ratingPeriod1Label: report.ratingPeriod1Label,
    ratingPeriod2Label: report.ratingPeriod2Label,
    reconciliation: {
      ok: recon.ok,
      failures: recon.failures.map((f) => ({
        name: f.name,
        difference: f.difference.toFixed(2),
      })),
    },
    institutions: report.rows.map((r) => ({
      institution: r.institution,
      amount: r.amount.toFixed(2),
      share: r.share.toFixed(6),
      ratingPeriod1: r.ratingPeriod1 ?? "",
      ratingPeriod2: r.ratingPeriod2 ?? "",
    })),
  };
}

function parseScheduleC6Body(req: Request): {
  pageNumber: number;
  scheduleLabel: string | undefined;
  chartColors: ReturnType<typeof chartColorsFromBody>;
} {
  return {
    pageNumber: Number(req.body.pageNumber ?? 25),
    scheduleLabel: scheduleLabelFromBody(req.body, "schedule-c6"),
    chartColors: chartColorsFromBody(req.body),
  };
}

function scheduleC6PreviewPayload(
  master: Awaited<ReturnType<typeof loadMasterFromItms>>,
  params: ReturnType<typeof parseScheduleC6Body>,
) {
  const report = buildScheduleC6(master, params);
  const recon = reconcileMaster(master);
  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    sheetName: master.sheetName,
    holdingsCount: master.holdings.length,
    title: report.title,
    scheduleLabel: report.scheduleLabel,
    chartSegments: report.rows.map((r) => r.institution),
    grandTotal: report.grandTotal.toFixed(2),
    reconciliation: {
      ok: recon.ok,
      failures: recon.failures.map((f) => ({
        name: f.name,
        difference: f.difference.toFixed(2),
      })),
    },
    institutions: report.rows.map((r) => ({
      institution: r.institution,
      amount: r.amount.toFixed(2),
      share: r.share.toFixed(6),
    })),
  };
}

function parseScheduleC6iBody(req: Request): {
  pageNumber: number;
  scheduleLabel: string | undefined;
  chartColors: ReturnType<typeof chartColorsFromBody>;
} {
  return {
    pageNumber: Number(req.body.pageNumber ?? 26),
    scheduleLabel: scheduleLabelFromBody(req.body, "schedule-c6i"),
    chartColors: chartColorsFromBody(req.body),
  };
}

function scheduleC6iPreviewPayload(
  master: Awaited<ReturnType<typeof loadMasterFromItms>>,
  params: ReturnType<typeof parseScheduleC6iBody>,
) {
  const report = buildScheduleC6i(master, params);
  const recon = reconcileMaster(master);
  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    sheetName: master.sheetName,
    holdingsCount: master.holdings.length,
    title: report.title,
    scheduleLabel: report.scheduleLabel,
    chartSegments: report.years.map((y) => String(y.year)),
    rowCount: report.rows.length,
    grandTotal: report.grandTotal.toFixed(2),
    reconciliation: {
      ok: recon.ok,
      failures: recon.failures.map((f) => ({
        name: f.name,
        difference: f.difference.toFixed(2),
      })),
    },
    years: report.years.map((y) => ({
      year: y.year,
      amount: y.amount.toFixed(2),
    })),
  };
}

function parseYearParam(req: Request): number {
  const year = Number(req.body.year ?? req.query.year);
  if (!Number.isFinite(year) || year < 2000 || year > 2100) {
    throw new ItmsClientError("A valid year (2000–2100) is required.");
  }
  return year;
}

function parseMonthwiseParams(req: Request): { sort: "all" | "year"; year: number } {
  const sort = String(req.body.sort ?? req.query.sort ?? "year");
  if (sort !== "all" && sort !== "year") {
    throw new ItmsClientError('sort must be "all" or "year".');
  }
  if (sort === "all") return { sort, year: 0 };
  return { sort, year: parseYearParam(req) };
}

function parseInvestmentMaturitiesParams(req: Request): { year: number; month: number } {
  const year = parseYearParam(req);
  const month = Number(req.body.month ?? req.query.month);
  if (!Number.isFinite(month) || month < 1 || month > 12) {
    throw new ItmsClientError("A valid month (1–12) is required.");
  }
  return { year, month };
}

function investmentMaturitiesFilename(year: number, month: number, ext = "pdf"): string {
  const names = [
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
  ];
  return `Investment-Maturities-${names[month - 1]}-${year}.${ext}`;
}

function parseScheduleC3Body(req: Request): {
  pageNumber: number;
  scheduleLabel: string | undefined;
  chartColors: ReturnType<typeof chartColorsFromBody>;
} {
  return {
    pageNumber: Number(req.body.pageNumber ?? 22),
    scheduleLabel: scheduleLabelFromBody(req.body, "schedule-c3"),
    chartColors: chartColorsFromBody(req.body),
  };
}

function scheduleC3PreviewPayload(
  master: Awaited<ReturnType<typeof loadMasterFromItms>>,
  params: ReturnType<typeof parseScheduleC3Body>,
) {
  const year = resolvePortfolioYear(master);
  const report = buildScheduleC3(master, params);
  const recon = reconcileMaster(master);
  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    sheetName: master.sheetName,
    holdingsCount: master.holdings.length,
    maturityYear: year,
    title: report.title,
    scheduleLabel: report.scheduleLabel,
    chartSegments: report.summary.months.map((m) => m.monthName),
    rowCount: report.rows.length,
    grandTotal: report.grandTotal.toFixed(2),
    summaryTypes: report.summary.types.map((t) => t.label),
    reconciliation: {
      ok: recon.ok,
      failures: recon.failures.map((f) => ({
        name: f.name,
        difference: f.difference.toFixed(2),
      })),
    },
    months: report.summary.months.map((m) => ({
      month: m.monthName,
      byType: Object.fromEntries(
        report.summary.types.map((t) => [t.type, m.byType[t.type].toFixed(0)]),
      ),
      total: m.total.toFixed(0),
    })),
  };
}

function monthMaturitySummaryPreviewPayload(
  master: Awaited<ReturnType<typeof loadMasterFromItms>>,
  params: {
    year: number;
    pageNumber: number;
    scheduleLabel: string | undefined;
    chartColors: ReturnType<typeof chartColorsFromBody>;
  },
) {
  const report = buildMonthMaturitySummary(master, params);
  const recon = reconcileMaster(master);
  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    sheetName: master.sheetName,
    holdingsCount: master.holdings.length,
    year: report.year,
    title: report.title,
    scheduleLabel: report.scheduleLabel,
    chartSegments: report.summary.months.map((m) => m.monthName),
    grandTotal: report.grandTotal.toFixed(2),
    reconciliation: {
      ok: recon.ok,
      failures: recon.failures.map((f) => ({
        name: f.name,
        difference: f.difference.toFixed(2),
      })),
    },
    months: report.summary.months.map((m) => ({
      month: m.monthName,
      total: m.total.toFixed(2),
      types: Object.fromEntries(
        report.summary.types.map((t) => [t.label, m.byType[t.type].toFixed(0)]),
      ),
    })),
  };
}

function investmentMaturitiesPreviewPayload(
  master: Awaited<ReturnType<typeof loadMasterFromItms>>,
  params: { year: number; month?: number; scope: InvestmentMaturitiesScope; sort?: "all" | "year" },
) {
  const report = buildInvestmentMaturities(master, params);
  const recon = reconcileMaster(master);
  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    sheetName: master.sheetName,
    holdingsCount: master.holdings.length,
    year: report.year,
    scope: report.scope,
    sort: report.sort,
    sectionCount: report.sections.length,
    reconciliation: {
      ok: recon.ok,
      failures: recon.failures.map((f) => ({
        name: f.name,
        difference: f.difference.toFixed(2),
      })),
    },
    sections: report.sections.map((s) => ({
      month: s.month,
      monthName: s.monthName,
      title: s.title,
      rowCount: s.rows.length,
    })),
  };
}

function maturityWisePreviewPayload(
  master: Awaited<ReturnType<typeof loadMasterFromItms>>,
  params: {
    pageNumber: number;
    scheduleLabel: string | undefined;
    chartColors: ReturnType<typeof chartColorsFromBody>;
  },
) {
  const report = buildMaturityWise(master, params);
  const recon = reconcileMaster(master);
  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    sheetName: master.sheetName,
    holdingsCount: master.holdings.length,
    title: report.title,
    subtitle: report.subtitle,
    scheduleLabel: report.scheduleLabel,
    chartSegments: report.portfolioBreakdown.lines.map((l) => l.label),
    rowCount: report.rows.length,
    yearCount: report.years.length,
    investmentsTotal: report.investmentsTotal.toFixed(2),
    reconciliation: {
      ok: recon.ok,
      failures: recon.failures.map((f) => ({
        name: f.name,
        difference: f.difference.toFixed(2),
      })),
    },
    years: report.years.map((y) => ({
      year: y.year,
      subtotal: y.subtotal.toFixed(2),
      holdings: y.rowCount,
    })),
  };
}

function portfolioSharePreviewPayload(
  master: Awaited<ReturnType<typeof loadMasterFromItms>>,
  params: {
    pageNumber: number;
    scheduleLabel: string | undefined;
    chartColors: ReturnType<typeof chartColorsFromBody>;
  },
) {
  const report = buildPortfolioShare(master, params);
  const recon = reconcileMaster(master);
  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    sheetName: master.sheetName,
    holdingsCount: master.holdings.length,
    title: report.title,
    scheduleLabel: report.scheduleLabel,
    chartSegments: report.breakdown.lines.map((l) => l.label),
    totalPortfolio: report.breakdown.total.toFixed(2),
    reconciliation: {
      ok: recon.ok,
      failures: recon.failures.map((f) => ({
        name: f.name,
        difference: f.difference.toFixed(2),
      })),
    },
    lines: report.breakdown.lines.map((l) => ({
      label: l.label,
      amount: l.amount.toFixed(2),
      share: l.share.toFixed(6),
    })),
  };
}

function scheduleC4PreviewPayload(
  master: Awaited<ReturnType<typeof loadMasterFromItms>>,
  params: {
    pageNumber: number;
    scheduleLabel: string | undefined;
    chartColors: ReturnType<typeof chartColorsFromBody>;
  } & ReturnType<typeof scheduleC4LoansParams>,
) {
  const report = buildScheduleC4(master, params);
  const recon = reconcileMaster(master);
  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    sheetName: master.sheetName,
    holdingsCount: master.holdings.length,
    title: report.title,
    scheduleLabel: report.scheduleLabel,
    chartSegments: report.years.map((y) => String(y.year)),
    totalMaturities: report.totalMaturities.toFixed(2),
    totalPortfolio: report.totalPortfolio?.toFixed(2) ?? null,
    reconciliation: {
      ok: recon.ok,
      failures: recon.failures.map((f) => ({
        name: f.name,
        difference: f.difference.toFixed(2),
      })),
    },
    years: report.years.map((y) => ({
      year: y.year,
      amount: y.amount.toFixed(2),
    })),
  };
}

function parseInstitutionRatingParams(req: Request): {
  pageNumber: number;
  scheduleLabel: string | undefined;
  chartColors: ReturnType<typeof chartColorsFromBody>;
  agreedRatingLabel: string;
  ratings: InstitutionCurrentRatings;
  itmsRated: string[];
} {
  const pageNumber = Number(req.body.pageNumber ?? 0);
  const scheduleLabel = scheduleLabelFromBody(req.body, "institution-rating");
  const chartColors = chartColorsFromBody(req.body);
  const agreedRatingLabel = String(req.body.agreedRatingLabel ?? req.body.agreedRating ?? "").trim();
  const raw = req.body.ratings;
  let ratings: InstitutionCurrentRatings = {};
  if (raw !== undefined && raw !== "") {
    if (typeof raw === "string") {
      ratings = JSON.parse(raw) as InstitutionCurrentRatings;
    } else if (typeof raw === "object") {
      ratings = raw as InstitutionCurrentRatings;
    }
  }
  const itmsRated = Array.isArray(req.body.itmsRated) ? (req.body.itmsRated as string[]) : [];
  return { pageNumber, scheduleLabel, chartColors, agreedRatingLabel, ratings, itmsRated };
}

function institutionRatingPreviewPayload(
  master: Awaited<ReturnType<typeof loadMasterFromItms>>,
  params: ReturnType<typeof parseInstitutionRatingParams>,
) {
  const report = buildInstitutionRating(master, params);
  const recon = reconcileMaster(master);
  return {
    entity: master.entity,
    asAtLabel: master.asAtLabel,
    sheetName: master.sheetName,
    holdingsCount: master.holdings.length,
    title: report.title,
    scheduleLabel: report.scheduleLabel,
    chartSegments: report.rows.map((r) => r.institution),
    agreedRatingLabel: report.agreedRatingLabel,
    institutionTotal: report.institutionTotal.toFixed(2),
    reconciliation: {
      ok: recon.ok,
      failures: recon.failures.map((f) => ({
        name: f.name,
        difference: f.difference.toFixed(2),
      })),
    },
    rows: report.rows.map((r) => ({
      institution: r.institution,
      currentRating: r.currentRating ?? "",
      ratingSource: params.itmsRated.includes(r.institution) ? ("itms" as const) : ("manual" as const),
      total: r.total.toFixed(2),
      share: r.share.toFixed(6),
      rateable: r.rateable,
    })),
  };
}

export function registerItmsPortfolioRoutes(app: Express): void {
  app.get("/api/itms/health", async (_req: Request, res: Response) => {
    try {
      const config = loadItmsConfig();
      const ping = await pingItms(config);
      res.json({
        reportGenerator: "ok",
        itmsBaseUrl: config.baseUrl,
        itms: ping,
      });
    } catch (err) {
      res.status(500).json({ error: errorMessage(err) });
    }
  });

  app.post("/api/itms/login", async (req: Request, res: Response) => {
    try {
      const username = String(req.body?.username ?? "").trim();
      const password = String(req.body?.password ?? "");
      const result = await loginItmsWithCredentials(username, password);
      res.json({
        success: true,
        token: result.token,
        user: result.user ?? { username },
      });
    } catch (err) {
      const status = err instanceof ItmsClientError && err.status === 401 ? 401 : 422;
      res.status(status).json({ error: errorMessage(err) });
    }
  });

  app.post("/api/portfolio/itms/inspect", async (req: Request, res: Response) => {
    try {
      const { master } = await loadMasterFromRequest(req);
      res.json(inspectPayload(master));
    } catch (err) {
      res.status(422).json({ error: errorMessage(err) });
    }
  });

  // Lists the configurable report form offers: types, every institution, portfolios, ratings, years.
  app.post("/api/reports/configurable/itms/options", async (req: Request, res: Response) => {
    try {
      const data = await loadConfigurableData(req);
      res.json({
        asAtLabel: data.master.asAtLabel,
        ...buildConfigurableOptions(
          data.master,
          data.counterparties,
          data.issuers,
          data.ratingsByInstitution,
        ),
      });
    } catch (err) {
      res.status(422).json({ error: errorMessage(err) });
    }
  });

  // Configurable report: `config` (or the body itself) holds the form selections.
  const buildConfigurable = async (req: Request) => {
    let config: ReturnType<typeof parseConfigurableRequest>;
    try {
      config = parseConfigurableRequest((req.body ?? {}) as Record<string, unknown>);
    } catch (err) {
      throw new ConfigurableInputError(errorMessage(err));
    }
    const data = await loadConfigurableData(req);
    const asAt = data.master.asAtDate ?? parseIsoDate(data.asAtDate);
    if (!asAt) throw new ItmsClientError("Invalid as-at date.");
    return buildConfigurableReport(data.master, config, {
      asAtDate: asAt,
      ratingsByInstitution: data.ratingsByInstitution,
    });
  };
  const configurableStatus = (err: unknown) => (err instanceof ConfigurableInputError ? 400 : 422);

  app.post("/api/reports/configurable/itms/preview", async (req: Request, res: Response) => {
    try {
      res.json(configurablePreviewBody(await buildConfigurable(req)));
    } catch (err) {
      res.status(configurableStatus(err)).json({ error: errorMessage(err) });
    }
  });

  app.post("/api/reports/configurable/itms", async (req: Request, res: Response) => {
    try {
      const report = await buildConfigurable(req);
      const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
      if (format === "csv") {
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", 'attachment; filename="Custom-Report.csv"');
        return res.send(renderConfigurableCsv(report));
      }
      if (format === "xlsx" || format === "excel") {
        const buf = await usingRequestFont(req, () => renderConfigurableExcelBuffer(report));
        res.setHeader(
          "Content-Type",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        );
        res.setHeader("Content-Disposition", 'attachment; filename="Custom-Report.xlsx"');
        return res.send(buf);
      }
      const buf = await usingRequestFont(req, () => renderConfigurablePdfBuffer(report));
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", 'attachment; filename="Custom-Report.pdf"');
      return res.send(buf);
    } catch (err) {
      res.status(configurableStatus(err)).json({ error: errorMessage(err) });
    }
  });

  app.post("/api/portfolio/itms/dashboard", async (req: Request, res: Response) => {
    try {
      const { master } = await loadMasterFromRequest(req);
      // The dashboard shows the latest balances, not the as-at date's.
      const latest = await fetchLatestItmsBalances(loadItmsConfig(), extractItmsToken(req));
      res.json({
        ...buildDashboard(master),
        savingsBalance: latest.savings.toFixed(2),
        loansToMembers: latest.loans.toFixed(2),
      });
    } catch (err) {
      res.status(422).json({ error: errorMessage(err) });
    }
  });

  const registerPreviewAndGenerate = (
    slug: string,
    handlers: {
      preview: (req: Request, master: Awaited<ReturnType<typeof loadMasterFromItms>>) => unknown;
      generate: (
        req: Request,
        master: Awaited<ReturnType<typeof loadMasterFromItms>>,
        format: string,
      ) => Promise<{ filename: string; xlsx?: Buffer; pdf?: Buffer; ext: string }>;
      /** Runs after the master loads, to pull extra ITMS data into `req.body`. */
      prepare?: (req: Request, itmsToken: string | undefined) => Promise<void>;
    },
  ) => {
    app.post(`/api/reports/${slug}/itms/preview`, async (req: Request, res: Response) => {
      try {
        const { master } = await loadMasterFromRequest(req);
        await handlers.prepare?.(req, extractItmsToken(req));
        res.json(handlers.preview(req, master));
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    });

    app.post(`/api/reports/${slug}/itms`, async (req: Request, res: Response) => {
      try {
        const { master } = await loadMasterFromRequest(req);
        await handlers.prepare?.(req, extractItmsToken(req));
        if (!isPreviewRequest(req)) assertReconciled(master);
        const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
        const result = await usingRequestFont(req, () => handlers.generate(req, master, format));
        if (result.ext === "xlsx") {
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
        } else {
          res.setHeader("Content-Type", "application/pdf");
        }
        res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
        return res.send(result.ext === "xlsx" ? result.xlsx : result.pdf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    });
  };

  registerPreviewAndGenerate("schedule-c5", {
    // Ratings come from the ITMS Issuer Master; the user only picks the two period dates.
    // ITMS keeps one rating per issuer, so a period shows it once its rating date has been reached.
    prepare: async (req, token) => {
      const itms = await fetchIssuerRatings(loadItmsConfig(), token);
      const period1 = parseIsoDate(String(req.body.ratingPeriod1Date ?? ""));
      const period2 = parseIsoDate(String(req.body.ratingPeriod2Date ?? ""));
      const ratings: InstitutionRatings = {};
      for (const [institution, rating] of itms) {
        ratings[institution] = {
          period1: issuerRatingForPeriod(rating, period1),
          period2: issuerRatingForPeriod(rating, period2),
          agency: rating.agency,
        };
      }
      req.body.ratings = ratings;
    },
    preview: (req, master) => scheduleC5PreviewPayload(master, parseScheduleC5Body(req)),
    generate: async (req, master, format) => {
      const params = parseScheduleC5Body(req);
      const report = buildScheduleC5(master, params);
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = `Fixed-Deposits-by-Institution.${ext}`;
      if (ext === "xlsx") {
        return { filename, ext, xlsx: await renderScheduleC5ExcelBuffer(report) };
      }
      return { filename, ext, pdf: await renderScheduleC5PdfBuffer(report) };
    },
  });

  registerPreviewAndGenerate("schedule-c6", {
    preview: (req, master) => scheduleC6PreviewPayload(master, parseScheduleC6Body(req)),
    generate: async (req, master, format) => {
      const params = parseScheduleC6Body(req);
      const report = buildScheduleC6(master, params);
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = `Debentures-by-Institution.${ext}`;
      if (ext === "xlsx") {
        return { filename, ext, xlsx: await renderScheduleC6ExcelBuffer(report) };
      }
      return { filename, ext, pdf: await renderScheduleC6PdfBuffer(report) };
    },
  });

  registerPreviewAndGenerate("schedule-c6i", {
    preview: (req, master) => scheduleC6iPreviewPayload(master, parseScheduleC6iBody(req)),
    generate: async (req, master, format) => {
      const params = parseScheduleC6iBody(req);
      const report = buildScheduleC6i(master, params);
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = `Debenture-Maturities-Annually.${ext}`;
      if (ext === "xlsx") {
        return { filename, ext, xlsx: await renderScheduleC6iExcelBuffer(report) };
      }
      return { filename, ext, pdf: await renderScheduleC6iPdfBuffer(report) };
    },
  });

  registerPreviewAndGenerate("schedule-c3", {
    preview: (req, master) => scheduleC3PreviewPayload(master, parseScheduleC3Body(req)),
    generate: async (req, master, format) => {
      const params = parseScheduleC3Body(req);
      const report = buildScheduleC3(master, params);
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = `Schedule-C3.${ext}`;
      if (ext === "xlsx") {
        return { filename, ext, xlsx: await renderScheduleC3ExcelBuffer(report) };
      }
      return { filename, ext, pdf: await renderScheduleC3PdfBuffer(report) };
    },
  });

  registerPreviewAndGenerate("month-maturity-summary", {
    preview: (req, master) =>
      monthMaturitySummaryPreviewPayload(master, {
        year: parseYearParam(req),
        pageNumber: Number(req.body.pageNumber ?? 0),
        scheduleLabel: scheduleLabelFromBody(req.body, "month-maturity-summary"),
        chartColors: chartColorsFromBody(req.body),
      }),
    generate: async (req, master, format) => {
      const year = parseYearParam(req);
      const report = buildMonthMaturitySummary(master, {
        year,
        pageNumber: Number(req.body.pageNumber ?? 0),
        scheduleLabel: scheduleLabelFromBody(req.body, "month-maturity-summary"),
        chartColors: chartColorsFromBody(req.body),
      });
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = `Month-Maturity-Summary-${year}.${ext}`;
      if (ext === "xlsx") {
        return { filename, ext, xlsx: await renderMonthMaturitySummaryExcelBuffer(report) };
      }
      return { filename, ext, pdf: await renderMonthMaturitySummaryPdfBuffer(report) };
    },
  });

  registerPreviewAndGenerate("investment-maturities", {
    preview: (req, master) => {
      const { year, month } = parseInvestmentMaturitiesParams(req);
      return investmentMaturitiesPreviewPayload(master, { year, month, scope: "month" });
    },
    generate: async (req, master, format) => {
      const { year, month } = parseInvestmentMaturitiesParams(req);
      const report = buildInvestmentMaturities(master, { year, month, scope: "month" });
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = investmentMaturitiesFilename(year, month, ext);
      if (ext === "xlsx") {
        return { filename, ext, xlsx: await renderInvestmentMaturitiesExcelBuffer(report) };
      }
      return { filename, ext, pdf: await renderInvestmentMaturitiesPdfBuffer(report) };
    },
  });

  registerPreviewAndGenerate("investment-maturities-monthwise", {
    preview: (req, master) => {
      const { sort, year } = parseMonthwiseParams(req);
      return {
        ...investmentMaturitiesPreviewPayload(master, { year, scope: "all-months", sort }),
        monthwise: true as const,
      };
    },
    generate: async (req, master, format) => {
      const { sort, year } = parseMonthwiseParams(req);
      const report = buildInvestmentMaturities(master, { year, scope: "all-months", sort });
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename =
        sort === "all"
          ? `Investment-Maturities-Monthwise.${ext}`
          : `Investment-Maturities-Monthwise-${year}.${ext}`;
      if (ext === "xlsx") {
        return { filename, ext, xlsx: await renderInvestmentMaturitiesExcelBuffer(report) };
      }
      return { filename, ext, pdf: await renderInvestmentMaturitiesPdfBuffer(report) };
    },
  });

  registerPreviewAndGenerate("maturity-wise", {
    preview: (req, master) =>
      maturityWisePreviewPayload(master, {
        pageNumber: Number(req.body.pageNumber ?? 22),
        scheduleLabel: scheduleLabelFromBody(req.body, "maturity-wise"),
        chartColors: chartColorsFromBody(req.body),
      }),
    generate: async (req, master, format) => {
      const report = buildMaturityWise(master, {
        pageNumber: Number(req.body.pageNumber ?? 22),
        scheduleLabel: scheduleLabelFromBody(req.body, "maturity-wise"),
        chartColors: chartColorsFromBody(req.body),
      });
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = `Maturity-Date-wise.${ext}`;
      if (ext === "xlsx") {
        return { filename, ext, xlsx: await renderMaturityWiseExcelBuffer(report) };
      }
      return { filename, ext, pdf: await renderMaturityWisePdfBuffer(report) };
    },
  });

  registerPreviewAndGenerate("ratewise", {
    preview: (req, master) => {
      const report = buildRatewise(master, {
        pageNumber: Number(req.body.pageNumber ?? 0),
        scheduleLabel: scheduleLabelFromBody(req.body, "ratewise"),
        chartColors: chartColorsFromBody(req.body),
        savings: master.summary.savings?.toNumber(),
        loans: master.summary.loans?.toNumber(),
      });
      const recon = reconcileMaster(master);
      return {
        ...ratewisePreviewBody(report),
        sheetName: master.sheetName,
        holdingsCount: master.holdings.length,
        reconciliation: {
          ok: recon.ok,
          failures: recon.failures.map((f) => ({
            name: f.name,
            difference: f.difference.toFixed(2),
          })),
        },
      };
    },
    generate: async (req, master, format) => {
      const report = buildRatewise(master, {
        pageNumber: Number(req.body.pageNumber ?? 0),
        scheduleLabel: scheduleLabelFromBody(req.body, "ratewise"),
        chartColors: chartColorsFromBody(req.body),
        savings: master.summary.savings?.toNumber(),
        loans: master.summary.loans?.toNumber(),
      });
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = `Total-Investments-Rate-wise.${ext}`;
      if (ext === "xlsx") {
        return { filename, ext, xlsx: await renderRatewiseExcelBuffer(report) };
      }
      return { filename, ext, pdf: await renderRatewisePdfBuffer(report) };
    },
  });

  registerPreviewAndGenerate("portfolio-share", {
    preview: (req, master) =>
      portfolioSharePreviewPayload(master, {
        pageNumber: Number(req.body.pageNumber ?? 0),
        scheduleLabel: scheduleLabelFromBody(req.body, "portfolio-share"),
        chartColors: chartColorsFromBody(req.body),
      }),
    generate: async (req, master, format) => {
      const report = buildPortfolioShare(master, {
        pageNumber: Number(req.body.pageNumber ?? 0),
        scheduleLabel: scheduleLabelFromBody(req.body, "portfolio-share"),
        chartColors: chartColorsFromBody(req.body),
      });
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = `Investments-Portfolio-Share.${ext}`;
      if (ext === "xlsx") {
        return { filename, ext, xlsx: await renderPortfolioShareExcelBuffer(report) };
      }
      return { filename, ext, pdf: await renderPortfolioSharePdfBuffer(report) };
    },
  });

  registerPreviewAndGenerate("investment-portfolio", {
    preview: (_req, master) => {
      const report = buildInvestmentPortfolio(master);
      const recon = reconcileMaster(master);
      const investments = report.sections.reduce(
        (sum, section) =>
          sum +
          section.groups.reduce(
            (inner, group) => inner + group.rows.reduce((n, row) => n + row.amount.toNumber(), 0),
            0,
          ),
        0,
      );
      return {
        entity: master.entity,
        asAtLabel: report.asAtLabel,
        sheetName: report.sheetName,
        holdingsCount: master.holdings.length,
        title: report.title,
        portfolioKind: "investment-portfolio" as const,
        totalInvestments: investments.toFixed(2),
        totalPortfolio: (investments + (report.savings?.toNumber() ?? 0) + (report.loans?.toNumber() ?? 0)).toFixed(2),
        reconciliation: {
          ok: recon.ok,
          failures: recon.failures.map((f) => ({
            name: f.name,
            difference: f.difference.toFixed(2),
          })),
        },
        sections: report.sections.map((section) => ({
          label: section.summaryLabel,
          amount: section.groups
            .reduce(
              (sum, group) => sum + group.rows.reduce((inner, row) => inner + row.amount.toNumber(), 0),
              0,
            )
            .toFixed(2),
        })),
      };
    },
    generate: async (_req, master, format) => {
      const report = buildInvestmentPortfolio(master);
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = `Investment-Portfolio.${ext}`;
      if (ext === "xlsx") {
        return { filename, ext, xlsx: await renderInvestmentPortfolioExcelBuffer(report) };
      }
      return { filename, ext, pdf: await renderInvestmentPortfolioPdfBuffer(report) };
    },
  });

  registerPreviewAndGenerate("schedule-c4", {
    prepare: async (req, token) => {
      const asAtDate = parseAsAtDate((req.body ?? {}) as Record<string, unknown>);
      const entries = await fetchMemberLoanEntries(loadItmsConfig(), token).catch((err) => {
        throw new ItmsClientError(`Loans to members from ITMS: ${errorMessage(err)}`);
      });
      const comparison = committeeMeetingLoansComparison(entries, asAtDate);
      req.body.loansAsAtDate = comparison.asAtDate;
      req.body.loansAsAtAmount = String(comparison.asAtAmount);
      req.body.loansCompareDate = comparison.compareDate;
      req.body.loansCompareAmount = String(comparison.compareAmount);
    },
    preview: (req, master) =>
      scheduleC4PreviewPayload(master, {
        pageNumber: Number(req.body.pageNumber ?? 23),
        scheduleLabel: scheduleLabelFromBody(req.body, "schedule-c4"),
        chartColors: chartColorsFromBody(req.body),
        ...scheduleC4LoansParams(req.body),
      }),
    generate: async (req, master, format) => {
      const report = buildScheduleC4(master, {
        pageNumber: Number(req.body.pageNumber ?? 23),
        scheduleLabel: scheduleLabelFromBody(req.body, "schedule-c4"),
        chartColors: chartColorsFromBody(req.body),
        ...scheduleC4LoansParams(req.body),
      });
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = `Total-Investments-Period-wise.${ext}`;
      if (ext === "xlsx") {
        return { filename, ext, xlsx: await renderScheduleC4ExcelBuffer(report) };
      }
      return { filename, ext, pdf: await renderScheduleC4PdfBuffer(report) };
    },
  });

  registerPreviewAndGenerate("institution-rating", {
    // Current ratings come from the ITMS Issuer Master and take precedence over typed values.
    prepare: async (req, token) => {
      const itms = await fetchIssuerRatings(loadItmsConfig(), token);
      const typed = (parseInstitutionRatingParams(req).ratings ?? {}) as InstitutionCurrentRatings;
      const merged: InstitutionCurrentRatings = { ...typed };
      const itmsRated: string[] = [];
      for (const [canonical, issuer] of itms) {
        const display = institutionShortName(canonical);
        merged[canonical] = { current: issuer.rating, agency: issuer.agency };
        merged[display] = { current: issuer.rating, agency: issuer.agency };
        itmsRated.push(display);
      }
      req.body.ratings = merged;
      req.body.itmsRated = itmsRated;
    },
    preview: (req, master) =>
      institutionRatingPreviewPayload(master, parseInstitutionRatingParams(req)),
    generate: async (req, master, format) => {
      const params = parseInstitutionRatingParams(req);
      const report = buildInstitutionRating(master, params);
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = `Institution-Wise-Rating-Assessment.${ext}`;
      if (ext === "xlsx") {
        return { filename, ext, xlsx: await renderInstitutionRatingExcelBuffer(report) };
      }
      return { filename, ext, pdf: await renderInstitutionRatingPdfBuffer(report) };
    },
  });
}
