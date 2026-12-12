// app.js — logika tampilan: pilih video -> atur -> proses -> simpan.
import * as engine from "./engine.js";
import { startHero } from "./hero.js";

const $ = (s, r = document) => r.querySelector(s);
const app = $("#app");
const el = {
  file: $("#file"), drop: $("#drop"), dropSub: $("#drop-sub"),
  player: $("#player"), fileName: $("#file-name"), fileMeta: $("#file-meta"), change: $("#change-file"),
  segSeconds: $("#seg-seconds"), segSize: $("#seg-size"), segFps: $("#seg-fps"),
  gSize: $("#g-size"), gFps: $("#g-fps"), hintSize: $("#hint-size"), hintFps: $("#hint-fps"),
  summary: $("#summary"), btnPreview: $("#btn-preview"), btnRun: $("#btn-run"),
  workKind: $("#work-kind"), pct: $("#pct"), bar: $("#bar"), barFill: $("#bar-fill"),
  wFrames: $("#w-frames"), wEta: $("#w-eta"), wSpeed: $("#w-speed"), btnCancel: $("#btn-cancel"),
  result: $("#result"), stats: $("#stats"), btnDownload: $("#btn-download"), btnShare: $("#btn-share"),
  btnTweak: $("#btn-tweak"), btnNew: $("#btn-new"),
  notice: $("#notice"), noticeText: $("#notice-text"), noticeClose: $("#notice-close"),
  tabs: [...document.querySelectorAll(".tab")], resetLook: $("#reset-look"),
};

const LOOK_DEFAULT = { labels: 55, invert: 18, screen: 70 };   // persen
const st = {
  file: null, info: null, urls: { src: null, preview: null, result: null },
  seconds: null, saveSize: false, cap30: true, look: { ...LOOK_DEFAULT },
  msPerFrame: null, job: null, kind: null, resultBlob: null, resultName: "",
};

/* ---------- util ---------- */
const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const mb = n => `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`;
const dur = s => s < 90 ? `${Math.max(1, Math.round(s))} detik` : `${Math.round(s / 60)} menit`;
const revoke = k => { if (st.urls[k]) { URL.revokeObjectURL(st.urls[k]); st.urls[k] = null; } };
const STEP = { pick: 1, setup: 2, working: 3, done: 4 };

function showNotice(msg) { el.noticeText.textContent = msg; el.notice.hidden = false; }
el.noticeClose.addEventListener("click", () => { el.notice.hidden = true; });

function setView(v, { scroll = true } = {}) {
  app.dataset.view = v;
  document.querySelectorAll(".view").forEach(s => { s.hidden = s.dataset.for !== v; });
  document.querySelectorAll(".stepper li").forEach(li => {
    const n = Number(li.dataset.step);
    li.classList.toggle("is-on", n === STEP[v]);
    li.classList.toggle("is-done", n < STEP[v]);
    if (n === STEP[v]) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
  });
  if (scroll) app.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

function setBusy(on) {
  document.body.dataset.busy = on ? "1" : "0";
  window.dispatchEvent(new Event("blobtrack:busy"));
}

/* ---------- 1. pilih video ---------- */
if (!engine.supported()) {
  el.file.disabled = true;
  el.dropSub.textContent = "Browser ini belum mendukung. Buka lewat Chrome versi terbaru.";
  showNotice("Browser ini belum mendukung pemrosesan video (WebCodecs). Buka halaman ini di Chrome versi terbaru, di Android atau komputer.");
} else {
  // Mulai muat OpenCV (±10 MB) saat browser senggang, supaya siap begitu video dipilih.
  (window.requestIdleCallback || (f => setTimeout(f, 1500)))(() => engine.warmUp().catch(() => {}));
}

el.file.addEventListener("change", () => { const f = el.file.files[0]; if (f) openFile(f); });
["dragenter", "dragover"].forEach(t => el.drop.addEventListener(t, e => { e.preventDefault(); el.drop.classList.add("is-over"); }));
["dragleave", "drop"].forEach(t => el.drop.addEventListener(t, e => { e.preventDefault(); el.drop.classList.remove("is-over"); }));
el.drop.addEventListener("drop", e => { const f = e.dataTransfer?.files?.[0]; if (f) openFile(f); });
el.change.addEventListener("click", () => { el.file.value = ""; el.file.click(); });
el.btnNew.addEventListener("click", () => { resetAll(); setView("pick"); });

async function openFile(file) {
  el.notice.hidden = true;
  if (!file.type.startsWith("video/") && !/\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name)) { showNotice("File ini bukan video. Pilih file MP4 atau MOV dari galeri."); return; }
  el.dropSub.textContent = "Membaca video…";
  try {
    const info = await engine.probe(file);
    if (info.duration < 0.5) throw new Error("Video ini terlalu pendek.");
    if (Math.min(info.width, info.height) < 64) throw new Error("Resolusi video terlalu kecil untuk dilacak.");
    resetAll({ keepInput: true });
    st.file = file; st.info = info;
    st.urls.src = URL.createObjectURL(file);
    buildSetup();
    setView("setup");
  } catch (e) {
    console.error(e);
    showNotice(e.message || "Video ini tidak bisa dibuka. Coba video lain.");
  } finally {
    el.dropSub.textContent = "Ketuk untuk membuka galeri, atau seret file ke sini";
  }
}

