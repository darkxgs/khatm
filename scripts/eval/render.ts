// Turns the generated invoices into files: clean PDFs, and JPEG "photos"
// (tilted, slightly soft, on a desk, compressed) like a phone camera makes.
//
//   npx tsx scripts/eval/render.ts [count]
//
// Writes eval/out/<id>.pdf|.jpg and eval/out/cases.json (the right answers).
// Needs Playwright's Chromium: `npx playwright install chromium` once.

import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { makeCases } from "./cases";

const OUT = resolve("eval/out");
const font = (pkg: string, file: string) => pathToFileURL(resolve("node_modules/@fontsource-variable", pkg, "files", file)).href;
const FONT_AR = font("noto-kufi-arabic", "noto-kufi-arabic-arabic-wght-normal.woff2");
const FONT_EN = font("manrope", "manrope-latin-wght-normal.woff2");

async function main() {
  const n = Number(process.argv[2] ?? 50);
  const cases = makeCases(n);
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  for (const c of cases) {
    const html = c.html.replace("__FONT_AR__", FONT_AR).replace("__FONT_EN__", FONT_EN);
    const src = join(OUT, `${c.id}.html`);
    await writeFile(src, html);
    await page.goto(pathToFileURL(src).href);
    await page.evaluate(() => document.fonts.ready);
    if (c.format === "pdf") {
      await page.pdf({ path: join(OUT, `${c.id}.pdf`), format: c.layout === "receipt" ? undefined : "A4", width: c.layout === "receipt" ? "80mm" : undefined, height: c.layout === "receipt" ? "200mm" : undefined, printBackground: true });
    } else {
      // A photo: the page on a desk, turned a little, with uneven light and some blur.
      const tilt = ((Number(c.id) * 37) % 7) - 3;
      await page.evaluate((deg) => {
        const sheet = document.body.firstElementChild as HTMLElement;
        document.body.style.cssText = "margin:0;padding:60px;background:radial-gradient(circle at 30% 20%,#c9b79a,#8a7457);display:inline-block";
        sheet.style.cssText += `;background:linear-gradient(115deg,#fffdf8,#f1ece2 70%,#e4ddd0);transform:rotate(${deg}deg);box-shadow:0 18px 40px rgba(0,0,0,.35);filter:blur(0.45px) contrast(0.92) brightness(0.97)`;
      }, tilt);
      const body = await page.$("body");
      await body!.screenshot({ path: join(OUT, `${c.id}.jpg`), type: "jpeg", quality: 62 });
    }
  }
  await browser.close();
  await writeFile(join(OUT, "cases.json"), JSON.stringify(cases.map((c) => ({ id: c.id, layout: c.layout, format: c.format, truth: c.truth, file: `${c.id}.${c.format === "pdf" ? "pdf" : "jpg"}` })), null, 2));
  console.log(`Wrote ${cases.length} invoices to ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
