// Copies pipeline results into web/public/data.
// Real tree if ../artifacts/manifest.json exists, otherwise ../artifacts/_fixtures.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = resolve(web, "..", "artifacts");
const fixtures = join(artifacts, "_fixtures");
const real = existsSync(join(artifacts, "manifest.json"));
const src = real ? artifacts : fixtures;
const dest = join(web, "public", "data");

if (!existsSync(join(src, "manifest.json"))) {
  console.error(`[sync-data] no manifest.json in ${src}; nothing copied`);
  process.exit(1);
}

rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
cpSync(src, dest, {
  recursive: true,
  // When copying the real tree, leave the fixtures behind.
  filter: (p) => !real || !(p === fixtures || p.startsWith(fixtures + sep)),
});
writeFileSync(
  join(dest, "_sync.json"),
  JSON.stringify(
    {
      source: real ? "artifacts" : "artifacts/_fixtures",
      synced_at: new Date().toISOString(),
      has_report_pdf: existsSync(join(dest, "report", "report.pdf")),
    },
    null,
    2,
  ),
);
console.log(`[sync-data] ${real ? "REAL results" : "fixtures (mock)"}: ${src} -> ${dest}`);
