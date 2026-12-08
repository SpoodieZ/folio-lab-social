// Posts one hand-made draft:   node post_draft.mjs <name> [--dry]
// UPLOAD_ONLY=1: sends the picture or video to X to prove it is accepted, and posts nothing.
// Needs SOCIAL_MODE=live to post (dry: checks only). Exits 0 on a deliberate skip, 1 on an error.
import path from "node:path";
import { ROOT, STATE_DIR, log } from "./lib/log.mjs";
import { runDraft } from "./lib/draft.mjs";
import { credsFromEnv, makeX } from "./lib/x.mjs";

const name = process.argv[2] || "", mode = (process.env.SOCIAL_MODE || "off").toLowerCase(), dry = process.env.DRY === "1" || process.argv.includes("--dry");
let code = 1;
try {
  if (!["off", "dry", "live"].includes(mode)) throw new Error("SOCIAL_MODE must be off, dry or live (got " + mode + ")");
  code = await runDraft({ name, root: ROOT, stateDir: STATE_DIR, mode, dry, uploadOnly: process.env.UPLOAD_ONLY === "1", killPaths: [path.join(ROOT, "KILL"), path.join(STATE_DIR, "KILL")], makeClient: () => makeX(credsFromEnv()), log });
} catch (e) { log({ line: "draft:" + name, decision: "error", reason: String(e.message || e).slice(0, 300) }); }
process.exit(code);
