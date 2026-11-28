// Markdown -> A4 PDF with the system Chrome. Usage: node tools/md2pdf.mjs in.md out.pdf
import { chromium } from "playwright-core";
import { marked } from "marked";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const [src, dst] = process.argv.slice(2).map((p) => resolve(p));
const body = marked.parse(readFileSync(src, "utf8"));
const html = `<!doctype html><meta charset="utf-8"><style>
  @page { size: A4; margin: 12mm 14mm; }
  body { font: 9.1pt/1.33 "Helvetica Neue", Arial, sans-serif; color: #111; }
  h1 { font-size: 17pt; margin: 0 0 2pt; } h2 { font-size: 11.5pt; margin: 10pt 0 3pt; border-bottom: 0.6pt solid #999; padding-bottom: 1pt; }
  p { margin: 0 0 5pt; } ul, ol { margin: 0 0 5pt 14pt; padding: 0; } li { margin-bottom: 1.5pt; }
  table { border-collapse: collapse; width: 100%; margin: 3pt 0 6pt; font-size: 8.5pt; } th, td { border: 0.5pt solid #999; padding: 2.5pt 4pt; text-align: left; vertical-align: top; }
  th { background: #eee; } code { font-size: 8.6pt; } em { color: #444; }
</style>${body}`;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
await page.setContent(html);
const pdf = await page.pdf({ path: dst, format: "A4", printBackground: true });
await browser.close();
const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
console.log(dst + ": " + pages + " page(s)");
