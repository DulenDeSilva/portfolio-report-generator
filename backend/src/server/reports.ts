import type { Express, Request, Response } from "express";
import type multer from "multer";
import { assertReconciled, reconcileMaster } from "../core/index.js";
import type { MasterPortfolio } from "../core/types.js";
import {
  buildMonthMaturitySummary,
  renderMonthMaturitySummaryExcelBuffer,
  renderMonthMaturitySummaryPdfBuffer,
} from "../reports/monthMaturitySummary/index.js";
import {
  buildInvestmentMaturities,
  renderInvestmentMaturitiesExcelBuffer,
  renderInvestmentMaturitiesPdfBuffer,
} from "../reports/investmentMaturities/index.js";
import {
  buildMaturityWise,
  renderMaturityWiseExcelBuffer,
  renderMaturityWisePdfBuffer,
} from "../reports/maturityWise/index.js";
import {
  buildScheduleC3,
  renderScheduleC3ExcelBuffer,
  renderScheduleC3PdfBuffer,
  resolvePortfolioYear,
} from "../reports/scheduleC3/index.js";
import {
  buildScheduleC4,
  renderScheduleC4ExcelBuffer,
  renderScheduleC4PdfBuffer,
  scheduleC4LoansParams,
} from "../reports/scheduleC4/index.js";
import {
  buildRatewise,
  ratewiseBalancesFromBody,
  ratewisePreviewBody,
  renderRatewiseExcelBuffer,
  renderRatewisePdfBuffer,
} from "../reports/ratewise/index.js";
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
  buildPortfolioShare,
  renderPortfolioShareExcelBuffer,
  renderPortfolioSharePdfBuffer,
} from "../reports/portfolioShare/index.js";
import {
  buildInstitutionRating,
  renderInstitutionRatingExcelBuffer,
  renderInstitutionRatingPdfBuffer,
  type InstitutionCurrentRatings,
} from "../reports/institutionRating/index.js";
import { chartColorsFromBody, scheduleLabelFromBody } from "./reportParams.js";
import { usingRequestFont } from "../reports/shared/reportFont.js";

type LoadMaster = (buffer: Uint8Array) => Promise<MasterPortfolio>;

export function registerScheduleRoutes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  registerScheduleC3Routes(app, upload, loadMaster);
  registerMaturityWiseRoutes(app, upload, loadMaster);
  registerInvestmentMaturitiesRoutes(app, upload, loadMaster);
  registerInvestmentMaturitiesMonthwiseRoutes(app, upload, loadMaster);
  registerMonthMaturitySummaryRoutes(app, upload, loadMaster);
  registerScheduleC5Routes(app, upload, loadMaster);
  registerScheduleC6Routes(app, upload, loadMaster);
  registerScheduleC6iRoutes(app, upload, loadMaster);
  registerPortfolioShareRoutes(app, upload, loadMaster);
  registerInstitutionRatingRoutes(app, upload, loadMaster);
  registerScheduleC4Routes(app, upload, loadMaster);
  registerRatewiseRoutes(app, upload, loadMaster);
}

function registerScheduleC3Routes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  app.post(
    "/api/reports/schedule-c3/preview",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const master = await loadMaster(req.file.buffer);
        const year = resolvePortfolioYear(master);
        const report = buildScheduleC3(master, {
          pageNumber: Number(req.body.pageNumber ?? 22),
          scheduleLabel: scheduleLabelFromBody(req.body, "schedule-c3"),
          chartColors: chartColorsFromBody(req.body),
        });
        const recon = reconcileMaster(master);

        res.json({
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
        });
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );

  app.post(
    "/api/reports/schedule-c3",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
        const pageNumber = Number(req.body.pageNumber ?? 22);

        const master = await loadMaster(req.file.buffer);
        if (!isPreviewRequest(req)) assertReconciled(master);
        const report = buildScheduleC3(master, {
          pageNumber,
          scheduleLabel: scheduleLabelFromBody(req.body, "schedule-c3"),
          chartColors: chartColorsFromBody(req.body),
        });

        if (format === "xlsx" || format === "excel") {
          const buf = await usingRequestFont(req, () => renderScheduleC3ExcelBuffer(report));
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
          res.setHeader("Content-Disposition", 'attachment; filename="Schedule-C3.xlsx"');
          return res.send(buf);
        }

        const buf = await usingRequestFont(req, () => renderScheduleC3PdfBuffer(report));
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", 'attachment; filename="Schedule-C3.pdf"');
        return res.send(buf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );
}

