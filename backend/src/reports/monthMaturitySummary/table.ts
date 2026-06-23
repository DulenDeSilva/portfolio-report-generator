import { formatWhole } from "../../core/money.js";
import type { Money } from "../../core/money.js";
import type { ScheduleC3Summary } from "../scheduleC3/types.js";
import { monthSummaryColumnHeader } from "./labels.js";

export function summaryAmountCell(amount: Money): string {
  return amount.isZero() ? "-" : formatWhole(amount);
}

export function buildSummaryPdfColumns(summary: ScheduleC3Summary, tableW: number) {
  const monthW = 88;
  const totalW = 90;
  const typeCount = summary.types.length;
  const typeW = typeCount > 0 ? Math.floor((tableW - monthW - totalW) / typeCount) : 0;
  const cols = [
    { key: "month", label: "Maturing in", w: monthW, align: "left" as const },
    ...summary.types.map((t) => ({
      key: t.type,
      label: monthSummaryColumnHeader(t.label),
      w: typeW,
      align: "right" as const,
    })),
    { key: "total", label: "Total Rs.", w: tableW - monthW - typeW * typeCount, align: "right" as const },
  ];
  return cols;
}

export function monthSummaryRowCells(
  summary: ScheduleC3Summary,
  monthName: string,
  byType: Record<string, Money>,
  total: Money,
): Record<string, string> {
  const cells: Record<string, string> = { month: monthName };
  for (const t of summary.types) {
    cells[t.type] = summaryAmountCell(byType[t.type]);
  }
  cells.total = formatWhole(total);
  return cells;
}
