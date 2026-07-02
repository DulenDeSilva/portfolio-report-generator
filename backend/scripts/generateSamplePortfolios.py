"""
Generate additional Schedule - B sample workbooks matching the grid-v3 standard template.

Usage (from repo root):
  python backend/scripts/generateSamplePortfolios.py
"""

from __future__ import annotations

from datetime import datetime
from pathlib import Path

import openpyxl

from convertPortfolioTemplate import (
    NEW,
    TITLE_FONT_MAIN,
    TITLE_FONT_SUB,
    apply_portfolio_layout,
    write_row,
    write_standard_headers,
)

SAMPLES = Path(__file__).resolve().parents[2] / "samples"
ENTITY = "The Mercantile Service Provident Society"


def _holding(
    file_no: int,
    institution: str,
    inv_type: str,
    amount: float,
    *,
    int_rate: float | None = None,
    period: str | None = None,
    coupon_rate: float | None = None,
    start_date: datetime | None = None,
    maturity_date: datetime | None = None,
    coupon_maturity_period: str | None = None,
    isin: str | None = None,
) -> dict:
    return {
        NEW["file_no"]: file_no,
        NEW["institution"]: institution,
        NEW["type"]: inv_type,
        NEW["amount"]: amount,
        NEW["total"]: None,
        NEW["int_rate"]: int_rate,
        NEW["period"]: period,
        NEW["coupon_rate"]: coupon_rate,
        NEW["start_date"]: start_date,
        NEW["maturity_date"]: maturity_date,
        NEW["coupon_maturity_period"]: coupon_maturity_period,
        NEW["isin"]: isin,
    }


def _subtotal(total: float) -> dict:
    return {
        NEW["file_no"]: None,
        NEW["institution"]: None,
        NEW["type"]: None,
        NEW["amount"]: None,
        NEW["total"]: total,
        NEW["int_rate"]: None,
        NEW["period"]: None,
        NEW["coupon_rate"]: None,
        NEW["start_date"]: None,
        NEW["maturity_date"]: None,
        NEW["coupon_maturity_period"]: None,
        NEW["isin"]: None,
    }


def _section_total(label: str, total: float) -> dict:
    return {
        NEW["file_no"]: None,
        NEW["institution"]: label,
        NEW["type"]: None,
        NEW["amount"]: None,
        NEW["total"]: total,
        NEW["int_rate"]: None,
        NEW["period"]: None,
        NEW["coupon_rate"]: None,
        NEW["start_date"]: None,
        NEW["maturity_date"]: None,
        NEW["coupon_maturity_period"]: None,
        NEW["isin"]: None,
    }


def _savings(file_no: int | str, label: str, total: float) -> dict:
    return {
        NEW["file_no"]: file_no,
        NEW["institution"]: label,
        NEW["type"]: None,
        NEW["amount"]: None,
        NEW["total"]: total,
        NEW["int_rate"]: None,
        NEW["period"]: None,
        NEW["coupon_rate"]: None,
        NEW["start_date"]: None,
        NEW["maturity_date"]: None,
        NEW["coupon_maturity_period"]: None,
        NEW["isin"]: None,
    }


def _footer(label: str, total: float, *, col_a: bool = False) -> dict:
    return {
        NEW["file_no"]: label if col_a else None,
        NEW["institution"]: None if col_a else label,
        NEW["type"]: None,
        NEW["amount"]: None,
        NEW["total"]: total,
        NEW["int_rate"]: None,
        NEW["period"]: None,
        NEW["coupon_rate"]: None,
        NEW["start_date"]: None,
        NEW["maturity_date"]: None,
        NEW["coupon_maturity_period"]: None,
        NEW["isin"]: None,
    }


def _note_line(col_b: str | None, col_c: str) -> dict:
    return {
        NEW["file_no"]: None,
        NEW["institution"]: col_b,
        NEW["type"]: col_c,
        NEW["amount"]: None,
        NEW["total"]: None,
        NEW["int_rate"]: None,
        NEW["period"]: None,
        NEW["coupon_rate"]: None,
        NEW["start_date"]: None,
        NEW["maturity_date"]: None,
        NEW["coupon_maturity_period"]: None,
        NEW["isin"]: None,
    }


