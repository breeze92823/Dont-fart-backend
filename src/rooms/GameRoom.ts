import { Room, CloseCode, type Client } from "colyseus";
import { DRAIN_SECONDS, MESSAGES_PER_SECOND, OUTFIT_MAX, ROOM_MAX_CLIENTS, SAVE_EVERY_MS } from "../constants.js";
import { loadPlayer, savePlayer } from "../db.js";
import { verifyReward, verifyToken, type Verified } from "../platform/boxity.js";
import { knobValues, liveEvents, onKnobsChange, rewardMul } from "../platform/events.js";
import { addVideo, queueRound, ribbonsCheck, ribbonsJoined, ribbonsLeft, videoItemsConfig } from "../platform/reports.js";
import { ROOM, RULES_VERSION } from "../shared/balance.js";
import { Host } from "../shared/host.js";
import { hasProgress, newProfile, readProfile } from "../shared/profile.js";

interface Seat {
  uid: string; // verified account id, "" = guest
  session: string;
  dirty: boolean;
  savedAt: number;
}

const PLAY = ["fart", "play", "item", "troll", "giveup", "quit", "emote", "act", "hold"] as const;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
// The outfit is drawn by the other clients: a plain key and plain ids only, never URLs.
export function cleanLook(raw: any): { key: string; equipped: Record<string, string> | null; proportions: Record<string, number> | null } {
  const key = /^[A-Za-z0-9_.~-]*$/.test(str(raw?.key, OUTFIT_MAX)) ? str(raw?.key, OUTFIT_MAX) : "";
  const obj = (v: any, ok: (x: any) => any) => {
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const out: any = {};
    for (const [k, x] of Object.entries(v).slice(0, 40)) if (/^[A-Za-z]{1,24}$/.test(k)) {
      const y = ok(x);
      if (y !== undefined) out[k] = y;
    }
    return out;
  };
  return {
    key,
    equipped: obj(raw?.equipped, (x) => (typeof x === "number" || (typeof x === "string" && /^[A-Za-z0-9_-]{0,40}$/.test(x)) ? String(x) : undefined)),
    proportions: obj(raw?.proportions, (x) => (typeof x === "number" && Number.isFinite(x) ? Math.max(-1, Math.min(5, x)) : undefined)),
  };
}

/**
 * Up to 10 players. Everything about scenes, seats, gas, suspicion, coins and purchases happens in
 * the shared Host; this class adds sockets, verified identity, saving and the platform.
 * Clients only ever send intentions.
 */
export class GameRoom extends Room {
  maxClients = ROOM_MAX_CLIENTS;
  maxMessagesPerSecond = MESSAGES_PER_SECOND;
  host!: Host;
  seats = new Map<string, Seat>();
  draining = false;
  private gone = new Set<string>();
  private offKnobs?: () => void;

  messages = {
    ...Object.fromEntries(PLAY.map((t) => [t, (client: Client, m: unknown) => {
      if (t === "play" && this.draining) return client.send("moving", {});
      this.host.message(client.sessionId, t, m && typeof m === "object" ? m : {});
    }])),
    look: (client: Client, m: any) => this.host.setLook(client.sessionId, cleanLook(m), ""),
    // Signed in or out in the middle of a session.
    identify: (client: Client, m: any) => void this.identify(client, m?.token),
    revive: (client: Client, m: any) => void this.revive(client, m?.token),
    video: (client: Client, m: any) => void this.video(client, str(m?.id, 32), m?.token),
    "*": () => {}, // unknown messages are ignored
  };

