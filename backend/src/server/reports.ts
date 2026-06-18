import type { Express, Request, Response } from "express";
import type multer from "multer";
import { assertReconciled } from "../core/index.js";
import type { MasterPortfolio } from "../core/types.js";
import {
  buildScheduleC2i,
  renderScheduleC2iExcelBuffer,
  renderScheduleC2iPdfBuffer,
} from "../reports/scheduleC2i/index.js";
import type { C2iPageNumbers } from "../reports/scheduleC2i/types.js";
import {
  buildScheduleC4,
  renderScheduleC4ExcelBuffer,
  renderScheduleC4PdfBuffer,
} from "../reports/scheduleC4/index.js";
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
  buildScheduleH,
  renderScheduleHExcelBuffer,
  renderScheduleHPdfBuffer,
} from "../reports/scheduleH/index.js";

type LoadMaster = (buffer: Uint8Array) => Promise<MasterPortfolio>;

interface ReportRouteConfig {
  slug: string;
  defaultPage: number;
  filename: string;
  build: (master: MasterPortfolio, pageNumber: number, body: Record<string, unknown>) => unknown;
  pdf: (report: unknown) => Promise<Buffer>;
  excel: (report: unknown) => Promise<Buffer>;
}

const ROUTES: ReportRouteConfig[] = [
  {
    slug: "schedule-c2i",
    defaultPage: 21,
    filename: "Schedule-C2i",
    build: (m, p, body) =>
      buildScheduleC2i(m, { pageNumber: p, pageNumbers: parseC2iPageNumbers(body) }),
    pdf: (r) => renderScheduleC2iPdfBuffer(r as Parameters<typeof renderScheduleC2iPdfBuffer>[0]),
    excel: (r) => renderScheduleC2iExcelBuffer(r as Parameters<typeof renderScheduleC2iExcelBuffer>[0]),
  },
  {
    slug: "schedule-c4",
    defaultPage: 23,
    filename: "Schedule-C4",
    build: (m, p) => buildScheduleC4(m, { pageNumber: p }),
    pdf: (r) => renderScheduleC4PdfBuffer(r as Parameters<typeof renderScheduleC4PdfBuffer>[0]),
    excel: (r) => renderScheduleC4ExcelBuffer(r as Parameters<typeof renderScheduleC4ExcelBuffer>[0]),
  },
  {
    slug: "schedule-c5",
    defaultPage: 24,
    filename: "Schedule-C5",
    build: (m, p, body) =>
      buildScheduleC5(m, {
        pageNumber: p,
        ratings: parseRatings(body.ratings),
      }),
    pdf: (r) => renderScheduleC5PdfBuffer(r as Parameters<typeof renderScheduleC5PdfBuffer>[0]),
    excel: (r) => renderScheduleC5ExcelBuffer(r as Parameters<typeof renderScheduleC5ExcelBuffer>[0]),
  },
  {
    slug: "schedule-c6",
    defaultPage: 25,
    filename: "Schedule-C6",
    build: (m, p) => buildScheduleC6(m, { pageNumber: p }),
    pdf: (r) => renderScheduleC6PdfBuffer(r as Parameters<typeof renderScheduleC6PdfBuffer>[0]),
    excel: (r) => renderScheduleC6ExcelBuffer(r as Parameters<typeof renderScheduleC6ExcelBuffer>[0]),
  },
  {
    slug: "schedule-c6i",
    defaultPage: 26,
    filename: "Schedule-C6i",
    build: (m, p) => buildScheduleC6i(m, { pageNumber: p }),
    pdf: (r) => renderScheduleC6iPdfBuffer(r as Parameters<typeof renderScheduleC6iPdfBuffer>[0]),
    excel: (r) => renderScheduleC6iExcelBuffer(r as Parameters<typeof renderScheduleC6iExcelBuffer>[0]),
  },
  {
    slug: "schedule-h",
    defaultPage: 31,
    filename: "Schedule-H",
    build: (m, p) => buildScheduleH(m, { pageNumber: p }),
    pdf: (r) => renderScheduleHPdfBuffer(r as Parameters<typeof renderScheduleHPdfBuffer>[0]),
    excel: (r) => renderScheduleHExcelBuffer(r as Parameters<typeof renderScheduleHExcelBuffer>[0]),
  },
];

export function registerScheduleRoutes(
  app: Express,
  upload: multer.Multer,
  loadMaster: LoadMaster,
): void {
  for (const route of ROUTES) {
    app.post(
      `/api/reports/${route.slug}`,
      upload.single("master"),
      async (req: Request, res: Response) => {
        try {
          if (!req.file) {
            return res.status(400).json({ error: "No master file uploaded (field 'master')." });
          }
          const format = String(req.query.format ?? req.body.format ?? "pdf").toLowerCase();
          const pageNumber = Number(req.body.pageNumber ?? route.defaultPage);
          const master = await loadMaster(req.file.buffer);
          assertReconciled(master);
          const report = route.build(master, pageNumber, req.body as Record<string, unknown>);

          if (format === "xlsx" || format === "excel") {
            const buf = await route.excel(report);
            res.setHeader(
              "Content-Type",
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            );
            res.setHeader(
              "Content-Disposition",
              `attachment; filename="${route.filename}.xlsx"`,
            );
            return res.send(buf);
          }

          const buf = await route.pdf(report);
          res.setHeader("Content-Type", "application/pdf");
          res.setHeader("Content-Disposition", `attachment; filename="${route.filename}.pdf"`);
          return res.send(buf);
        } catch (err) {
          res.status(422).json({ error: errorMessage(err) });
        }
      },
    );
  }
}

export const REPORT_SLUGS = ROUTES.map((r) => r.slug);

function parseC2iPageNumbers(body: Record<string, unknown>): Partial<C2iPageNumbers> | undefined {
  const raw = body.c2iPageNumbers;
  if (typeof raw === "string" && raw.trim()) {
    try {
      return JSON.parse(raw) as Partial<C2iPageNumbers>;
    } catch {
      return undefined;
    }
  }
  if (raw && typeof raw === "object") return raw as Partial<C2iPageNumbers>;
  return undefined;
}

function parseRatings(raw: unknown): InstitutionRatings | undefined {
  if (!raw) return undefined;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as InstitutionRatings;
    } catch {
      return undefined;
    }
  }
  if (typeof raw === "object") return raw as InstitutionRatings;
  return undefined;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
