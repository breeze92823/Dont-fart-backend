// What the server tells Bloxity about players: leaderboards, profile stats, Game Ribbons and video
// items. All numbers come from the profiles this server owns, never from a client message.
import { env, hosted, report, untilDone } from "./boxity.js";
import { MODES } from "../shared/balance.js";
import { clearedCount, totalStars } from "../shared/profile.js";
import { SCENES } from "../shared/scenes.js";

type Profile = any;
const legion = (uid: string) => `legion_${uid}`;

// Approved by the game's owner on 30 December 2026 (RIBBONS_AND_VIDEO_ITEMS.md in the client repo).
// Keys and ids are permanent on Bloxity: never rename or reuse one. New entries need approval first.
export const APPROVED = { ribbons: true, videoItems: true };

// --- Leaderboards -------------------------------------------------------------------------------
export const BOARDS = [
  { id: "coins", label: "Coins earned", order: "desc", mode: "best", format: "compact", reset: "none" },
  { id: "stars", label: "Stars", order: "desc", mode: "best", format: "number", reset: "none" },
  { id: "endless", label: "Endless time", order: "desc", mode: "best", format: "time", reset: "weekly" },
  { id: "farts", label: "Farts this week", order: "desc", mode: "sum", format: "number", reset: "weekly" },
];
// --- Profile stats ("Only in this game") --------------------------------------------------------------
export const STATS = [
  { key: "coins", label: "Coins", type: "currency", sortOrder: 1 },
  { key: "stars", label: "Stars", type: "number", sortOrder: 2 },
  { key: "scenes", label: "Scenes cleared", type: "number", sortOrder: 3 },
  { key: "farts", label: "Total farts", type: "number", sortOrder: 4 },
  { key: "combo", label: "Best combo", type: "number", sortOrder: 5 },
  { key: "endless", label: "Best Endless time", type: "seconds", sortOrder: 6 },
];
const CEIL: Record<string, number> = { number: 1e9, currency: 1e12, seconds: 31_536_000_000 };
export function statValues(p: Profile): Record<string, number> {
  const raw: Record<string, number> = { coins: Math.floor(p.coins), stars: totalStars(p), scenes: clearedCount(p), farts: p.stats.farts, combo: p.stats.combo, endless: p.stats.endless };
  return Object.fromEntries(STATS.filter((s) => Number.isFinite(raw[s.key]) && raw[s.key] >= 0 && raw[s.key] <= CEIL[s.type]).map((s) => [s.key, raw[s.key]]));
}

const scores = new Map<string, { board: string; userId: string; score: number }>();
const stats = new Map<string, { userId: string; values: Record<string, number> }>();

// After a round: queue the player's numbers.
export function queueRound(uid: string, p: Profile, r: { mode: string; time: number; farts: number }) {
  if (!uid || !hosted()) return;
  const userId = legion(uid);
  const best = (board: string, score: number) => score > 0 && scores.set(`${board}|${userId}`, { board, userId, score: Math.floor(score) });
  best("coins", p.earned);
  best("stars", totalStars(p));
  if (r.mode === "endless") best("endless", r.time * 1000);
  const k = `farts|${userId}`;
  if (r.farts > 0) scores.set(k, { board: "farts", userId, score: (scores.get(k)?.score ?? 0) + r.farts });
  stats.set(userId, { userId, values: statValues(p) });
}

export async function flushReports() {
  if (!hosted()) return;
  while (scores.size) {
    const batch = [...scores.entries()].slice(0, 200);
    for (const [k] of batch) scores.delete(k);
    const r = await report("/v1/leaderboards/hosted/{game}/report", { boards: BOARDS, scores: batch.map(([, v]) => v) });
    if (!r || r.status >= 500) {
      // Put them back, without losing anything queued meanwhile.
      for (const [k, v] of batch) {
        const now = scores.get(k);
        if (!now) scores.set(k, v);
        else if (v.board === "farts") now.score += v.score;
      }
      break;
    }
    if (r.body?.dropped) console.log("[leaderboards]", JSON.stringify(r.body.dropped));
  }
  while (stats.size) {
    const batch = [...stats.entries()].slice(0, 200);
    for (const [k] of batch) stats.delete(k);
    const r = await report("/v1/games/{game}/stats", { definitions: STATS, players: batch.map(([, v]) => v) });
    if (!r || r.status >= 500) {
      for (const [k, v] of batch) if (!stats.has(k)) stats.set(k, v);
      break;
    }
    if (r.body?.dropped) console.log("[stats]", JSON.stringify(r.body.dropped));
  }
}

