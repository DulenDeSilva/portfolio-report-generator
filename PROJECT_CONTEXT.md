# Portfolio Report Generator — Project Context & Handover

> This document is the single source of truth for continuing this project in a
> new chat. Open a new chat **inside this folder** and tell the assistant to
> read `PROJECT_CONTEXT.md` first. It captures every decision made so far and
> the full spec for the first report.

---

## 1. What we are building

A system for **The Mercantile Service Provident Society** that takes their
fixed-structure master investment portfolio Excel file and generates a set of
**downloadable reports** (PDF + Excel) that get inserted into the annual report
presented to the Board of Directors.

- There are **at least 7 report types** to generate from the one master file.
- Reports are largely the **same underlying data re-sorted / re-grouped /
  re-aggregated** different ways, plus some calculations.
- Some reports include **charts**.

---

## 2. Key decisions (locked)

| Topic | Decision |
|---|---|
| Frontend | **React** |
| Backend | **Node.js + TypeScript** |
| Database | **None** — stateless. Upload → generate → download. Nothing stored. |
| Excel charts | **Embedded images** are acceptable (do NOT need to be native/editable). |
| Output formats | **PDF + Excel**, print-ready **A4** for annual report insertion. |
| Editable inputs | A few calculation fields must be **editable in the UI** before generating (values occasionally change). Exact list TBD per report. |
| Page numbers | Reports must support a **configurable starting page number** + header/footer, because they slot into the larger annual report (e.g. "Schedule C3, Page 22"). |
| Settings (e.g. T-Bond rates) | Live in a **config file** (no DB), overridable in the UI. |
| Deployment | **Local web app on one host machine** now; LAN-accessible from other desktops later (no rewrite). Runs **offline** for data security. |
| Maintainer | **We (the developers)** maintain it — client has **no IT team**. Keep it simple to update (one host = one update point). |
| Repo | `portfolio-report-generator`, **private**, **monorepo**: `/frontend` + `/backend`. |
| Repo location | `C:\Users\dulen\OneDrive\Documents\GitHub\portfolio-report-generator` |
| Workflow | Start fresh, step-by-step, **commit at each step**. |

### Architecture principle
Build a **UI-independent core engine**: `parse → validate → domain model →
calculate → compose report → render (PDF/Excel)`. React is just a thin layer on
top. This keeps the path from one machine to many, and from CLI to web, a
config change rather than a rewrite.

```
Master Excel
   ↓ parse once
Domain model (all holdings + summary rows)
   ↓
Report 1: sort by maturity date → group by year → subtotals → footer
Report 2..7: different sort/group/aggregate + layout (+ charts where needed)
   ↓
Render → PDF + Excel (A4, page numbers)
```

---

## 3. The master upload file (input contract)

**File example:** `Inv Portfolio 28.02.2026.xlsx`
**Entity:** The Mercantile Service Provident Society
**As-at date:** 28 Feb 2026 (from filename / header).

### Per-row columns (fixed schema)

| Column | Meaning |
|---|---|
| FILE No | Reference ID (e.g. 606, 514, 640) |
| NAME OF INSTITUTION | Bank / counterparty |
| TYPE OF INVESTMENT | FD, Repo, Debenture, Sustainable Bond, Blue Bond, T/Bond |
| AMOUNT (Rs) | Individual holding amount |
| TOTAL (Rs) | Institution subtotal (only on last row of each bank block) |
| INT. RATE (%) | Interest rate (FDs, Repos) |
| PERIOD | Tenor (1 Year, 5 Years, 6 Months, etc.) |
| COUPON RATE (%) | Mainly for bonds/debentures |
| START DATE | Investment start (format seen: M/D/YYYY) |
| MATURITY DATE | Maturity (format seen: DD/MM/YYYY) |

### Hierarchical layout (important for the parser)
The sheet is **human-formatted**, not a flat table:
- Grouped into sections: **Fixed Deposits, Repos, Debentures/Bonds, Treasury Bonds**.
- Each section has **institution blocks** with a **subtotal row** (TOTAL column).
- **Section totals** (e.g. Total Fixed Deposits 16,970,358,967.03; Total Repos
  2,000,000,000.00; Total Treasury Bond 3,415,950,329.00).
