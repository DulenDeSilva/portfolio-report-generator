export type LetterProduct = "fd" | "repo" | "combined";

export interface LetterAddressee {
  contactName: string;
  contactTitle: string;
  organization: string;
  addressLines: string[];
  salutation: string;
}

export interface LetterAuditor {
  name: string;
  addressLines: string[];
}

export interface LetterInvestmentLine {
  investType: "FD" | "Repo";
  accountOrRef: string;
  depositDate: string;
  maturityDate: string;
  amountDisplay: string;
  rateDisplay: string;
}

export interface LetterProductSection {
  product: "fd" | "repo";
  title: string;
  lines: LetterInvestmentLine[];
}

export interface AuditLetterModel {
  letterDateLabel: string;
  asAtLabel: string;
  ourRef: string;
  addressee: LetterAddressee;
  auditor: LetterAuditor;
  mspsEmail: string;
  sections: LetterProductSection[];
  /** Product this file represents (combined stacks multiple sections). */
  product: LetterProduct;
}

export interface LetterCounterpartySummary {
  id: string;
  label: string;
  fdCount: number;
  repoCount: number;
}

export interface AuditLetterRequestInput {
  asAtDate: string;
  letterDate: string;
  ourRefYear: string;
  ourRefSeq: string;
  counterpartyId: string;
  addressee: LetterAddressee;
  auditor: LetterAuditor;
  products: LetterProduct[];
  formats: Array<"docx" | "pdf">;
}

export const DEFAULT_AUDITOR: LetterAuditor = {
  name: "KPMG",
  addressLines: [
    "32-A, Sir Mohamed Macan Markar Mawatha",
    "Colombo 03",
    "Sri Lanka",
  ],
};

export const MSPS_EMAIL = "msps@sltnet.lk";

export const MSPS_LETTERHEAD = {
  title: "The Mercantile Service Provident Society",
  trustees: "Trustees – The Ceylon Chamber of Commerce",
  addressLines: ["212, De Saram Place,", "Colombo 10."],
  phones: ["T: +94 (0)11 267 3760", "+94 (0)11 267 5437"],
  website: "www.msps.lk",
};
