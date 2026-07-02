"""
Convert Inv Portfolio masters to the standard A-L template (with ISIN).

Supports multiple source layouts (auto-detected from the header band):
  - legacy_with_account — D=Account/ISIN, E=Amount, F=Total, G=ISIN, …
  - standard            — already matches target (D=Amount, E=Total, L=ISIN, …)
  - detected            — other column positions found by header scan

Target layout (always):
  A FILE, B INSTITUTION, C TYPE, D AMOUNT, E TOTAL, F INT RATE, G PERIOD,
  H COUPON, I START, J MATURITY, K COUPON MATURITY PERIOD, L ISIN
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from copy import copy
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Callable

import openpyxl
from openpyxl.styles import Alignment, Border, Font, Side

MAX_SCAN_COL = 30
MAX_SCAN_ROW = 40

# Standard (target) column indices — 1-based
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

COLUMN_WIDTHS = {
    "A": 5.5,
    "B": 18,
    "C": 11,
    "D": 14,
    "E": 16,
    "F": 8,
    "G": 8,
    "H": 8,
    "I": 12.5,
    "J": 12.5,
    "K": 14,
    "L": 12,
}

# Match grid-v3 template typography and grid lines.
TABLE_FIRST_ROW = 5
TABLE_HEADER_LAST_ROW = 6
TABLE_FIRST_COL = 1
TABLE_LAST_COL = 12
TABLE_FONT = "Calibri"
THIN_SIDE = Side(style="thin", color="FF000000")
MEDIUM_SIDE = Side(style="medium", color="FF000000")
HEADER_FONT = Font(name=TABLE_FONT, bold=True, size=8)
DATA_FONT = Font(name=TABLE_FONT, size=10)
TITLE_FONT_MAIN = Font(name=TABLE_FONT, bold=True, size=12)
TITLE_FONT_SUB = Font(name=TABLE_FONT, bold=True, size=11)

STYLE_REFERENCE_PATH = (
    Path(__file__).resolve().parents[2]
    / "samples"
    / "Inv Portfolio 28.02.2026 - Standard Template (with ISIN) - grid-v3.xlsx"
)

LEGACY_WITH_ACCOUNT = {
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
    "coupon_maturity_period": None,
}

SCHEDULE_SHEET_NAMES = (
    "schedule - b",
    "schedule-b",
    "schedule b",
    "sch b",
    "investment portfolio",
)


@dataclass(frozen=True)
class SourceLayout:
    """Detected source column map (1-based indices)."""

    name: str
    file_no: int
    institution: int
    type: int
    amount: int
    total: int
    int_rate: int
    period: int
    coupon_rate: int
    start_date: int
    maturity_date: int
    isin: int | None
    account: int | None
    coupon_maturity_period: int | None
    header_row_1: int
    header_row_2: int
    data_start: int
    detected: bool

    def col(self, key: str) -> int | None:
        return getattr(self, key, None)

    def style_col_map(self) -> list[tuple[int, int]]:
        """Map source column index → standard template column for border copy."""
        fields = (
            "file_no",
            "institution",
            "type",
            "amount",
            "total",
            "int_rate",
            "period",
            "coupon_rate",
            "start_date",
            "maturity_date",
            "coupon_maturity_period",
            "isin",
        )
        pairs: list[tuple[int, int]] = []
        for key in fields:
            src_c = self.col(key)
            dst_c = NEW.get(key)
            if src_c is not None and dst_c is not None:
                pairs.append((src_c, dst_c))
        return pairs


def _norm_header(text: object) -> str:
    return str(text or "").upper().replace("\n", " ").replace("  ", " ").strip()


def _build_header_band(ws: openpyxl.worksheet.worksheet.Worksheet, row: int) -> list[str]:
    band = [""] * (MAX_SCAN_COL + 1)
    for rr in (row, row + 1):
        if rr > ws.max_row:
            continue
        for c in range(1, MAX_SCAN_COL + 1):
            t = _norm_header(ws.cell(rr, c).value)
            if t:
                band[c] = f"{band[c]} {t}".strip() if band[c] else t
    return band


def _find_col(band: list[str], pred: Callable[[str], bool], fallback: int) -> int:
    for c in range(1, len(band)):
        if band[c] and pred(band[c]):
            return c
    return fallback


def detect_source_layout(ws: openpyxl.worksheet.worksheet.Worksheet) -> SourceLayout:
    """
    Locate the header band and map logical fields — mirrors backend detectColumns().
    Falls back to legacy_with_account when no header band is found.
    """
    for r in range(1, min(ws.max_row, MAX_SCAN_ROW) + 1):
        band = _build_header_band(ws, r)
        has_institution = any("INSTITUTION" in t or "NAME OF" in t for t in band if t)
        has_anchor = any(
            "AMOUNT" in t or "MATURITY" in t or re.search(r"\bTYPE\b", t) for t in band if t
        )
        if not has_institution or not has_anchor:
            continue

        # Header band must start on this row (avoids matching when row r is blank
        # but row r+1 already contains FILE / NAME OF).
        row_a = _norm_header(ws.cell(r, 1).value)
        if row_a not in ("FILE", "NO", "NO."):
            continue

        account_col = _find_col(band, lambda t: "ACCOUNT" in t, 0)
        amount_col = _find_col(band, lambda t: "AMOUNT" in t, LEGACY_WITH_ACCOUNT["amount"])
        total_col = _find_col(
            band,
            lambda t: re.search(r"\bTOTAL\b", t) is not None and "AMOUNT" not in t,
            LEGACY_WITH_ACCOUNT["total"],
        )
        isin_col = _find_col(
            band,
            lambda t: "ISIN" in t and "ACCOUNT" not in t,
            LEGACY_WITH_ACCOUNT["isin"],
        )
        coupon_maturity_col = _find_col(
            band,
            lambda t: "COUPON" in t and "MATURITY" in t,
            0,
        )

        header_row_2 = r + 1 if any("(RS)" in t or "INSTITUTION" in t for t in band if t) else r
        header_row_1 = r if header_row_2 > r else max(1, r - 1)
        data_start = header_row_2 + 1

        if account_col and amount_col > account_col:
            layout_name = "legacy_with_account"
        elif amount_col == NEW["amount"] and total_col == NEW["total"]:
            layout_name = "standard"
        else:
            layout_name = "detected"

        return SourceLayout(
            name=layout_name,
            file_no=_find_col(band, lambda t: "FILE" in t, LEGACY_WITH_ACCOUNT["file_no"]),
            institution=_find_col(
                band,
                lambda t: "INSTITUTION" in t or "NAME OF" in t,
                LEGACY_WITH_ACCOUNT["institution"],
            ),
            type=_find_col(
                band,
                lambda t: re.search(r"\bTYPE\b", t) is not None or "INVESTMENT" in t,
                LEGACY_WITH_ACCOUNT["type"],
            ),
            amount=amount_col,
            total=total_col,
            isin=isin_col or None,
            int_rate=_find_col(
                band,
                lambda t: "INT" in t and "RATE" in t,
                LEGACY_WITH_ACCOUNT["int_rate"],
            ),
            period=_find_col(
                band,
                lambda t: "PERIOD" in t and "COUPON" not in t,
                LEGACY_WITH_ACCOUNT["period"],
            ),
            coupon_rate=_find_col(
                band,
                lambda t: "COUPON" in t and "MATURITY" not in t,
                LEGACY_WITH_ACCOUNT["coupon_rate"],
            ),
            start_date=_find_col(band, lambda t: "START" in t, LEGACY_WITH_ACCOUNT["start_date"]),
            maturity_date=_find_col(
                band,
                lambda t: "MATURITY" in t and "COUPON" not in t,
                LEGACY_WITH_ACCOUNT["maturity_date"],
            ),
            account=account_col or None,
            coupon_maturity_period=coupon_maturity_col or None,
            header_row_1=header_row_1,
            header_row_2=header_row_2,
            data_start=data_start,
            detected=True,
        )

    return SourceLayout(
        name="legacy_with_account",
        file_no=LEGACY_WITH_ACCOUNT["file_no"],
        institution=LEGACY_WITH_ACCOUNT["institution"],
        type=LEGACY_WITH_ACCOUNT["type"],
        amount=LEGACY_WITH_ACCOUNT["amount"],
        total=LEGACY_WITH_ACCOUNT["total"],
        isin=LEGACY_WITH_ACCOUNT["isin"],
        int_rate=LEGACY_WITH_ACCOUNT["int_rate"],
        period=LEGACY_WITH_ACCOUNT["period"],
        coupon_rate=LEGACY_WITH_ACCOUNT["coupon_rate"],
        start_date=LEGACY_WITH_ACCOUNT["start_date"],
        maturity_date=LEGACY_WITH_ACCOUNT["maturity_date"],
        account=LEGACY_WITH_ACCOUNT["account"],
        coupon_maturity_period=None,
        header_row_1=5,
        header_row_2=6,
        data_start=7,
        detected=False,
    )


def find_schedule_sheet(wb: openpyxl.Workbook) -> str:
    for name in wb.sheetnames:
        if name.strip().lower() in SCHEDULE_SHEET_NAMES:
            return name
    for name in wb.sheetnames:
        norm = name.strip().lower()
        if "schedule" in norm and " b" in norm:
            return name
    raise SystemExit(
        f"No Schedule - B sheet found. Sheets: {', '.join(wb.sheetnames) or '(none)'}",
    )


def table_cell_border(row: int, col: int, last_row: int) -> Border:
    """Outer frame + header separator only (used when no style reference is available)."""
    return Border(
        left=MEDIUM_SIDE if col == TABLE_FIRST_COL else THIN_SIDE,
        right=MEDIUM_SIDE if col == TABLE_LAST_COL else THIN_SIDE,
        top=MEDIUM_SIDE if row == TABLE_FIRST_ROW else THIN_SIDE,
        bottom=MEDIUM_SIDE if row in (TABLE_HEADER_LAST_ROW, last_row) else THIN_SIDE,
    )


def _load_border_templates() -> dict[str, list[Border]] | None:
    if not STYLE_REFERENCE_PATH.exists():
        return None
    wb = openpyxl.load_workbook(STYLE_REFERENCE_PATH, data_only=False)
    ws = wb["Schedule - B"]
    return {
        "header_1": [copy(ws.cell(5, c).border) for c in range(1, 13)],
        "header_2": [copy(ws.cell(6, c).border) for c in range(1, 13)],
        "holding": [copy(ws.cell(7, c).border) for c in range(1, 13)],
        "last_holding": [copy(ws.cell(9, c).border) for c in range(1, 13)],
        "inst_subtotal": [copy(ws.cell(10, c).border) for c in range(1, 13)],
        "section_total": [copy(ws.cell(124, c).border) for c in range(1, 13)],
        "footer_summary": [copy(ws.cell(125, c).border) for c in range(1, 13)],
        "footer_savings": [copy(ws.cell(126, c).border) for c in range(1, 13)],
        "footer_subtotal": [copy(ws.cell(127, c).border) for c in range(1, 13)],
        "footer_loans": [copy(ws.cell(128, c).border) for c in range(1, 13)],
        "footer_portfolio": [copy(ws.cell(129, c).border) for c in range(1, 13)],
        "footer_note": [copy(ws.cell(130, c).border) for c in range(1, 13)],
        "coupon_line": [copy(ws.cell(131, c).border) for c in range(1, 13)],
    }


def is_embedded_report_row(label: str, type_str: str, row_vals: list) -> bool:
    """Skip blocks pasted from other reports (portfolio %, page footers, etc.)."""
    blob = " ".join(
        str(v) for v in [label, type_str, *row_vals] if v is not None and str(v).strip()
    ).lower()
    if "portfolio summary" in blob:
        return True
    if "% of total portfolio" in blob:
        return True
    if re.search(r"page\s*-\s*\d", blob):
        return True
    if "investments to be matured" in blob:
        return True
    if "maturity date wise" in blob:
        return True
    if "type of investment" in blob and "%" in blob:
        return True
    return False


def _row_label(ws: openpyxl.worksheet.worksheet.Worksheet, row: int) -> tuple[str, str, str]:
    a = str(ws.cell(row, NEW["file_no"]).value or "").strip()
    b = str(ws.cell(row, NEW["institution"]).value or "").strip()
    c = str(ws.cell(row, NEW["type"]).value or "").strip()
    return a, b, c


def _classify_data_row(
    ws: openpyxl.worksheet.worksheet.Worksheet,
    row: int,
    last_row: int,
) -> str:
    if is_institution_subtotal_row(ws, row):
        return "inst_subtotal"

    a, b, c = _row_label(ws, row)
    label = f"{a} {b}".strip()

    if is_section_total(label) or is_section_total(b):
        return "section_total"
    if re.search(r"total\s+investments", label, re.I):
        return "footer_summary"
    if re.search(r"savings\s+a/c", label, re.I):
        return "footer_savings"
    if re.search(r"sub\s*total", a, re.I):
        return "footer_subtotal"
    if re.search(r"loans\s+to\s+members", a, re.I):
        return "footer_loans"
    if re.search(r"total\s+portfolio", a, re.I):
        return "footer_portfolio"
    if re.search(r"note\s*:-", label, re.I) or re.search(r"note\s*:-", c, re.I):
        return "footer_note"
    if re.search(r"coupon\s+rates?\s+will\s+be", c, re.I):
        return "footer_note"
    if re.search(r"\d{1,2}/\d{1,2}/\d{4}\s+to\s+\d", c):
        return "coupon_line"

    if row < last_row and is_institution_subtotal_row(ws, row + 1):
        return "last_holding"
    if ws.cell(row, NEW["file_no"]).value and ws.cell(row, NEW["type"]).value:
        return "holding"
    return "holding"


def _apply_outer_frame(ws: openpyxl.worksheet.worksheet.Worksheet, last_row: int) -> None:
    for row in range(TABLE_FIRST_ROW, last_row + 1):
        for col in range(TABLE_FIRST_COL, TABLE_LAST_COL + 1):
            cell = ws.cell(row, col)
            b = cell.border
            cell.border = Border(
                left=MEDIUM_SIDE if col == TABLE_FIRST_COL else b.left,
                right=MEDIUM_SIDE if col == TABLE_LAST_COL else b.right,
                top=MEDIUM_SIDE if row == TABLE_FIRST_ROW else b.top,
                bottom=MEDIUM_SIDE if row == last_row else b.bottom,
            )
    for col in range(TABLE_FIRST_COL, TABLE_LAST_COL + 1):
        cell = ws.cell(TABLE_HEADER_LAST_ROW, col)
        b = cell.border
        cell.border = Border(left=b.left, right=b.right, top=b.top, bottom=MEDIUM_SIDE)


def apply_reference_borders(
    ws: openpyxl.worksheet.worksheet.Worksheet,
    last_row: int,
) -> None:
    templates = _load_border_templates()
    if templates is None:
        for row in range(TABLE_FIRST_ROW, last_row + 1):
            for col in range(TABLE_FIRST_COL, TABLE_LAST_COL + 1):
                ws.cell(row, col).border = table_cell_border(row, col, last_row)
        return

    for col in range(1, 13):
        ws.cell(5, col).border = copy(templates["header_1"][col - 1])
        ws.cell(6, col).border = copy(templates["header_2"][col - 1])

    for row in range(7, last_row + 1):
        kind = _classify_data_row(ws, row, last_row)
        tpl = templates[kind]
        for col in range(1, 13):
            ws.cell(row, col).border = copy(tpl[col - 1])

    _apply_outer_frame(ws, last_row)


def apply_standard_fonts(
    ws: openpyxl.worksheet.worksheet.Worksheet,
    last_row: int,
) -> None:
    if last_row < TABLE_HEADER_LAST_ROW:
        return

    for row in range(TABLE_FIRST_ROW, last_row + 1):
        ws.row_dimensions[row].height = 27 if row <= TABLE_HEADER_LAST_ROW else 15
        is_header = row <= TABLE_HEADER_LAST_ROW
        for col in range(TABLE_FIRST_COL, TABLE_LAST_COL + 1):
            cell = ws.cell(row, col)
            if is_header:
                cell.font = HEADER_FONT
                cell.alignment = header_column_alignment(col)
            else:
                cell.font = DATA_FONT
                cell.alignment = data_column_alignment(col)

        if not is_header and is_institution_subtotal_row(ws, row):
            ws.cell(row, NEW["total"]).font = Font(name=TABLE_FONT, size=10, bold=True)


def data_column_alignment(col: int) -> Alignment:
    if col in (NEW["amount"], NEW["total"]):
        return Alignment(horizontal="right", vertical="center")
    return Alignment(horizontal="center", vertical="center")


def header_column_alignment(col: int) -> Alignment:
    wrap = col == NEW["coupon_maturity_period"]
    return Alignment(horizontal="center", vertical="center", wrap_text=wrap)


def is_institution_subtotal_row(ws: openpyxl.worksheet.worksheet.Worksheet, row: int) -> bool:
    total = ws.cell(row, NEW["total"]).value
    if not isinstance(total, (int, float)):
        return False
    for col in (NEW["file_no"], NEW["institution"], NEW["type"], NEW["amount"]):
        val = ws.cell(row, col).value
        if val is not None and str(val).strip():
            return False
    return True


def apply_standard_table_style(
    ws: openpyxl.worksheet.worksheet.Worksheet,
    last_row: int,
) -> None:
    apply_reference_borders(ws, last_row)
    apply_standard_fonts(ws, last_row)


def write_standard_headers(dst_ws: openpyxl.worksheet.worksheet.Worksheet) -> None:
    """Write the fixed A–L header band (rows 5–6)."""
    for col, text in HEADERS_ROW1.items():
        dst_ws.cell(5, col, text)
    for col, text in HEADERS_ROW2.items():
        dst_ws.cell(6, col, text)


def extract_title_lines(
    src: openpyxl.worksheet.worksheet.Worksheet,
    header_row_1: int,
) -> tuple[object | None, object | None]:
    """Collect title lines above the header band (entity name, as-at label)."""
    lines: list[object] = []
    for r in range(1, header_row_1):
        val = src.cell(r, 1).value
        if val is None or not str(val).strip():
            continue
        text = str(val).strip()
        if re.match(r"schedule\s*[-–]?\s*[a-z]\s*$", text, re.I):
            continue
        lines.append(val)
    if not lines:
        return src.cell(2, 1).value, src.cell(3, 1).value
    entity_line: object | None = None
    as_at_line: object | None = None
    for val in lines:
        text = str(val)
        if entity_line is None and re.search(r"society|provident", text, re.I):
            entity_line = val
        elif as_at_line is None and (
            re.search(r"investment\s+portfolio", text, re.I)
            or re.search(r"\b\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+\s+\d{4}\b", text)
            or re.search(r"\b\d{1,2}[.\-/]\d{1,2}[.\-/]\d{4}\b", text)
        ):
            as_at_line = val
    if entity_line is None and lines:
        entity_line = lines[0]
    if as_at_line is None and len(lines) >= 2:
        as_at_line = lines[1] if lines[1] is not entity_line else (lines[2] if len(lines) > 2 else None)
    return entity_line, as_at_line


def is_header_repeat(row_vals: list, layout: SourceLayout) -> bool:
    a = str(row_vals[layout.file_no - 1] or "").strip().upper()
    b = str(row_vals[layout.institution - 1] or "").strip().upper()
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


def _cell(ws: openpyxl.worksheet.worksheet.Worksheet, row: int, col: int | None):
    if col is None:
        return None
    return ws.cell(row, col).value


def map_holding_row(
    src: openpyxl.worksheet.worksheet.Worksheet,
    src_row: int,
    layout: SourceLayout,
) -> dict:
    inv_type = _cell(src, src_row, layout.type)
    isin_val = _cell(src, src_row, layout.isin)
    if not isin_val and layout.account and layout.account != layout.amount:
        isin_val = _cell(src, src_row, layout.account)
    coupon_mat = _cell(src, src_row, layout.coupon_maturity_period)
    if coupon_mat is None:
        coupon_mat = coupon_maturity_default(str(inv_type or ""))
    return {
        NEW["file_no"]: _cell(src, src_row, layout.file_no),
        NEW["institution"]: _cell(src, src_row, layout.institution),
        NEW["type"]: inv_type,
        NEW["amount"]: _cell(src, src_row, layout.amount),
        NEW["total"]: None,
        NEW["int_rate"]: _cell(src, src_row, layout.int_rate),
        NEW["period"]: _cell(src, src_row, layout.period),
        NEW["coupon_rate"]: _cell(src, src_row, layout.coupon_rate),
        NEW["start_date"]: _cell(src, src_row, layout.start_date),
        NEW["maturity_date"]: _cell(src, src_row, layout.maturity_date),
        NEW["coupon_maturity_period"]: coupon_mat,
        NEW["isin"]: isin_val or None,
    }


def _subtotal_value(
    src: openpyxl.worksheet.worksheet.Worksheet,
    src_row: int,
    layout: SourceLayout,
) -> object | None:
    """Pick institution subtotal; colour masters may duplicate block vs running totals in E/F."""
    block_col = layout.amount + 1
    block_val = _cell(src, src_row, block_col)
    total_val = _cell(src, src_row, layout.total)
    if isinstance(block_val, (int, float)) and isinstance(total_val, (int, float)):
        if abs(total_val - block_val) > 0.01 and total_val > block_val:
            return block_val
        return block_val
    if isinstance(total_val, (int, float)):
        return total_val
    return block_val


def map_subtotal_row(
    src: openpyxl.worksheet.worksheet.Worksheet,
    src_row: int,
    layout: SourceLayout,
) -> dict:
    return {
        NEW["file_no"]: None,
        NEW["institution"]: None,
        NEW["type"]: None,
        NEW["amount"]: None,
        NEW["total"]: _subtotal_value(src, src_row, layout),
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
    layout: SourceLayout,
    *,
    file_no=None,
    institution=None,
    total_col: bool = True,
) -> dict:
    a = file_no if file_no is not None else _cell(src, src_row, layout.file_no)
    b = institution if institution is not None else _cell(src, src_row, layout.institution)
    return {
        NEW["file_no"]: a,
        NEW["institution"]: b,
        NEW["type"]: _cell(src, src_row, layout.type),
        NEW["amount"]: _cell(src, src_row, layout.amount),
        NEW["total"]: _cell(src, src_row, layout.total) if total_col else None,
        NEW["int_rate"]: _cell(src, src_row, layout.int_rate),
        NEW["period"]: _cell(src, src_row, layout.period),
        NEW["coupon_rate"]: _cell(src, src_row, layout.coupon_rate),
        NEW["start_date"]: _cell(src, src_row, layout.start_date),
        NEW["maturity_date"]: _cell(src, src_row, layout.maturity_date),
        NEW["coupon_maturity_period"]: None,
        NEW["isin"]: _cell(src, src_row, layout.isin),
    }


def normalize_coupon_rate(val):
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
        elif isinstance(val, (int, float)) and col in (NEW["int_rate"], NEW["coupon_rate"]):
            cell.number_format = "0.00"


def _is_holding_row(ws: openpyxl.worksheet.worksheet.Worksheet, row: int) -> bool:
    a = ws.cell(row, NEW["file_no"]).value
    c = ws.cell(row, NEW["type"]).value
    amt = ws.cell(row, NEW["amount"]).value
    return (
        a is not None
        and str(a).strip() != ""
        and c is not None
        and str(c).strip() != ""
        and isinstance(amt, (int, float))
    )


def align_section_declared_totals(
    ws: openpyxl.worksheet.worksheet.Worksheet,
    *,
    first_data_row: int = 7,
) -> None:
    """
    Set each section total to the sum of its holdings and ripple footer totals.
    Colour masters sometimes declare section totals that include inflated subtotals.
    """
    section_totals: list[float] = []
    block_sum = 0.0
    last_row = ws.max_row

    for row in range(first_data_row, last_row + 1):
        a, b, c = _row_label(ws, row)
        label = f"{a} {b}".strip()
        b_only = str(ws.cell(row, NEW["institution"]).value or "")

        if is_section_total(label) or is_section_total(b_only):
            declared = ws.cell(row, NEW["total"]).value
            if not isinstance(declared, (int, float)):
                declared = ws.cell(row, NEW["amount"]).value
            if abs(block_sum - (declared or 0)) > 0.01:
                ws.cell(row, NEW["total"]).value = block_sum
                ws.cell(row, NEW["amount"]).value = None
            section_totals.append(block_sum)
            block_sum = 0.0
            continue

        if _is_holding_row(ws, row):
            block_sum += float(ws.cell(row, NEW["amount"]).value)
            continue

        if (
            ws.cell(row, NEW["total"]).value is not None
            and (ws.cell(row, NEW["file_no"]).value in (None, ""))
            and (ws.cell(row, NEW["type"]).value in (None, ""))
        ):
            pending: list[float] = []
            scan = row - 1
            while scan >= first_data_row:
                if _is_holding_row(ws, scan):
                    pending.append(float(ws.cell(scan, NEW["amount"]).value))
                    scan -= 1
                    continue
                break
            if pending:
                computed = sum(pending)
                declared = ws.cell(row, NEW["total"]).value
                if isinstance(declared, (int, float)) and abs(declared - computed) > 0.01:
                    ws.cell(row, NEW["total"]).value = computed

    if not section_totals:
        return

    total_investments = sum(section_totals)
    savings = 0.0
    loans = 0.0

    for row in range(first_data_row, last_row + 1):
        a, b, _ = _row_label(ws, row)
        label = f"{a} {b}".strip()
        if re.search(r"total\s+investments", label, re.I):
            ws.cell(row, NEW["total"]).value = total_investments
            ws.cell(row, NEW["amount"]).value = None
        elif re.search(r"savings\s+a/c", label, re.I):
            val = ws.cell(row, NEW["total"]).value
            if isinstance(val, (int, float)):
                savings = float(val)
        elif re.search(r"loans\s+to\s+members", label, re.I):
            val = ws.cell(row, NEW["total"]).value
            if isinstance(val, (int, float)):
                loans = float(val)
        elif re.search(r"sub\s*total", label, re.I):
            ws.cell(row, NEW["total"]).value = total_investments + savings
            ws.cell(row, NEW["amount"]).value = None
        elif re.search(r"total\s+portfolio", label, re.I):
            ws.cell(row, NEW["total"]).value = total_investments + savings + loans
            ws.cell(row, NEW["amount"]).value = None


def _normalize_footer_values(ws: openpyxl.worksheet.worksheet.Worksheet, row: int) -> None:
    """Summary totals belong in column E only (never duplicated in D)."""
    a, b, c = _row_label(ws, row)
    label = f"{a} {b}".strip()
    is_footer = bool(
        is_section_total(label)
        or is_section_total(b)
        or is_summary_row(label)
        or is_summary_row(a)
    )
    if not is_footer:
        return
    amount_val = ws.cell(row, NEW["amount"]).value
    total_val = ws.cell(row, NEW["total"]).value
    if isinstance(amount_val, (int, float)) and total_val is None:
        ws.cell(row, NEW["total"]).value = amount_val
        ws.cell(row, NEW["amount"]).value = None
    elif isinstance(amount_val, (int, float)) and isinstance(total_val, (int, float)):
        ws.cell(row, NEW["amount"]).value = None


def apply_portfolio_layout(
    ws: openpyxl.worksheet.worksheet.Worksheet,
    src_fmt: openpyxl.worksheet.worksheet.Worksheet,
    last_row: int,
    layout: SourceLayout,
) -> None:
    _ = src_fmt, layout
    ws.merge_cells("A2:L2")
    ws.merge_cells("A3:L3")
    for ref in ("A2", "A3"):
        cell = ws[ref]
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.font = TITLE_FONT_MAIN if ref == "A2" else TITLE_FONT_SUB

    for col, w in COLUMN_WIDTHS.items():
        ws.column_dimensions[col].width = w

    write_standard_headers(ws)

    for r in range(7, last_row + 1):
        _normalize_footer_values(ws, r)
        a, b, c = _row_label(ws, r)
        label = f"{a} {b}".strip()

        if b and re.search(r"^total\s", b, re.I):
            ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=4)
            ws.cell(r, 2).alignment = Alignment(horizontal="center", vertical="center")
            ws.cell(r, 2).font = Font(name=TABLE_FONT, size=10, bold=True)
        elif a and re.search(r"sub\s*total|total\s+portfolio|loans\s+to\s+members", a, re.I):
            ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=4)
            ws.cell(r, 1).alignment = Alignment(horizontal="center", vertical="center")
            ws.cell(r, 1).font = Font(name=TABLE_FONT, size=10, bold=True)
        elif is_section_total(label) or is_section_total(b):
            if b:
                ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=4)
                ws.cell(r, 2).font = Font(name=TABLE_FONT, size=10, bold=True)
            elif a:
                ws.cell(r, 1).font = Font(name=TABLE_FONT, size=10, bold=True)

        if re.search(r"note\s*:-", label, re.I) or re.search(r"coupon\s+rates?\s+will\s+be", c, re.I):
            ws.merge_cells(start_row=r, start_column=3, end_row=r, end_column=12)
            ws.cell(r, 3).alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)

    apply_standard_table_style(ws, last_row)


def _row_width(layout: SourceLayout) -> int:
    return max(
        layout.file_no,
        layout.institution,
        layout.type,
        layout.amount,
        layout.total,
        layout.int_rate,
        layout.period,
        layout.coupon_rate,
        layout.start_date,
        layout.maturity_date,
        layout.isin or 0,
        layout.coupon_maturity_period or 0,
        12,
    )


def convert_sheet(
    src: openpyxl.worksheet.worksheet.Worksheet,
    src_fmt: openpyxl.worksheet.worksheet.Worksheet,
    dst: openpyxl.worksheet.worksheet.Worksheet,
    layout: SourceLayout,
) -> int:
    entity_line, as_at_line = extract_title_lines(src, layout.header_row_1)
    dst.cell(2, 1, entity_line)
    dst.cell(3, 1, as_at_line)
    dst.cell(2, 1).font = TITLE_FONT_MAIN
    dst.cell(3, 1).font = TITLE_FONT_SUB

    write_standard_headers(dst)

    dst_row = 7
    in_coupon_note = False
    seen_total_portfolio = False
    footer_complete = False
    scan_cols = _row_width(layout)

    for src_row in range(layout.data_start, src.max_row + 1):
        row_vals = [src.cell(src_row, c).value for c in range(1, scan_cols + 1)]
        if not any(v is not None and str(v).strip() != "" for v in row_vals):
            continue

        if is_header_repeat(row_vals, layout):
            continue

        a = row_vals[layout.file_no - 1]
        b = row_vals[layout.institution - 1]
        c = row_vals[layout.type - 1]
        e_amt = row_vals[layout.amount - 1]
        f_tot = row_vals[layout.total - 1]
        label = f"{a or ''} {b or ''}".replace("  ", " ").strip()
        type_str = str(c or "")

        if footer_complete or is_embedded_report_row(label, type_str, row_vals):
            if seen_total_portfolio:
                footer_complete = True
            continue

        wrote = False
        if re.search(r"coupon\s+rates?\s+will\s+be", type_str, re.I) or re.search(
            r"coupon\s+rates?\s+will\s+be", label, re.I
        ) or re.search(r"note\s*:-", label, re.I):
            in_coupon_note = True
            write_row(dst, dst_row, map_label_row(src, src_row, layout, total_col=False))
            wrote = True
        elif in_coupon_note:
            if re.search(r"\d{1,2}/\d{1,2}/\d{4}\s+to\s+\d", type_str):
                write_row(dst, dst_row, map_label_row(src, src_row, layout, total_col=False))
                wrote = True
            else:
                in_coupon_note = False
                footer_complete = True
                continue

        if not wrote:
            if is_section_total(label) or is_section_total(str(b or "")) or is_summary_row(label) or is_summary_row(str(a or "")):
                write_row(dst, dst_row, map_label_row(src, src_row, layout))
                wrote = True
                if re.search(r"total\s+portfolio", label, re.I) or re.search(
                    r"total\s+portfolio", str(a or ""), re.I
                ):
                    seen_total_portfolio = True
            elif f_tot is not None and (a is None or str(a).strip() == "") and (
                c is None or str(c).strip() == ""
            ):
                write_row(dst, dst_row, map_subtotal_row(src, src_row, layout))
                wrote = True
            elif (
                a is not None
                and str(a).strip() != ""
                and c is not None
                and str(c).strip() != ""
                and isinstance(e_amt, (int, float))
            ):
                write_row(dst, dst_row, map_holding_row(src, src_row, layout))
                wrote = True
            elif label or type_str:
                if seen_total_portfolio:
                    footer_complete = True
                    continue
                write_row(dst, dst_row, map_label_row(src, src_row, layout, total_col=False))
                wrote = True

        if wrote:
            dst_row += 1

    last_data_row = dst_row - 1
    align_section_declared_totals(dst, first_data_row=7)
    apply_portfolio_layout(dst, src_fmt, last_data_row, layout)
    return dst_row - 7


def col_letter(col: int) -> str:
    return chr(64 + col)


def layout_to_dict(layout: SourceLayout, sheet_name: str) -> dict:
    result: dict = {
        "sheetName": sheet_name,
        "layout": layout.name,
        "detected": layout.detected,
        "headerRow1": layout.header_row_1,
        "headerRow2": layout.header_row_2,
        "dataStartRow": layout.data_start,
        "amountCol": col_letter(layout.amount),
        "totalCol": col_letter(layout.total),
        "isStandard": layout.name == "standard",
    }
    if layout.account:
        result["accountCol"] = col_letter(layout.account)
    return result


def describe_layout(layout: SourceLayout) -> str:
    fields = (
        f"layout={layout.name}",
        f"detected={layout.detected}",
        f"headers=rows {layout.header_row_1}-{layout.header_row_2}",
        f"data_from_row={layout.data_start}",
        f"amount_col={chr(64 + layout.amount)}",
        f"total_col={chr(64 + layout.total)}",
    )
    if layout.account:
        fields += (f"account_col={chr(64 + layout.account)}",)
    return "  " + ", ".join(fields)


def inspect_workbook(src_path: Path) -> tuple[SourceLayout, str]:
    src_wb = openpyxl.load_workbook(src_path, data_only=True)
    sheet_name = find_schedule_sheet(src_wb)
    layout = detect_source_layout(src_wb[sheet_name])
    print(f"File: {src_path.name}")
    print(f"Sheet: {sheet_name}")
    print(describe_layout(layout))
    return layout, sheet_name


def inspect_workbook_json(src_path: Path) -> dict:
    src_wb = openpyxl.load_workbook(src_path, data_only=True)
    sheet_name = find_schedule_sheet(src_wb)
    layout = detect_source_layout(src_wb[sheet_name])
    return layout_to_dict(layout, sheet_name)


def convert_workbook(src_path: Path, dst_path: Path) -> tuple[SourceLayout, int]:
    src_wb = openpyxl.load_workbook(src_path, data_only=True)
    src_fmt_wb = openpyxl.load_workbook(src_path, data_only=False)
    sheet_name = find_schedule_sheet(src_wb)
    src_ws = src_wb[sheet_name]
    src_fmt_ws = src_fmt_wb[sheet_name]
    layout = detect_source_layout(src_ws)

    dst_wb = openpyxl.Workbook()
    dst_ws = dst_wb.active
    dst_ws.title = "Schedule - B"

    rows_written = convert_sheet(src_ws, src_fmt_ws, dst_ws, layout)
    dst_wb.save(dst_path)
    print(f"Converted {src_path.name} -> {dst_path.name}")
    print(describe_layout(layout))
    print(f"  Data rows written: {rows_written}")
    print(f"  Saved to: {dst_path}")
    return layout, rows_written


def main() -> None:
    repo = Path(__file__).resolve().parents[2]
    samples = repo / "samples"
    parser = argparse.ArgumentParser(
        description="Convert Inv Portfolio masters to the standard A-L template.",
    )
    parser.add_argument("source", nargs="?", help="Source .xlsx (default: sample legacy master)")
    parser.add_argument("destination", nargs="?", help="Output .xlsx path")
    parser.add_argument(
        "--inspect",
        action="store_true",
        help="Print detected layout only; do not write a file",
    )
    parser.add_argument(
        "--inspect-json",
        action="store_true",
        help="Print detected layout as JSON (for API use)",
    )
    args = parser.parse_args()

    src = Path(args.source) if args.source else samples / "Inv Portfolio 28.02.2026.xlsx"
    if args.inspect_json:
        print(json.dumps(inspect_workbook_json(src)))
        return
    if args.inspect:
        inspect_workbook(src)
        return

    dst = (
        Path(args.destination)
        if args.destination
        else samples / "Inv Portfolio 28.02.2026 - Standard Template (with ISIN).xlsx"
    )
    convert_workbook(src, dst)


if __name__ == "__main__":
    main()
