import type { MasterPortfolio } from "../core/types.js";
import type { ItmsPortfolioHoldings } from "../integrations/itmsClient.js";
import { formatLetterAmount, formatLetterDateLabel, yearFromIso } from "./format.js";
import {
  findInstitutionGroup,
  groupLetterInstitutions,
  holdingToLetterLine,
  sortHoldings,
  summarizeInstitutions,
  type CounterpartyHoldings,
} from "./groupHoldings.js";
import type {
  AuditLetterModel,
  LetterAddressee,
  LetterAuditor,
  LetterCounterpartySummary,
  LetterProduct,
  LetterProductSection,
} from "./types.js";
import { MSPS_EMAIL } from "./types.js";

export interface BuildLetterContext {
  asAtDate: string;
  letterDate: string;
  ourRefYear?: string;
  ourRefSeq: string;
  addressee: LetterAddressee;
  auditor: LetterAuditor;
  group: CounterpartyHoldings;
  trustees?: Record<string, string>;
}

type SectionProduct = "fd" | "repo" | "debenture" | "tbond";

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
      lines: sortHoldings(group.fds).map((h) => holdingToLetterLine(h, "FD", h.fileNo)),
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

export function buildAuditLetterModel(
  ctx: BuildLetterContext,
  product: LetterProduct,
): AuditLetterModel | null {
  const wanted: SectionProduct[] =
    product === "combined"
      ? ["fd", "repo", "debenture", "tbond"]
      : product === "fd"
        ? ["fd"]
        : product === "repo"
          ? ["repo"]
          : product === "debenture"
            ? ["debenture"]
            : ["tbond"];
  const sections = buildSections(ctx.group, wanted, ctx.trustees ?? {});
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