def _bond(
    file_no: int,
    institution: str,
    amount: float,
    isin: str,
    *,
    coupon: float = 0.12,
    start: datetime,
    maturity: datetime,
) -> dict:
    return _holding(
        file_no,
        institution,
        "T/Bond",
        amount,
        period="3 Years",
        coupon_rate=coupon,
        start_date=start,
        maturity_date=maturity,
        coupon_maturity_period="Semi-annual",
        isin=isin,
    )


def _build_rows(sections: list[tuple[str, list[dict]]], footer: dict) -> list[dict]:
    rows: list[dict] = []
    section_totals: list[float] = []

    for _name, block in sections:
        section_sum = 0.0
        i = 0
        while i < len(block):
            row = block[i]
            if row.get(NEW["total"]) is not None and row.get(NEW["file_no"]) is None:
                section_sum += float(row[NEW["total"]])
                rows.append(row)
                i += 1
                continue
            inst = row[NEW["institution"]]
            inst_sum = 0.0
            while i < len(block) and block[i].get(NEW["institution"]) == inst:
                h = block[i]
                if h.get(NEW["amount"]) is not None:
                    inst_sum += float(h[NEW["amount"]])
                    rows.append(h)
                i += 1
            rows.append(_subtotal(inst_sum))
            section_sum += inst_sum
        rows.append(_section_total(f"Total {_name}", section_sum))
        section_totals.append(section_sum)

    total_investments = sum(section_totals)
    savings = footer["savings"]
    loans = footer["loans"]
    sub_total = total_investments + savings
    total_portfolio = sub_total + loans

    rows.append(_footer("Total Investments", total_investments))
    rows.append(_savings(footer["savings_file_no"], footer["savings_label"], savings))
    rows.append(_footer("Sub Total", sub_total, col_a=True))
    rows.append(_footer("           Loans to Members", loans, col_a=True))
    rows.append(_footer("Total Portfolio", total_portfolio, col_a=True))
    rows.append(_note_line("Note :- ", "All Treasury Bond Coupon Rates will be"))
    rows.append(_note_line(None, footer["coupon_note_1"]))
    if footer.get("coupon_note_2"):
        rows.append(_note_line(None, footer["coupon_note_2"]))
    return rows


def _write_workbook(
    path: Path,
    as_at_title: str,
    sections: list[tuple[str, list[dict]]],
    footer: dict,
) -> None:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Schedule - B"
    ws.cell(2, 1, ENTITY)
    ws.cell(3, 1, as_at_title)
    ws.cell(2, 1).font = TITLE_FONT_MAIN
    ws.cell(3, 1).font = TITLE_FONT_SUB
    write_standard_headers(ws)

    rows = _build_rows(sections, footer)
    dst_row = 7
    for row in rows:
        write_row(ws, dst_row, row)
        dst_row += 1

    last_row = dst_row - 1
    apply_portfolio_layout(ws, ws, last_row, None)  # type: ignore[arg-type]
    wb.save(path)
    print(f"Wrote {path} ({last_row} rows)")


