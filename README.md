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

React is a thin layer over the engine. No database — upload, generate, download.

## Monorepo layout

```
/backend     Node.js + TypeScript core engine + (later) HTTP server
/frontend    React (Vite) upload → params → generate → download UI
/samples     Local-only sample workbooks (git-ignored; real financial data)
```

## Prerequisites

- Node.js >= 20
- npm >= 10

## Getting started

```bash
npm install            # installs all workspaces
npm run dev            # API on :4000 + UI on :5173 (opens browser)
npm run build -w backend
npm test -w backend
```

`npm run dev` must be run from the **repository root** (or `frontend/` — same script starts API + UI). Running only `vite` in `frontend/` without the API causes `ECONNREFUSED` on `/api/*`.

## Data security

Real client workbooks contain sensitive financial data and are **git-ignored**
(`*.xlsx`). Keep sample files under `/samples/` locally; they are never
committed. The app is designed to run **offline on a single host**.

## Reports

1. **Schedule C3 — "Investments to be matured in <year> (Month wise)"** (first)
2. Maturity Date wise (multi-year)
3. Reports 3–7 (TBD — awaiting samples)
