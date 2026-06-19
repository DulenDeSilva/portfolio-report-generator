import cors from "cors";
import express, { type Request, type Response } from "express";
import multer from "multer";
import ExcelJS from "exceljs";
import { parseMasterWorkbook } from "../core/index.js";
import { registerScheduleRoutes } from "./reports.js";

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

export function createServer() {
  const app = express();
  app.use(cors());

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "portfolio-report-generator" });
  });

  registerScheduleRoutes(app, upload, loadMaster);

  return app;
}
