import type { MasterPortfolio } from "../core/types.js";
import type { ItmsPortfolioHoldings, ItmsSavingsAccountBalance } from "../integrations/itmsClient.js";
import {
  formatAccountAmount,
  formatLetterAmount,
  formatLetterDateLabel,
  normalizePartyKey,
  yearFromIso,
} from "./format.js";
import {
  cdsDebentureRows,
  findInstitutionGroup,
  groupLetterInstitutions,
  holdingToLetterLine,
  sortHoldings,
  summarizeInstitutions,
  type CounterpartyHoldings,
} from "./groupHoldings.js";
import type {
  AuditLetterModel,
  CdsDebentureRow,
  LetterAddressee,
  LetterAuditor,
  LetterCounterpartySummary,
  LetterProduct,
  LetterProductSection,
} from "./types.js";
import {
  CDS_ADDRESSEE,
  DFCC_BANK_LABEL,
  DFCC_CURRENT_ORDINARY,
  DFCC_SAVINGS_ACCOUNT,
  MSPS_EMAIL,
} from "./types.js";

export interface BuildLetterContext {
  asAtDate: string;
  letterDate: string;
  ourRefYear?: string;
  ourRefSeq: string;
  addressee: LetterAddressee;
  auditor: LetterAuditor;
  group: CounterpartyHoldings;
  trustees?: Record<string, string>;
  savingsAccounts?: ItmsSavingsAccountBalance[];
  bodyFont?: AuditLetterModel["bodyFont"];
}

type SectionProduct = "fd" | "repo" | "debenture" | "tbond" | "account";

export function emptyDfccGroup(): CounterpartyHoldings {
  return {
    id: normalizePartyKey(DFCC_BANK_LABEL),
    label: DFCC_BANK_LABEL,
    fds: [],
    repos: [],
    debentures: [],
    tbonds: [],
    repoRefs: new Map(),
    debentureIssues: [],
    tbondFaceValue: 0,
  };
}

export function isDfccGroup(group: CounterpartyHoldings): boolean {
  return group.label === DFCC_BANK_LABEL || group.id === normalizePartyKey(DFCC_BANK_LABEL);
}

function accountNumberKey(value: string): string {
  return value.replace(/\s/g, "");
}

function isCurrentAccount(account: ItmsSavingsAccountBalance): boolean {
  return (
    accountNumberKey(account.accountNumber) === DFCC_CURRENT_ORDINARY.accountNumber ||
    /current/i.test(account.accountType)
  );
}

function isSavingsAccount(account: ItmsSavingsAccountBalance): boolean {
  if (isCurrentAccount(account)) return false;
  const number = accountNumberKey(account.accountNumber);
  return (
    number === DFCC_SAVINGS_ACCOUNT.accountNumber ||
    /sav|vardhana|xtreme/i.test(account.accountType)
  );
}

function accountLine(
  account: ItmsSavingsAccountBalance | undefined,
  fallback: { accountType: string; accountNumber: string },
): NonNullable<LetterProductSection["accounts"]>[number] {
  if (!account) {
    return { accountType: fallback.accountType, accountNumber: fallback.accountNumber, amountDisplay: "" };
  }
  return {
    accountType: account.accountType || fallback.accountType,
    accountNumber: account.accountNumber || fallback.accountNumber,
    amountDisplay: account.balanceRecorded ? formatAccountAmount(account.balance) : "",
  };
}

/** Current and savings rows for the DFCC account letter, taken from the ITMS account register. */
export function accountLetterLines(
  savingsAccounts: ItmsSavingsAccountBalance[],
): LetterProductSection["accounts"] {
  const current = savingsAccounts.find(isCurrentAccount);
  const savings =
    savingsAccounts.find(isSavingsAccount) ?? savingsAccounts.find((account) => !isCurrentAccount(account));
  return [accountLine(current, DFCC_CURRENT_ORDINARY), accountLine(savings, DFCC_SAVINGS_ACCOUNT)];
}