function registerMaturityWiseRoutes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  app.post(
    "/api/reports/maturity-wise/preview",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const master = await loadMaster(req.file.buffer);
        const report = buildMaturityWise(master, {
          pageNumber: Number(req.body.pageNumber ?? 22),
          scheduleLabel: scheduleLabelFromBody(req.body, "maturity-wise"),
          chartColors: chartColorsFromBody(req.body),
        });
        const recon = reconcileMaster(master);

        res.json({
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
        });
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );

  app.post(
    "/api/reports/maturity-wise",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
        const pageNumber = Number(req.body.pageNumber ?? 22);

        const master = await loadMaster(req.file.buffer);
        if (!isPreviewRequest(req)) assertReconciled(master);
        const report = buildMaturityWise(master, {
          pageNumber,
          scheduleLabel: scheduleLabelFromBody(req.body, "maturity-wise"),
          chartColors: chartColorsFromBody(req.body),
        });

        if (format === "xlsx" || format === "excel") {
          const buf = await usingRequestFont(req, () => renderMaturityWiseExcelBuffer(report));
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
          res.setHeader("Content-Disposition", 'attachment; filename="Maturity-Date-wise.xlsx"');
          return res.send(buf);
        }

        const buf = await usingRequestFont(req, () => renderMaturityWisePdfBuffer(report));
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", 'attachment; filename="Maturity-Date-wise.pdf"');
        return res.send(buf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );
}

export const REPORT_SLUGS = [
  "schedule-c3",
  "maturity-wise",
  "investment-maturities",
  "investment-maturities-monthwise",
  "month-maturity-summary",
  "schedule-c5",
  "schedule-c6",
  "schedule-c6i",
  "portfolio-share",
  "institution-rating",
  "schedule-c4",
  "ratewise",
];

function parseYearParam(req: Request): number {
  const year = Number(req.body.year ?? req.query.year);
  if (!Number.isFinite(year) || year < 2000 || year > 2100) {
    throw new Error("A valid year (2000–2100) is required.");
  }
  return year;
}

function parseMonthwiseParams(req: Request): { sort: "all" | "year"; year: number } {
  const sort = String(req.body.sort ?? req.query.sort ?? "year");
  if (sort !== "all" && sort !== "year") {
    throw new Error('sort must be "all" or "year".');
  }
  if (sort === "all") return { sort, year: 0 };
  return { sort, year: parseYearParam(req) };
}

function parseInvestmentMaturitiesParams(req: Request): { year: number; month: number } {
  const year = parseYearParam(req);
  const month = Number(req.body.month ?? req.query.month);
  if (!Number.isFinite(month) || month < 1 || month > 12) {
    throw new Error("A valid month (1–12) is required.");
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

function registerInvestmentMaturitiesRoutes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  app.post(
    "/api/reports/investment-maturities/preview",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const { year, month } = parseInvestmentMaturitiesParams(req);

        const master = await loadMaster(req.file.buffer);
        const report = buildInvestmentMaturities(master, { year, month, scope: "month" });
        const recon = reconcileMaster(master);

        res.json({
          entity: master.entity,
          asAtLabel: master.asAtLabel,
          sheetName: master.sheetName,
          holdingsCount: master.holdings.length,
          year: report.year,
          scope: report.scope,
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
        });
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );

  app.post(
    "/api/reports/investment-maturities",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
        const { year, month } = parseInvestmentMaturitiesParams(req);

        const master = await loadMaster(req.file.buffer);
        if (!isPreviewRequest(req)) assertReconciled(master);
        const report = buildInvestmentMaturities(master, { year, month, scope: "month" });

        const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
        const filename = investmentMaturitiesFilename(year, month, ext);

        if (ext === "xlsx") {
          const buf = await usingRequestFont(req, () => renderInvestmentMaturitiesExcelBuffer(report));
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
          res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
          return res.send(buf);
        }

        const buf = await usingRequestFont(req, () => renderInvestmentMaturitiesPdfBuffer(report));
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );
}

function registerInvestmentMaturitiesMonthwiseRoutes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  app.post(
    "/api/reports/investment-maturities-monthwise/preview",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const { sort, year } = parseMonthwiseParams(req);
        const master = await loadMaster(req.file.buffer);
        const report = buildInvestmentMaturities(master, { year, scope: "all-months", sort });
        const recon = reconcileMaster(master);
        res.json({
          entity: master.entity,
          asAtLabel: master.asAtLabel,
          sheetName: master.sheetName,
          holdingsCount: master.holdings.length,
          year: report.year,
          scope: report.scope,
          sort: report.sort,
          monthwise: true,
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
        });
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );

  app.post(
    "/api/reports/investment-maturities-monthwise",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
        const { sort, year } = parseMonthwiseParams(req);
        const master = await loadMaster(req.file.buffer);
        if (!isPreviewRequest(req)) assertReconciled(master);
        const report = buildInvestmentMaturities(master, { year, scope: "all-months", sort });
        const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
        const filename =
          sort === "all"
            ? `Investment-Maturities-Monthwise.${ext}`
            : `Investment-Maturities-Monthwise-${year}.${ext}`;
        if (ext === "xlsx") {
          const buf = await usingRequestFont(req, () => renderInvestmentMaturitiesExcelBuffer(report));
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
          res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
          return res.send(buf);
        }
        const buf = await usingRequestFont(req, () => renderInvestmentMaturitiesPdfBuffer(report));
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );
}

