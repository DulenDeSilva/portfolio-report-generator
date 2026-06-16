import type { Money } from "../../core/money.js";
import type { InstitutionRow } from "../shared/byInstitution.js";

export interface ScheduleC6Params {
  scheduleLabel?: string;
  pageNumber?: number;
  asAtLabel?: string;
}

export interface ScheduleC6Report {
  entity: string;
  asAtLabel: string;
  title: string;
  scheduleLabel: string;
  pageNumber: number;
  /** Debenture amount per institution, ascending by amount. */
  rows: InstitutionRow[];
  grandTotal: Money;
}