def _portfolio_may_2026() -> tuple[str, list, dict]:
    sections = [
        (
            "Fixed Deposits",
            [
                _holding(801, "Hatton National Bank", "FD", 125_000_000, int_rate=11.5, period="3 Years",
                         start_date=datetime(2024, 3, 15), maturity_date=datetime(2027, 3, 15)),
                _holding(802, "Hatton National Bank", "FD", 175_000_000, int_rate=12.0, period="2 Years",
                         start_date=datetime(2025, 1, 10), maturity_date=datetime(2027, 1, 10)),
                _holding(811, "Pan Asia Bank", "FD", 95_500_000.50, int_rate=10.25, period="18 Months",
                         start_date=datetime(2024, 11, 1), maturity_date=datetime(2026, 5, 1)),
                _holding(812, "Pan Asia Bank", "FD", 204_499_999.50, int_rate=9.75, period="5 Years",
                         start_date=datetime(2023, 6, 1), maturity_date=datetime(2028, 6, 1)),
                _holding(821, "Sampath Bank", "FD", 310_000_000, int_rate=13.0, period="4 Years",
                         start_date=datetime(2022, 8, 20), maturity_date=datetime(2026, 8, 20)),
            ],
        ),
        (
            "Repos",
            [
                _holding(831, "BOC", "Repo", 400_000_000, int_rate=7.85, period="90 days",
                         start_date=datetime(2026, 2, 10), maturity_date=datetime(2026, 5, 11)),
                _holding(832, "NSB", "Repo", 250_000_000, int_rate=7.55, period="60 days",
                         start_date=datetime(2026, 3, 1), maturity_date=datetime(2026, 4, 30)),
            ],
        ),
        (
            "Debentures",
            [
                _holding(841, "Commercial Bank", "Debenture", 180_000_000, int_rate=11.25, period="5 Years",
                         start_date=datetime(2021, 4, 1), maturity_date=datetime(2026, 4, 1)),
                _holding(842, "Hatton National Bank", "Blue Bond", 220_500_000, int_rate=10.75, period="7 Years",
                         start_date=datetime(2020, 7, 15), maturity_date=datetime(2027, 7, 15)),
                _holding(843, "Sampath Bank", "Sustainable Bond", 150_000_000, int_rate=9.9, period="5 Years",
                         start_date=datetime(2022, 2, 28), maturity_date=datetime(2027, 2, 28)),
            ],
        ),
        (
            "Treasury Bond",
            [
                _bond(851, "Capital Alliance", 45_000_000, "LKK01234A567",
                      start=datetime(2024, 1, 15), maturity=datetime(2028, 1, 15)),
                _bond(852, "Capital Alliance", 55_000_000, "LKK01234A567",
                      start=datetime(2024, 1, 15), maturity=datetime(2028, 1, 15)),
                _bond(861, "Softlogic Stockbrokers", 72_500_000, "LKK05678B901", coupon=0.115,
                      start=datetime(2023, 6, 1), maturity=datetime(2027, 6, 1)),
                _bond(862, "Softlogic Stockbrokers", 77_500_000, "LKK05678B901", coupon=0.115,
                      start=datetime(2023, 6, 1), maturity=datetime(2027, 6, 1)),
            ],
        ),
    ]
    footer = {
        "savings_file_no": 84,
        "savings_label": "Savings A/C - HNB  ",
        "savings": 285_750_000,
        "loans": 412_500_000,
        "coupon_note_1": "01/03/2024 to 31/12/2027",
        "coupon_note_2": "01/01/2028 to 31/12/2035",
    }
    return "Investment Portfolio  - 31st May 2026", sections, footer