function resetAll({ keepInput = false } = {}) {
  st.job?.cancel();
  revoke("src"); revoke("preview"); revoke("result");
  el.player.removeAttribute("src"); el.player.load(); el.result.removeAttribute("src");
  Object.assign(st, { file: null, info: null, seconds: null, saveSize: false, cap30: true, look: { ...LOOK_DEFAULT }, job: null, resultBlob: null });
  if (!keepInput) el.file.value = "";
  el.notice.hidden = true;
}

/* ---------- 2. atur ---------- */
function seg(container, name, options, value) {
  container.innerHTML = options.map(o =>
    `<label><input type="radio" name="${name}" value="${o.value}"${String(o.value) === String(value) ? " checked" : ""}><span>${o.label}</span></label>`).join("");
}

function buildSetup() {
  const { info } = st;
  el.fileName.textContent = st.file.name;
  el.fileName.title = st.file.name;
  el.fileMeta.textContent = `${info.width}×${info.height} · ${info.fps.toFixed(0)} fps · ${mmss(info.duration)} · ${mb(st.file.size)}${info.hasAudio ? "" : " · tanpa suara"}`;

  const cap = Math.min(engine.MAX_SECONDS, info.duration);
  const opts = [10, 30].filter(s => s < cap - 0.5).map(s => ({ value: s, label: `${s} detik` }));
  opts.push({ value: cap, label: info.duration <= engine.MAX_SECONDS ? `Semua · ${mmss(info.duration)}` : "60 detik (maks)" });
  st.seconds = cap;
  seg(el.segSeconds, "seconds", opts, cap);

  const short = Math.min(info.width, info.height);
  el.gSize.hidden = short <= 1080;
  if (short > 1080) {
    seg(el.segSize, "size", [{ value: "asli", label: `Sama dengan asli · ${info.width}×${info.height}` }, { value: "hemat", label: "Hemat · maks Full HD" }], "asli");
    el.hintSize.textContent = "Video 2K/4K lebih lama diproses. Mode hemat menurunkannya ke Full HD. Tidak pernah diperbesar.";
  }
  el.gFps.hidden = info.fps <= 31;
  if (info.fps > 31) {
    seg(el.segFps, "fps", [{ value: "30", label: "30 fps · cepat" }, { value: "asli", label: `Ikut video · ${info.fps.toFixed(0)} fps` }], "30");
    el.hintFps.textContent = "Video " + info.fps.toFixed(0) + " fps punya 2× lebih banyak frame, jadi prosesnya sekitar 2× lebih lama.";
  }

  for (const k of ["labels", "invert", "screen"]) { $("#r-" + k).value = st.look[k]; }
  syncLook();
  invalidatePreview();
  el.player.src = st.urls.src + "#t=0.1";
  showTab("src");
  refreshSummary();
}

