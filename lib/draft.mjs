// One-off posts written by hand: a folder drafts/<name>/ with post.txt, alt.txt and either card.png or video.mp4.
// A draft is posted only when the owner starts the post-draft workflow, and only once: state/drafts.json remembers it.
// Same writing rules as the automatic lines (lint, which includes X's limit of one cashtag per post). A reply is posted only when the draft folder has reply.txt (with reply.png and reply-alt.txt): it carries the link, so lint runs in "link" mode.
import fs from "node:fs";
import path from "node:path";
import { lint, xLen } from "./check.mjs";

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

export async function runDraft({ name, root, stateDir, mode, dry = false, uploadOnly = false, killPaths = [], makeClient, log, now = new Date(), fetchText = fetchPage }) {
  const line = "draft:" + name;
  if (mode === "off") { log({ line, decision: "skip", reason: "SOCIAL_MODE is off" }); return 0; }
  if (!NAME.test(name)) { log({ line, decision: "refused", reason: "draft name must be lowercase letters, digits and dashes" }); return 1; }
  if (killPaths.some(p => fs.existsSync(p))) { log({ line, decision: "skip", reason: "kill switch file is present" }); return 0; }

  const dir = path.join(root, "drafts", name), file = f => path.join(dir, f);
  const isVideo = fs.existsSync(file("video.mp4")), media = isVideo ? "video.mp4" : "card.png";
  for (const f of ["post.txt", media, "alt.txt"]) if (!fs.existsSync(file(f))) { log({ line, decision: "refused", reason: "missing drafts/" + name + "/" + f }); return 1; }

  const stateFile = path.join(stateDir, "drafts.json");
  let state = {};
  if (fs.existsSync(stateFile)) { try { state = JSON.parse(fs.readFileSync(stateFile, "utf8")); } catch { throw new Error("state/drafts.json is damaged, not posting"); } }
  const save = () => { fs.mkdirSync(stateDir, { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(state, null, 1)); };
  const hasReply = fs.existsSync(file("reply.txt"));
  // the reply goes under a post that already exists; if it fails, only the reply is tried again, never the post
  const sendReply = async x => {
    const picture = await x.uploadImage(fs.readFileSync(file("reply.png")));
    await x.setAlt(picture, fs.readFileSync(file("reply-alt.txt"), "utf8").trim());
    state[name].replyId = await x.post({ text: fs.readFileSync(file("reply.txt"), "utf8").trim(), mediaIds: [picture], replyTo: state[name].postId });
    delete state[name].replyPending; save();
    log({ line, decision: "reply-posted", reason: "reply " + state[name].replyId });
  };
  if (state[name]) {
    if (state[name].replyPending && hasReply && mode === "live" && !dry && !uploadOnly) { await sendReply(makeClient()); return 0; }
    log({ line, decision: "skip", reason: "already posted as " + state[name].postId }); return 0;
  }

  const text = fs.readFileSync(file("post.txt"), "utf8").trim(), alt = fs.readFileSync(file("alt.txt"), "utf8").trim(), bytes = fs.readFileSync(file(media));
  const reply = hasReply ? fs.readFileSync(file("reply.txt"), "utf8").trim() : null;
  const fails = lint({ text, alt, reply }, { replyMode: hasReply ? "link" : "none" }).fails.slice();
  if (hasReply) {
    if (xLen(reply) > 280) fails.push("reply.txt is too long");
    if (!fs.existsSync(file("reply-alt.txt"))) fails.push("missing reply-alt.txt");
    const picture = fs.existsSync(file("reply.png")) ? fs.readFileSync(file("reply.png")) : null;
    if (!picture || !picture.subarray(0, 8).equals(PNG) || picture.length > 5e6) fails.push("reply.png is missing, not a PNG or over 5 MB");
  }
  if (isVideo) {
    if (bytes.subarray(4, 8).toString() !== "ftyp") fails.push("video.mp4 is not an MP4 file");
    if (bytes.length > 50e6) fails.push("video.mp4 is over 50 MB");
  } else {
    if (!bytes.subarray(0, 8).equals(PNG)) fails.push("card.png is not a PNG file");
    if (bytes.length > 5e6) fails.push("card.png is over 5 MB");
  }
  if (fails.length) { log({ line, decision: "refused", reason: "checks: " + fails.join("; ") }); return 1; }

  for (const { url, has } of fs.existsSync(file("verify.json")) ? JSON.parse(fs.readFileSync(file("verify.json"), "utf8")) : []) {
    if (!url.startsWith(SOURCE)) { log({ line, decision: "refused", reason: "verify.json may only name pages of " + SOURCE }); return 1; }
    const page = await fetchText(url), gone = has.filter(phrase => !page.includes(phrase));
    if (gone.length) { log({ line, decision: "refused", reason: `the source no longer says "${gone[0]}" (${url}); draft not posted` }); return 1; }
  }

  const size = (isVideo ? "video " : "image ") + bytes.length + " bytes";
  if (!uploadOnly && (mode === "dry" || dry)) { log({ line, decision: "dry-run", reason: "checked, nothing posted (" + text.length + " characters, " + size + ")" }); return 0; }
  if (uploadOnly && mode !== "live") { log({ line, decision: "skip", reason: "the upload test needs SOCIAL_MODE live" }); return 0; }

  const x = makeClient();
  const mediaId = isVideo ? await x.uploadVideo(bytes) : await x.uploadImage(bytes);
  // the upload test stops here: nothing is published, X drops unused media by itself
  if (uploadOnly) { log({ line, decision: "upload-test", reason: "X accepted the " + size + "; nothing posted" }); return 0; }
  if (!isVideo) await x.setAlt(mediaId, alt);   // alt text on X is for pictures; a video draft keeps alt.txt as its description
  const postId = await x.post({ text, mediaIds: [mediaId] });
  state[name] = { postId, at: now.toISOString(), ...(hasReply ? { replyPending: true } : {}) };
  save();
  log({ line, decision: "posted", reason: "post " + postId });
  if (hasReply) await sendReply(x);
  return 0;
}
