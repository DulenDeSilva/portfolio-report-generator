import type { Express, Request, Response } from "express";
import { fetchSavingsAccountBalances, ItmsClientError } from "../integrations/itmsClient.js";
import { loadItmsConfig } from "../integrations/itmsConfig.js";
import { loadItmsReportSource } from "./itmsPortfolio.js";
import {
  availableProductsForGroup,
  buildAuditLetterModel,
  buildCdsLetterModel,
  emptyDfccGroup,
  isDfccGroup,
  listCdsDebentureRows,
  listInstitutionsForLetters,
  resolveInstitutionGroup,
  savingsBalanceForLetter,
} from "../letters/buildLetter.js";
import { yearFromIso } from "../letters/format.js";
import { letterBodyFontFromBody } from "../letters/letterFont.js";
import { renderAuditLetterDocx } from "../letters/renderDocx.js";
import { renderAuditLetterHtml } from "../letters/renderHtml.js";
import { renderAuditLetterPdf } from "../letters/renderPdf.js";
import {
  DEFAULT_AUDITOR,
  DFCC_BANK_LABEL,
  DFCC_CURRENT_ORDINARY,
  DFCC_SAVINGS_ACCOUNT,
  type LetterAddressee,
  type LetterAuditor,
  type LetterCounterpartySummary,
  type LetterProduct,
} from "../letters/types.js";
import { formatAccountAmount, normalizePartyKey } from "../letters/format.js";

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
  const allowed = new Set(["fd", "repo", "debenture", "tbond", "account", "combined", "cds"]);
  const products = list.filter((p): p is LetterProduct => allowed.has(p));
  if (products.length === 0) {
    throw new ItmsClientError(
      'Select at least one product: "fd", "repo", "debenture", "tbond", "account", "combined", and/or "cds".',
    );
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
  const token = extractItmsToken(req);
  const [{ holdings, master }, savingsAccounts] = await Promise.all([
    loadItmsReportSource(asAtDate, token),
    fetchSavingsAccountBalances(asAtDate, loadItmsConfig(), token),
  ]);
  return { asAtDate, holdings, master, savingsAccounts };
}

function withDfccAccounts(counterparties: LetterCounterpartySummary[]): LetterCounterpartySummary[] {
  if (counterparties.some((row) => row.label === DFCC_BANK_LABEL)) {
    return counterparties.map((row) =>
      row.label === DFCC_BANK_LABEL ? { ...row, hasAccounts: true } : row,
    );
  }
  return [
    ...counterparties,
    {
      id: normalizePartyKey(DFCC_BANK_LABEL),
      label: DFCC_BANK_LABEL,
      fdCount: 0,
      repoCount: 0,
      debentureCount: 0,
      tbondCount: 0,
      hasAccounts: true,
      debentureIssues: [],
    },
  ].sort((a, b) => a.label.localeCompare(b.label, "en"));
}

function parseCurrentOrdinaryBalance(raw: unknown): number {
  const text = String(raw ?? "").trim().replace(/,/g, "");
  if (!text) {
    throw new ItmsClientError("Enter the Current - Ordinary account balance.");
  }
  const balance = Number(text);
  if (!Number.isFinite(balance) || balance < 0) {
    throw new ItmsClientError("Current - Ordinary balance must be a number.");
  }
  return balance;
}

function letterGroup(
  master: Parameters<typeof resolveInstitutionGroup>[0],
  holdings: Parameters<typeof resolveInstitutionGroup>[1],
  counterpartyId: string,
) {
  const group = resolveInstitutionGroup(master, holdings, counterpartyId);
  if (group) return group;
  if (normalizePartyKey(counterpartyId) === normalizePartyKey(DFCC_BANK_LABEL)) return emptyDfccGroup();
  return undefined;
}

