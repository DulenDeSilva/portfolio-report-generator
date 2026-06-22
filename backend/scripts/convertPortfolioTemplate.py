"""
Convert legacy Inv Portfolio master to the standard A-L template (with ISIN).

Source layout (legacy):
  A FILE, B INSTITUTION, C TYPE, D ACCOUNT/ISIN, E AMOUNT, F TOTAL,
  G ISIN, H INT RATE, I PERIOD, J COUPON, K START, L MATURITY

Target layout (standard with ISIN):
  A FILE, B INSTITUTION, C TYPE, D AMOUNT, E TOTAL, F INT RATE, G PERIOD,
  H COUPON, I START, J MATURITY, K COUPON MATURITY PERIOD, L ISIN
"""

from __future__ import annotations

import re
import sys
from copy import copy
from datetime import datetime
from pathlib import Path

import openpyxl
from openpyxl.styles import Alignment, Font

# Legacy column indices (1-based)
OLD = {
    "file_no": 1,
    "institution": 2,
    "type": 3,
    "account": 4,
    "amount": 5,
    "total": 6,
    "isin": 7,
    "int_rate": 8,
    "period": 9,
    "coupon_rate": 10,
    "start_date": 11,
    "maturity_date": 12,
}

# Standard column indices (1-based)
NEW = {
    "file_no": 1,
    "institution": 2,
    "type": 3,
    "amount": 4,
    "total": 5,
    "int_rate": 6,
    "period": 7,
    "coupon_rate": 8,
    "start_date": 9,
    "maturity_date": 10,
    "coupon_maturity_period": 11,
    "isin": 12,
}

HEADER_ROW_1 = 5
HEADER_ROW_2 = 6
DATA_START = 7

HEADERS_ROW1 = {
    NEW["file_no"]: "FILE",
    NEW["institution"]: "NAME OF",
    NEW["type"]: "TYPE OF",
    NEW["amount"]: "      AMOUNT",
    NEW["total"]: "TOTAL",
    NEW["int_rate"]: "INT.",
    NEW["period"]: " PERIOD",
    NEW["coupon_rate"]: "COUPON",
    NEW["start_date"]: "START ",
    NEW["maturity_date"]: " MATURITY",
    NEW["coupon_maturity_period"]: "COUPON MATURITY",
    NEW["isin"]: "ISIN No.",
}

HEADERS_ROW2 = {
    NEW["file_no"]: "NO.",
    NEW["institution"]: "INSTITUTION",
    NEW["type"]: "INVESTMENT",
    NEW["amount"]: "         (Rs)",
    NEW["total"]: "(Rs)",
    NEW["int_rate"]: "RATE (%)",
    NEW["period"]: "          ",
    NEW["coupon_rate"]: "RATE (%)",
    NEW["start_date"]: "DATE",
    NEW["maturity_date"]: "  DATE",
    NEW["coupon_maturity_period"]: "PERIOD",
    NEW["isin"]: "",
}

# Map legacy column index → standard template column index (for border/style copy).
STYLE_COL_MAP: list[tuple[int, int]] = [
    (1, 1),
    (2, 2),
    (3, 3),
    (5, 4),   # amount
    (6, 5),   # total
    (8, 6),   # int rate
    (9, 7),   # period
    (10, 8),  # coupon rate
    (11, 9),  # start date
    (12, 10), # maturity date
    (7, 12),  # isin
]

COLUMN_WIDTHS = {
    "A": 5.5,
    "B": 18,
    "C": 11,
    "D": 14,
    "E": 16,
    "F": 8,
    "G": 8,
    "H": 8,
    "I": 12.5,  # START DATE — needs room for DD/MM/YYYY
    "J": 12.5,  # MATURITY DATE
    "K": 14,
    "L": 12,
}


def copy_cell_visual(src_cell, dst_cell) -> None:
    dst_cell.border = copy(src_cell.border)
    dst_cell.alignment = copy(src_cell.alignment)
    if src_cell.font:
        dst_cell.font = copy(src_cell.font)


