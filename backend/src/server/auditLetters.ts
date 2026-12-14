import type { Express, Request, Response } from "express";
import {
  fetchItmsPortfolioHoldings,
  ItmsClientError,
  resolveItmsToken,
} from "../integrations/itmsClient.js";
import { loadItmsConfig } from "../integrations/itmsConfig.js";
import { buildMasterFromItmsHoldings } from "../integrations/itmsToMaster.js";
import {
  availableProductsForGroup,
  buildAuditLetterModel,
  listInstitutionsForLetters,
  resolveInstitutionGroup,
} from "../letters/buildLetter.js";
import { yearFromIso } from "../letters/format.js";
import { renderAuditLetterDocx } from "../letters/renderDocx.js";
import { renderAuditLetterHtml } from "../letters/renderHtml.js";
import { renderAuditLetterPdf } from "../letters/renderPdf.js";
import {
  DEFAULT_AUDITOR,
  type LetterAddressee,
  type LetterAuditor,
  type LetterProduct,
} from "../letters/types.js";

function errorMessage(err: unknown): string {
  if (err instanceof ItmsClientError) return err.message;
  if (err instanceof Error) return err.message;
  return String(err);
}

function parseAsAtDate(body: Record<string, unknown>): string {
  const raw = String(body.asAtDate ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new ItmsClientError('asAtDate is required in YYYY-MM-DD format (e.g. "2025-12-31").');
  }
  return raw;
}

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

function parseAddressee(raw: unknown): LetterAddressee {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const addressLines = Array.isArray(obj.addressLines)
    ? obj.addressLines.map((l) => String(l ?? "").trim()).filter(Boolean)
    : String(obj.addressText ?? "")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
  return {
    contactName: String(obj.contactName ?? "").trim(),
    contactTitle: String(obj.contactTitle ?? "").trim(),
    organization: String(obj.organization ?? "").trim(),
    addressLines,
    salutation: String(obj.salutation ?? "Sir / Madam").trim() || "Sir / Madam",
  };
}

function parseAuditor(raw: unknown): LetterAuditor {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_AUDITOR, addressLines: [...DEFAULT_AUDITOR.addressLines] };
  const obj = raw as Record<string, unknown>;
  const addressLines = Array.isArray(obj.addressLines)
    ? obj.addressLines.map((l) => String(l ?? "").trim()).filter(Boolean)
    : String(obj.addressText ?? "")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
  return {
    name: String(obj.name ?? DEFAULT_AUDITOR.name).trim() || DEFAULT_AUDITOR.name,
    addressLines: addressLines.length > 0 ? addressLines : [...DEFAULT_AUDITOR.addressLines],
  };
}

function parseProducts(raw: unknown): LetterProduct[] {
  const list = Array.isArray(raw) ? raw.map((p) => String(p)) : [];
  const allowed = new Set(["fd", "repo", "debenture", "tbond", "combined"]);
  const products = list.filter((p): p is LetterProduct => allowed.has(p));
  if (products.length === 0) {
    throw new ItmsClientError('Select at least one product: "fd", "repo", "debenture", "tbond", and/or "combined".');
  }
  return products;
}

function parseFormats(raw: unknown): Array<"docx" | "pdf"> {
  const list = Array.isArray(raw) ? raw.map((f) => String(f)) : ["docx", "pdf"];
  const formats = list.filter((f): f is "docx" | "pdf" => f === "docx" || f === "pdf");
  return formats.length > 0 ? formats : ["docx", "pdf"];
}

function parseTrustees(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    out[key] = String(value ?? "").trim();
  }
  return out;
}

function safeFilePart(value: string): string {
  return value.replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "") || "letter";
}

async function loadLetterSource(req: Request) {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const asAtDate = parseAsAtDate(body);
  const config = loadItmsConfig();
  const token = await resolveItmsToken(extractItmsToken(req), config);
  const holdings = await fetchItmsPortfolioHoldings(asAtDate, config, token);
  const master = buildMasterFromItmsHoldings(holdings, {
    asAtDate,
    entityName: config.entityName,
  });
  return { asAtDate, holdings, master };
}