function buildSections(
  group: CounterpartyHoldings,
  products: SectionProduct[],
  trustees: Record<string, string>,
): LetterProductSection[] {
  const sections: LetterProductSection[] = [];
  if (products.includes("fd") && group.fds.length > 0) {
    sections.push({
      product: "fd",
      title: "Fixed Deposits",
      lines: sortHoldings(group.fds).map((h) =>
        holdingToLetterLine(h, "FD", h.accountOrIsin?.trim() ?? ""),
      ),
    });
  }
  if (products.includes("repo") && group.repos.length > 0) {
    sections.push({
      product: "repo",
      title: "Repos",
      lines: sortHoldings(group.repos).map((h) =>
        holdingToLetterLine(h, "Repo", group.repoRefs.get(h.sourceRow) || h.fileNo),
      ),
    });
  }
  if (products.includes("debenture") && group.debentureIssues.length > 0) {
    sections.push({
      product: "debenture",
      title: "Debentures",
      lines: [],
      issues: group.debentureIssues.map((issue) => ({
        ...issue,
        trustee: trustees[issue.id] ?? issue.trustee,
      })),
    });
  }
  if (products.includes("tbond") && group.tbondFaceValue > 0) {
    sections.push({
      product: "tbond",
      title: "Treasury Bonds",
      lines: [],
      faceValueDisplay: formatLetterAmount(group.tbondFaceValue),
    });
  }
  return sections;
}

export function buildOurRef(year: string, seq: string): string {
  const cleanYear = year.trim() || yearFromIso(new Date().toISOString().slice(0, 10));
  const cleanSeq = seq.trim();
  return `MSPS/${cleanYear}/${cleanSeq}`;
}

export function buildCdsLetterModel(
  ctx: Omit<BuildLetterContext, "group" | "addressee"> & { cdsRows: CdsDebentureRow[] },
): AuditLetterModel | null {
  if (ctx.cdsRows.length === 0) return null;
  const year = ctx.ourRefYear?.trim() || yearFromIso(ctx.letterDate);
  return {
    letterDateLabel: formatLetterDateLabel(ctx.letterDate),
    asAtLabel: formatLetterDateLabel(ctx.asAtDate),
    ourRef: buildOurRef(year, ctx.ourRefSeq),
    addressee: CDS_ADDRESSEE,
    auditor: ctx.auditor,
    mspsEmail: MSPS_EMAIL,
    sections: [
      {
        product: "cds",
        title: "",
        lines: [],
        cdsRows: ctx.cdsRows,
      },
    ],
    product: "cds",
    bodyFont: ctx.bodyFont,
  };
}

export function listCdsDebentureRows(
  master: MasterPortfolio,
  itmsHoldings: ItmsPortfolioHoldings,
): CdsDebentureRow[] {
  return cdsDebentureRows(master, itmsHoldings);
}

export function buildAuditLetterModel(
  ctx: BuildLetterContext,
  product: LetterProduct,
): AuditLetterModel | null {
  const sections =
    product === "account"
      ? isDfccGroup(ctx.group)
        ? [
            {
              product: "account" as const,
              title: "",
              lines: [],
              accounts: accountLetterLines(ctx.savingsAccounts ?? []),
            },
          ]
        : []
      : buildSections(
          ctx.group,
          product === "combined"
            ? ["fd", "repo", "debenture", "tbond"]
            : product === "fd"
              ? ["fd"]
              : product === "repo"
                ? ["repo"]
                : product === "debenture"
                  ? ["debenture"]
                  : ["tbond"],
          ctx.trustees ?? {},
        );
  if (sections.length === 0) return null;

  const year = ctx.ourRefYear?.trim() || yearFromIso(ctx.letterDate);
  return {
    letterDateLabel: formatLetterDateLabel(ctx.letterDate),
    asAtLabel: formatLetterDateLabel(ctx.asAtDate),
    ourRef: buildOurRef(year, ctx.ourRefSeq),
    addressee: ctx.addressee,
    auditor: ctx.auditor,
    mspsEmail: MSPS_EMAIL,
    sections,
    product,
    bodyFont: ctx.bodyFont,
  };
}

export function listInstitutionsForLetters(
  master: MasterPortfolio,
  itmsHoldings: ItmsPortfolioHoldings,
): LetterCounterpartySummary[] {
  return summarizeInstitutions(groupLetterInstitutions(master, itmsHoldings));
}

export function resolveInstitutionGroup(
  master: MasterPortfolio,
  itmsHoldings: ItmsPortfolioHoldings,
  institutionId: string,
): CounterpartyHoldings | undefined {
  return findInstitutionGroup(groupLetterInstitutions(master, itmsHoldings), institutionId);
}

export function availableProductsForGroup(group: CounterpartyHoldings): SectionProduct[] {
  const out: SectionProduct[] = [];
  if (group.fds.length > 0) out.push("fd");
  if (group.repos.length > 0) out.push("repo");
  if (group.debentures.length > 0) out.push("debenture");
  if (group.tbondFaceValue > 0) out.push("tbond");
  return out;
}
