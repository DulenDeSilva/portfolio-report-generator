export type LetterProduct = "fd" | "repo" | "debenture" | "tbond" | "account" | "combined" | "cds";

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

/** HNB-style debenture confirmation block. */
export interface DebentureIssueBlock {
  id: string;
  title: string;
  quantityDisplay: string;
  rateDisplay: string;
  trustee: string;
}

export interface LetterAccountLine {
  accountType: string;
  accountNumber: string;
  amountDisplay: string;
}

/** One debenture row on the CDS confirmation letter. */
export interface CdsDebentureRow {
  issueYear: string;
  institute: string;
  couponRate: string;
  maturityDate: string;
  balance: string;
}

export interface LetterProductSection {
  product: "fd" | "repo" | "debenture" | "tbond" | "account" | "cds";
  title: string;
  lines: LetterInvestmentLine[];
  issues?: DebentureIssueBlock[];
  faceValueDisplay?: string;
  accounts?: LetterAccountLine[];
  cdsRows?: CdsDebentureRow[];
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
  bodyFont?: {
    style: "times" | "arial" | "calibri" | "cambria" | "georgia" | "courier";
    sizePt: 9 | 10 | 11 | 12 | 13 | 14;
  };
}

export interface LetterCounterpartySummary {
  id: string;
  label: string;
  fdCount: number;
  repoCount: number;
  debentureCount: number;
  tbondCount: number;
  hasAccounts: boolean;
  debentureIssues: Array<Pick<DebentureIssueBlock, "id" | "title" | "quantityDisplay" | "rateDisplay">>;
}

/** Fallback labels when the ITMS current-account record is missing. Details otherwise come from ITMS. */
export const DFCC_CURRENT_ORDINARY = {
  accountType: "Current - Ordinary",
  accountNumber: "101045423272",
};

/** Fallback labels when the ITMS savings-account record is missing. Details otherwise come from ITMS. */
export const DFCC_SAVINGS_ACCOUNT = {
  accountType: "Vardhana Xtreme Saver",
  accountNumber: "102081096535",
};

export const DFCC_BANK_LABEL = "DFCC Bank";

/** Fixed lines on the HNB-style debenture letter. */
export const DEBENTURE_HOLDER = {
  name: "The Ceylon Chamber of Commerce Account No. 02",
  careOf: "C/O    MSPS",
  cdsAccountNo: "MSB-000002602-LC-00",
  slipAccount: "The Ceylon Chamber of Commerce Account No 02 (MSB-2602-LC)",
};

/** Fixed recipient on the CDS confirmation letter. */
export const CDS_ADDRESSEE: LetterAddressee = {
  contactName: "",
  contactTitle: "",
  organization: "Central Depository Systems (Pvt) Ltd",
  addressLines: ["Ground Floor, M&M Center", "341/5, Kotte Road", "Rajagiriya"],
  salutation: "Sir / Madam",
};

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
