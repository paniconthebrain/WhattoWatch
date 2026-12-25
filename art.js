// The window nook: weather and hills outside, fairy lights, candle, mug and cat inside.
// The title decides where the moon and cabin are; its mood decides the sky and the weather.
const Art = (() => {
  //            sky top    horizon    far hills  near hills weather
  const SKIES = {
    thriller:  ["#2b2036", "#a3525a", "#5b3f55", "#b79aa8", "snow"],
    chill:     ["#a8506a", "#ffc795", "#b5768a", "#fbe3da", "snow"],
    action:    ["#22506b", "#ffa765", "#58798a", "#e6e2dc", "snow"],
    drama:     ["#33475a", "#a9b0ae", "#5a7079", "#92a5a2", "rain"],
    animation: ["#173a5c", "#86b9b5", "#3f7185", "#d8ebe6", "snow"],
    quiet:     ["#2f4362", "#e0a08c", "#6a7391", "#e6dfe6", "snow"],
  };
  const canvas = document.getElementById("art"), c = canvas.getContext("2d");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let last = ["", "quiet"], box = null, sky = null, before = null, changed = 0, room = null, drops = [], bulbs = [], drawn = 0;

  function random(text) {
    let h = 1779033703;
    for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 3432918353), h = (h << 13) | (h >>> 19);
    return () => {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return ((h ^= h >>> 16) >>> 0) / 4294967296;
    };
  }
  // Everything below is drawn in units where the scene is 260 tall.
  function layer(draw) {
    const l = document.createElement("canvas");
    l.width = canvas.width; l.height = canvas.height;
    const g = l.getContext("2d");
    g.scale(box.u, box.u);
    draw(g);
    return l;
  }
  function fade(g, x0, y0, x1, y1, ...stops) {
    const f = g.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((s, i) => f.addColorStop(i / (stops.length - 1), s));
    return f;
  }
  function glow(g, x, y, r, rgb, strength) {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, `rgb(${rgb} / ${strength})`);
    f.addColorStop(0.35, `rgb(${rgb} / ${strength * 0.4})`);
    f.addColorStop(1, `rgb(${rgb} / 0)`);
    g.fillStyle = f;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const shape = (g, path, fill) => { g.fillStyle = fill; g.fill(new Path2D(path)); };
  const line = (g, path, stroke, width) => { g.strokeStyle = stroke; g.lineWidth = width; g.lineCap = "round"; g.stroke(new Path2D(path)); };
  function rect(g, x, y, w, h, r, fill) { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }

  function outside(g) {
    const [seed, mood] = last, r = random(seed || "home"), [top, low, far, near, weather] = SKIES[mood] || SKIES.quiet;
    const { l, w, t, b } = box;
    g.fillStyle = fade(g, 0, t, 0, b - 30, top, low);
    g.fillRect(l, t, w, b - t);
    if (weather === "snow") {
      g.fillStyle = "rgb(255 250 235 / .75)";
      for (let i = 0; i < 26; i++) { g.beginPath(); g.arc(l + r() * w, t + r() * 60, 0.4 + r() * 0.6, 0, 7); g.fill(); }
      const mx = l + w * (r() < 0.5 ? 0.18 + r() * 0.2 : 0.62 + r() * 0.2), my = t + 34 + r() * 14;
      glow(g, mx, my, 52, "255 240 205", 0.55);
      g.fillStyle = "#fff4d8"; g.beginPath(); g.arc(mx, my, 10, 0, 7); g.fill();
    }
    const hill = (y, height, phase, fill) => {
      g.fillStyle = fill; g.beginPath(); g.moveTo(l, b);
      for (let x = 0; x <= w; x += 4) g.lineTo(l + x, y - height * (Math.sin(x / 47 + phase) * 0.6 + Math.sin(x / 21 + phase * 2) * 0.18));
      g.lineTo(l + w, b); g.fill();
    };
    hill(b - 52, 15, r() * 6, far);
    const base = b - 28, turn = r() * 6;
    const pine = (x, y, s) => {
      for (let i = 0; i < 3; i++) shape(g, `M${x} ${y - s * (1 - i * 0.2)}l${s * (0.17 + i * 0.07)} ${s * 0.42}h${-s * (0.34 + i * 0.14)}Z`, i % 2 ? "#2c4a4c" : "#34565a");
    };
    for (let i = 0; i < 11; i++) pine(l + r() * w, base + 8, 24 + r() * 22);
    hill(base, 7, turn, near);
    const cx = l + w * (0.32 + r() * 0.1), cy = base + 13;
    glow(g, cx + 14, cy - 6, 40, "255 190 105", 0.5);
    rect(g, cx, cy - 14, 28, 15, 1, "#6b3a2a");
    rect(g, cx + 19, cy - 27, 4, 10, 0.5, "#7d4a37");
    shape(g, `M${cx - 5} ${cy - 13}L${cx + 14} ${cy - 27}L${cx + 33} ${cy - 13}Z`, "#fff6ee");
    rect(g, cx + 4, cy - 10, 7, 7, 1, "#ffd27a"); rect(g, cx + 17, cy - 10, 7, 7, 1, "#ffd27a");
    drops = Array.from({ length: weather === "rain" ? 60 : 64 }, () => ({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random(), p: Math.random() * 6 }));
    drops.rain = weather === "rain";
  }

  function inside(g) {
    const { W, l, w, t, b } = box, mid = W / 2;
    g.fillStyle = "#6a3b2a"; g.fillRect(0, 0, W, 262);
    glow(g, mid, 110, Math.max(230, W * 0.7), "255 176 105", 0.42);
    // glass is a hole in the wall
    rect(g, l - 9, t - 9, w + 18, b - t + 12, 9, fade(g, 0, t, 0, b, "#e8b680", "#b9784a"));
    g.clearRect(l, t, w, b - t);
    for (const [x, y, ww, hh] of [[mid - 3, t, 6, b - t], [l, t + 62, w, 5]]) rect(g, x, y, ww, hh, 0, "#d49b66");
    g.fillStyle = "rgb(90 45 25 / .35)"; g.fillRect(mid + 1, t, 2, b - t); g.fillRect(l, t + 65, w, 2);
    // frost gathering in the corners
    g.save(); g.beginPath(); g.rect(l, t, w, b - t); g.clip();
    glow(g, l, b, 46, "255 250 245", 0.5); glow(g, l + w, b, 46, "255 250 245", 0.5);
    g.restore();
    // curtains
    for (const side of [-1, 1]) {
      g.save(); g.translate(side < 0 ? l - 16 : l + w + 16, 0); g.scale(-side, 1);
      shape(g, `M-14 12H46C44 70 30 118 8 146C14 170 16 196 14 ${b + 6}H-14Z`, fade(g, -14, 0, 46, 0, "#d98b66", "#f0b98c", "#d58761", "#f3c39a"));
      line(g, `M4 14C4 70 0 110-4 144M20 14C20 66 12 108 2 142M34 14C32 60 22 104 6 140M0 152C4 172 4 190 3 ${b + 4}`, "rgb(120 55 35 / .28)", 2);
      rect(g, -15, 142, 27, 7, 3.5, "#a93f3d");
      g.restore();
    }
    rect(g, l - 38, 8, w + 76, 6, 3, "#8c5235");
    // sill
    rect(g, l - 26, b, w + 52, 13, 5, fade(g, 0, b, 0, b + 13, "#f0c08c", "#c07f4f"));
    g.fillStyle = "rgb(60 25 15 / .3)"; g.fillRect(l - 18, b + 13, w + 36, 5);
    // books with the mug on top
    const bx = l + 18;
    rect(g, bx, b - 9, 52, 9, 2, "#7f9279"); rect(g, bx + 4, b - 17, 44, 8, 2, "#e9c46a"); rect(g, bx + 1, b - 26, 47, 9, 2, "#a93f3d");
    g.fillStyle = "#fff1dc"; g.fillRect(bx + 8, b - 6.5, 3, 4); g.fillRect(bx + 10, b - 23.5, 3, 4); g.fillRect(bx + 16, b - 23.5, 1.5, 4);
    line(g, `M${bx + 35} ${b - 42}c9-2 9 11-1 10`, "#fff1dc", 3.2);
    shape(g, `M${bx + 13} ${b - 46}h23v14c0 4-3 6-6 6h-11c-3 0-6-2-6-6Z`, fade(g, bx + 13, 0, bx + 36, 0, "#fffaf0", "#f2d3b4"));
    shape(g, `M${bx + 24} ${b - 33}c-7-4-5-9-2-8 1 0 2 1 2 2 0-1 1-2 2-2 3-1 5 4-2 8Z`, "#c4504a");
    // candle jar
    const k = l + w - 34;
    rect(g, k - 11, b - 25, 22, 25, 5, "rgb(255 226 180 / .85)"); rect(g, k - 9, b - 17, 18, 15, 3, "#fff3dd");
    line(g, `M${k} ${b - 17}v-4`, "#5a3423", 1.2);
    // cat, watching the weather
    const x = l + w * 0.66;
    shape(g, `M${x - 21} ${b}C${x - 27} ${b - 24} ${x - 15} ${b - 32} ${x - 11} ${b - 46}H${x + 11}C${x + 15} ${b - 32} ${x + 27} ${b - 24} ${x + 21} ${b}Z`, fade(g, x - 22, 0, x + 22, 0, "#c96f38", "#e8954f", "#f3ae69"));
    shape(g, `M${x - 14} ${b - 52}L${x - 13} ${b - 70}L${x - 3} ${b - 62}ZM${x + 14} ${b - 52}L${x + 13} ${b - 70}L${x + 3} ${b - 62}Z`, "#cf7840");
    g.fillStyle = "#e08a48"; g.beginPath(); g.ellipse(x, b - 51, 15.5, 13, 0, 0, 7); g.fill();
    line(g, `M${x} ${b - 63}v7M${x - 5} ${b - 62}v5M${x + 5} ${b - 62}v5M${x - 8} ${b - 32}q8 4 16 0M${x - 11} ${b - 24}q11 5 22 0M${x - 13} ${b - 15}q13 5 26 0`, "#b65f2e", 2.2);
    line(g, `M${x + 15} ${b - 55}c2 8-3 13-3 18 2 8 10 14 10 26`, "#ffd9a0", 1.6);
    // fairy light wire
    bulbs = [];
    const from = l - 30, span = w + 60, loops = Math.max(2, Math.round(span / 150));
    g.strokeStyle = "#4d2a1e"; g.lineWidth = 1.2; g.beginPath();
    for (let i = 0; i <= loops * 20; i++) {
      const p = i / 20, y = 15 + 22 * (1 - (2 * (p % 1) - 1) ** 2), px = from + (span * p) / loops;
      i ? g.lineTo(px, y) : g.moveTo(px, y);
      if (i % 4 === 2) bulbs.push([px, y + 4, i]);
    }
    g.stroke();
  }

  function frame(now) {
    if (!box) return;
    const { l, w, t, b, u } = box, time = now / 1000, still = calm.matches;
    c.setTransform(1, 0, 0, 1, 0, 0);
    const mix = still || !before ? 1 : Math.min(1, (now - changed) / 700);
    if (mix < 1) c.drawImage(before, 0, 0); else before = null;
    c.globalAlpha = mix; c.drawImage(sky, 0, 0); c.globalAlpha = 1;
    c.setTransform(u, 0, 0, u, 0, 0);
    for (const d of drops) {
      const y = t + ((d.y + time * (drops.rain ? 0.9 : 0.045) * d.s) % 1) * (b - t);
      const x = l + ((d.x + (drops.rain ? 0 : Math.sin(time * 0.5 * d.s + d.p) * 0.02) + 1) % 1) * w;
      if (drops.rain) { c.strokeStyle = "rgb(235 242 245 / .4)"; c.lineWidth = 0.8; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 1.2, y + 8 * d.s); c.stroke(); }
      else { c.fillStyle = "rgb(255 252 247 / .88)"; c.beginPath(); c.arc(x, y, 0.7 + d.s, 0, 7); c.fill(); }
    }
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(room, 0, 0); c.setTransform(u, 0, 0, u, 0, 0);
    for (const [x, y, i] of bulbs) {
      glow(c, x, y, 17, "255 200 110", 0.62 + 0.22 * Math.sin(time * 1.1 + i));
      c.fillStyle = "#fff0c4"; c.beginPath(); c.ellipse(x, y, 2.3, 3.3, 0, 0, 7); c.fill();
    }
    const k = l + w - 34, f = 1 + 0.07 * Math.sin(time * 7) + 0.05 * Math.sin(time * 11.3);
    glow(c, k, b - 27, 62 * f, "255 185 95", 0.72);
    shape(c, `M${k} ${b - 24 - 12 * f}c4 5 4.5 12 0 12s-4-7 0-12Z`, "#fff0b8");
    for (let i = 0; i < 2; i++) {
      const s = l + 38 + i * 9, q = Math.sin(time * 0.9 + i * 2) * 3;
      line(c, `M${s} ${b - 50}c${4 + q}-7 ${-5 + q}-11 ${q}-20`, "rgb(255 246 232 / .5)", 2.4);
    }
    const x = l + w * 0.66 + 16, sway = Math.sin(time * 0.8) * 5;
    line(c, `M${x} ${b - 5}c16 3 13 16 ${9 + sway * 0.4} 22s${-2 + sway} 13 ${5 + sway} 14`, "#d57d40", 6.5);
  }

  function loop(now) {
    if (now - drawn > 32) { drawn = now; frame(now); }
    if (!calm.matches) requestAnimationFrame(loop);
  }

  function fit() {
    const scale = Math.min(devicePixelRatio || 1, 2), H = canvas.clientHeight, width = canvas.clientWidth;
    if (!H || !width) return;
    canvas.width = Math.round(width * scale); canvas.height = Math.round(H * scale);
    const u = (H / 260) * scale, W = canvas.width / u, w = Math.min(W - 84, 430);
    box = { u, W, w, l: (W - w) / 2, t: 26, b: 204 };
    before = null;
    room = layer(inside); sky = layer(outside);
    frame(performance.now());
  }
  function paint(seed, mood) {
    if (seed === last[0] && mood === last[1]) return;
    last = [seed, mood];
    if (!box) return;
    before = sky; changed = performance.now(); sky = layer(outside);
    if (calm.matches) frame(changed);
  }

  const resized = new ResizeObserver(fit);
  resized.observe(canvas);
  calm.addEventListener("change", () => requestAnimationFrame(loop));
  requestAnimationFrame(loop);
  return { paint };
})();
