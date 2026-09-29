# Portfolio Report Generator

Internal tool for **The Mercantile Service Provident Society** that turns the
fixed-structure master investment portfolio Excel file into print-ready
**PDF + Excel** reports for the annual Board report.

> Full spec, decisions, input contract, and golden values live in
> [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md). Read it first.

## Architecture

UI-independent core engine:

```
Master Excel  →  parse  →  validate / reconcile  →  domain model
              →  calculate  →  compose report  →  render (PDF / Excel)
```

This repository is the **API only**. The React UI lives in a separate frontend repo.

No database — upload or ITMS login → generate → download.

## Layout

```
/backend     Node.js + TypeScript report engine and HTTP API (port 4000)
/samples     Local-only sample workbooks (git-ignored)
```

ITMS is a separate hosted system. This API calls it over HTTP (`ITMS_BASE_URL`).

## Prerequisites

- Node.js >= 20
- npm >= 10

## Getting started

```bash
npm install
npm run dev      # API on http://127.0.0.1:4000
npm run build
npm test
```

Copy `backend/.env.example` to `backend/.env`. For AWS hosting set at least:

| Variable | Purpose |
|---|---|
| `ITMS_BASE_URL` | ITMS API base (e.g. API Gateway URL), **not** `127.0.0.1` unless ITMS is on the same host |
| `CORS_ORIGIN` | Amplify / frontend origin(s); exposes `Content-Disposition` and convert headers to the browser |
| `PYTHON_PATH` | `python3` on Ubuntu EC2 (used by portfolio convert) |

Locally the frontend proxies `/api` to this server on port 4000. Hosted frontend sets `VITE_API_URL` to **this** API’s public URL (not the ITMS URL).

## Data security

Real client workbooks contain sensitive financial data and are **git-ignored**
(`*.xlsx`). Keep sample files under `/samples/` locally; they are never
committed. The app is designed to run **offline on a single host**.

## Reports

1. **Schedule C3 — "Investments to be matured in <year> (Month wise)"** (first)
2. Maturity Date wise (multi-year)
3. Reports 3–7 (TBD — awaiting samples)
