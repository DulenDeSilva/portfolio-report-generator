import type { MasterPortfolio } from "../../core/types.js";
import { calendarParts } from "../shared/dates.js";
import { institutionName } from "../shared/institutions.js";
import { availableConfigurableTypes } from "./filter.js";
import type { ConfigurableTypeId } from "./types.js";
import { CONFIGURABLE_TYPE_LABELS } from "./types.js";

/** A counterparty or issuer as the options builder needs it. */
export interface NamedInstitution {
  short_name?: string | null;
  long_name?: string | null;
  company_name?: string | null;
  /** Issuer Master only: the rating, when it has one. */
  credit_rating?: string | null;
  rating_notch_rank?: number | string | null;
}

export interface ConfigurableInstitutionOption {
  /** Canonical report name; this is the value the institution filter takes. */
  name: string;
  /** True when the portfolio holds something with this institution. */
  hasHoldings: boolean;
  rating?: string;
}

export interface ConfigurableRatingOption {
  code: string;
  /** 1 is the highest rating. Lists are ordered by this. */
  notchRank?: number;
}

export interface ConfigurableOptions {
  types: Array<{ id: ConfigurableTypeId; label: string }>;
  institutions: ConfigurableInstitutionOption[];
  portfolios: string[];
  ratings: ConfigurableRatingOption[];
  /** Years that holdings mature or start in, for the year dropdown. */
  years: { maturity: number[]; start: number[] };
}

function nameOf(entry: NamedInstitution): string {
  return (entry.short_name || entry.company_name || entry.long_name || "").trim();
}

function distinctYears(dates: Array<Date | undefined>): number[] {
  const years = new Set<number>();
  for (const d of dates) if (d) years.add(calendarParts(d).year);
  return [...years].sort((a, b) => a - b);
}

/**
 * What the form offers. Institutions are every ITMS counterparty and issuer plus anything the
 * portfolio holds, merged by canonical name, so a bank with no holdings today can still be
 * picked. Repos appear only when there is a repo holding.
 */
export function buildConfigurableOptions(
  master: MasterPortfolio,
  counterparties: NamedInstitution[],
  issuers: NamedInstitution[],
  ratingsByInstitution: Map<string, string>,
): ConfigurableOptions {
  const institutions = new Map<string, ConfigurableInstitutionOption>();
  const add = (raw: string, hasHoldings: boolean) => {
    if (!raw) return;
    const name = institutionName(raw);
    if (!name) return;
    const existing = institutions.get(name);
    institutions.set(name, {
      name,
      hasHoldings: (existing?.hasHoldings ?? false) || hasHoldings,
      rating: ratingsByInstitution.get(name),
    });
  };

  for (const c of counterparties) add(nameOf(c), false);
  for (const i of issuers) add(nameOf(i), false);
  for (const h of master.holdings) add(h.institution, true);

  const ratingRanks = new Map<string, number | undefined>();
  for (const issuer of issuers) {
    const code = issuer.credit_rating?.trim();
    if (!code) continue;
    const rank = Number(issuer.rating_notch_rank);
    if (!ratingRanks.has(code) || ratingRanks.get(code) === undefined) {
      ratingRanks.set(code, Number.isFinite(rank) && issuer.rating_notch_rank != null ? rank : undefined);
    }
  }
  for (const code of ratingsByInstitution.values()) if (!ratingRanks.has(code)) ratingRanks.set(code, undefined);

  const portfolios = [
    ...new Set(master.holdings.map((h) => h.portfolio).filter((p): p is string => !!p)),
  ].sort((a, b) => a.localeCompare(b, "en"));

  return {
    types: availableConfigurableTypes(master).map((id) => ({
      id,
      label: CONFIGURABLE_TYPE_LABELS[id],
    })),
    institutions: [...institutions.values()].sort((a, b) => a.name.localeCompare(b.name, "en")),
    portfolios,
    ratings: [...ratingRanks.entries()]
      .map(([code, notchRank]) => ({ code, notchRank }))
      .sort(
        (a, b) =>
          (a.notchRank ?? Number.MAX_SAFE_INTEGER) - (b.notchRank ?? Number.MAX_SAFE_INTEGER) ||
          a.code.localeCompare(b.code, "en"),
      ),
    years: {
      maturity: distinctYears(master.holdings.map((h) => h.maturityDate)),
      start: distinctYears(master.holdings.map((h) => h.startDate)),
    },
  };
}
