#!/usr/bin/env node
/** Lays the pictures `npm run shots` took side by side: one sheet per size and theme. */
import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const dir = path.resolve("build/shots", process.env.SHOTS ?? "now");
const out = path.join(dir, "sheets");
const shots = (await readdir(dir)).filter((file) => file.endsWith(".jpg")).sort();
const sheets = Map.groupBy(shots, (file) => file.match(/-(\d+-(?:light|dark))\.jpg$/)[1]);

await mkdir(out, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
await page.goto(pathToFileURL(dir + path.sep).href);
for (const [sheet, files] of sheets) {
  const columns = sheet.startsWith("390") ? 9 : 6;
  await page.setContent(
    `<style>body{margin:8px;display:grid;grid-template-columns:repeat(${columns},1fr);gap:8px;font:11px sans-serif}
     figure{margin:0}img{width:100%;border:1px solid #999}</style>` +
      files.map((file) => `<figure><img src="${pathToFileURL(path.join(dir, file)).href}">${file.replace(`-${sheet}.jpg`, "")}</figure>`).join(""),
    { waitUntil: "load" },
  );
  await page.screenshot({ path: path.join(out, `${sheet}.jpg`), type: "jpeg", quality: 60, fullPage: true });
}
await browser.close();
console.log(`${shots.length} pictures, ${sheets.size} sheets in ${path.relative(".", out)}`);
