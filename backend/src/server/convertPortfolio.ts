import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Express, Request, Response } from "express";
import type multer from "multer";

const BACKEND_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CONVERT_SCRIPT = join(BACKEND_ROOT, "scripts", "convertPortfolioTemplate.py");

export interface PortfolioLayoutInspectResult {
  sheetName: string;
  layout: string;
  detected: boolean;
  headerRow1: number;
  headerRow2: number;
  dataStartRow: number;
  amountCol: string;
  totalCol: string;
  isStandard: boolean;
  accountCol?: string;
}

export interface PortfolioConvertResult {
  buffer: Buffer;
  filename: string;
  layout: PortfolioLayoutInspectResult;
  rowsWritten: number;
}

function pythonCommand(): string {
  if (process.env.PYTHON_PATH?.trim()) return process.env.PYTHON_PATH.trim();
  // Ubuntu/EC2 usually has `python3`; Windows typically has `python`.
  return process.platform === "win32" ? "python" : "python3";
}

function runPython(args: string[]): Promise<{ stdout: string; stderr: string; code: number | null }> {
  return new Promise((resolvePromise, reject) => {
    const proc = spawn(pythonCommand(), [CONVERT_SCRIPT, ...args], {
      cwd: BACKEND_ROOT,
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    proc.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    proc.on("error", reject);
    proc.on("close", (code) => resolvePromise({ stdout, stderr, code }));
  });
}

function parseInspectJson(stdout: string): PortfolioLayoutInspectResult {
  const line = stdout.trim().split(/\r?\n/).find((l) => l.startsWith("{"));
  if (!line) {
    throw new Error("Converter returned no layout JSON.");
  }
  return JSON.parse(line) as PortfolioLayoutInspectResult;
}

export function standardTemplateFilename(originalName: string): string {
  const base = originalName.replace(/\.xlsx$/i, "");
  if (/standard template/i.test(base)) return originalName;
  return `${base} - Standard Template (with ISIN).xlsx`;
}

export async function inspectPortfolioLayout(buffer: Buffer): Promise<PortfolioLayoutInspectResult> {
  const dir = await mkdtemp(join(tmpdir(), "prg-convert-"));
  const inputPath = join(dir, "source.xlsx");
  try {
    await writeFile(inputPath, buffer);
    const { stdout, stderr, code } = await runPython(["--inspect-json", inputPath]);
    if (code !== 0) {
      throw new Error(stderr.trim() || stdout.trim() || `Converter exited with code ${code}`);
    }
    return parseInspectJson(stdout);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function convertPortfolioBuffer(
  buffer: Buffer,
  originalName: string,
): Promise<PortfolioConvertResult> {
  const dir = await mkdtemp(join(tmpdir(), "prg-convert-"));
  const inputPath = join(dir, "source.xlsx");
  const outputPath = join(dir, "converted.xlsx");
  try {
    await writeFile(inputPath, buffer);
    const { stdout, stderr, code } = await runPython([inputPath, outputPath]);
    if (code !== 0) {
      throw new Error(stderr.trim() || stdout.trim() || `Converter exited with code ${code}`);
    }
    const outBuffer = await readFile(outputPath);
    const layout = await inspectPortfolioLayout(buffer);
    const rowsMatch = stdout.match(/Data rows written:\s*(\d+)/);
    const rowsWritten = rowsMatch ? Number(rowsMatch[1]) : 0;
    return {
      buffer: outBuffer,
      filename: standardTemplateFilename(originalName),
      layout,
      rowsWritten,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function registerConvertRoutes(app: Express, upload: multer.Multer): void {
  app.post(
    "/api/portfolio/convert/inspect",
    upload.single("master"),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: "No master file uploaded (field 'master')." });
        }
        const layout = await inspectPortfolioLayout(req.file.buffer);
        res.json(layout);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (/ENOENT|spawn/i.test(message)) {
          return res.status(503).json({
            error:
              "Portfolio converter requires Python with openpyxl. Install Python and run: pip install openpyxl",
          });
        }
        res.status(422).json({ error: message });
      }
    },
  );

  app.post("/api/portfolio/convert", upload.single("master"), async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "No master file uploaded (field 'master')." });
      }
      const result = await convertPortfolioBuffer(req.file.buffer, req.file.originalname);
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${result.filename.replace(/"/g, "")}"`,
      );
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("X-Portfolio-Layout", result.layout.layout);
      res.setHeader("X-Portfolio-Rows-Written", String(result.rowsWritten));
      res.send(result.buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/ENOENT|spawn/i.test(message)) {
        return res.status(503).json({
          error:
            "Portfolio converter requires Python with openpyxl. Install Python and run: pip install openpyxl",
        });
      }
      res.status(422).json({ error: message });
    }
  });
}
