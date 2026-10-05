import "dotenv/config";
import { createServer } from "./app.js";

const PORT = Number(process.env.PORT ?? 4000);
const HOST = process.env.HOST ?? "0.0.0.0";

const app = createServer();
app.listen(PORT, HOST, () => {
  console.log(`Portfolio Report Generator API listening on http://${HOST}:${PORT}`);
  console.log(`  Health:   GET  /api/health`);
  console.log(`  Preview:  POST /api/reports/schedule-c3/preview`);
  console.log(`  Generate: POST /api/reports/schedule-c3?format=pdf|xlsx`);
  console.log(`  Preview:  POST /api/reports/maturity-wise/preview`);
  console.log(`  Generate: POST /api/reports/maturity-wise?format=pdf|xlsx`);
  console.log(`  Preview:  POST /api/reports/investment-maturities/preview`);
  console.log(`  Generate: POST /api/reports/investment-maturities?format=pdf|xlsx`);
  console.log(`  Preview:  POST /api/reports/investment-maturities-monthwise/preview`);
  console.log(`  Generate: POST /api/reports/investment-maturities-monthwise?format=pdf|xlsx`);
  console.log(`  Preview:  POST /api/reports/month-maturity-summary/preview`);
  console.log(`  Generate: POST /api/reports/month-maturity-summary?format=pdf|xlsx`);
  console.log(`  Preview:  POST /api/reports/schedule-c5/preview`);
  console.log(`  Generate: POST /api/reports/schedule-c5?format=pdf|xlsx`);
  console.log(`  Preview:  POST /api/reports/schedule-c6/preview`);
  console.log(`  Generate: POST /api/reports/schedule-c6?format=pdf|xlsx`);
  console.log(`  Preview:  POST /api/reports/schedule-c6i/preview`);
  console.log(`  Generate: POST /api/reports/schedule-c6i?format=pdf|xlsx`);
  console.log(`  Preview:  POST /api/reports/portfolio-share/preview`);
  console.log(`  Generate: POST /api/reports/portfolio-share?format=pdf|xlsx`);
  console.log(`  Preview:  POST /api/reports/schedule-c4/preview`);
  console.log(`  Generate: POST /api/reports/schedule-c4?format=pdf|xlsx`);
  console.log(`  Inspect:  POST /api/portfolio/convert/inspect`);
  console.log(`  Convert:  POST /api/portfolio/convert`);
  console.log(`  ITMS:     GET  /api/itms/health`);
  console.log(`  ITMS:     POST /api/itms/login`);
  console.log(`  ITMS:     POST /api/portfolio/itms/inspect`);
  console.log(`  ITMS C5:  POST /api/reports/schedule-c5/itms/preview`);
  console.log(`  ITMS C5:  POST /api/reports/schedule-c5/itms?format=pdf|xlsx`);
});