- **Repeated headers** appear mid-sheet.
- **Merged cells** on headers/totals.
- A **summary block** at the bottom:
  - Total Investments = **28,990,210,296.03**
  - Savings A/C - DFCC BANK = **1,239,402,702.93**
  - Sub Total = **30,229,612,998.96**
  - Loans to Members = **6,261,934,139.80**
  - **Total Portfolio = 36,491,547,138.76**

### Special business rule — Treasury Bond coupon (time-phased)
- **14/09/2023 → 31/12/2026:** coupon = **12%**
- **01/01/2027 → 31/12/2038:** coupon = **9%**
These rates should be **editable settings** (they change over time).

### Parser challenges to handle
Grouped blocks (category/institution implied by position), subtotal rows mixed
with data rows, merged cells, repeated mid-sheet headers, two date formats,
different fields per investment type, non-tabular summary rows.

### Input structure recommendation (decided approach)
Keep the human-readable master sheet, but make extraction robust via a
**state-machine parser** + **reconciliation checks** (row sums = institution
subtotals = section totals = grand total). Optionally a clean hidden "data"
sheet could be added later, but not required.

---

## 3.1 VERIFIED master structure — `Inv Portfolio 28.02.2026.xlsx` (inspected 15 Jun 2026)

> Definitive input contract, read straight from the file. This **supersedes the
> approximate column list above** where they differ.

### Sheets
- **`Schedule - B`** ← the real master (as-at **28 Feb 2026**). Parse THIS sheet.
- **`Sheet1`** ← STALE leftover snapshot titled *"Investment Portfolio - 18th
  April 2023"* with maturity-year buckets in cols M/N. **Ignore it** (do not
  parse; treat only the named/most-recent sheet, or detect by header date).

### Exact column map (header in rows 5–6 of `Schedule - B`)
| Col | Field |
|---|---|
| A | FILE NO |
| B | NAME OF INSTITUTION (has trailing spaces — **trim**) |
| C | TYPE OF INVESTMENT |
| D | ACCOUNT NO. / ISIN NO. |
| E | **AMOUNT (Rs)** — the per-holding amount |
| F | **TOTAL (Rs)** — subtotal, on its **own row** below each block (A/B blank) |
| G | ISIN No. (populated for T/Bonds, e.g. `LKK00427C155`) |
| H | INT. RATE (%) — whole percent (e.g. 30, 7.95) |
| I | PERIOD (e.g. `5 Years`, `06 Months`, `1 Year`) |
| J | COUPON RATE (%) — stored as a **fraction** (0.12, 0.095) |
| K | START DATE |
| L | MATURITY DATE |

Note: AMOUNT is **col E** and subtotals are in **col F** — not the simpler
layout assumed in §3. Columns beyond L (O/P/U/X/Y…) hold stray notes &
prior-period comparison values — **ignore everything right of L**.

### Section / block layout (state machine)
Sections appear in this order, each ending with a bold `Total …` row in col B:
1. **Fixed Deposits** → institution blocks (BoC, DFCC, NDB, NSB, People's,
   Seylan), each followed by a standalone subtotal row in col F.
   `Total Fixed Deposits = 16,970,358,967.03`
2. **Repos** (header rows 52–53 repeat) → NSB, DFCC. `Total Repos = 2,000,000,000`
3. **Debentures** → HNB, Sampath, Seylan, DFCC. **This section also contains
   `Sustainable Bond`, `Blue Bond`, and `GSS Bond`** (lumped under Debentures).
   `Total Debentures = 6,603,901,000`
4. **Treasury Bond** → HNB Securities, Commercial Bank, NSB, People's Bank
   (a header row repeats mid-block at rows 103–104).
   `Total Treasury Bond = 3,415,950,329`