export function registerAuditLetterRoutes(app: Express): void {
  app.post("/api/letters/audit/itms/counterparties", async (req: Request, res: Response) => {
    try {
      const { asAtDate, holdings, master } = await loadLetterSource(req);
      const counterparties = listInstitutionsForLetters(master, holdings);
      res.json({
        asAtDate,
        counterparties,
        defaults: {
          auditor: DEFAULT_AUDITOR,
          letterDate: asAtDate,
          ourRefYear: yearFromIso(asAtDate),
        },
      });
    } catch (err) {
      const status = err instanceof ItmsClientError ? 400 : 502;
      res.status(status).json({ error: errorMessage(err) });
    }
  });

  app.post("/api/letters/audit/itms/preview", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const { asAtDate, holdings, master } = await loadLetterSource(req);
      const counterpartyId = String(body.counterpartyId ?? "").trim();
      if (!counterpartyId) throw new ItmsClientError("counterpartyId is required.");

      const group = resolveInstitutionGroup(master, holdings, counterpartyId);
      if (!group) throw new ItmsClientError("No holdings found for the selected institution.");

      const letterDate = String(body.letterDate ?? asAtDate).trim() || asAtDate;
      const ourRefSeq = String(body.ourRefSeq ?? "").trim();
      if (!ourRefSeq) throw new ItmsClientError("ourRefSeq is required.");

      const addressee = parseAddressee(body.addressee);
      if (!addressee.organization) addressee.organization = group.label;
      const auditor = parseAuditor(body.auditor);
      const products = parseProducts(body.products);
      const trustees = parseTrustees(body.trustees);

      const previews = [];
      for (const product of products) {
        if (product !== "combined") {
          const available = availableProductsForGroup(group);
          if (!available.includes(product)) continue;
        }
        const model = buildAuditLetterModel(
          {
            asAtDate,
            letterDate,
            ourRefYear: String(body.ourRefYear ?? yearFromIso(letterDate)),
            ourRefSeq,
            addressee,
            auditor,
            group,
            trustees,
          },
          product,
        );
        if (!model) continue;
        previews.push({
          product,
          ourRef: model.ourRef,
          html: renderAuditLetterHtml(model),
        });
      }

      if (previews.length === 0) {
        throw new ItmsClientError(
          "Nothing to preview — selected products have no live holdings for this institution.",
        );
      }

      res.json({
        asAtDate,
        letterDate,
        counterparty: { id: group.id, label: group.label },
        availableProducts: availableProductsForGroup(group),
        previews,
      });
    } catch (err) {
      const status = err instanceof ItmsClientError ? 400 : 502;
      res.status(status).json({ error: errorMessage(err) });
    }
  });

  app.post("/api/letters/audit/itms/generate", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const { asAtDate, holdings, master } = await loadLetterSource(req);
      const counterpartyId = String(body.counterpartyId ?? "").trim();
      if (!counterpartyId) throw new ItmsClientError("counterpartyId is required.");

      const group = resolveInstitutionGroup(master, holdings, counterpartyId);
      if (!group) throw new ItmsClientError("No holdings found for the selected institution.");

      const letterDate = String(body.letterDate ?? asAtDate).trim() || asAtDate;
      const ourRefSeq = String(body.ourRefSeq ?? "").trim();
      if (!ourRefSeq) throw new ItmsClientError("ourRefSeq is required.");

      const addressee = parseAddressee(body.addressee);
      if (!addressee.organization) addressee.organization = group.label;
      const auditor = parseAuditor(body.auditor);
      const products = parseProducts(body.products);
      const formats = parseFormats(body.formats);
      const trustees = parseTrustees(body.trustees);

      const files: { product: LetterProduct; format: "docx" | "pdf"; filename: string; contentBase64: string }[] =
        [];

      for (const product of products) {
        if (product !== "combined") {
          const available = availableProductsForGroup(group);
          if (!available.includes(product)) continue;
        }
        const model = buildAuditLetterModel(
          {
            asAtDate,
            letterDate,
            ourRefYear: String(body.ourRefYear ?? yearFromIso(letterDate)),
            ourRefSeq,
            addressee,
            auditor,
            group,
            trustees,
          },
          product,
        );
        if (!model) continue;

        const base = `audit-${safeFilePart(group.label)}-${product}-${safeFilePart(model.ourRef)}`;
        for (const format of formats) {
          const buffer =
            format === "docx" ? await renderAuditLetterDocx(model) : await renderAuditLetterPdf(model);
          files.push({
            product,
            format,
            filename: `${base}.${format}`,
            contentBase64: buffer.toString("base64"),
          });
        }
      }

      if (files.length === 0) {
        throw new ItmsClientError(
          "Nothing to generate — selected products have no live holdings for this institution.",
        );
      }

      res.json({
        asAtDate,
        letterDate,
        counterparty: { id: group.id, label: group.label },
        files,
      });
    } catch (err) {
      const status = err instanceof ItmsClientError ? 400 : 502;
      res.status(status).json({ error: errorMessage(err) });
    }
  });
}
