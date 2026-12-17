// Card for the weekly line, in the style of the points share image in the Folio Lab app: black, lime glow, pixel dust,
// two-tone serif labels, heavy figures and one outlined pixel figure. Drawn on a canvas by headless Chrome.

/* Runs inside the page, not in Node: it is embedded with toString(), so it must not use anything from this module. */
function draw(D) {
  const LIME = "#7dfd6b", DIM = "#3f8f3a", GREY = "#8a8f8a", RED = "#ff8585";
  const g = document.getElementById("c").getContext("2d"); g.setTransform(2, 0, 0, 2, 0, 0);
  const sans = (text, x, y, size, color, weight, align, ls) => { g.font = (weight || 400) + " " + size + 'px "Space Grotesk",sans-serif'; g.fillStyle = color; g.textAlign = align || "left"; g.textBaseline = "alphabetic"; g.letterSpacing = (ls || 0) + "px"; g.fillText(text, x, y); g.letterSpacing = "0px"; return g.measureText(text).width; };
  const label = (a, b, x, y, size) => { g.font = "400 " + size + 'px "Instrument Serif",serif'; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = LIME; g.fillText(a, x, y); const w = g.measureText(a).width; g.fillStyle = DIM; g.fillText(b, x + w, y); };
  const big = (text, x, base, maxW, maxS, minS, ls, color) => { let s = maxS; g.letterSpacing = ls + "px"; for (; s > minS; s -= 2) { g.font = "700 " + s + 'px "Bricolage Grotesque","Space Grotesk",sans-serif'; if (g.measureText(text).width <= maxW) break; } g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = color; g.fillText(text, x, base); g.letterSpacing = "0px"; };
  const pixel = (text, x, base, size, maxW, color) => {
    const c = document.createElement("canvas"), p = c.getContext("2d", { willReadFrequently: true }), font = "400 " + size + 'px "DM Serif Display",serif';
    p.font = font; const wC = Math.ceil(p.measureText(text).width) + 6, hC = Math.ceil(size * 1.5), cell = [5, 4, 3].find(k => wC * k <= maxW) || 2;
    c.width = wC; c.height = hC; p.font = font; p.fillStyle = "#fff"; p.textBaseline = "alphabetic";
    const bl = Math.round(size * 1.05); p.fillText(text, 3, bl);
    const px = p.getImageData(0, 0, wC, hC).data, on = (i, j) => i >= 0 && j >= 0 && i < wC && j < hC && px[(j * wC + i) * 4 + 3] > 110;
    g.fillStyle = color;
    for (let j = 0; j < hC; j++) for (let i = 0; i < wC; i++) if (on(i, j) && !(on(i - 1, j) && on(i + 1, j) && on(i, j - 1) && on(i, j + 1))) g.fillRect(x + i * cell, base - bl * cell + j * cell, cell, cell);
  };
  const delta = (d, tail, x, y) => { const w = sans(d.text, x, y, 19, d.up ? LIME : RED, 500); sans(tail, x + w + 7, y, 19, GREY, 400); };

  g.fillStyle = "#000"; g.fillRect(0, 0, 1200, 630);
  const glow = g.createRadialGradient(330, 640, 10, 330, 640, 520); glow.addColorStop(0, "rgba(125,253,107,.24)"); glow.addColorStop(1, "rgba(125,253,107,0)"); g.fillStyle = glow; g.fillRect(0, 0, 1200, 630);
  let s = 29; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 46; i++) {
    const x = Math.floor(rnd() * 1200), y = Math.floor(rnd() * 630), sz = 3 + Math.floor(rnd() * 4), k = rnd();
    if ((x > 40 && x < 1160 && y > 30 && y < 545) || y > 548) continue;
    if (k < .55) { g.fillStyle = "rgba(125,253,107," + (.35 + rnd() * .5) + ")"; g.fillRect(x, y, sz, sz); }
    else if (k < .8) { g.fillStyle = "rgba(255,255,255," + (.5 + rnd() * .5) + ")"; g.fillRect(x, y, sz, sz); }
    else { g.strokeStyle = "rgba(125,253,107,.7)"; g.lineWidth = 1.5; g.strokeRect(x, y, sz + 3, sz + 3); }
  }
  const q = 26 / 20; g.fillStyle = LIME; g.beginPath();
  [[0, 0], [20, 0], [20, 12], [12, 12], [12, 20], [0, 20]].forEach(([a, b], i) => i ? g.lineTo(60 + a * q, 46 + b * q) : g.moveTo(60 + a * q, 46 + b * q)); g.fill();
  sans("Folio Lab", 98, 68, 28, "#fff", 700);
  sans("TXFLOW BY THE NUMBERS · WEEK TO " + D.day.toUpperCase(), 1140, 70, 20, LIME, 500, "right", 1);

  label("Perp ", "volume", 60, 152, 46);
  big(D.vol, 54, 285, 515, 170, 90, -4, "#fff");
  delta(D.dVol, "vs prior week · estimated", 60, 325);
  const x0 = 60, y0 = 360, y1 = 520, w = 490 / D.days.length, mv = Math.max(...D.days.map(d => d.vol)), mo = Math.max(...D.days.map(d => d.oi || 0));
  D.days.forEach((d, i) => { const h = Math.max(3, d.vol / mv * (y1 - y0)); g.fillStyle = i >= D.days.length - 7 ? LIME : "rgba(63,143,58,.55)"; g.fillRect(x0 + i * w + 2, y1 - h, w - 4, h); });
  g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1.75; g.lineJoin = "round"; g.beginPath(); let on = false;
  D.days.forEach((d, i) => { if (!d.oi) return; const x = x0 + i * w + w / 2, y = y1 - d.oi / mo * (y1 - y0) * .95; if (on) g.lineTo(x, y); else g.moveTo(x, y); on = true; }); g.stroke();
  sans("30 days · bars: daily volume · line: open interest", 60, 542, 14, GREY, 400);

  label("Total ", "fees", 640, 152, 46);
  pixel(D.fees, 640, 292, 30, 500, LIME);
  delta(D.dFees, "vs prior week · trading + funding", 644, 338);
  label("Open ", "interest", 640, 418, 40);
  big(D.oi, 638, 488, 235, 72, 40, -2, LIME);
  delta(D.dOi, "vs 7d ago", 640, 523);
  label("Bridge ", "TVL", 915, 418, 40);
  big(D.tvl, 913, 488, 230, 72, 40, -2, LIME);
  sans("on " + D.day, 915, 523, 19, GREY, 400);
  sans("Data: TxFlow API, DefiLlama · volume is an estimate", 60, 580, 16, GREY, 400);
  sans("Independent tool · not affiliated with TxFlow · not financial advice · txfolio.xyz", 60, 604, 16, GREY, 400);
}

export function weekCardHtml(data) {
  return `<!doctype html><meta charset=utf-8>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&family=Instrument+Serif&family=DM+Serif+Display&family=Bricolage+Grotesque:wght@700&display=swap" rel="stylesheet">
<style>html,body{margin:0;background:#000;overflow:hidden}canvas{display:block;width:1200px;height:630px}</style><canvas id=c width=2400 height=1260></canvas>
<script>
${draw.toString()}
const D = ${JSON.stringify(data).replace(/</g, "\\u003c")};
Promise.all(['400 40px "DM Serif Display"', '400 40px "Instrument Serif"', '400 20px "Space Grotesk"', '500 20px "Space Grotesk"', '700 20px "Space Grotesk"', '700 40px "Bricolage Grotesque"'].map(f => document.fonts.load(f))).catch(() => {}).then(() => draw(D));
</script>`;
}