### Summary block (bottom)
| Label | Amount (Rs) |
|---|---|
| Total Investments | 28,990,210,296.03 |
| Savings A/C - DFCC BANK (FILE 83) | 1,239,402,702.93 |
| **Sub Total** | 30,229,612,998.96 |
| Loans to Members | 6,261,934,139.80 |
| **Total Portfolio** | 36,491,547,138.76 |

### Reconciliation chain (all VERIFIED to balance — enforce in parser)
```
ΣFD 16,970,358,967.03 + Repos 2,000,000,000 + Debentures 6,603,901,000
  + T-Bond 3,415,950,329                = 28,990,210,296.03  (Total Investments)
Total Investments + Savings 1,239,402,702.93 = 30,229,612,998.96 (Sub Total)
Sub Total + Loans 6,261,934,139.80           = 36,491,547,138.76 (Total Portfolio)
```

### Extra parser gotchas found in the real file
- **Standalone subtotal rows** (col F only; A/B/C empty) — not on the last data row.
- **Repeated header rows** mid-sheet (rows 52–53, 103–104) — skip them.
- **Text date** present: `K36 = '25.03.2022'` (string) alongside real datetimes
  — accept both `dd.mm.yyyy` text and Excel datetime.
- Trailing spaces in institution names; some have suffixes like `HNB (HNB)`,
  `People's Bank (BOC)` (mostly in the stale sheet).
- Stray cells: `Certificate not recd`, `pls update`, and the coupon-note text
  split across col U — all right of the data columns; ignore.
- `Y51 = -250,000,000` is a leftover check-cell, not data.

---

## 4. Report 1 — Schedule C3, "Maturity Date Wise" (FIRST TO BUILD)

**Sample file:** `Page 22 - Sch C3.xlsx` (286 rows).
**Purpose:** Re-sort the whole portfolio by maturity date and group by maturity
year, with a total maturing each year. (Liquidity / maturity ladder.)

### Header
- Org: The Mercantile Service Provident Society
- Title: Investment Portfolio — [as-at date]
- Subtitle: **Maturity Date wise**
- Schedule/Page: **Schedule C3, Page 22**

### Section A — investments (rows with a maturity date)
- **Include:** all investment types that have a maturity date — FD, Repo,
  Debenture, Sustainable Bond, Blue Bond, **GSS Bond**, T/Bond.
  - **CONFIRMED (full report screenshots):** Repo IS included in the table
    (files 705 NSB Repo, 691 NSB Repo, 694 DFCC Bank Repo all appear in Section A).
  - **GSS Bond** is a real type in the data (file 704, DFCC Bank, 11.50%) — was
    not in the original type list; parser must accept it.
- **Exclude from the main table:** Savings A/C and Loans to Members (no maturity).
- **Sort:** ascending by MATURITY DATE.
- **Group:** by maturity **year** (2026 … 2038).
- **Per-year subtotal:** sum of AMOUNT for that year (shown in right-hand column).
- **Columns:** FILE NO, NAME OF INSTITUTION, TYPE OF INVESTMENT, AMOUNT (Rs),
  INT. RATE (%), PERIOD, START DATE, MATURITY DATE.
- Blue separator lines between year groups (visual styling in the original).

**Complete year subtotals (GOLDEN VALUES — from full report screenshots, use for reconciliation tests):**
| Year | Subtotal (Rs) |
|---|---|
| 2026 | 8,422,495,449.95 |
| 2027 | 6,185,574,279.26 |
| 2028 | 3,485,914,306.82 |
| 2029 | 1,795,263,526.00 |
| 2030 | 3,034,662,526.00 |
| 2031 | 3,317,292,526.00 |
| 2032 | 566,952,526.00 |
| 2033 | 284,662,526.00 |
| 2034 | 284,662,526.00 |
| 2035 | 758,742,526.00 |
| 2036 | 284,662,526.00 |
| 2037 | 284,662,526.00 |
| 2038 | 284,662,526.00 |
| **Σ (Total Investments)** | **28,990,210,296.03** |

(Verified: the 13 year subtotals sum exactly to 28,990,210,296.03.)