def _portfolio_june_2026() -> tuple[str, list, dict]:
    sections = [
        (
            "Fixed Deposits",
            [
                _holding(901, "Bank of Ceylon", "FD", 420_000_000, int_rate=14.5, period="5 Years",
                         start_date=datetime(2023, 1, 5), maturity_date=datetime(2028, 1, 5)),
                _holding(902, "Bank of Ceylon", "FD", 380_000_000, int_rate=13.8, period="3 Years",
                         start_date=datetime(2024, 6, 1), maturity_date=datetime(2027, 6, 1)),
                _holding(911, "Nations Trust Bank", "FD", 165_250_000, int_rate=11.0, period="2 Years",
                         start_date=datetime(2025, 4, 12), maturity_date=datetime(2027, 4, 12)),
                _holding(912, "Nations Trust Bank", "FD", 234_750_000, int_rate=10.5, period="18 Months",
                         start_date=datetime(2024, 12, 1), maturity_date=datetime(2026, 6, 1)),
                _holding(921, "Union Bank", "FD", 198_000_000, int_rate=12.25, period="4 Years",
                         start_date=datetime(2022, 9, 30), maturity_date=datetime(2026, 9, 30)),
                _holding(922, "Union Bank", "FD", 152_000_000, int_rate=8.95, period="1 Year",
                         start_date=datetime(2025, 7, 1), maturity_date=datetime(2026, 7, 1)),
            ],
        ),
        (
            "Repos",
            [
                _holding(931, "DFCC Bank", "Repo", 600_000_000, int_rate=8.1, period="45 days",
                         start_date=datetime(2026, 5, 15), maturity_date=datetime(2026, 6, 29)),
                _holding(932, "Seylan Bank", "Repo", 350_000_000, int_rate=7.95, period="30 days",
                         start_date=datetime(2026, 5, 31), maturity_date=datetime(2026, 6, 30)),
                _holding(933, "People's Bank", "Repo", 275_500_000, int_rate=7.7, period="14 days",
                         start_date=datetime(2026, 6, 16), maturity_date=datetime(2026, 6, 30)),
            ],
        ),
        (
            "Debentures",
            [
                _holding(941, "NDB", "Debenture", 325_000_000, int_rate=10.5, period="6 Years",
                         start_date=datetime(2020, 3, 1), maturity_date=datetime(2026, 3, 1)),
                _holding(942, "NDB", "GSS Bond", 475_000_000, int_rate=11.0, period="8 Years",
                         start_date=datetime(2019, 9, 15), maturity_date=datetime(2027, 9, 15)),
                _holding(951, "LOLC Finance", "Debenture", 210_000_000, int_rate=12.5, period="4 Years",
                         start_date=datetime(2023, 2, 1), maturity_date=datetime(2027, 2, 1)),
            ],
        ),
        (
            "Treasury Bond",
            [
                _bond(961, "Asia Securities", 88_333_333, "LKK09876C543",
                      start=datetime(2023, 3, 1), maturity=datetime(2027, 3, 1)),
                _bond(962, "Asia Securities", 91_666_667, "LKK09876C543",
                      start=datetime(2023, 3, 1), maturity=datetime(2027, 3, 1)),
                _bond(971, "Bartleet Religare", 62_000_000, "LKK04321D876", coupon=0.125,
                      start=datetime(2024, 9, 1), maturity=datetime(2029, 9, 1)),
                _bond(972, "Bartleet Religare", 68_000_000, "LKK04321D876", coupon=0.125,
                      start=datetime(2024, 9, 1), maturity=datetime(2029, 9, 1)),
                _bond(973, "Bartleet Religare", 70_000_000, "LKK04321D876", coupon=0.125,
                      start=datetime(2024, 9, 1), maturity=datetime(2029, 9, 1)),
            ],
        ),
    ]
    footer = {
        "savings_file_no": 88,
        "savings_label": "Savings A/C - BOC  ",
        "savings": 512_340_000,
        "loans": 598_760_000,
        "coupon_note_1": "15/03/2023 to 30/06/2028",
        "coupon_note_2": "01/07/2028 to 31/12/2036",
    }
    return "Investment Portfolio  - 30th June 2026", sections, footer


def _portfolio_march_2025() -> tuple[str, list, dict]:
    """Smaller portfolio — few FDs, one repo, light debentures."""
    sections = [
        (
            "Fixed Deposits",
            [
                _holding(501, "NSB", "FD", 450_000_000, int_rate=26.5, period="5 Years",
                         start_date=datetime(2023, 4, 1), maturity_date=datetime(2028, 4, 1)),
                _holding(502, "NSB", "FD", 125_750_000.25, int_rate=7.9, period="2 Years",
                         start_date=datetime(2024, 3, 31), maturity_date=datetime(2026, 3, 31)),
                _holding(511, "Seylan Bank", "FD", 88_249_999.75, int_rate=8.0, period="1 Year",
                         start_date=datetime(2025, 3, 15), maturity_date=datetime(2026, 3, 15)),
            ],
        ),
        (
            "Repos",
            [
                _holding(521, "Commercial Bank", "Repo", 320_000_000, int_rate=8.35, period="28 days",
                         start_date=datetime(2025, 3, 3), maturity_date=datetime(2025, 3, 31)),
            ],
        ),
        (
            "Debentures",
            [
                _holding(531, "Seylan Bank ", "Debenture", 275_000_000, int_rate=9.75, period="5 Years",
                         start_date=datetime(2021, 6, 1), maturity_date=datetime(2026, 6, 1)),
            ],
        ),
        (
            "Treasury Bond",
            [
                _bond(541, "HNB Securities", 42_000_000, "LKK00427C155", coupon=0.12,
                      start=datetime(2023, 9, 14), maturity=datetime(2027, 3, 15)),
                _bond(542, "HNB Securities", 38_000_000, "LKK00427C155", coupon=0.12,
                      start=datetime(2023, 9, 14), maturity=datetime(2027, 3, 15)),
            ],
        ),
    ]
    footer = {
        "savings_file_no": 55,
        "savings_label": "Savings A/C - NSB  ",
        "savings": 98_500_000,
        "loans": 145_250_000,
        "coupon_note_1": "14/09/2023 to 31/12/2026",
        "coupon_note_2": "01/01/2027 to 31/12/2030",
    }
    return "Investment Portfolio  - 31st March 2025", sections, footer


