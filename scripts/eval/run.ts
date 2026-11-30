// Measures invoice import: runs every generated invoice through readInvoice
// (the same function the app uses) and compares each field with the answer.
//
//   npx tsx scripts/eval/render.ts          # once, makes eval/out
//   ANTHROPIC_API_KEY=... npx tsx scripts/eval/run.ts [--limit 10] [--concurrency 4]
//
// Costs real money: roughly a few US cents per invoice. Writes eval/RESULTS.md
// and eval/out/results.json.

import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { readInvoice, readerConfigured, READER_MODEL, type MediaType } from "../../src/lib/invoice-reader";
import { checkPurchase, PURCHASE_FIELDS, sameValue, type PurchaseField, type PurchaseFields } from "../../src/lib/purchase";
import { BUYER, type Format, type Layout } from "./cases";

type Row = {
  id: string;
  layout: Layout;
  format: Format;
  ok: boolean;
  error?: string;
  wrong: PurchaseField[];
  got?: PurchaseFields;
  want: PurchaseFields;
  flagged: boolean;
  seconds: number;
  costUsd: number | null;
};

const OUT = resolve("eval/out");
const arg = (name: string, d: number) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : d;
};

async function main() {
  if (!readerConfigured()) {
    console.error("Set ANTHROPIC_API_KEY first. Each run costs a few cents per invoice.");
    process.exit(1);
  }
  const cases = JSON.parse(await readFile(join(OUT, "cases.json"), "utf8")) as { id: string; layout: Layout; format: Format; truth: PurchaseFields; file: string }[];
  const todo = cases.slice(0, arg("limit", cases.length));
  const rows: Row[] = [];
  let next = 0;

  async function worker() {
    while (next < todo.length) {
      const c = todo[next++];
      const bytes = await readFile(join(OUT, c.file));
      const mediaType: MediaType = c.file.endsWith(".pdf") ? "application/pdf" : "image/jpeg";
      const t0 = performance.now();
      const res = await readInvoice({ bytes, mediaType }, { name: BUYER.nameEn, vatNumber: BUYER.vat });
      const seconds = (performance.now() - t0) / 1000;
      if (!res.ok) {
        rows.push({ id: c.id, layout: c.layout, format: c.format, ok: false, error: `${res.reason} ${res.detail ?? ""}`.trim(), wrong: [...PURCHASE_FIELDS], want: c.truth, flagged: true, seconds, costUsd: null });
      } else {
        const wrong = PURCHASE_FIELDS.filter((f) => !sameValue(f, res.fields[f], c.truth[f]));
        const flags = checkPurchase(res.fields, { today: "2026-12-31", ownVat: BUYER.vat });
        rows.push({ id: c.id, layout: c.layout, format: c.format, ok: true, wrong, got: res.fields, want: c.truth, flagged: flags.length > 0, seconds, costUsd: res.costUsd });
      }
      const r = rows[rows.length - 1];
      console.log(`${r.id} ${r.layout.padEnd(9)} ${r.format.padEnd(5)} ${r.ok ? (r.wrong.length ? `wrong: ${r.wrong.join(", ")}` : "all correct") : `error: ${r.error}`}${r.flagged ? " [flagged]" : ""}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(arg("concurrency", 4), todo.length) }, worker));
  rows.sort((a, b) => a.id.localeCompare(b.id));

  const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "n/a");
  const n = rows.length;
  const perfect = rows.filter((r) => r.ok && r.wrong.length === 0).length;
  const fieldTotal = n * PURCHASE_FIELDS.length;
  const fieldRight = rows.reduce((a, r) => a + PURCHASE_FIELDS.length - r.wrong.length, 0);
  const AMOUNT: PurchaseField[] = ["subtotal", "vat", "total"];
  const amountWrong = rows.filter((r) => r.ok && r.wrong.some((f) => AMOUNT.includes(f)));
  const caught = amountWrong.filter((r) => r.flagged).length;
  const anyWrong = rows.filter((r) => r.wrong.length > 0);
  const anyCaught = anyWrong.filter((r) => r.flagged).length;
  const costs = rows.map((r) => r.costUsd).filter((c): c is number => c !== null);
  const totalCost = costs.reduce((a, c) => a + c, 0);
  const secs = rows.map((r) => r.seconds).sort((a, b) => a - b);
  const q = (p: number) => secs[Math.min(secs.length - 1, Math.floor(p * secs.length))];

  const group = <K extends "layout" | "format">(key: K) =>
    [...new Set(rows.map((r) => r[key]))].map((v) => {
      const rs = rows.filter((r) => r[key] === v);
      return `| ${v} | ${rs.length} | ${pct(rs.filter((r) => r.ok && !r.wrong.length).length, rs.length)} | ${pct(rs.reduce((a, r) => a + PURCHASE_FIELDS.length - r.wrong.length, 0), rs.length * PURCHASE_FIELDS.length)} |`;
    });

  const md = `# Invoice import: measured accuracy

Run on ${new Date().toISOString().slice(0, 10)} with \`${READER_MODEL}\` over ${n} generated supplier invoices (\`scripts/eval\`). The invoices are made up but laid out like real Saudi ones; see the README for what makes them hard. A field counts as right only if it matches exactly after normalising spacing, case, Arabic letter forms and digits; amounts and dates must match to the halala and the day.

| | |
|---|---|
| Invoices with every field right | **${perfect} of ${n} (${pct(perfect, n)})** |
| Fields right | ${fieldRight} of ${fieldTotal} (${pct(fieldRight, fieldTotal)}) |
| Invoices with a wrong amount that Khatm's own checks flagged | ${caught} of ${amountWrong.length} |
| Invoices with any wrong field that were flagged | ${anyCaught} of ${anyWrong.length} |
| Failed to read | ${rows.filter((r) => !r.ok).length} |
| Cost | $${totalCost.toFixed(2)} in total, $${(costs.length ? totalCost / costs.length : 0).toFixed(4)} per invoice |
| Time per invoice | ${q(0.5).toFixed(1)} s median, ${q(0.9).toFixed(1)} s at the 90th percentile |

## By field

| Field | Right |
|---|---|
${PURCHASE_FIELDS.map((f) => `| ${f} | ${pct(rows.filter((r) => !r.wrong.includes(f)).length, n)} |`).join("\n")}

## By layout

| Layout | Invoices | All fields right | Fields right |
|---|---|---|---|
${group("layout").join("\n")}

## By format

| Format | Invoices | All fields right | Fields right |
|---|---|---|---|
${group("format").join("\n")}

## Misses

${
  anyWrong.length
    ? anyWrong
        .map((r) => `- **${r.id}** (${r.layout}, ${r.format})${r.flagged ? ", flagged" : ""}: ${r.ok ? r.wrong.map((f) => `${f} read as \`${r.got?.[f] ?? "null"}\`, should be \`${r.want[f] ?? "null"}\``).join("; ") : r.error}`)
        .join("\n")
    : "None."
}
`;
  await writeFile(resolve("eval/RESULTS.md"), md);
  await writeFile(join(OUT, "results.json"), JSON.stringify(rows, null, 2));
  console.log(`\n${md}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