function registerMonthMaturitySummaryRoutes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  app.post(
    "/api/reports/month-maturity-summary/preview",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const year = parseYearParam(req);
        const pageNumber = Number(req.body.pageNumber ?? 0);
        const master = await loadMaster(req.file.buffer);
        const report = buildMonthMaturitySummary(master, {
          year,
          pageNumber,
          scheduleLabel: scheduleLabelFromBody(req.body, "month-maturity-summary"),
          chartColors: chartColorsFromBody(req.body),
        });
        const recon = reconcileMaster(master);

        res.json({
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
        });
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );

  app.post(
    "/api/reports/month-maturity-summary",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
        const year = parseYearParam(req);
        const pageNumber = Number(req.body.pageNumber ?? 0);

        const master = await loadMaster(req.file.buffer);
        if (!isPreviewRequest(req)) assertReconciled(master);
        const report = buildMonthMaturitySummary(master, {
          year,
          pageNumber,
          scheduleLabel: scheduleLabelFromBody(req.body, "month-maturity-summary"),
          chartColors: chartColorsFromBody(req.body),
        });
        const filename = `Month-Maturity-Summary-${year}.${format === "xlsx" || format === "excel" ? "xlsx" : "pdf"}`;

        if (format === "xlsx" || format === "excel") {
          const buf = await usingRequestFont(req, () => renderMonthMaturitySummaryExcelBuffer(report));
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
          res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
          return res.send(buf);
        }

        const buf = await usingRequestFont(req, () => renderMonthMaturitySummaryPdfBuffer(report));
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );
}

function parseScheduleC5Params(req: Request): {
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

function registerScheduleC5Routes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  app.post(
    "/api/reports/schedule-c5/preview",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const { pageNumber, scheduleLabel, chartColors, ratingPeriod1Label, ratingPeriod2Label, ratings } =
          parseScheduleC5Params(req);
        const master = await loadMaster(req.file.buffer);
        const report = buildScheduleC5(master, {
          pageNumber,
          scheduleLabel,
          chartColors,
          ratingPeriod1Label,
          ratingPeriod2Label,
          ratings,
        });
        const recon = reconcileMaster(master);

        res.json({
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
        });
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );

  app.post(
    "/api/reports/schedule-c5",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
        const { pageNumber, scheduleLabel, chartColors, ratingPeriod1Label, ratingPeriod2Label, ratings } =
          parseScheduleC5Params(req);

        const master = await loadMaster(req.file.buffer);
        if (!isPreviewRequest(req)) assertReconciled(master);
        const report = buildScheduleC5(master, {
          pageNumber,
          scheduleLabel,
          chartColors,
          ratingPeriod1Label,
          ratingPeriod2Label,
          ratings,
        });
        const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
        const filename = `Fixed-Deposits-by-Institution.${ext}`;

        if (ext === "xlsx") {
          const buf = await usingRequestFont(req, () => renderScheduleC5ExcelBuffer(report));
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
          res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
          return res.send(buf);
        }

        const buf = await usingRequestFont(req, () => renderScheduleC5PdfBuffer(report));
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );
}

