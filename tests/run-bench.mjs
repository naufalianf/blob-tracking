// Tes otomatis Fase 0: buka index.html di Chrome headless, proses video contoh, cetak hasil.
// Pakai: node run-bench.mjs <video> [detik] [folderOutput]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const video = path.resolve(process.argv[2] || path.join(root, "tests", "sample-720p.mp4"));
const limit = process.argv[3] || "10";
const outDir = process.argv[4] || path.join(root, "tests", "out");
const resOpt = process.argv[5] || "asli";
const fpsOpt = process.argv[6] || "30";
fs.mkdirSync(outDir, { recursive: true });

const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".ttf": "font/ttf", ".css": "text/css", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end("404"); }
  res.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
}).listen(0);
const port = server.address().port;

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
page.on("console", m => { if (m.type() === "error") console.log("[console.error]", m.text()); });
page.on("pageerror", e => console.log("[pageerror]", e.message));
await page.goto(`http://localhost:${port}/index.html`);
await page.setInputFiles("#file", video);
await page.selectOption("#limit", limit);
await page.selectOption("#res", resOpt);
await page.selectOption("#fps", fpsOpt);
await page.click("#run");
const prog = setInterval(async () => {
  try { const t = await page.evaluate(() => document.getElementById("log").textContent.split("\n")[0]); console.log(new Date().toLocaleTimeString(), t); } catch {}
}, 20000);
await page.waitForFunction(() => window.__bench?.done === true, null, { timeout: 600000 });
clearInterval(prog);
const { result, error } = await page.evaluate(() => window.__bench);
if (error) { console.log("ERROR:", error); }
else {
  console.log(JSON.stringify(result, null, 2));
  const href = await page.getAttribute("#dl", "href");
  const b64 = await page.evaluate(async h => {
    const blob = await (await fetch(h)).blob();
    return await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(",")[1]); f.readAsDataURL(blob); });
  }, href);
  fs.writeFileSync(path.join(outDir, "result.mp4"), Buffer.from(b64, "base64"));
  console.log("Disimpan:", path.join(outDir, "result.mp4"));
}
await page.screenshot({ path: path.join(outDir, "page.png") });
await browser.close();
server.close();
process.exit(error ? 1 : 0);
