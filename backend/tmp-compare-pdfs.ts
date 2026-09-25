import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
const { PDFParse } = require('pdf-parse');
async function text(p: string) {
  const buf = await readFile(p);
  const parser = new PDFParse({ data: buf });
  const r = await parser.getText();
  return r.text ?? '';
}
const dir = resolve('../samples/comparison/maturity datewise comparison');
const itmsPath = resolve(dir, 'Maturity-Date-wise(itms connected generation).pdf');
const excelPath = resolve(dir, 'Maturity-Date-wise(portfolio upload generated).pdf');
const itms = await text(itmsPath);
const excel = await text(excelPath);
function summarize(label: string, t: string) {
  const types = { FD: 0, Repo: 0, Debenture: 0, 'T/Bond': 0, other: 0 };
  const lines = t.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    if (/\bFD\b/.test(line)) types.FD++;
    else if (/\bRepo\b/i.test(line)) types.Repo++;
    else if (/Debenture/i.test(line)) types.Debenture++;
    else if (/T\/Bond|T-Bond|Treasury/i.test(line)) types['T/Bond']++;
  }
  console.log('---', label);
  console.log('chars', t.length, 'lines', lines.length);
  console.log('type line hits', types);
  console.log(lines.slice(0, 40).join('\n'));
  console.log('...');
  // unique type tokens near amounts
  const instTypes = new Set<string>();
  for (const line of lines) {
    const m = line.match(/\b(FD|Repo|Debenture|T\/Bond)\b/);
    if (m) instTypes.add(m[1]);
  }
  console.log('unique types seen:', [...instTypes].join(', ') || '(none)');
}
summarize('ITMS', itms);
summarize('EXCEL', excel);
