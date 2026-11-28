// Copies deck/data.json into deck/data.js so the deck also works when index.html is opened
// straight from disk (browsers block fetch() of local files). Run after every edit of data.json.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const deck = join(dirname(fileURLToPath(import.meta.url)), "..", "deck");
const data = JSON.parse(readFileSync(join(deck, "data.json"), "utf8")); // fails loudly on bad JSON
writeFileSync(join(deck, "data.js"), "// GENERATED from data.json by tools/sync-data.mjs. Do not edit.\nwindow.SMP_DATA = " + JSON.stringify(data, null, 2) + ";\n");

const tbd = [];
(function walk(o, p) {
  if (o && typeof o === "object") { for (const k of Object.keys(o)) if (!k.startsWith("_") && k !== "boxes") walk(o[k], p ? p + "." + k : k); }
  else if (o == null || /^\s*TBD/i.test(String(o)) || o === "Name Surname") tbd.push(p);
})(data, "");
console.log("data.js written. provenance=" + data.provenance + (tbd.length ? "\nStill placeholder (" + tbd.length + "): " + tbd.join(", ") : "\nNo placeholders left."));