function registerScheduleC6Routes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  app.post(
    "/api/reports/schedule-c6/preview",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const pageNumber = Number(req.body.pageNumber ?? 25);
        const master = await loadMaster(req.file.buffer);
        const report = buildScheduleC6(master, {
          pageNumber,
          scheduleLabel: scheduleLabelFromBody(req.body, "schedule-c6"),
          chartColors: chartColorsFromBody(req.body),
        });
        const recon = reconcileMaster(master);

        res.json({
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
        });
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );

  app.post(
    "/api/reports/schedule-c6",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
        const pageNumber = Number(req.body.pageNumber ?? 25);

        const master = await loadMaster(req.file.buffer);
        if (!isPreviewRequest(req)) assertReconciled(master);
        const report = buildScheduleC6(master, {
          pageNumber,
          scheduleLabel: scheduleLabelFromBody(req.body, "schedule-c6"),
          chartColors: chartColorsFromBody(req.body),
        });
        const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
        const filename = `Debentures-by-Institution.${ext}`;

        if (ext === "xlsx") {
          const buf = await usingRequestFont(req, () => renderScheduleC6ExcelBuffer(report));
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
          res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
          return res.send(buf);
        }

        const buf = await usingRequestFont(req, () => renderScheduleC6PdfBuffer(report));
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );
}

function registerScheduleC6iRoutes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  app.post(
    "/api/reports/schedule-c6i/preview",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const pageNumber = Number(req.body.pageNumber ?? 26);
        const master = await loadMaster(req.file.buffer);
        const report = buildScheduleC6i(master, {
          pageNumber,
          scheduleLabel: scheduleLabelFromBody(req.body, "schedule-c6i"),
          chartColors: chartColorsFromBody(req.body),
        });
        const recon = reconcileMaster(master);

        res.json({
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
        });
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );

  app.post(
    "/api/reports/schedule-c6i",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
        const pageNumber = Number(req.body.pageNumber ?? 26);

        const master = await loadMaster(req.file.buffer);
        if (!isPreviewRequest(req)) assertReconciled(master);
        const report = buildScheduleC6i(master, {
          pageNumber,
          scheduleLabel: scheduleLabelFromBody(req.body, "schedule-c6i"),
          chartColors: chartColorsFromBody(req.body),
        });
        const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
        const filename = `Debenture-Maturities-Annually.${ext}`;

        if (ext === "xlsx") {
          const buf = await usingRequestFont(req, () => renderScheduleC6iExcelBuffer(report));
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
          res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
          return res.send(buf);
        }

        const buf = await usingRequestFont(req, () => renderScheduleC6iPdfBuffer(report));
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );
}

function registerPortfolioShareRoutes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  app.post(
    "/api/reports/portfolio-share/preview",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const pageNumber = Number(req.body.pageNumber ?? 0);
        const master = await loadMaster(req.file.buffer);
        const report = buildPortfolioShare(master, {
          pageNumber,
          scheduleLabel: scheduleLabelFromBody(req.body, "portfolio-share"),
          chartColors: chartColorsFromBody(req.body),
        });
        const recon = reconcileMaster(master);

        res.json({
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
        });
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );

  app.post(
    "/api/reports/portfolio-share",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
        const pageNumber = Number(req.body.pageNumber ?? 0);

        const master = await loadMaster(req.file.buffer);
        if (!isPreviewRequest(req)) assertReconciled(master);
        const report = buildPortfolioShare(master, {
          pageNumber,
          scheduleLabel: scheduleLabelFromBody(req.body, "portfolio-share"),
          chartColors: chartColorsFromBody(req.body),
        });
        const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
        const filename = `Investments-Portfolio-Share.${ext}`;

        if (ext === "xlsx") {
          const buf = await usingRequestFont(req, () => renderPortfolioShareExcelBuffer(report));
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
          res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
          return res.send(buf);
        }

        const buf = await usingRequestFont(req, () => renderPortfolioSharePdfBuffer(report));
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );
}

