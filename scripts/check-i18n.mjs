#!/usr/bin/env node
/**
 * i18n consistency check (run in CI: `npm run check:i18n`).
 *
 * 1. Every locale has exactly the same keys as es.json (the source locale).
 * 2. No translation is empty.
 * 3. {placeholders} and <tags> match the Spanish string.
 * 4. Every literal key used in the code, t("a.b.c"), exists in es.json.
 *
 * Exits with code 1 and a list of problems if anything fails.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const LOCALES = ["es", "en", "nl", "fr", "de"];
const SOURCE = "es";
const CODE_DIRS = ["app", "components", "lib"];

function flatten(obj, prefix = "", out = new Map()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) flatten(v, key, out);
    else out.set(key, v);
  }
  return out;
}

const tokens = (s) =>
  [...String(s).matchAll(/\{(\w+)\}|<\/?(\w+)>/g)].map((m) => m[0]).sort().join(" ");

const dicts = Object.fromEntries(
  LOCALES.map((l) => [l, flatten(JSON.parse(fs.readFileSync(path.join(ROOT, "locales", `${l}.json`), "utf8")))])
);
const source = dicts[SOURCE];
const problems = [];

for (const locale of LOCALES) {
  const dict = dicts[locale];
  for (const key of source.keys()) {
    if (!dict.has(key)) problems.push(`[${locale}] missing key: ${key}`);
  }
  for (const [key, value] of dict) {
    if (!source.has(key)) problems.push(`[${locale}] extra key not in ${SOURCE}.json: ${key}`);
    if (typeof value === "string" && value.trim() === "") problems.push(`[${locale}] empty value: ${key}`);
    if (locale !== SOURCE && source.has(key) && typeof value === "string" && tokens(value) !== tokens(source.get(key))) {
      problems.push(`[${locale}] placeholders differ from ${SOURCE} in ${key}: "${tokens(value)}" vs "${tokens(source.get(key))}"`);
    }
  }
}

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (/\.(tsx?|jsx?)$/.test(entry.name)) yield full;
  }
}

let usedKeys = 0;
for (const dir of CODE_DIRS) {
  for (const file of walk(path.join(ROOT, dir))) {
    const code = fs.readFileSync(file, "utf8");
    for (const m of code.matchAll(/\bt\(\s*["']([a-z_]+(?:\.[A-Za-z0-9_]+)+)["']/g)) {
      usedKeys++;
      if (!source.has(m[1])) {
        problems.push(`[code] ${path.relative(ROOT, file)} uses missing key: ${m[1]}`);
      }
    }
  }
}

if (problems.length) {
  console.error(`i18n check failed (${problems.length} problems):\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(`i18n OK: ${source.size} keys × ${LOCALES.length} locales, ${usedKeys} literal key usages checked.`);