function syncLook() { for (const k of ["labels", "invert", "screen"]) $("#o-" + k).textContent = st.look[k] + "%"; }

function currentOpts(overrides = {}) {
  return {
    seconds: st.seconds, cap30: st.cap30, saveSize: st.saveSize, start: 0,
    look: { labels: st.look.labels / 100, invert: st.look.invert / 100, screen: st.look.screen / 100 },
    ...overrides,
  };
}

function refreshSummary() {
  if (!st.info) return;
  const p = engine.plan(st.info, currentOpts());
  const perFrame = st.msPerFrame ?? 160;
  const est = p.frames * perFrame / 1000;
  el.summary.innerHTML = `Hasil: <b>${p.width}×${p.height}</b> · <b>${p.fps.toFixed(0)} fps</b> · <b>${mmss(p.seconds)}</b><br>Perkiraan proses: <b>±${dur(est)}</b>${st.msPerFrame ? " (dari kecepatan HP kamu)" : " (patokan, diperbarui setelah preview)"}`;
}

function onSettingChange() {
  const f = n => document.querySelector(`input[name="${n}"]:checked`)?.value;
  const sec = f("seconds"); if (sec) st.seconds = Number(sec);
  if (!el.gSize.hidden) st.saveSize = f("size") === "hemat";
  if (!el.gFps.hidden) st.cap30 = f("fps") !== "asli";
  invalidatePreview();
  refreshSummary();
}
[el.segSeconds, el.segSize, el.segFps].forEach(c => c.addEventListener("change", onSettingChange));
for (const k of ["labels", "invert", "screen"]) {
  $("#r-" + k).addEventListener("input", e => { st.look[k] = Number(e.target.value); syncLook(); invalidatePreview(); });
}
el.resetLook.addEventListener("click", () => {
  st.look = { ...LOOK_DEFAULT };
  for (const k of ["labels", "invert", "screen"]) $("#r-" + k).value = st.look[k];
  syncLook(); invalidatePreview();
});

/* tab Asli / Preview */
function showTab(which) {
  const url = which === "preview" && st.urls.preview ? st.urls.preview : st.urls.src + "#t=0.1";
  if (el.player.src !== url) el.player.src = url;
  el.tabs.forEach(t => t.setAttribute("aria-pressed", String(t.dataset.show === which)));
}
el.tabs.forEach(t => t.addEventListener("click", () => { if (!t.disabled) showTab(t.dataset.show); }));
function invalidatePreview() {
  if (!st.urls.preview) return;
  revoke("preview");
  const tab = el.tabs.find(t => t.dataset.show === "preview");
  tab.disabled = true;
  if (tab.getAttribute("aria-pressed") === "true") showTab("src");
}

/* ---------- 3. proses ---------- */
async function run(kind) {
  if (!st.file || st.job) return;
  el.notice.hidden = true;
  st.kind = kind;
  const preview = kind === "preview";
  el.player.pause();
  el.workKind.textContent = preview ? "Membuat preview 3 detik" : "Memproses video";
  el.btnCancel.textContent = "Batalkan";
  paintProgress({ done: 0, total: 1, msPerFrame: 0, elapsed: 0 });
  setView("working");
  setBusy(true);
  const wake = await navigator.wakeLock?.request("screen").catch(() => null);
  const guard = e => { e.preventDefault(); e.returnValue = ""; };
  window.addEventListener("beforeunload", guard);

  const job = engine.render(st.file, currentOpts(preview ? { seconds: Math.min(3, st.info.duration) } : {}), { onProgress: paintProgress });
  st.job = job;
  try {
    const r = await job.promise;
    st.msPerFrame = r.msPerFrame;
    if (preview) {
      revoke("preview");
      st.urls.preview = URL.createObjectURL(r.blob);
      el.tabs.find(t => t.dataset.show === "preview").disabled = false;
      refreshSummary();
      setView("setup");
      showTab("preview");
      el.player.play().catch(() => {});
    } else {
      showResult(r);
    }
    navigator.vibrate?.(preview ? 80 : [120, 80, 120]);
  } catch (e) {
    setView("setup");
    if (e?.name !== "CanceledError") { console.error(e); showNotice(friendly(e)); }
  } finally {
    st.job = null;
    window.removeEventListener("beforeunload", guard);
    try { await wake?.release(); } catch {}
    setBusy(false);
  }
}