### Section B — summary footer rows (no maturity columns)
| Label | Amount (Rs) |
|---|---|
| Subtotal (= sum of all year subtotals = Total Investments) | 28,990,210,296.03 |
| Savings A/C - DFCC BANK (carries FILE NO `83`) | 1,239,402,702.93 |
| Loans to Members | 6,261,934,139.80 |
| **Total Portfolio** | **36,491,547,138.76** |

### Layout confirmed from full report screenshots
- The **year label** and **year subtotal** sit in a separate right-hand block
  (cols T/U in the source), vertically centered/merged across each year's rows.
- Within each year, rows are **sorted ascending by maturity date** (confirmed).
- A **footer note** prints at the bottom of the report:
  > Note :- All Treasury Bond Coupon Rates will be
  > 14/09/2023 to 31/12/2026 [= 12%]
  > 01/01/2027 to 31/12/2038 [= 9%]
- Excel's "Page 8 / 9 / 10 / 11" are print-area watermarks; the annual-report
  page number (22) is the configurable header value, independent of these.
- The `INT. RATE (%)` column holds whatever rate applies per row: FDs/Repos show
  interest rate; Debentures and GSS/Blue/Sustainable bonds show their rate;
  plain T/Bonds are typically blank here (their coupon is governed by the note).

### Reconciliation (must pass, else stop with an error)
```
Σ(year subtotals) = 28,990,210,296.03
28,990,210,296.03 + 1,239,402,702.93 + 6,261,934,139.80 = 36,491,547,138.76
```

### Editable fields for Report 1
Minimal — mainly the **as-at date label** and **starting page number** (22).
Most data is driven by the upload.

### Report 1 implementation checklist
1. Parse master sheet → holdings + summary rows.
2. Filter to holdings with a maturity date (exclude Savings/Loans from table).
3. Sort by maturity date.
4. Group by year; sum amount per year.
5. Append summary footer (Savings A/C, Loans, Total Portfolio).
6. Reconcile against master totals (fail loudly on mismatch).
7. Render PDF + Excel (A4, page number, as-at date).

---

## 5. Important environment note
During the chat where this spec was created, the **terminal/execution
environment was non-functional** (no shell commands ran). File editing worked.
A **fresh chat / Cursor restart** is expected to restore the terminal so we can
`git init`, scaffold, install deps, and commit.

---

## 6. Money / correctness rules
- Use **decimal** arithmetic for money (never floats).
- Pin **explicit rounding** rules so table numbers match chart numbers.
- Add **golden-file tests**: known master input → expected report output.

---

## 7. Planned build order (overall project)
1. Backend core: Excel parser + validation + reconciliation.
2. Domain model + calculation layer.
3. Report 1 (Maturity Date Wise) end-to-end → PDF + Excel.
4. React UI: upload → params (page no., as-at date) → generate → download.
5. Reports 2–7 (need samples/screenshots for each).
6. Packaging for local host + LAN access.

---

## 8. Immediate next steps in the NEW chat
1. Confirm the terminal works (`git --version`, `node --version`).
2. `git init` here + `.gitignore` + `README.md` → **commit: "init"**.
3. Scaffold monorepo `/backend` (Node+TS) and `/frontend` (React) → **commit**.
4. Create private GitHub repo `portfolio-report-generator` and push.
5. Build Report 1 backend (parser → calc → reconcile → PDF/Excel), committing
   each layer.

---

## 9. Still needed from the client
- Samples/screenshots for **Reports 2–7** (name, schedule/page, sort/group,
  any extra calculations, any charts).
- ~~Confirm **Repo inclusion** in Report 1.~~ ✅ CONFIRMED included (15 Jun 2026).
- The exact list of **editable calculation fields** per report.
- Branding for PDFs (logo/letterhead/fonts), if any.
- ~~The **original grouped master `.xlsx`**.~~ ✅ RECEIVED & inspected
  (`Inv Portfolio 28.02.2026.xlsx`) — verified structure documented in §3.1.

---

## 10. ACTUAL workbook received — `Page 22 - Sch C3.xlsx` (inspected 15 Jun 2026)

> This is **not** the grouped master. It is the working **Schedule C3 output
> workbook** and contains **3 sheets**. Inspecting it clarified the report set.