def _portfolio_september_2025() -> tuple[str, list, dict]:
    """Debenture-heavy mix — multiple bond types and institutions."""
    sections = [
        (
            "Fixed Deposits",
            [
                _holding(601, "DFCC Bank", "FD", 185_000_000, int_rate=12.5, period="3 Years",
                         start_date=datetime(2024, 9, 1), maturity_date=datetime(2027, 9, 1)),
                _holding(602, "DFCC Bank", "FD", 215_000_000, int_rate=7.95, period="5 Years",
                         start_date=datetime(2022, 5, 10), maturity_date=datetime(2027, 5, 10)),
                _holding(611, "People's Bank", "FD", 340_500_000, int_rate=29.5, period="5 Years",
                         start_date=datetime(2021, 1, 1), maturity_date=datetime(2026, 1, 1)),
            ],
        ),
        (
            "Repos",
            [
                _holding(621, "NDB", "Repo", 180_000_000, int_rate=7.88, period="21 days",
                         start_date=datetime(2025, 9, 9), maturity_date=datetime(2025, 9, 30)),
                _holding(622, "BOC", "Repo", 420_500_000, int_rate=8.02, period="92 days",
                         start_date=datetime(2025, 6, 30), maturity_date=datetime(2025, 9, 30)),
            ],
        ),
        (
            "Debentures",
            [
                _holding(631, "HNB   (HNB)", "Debenture", 195_000_000, int_rate=12.8, period="6 Years",
                         start_date=datetime(2020, 9, 1), maturity_date=datetime(2026, 9, 1)),
                _holding(632, "HNB  ", "Sustainable Bond", 142_500_000, int_rate=11.0, period="7 Years",
                         start_date=datetime(2021, 3, 15), maturity_date=datetime(2028, 3, 15)),
                _holding(641, "DFCC Bank", "Blue Bond", 388_000_000, int_rate=10.5, period="8 Years",
                         start_date=datetime(2019, 11, 1), maturity_date=datetime(2027, 11, 1)),
                _holding(642, "DFCC Bank", "GSS Bond", 512_000_000, int_rate=11.5, period="10 Years",
                         start_date=datetime(2018, 7, 1), maturity_date=datetime(2028, 7, 1)),
                _holding(651, "Sampath Bank ", "Debenture", 267_800_000, int_rate=9.0, period="4 Years",
                         start_date=datetime(2022, 9, 30), maturity_date=datetime(2026, 9, 30)),
            ],
        ),
        (
            "Treasury Bond",
            [
                _bond(661, "Commercial Bank", 28_500_000, "LKK00427C155",
                      start=datetime(2023, 9, 14), maturity=datetime(2027, 3, 15)),
                _bond(662, "Commercial Bank", 31_500_000, "LKK00427C155",
                      start=datetime(2023, 9, 14), maturity=datetime(2027, 3, 15)),
            ],
        ),
    ]
    footer = {
        "savings_file_no": 72,
        "savings_label": "Savings A/C - DFCC BANK  ",
        "savings": 412_300_000,
        "loans": 523_700_000,
        "coupon_note_1": "14/09/2023 to 31/12/2026",
        "coupon_note_2": "01/01/2027 to 31/12/2038",
    }
    return "Investment Portfolio  - 30th September 2025", sections, footer


