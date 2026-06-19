import { createServer } from "./app.js";

const PORT = Number(process.env.PORT ?? 4000);
const HOST = process.env.HOST ?? "0.0.0.0";

const app = createServer();
app.listen(PORT, HOST, () => {
  console.log(`Portfolio Report Generator API listening on http://${HOST}:${PORT}`);
  console.log(`  Health:   GET  /api/health`);
  console.log(`  Preview:  POST /api/reports/schedule-c3/preview  (multipart: master=<xlsx>)`);
  console.log(`  Generate: POST /api/reports/schedule-c3?format=pdf|xlsx`);
});