### Sheet 1 — `Schedule C3`  →  this IS "Page 22"
- **Title:** "The Mercantile Service Provident Society / Investments to be
  matured in **2026** (**Month wise**)" — marker cell `Page - 22`.
- **IMPORTANT:** Schedule C3 (Page 22) is the **current-year, month-wise**
  report — NOT the multi-year "Maturity Date wise" listing from the screenshots.
  These are **two different reports**.
- Columns: FILE NO | NAME OF INSTITUTION | TYPE OF INVESTMENT | INTEREST RATE (%)
  | PERIOD | MATURITY DATE | AMOUNT (Rs) | **TOTAL AMOUNT (Rs)** (subtotal col,
  populated only on the last row of a group).
- Lists only the holdings maturing in the current year (2026), in maturity-date
  order. `Total (Rs.) = 8,422,495,449.95` (= the 2026 year subtotal).
- Then a **`Summary` cross-tab** (this likely drives a CHART):
  rows = months that have maturities (March, April, June, July, August,
  September); columns = **Fixed Deposits | Repos | Debentures | Total**.
  Column totals row: FDs 5,668,195,449.95 | Repos 2,000,000,000 |
  Debentures 754,300,000 | **Total 8,422,495,449.95**.

### Sheet 2 — `Calculation-Current & whole yea`  →  the "Maturity Date wise" report
- **Title:** "Investment Portfolio - 28th February 2026 / Maturity Date wise"
  (this is the source of the multi-year screenshots).
- This sheet is effectively the **parsed domain model**: one row per holding,
  already sorted ascending by maturity date.
- Richer columns than the report shows: FILE NO | NAME OF INSTITUTION | TYPE OF
  INVESTMENT | **ACCOUNT NO. / ISIN NO.** | AMOUNT (Rs) | **ISIN No.** | INT.
  RATE (%) | PERIOD | **COUPON RATE (%)** | START DATE | MATURITY DATE.
  - T/Bonds carry an **ISIN** (e.g. `LKK00427C155`) and `COUPON RATE = 0.12`,
    with INT. RATE blank — confirms why the report's rate column is blank for them.
- Year + year-subtotal live in side columns (`T`=year, `U`=subtotal), merged
  vertically over each year group.
- Footer rows: Total Investments `28,990,210,296.03`; Savings A/C - DFCC BANK
  (FILE 83) `1,239,402,702.93`; Loans to Members `6,261,934,139.80`;
  Total Portfolio `36,491,547,138.76`; plus the T/Bond coupon-rate note.

### Sheet 3 — `Calculation whole year`  →  PRIOR-PERIOD snapshot
- **Title:** "Investment Portfolio - **15th August 2025**" (older as-at date).
- Same shape as Sheet 2 but for a prior period; **totals differ** (Savings
  1,659,476,448; Loans 5,876,876,720; grand total 35,033,702,464.03) and it
  includes a few extra holdings that had already matured by Feb 2026.
- Here T/Bonds are booked under a single institution **"Acuity Sec (HNB/DFCC)"**,
  whereas Sheet 2 splits them across Commercial/HNB Securities/NSB/People's.
  → **Institution naming is not stable across periods** — parser must tolerate this.

### Data-quality quirks to handle
- Stray annotation cells (e.g. `Certificate not recd`, `pls update`) sit beside
  data rows — ignore non-schema columns.
- One maturity-date inconsistency for file 687 (Seylan Debenture): `2035-07-18`
  in Sheet 2 vs `2035-07-08` in Sheet 3.
- "T/Bond" coupon (0.12) is stored as a fraction; INT. RATE values are whole
  percents (e.g. 7.6). Normalise units in the model.

### Key open question raised by this file
We have been calling Report 1 "Schedule C3 — Maturity Date wise", but the actual
**Schedule C3 / Page 22** is the *month-wise current-year* report (Sheet 1).
The multi-year *Maturity Date wise* listing (screenshots / Sheet 2) is a
**separate** report on a different page. Need the client to confirm which is
"Report 1" to build first, and the page number / schedule code for the other.