def _portfolio_december_2025() -> tuple[str, list, dict]:
    """Large balanced portfolio — many institutions, varied rates."""
    sections = [
        (
            "Fixed Deposits",
            [
                _holding(701, "Bank of Ceylon   ", "FD", 285_000_000, int_rate=30, period="5 Years",
                         start_date=datetime(2023, 5, 2), maturity_date=datetime(2028, 5, 2)),
                _holding(702, "Bank of Ceylon   ", "FD", 316_251_780.82, int_rate=30, period="5 Years",
                         start_date=datetime(2023, 5, 2), maturity_date=datetime(2028, 5, 2)),
                _holding(711, "DFCC Bank", "FD", 252_431_009.69, int_rate=30, period="4 Years",
                         start_date=datetime(2022, 1, 15), maturity_date=datetime(2026, 1, 15)),
                _holding(712, "DFCC Bank", "FD", 136_032_876.08, int_rate=8, period="3 Years",
                         start_date=datetime(2024, 12, 1), maturity_date=datetime(2027, 12, 1)),
                _holding(721, "NDB", "FD", 305_416_297.95, int_rate=30, period="5 Years",
                         start_date=datetime(2021, 6, 1), maturity_date=datetime(2026, 6, 1)),
                _holding(722, "NDB", "FD", 400_000_000, int_rate=13.6, period="2 Years",
                         start_date=datetime(2024, 12, 31), maturity_date=datetime(2026, 12, 31)),
                _holding(731, "People's Bank", "FD", 690_260_273.97, int_rate=10.5, period="5 Years",
                         start_date=datetime(2020, 12, 31), maturity_date=datetime(2025, 12, 31)),
            ],
        ),
        (
            "Repos",
            [
                _holding(741, "NSB", "Repo", 500_000_000, int_rate=8.02, period="120 days",
                         start_date=datetime(2025, 9, 1), maturity_date=datetime(2025, 12, 30)),
                _holding(742, "NSB", "Repo", 1_000_000_000, int_rate=7.6, period="90 days",
                         start_date=datetime(2025, 10, 1), maturity_date=datetime(2025, 12, 30)),
                _holding(751, "DFCC Bank", "Repo", 500_000_000, int_rate=8.25, period="60 days",
                         start_date=datetime(2025, 10, 31), maturity_date=datetime(2025, 12, 30)),
            ],
        ),
        (
            "Debentures",
            [
                _holding(761, "HNB   (HNB)", "Debenture", 254_300_000, int_rate=12.8, period="5 Years",
                         start_date=datetime(2021, 1, 1), maturity_date=datetime(2026, 1, 1)),
                _holding(762, "Sampath Bank ", "Debenture", 500_000_000, int_rate=9.0, period="6 Years",
                         start_date=datetime(2020, 6, 15), maturity_date=datetime(2026, 6, 15)),
                _holding(763, "DFCC Bank", "Blue Bond", 310_601_000, int_rate=10.25, period="7 Years",
                         start_date=datetime(2020, 3, 1), maturity_date=datetime(2027, 3, 1)),
            ],
        ),
        (
            "Treasury Bond",
            [
                _bond(771, "NSB", 30_779_999, "LKK01111B222",
                      start=datetime(2023, 1, 1), maturity=datetime(2027, 1, 1)),
                _bond(772, "NSB", 30_779_988, "LKK01111B222",
                      start=datetime(2023, 1, 1), maturity=datetime(2027, 1, 1)),
                _bond(773, "NSB", 30_779_988, "LKK01111B222",
                      start=datetime(2023, 1, 1), maturity=datetime(2027, 1, 1)),
                _bond(781, "Commercial Bank", 153_333_333, "LKK00427C155",
                      start=datetime(2023, 9, 14), maturity=datetime(2027, 3, 15)),
                _bond(782, "Commercial Bank", 153_333_333, "LKK00427C155",
                      start=datetime(2023, 9, 14), maturity=datetime(2027, 3, 15)),
                _bond(791, "People's Bank", 12_500_000, "LKK03333C444",
                      start=datetime(2024, 6, 1), maturity=datetime(2028, 6, 1)),
                _bond(792, "People's Bank", 12_500_000, "LKK03333C444",
                      start=datetime(2024, 6, 1), maturity=datetime(2028, 6, 1)),
            ],
        ),
    ]
    footer = {
        "savings_file_no": 83,
        "savings_label": "Savings A/C - DFCC BANK  ",
        "savings": 1_239_402_702.93,
        "loans": 6_261_934_139.80,
        "coupon_note_1": "14/09/2023 to 31/12/2026",
        "coupon_note_2": "01/01/2027 to 31/12/2038",
    }
    return "Investment Portfolio  - 31st December 2025", sections, footer