def copy_mapped_row_style(
    src_ws: openpyxl.worksheet.worksheet.Worksheet,
    src_row: int,
    dst_ws: openpyxl.worksheet.worksheet.Worksheet,
    dst_row: int,
) -> None:
    """Copy border/alignment from the original row — preserves institution/section lines."""
    for old_c, new_c in STYLE_COL_MAP:
        copy_cell_visual(src_ws.cell(src_row, old_c), dst_ws.cell(dst_row, new_c))
    # Coupon maturity period (new K): inherit from original start-date column styling.
    copy_cell_visual(src_ws.cell(src_row, 11), dst_ws.cell(dst_row, NEW["coupon_maturity_period"]))


def copy_header_styles(
    src_ws: openpyxl.worksheet.worksheet.Worksheet,
    dst_ws: openpyxl.worksheet.worksheet.Worksheet,
) -> None:
    for src_r, dst_r in ((HEADER_ROW_1, HEADER_ROW_1), (HEADER_ROW_2, HEADER_ROW_2)):
        for old_c, new_c in STYLE_COL_MAP:
            src_cell = src_ws.cell(src_r, old_c)
            dst_cell = dst_ws.cell(dst_r, new_c)
            copy_cell_visual(src_cell, dst_cell)
            dst_cell.font = Font(bold=True, size=src_cell.font.size if src_cell.font else 11)
        copy_cell_visual(src_ws.cell(src_r, 11), dst_ws.cell(dst_r, NEW["coupon_maturity_period"]))
        dst_ws.cell(dst_r, NEW["coupon_maturity_period"]).font = Font(bold=True)


def is_header_repeat(row_vals: list) -> bool:
    a = str(row_vals[OLD["file_no"] - 1] or "").strip().upper()
    b = str(row_vals[OLD["institution"] - 1] or "").strip().upper()
    return a in ("FILE", "NO", "NO.") or b in ("NAME OF", "INSTITUTION")


def is_section_total(label: str) -> bool:
    s = label.lower()
    return bool(
        re.search(r"total\s+fixed\s+deposits", s)
        or re.search(r"total\s+repos?", s)
        or re.search(r"total\s+debentures", s)
        or re.search(r"total\s+treasury\s+bond", s)
    )


def is_summary_row(label: str) -> bool:
    s = label.lower().strip()
    return bool(
        re.search(r"total\s+investments", s)
        or re.search(r"sub\s*total", s)
        or re.search(r"savings\s+a/c", s)
        or re.search(r"loans\s+to\s+members", s)
        or re.search(r"total\s+portfolio", s)
    )


def coupon_maturity_default(inv_type: str) -> str | None:
    t = (inv_type or "").strip().lower()
    if t in ("t/bond", "t.bond", "t bond"):
        return "Semi-annual"
    return None


def map_holding_row(src: openpyxl.worksheet.worksheet.Worksheet, src_row: int) -> dict:
    g = lambda col: src.cell(src_row, col).value
    inv_type = g(OLD["type"])
    return {
        NEW["file_no"]: g(OLD["file_no"]),
        NEW["institution"]: g(OLD["institution"]),
        NEW["type"]: inv_type,
        NEW["amount"]: g(OLD["amount"]),
        NEW["total"]: None,
        NEW["int_rate"]: g(OLD["int_rate"]),
        NEW["period"]: g(OLD["period"]),
        NEW["coupon_rate"]: g(OLD["coupon_rate"]),
        NEW["start_date"]: g(OLD["start_date"]),
        NEW["maturity_date"]: g(OLD["maturity_date"]),
        NEW["coupon_maturity_period"]: coupon_maturity_default(str(inv_type or "")),
        NEW["isin"]: g(OLD["isin"]) or None,
    }


def map_subtotal_row(src: openpyxl.worksheet.worksheet.Worksheet, src_row: int) -> dict:
    return {
        NEW["file_no"]: None,
        NEW["institution"]: None,
        NEW["type"]: None,
        NEW["amount"]: None,
        NEW["total"]: src.cell(src_row, OLD["total"]).value,
        NEW["int_rate"]: None,
        NEW["period"]: None,
        NEW["coupon_rate"]: None,
        NEW["start_date"]: None,
        NEW["maturity_date"]: None,
        NEW["coupon_maturity_period"]: None,
        NEW["isin"]: None,
    }


