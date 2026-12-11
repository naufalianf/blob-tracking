// engine.js — membungkus Mediabunny + BlobTracker jadi dua fungsi sederhana untuk UI:
//   probe(file)            -> info video (durasi, ukuran, fps, audio)
//   render(file, opts, cb) -> { blob, ... statistik }  (bisa dibatalkan lewat handle.cancel())
import { loadOpenCV, BlobTracker } from "./vendor/blobtrack.js";
import * as mb from "./vendor/mediabunny.min.mjs";

export const MAX_SECONDS = 60;

let cvPromise = null;
/** Muat OpenCV sekali saja (±10 MB, di-cache browser). */
export function warmUp() {
  cvPromise ??= loadOpenCV({ url: new URL("./vendor/opencv.js", import.meta.url).href }).catch(e => { cvPromise = null; throw e; });
  return cvPromise;
}

export function supported() {
  return typeof VideoEncoder !== "undefined" && typeof VideoDecoder !== "undefined" && typeof OffscreenCanvas !== "undefined";
}

export class CanceledError extends Error { constructor() { super("Dibatalkan"); this.name = "CanceledError"; } }

const openInput = file => new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
const even = n => Math.max(2, Math.round(n / 2) * 2);

/** Baca info video tanpa memprosesnya. */
export async function probe(file) {
  const input = openInput(file);
  const v = await input.getPrimaryVideoTrack();
  if (!v) throw new Error("File ini tidak berisi video.");
  if (!(await v.canDecode())) throw new Error("Format video ini belum bisa dibuka di browser ini.");
  const a = await input.getPrimaryAudioTrack();
  const duration = await input.computeDuration();
  const stats = await v.computePacketStats(300);
  return {
    duration,
    width: await v.getDisplayWidth(),
    height: await v.getDisplayHeight(),
    fps: stats.averagePacketRate,
    bitrate: stats.averageBitrate || 0,
    hasAudio: !!a,
  };
}

/**
 * Hitung ukuran, fps, dan bitrate hasil dari info video + pilihan pengguna.
 * Prinsip: tidak pernah memperbesar; bitrate mengikuti video asli.
 */
export function plan(info, o) {
  const seconds = Math.min(o.seconds, info.duration);
  const short = Math.min(info.width, info.height);
  const wantShort = o.saveSize ? Math.min(short, 1080) : short;
  const s = wantShort / short;
  const width = even(info.width * s), height = even(info.height * s);
  const fps = o.cap30 && info.fps > 31 ? 30 : info.fps;
  const outFps = o.cap30 && info.fps > 31 ? 30 : null;
  const srcBr = info.bitrate * Math.min(1, (width * height) / (info.width * info.height));
  const bitrate = Math.round(Math.min(60e6, Math.max(6e6, srcBr * 1.15, width * height * info.fps * 0.2)));
  return { seconds, width, height, fps, outFps, bitrate, frames: Math.round(seconds * fps) };
}

/**
 * Proses video. opts: { seconds, start, cap30, saveSize, look:{...BlobTracker params} }
 * cb.onProgress({done, total, msPerFrame}) dipanggil tiap beberapa frame.
 * Mengembalikan { blob, ...ringkasan }. Panggil handle.cancel() untuk membatalkan.
 */
export function render(file, opts, cb = {}) {
  const handle = { cancel: () => { handle.canceled = true; handle.conversation?.cancel().catch(() => {}); }, canceled: false, conversation: null };
  handle.promise = (async () => {
    await warmUp();
    const input = openInput(file);
    const info = await probe(file);
    const p = plan(info, opts);
    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });

    let tracker = null, srcCtx, outCanvas, outCtx, done = 0, lastTs = -Infinity, blobSum = 0;
    const t0 = performance.now();
    let mark = t0, recent = 0;

    const process = sample => {
      if (handle.canceled) throw new CanceledError();
      if (!tracker) {
        tracker = new BlobTracker(p.width, p.height, opts.look || {});
        srcCtx = new OffscreenCanvas(p.width, p.height).getContext("2d", { willReadFrequently: true });
        outCanvas = new OffscreenCanvas(p.width, p.height);
        outCtx = outCanvas.getContext("2d");
      }
      if (!(sample.timestamp > lastTs)) throw new Error("Urutan waktu frame di video ini tidak normal. Coba video lain.");
      lastTs = sample.timestamp;
      sample.draw(srcCtx, 0, 0, p.width, p.height);
      tracker.process(srcCtx.getImageData(0, 0, p.width, p.height), outCtx);
      blobSum += tracker.lastTracks.length;
      done++;
      if (done % 15 === 0) { const n = performance.now(); recent = (n - mark) / 15; mark = n; }
      if (done % 3 === 0) cb.onProgress?.({ done, total: p.frames, msPerFrame: recent, elapsed: (performance.now() - t0) / 1000 });
      return new mb.VideoSample(outCanvas, { timestamp: sample.timestamp, duration: sample.duration });
    };

    try {
      const conv = await mb.Conversion.init({
        input, output, tracks: "primary",
        trim: { start: opts.start || 0, end: (opts.start || 0) + p.seconds },
        video: { codec: "avc", bitrate: p.bitrate, frameRate: p.outFps ?? undefined, forceTranscode: true, process, processedWidth: p.width, processedHeight: p.height },
        showWarnings: false,
      });
      handle.conversation = conv;
      if (handle.canceled) throw new CanceledError();
      if (!conv.isValid) throw new Error("Video ini tidak bisa diproses oleh browser kamu.");
      const audioLost = conv.discardedTracks.some(d => d.track.type === "audio");
      await conv.execute();
      if (handle.canceled) throw new CanceledError();
      if (done === 0) throw new Error("Tidak ada frame yang berhasil dibaca dari video.");
      const total = (performance.now() - t0) / 1000;
      const blob = new Blob([output.target.buffer], { type: "video/mp4" });
      return { blob, plan: p, info, frames: done, seconds: total, msPerFrame: total * 1000 / done, avgBlobs: blobSum / done, audio: info.hasAudio && !audioLost };
    } catch (e) {
      if (handle.canceled || e?.name === "ConversionCanceledError") throw new CanceledError();
      throw e;
    } finally {
      try { tracker?.dispose(); } catch {}
    }
  })();
  return handle;
}
