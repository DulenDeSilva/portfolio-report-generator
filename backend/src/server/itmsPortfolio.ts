import type { Express, Request, Response } from "express";
import { assertReconciled, reconcileMaster } from "../core/index.js";
import {
  fetchItmsPortfolioHoldings,
  loginItmsWithCredentials,
  pingItms,
  ItmsClientError,
} from "../integrations/itmsClient.js";
import { loadItmsConfig } from "../integrations/itmsConfig.js";
import { buildMasterFromItmsHoldings } from "../integrations/itmsToMaster.js";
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
import { chartColorsFromBody, scheduleLabelFromBody } from "./reportParams.js";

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

async function loadMasterFromItms(asAtDate: string, itmsToken?: string) {
  const config = loadItmsConfig();
  const holdings = await fetchItmsPortfolioHoldings(asAtDate, config, itmsToken);
  return buildMasterFromItmsHoldings(holdings, {
    asAtDate,
    entityName: config.entityName,
  });
}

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

  /** Proxy ITMS login — password is not stored; JWT returned to the browser for this session. */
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
      const asAtDate = parseAsAtDate(req.body ?? {});
      const master = await loadMasterFromItms(asAtDate, extractItmsToken(req));
      res.json(inspectPayload(master));
    } catch (err) {
      res.status(422).json({ error: errorMessage(err) });
    }
  });

  app.post("/api/reports/schedule-c5/itms/preview", async (req: Request, res: Response) => {
    try {
      const asAtDate = parseAsAtDate(req.body ?? {});
      const params = parseScheduleC5Body(req);
      const master = await loadMasterFromItms(asAtDate, extractItmsToken(req));
      res.json(scheduleC5PreviewPayload(master, params));
    } catch (err) {
      res.status(422).json({ error: errorMessage(err) });
    }
  });

  app.post("/api/reports/schedule-c5/itms", async (req: Request, res: Response) => {
    try {
      const asAtDate = parseAsAtDate(req.body ?? {});
      const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
      const params = parseScheduleC5Body(req);
      const master = await loadMasterFromItms(asAtDate, extractItmsToken(req));
      if (!isPreviewRequest(req)) assertReconciled(master);
      const report = buildScheduleC5(master, params);
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = `Fixed-Deposits-by-Institution.${ext}`;

      if (ext === "xlsx") {
        const buf = await renderScheduleC5ExcelBuffer(report);
        res.setHeader(
          "Content-Type",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        );
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buf);
      }

      const buf = await renderScheduleC5PdfBuffer(report);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      return res.send(buf);
    } catch (err) {
      res.status(422).json({ error: errorMessage(err) });
    }
  });

  app.post("/api/reports/schedule-c6/itms/preview", async (req: Request, res: Response) => {
    try {
      const asAtDate = parseAsAtDate(req.body ?? {});
      const params = parseScheduleC6Body(req);
      const master = await loadMasterFromItms(asAtDate, extractItmsToken(req));
      res.json(scheduleC6PreviewPayload(master, params));
    } catch (err) {
      res.status(422).json({ error: errorMessage(err) });
    }
  });

  app.post("/api/reports/schedule-c6/itms", async (req: Request, res: Response) => {
    try {
      const asAtDate = parseAsAtDate(req.body ?? {});
      const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
      const params = parseScheduleC6Body(req);
      const master = await loadMasterFromItms(asAtDate, extractItmsToken(req));
      if (!isPreviewRequest(req)) assertReconciled(master);
      const report = buildScheduleC6(master, params);
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = `Debentures-by-Institution.${ext}`;

      if (ext === "xlsx") {
        const buf = await renderScheduleC6ExcelBuffer(report);
        res.setHeader(
          "Content-Type",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        );
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buf);
      }

      const buf = await renderScheduleC6PdfBuffer(report);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      return res.send(buf);
    } catch (err) {
      res.status(422).json({ error: errorMessage(err) });
    }
  });

  app.post("/api/reports/schedule-c6i/itms/preview", async (req: Request, res: Response) => {
    try {
      const asAtDate = parseAsAtDate(req.body ?? {});
      const params = parseScheduleC6iBody(req);
      const master = await loadMasterFromItms(asAtDate, extractItmsToken(req));
      res.json(scheduleC6iPreviewPayload(master, params));
    } catch (err) {
      res.status(422).json({ error: errorMessage(err) });
    }
  });

  app.post("/api/reports/schedule-c6i/itms", async (req: Request, res: Response) => {
    try {
      const asAtDate = parseAsAtDate(req.body ?? {});
      const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
      const params = parseScheduleC6iBody(req);
      const master = await loadMasterFromItms(asAtDate, extractItmsToken(req));
      if (!isPreviewRequest(req)) assertReconciled(master);
      const report = buildScheduleC6i(master, params);
      const ext = format === "xlsx" || format === "excel" ? "xlsx" : "pdf";
      const filename = `Debenture-Maturities-Annually.${ext}`;

      if (ext === "xlsx") {
        const buf = await renderScheduleC6iExcelBuffer(report);
        res.setHeader(
          "Content-Type",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        );
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.send(buf);
      }

      const buf = await renderScheduleC6iPdfBuffer(report);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      return res.send(buf);
    } catch (err) {
      res.status(422).json({ error: errorMessage(err) });
    }
  });
}
