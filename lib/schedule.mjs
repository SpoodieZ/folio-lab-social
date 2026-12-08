// Hand-made drafts that are due on a date: drafts/schedule.json = [{ name, at (ISO time, UTC), hours }].
// A draft is due from `at` for `hours` hours (so a failed try is repeated by the next timer call) until it has been posted, with its reply if it has one.
// After the window it is left alone: a missed week is never posted late.
import fs from "node:fs";
import path from "node:path";

const read = (file, empty) => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : empty;
export const loadSchedule = root => read(path.join(root, "drafts", "schedule.json"), []);
export const loadPostedDrafts = stateDir => read(path.join(stateDir, "drafts.json"), {});
export function dueDrafts(schedule, posted, now) {
  return schedule.filter(e => { const at = Date.parse(e.at), t = +now; return t >= at && t < at + (e.hours || 12) * 36e5 && (!posted[e.name] || posted[e.name].replyPending); }).map(e => e.name);
}
