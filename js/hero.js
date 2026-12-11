// hero.js — latar hero: gumpalan cahaya yang "dilacak" kotak, garis, dan label,
// meniru tampilan efeknya. Berhenti sendiri saat tab tersembunyi, di luar layar, atau sedang memproses.
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

export function startHero(canvas) {
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, dpr = 1, frame = 150, visible = true, last = 0, raf = 0;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const blobs = Array.from({ length: matchMedia("(max-width: 640px)").matches ? 5 : 8 }, (_, i) => ({
    id: 11 + i * 7, x: rnd(), y: rnd(), r: 0.05 + rnd() * 0.09,
    vx: (rnd() - .5) * 0.018, vy: (rnd() - .5) * 0.014, ph: rnd() * 6.28,
    bx: 0, by: 0, bw: 0, bh: 0, invert: i === 2 || i === 5, conf: 0.6 + rnd() * 0.39,
  }));

  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    blobs.forEach(b => { b.bx = 0; });
  }

  function step(dt) {
    for (const b of blobs) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.ph += dt * 0.5;
      if (b.x < -0.05 || b.x > 1.05) b.vx *= -1;
      if (b.y < -0.05 || b.y > 1.05) b.vy *= -1;
    }
  }

  function draw(t) {
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#0b0b0c"; ctx.fillRect(0, 0, W, H);
    const unit = Math.min(W, 900) * (W < 640 ? 0.55 : 1);
    // cahaya lembut
    for (const b of blobs) {
      const cx = b.x * W, cy = b.y * H, R = b.r * unit * (1 + 0.12 * Math.sin(b.ph));
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.6);
      g.addColorStop(0, "rgba(255,238,220,.34)"); g.addColorStop(.5, "rgba(255,238,220,.1)"); g.addColorStop(1, "rgba(255,238,220,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.6, 0, 6.2832); ctx.fill();
    }
    // kotak: mengejar gumpalan dengan sedikit tertinggal, seperti tracker
    for (const b of blobs) {
      const cx = b.x * W, cy = b.y * H, R = b.r * unit * 1.5;
      const tw = R * 2, th = R * 2 * (0.8 + 0.3 * Math.sin(b.id));
      if (!b.bx) { b.bx = cx; b.by = cy; b.bw = tw; b.bh = th; }
      b.bx += (cx - b.bx) * 0.2; b.by += (cy - b.by) * 0.2; b.bw += (tw - b.bw) * 0.2; b.bh += (th - b.bh) * 0.2;
    }
    // garis penghubung
    ctx.lineWidth = 1; ctx.strokeStyle = "rgba(239,236,228,.28)";
    ctx.beginPath();
    blobs.forEach((b, i) => { const n = blobs[(i + 1) % blobs.length]; ctx.moveTo(b.bx, b.by); ctx.lineTo(n.bx, n.by); });
    ctx.stroke();
    ctx.font = "11px 'JetBrains Mono', monospace"; ctx.textBaseline = "middle";
    for (const b of blobs) {
      const x = b.bx - b.bw / 2, y = b.by - b.bh / 2;
      if (b.invert) { ctx.globalCompositeOperation = "difference"; ctx.fillStyle = "#fff"; ctx.fillRect(x, y, b.bw, b.bh); ctx.globalCompositeOperation = "source-over"; }
      ctx.strokeStyle = "rgba(239,236,228,.6)"; ctx.strokeRect(Math.round(x) + .5, Math.round(y) + .5, Math.round(b.bw), Math.round(b.bh));
      ctx.fillStyle = "#efece4"; ctx.beginPath(); ctx.arc(b.bx, b.by, 2.2, 0, 6.2832); ctx.fill();
      const label = `#${String(b.id).padStart(2, "0")} ${b.conf.toFixed(2)}`;
      const lw = ctx.measureText(label).width + 12;
      ctx.fillStyle = "rgba(239,236,228,.92)"; ctx.fillRect(x, y - 18, lw, 18);
      ctx.fillStyle = "#0b0b0c"; ctx.fillText(label, x + 6, y - 8.5);
    }
    ctx.fillStyle = "rgba(239,236,228,.55)";
    ctx.fillText(`TRACK ${String(frame).padStart(4, "0")}  ${String(blobs.length).padStart(2, "0")} BLOBS  25 PTS`, 16, H - 16);
  }

  function loop(ts) {
    raf = 0;
    if (!active()) return;
    if (ts - last > 33) { const dt = Math.min(0.1, (ts - last) / 1000 || 0.033); last = ts; frame++; step(dt); draw(ts); }
    raf = requestAnimationFrame(loop);
  }
  const active = () => visible && !document.hidden && document.body.dataset.busy !== "1" && !reduce;
  const kick = () => { if (!raf && active()) { last = performance.now(); raf = requestAnimationFrame(loop); } };

  new ResizeObserver(() => { resize(); draw(0); }).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); }).observe(canvas);
  document.addEventListener("visibilitychange", kick);
  addEventListener("blobtrack:busy", kick);
  resize(); for (let i = 0; i < 40; i++) step(0.05); draw(0);
  kick();
}
