# Frontend

React (Vite + TypeScript) UI: upload master workbook → set report options → preview / download PDF or Excel.

## Development

The UI proxies `/api` to the backend on **port 4000**. Both must be running.

From **this folder** or the **repo root**:

```bash
npm run dev
```

That starts the API (`tsx watch` on port 4000), waits for `/api/health`, then opens Vite on http://localhost:5173.

### Two terminals (optional)

```bash
# Terminal 1 — from repo root
npm run dev:server -w backend

# Terminal 2 — frontend only (no API auto-start)
npm run dev:vite-only
```
