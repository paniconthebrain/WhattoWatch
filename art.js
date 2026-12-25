// Each title's picture: a sphere of light seen through fluted glass.
// The title seeds where the light sits; its mood sets the colours.
const Art = (() => {
  //            ground     glow       light      button
  const PALETTES = {
    thriller:  ["#1a0b0c", "#8f1d2b", "#ff8a66", "#f3a48c"],
    chill:     ["#21120e", "#c9654c", "#ffe2bd", "#f6c3a4"],
    action:    ["#0d1719", "#1f6672", "#ffbd80", "#f2bd92"],
    drama:     ["#15151a", "#5d6780", "#f6cdbb", "#eac3b4"],
    animation: ["#1b1409", "#b97a1f", "#fff0bd", "#f0ce8a"],
    quiet:     ["#17100e", "#5b3a30", "#d9a78c", "#f0b494"],
  };
  const canvas = document.getElementById("art");
  let last = ["", "quiet"];

  function random(text) {
    let h = 1779033703;
    for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 3432918353), h = (h << 13) | (h >>> 19);
    return () => {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return ((h ^= h >>> 16) >>> 0) / 4294967296;
    };
  }

  function paint(seed, mood) {
    last = [seed, mood];
    const [ground, glow, light, button] = PALETTES[mood] || PALETTES.quiet;
    document.documentElement.style.setProperty("--ground", ground);
    document.documentElement.style.setProperty("--accent", button);
    const scale = Math.min(devicePixelRatio || 1, 2);
    const W = Math.round(canvas.clientWidth * scale), H = Math.round(canvas.clientHeight * scale);
    if (!W || !H) return;
    const r = random(seed);

    const flute = Math.round(Math.max(26, canvas.clientWidth / 22) * scale);
    const M = flute * 2; // extra scene past both edges, for the outer flutes to bend in
    const scene = document.createElement("canvas");
    scene.width = W + 2 * M; scene.height = H;
    const s = scene.getContext("2d");
    s.fillStyle = ground;
    s.fillRect(0, 0, W + 2 * M, H);
    s.translate(M, 0);
    const R = Math.min(W * 0.42, H * 0.34) * (0.85 + r() * 0.3);
    const x = W * (0.34 + r() * 0.36), y = Math.max(H * (0.3 + r() * 0.1), R + 58 * scale); // clear of the app name
    const halo = s.createRadialGradient(x, y, R * 0.4, x, y, R * 2.7);
    halo.addColorStop(0, glow);
    halo.addColorStop(1, ground);
    s.fillStyle = halo;
    s.fillRect(-M, 0, W + 2 * M, H);
    const tilt = r() * 1.6 - 0.8;
    const ball = s.createLinearGradient(x + R * Math.sin(tilt), y - R * Math.cos(tilt), x - R * Math.sin(tilt), y + R * Math.cos(tilt));
    ball.addColorStop(0, light);
    ball.addColorStop(0.55, glow);
    ball.addColorStop(1, ground);
    s.fillStyle = ball;
    s.beginPath();
    s.arc(x, y, R, 0, 7);
    s.fill();

    // Each flute is a small lens: it squeezes a wider slice of the scene into itself.
    canvas.width = W; canvas.height = H;
    const c = canvas.getContext("2d");
    for (let left = 0; left < W; left += flute) {
      for (let i = 0; i < flute && left + i < W; i++) {
        const from = M + left + flute / 2 + (i - flute / 2) * 3.2;
        c.drawImage(scene, Math.max(0, Math.min(W + 2 * M - 1, Math.round(from))), 0, 1, H, left + i, 0, 1, H);
      }
      const edge = c.createLinearGradient(left, 0, left + flute, 0);
      edge.addColorStop(0, "rgb(255 240 230 / .13)");
      edge.addColorStop(0.12, "rgb(255 240 230 / 0)");
      edge.addColorStop(0.6, "rgb(0 0 0 / 0)");
      edge.addColorStop(1, "rgb(0 0 0 / .3)");
      c.fillStyle = edge;
      c.fillRect(left, 0, flute, H);
    }
  }

  const resized = new ResizeObserver(() => paint(...last));
  resized.observe(canvas);
  return { paint };
})();
