import cors from "cors";
import express, { type Request, type Response } from "express";
import multer from "multer";
import { assertReconciled, parseMasterWorkbook } from "../core/index.js";
import { reconcileMaster } from "../core/reconcile.js";
import ExcelJS from "exceljs";
import {
  buildMaturityWise,
  renderMaturityWiseExcelBuffer,
  renderMaturityWisePdfBuffer,
} from "../reports/maturityWise/index.js";
import { registerScheduleRoutes } from "./reports.js";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

async function loadMaster(buffer: Uint8Array) {
  const wb = new ExcelJS.Workbook();
  // Cast: @types/node Buffer generics clash with ExcelJS's expected Buffer type.
  await wb.xlsx.load(Buffer.from(buffer) as unknown as Parameters<typeof wb.xlsx.load>[0]);
  return parseMasterWorkbook(wb);
}

export function createServer() {
  const app = express();
  app.use(cors());

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "portfolio-report-generator" });
  });

  registerScheduleRoutes(app, upload, loadMaster);

  /**
   * Preview: parse + reconcile the uploaded master and return summary JSON
   * (year subtotals, totals, reconciliation status) without rendering files.
   */
  app.post(
    "/api/reports/maturity-wise/preview",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        const master = await loadMaster(req.file.buffer);
        const recon = reconcileMaster(master);
        const pageNumber = Number(req.body.pageNumber ?? 22);
        const report = buildMaturityWise(master, { pageNumber });

        res.json({
          entity: master.entity,
          asAtLabel: master.asAtLabel,
          reconciliation: {
            ok: recon.ok,
            failures: recon.failures.map((f) => ({
              name: f.name,
              difference: f.difference.toFixed(2),
            })),
          },
          years: report.groups.map((g) => ({
            year: g.year,
            holdings: g.rows.length,
            subtotal: g.subtotal.toFixed(2),
          })),
          footer: {
            subtotal: report.footer.subtotal.toFixed(2),
            savings: report.footer.savings?.toFixed(2) ?? null,
            loans: report.footer.loans?.toFixed(2) ?? null,
            totalPortfolio: report.footer.totalPortfolio?.toFixed(2) ?? null,
          },
        });
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );

  /**
   * Generate: returns the rendered report. Query/body `format=pdf|xlsx`
   * (default pdf). Reconciliation must pass, else 422.
   */
  app.post(
    "/api/reports/maturity-wise",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) return res.status(400).json({ error: "No master file uploaded (field 'master')." });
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
          res.setHeader("Content-Disposition", 'attachment; filename="Maturity-Date-Wise.xlsx"');
          return res.send(buf);
        }

        const buf = await renderMaturityWisePdfBuffer(report);
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", 'attachment; filename="Maturity-Date-Wise.pdf"');
        return res.send(buf);
      } catch (err) {
        res.status(422).json({ error: errorMessage(err) });
      }
    },
  );

  return app;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