function registerRatewiseRoutes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  app.post(
    "/api/reports/ratewise/preview",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const master = await loadMaster(req.file.buffer);
        const report = buildRatewise(master, {
          pageNumber: Number(req.body.pageNumber ?? 0),
          scheduleLabel: scheduleLabelFromBody(req.body, "ratewise"),
          chartColors: chartColorsFromBody(req.body),
          ...ratewiseBalancesFromBody(req.body),
        });
        const recon = reconcileMaster(master);
        res.json({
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
        });
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );

  app.post(
    "/api/reports/ratewise",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
        const master = await loadMaster(req.file.buffer);
        if (!isPreviewRequest(req)) assertReconciled(master);
        const report = buildRatewise(master, {
          pageNumber: Number(req.body.pageNumber ?? 0),
          scheduleLabel: scheduleLabelFromBody(req.body, "ratewise"),
          chartColors: chartColorsFromBody(req.body),
          ...ratewiseBalancesFromBody(req.body),
        });
        const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
        const filename = `Total-Investments-Rate-wise.${ext}`;
        if (ext === "xlsx") {
          const buf = await usingRequestFont(req, () => renderRatewiseExcelBuffer(report));
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
          res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
          return res.send(buf);
        }
        const buf = await usingRequestFont(req, () => renderRatewisePdfBuffer(report));
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );
}

function registerInstitutionRatingRoutes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  app.post(
    "/api/reports/institution-rating/preview",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const { pageNumber, scheduleLabel, chartColors, agreedRatingLabel, ratings } =
          parseInstitutionRatingParams(req);
        const master = await loadMaster(req.file.buffer);
        const report = buildInstitutionRating(master, {
          pageNumber,
          scheduleLabel,
          chartColors,
          agreedRatingLabel,
          ratings,
        });
        const recon = reconcileMaster(master);

        res.json({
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
            total: r.total.toFixed(2),
            share: r.share.toFixed(6),
            rateable: r.rateable,
          })),
        });
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );

  app.post(
    "/api/reports/institution-rating",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
        const { pageNumber, scheduleLabel, chartColors, agreedRatingLabel, ratings } =
          parseInstitutionRatingParams(req);

        const master = await loadMaster(req.file.buffer);
        if (!isPreviewRequest(req)) assertReconciled(master);
        const report = buildInstitutionRating(master, {
          pageNumber,
          scheduleLabel,
          chartColors,
          agreedRatingLabel,
          ratings,
        });
        const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
        const filename = `Institution-Wise-Rating-Assessment.${ext}`;

        if (ext === "xlsx") {
          const buf = await usingRequestFont(req, () => renderInstitutionRatingExcelBuffer(report));
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
          res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
          return res.send(buf);
        }

        const buf = await usingRequestFont(req, () => renderInstitutionRatingPdfBuffer(report));
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );
}

function parseInstitutionRatingParams(req: Request): {
  pageNumber: number;
  scheduleLabel: string | undefined;
  chartColors: ReturnType<typeof chartColorsFromBody>;
  agreedRatingLabel: string;
  ratings: InstitutionCurrentRatings;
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
  return { pageNumber, scheduleLabel, chartColors, agreedRatingLabel, ratings };
}

function registerScheduleC4Routes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  app.post(
    "/api/reports/schedule-c4/preview",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const pageNumber = Number(req.body.pageNumber ?? 23);
        const master = await loadMaster(req.file.buffer);
        const report = buildScheduleC4(master, {
          pageNumber,
          scheduleLabel: scheduleLabelFromBody(req.body, "schedule-c4"),
          chartColors: chartColorsFromBody(req.body),
          ...scheduleC4LoansParams(req.body),
        });
        const recon = reconcileMaster(master);

        res.json({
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
        });
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );

  app.post(
    "/api/reports/schedule-c4",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
        const pageNumber = Number(req.body.pageNumber ?? 23);

        const master = await loadMaster(req.file.buffer);
        if (!isPreviewRequest(req)) assertReconciled(master);
        const report = buildScheduleC4(master, {
          pageNumber,
          scheduleLabel: scheduleLabelFromBody(req.body, "schedule-c4"),
          chartColors: chartColorsFromBody(req.body),
          ...scheduleC4LoansParams(req.body),
        });
        const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
        const filename = `Total-Investments-Period-wise.${ext}`;

        if (ext === "xlsx") {
          const buf = await usingRequestFont(req, () => renderScheduleC4ExcelBuffer(report));
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
          res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
          return res.send(buf);
        }

        const buf = await usingRequestFont(req, () => renderScheduleC4PdfBuffer(report));
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );
}

function isPreviewRequest(req: Request): boolean {
  return req.query.preview === "true";
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