function friendly(e) {
  const m = String(e?.message || e);
  if (/memory|allocation|out of/i.test(m)) return "HP kehabisan memori. Coba durasi yang lebih pendek, atau pilih ukuran \"Hemat\", lalu tutup aplikasi lain.";
  return m || "Terjadi kesalahan saat memproses. Coba lagi.";
}

function paintProgress({ done, total, msPerFrame, elapsed }) {
  const f = Math.min(1, done / Math.max(1, total));
  el.pct.textContent = Math.floor(f * 100);
  el.bar.setAttribute("aria-valuenow", Math.floor(f * 100));
  el.barFill.style.transform = `scaleX(${f})`;
  el.wFrames.textContent = `${done} / ${total}`;
  const per = msPerFrame || (done ? elapsed * 1000 / done : 0);
  el.wEta.textContent = done < 6 ? "menghitung…" : `±${dur(Math.max(1, (total - done) * per / 1000))}`;
  el.wSpeed.textContent = per ? `${per.toFixed(0)} ms` : "—";
}

el.btnCancel.addEventListener("click", () => { el.btnCancel.textContent = "Membatalkan…"; st.job?.cancel(); });
el.btnPreview.addEventListener("click", () => run("preview"));
el.btnRun.addEventListener("click", () => run("full"));

/* ---------- 4. simpan ---------- */
function showResult(r) {
  revoke("result");
  st.resultBlob = r.blob;
  st.urls.result = URL.createObjectURL(r.blob);
  st.resultName = (st.file.name.replace(/\.[^.]+$/, "") || "video") + "-blobtrack.mp4";
  el.result.src = st.urls.result;
  el.btnDownload.href = st.urls.result;
  el.btnDownload.download = st.resultName;
  const shareFile = new File([r.blob], st.resultName, { type: "video/mp4" });
  el.btnShare.hidden = !(navigator.canShare && navigator.canShare({ files: [shareFile] }));
  const rows = [
    ["Ukuran file", mb(r.blob.size)],
    ["Resolusi", `${r.plan.width}×${r.plan.height}`],
    ["Durasi", mmss(r.plan.seconds)],
    ["Waktu proses", mmss(r.seconds)],
    ["Suara", r.audio ? "Ikut" : st.info.hasAudio ? "Tidak bisa dipertahankan" : "Video asli tanpa suara"],
  ];
  el.stats.innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
  setView("done");
}

el.btnShare.addEventListener("click", async () => {
  try { await navigator.share({ files: [new File([st.resultBlob], st.resultName, { type: "video/mp4" })], title: "Video blob tracking" }); }
  catch (e) { if (e?.name !== "AbortError") showNotice("Tidak bisa membuka menu bagikan. Pakai tombol Simpan ke HP."); }
});
el.btnTweak.addEventListener("click", () => {
  el.result.pause();
  revoke("result"); el.result.removeAttribute("src");
  setView("setup");
});

/* ---------- mulai ---------- */
setView("pick", { scroll: false });
startHero($("#hero-canvas"));

// ---- PWA: offline + tombol "Pasang aplikasi" ----
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
let installEvt = null;
const installBtn = $("#btn-install");
window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  installEvt = e;
  installBtn.hidden = false;
});
installBtn.addEventListener("click", async () => {
  if (!installEvt) return;
  installEvt.prompt();
  await installEvt.userChoice.catch(() => {});
  installEvt = null;
  installBtn.hidden = true;
});
window.addEventListener("appinstalled", () => { installBtn.hidden = true; });
