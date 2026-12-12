import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
const root = new URL("../icons/", import.meta.url);
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
for (const [src, size, out] of [["icon.svg",192,"icon-192.png"],["icon.svg",512,"icon-512.png"],["icon-maskable.svg",512,"icon-maskable-512.png"]]) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  const svg = fs.readFileSync(new URL(src, root), "utf8");
  await p.setContent(`<body style="margin:0">${svg.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body>`);
  await p.screenshot({ path: fileURLToPath(new URL(out, root)) });
}
await b.close();
