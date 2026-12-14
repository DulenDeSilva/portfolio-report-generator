import cors from "cors";
import express, { type Request, type Response } from "express";
import multer from "multer";
import ExcelJS from "exceljs";
import { inspectWorkbook, parseMasterWorkbook } from "../core/index.js";
import { registerScheduleRoutes } from "./reports.js";
import { registerConvertRoutes } from "./convertPortfolio.js";
import { registerItmsPortfolioRoutes } from "./itmsPortfolio.js";
import { registerAuditLetterRoutes } from "./auditLetters.js";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

async function loadMaster(buffer: Uint8Array) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(buffer) as unknown as Parameters<typeof wb.xlsx.load>[0]);
  return parseMasterWorkbook(wb);
}

function corsOrigin(): boolean | string | string[] {
  const raw = process.env.CORS_ORIGIN?.trim();
  if (!raw || raw === "*") return true;
  const list = raw.split(",").map((s) => s.trim()).filter(Boolean);
  if (list.length === 0) return true;
  return list.length === 1 ? list[0]! : list;
}

export function createServer() {
  const app = express();
  app.use(
    cors({
      origin: corsOrigin(),
      exposedHeaders: [
        "Content-Disposition",
        "X-Portfolio-Layout",
        "X-Portfolio-Rows-Written",
      ],
    }),
  );
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "portfolio-report-generator" });
  });

  app.post("/api/master/inspect", upload.single("master"), async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "No master file uploaded (field 'master')." });
      }
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(Buffer.from(req.file.buffer) as unknown as Parameters<typeof wb.xlsx.load>[0]);
      res.json(inspectWorkbook(wb));
    } catch (err) {
      res.status(422).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  registerScheduleRoutes(app, upload, loadMaster);
  registerConvertRoutes(app, upload);
  registerItmsPortfolioRoutes(app);
  registerAuditLetterRoutes(app);

  return app;
}
