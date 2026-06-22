import type { Express, Request, Response } from "express";
import type multer from "multer";
import { assertReconciled, reconcileMaster } from "../core/index.js";
import type { MasterPortfolio } from "../core/types.js";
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

type LoadMaster = (buffer: Uint8Array) => Promise<MasterPortfolio>;

export function registerScheduleRoutes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  registerScheduleC3Routes(app, upload, loadMaster);
  registerMaturityWiseRoutes(app, upload, loadMaster);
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
        });
        const recon = reconcileMaster(master);

        res.json({
          entity: master.entity,
          asAtLabel: master.asAtLabel,
          sheetName: master.sheetName,
          holdingsCount: master.holdings.length,
          maturityYear: year,
          title: report.title,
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
        assertReconciled(master);
        const report = buildScheduleC3(master, { pageNumber });

        if (format === "xlsx" || format === "excel") {
          const buf = await renderScheduleC3ExcelBuffer(report);
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
          res.setHeader("Content-Disposition", 'attachment; filename="Schedule-C3.xlsx"');
          return res.send(buf);
        }

        const buf = await renderScheduleC3PdfBuffer(report);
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
        });
        const recon = reconcileMaster(master);

        res.json({
          entity: master.entity,
          asAtLabel: master.asAtLabel,
          sheetName: master.sheetName,
          holdingsCount: master.holdings.length,
          title: report.title,
          subtitle: report.subtitle,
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
        assertReconciled(master);
        const report = buildMaturityWise(master, { pageNumber });

        if (format === "xlsx" || format === "excel") {
          const buf = await renderMaturityWiseExcelBuffer(report);
          res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
          res.setHeader("Content-Disposition", 'attachment; filename="Maturity-Date-wise.xlsx"');
          return res.send(buf);
        }

        const buf = await renderMaturityWisePdfBuffer(report);
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", 'attachment; filename="Maturity-Date-wise.pdf"');
        return res.send(buf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );
}

export const REPORT_SLUGS = ["schedule-c3", "maturity-wise"];

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