def _portfolio_march_2026() -> tuple[str, list, dict]:
    """Repo-focused — short-term liquidity emphasis."""
    sections = [
        (
            "Fixed Deposits",
            [
                _holding(1001, "Pan Asia Bank", "FD", 75_000_000, int_rate=9.55, period="6 Months",
                         start_date=datetime(2025, 9, 1), maturity_date=datetime(2026, 3, 1)),
                _holding(1002, "Union Bank", "FD", 62_500_000, int_rate=11.2, period="1 Year",
                         start_date=datetime(2025, 3, 31), maturity_date=datetime(2026, 3, 31)),
            ],
        ),
        (
            "Repos",
            [
                _holding(1011, "BOC", "Repo", 850_000_000, int_rate=7.72, period="7 days",
                         start_date=datetime(2026, 3, 24), maturity_date=datetime(2026, 3, 31)),
                _holding(1012, "NSB", "Repo", 725_000_000, int_rate=7.68, period="14 days",
                         start_date=datetime(2026, 3, 17), maturity_date=datetime(2026, 3, 31)),
                _holding(1013, "Commercial Bank", "Repo", 640_250_000, int_rate=8.15, period="30 days",
                         start_date=datetime(2026, 3, 1), maturity_date=datetime(2026, 3, 31)),
                _holding(1014, "Seylan Bank", "Repo", 512_750_000, int_rate=7.99, period="45 days",
                         start_date=datetime(2026, 2, 14), maturity_date=datetime(2026, 3, 31)),
                _holding(1015, "DFCC Bank", "Repo", 398_000_000, int_rate=8.05, period="60 days",
                         start_date=datetime(2026, 1, 30), maturity_date=datetime(2026, 3, 31)),
            ],
        ),
        (
            "Debentures",
            [
                _holding(1021, "LOLC Finance", "Debenture", 95_000_000, int_rate=13.25, period="3 Years",
                         start_date=datetime(2024, 3, 1), maturity_date=datetime(2027, 3, 1)),
                _holding(1022, "NDB", "GSS Bond", 128_500_000, int_rate=10.8, period="5 Years",
                         start_date=datetime(2022, 8, 15), maturity_date=datetime(2027, 8, 15)),
            ],
        ),
        (
            "Treasury Bond",
            [
                _bond(1031, "Lanka Securities", 18_750_000, "LKK07777D888", coupon=0.118,
                      start=datetime(2024, 3, 1), maturity=datetime(2028, 3, 1)),
            ],
        ),
    ]
    footer = {
        "savings_file_no": 91,
        "savings_label": "Savings A/C - Commercial Bank  ",
        "savings": 156_800_000,
        "loans": 289_450_000,
        "coupon_note_1": "01/03/2024 to 28/02/2028",
        "coupon_note_2": None,
    }
    return "Investment Portfolio  - 31st March 2026", sections, footer


