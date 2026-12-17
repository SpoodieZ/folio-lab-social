// Line "week" (TXFLOW BY THE NUMBERS): one post a week about the Monday-to-Sunday week (UTC) that just ended.
// Fees, open interest and bridge TVL come from DefiLlama's free API. Perp volume is not in that free API, so it is summed from TxFlow's own
// 1-hour candles (base volume x typical price) and the post calls it an estimate.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { shoot } from "./newmarkets.mjs";
import { weekCardHtml } from "./weekcard.mjs";

const DAY = 86400, MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* 00:00 UTC (in seconds) of the last Sunday that has fully ended */
export const lastSunday = now => Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 1000 - (now.getUTCDay() || 7) * DAY;
const label = t => { const d = new Date(t * 1000); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };

const llamaGet = async u => {
  const r = await fetch("https://api.llama.fi" + u, { headers: { "User-Agent": "folio-lab" }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error("DefiLlama " + u + " answered " + r.status);
  return r.json();
};
const txInfo = async body => {
  for (let k = 0; k < 4; k++) {
    try {
      const r = await fetch("https://rpc.txflow.com/info", { method: "POST", headers: { "Content-Type": "application/json", "x-api-version": "2026-08-16" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
      const j = await r.json(); if (j.success) return j.data;
    } catch {}
    await sleep(500 * (k + 1));
  }
  return null;
};

/* Reads everything for the 30 days that end on the last Sunday. Returns { skip } while DefiLlama has no figure for that Sunday yet. */
export async function fetchWeek(now, { llama = llamaGet, txinfo = txInfo, pause = 120 } = {}) {
  const end = lastSunday(now), start = end - 29 * DAY;
  const [fees, oi, bridge] = await Promise.all([llama("/summary/fees/txflow-perps"), llama("/summary/open-interest/txflow-perps"), llama("/protocol/txflow-bridge")]);
  const F = new Map(fees.totalDataChart), O = new Map(oi.totalDataChart), T = new Map(bridge.tvl.map(x => [x.date, x.totalLiquidityUSD]));
  if (![F, O, T].every(m => m.has(end))) return { skip: "DefiLlama has no figures for Sunday " + label(end) + " yet" };
  const days = Array.from({ length: 30 }, (_, i) => ({ t: start + i * DAY, fee: F.get(start + i * DAY), oi: O.get(start + i * DAY), vol: 0 }));
  if (days.slice(-14).some(d => !(d.fee >= 0))) throw new Error("DefiLlama is missing a day of fees in the last two weeks");

  const meta = await txinfo({ type: "perpMeta" });
  if (!meta) throw new Error("TxFlow API request failed: perpMeta");
  const perps = meta.universe.filter(u => !u.delisted);
  let next = 0, answered = 0;
  await Promise.all([0, 1, 2].map(async () => {
    while (next < perps.length) {
      const u = perps[next++], bars = await txinfo({ type: "candleSnapshot", req: { coin: String(u.index), interval: "1h", startTime: start * 1000, endTime: (end + DAY) * 1000 } });
      if (!bars) continue;
      answered++;
      for (const c of bars) { const k = Math.floor((c.t / 1000 - start) / DAY); if (k >= 0 && k < 30) days[k].vol += parseFloat(c.v) * (parseFloat(c.h) + parseFloat(c.l) + parseFloat(c.c)) / 3; }
      if (pause) await sleep(pause);
    }
  }));
  if (!perps.length || answered < perps.length * 0.95) throw new Error(`volume: only ${answered} of ${perps.length} markets answered`);
  return { end, days, oiNow: O.get(end), oiPrev: O.get(end - 7 * DAY), tvl: T.get(end), markets: answered };
}

const money = v => v >= 1e9 ? "$" + (v / 1e9).toFixed(2) + "B" : v >= 1e6 ? "$" + (v / 1e6).toFixed(1) + "M" : "$" + Math.round(v / 1e3) + "K";
const pct = (a, b) => { const p = 100 * (a / b - 1); return (p >= 0 ? "+" : "−") + Math.abs(p).toFixed(1) + "%"; };

/* The post, its alt text and the card page, from one set of data. No network here. */
export function buildWeek(data) {
  const { end, days, oiNow, oiPrev, tvl } = data;
  const sum = (a, k) => a.reduce((s, d) => s + d[k], 0), cur = days.slice(-7), prev = days.slice(-14, -7);
  const fee1 = sum(cur, "fee"), fee0 = sum(prev, "fee"), vol1 = sum(cur, "vol"), vol0 = sum(prev, "vol");
  if (!(fee0 > 0 && vol0 > 0 && oiNow > 0 && oiPrev > 0 && tvl > 0)) throw new Error("a number needed for the weekly post is missing or zero");
  const day = label(end), dV = pct(vol1, vol0), dF = pct(fee1, fee0), dO = pct(oiNow, oiPrev);
  const text = `TXFLOW BY THE NUMBERS · WEEK TO ${day.toUpperCase()}\n\nPerp volume (est.): ${money(vol1)}, ${dV} vs the week before\nFees (trading + funding): ${money(fee1)}, ${dF}\nOpen interest: ${money(oiNow)}, ${dO} vs 7 days earlier\nBridge TVL: ${money(tvl)}\n\nSource: TxFlow API (volume), DefiLlama · not financial advice`;
  const alt = `Chart: estimated TxFlow perp volume per day for 30 days as bars, with open interest as a line. Week to ${day}: volume ${money(vol1)} (${dV} on the week before), fees ${money(fee1)} (${dF}), open interest ${money(oiNow)} (${dO} over 7 days), bridge TVL ${money(tvl)}. Sources: TxFlow API for volume, DefiLlama for the rest. Independent tool, not financial advice.`;
  const reply = `Live funding, spreads and a heatmap for every TxFlow pair: txfolio.xyz\nFree, read-only, no wallet connection. Independent tool, not affiliated with TxFlow.`;
  const allowed = new Set([money(vol1), money(fee1), money(oiNow), money(tvl), dV, dF, dO, String(new Date(end * 1000).getUTCDate()), "7", "30"]);
  const numbersNotInData = ((text + " " + alt).match(/[+−]?\$?\d+(?:\.\d+)?[%MKB]?/g) || []).filter(t => !allowed.has(t));

  const delta = (t, a, b) => ({ text: t, up: a >= b });
  const html = weekCardHtml({ day, vol: money(vol1), fees: money(fee1), oi: money(oiNow), tvl: money(tvl), dVol: delta(dV, vol1, vol0), dFees: delta(dF, fee1, fee0), dOi: delta(dO, oiNow, oiPrev), days: days.map(d => ({ vol: Math.round(d.vol), oi: d.oi ? Math.round(d.oi) : null })) });
  return { text, alt, reply, html, numbersNotInData, sig: "week:" + new Date(end * 1000).toISOString().slice(0, 10), numbers: { vol: Math.round(vol1), fees: Math.round(fee1), oi: Math.round(oiNow), tvl: Math.round(tvl), markets: data.markets } };
}

function renderHtml(html) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "folio-week-")), base = path.join(dir, "week");
  try { fs.writeFileSync(base + "-card.html", html); shoot(base);
    const png = fs.readFileSync(base + ".png");
    if (png.length < 60000) throw new Error("the weekly card came out blank or half drawn (" + png.length + " bytes)");   // a failed script leaves a plain black image
    return png; }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/* Same shape as buildFunding and buildMovers, so run.mjs treats it like any other line */
export async function buildWeekLine(now, { fetcher = fetchWeek, render = renderHtml } = {}) {
  const data = await fetcher(now);
  if (data.skip) return data;
  const built = buildWeek(data);
  return { ...built, png: render(built.html), markets: data.markets };
}
