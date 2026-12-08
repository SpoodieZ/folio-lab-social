// One-off posts written by hand: a folder drafts/<name>/ with post.txt, card.png and alt.txt.
// A draft is posted only when the owner starts the post-draft workflow, and only once: state/drafts.json remembers it.
// Same writing rules as the automatic lines (lint), plus X's own limit of one cashtag per post. No reply is ever posted.
import fs from "node:fs";
import path from "node:path";
import { lint } from "./check.mjs";

const NAME = /^[a-z0-9][a-z0-9-]{0,60}$/;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// A draft that states facts carries verify.json = [{ url, has: [phrases] }]: the TxFlow docs must still say them at posting time.
const SOURCE = "https://docs.txflow.com/";
export const htmlText = html => html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
export async function fetchPage(url) {
  const r = await fetch(url, { headers: { "User-Agent": "folio-lab-check" }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error("source page answered " + r.status + ": " + url);
  return htmlText(await r.text());
}

export async function runDraft({ name, root, stateDir, mode, dry = false, killPaths = [], makeClient, log, now = new Date(), fetchText = fetchPage }) {
  const line = "draft:" + name;
  if (mode === "off") { log({ line, decision: "skip", reason: "SOCIAL_MODE is off" }); return 0; }
  if (!NAME.test(name)) { log({ line, decision: "refused", reason: "draft name must be lowercase letters, digits and dashes" }); return 1; }
  if (killPaths.some(p => fs.existsSync(p))) { log({ line, decision: "skip", reason: "kill switch file is present" }); return 0; }

  const dir = path.join(root, "drafts", name), file = f => path.join(dir, f);
  for (const f of ["post.txt", "card.png", "alt.txt"]) if (!fs.existsSync(file(f))) { log({ line, decision: "refused", reason: "missing drafts/" + name + "/" + f }); return 1; }

  const stateFile = path.join(stateDir, "drafts.json");
  let state = {};
  if (fs.existsSync(stateFile)) { try { state = JSON.parse(fs.readFileSync(stateFile, "utf8")); } catch { throw new Error("state/drafts.json is damaged, not posting"); } }
  if (state[name]) { log({ line, decision: "skip", reason: "already posted as " + state[name].postId }); return 0; }

  const text = fs.readFileSync(file("post.txt"), "utf8").trim(), alt = fs.readFileSync(file("alt.txt"), "utf8").trim(), png = fs.readFileSync(file("card.png"));
  const fails = lint({ text, alt }, { replyMode: "none" }).fails.slice();
  if (!png.subarray(0, 8).equals(PNG)) fails.push("card.png is not a PNG file");
  if (png.length > 5e6) fails.push("card.png is over 5 MB");
  const cash = (text.match(/\$[A-Za-z]{2,}/g) || []).length; if (cash > 1) fails.push(cash + " cashtags (X allows one per post)");
  if (fails.length) { log({ line, decision: "refused", reason: "checks: " + fails.join("; ") }); return 1; }

  for (const { url, has } of fs.existsSync(file("verify.json")) ? JSON.parse(fs.readFileSync(file("verify.json"), "utf8")) : []) {
    if (!url.startsWith(SOURCE)) { log({ line, decision: "refused", reason: "verify.json may only name pages of " + SOURCE }); return 1; }
    const page = await fetchText(url), gone = has.filter(phrase => !page.includes(phrase));
    if (gone.length) { log({ line, decision: "refused", reason: `the source no longer says "${gone[0]}" (${url}); draft not posted` }); return 1; }
  }

  if (mode === "dry" || dry) { log({ line, decision: "dry-run", reason: "checked, nothing posted (" + text.length + " characters, image " + png.length + " bytes)" }); return 0; }

  const x = makeClient();
  const mediaId = await x.uploadImage(png);
  await x.setAlt(mediaId, alt);
  const postId = await x.post({ text, mediaIds: [mediaId] });
  state[name] = { postId, at: now.toISOString() };
  fs.mkdirSync(stateDir, { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(state, null, 1));
  log({ line, decision: "posted", reason: "post " + postId });
  return 0;
}