// --- Game Ribbons -----------------------------------------------------------------------------------------
const ribbon = (key: string, name: string, description: string, icon: string, rarity: string, has: (p: Profile) => boolean) => ({ key, name, description, icon, rarity, has });
const cleared = (p: Profile, id: string, m = 0) => (p.stars[id]?.[m] ?? -1) >= 1;
export const RIBBONS = [
  ribbon("welcome", "First Whiff", "Take a seat in the game.", "💨", "common", () => true),
  ribbon("exam", "Passed the Exam", "Survive The Exam.", "📝", "common", (p) => cleared(p, "exam")),
  ribbon("wedding", "Speak Now", "Survive The Wedding.", "💒", "uncommon", (p) => cleared(p, "wedding")),
  ribbon("combo10", "Wind Section", "Reach a combo of 10.", "🎺", "uncommon", (p) => p.stats.combo >= 10),
  ribbon("perfect50", "Perfect Timing", "Do 50 perfect farts.", "✨", "rare", (p) => p.stats.perfect >= 50),
  ribbon("summit", "World Peace", "Survive The World Peace Summit.", "🕊️", "rare", (p) => cleared(p, "summit")),
  ribbon("endless5", "Endless Wind", "Last 5 minutes in Endless Mode.", "♾️", "epic", (p) => p.stats.endless >= 300),
  ribbon("hardall", "Iron Belly", "Clear every scene on Hard.", "🛡️", "epic", (p) => SCENES.every((s) => cleared(p, s.id, MODES.indexOf("hard")))),
  ribbon("allstars", "Golden Cheeks", "Earn all 270 stars.", "👑", "legendary", (p) => totalStars(p) >= 270),
];
const owned = new Map<string, Set<string>>();
let ribbonsOff = false;
export async function ribbonsJoined(uid: string, p: Profile) {
  if (!uid || !APPROVED.ribbons || ribbonsOff || !hosted()) return;
  const r = await report("/v1/game-badges/hosted/{game}/owned", { gameSlug: env.slug(), userIds: [legion(uid)] });
  if (!r || r.status >= 300) return void (r?.status === 403 && (ribbonsOff = true));
  owned.set(uid, new Set(r.body?.owned?.[uid] ?? r.body?.owned?.[legion(uid)] ?? []));
  await ribbonsCheck(uid, p);
}
export async function ribbonsCheck(uid: string, p: Profile) {
  const have = owned.get(uid);
  if (!have || !APPROVED.ribbons || ribbonsOff) return;
  const won = RIBBONS.filter((b) => !have.has(b.key) && b.has(p));
  if (!won.length) return;
  for (const b of won) have.add(b.key);
  const r = await report("/v1/game-badges/hosted/{game}/award", { gameSlug: env.slug(), awards: won.map((b) => ({ userId: legion(uid), key: b.key })) });
  if (!r || r.status >= 300) for (const b of won) have.delete(b.key); // try again later
}
export const ribbonsLeft = (uid: string) => owned.delete(uid);

// --- Video items: watched videos instead of money ---------------------------------------------------------------
export const VIDEO_ITEMS = [
  { id: "spray-pack", name: "Spray Pack", description: "2 Fresh Sprays.", videos: 1, kind: "repeatable", best: false, give: (p: Profile) => void (p.inv.spray = Math.min(99, p.inv.spray + 2)) },
  { id: "double-coins", name: "Double Coins", description: "Double coins for 10 minutes.", videos: 2, kind: "timed", best: false, give: (p: Profile) => void (p.boost += 600) },
  { id: "gadget-box", name: "Gadget Box", description: "3 Mint Gums and 2 Stinky Shoes.", videos: 3, kind: "repeatable", best: false, give: (p: Profile) => void ((p.inv.gum = Math.min(99, p.inv.gum + 3)), (p.inv.shoe = Math.min(99, p.inv.shoe + 2))) },
  { id: "rainbow-cloud", name: "Rainbow Cloud", description: "The rainbow cloud, yours forever.", videos: 10, kind: "permanent", best: true, give: (p: Profile) => void (p.own.cloud.includes("rainbow") || (p.own.cloud.push("rainbow"), (p.eq.cloud = "rainbow"))) },
];
let videoConfig: any = null;
export const videoItemsConfig = () => (APPROVED.videoItems ? videoConfig : null);
// One verified video for an item. Returns true when the item was given.
export function addVideo(p: Profile, id: string): { given: boolean; n: number; need: number } | null {
  const it = VIDEO_ITEMS.find((v) => v.id === id);
  const cfg = videoConfig?.items?.find((x: any) => x.id === id);
  if (!APPROVED.videoItems || !it || cfg?.enabled === false) return null;
  if (it.kind === "permanent" && p.own.cloud.includes("rainbow")) return null;
  const need = Math.max(1, Number(cfg?.videos) || it.videos);
  const n = (p.video[id] ?? 0) + 1;
  p.video[id] = n >= need ? 0 : n;
  if (n >= need) it.give(p);
  return { given: n >= need, n: p.video[id], need };
}

export function installReports() {
  if (!hosted()) return;
  setInterval(() => void flushReports(), 20_000).unref();
  const declare = (path: string, body: unknown) =>
    untilDone(async () => {
      const r = await report(path, body);
      if (r && r.status < 300) return true;
      return r && (r.status === 401 || r.status === 403) ? (console.warn("[boxity] refused", path, r.status), false) : null;
    });
  declare("/v1/leaderboards/hosted/{game}/report", { boards: BOARDS, scores: [] });
  if (APPROVED.ribbons) declare("/v1/game-badges/hosted/{game}/declare", { gameSlug: env.slug(), badges: RIBBONS.map(({ has: _has, ...b }) => b) });
  // Reviving by video is the "Talk your way out" button.
  declare("/v1/video-rewards/hosted/{game}/declare", { gameSlug: env.slug(), revive: true, items: APPROVED.videoItems ? VIDEO_ITEMS.map(({ give: _give, ...v }) => v) : [] });
  const poll = async () => {
    const r = await report(`/v1/video-rewards/${encodeURIComponent(env.slug())}`);
    if (r && r.status < 300 && r.body?.config) videoConfig = r.body.config;
  };
  void poll();
  setInterval(() => void poll(), 60_000).unref();
}
export const __queues = { scores, stats };
export const __setVideoConfig = (c: any) => void (videoConfig = c);