  onCreate(options: any) {
    this.autoDispose = true;
    if (options?.private === true) void this.setPrivate(true);
    this.host = new Host({
      send: (id: string, type: string, data: unknown) => this.clients.getById(id)?.send(type, data),
      save: (id: string) => {
        const s = this.seats.get(id);
        if (s) s.dirty = true;
      },
      rewardMul,
    });
    this.host.onResult = (pl: any, r: any) => {
      if (!pl.uid) return;
      queueRound(pl.uid, pl.profile, r);
      void ribbonsCheck(pl.uid, pl.profile);
    };
    let last = performance.now();
    this.setSimulationInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      this.host.tick(dt);
    }, ROOM.tick * 1000);
    this.clock.setInterval(() => void this.saveDirty(), SAVE_EVERY_MS);
    this.offKnobs = onKnobsChange(() => this.broadcast("knobs", this.knobs()));
  }

  knobs = () => ({ values: knobValues(), events: liveEvents() });

  async onAuth(_client: Client, options: any): Promise<{ who: Verified | null }> {
    if (options?.rules !== RULES_VERSION) throw new Error("outdated");
    const who = await verifyToken(options?.token);
    if (who === "error") throw new Error("identity unavailable");
    return { who };
  }

  async onJoin(client: Client, options: any, auth?: { who: Verified | null }) {
    await this.enter(client, auth?.who ?? null, cleanLook(options?.look), options);
  }

  private async enter(client: Client, who: Verified | null, look: any, options: any, carry?: any) {
    const uid = who?.id ?? "";
    if (uid) await this.evict(uid, client.sessionId);
    const { profile, session } = uid ? await loadPlayer(uid, who!.carriedFrom) : { profile: newProfile(Date.now()), session: "" };
    // Progress of this very connection as a guest follows into an account that has none yet.
    let mine = profile;
    if (carry && !hasProgress(profile) && hasProgress(carry)) mine = readProfile(structuredClone(carry));
    if (this.gone.delete(client.sessionId)) return; // left while the save was loading
    if (who?.outfitKey && !look.key) look.key = who.outfitKey;
    this.seats.set(client.sessionId, { uid, session, dirty: false, savedAt: Date.now() });
    const friends = Array.isArray(options?.friends) ? options.friends.filter((f: unknown) => typeof f === "string").slice(0, 100) : [];
    this.host.join(client.sessionId, { uid, name: who?.name ?? `Guest ${client.sessionId.slice(0, 3).toUpperCase()}`, look, profile: mine, party: str(options?.party, 64), friends });
    client.send("hello", { id: client.sessionId, uid, saved: !!uid, ...this.knobs(), video: videoItemsConfig() });
    if (uid) void ribbonsJoined(uid, mine);
  }

  // One account, one seat: an older connection of the same account is closed first, saved.
  private async evict(uid: string, except: string) {
    for (const [sid, s] of this.seats) {
      if (s.uid !== uid || sid === except) continue;
      await this.remove(sid);
      this.clients.getById(sid)?.leave(CloseCode.CONSENTED);
    }
  }

  async onLeave(client: Client, code?: number) {
    const sid = client.sessionId;
    if (!this.seats.has(sid)) return void this.gone.add(sid);
    if (code !== CloseCode.CONSENTED && !this.draining) {
      this.host.away(sid, true);
      try {
        await this.allowReconnection(client, ROOM.reconnect);
        this.host.away(sid, false);
        return;
      } catch {
        // Did not come back in time.
      }
    }
    await this.remove(sid);
  }

  private async remove(sid: string) {
    const pl = this.host.players.get(sid);
    this.host.leave(sid); // the seat goes back to a bot
    const s = this.seats.get(sid);
    this.seats.delete(sid);
    if (pl && s?.uid) {
      ribbonsLeft(s.uid);
      await this.write(s, pl);
    }
  }

  private async write(s: Seat, pl: any): Promise<boolean> {
    s.dirty = false;
    try {
      return await savePlayer(s.uid, s.session, pl.name, pl.profile);
    } catch (err) {
      console.warn("[room] save failed", (err as Error).message);
      s.dirty = true;
      return true;
    }
  }

  private async saveDirty(all = false) {
    await Promise.all([...this.seats].map(async ([sid, s]) => {
      // The gift timer and play time move all the time: write them once a minute.
      if (!s.uid || !(s.dirty || all || Date.now() - s.savedAt > 60_000)) return;
      const pl = this.host.players.get(sid);
      if (!pl) return;
      s.savedAt = Date.now();
      pl.profile.lastSeen = Date.now();
      if (!(await this.write(s, pl))) {
        // The account plays somewhere else now.
        const c = this.clients.getById(sid);
        this.seats.delete(sid);
        this.host.leave(sid);
        c?.send("notice", { text: "You are playing in another window." });
        c?.leave(CloseCode.CONSENTED);
      }
    }));
  }

  private async identify(client: Client, token: unknown) {
    const sid = client.sessionId;
    const s = this.seats.get(sid);
    if (!s) return;
    const who = await verifyToken(token);
    if (who === "error" || this.seats.get(sid) !== s) return;
    if ((who?.id ?? "") === s.uid) return;
    const pl = this.host.players.get(sid)!;
    const carry = s.uid ? null : pl.profile;
    const { look, friends, party } = pl;
    await this.remove(sid);
    await this.enter(client, who, look, { friends: [...friends], party }, carry);
  }

  // The token must be fresh, for this placement, and (when known) for this account.
  private async rewardFor(client: Client, token: unknown, placement: string) {
    const s = this.seats.get(client.sessionId);
    const r = s && (await verifyReward(token));
    if (!r || r.placement !== placement) return false;
    return !(s.uid && r.userId && r.userId.replace(/^legion_/, "") !== s.uid);
  }

  private async revive(client: Client, token: unknown) {
    const sid = client.sessionId;
    if (!(await this.rewardFor(client, token, "revive"))) return client.send("reviveNo", {});
    const pl = this.host.players.get(sid);
    if (!pl) return;
    if (!this.host.revive(sid)) {
      pl.profile.reviveOwed = true; // too late: kept for the next time
      this.host.save(sid);
      client.send("reviveNo", { owed: true });
    }
  }

  private async video(client: Client, id: string, token: unknown) {
    if (!(await this.rewardFor(client, token, `item-${id}`))) return client.send("videoNo", { id });
    const pl = this.host.players.get(client.sessionId);
    const r = pl && addVideo(pl.profile, id);
    if (!r) return client.send("videoNo", { id });
    this.host.save(client.sessionId);
    this.host.sendProfile(pl);
    client.send("videoOk", { id, ...r });
  }

  // SIGTERM: no new rounds, running ones may finish, everything is saved, then everyone moves on.
  async onBeforeShutdown() {
    this.draining = true;
    void this.lock();
    const end = Date.now() + DRAIN_SECONDS * 1000;
    const wait = async () => {
      const busy = [...this.host.instances.values()].some((i: any) => !i.round.over);
      if (busy && Date.now() < end) return void this.clock.setTimeout(wait, 500);
      await this.saveDirty(true);
      this.broadcast("moving", {});
      this.clock.setTimeout(() => void this.disconnect(), 300);
    };
    await wait();
  }

  async onDispose() {
    this.offKnobs?.();
    await this.saveDirty(true);
  }
}
