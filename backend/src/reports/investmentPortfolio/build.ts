import type { Holding, MasterPortfolio, SectionKind } from "../../core/types.js";
import { calendarParts, monthName } from "../shared/dates.js";
import type {
  InvestmentPortfolioLine,
  InvestmentPortfolioReport,
  InvestmentPortfolioSection,
} from "./types.js";

const SECTIONS: { kind: SectionKind; totalLabel: string; summaryLabel: string }[] = [
  { kind: "FIXED_DEPOSITS", totalLabel: "Total Fixed Deposits", summaryLabel: "Fixed Deposits" },
  { kind: "REPOS", totalLabel: "Total Repo", summaryLabel: "Repo" },
  { kind: "TREASURY_BONDS", totalLabel: "Total Treasury Bond", summaryLabel: "Treasury Bonds" },
  { kind: "DEBENTURES", totalLabel: "Total Debentures", summaryLabel: "Debentures" },
];

/** Schedule B investment portfolio, in the same section order as the board workbook. */
export function buildInvestmentPortfolio(master: MasterPortfolio): InvestmentPortfolioReport {
  const sections = SECTIONS.map((def) => ({
    ...def,
    groups: groupByInstitution(
      master.holdings.filter((h) => h.section === def.kind).sort(compareInvestmentHoldings),
    ),
  })).filter((section) => section.groups.length > 0);

  return {
    entity: master.entity,
    asAtLabel: portfolioAsAtLabel(master),
    title: `Investment Portfolio - ${portfolioAsAtLabel(master)}`,
    sheetName: "Schedule - B",
    sections,
    savings: master.summary.savings,
    loans: master.summary.loans,
  };
}

function groupByInstitution(holdings: Holding[]): InvestmentPortfolioSection["groups"] {
  const groups: InvestmentPortfolioSection["groups"] = [];
  for (const holding of holdings) {
    const line = toLine(holding);
    const current = groups[groups.length - 1];
    if (current && current.institution === line.institution) {
      current.rows.push(line);
    } else {
      groups.push({ institution: line.institution, rows: [line] });
    }
  }
  return groups;
}

function toLine(holding: Holding): InvestmentPortfolioLine {
  return {
    fileNo: holding.fileNo,
    institution: holding.institution,
    type: holding.type,
    amount: holding.amount,
    interestRate: holding.interestRate,
    period: holding.period,
    couponRate: holding.couponRate,
    isin: holding.isin,
    startDate: holding.startDate,
    maturityDate: holding.maturityDate,
  };
}

/** Same order as the Investment Portfolio report: institution, file number, maturity. */
export function compareInvestmentHoldings(a: Holding, b: Holding): number {
  const institution = a.institution.localeCompare(b.institution, "en");
  if (institution !== 0) return institution;
  const fileA = Number(a.fileNo);
  const fileB = Number(b.fileNo);
  if (Number.isFinite(fileA) && Number.isFinite(fileB) && fileA !== fileB) return fileA - fileB;
  const file = a.fileNo.localeCompare(b.fileNo);
  if (file !== 0) return file;
  if (a.maturityDate && b.maturityDate) return a.maturityDate.getTime() - b.maturityDate.getTime();
  return 0;
}

function portfolioAsAtLabel(master: MasterPortfolio): string {
  if (!master.asAtDate) return master.asAtLabel;
  const parts = calendarParts(master.asAtDate);
  return `${ordinal(parts.day)} ${monthName(parts.month)} ${parts.year}`;
}

function ordinal(day: number): string {
  const teen = day % 100;
  if (teen >= 11 && teen <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}