export function registerAuditLetterRoutes(app: Express): void {
  app.post("/api/letters/audit/itms/counterparties", async (req: Request, res: Response) => {
    try {
      const { asAtDate, holdings, master, savingsAccounts } = await loadLetterSource(req);
      const counterparties = withDfccAccounts(listInstitutionsForLetters(master, holdings));
      res.json({
        asAtDate,
        counterparties,
        dfccAccounts: [
          {
            accountType: DFCC_SAVINGS_ACCOUNT.accountType,
            accountNumber: DFCC_SAVINGS_ACCOUNT.accountNumber,
            amountDisplay: formatAccountAmount(savingsBalanceForLetter(savingsAccounts)),
          },
        ],
        currentOrdinary: DFCC_CURRENT_ORDINARY,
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
      const { asAtDate, holdings, master, savingsAccounts } = await loadLetterSource(req);
      const products = parseProducts(body.products);
      const counterpartyId = String(body.counterpartyId ?? "").trim();
      const institutionProducts = products.filter((product) => product !== "cds");
      if (institutionProducts.length > 0 && !counterpartyId) {
        throw new ItmsClientError("counterpartyId is required.");
      }

      const group = counterpartyId ? letterGroup(master, holdings, counterpartyId) : undefined;
      if (institutionProducts.length > 0 && !group) {
        throw new ItmsClientError("No holdings found for the selected institution.");
      }

      const letterDate = String(body.letterDate ?? asAtDate).trim() || asAtDate;
      const ourRefSeq = String(body.ourRefSeq ?? "").trim();
      if (!ourRefSeq) throw new ItmsClientError("ourRefSeq is required.");

      const addressee = parseAddressee(body.addressee);
      if (group && !addressee.organization) addressee.organization = group.label;
      const auditor = parseAuditor(body.auditor);
      const trustees = parseTrustees(body.trustees);
      const bodyFont = letterBodyFontFromBody(body);
      const currentOrdinaryBalance = products.includes("account")
        ? parseCurrentOrdinaryBalance(body.currentOrdinaryBalance)
        : undefined;
      if (products.includes("account") && (!group || !isDfccGroup(group))) {
        throw new ItmsClientError("The account letter is generated for DFCC Bank.");
      }

      const previews = [];
      if (products.includes("cds")) {
        const model = buildCdsLetterModel({
          asAtDate,
          letterDate,
          ourRefYear: String(body.ourRefYear ?? yearFromIso(letterDate)),
          ourRefSeq,
          auditor,
          bodyFont,
          cdsRows: listCdsDebentureRows(master, holdings),
        });
        if (model) {
          previews.push({
            product: "cds" as const,
            ourRef: model.ourRef,
            html: renderAuditLetterHtml(model),
          });
        }
      }
      if (group) {
        for (const product of institutionProducts) {
          if (product !== "combined" && product !== "account") {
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
              savingsAccounts,
              currentOrdinaryBalance,
              bodyFont,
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
      }

      if (previews.length === 0) {
        throw new ItmsClientError(
          "Nothing to preview — selected products have no live holdings for this institution.",
        );
      }

      res.json({
        asAtDate,
        letterDate,
        counterparty: group
          ? { id: group.id, label: group.label }
          : { id: "cds", label: "Central Depository Systems (Pvt) Ltd" },
        availableProducts: [
          ...(group ? availableProductsForGroup(group) : []),
          ...(group && isDfccGroup(group) ? (["account"] as const) : []),
        ],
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
      const { asAtDate, holdings, master, savingsAccounts } = await loadLetterSource(req);
      const products = parseProducts(body.products);
      const counterpartyId = String(body.counterpartyId ?? "").trim();
      const institutionProducts = products.filter((product) => product !== "cds");
      if (institutionProducts.length > 0 && !counterpartyId) {
        throw new ItmsClientError("counterpartyId is required.");
      }

      const group = counterpartyId ? letterGroup(master, holdings, counterpartyId) : undefined;
      if (institutionProducts.length > 0 && !group) {
        throw new ItmsClientError("No holdings found for the selected institution.");
      }

      const letterDate = String(body.letterDate ?? asAtDate).trim() || asAtDate;
      const ourRefSeq = String(body.ourRefSeq ?? "").trim();
      if (!ourRefSeq) throw new ItmsClientError("ourRefSeq is required.");

      const addressee = parseAddressee(body.addressee);
      if (group && !addressee.organization) addressee.organization = group.label;
      const auditor = parseAuditor(body.auditor);
      const formats = parseFormats(body.formats);
      const trustees = parseTrustees(body.trustees);
      const bodyFont = letterBodyFontFromBody(body);
      const currentOrdinaryBalance = products.includes("account")
        ? parseCurrentOrdinaryBalance(body.currentOrdinaryBalance)
        : undefined;
      if (products.includes("account") && (!group || !isDfccGroup(group))) {
        throw new ItmsClientError("The account letter is generated for DFCC Bank.");
      }

      const files: { product: LetterProduct; format: "docx" | "pdf"; filename: string; contentBase64: string }[] =
        [];

      const models = [];
      if (products.includes("cds")) {
        const cdsModel = buildCdsLetterModel({
          asAtDate,
          letterDate,
          ourRefYear: String(body.ourRefYear ?? yearFromIso(letterDate)),
          ourRefSeq,
          auditor,
          bodyFont,
          cdsRows: listCdsDebentureRows(master, holdings),
        });
        if (cdsModel) models.push(cdsModel);
      }
      if (group) {
        for (const product of institutionProducts) {
          if (product !== "combined" && product !== "account") {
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
              savingsAccounts,
              currentOrdinaryBalance,
              bodyFont,
            },
            product,
          );
          if (model) models.push(model);
        }
      }

      for (const model of models) {
        const party = model.product === "cds" ? "CDS" : group?.label ?? "letter";
        const base = `audit-${safeFilePart(party)}-${model.product}-${safeFilePart(model.ourRef)}`;
        for (const format of formats) {
          const buffer =
            format === "docx" ? await renderAuditLetterDocx(model) : await renderAuditLetterPdf(model);
          files.push({
            product: model.product,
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
        counterparty: group
          ? { id: group.id, label: group.label }
          : { id: "cds", label: "Central Depository Systems (Pvt) Ltd" },
        files,
      });
    } catch (err) {
      const status = err instanceof ItmsClientError ? 400 : 502;
      res.status(status).json({ error: errorMessage(err) });
    }
  });
}