def map_label_row(
    src: openpyxl.worksheet.worksheet.Worksheet,
    src_row: int,
    *,
    file_no=None,
    institution=None,
    total_col: bool = True,
) -> dict:
    g = lambda col: src.cell(src_row, col).value
    a = file_no if file_no is not None else g(OLD["file_no"])
    b = institution if institution is not None else g(OLD["institution"])
    return {
        NEW["file_no"]: a,
        NEW["institution"]: b,
        NEW["type"]: g(OLD["type"]),
        NEW["amount"]: g(OLD["amount"]),
        NEW["total"]: g(OLD["total"]) if total_col else None,
        NEW["int_rate"]: g(OLD["int_rate"]),
        NEW["period"]: g(OLD["period"]),
        NEW["coupon_rate"]: g(OLD["coupon_rate"]),
        NEW["start_date"]: g(OLD["start_date"]),
        NEW["maturity_date"]: g(OLD["maturity_date"]),
        NEW["coupon_maturity_period"]: None,
        NEW["isin"]: g(OLD["isin"]),
    }


def normalize_coupon_rate(val):
    """Keep coupon as Excel fraction (0.12) so 0.00% format displays 12%."""
    if val is None or not isinstance(val, (int, float)):
        return val
    if abs(val) > 1:
        return val / 100.0
    return val


def write_row(ws: openpyxl.worksheet.worksheet.Worksheet, dst_row: int, values: dict) -> None:
    for col, val in values.items():
        if col == NEW["coupon_rate"]:
            val = normalize_coupon_rate(val)
        cell = ws.cell(dst_row, col, val)
        if isinstance(val, datetime):
            cell.number_format = "DD/MM/YYYY"
        elif isinstance(val, (int, float)) and col in (NEW["amount"], NEW["total"]):
            cell.number_format = "#,##0.00"
        elif isinstance(val, (int, float)) and col == NEW["int_rate"]:
            # Whole percent (e.g. 30 → 30%)
            cell.number_format = '0.00"%"'
        elif isinstance(val, (int, float)) and col == NEW["coupon_rate"]:
            # Fraction stored (0.12) → displays as 12.00%
            cell.number_format = "0.00%"


def apply_portfolio_layout(
    ws: openpyxl.worksheet.worksheet.Worksheet,
    src_fmt: openpyxl.worksheet.worksheet.Worksheet,
    last_row: int,
) -> None:
    """Title, column widths, header styling, and section/footer merges — not a per-row grid."""
    ws.merge_cells("A2:L2")
    ws.merge_cells("A3:L3")
    for ref in ("A2", "A3"):
        cell = ws[ref]
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.font = Font(bold=True, size=12 if ref == "A2" else 11)

    for col, w in COLUMN_WIDTHS.items():
        ws.column_dimensions[col].width = w

    copy_header_styles(src_fmt, ws)

    for r in range(DATA_START, last_row + 1):
        a = ws.cell(r, NEW["file_no"]).value
        b = ws.cell(r, NEW["institution"]).value
        a_str = str(a).strip() if a is not None else ""
        b_str = str(b).strip() if b is not None else ""

        if b_str and re.search(r"^total\s", b_str, re.I):
            ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=4)
            ws.cell(r, 2).alignment = Alignment(horizontal="center", vertical="center")
        elif a_str and re.search(r"sub\s*total|total\s+portfolio|loans\s+to\s+members", a_str, re.I):
            ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=4)
            ws.cell(r, 1).alignment = Alignment(horizontal="center", vertical="center")


