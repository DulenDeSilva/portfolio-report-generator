import type { Money } from "../../core/money.js";
import type { Holding, SectionKind } from "../../core/types.js";

export interface InvestmentPortfolioLine {
  fileNo: string;
  institution: string;
  type: string;
  amount: Money;
  interestRate?: number;
  period?: string;
  couponRate?: number;
  isin?: string;
  startDate?: Date;
  maturityDate?: Date;
}

export interface InvestmentPortfolioGroup {
  institution: string;
  rows: InvestmentPortfolioLine[];
}

export interface InvestmentPortfolioSection {
  kind: SectionKind;
  totalLabel: string;
  summaryLabel: string;
  groups: InvestmentPortfolioGroup[];
}

export interface InvestmentPortfolioReport {
  entity: string;
  asAtLabel: string;
  title: string;
  sheetName: string;
  sections: InvestmentPortfolioSection[];
  savings?: Money;
  loans?: Money;
}
