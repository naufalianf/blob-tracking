// Tes tampilan: jalankan alur lengkap di Chrome headless (ukuran HP) dan simpan screenshot tiap langkah.
// Pakai: node ui-test.mjs <video> <folderOutput> [lebar] [tinggi]
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const video = path.resolve(process.argv[2] || path.join(root, "tests", "sample-720p.mp4"));
const out = path.resolve(process.argv[3] || path.join(root, "tests", "out-ui")); fs.mkdirSync(out, { recursive: true });
const vw = Number(process.argv[4] || 390), vh = Number(process.argv[5] || 844);
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".ttf": "font/ttf", ".woff2": "font/woff2", ".css": "text/css", ".mp4": "video/mp4" };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname === "/" ? "/index.html" : new URL(req.url, "http://x").pathname));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end("404"); }
  res.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(res);
}).listen(0);
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on("console", m => { if (m.type() === "error") errs.push(m.text()); }); page.on("pageerror", e => errs.push("PAGEERROR " + e.message));
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForTimeout(800);
const shot = async n => { await page.screenshot({ path: path.join(out, n + ".png") }); console.log("shot", n); };
await shot("1-top");
await page.screenshot({ path: path.join(out, "1-full.png"), fullPage: true });
await page.setInputFiles("#file", video);
await page.waitForSelector('[data-for="setup"]:not([hidden])');
await page.waitForTimeout(500);
await shot("2-setup"); await page.screenshot({ path: path.join(out, "2-setup-full.png"), fullPage: true });
await page.click("#btn-preview");
await page.waitForSelector('[data-for="working"]:not([hidden])'); await page.waitForTimeout(2500); await shot("3-working");
await page.waitForSelector('[data-for="setup"]:not([hidden])', { timeout: 120000 });
await page.waitForTimeout(600); await shot("4-preview-ready");
await page.click("#btn-run");
await page.waitForSelector('[data-for="done"]:not([hidden])', { timeout: 600000 });
await page.waitForTimeout(600); await shot("5-done"); await page.screenshot({ path: path.join(out, "5-done-full.png"), fullPage: true });
console.log("stats:", (await page.textContent("#stats")).replace(/\s+/g, " "));
console.log("errors:", JSON.stringify(errs));
await browser.close(); server.close();