def convert_sheet(
    src: openpyxl.worksheet.worksheet.Worksheet,
    src_fmt: openpyxl.worksheet.worksheet.Worksheet,
    dst: openpyxl.worksheet.worksheet.Worksheet,
) -> int:
    # Title block
    dst.cell(2, 1, src.cell(2, 1).value)
    dst.cell(3, 1, src.cell(3, 1).value)
    dst.cell(2, 1).font = Font(bold=True, size=12)
    dst.cell(3, 1).font = Font(bold=True, size=11)

    for col, text in HEADERS_ROW1.items():
        dst.cell(HEADER_ROW_1, col, text)
    for col, text in HEADERS_ROW2.items():
        dst.cell(HEADER_ROW_2, col, text)

    dst_row = DATA_START
    in_coupon_note = False
    row_pairs: list[tuple[int, int]] = []

    for src_row in range(DATA_START, src.max_row + 1):
        row_vals = [src.cell(src_row, c).value for c in range(1, 13)]
        if not any(v is not None and str(v).strip() != "" for v in row_vals):
            continue

        if is_header_repeat(row_vals):
            continue

        a = row_vals[OLD["file_no"] - 1]
        b = row_vals[OLD["institution"] - 1]
        c = row_vals[OLD["type"] - 1]
        e_amt = row_vals[OLD["amount"] - 1]
        f_tot = row_vals[OLD["total"] - 1]
        label = f"{a or ''} {b or ''}".replace("  ", " ").strip()

        type_str = str(c or "")
        wrote = False
        if re.search(r"coupon\s+rates?\s+will\s+be", type_str, re.I) or re.search(
            r"coupon\s+rates?\s+will\s+be", label, re.I
        ):
            in_coupon_note = True
            write_row(dst, dst_row, map_label_row(src, src_row, total_col=False))
            wrote = True
        elif in_coupon_note:
            if re.search(r"\d{1,2}/\d{1,2}/\d{4}\s+to\s+\d", type_str):
                write_row(dst, dst_row, map_label_row(src, src_row, total_col=False))
                wrote = True
            else:
                in_coupon_note = False

        if not wrote:
            if is_section_total(label) or is_summary_row(label) or is_summary_row(str(a or "")):
                write_row(dst, dst_row, map_label_row(src, src_row))
                wrote = True
            elif f_tot is not None and (a is None or str(a).strip() == "") and (c is None or str(c).strip() == ""):
                write_row(dst, dst_row, map_subtotal_row(src, src_row))
                wrote = True
            elif (
                a is not None
                and str(a).strip() != ""
                and c is not None
                and str(c).strip() != ""
                and isinstance(e_amt, (int, float))
            ):
                write_row(dst, dst_row, map_holding_row(src, src_row))
                wrote = True
            elif label or type_str:
                write_row(dst, dst_row, map_label_row(src, src_row, total_col=False))
                wrote = True

        if wrote:
            row_pairs.append((src_row, dst_row))
            dst_row += 1

    last_data_row = dst_row - 1
    for src_r, dst_r in row_pairs:
        copy_mapped_row_style(src_fmt, src_r, dst, dst_r)
    apply_portfolio_layout(dst, src_fmt, last_data_row)
    return dst_row - DATA_START


def convert_workbook(src_path: Path, dst_path: Path) -> None:
    src_wb = openpyxl.load_workbook(src_path, data_only=True)
    src_fmt_wb = openpyxl.load_workbook(src_path, data_only=False)
    if "Schedule - B" not in src_wb.sheetnames:
        raise SystemExit(f"No 'Schedule - B' sheet in {src_path}")
    src_ws = src_wb["Schedule - B"]
    src_fmt_ws = src_fmt_wb["Schedule - B"]

    dst_wb = openpyxl.Workbook()
    dst_ws = dst_wb.active
    dst_ws.title = "Schedule - B"

    rows_written = convert_sheet(src_ws, src_fmt_ws, dst_ws)
    dst_wb.save(dst_path)
    print(f"Converted {src_path.name} -> {dst_path.name}")
    print(f"  Data rows written: {rows_written}")
    print(f"  Saved to: {dst_path}")


def main() -> None:
    repo = Path(__file__).resolve().parents[2]
    samples = repo / "samples"
    src = samples / "Inv Portfolio 28.02.2026.xlsx"
    dst = samples / "Inv Portfolio 28.02.2026 - Standard Template (with ISIN).xlsx"
    if len(sys.argv) > 1:
        src = Path(sys.argv[1])
    if len(sys.argv) > 2:
        dst = Path(sys.argv[2])
    convert_workbook(src, dst)


if __name__ == "__main__":
    main()
