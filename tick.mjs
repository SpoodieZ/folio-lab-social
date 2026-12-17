// One call for every line:  node tick.mjs   (the workflow's line "all", meant for ONE outside timer that fires every 30 minutes, all day)
// A timed line runs only when the posting rules allow it right now; that check writes no log line, so a quiet tick makes no commit.
// Each line still goes through run.mjs with all its own rules. "force" is never used here.
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT, STATE_DIR } from "./lib/log.mjs";
import { loadState, decide } from "./lib/guard.mjs";
import { loadSchedule, loadPostedDrafts, dueDrafts } from "./lib/schedule.mjs";
import fs from "node:fs";

export const ORDER = ["up", "week", "funding", "down", "new"];
// due/draft: scheduled hand-made drafts (drafts/schedule.json), looked at after the lines; each goes through post_draft.mjs with all its checks
export function tick({ config, load, now = () => new Date(), run, say = console.log, killPaths, due = () => [], draft = () => 0 }) {
  let code = 0;
  for (const line of ORDER) {
    // line "new" is event-driven and checks itself. The state is read again before each line: once funding has posted, its backup stays closed
    if (line !== "new") {
      const g = decide({ line, cfg: config.lines[line], config, state: load(), now: now(), ...(killPaths ? { killPaths } : {}) });
      if (!g.ok) { say(`[${line}] not now · ${g.reason}`); continue; }
    }
    if (run(line) !== 0) code = 1;
  }
  try { for (const name of due(now())) if (draft(name) !== 0) code = 1; }
  catch (e) { say("[draft] the schedule could not be read · " + e.message); code = 1; }
  return code;
}
if (import.meta.url === "file://" + process.argv[1]) {
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, "config.json"), "utf8"));
  const run = line => spawnSync(process.execPath, [path.join(ROOT, "run.mjs"), line], { stdio: "inherit", env: { ...process.env, FORCE: "0" }, timeout: 6 * 60e3 }).status ?? 1;
  const due = now => dueDrafts(loadSchedule(ROOT), loadPostedDrafts(STATE_DIR), now);
  const draft = name => spawnSync(process.execPath, [path.join(ROOT, "post_draft.mjs"), name], { stdio: "inherit", env: { ...process.env, DRY: "0", UPLOAD_ONLY: "0" }, timeout: 6 * 60e3 }).status ?? 1;
  process.exit(tick({ config, load: loadState, run, due, draft }));
}