def _portfolio_july_2026() -> tuple[str, list, dict]:
    """Treasury-bond heavy — many T/Bond lines, fewer FDs."""
    sections = [
        (
            "Fixed Deposits",
            [
                _holding(1101, "Bank of Ceylon   ", "FD", 55_000_000, int_rate=15.5, period="2 Years",
                         start_date=datetime(2025, 7, 1), maturity_date=datetime(2027, 7, 1)),
            ],
        ),
        (
            "Repos",
            [
                _holding(1111, "People's Bank", "Repo", 225_000_000, int_rate=7.82, period="30 days",
                         start_date=datetime(2026, 7, 1), maturity_date=datetime(2026, 7, 31)),
            ],
        ),
        (
            "Debentures",
            [
                _holding(1121, "Sampath Bank ", "Debenture", 88_000_000, int_rate=9.5, period="4 Years",
                         start_date=datetime(2023, 7, 1), maturity_date=datetime(2027, 7, 1)),
            ],
        ),
        (
            "Treasury Bond",
            [
                _bond(1131, "HNB Securities", 88_049_207, "LKK00427C155",
                      start=datetime(2023, 9, 14), maturity=datetime(2027, 3, 15)),
                _bond(1132, "HNB Securities", 88_049_205, "LKK00427C155",
                      start=datetime(2023, 9, 14), maturity=datetime(2027, 3, 15)),
                _bond(1133, "HNB Securities", 88_049_205, "LKK00427C155",
                      start=datetime(2023, 9, 14), maturity=datetime(2027, 3, 15)),
                _bond(1134, "HNB Securities", 88_049_205, "LKK00427C155",
                      start=datetime(2023, 9, 14), maturity=datetime(2027, 3, 15)),
                _bond(1141, "Commercial Bank", 153_333_337, "LKK00427C155",
                      start=datetime(2023, 9, 14), maturity=datetime(2027, 3, 15)),
                _bond(1142, "Commercial Bank", 153_333_333, "LKK00427C155",
                      start=datetime(2023, 9, 14), maturity=datetime(2027, 3, 15)),
                _bond(1143, "Commercial Bank", 153_333_333, "LKK00427C155",
                      start=datetime(2023, 9, 14), maturity=datetime(2027, 3, 15)),
                _bond(1151, "NSB", 30_779_999, "LKK05555E666",
                      start=datetime(2023, 1, 1), maturity=datetime(2027, 1, 1)),
                _bond(1152, "NSB", 30_779_988, "LKK05555E666",
                      start=datetime(2023, 1, 1), maturity=datetime(2027, 1, 1)),
                _bond(1153, "NSB", 30_779_988, "LKK05555E666",
                      start=datetime(2023, 1, 1), maturity=datetime(2027, 1, 1)),
                _bond(1161, "People's Bank", 12_500_000, "LKK06666F777",
                      start=datetime(2024, 6, 1), maturity=datetime(2028, 6, 1)),
                _bond(1162, "People's Bank", 12_500_000, "LKK06666F777",
                      start=datetime(2024, 6, 1), maturity=datetime(2028, 6, 1)),
            ],
        ),
    ]
    footer = {
        "savings_file_no": 95,
        "savings_label": "Savings A/C - People's Bank  ",
        "savings": 72_350_000,
        "loans": 198_600_000,
        "coupon_note_1": "14/09/2023 to 31/12/2026",
        "coupon_note_2": "01/01/2027 to 31/12/2038",
    }
    return "Investment Portfolio  - 31st July 2026", sections, footer


def main() -> None:
    specs = [
        (
            SAMPLES / "Inv Portfolio 31.05.2026 - Standard Template (with ISIN) - grid-v3.xlsx",
            _portfolio_may_2026,
        ),
        (
            SAMPLES / "Inv Portfolio 30.06.2026 - Standard Template (with ISIN) - grid-v3.xlsx",
            _portfolio_june_2026,
        ),
        (
            SAMPLES / "Inv Portfolio 31.03.2025 - Standard Template (with ISIN) - grid-v3.xlsx",
            _portfolio_march_2025,
        ),
        (
            SAMPLES / "Inv Portfolio 30.09.2025 - Standard Template (with ISIN) - grid-v3.xlsx",
            _portfolio_september_2025,
        ),
        (
            SAMPLES / "Inv Portfolio 31.12.2025 - Standard Template (with ISIN) - grid-v3.xlsx",
            _portfolio_december_2025,
        ),
        (
            SAMPLES / "Inv Portfolio 31.03.2026 - Standard Template (with ISIN) - grid-v3.xlsx",
            _portfolio_march_2026,
        ),
        (
            SAMPLES / "Inv Portfolio 31.07.2026 - Standard Template (with ISIN) - grid-v3.xlsx",
            _portfolio_july_2026,
        ),
    ]
    for path, builder in specs:
        as_at, sections, footer = builder()
        _write_workbook(path, as_at, sections, footer)


if __name__ == "__main__":
    main()
