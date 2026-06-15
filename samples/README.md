# Samples (local only)

This folder holds real/sample client workbooks used for development and
golden-file tests. **These files are git-ignored** because they contain
sensitive financial data — they are never committed.

Expected files (place them here locally):

| File | Role |
|---|---|
| `Inv Portfolio 28.02.2026.xlsx` | Master input (parse the `Schedule - B` sheet) |
| `Page 22 - Sch C3.xlsx` | Reference output: Schedule C3 (month-wise) + calc sheets |

If these files are absent, the golden-file tests are skipped automatically.
