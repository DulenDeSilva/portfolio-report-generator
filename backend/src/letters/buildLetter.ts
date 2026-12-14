import type { ItmsPortfolioHoldings } from "../integrations/itmsClient.js";
import type { ItmsCounterparty } from "../integrations/itmsCounterpartyLookup.js";
import { formatLetterDateLabel, yearFromIso } from "./format.js";
import {
  fdToLetterLine,
  findCounterpartyGroup,
  groupLetterCounterparties,
  repoToLetterLine,
  sortFdRows,
  sortRepoRows,
  summarizeCounterparties,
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
}

function buildSections(group: CounterpartyHoldings, products: Array<"fd" | "repo">): LetterProductSection[] {
  const sections: LetterProductSection[] = [];
  if (products.includes("fd") && group.fds.length > 0) {
    sections.push({
      product: "fd",
      title: "Fixed Deposits",
      lines: sortFdRows(group.fds).map(fdToLetterLine),
    });
  }
  if (products.includes("repo") && group.repos.length > 0) {
    sections.push({
      product: "repo",
      title: "Repos",
      lines: sortRepoRows(group.repos).map(repoToLetterLine),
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
  const wanted: Array<"fd" | "repo"> =
    product === "combined" ? ["fd", "repo"] : product === "fd" ? ["fd"] : ["repo"];
  const sections = buildSections(ctx.group, wanted);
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

export function listCounterpartiesForLetters(
  holdings: ItmsPortfolioHoldings,
  catalog: ItmsCounterparty[],
): LetterCounterpartySummary[] {
  return summarizeCounterparties(groupLetterCounterparties(holdings, catalog));
}

export function resolveCounterpartyGroup(
  holdings: ItmsPortfolioHoldings,
  catalog: ItmsCounterparty[],
  counterpartyId: string,
): CounterpartyHoldings | undefined {
  return findCounterpartyGroup(groupLetterCounterparties(holdings, catalog), counterpartyId);
}

export function availableProductsForGroup(group: CounterpartyHoldings): Array<"fd" | "repo"> {
  const out: Array<"fd" | "repo"> = [];
  if (group.fds.length > 0) out.push("fd");
  if (group.repos.length > 0) out.push("repo");
  return out;
}
