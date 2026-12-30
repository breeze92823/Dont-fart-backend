import assert from "assert";
import { __setPlayersForTest } from "../src/db.js";
import { __mockPlatform } from "../src/platform/boxity.js";
import { __setKnobs } from "../src/platform/events.js";
import { __setVideoConfig } from "../src/platform/reports.js";
import { ROOM_MAX_CLIENTS } from "../src/constants.js";
import { ROOM, RULES_VERSION, upgradeCost } from "../src/shared/balance.js";
import { newProfile } from "../src/shared/profile.js";
import { fakePlayers, sleep } from "./fakePlayers.js";
import { testServer } from "./server.js";

// Tokens look like "token-<id>"; anything else is refused, like the platform does.
const carried: Record<string, string[]> = {};
__mockPlatform({
  token: async (t) => (t.startsWith("token-") ? { id: t.slice(6), name: `Name ${t.slice(6)}`, outfitKey: "", carriedFrom: carried[t.slice(6)] ?? [] } : null),
  reward: async (t) => t.startsWith("reward:") ? { valid: true, placement: t.split(":")[1], userId: null } : (t.startsWith("reward-") ? { valid: true, placement: t.split("-")[1], userId: t.split("-")[2] ?? null } : null),
});

type Inbox = [string, any][];
const TYPES = ["hello", "profile", "inst", "seg", "me", "seat", "gone", "pfart", "item", "nuke", "troll", "emote", "caught", "pcaught", "revive", "result", "quest", "questn", "denied", "notice", "acted", "fart", "loud", "fartEnd", "blowout", "warning", "sensor", "knobs", "moving", "reviveNo", "videoOk", "videoNo"];

describe("game room", function () {
  let server: any;
  before(async () => (server = await testServer()));
  afterEach(() => {
    __setPlayersForTest(null);
    __setKnobs({});
  });

  const room = () => server.createRoom("game", {});
  async function enter(r: any, token = "", extra: any = {}) {
    const c: any = await server.connectTo(r, { rules: RULES_VERSION, token, ...extra });
    c.inbox = [] as Inbox;
    for (const t of TYPES) c.onMessage(t, (d: any) => c.inbox.push([t, d]));
    c.got = (t: string) => c.inbox.filter((m: any) => m[0] === t).map((m: any) => m[1]);
    return c;
  }
  const until = async (fn: () => any, ms = 4000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (fn()) return;
    assert.fail("timed out: " + fn.toString());
  };
  const me = (r: any, c: any) => r.host.players.get(c.sessionId);

  it("the room size matches the shared rules", () => assert.equal(ROOM_MAX_CLIENTS, ROOM.maxClients));

  it("ten clients on one scene split 3, 3, 2, 2 and stay in sync", async () => {
    const r = await room();
    const cs: any[] = [];
    for (let i = 0; i < 10; i++) {
      const c = await enter(r);
      cs.push(c);
      c.send("play", { scene: 1 });
    }
    await until(() => [...r.host.instances.values()].reduce((n: number, i: any) => n + i.members.size, 0) === 10);
    assert.deepEqual([...r.host.instances.values()].map((i: any) => i.members.size).sort().reverse(), [3, 3, 2, 2]);
    const inst = [...r.host.instances.values()][0] as any;
    inst.round.t = -0.2;
    await until(() => inst.round.t > 1.2);
    const members = cs.filter((c) => inst.members.has(c.sessionId));
    const last = members.map((c) => c.got("me").at(-1).t);
    assert.ok(Math.max(...last) - Math.min(...last) < 0.3, "same clock: " + last);
    // Everyone in the instance saw the same timeline, nobody else did.
    const segs = members.map((c) => JSON.stringify(c.got("seg").map((s: any) => [s.i, s.type, s.t0])));
    assert.ok(segs[0].length > 5 && segs.every((s) => s === segs[0]));
    // A fart is heard in its own instance only.
    members[0].send("fart", { on: true });
    await until(() => members[1].got("pfart").length > 0);
    const others = cs.filter((c) => !inst.members.has(c.sessionId));
    assert.ok(others.every((c) => !c.got("pfart").some((m: any) => m.from === members[0].sessionId)));
    // The eleventh player does not fit in this room.
    await assert.rejects(enter(r));
  });

  it("identity comes from the platform only: forged ids and tokens are guests", async () => {
    const db = fakePlayers([{ _id: "victim", profile: { ...newProfile(1), coins: 777, earned: 777 } }]);
    __setPlayersForTest(db);
    const r = await room();
    const bad = await enter(r, "eyJhbGciOiJub25lIn0.eyJzdWIiOiJ2aWN0aW0ifQ.", { userId: "victim", uid: "victim", name: "victim" });
    await until(() => bad.got("hello").length);
    assert.equal(bad.got("hello")[0].uid, "");
    assert.equal(me(r, bad).profile.coins, 0);
    assert.match(me(r, bad).name, /^Guest/);
    const good = await enter(r, "token-victim");
    await until(() => good.got("profile").length);
    assert.equal(good.got("profile")[0].coins, 777);
  });

  it("a client with other rules is refused", async () => {
    const r = await room();
    await assert.rejects(enter(r, "", { rules: 0 }));
  });

  it("forged messages change nothing", async () => {
    const r = await room();
    const c = await enter(r);
    await until(() => c.got("profile").length);
    const before = structuredClone(me(r, c).profile);
    for (const [t, m] of [
      ["profile", { coins: 1e9 }], ["result", { win: true, coins: 1e9 }], ["saveProgress", { coins: 1e9 }], ["me", { coins: 5e5, sus: 0 }],
      ["act", { do: "reward", coins: 1e9 }], ["act", { do: "upgrade", id: "value", cost: 0 }], ["act", { do: "cosmetic", kind: "cloud", id: "gold", price: 0 }],
      ["act", null], ["act", "x"], ["play", { scene: 30 }], ["play", { scene: "1; drop" }], ["item", { id: "nuke" }], ["giveup", {}], ["act", { do: "gift" }],
      ["act", { do: "daily", day: 6 }], ["revive", { token: "nonsense" }], ["revive", { token: "reward-other-1" }], ["video", { id: "rainbow-cloud", token: "reward-item" }],
    ] as any[]) c.send(t, m);
    await sleep(250);
    const p = me(r, c).profile;
    for (const k of ["coins", "earned", "stars", "up", "own", "inv", "daily"]) assert.deepEqual(p[k], (before as any)[k], k);
    assert.equal(me(r, c).inst, null);
  });

  it("saves the profile, restores it, and the newest connection owns it", async () => {
    const db = fakePlayers();
    __setPlayersForTest(db);
    const r = await room();
    const a = await enter(r, "token-u1");
    await until(() => me(r, a));
    me(r, a).profile.coins = 500;
    a.send("act", { do: "upgrade", id: "value" });
    await until(() => a.got("acted").length);
    // The same account from another room: takes the save over, the old one stops writing.
    await a.leave();
    await until(() => db.docs.get("u1")?.profile?.up?.value === 1);
    const r2 = await room();
    const b = await enter(r2, "token-u1");
    await until(() => b.got("profile").length);
    assert.equal(b.got("profile")[0].coins, 500 - upgradeCost("value", 0));
    const r3 = await room();
    const c = await enter(r3, "token-u1");
    await until(() => c.got("profile").length);
    me(r3, c).profile.coins = 9;
    me(r2, b).profile.coins = 1e6;
    r2.host.save(b.sessionId);
    await until(() => b.got("notice").length, 5000);
    assert.notEqual(db.docs.get("u1").profile.coins, 1e6);
  });

  it("never lets a player in when the save cannot be read", async () => {
    const db = fakePlayers([{ _id: "u2", profile: { coins: 5 } }]);
    db.fail = true;
    __setPlayersForTest(db);
    await assert.rejects(enter(await room(), "token-u2"));
    assert.equal(db.docs.get("u2").profile.coins, 5);
  });

  it("a guest save moves into a fresh account exactly once", async () => {
    const g = newProfile(1);
    g.earned = g.coins = 300;
    const db = fakePlayers([{ _id: "g1", profile: g }]);
    __setPlayersForTest(db);
    carried.new1 = carried.new2 = ["g1"];
    const r = await room();
    const a = await enter(r, "token-new1");
    const b = await enter(r, "token-new2");
    await until(() => a.got("profile").length && b.got("profile").length);
    assert.deepEqual([a.got("profile")[0].coins, b.got("profile")[0].coins], [300, 0]);
  });

  it("signing in during a session carries this session's guest progress", async () => {
    __setPlayersForTest(fakePlayers());
    const r = await room();
    const c = await enter(r);
    await until(() => me(r, c));
    Object.assign(me(r, c).profile, { coins: 120, earned: 120 });
    c.send("identify", { token: "token-u7" });
    await until(() => c.got("hello").length === 2);
    assert.equal(c.got("hello")[1].uid, "u7");
    assert.equal(me(r, c).profile.coins, 120);
  });

  it("a dropped connection comes back to its seat", async () => {
    const r = await room();
    const c = await enter(r);
    c.send("play", { scene: 1 });
    await until(() => c.got("inst").length);
    const token = c.reconnectionToken;
    const sid = c.sessionId;
    c.reconnection && (c.reconnection.enabled = false);
    c.connection.close(4010);
    await until(() => r.host.players.get(sid)?.away);
    assert.ok(r.host.players.get(sid).inst, "the seat is kept");
    const back = await server.sdk.reconnect(token);
    const seen: string[] = [];
    for (const t of TYPES) back.onMessage(t, () => seen.push(t));
    await until(() => seen.includes("inst"));
    assert.equal(r.host.players.get(sid).away, false);
    back.leave();
  });

  it("revive needs a verified reward for this placement and works once per token", async () => {
    const r = await room();
    const c = await enter(r);
    c.send("play", { scene: 1 });
    await until(() => c.got("inst").length);
    const round = me(r, c).inst.round;
    round.t = 1;
    Object.assign(round.players.get(c.sessionId), { sus: 100, calmT: 0 });
    await until(() => c.got("caught").length);
    c.send("revive", { token: "reward-shop-x" });
    await until(() => c.got("reviveNo").length);
    c.send("revive", { token: "reward-revive" });
    await until(() => c.got("revive").length);
    assert.equal(round.players.get(c.sessionId).caught, false);
    Object.assign(round.players.get(c.sessionId), { sus: 100, calmT: 0, shoeT: 0 });
    await until(() => c.got("caught").length === 2);
    c.send("revive", { token: "reward-revive" });
    await until(() => c.got("reviveNo").length === 2);
  });

  it("video items: one step per verified video, given at the count Bloxity sets", async () => {
    const r = await room();
    const c = await enter(r);
    await until(() => c.got("profile").length);
    const p = () => me(r, c).profile;
    const sprays = p().inv.spray;
    let ok = 0;
    let n = 0;
    const video = async (id: string, placement = `item-${id}`) => {
      c.send("video", { id, token: `reward:${placement}:${n++}` });
      ok++;
      await until(() => c.got("videoOk").length + c.got("videoNo").length === ok);
    };
    await video("spray-pack");
    assert.equal(p().inv.spray, sprays + 2);
    await video("gadget-box");
    await video("rainbow-cloud", "item-spray-pack"); // a token for a small item cannot pay a big one
    assert.deepEqual([p().video["gadget-box"], p().video["rainbow-cloud"]], [1, undefined]);
    // An admin lowers the price below the progress: the next video gives the item.
    __setVideoConfig({ items: [{ id: "gadget-box", videos: 1 }, { id: "double-coins", videos: 2, enabled: false }] });
    const shoes = p().inv.shoe;
    await video("gadget-box");
    assert.deepEqual([p().inv.shoe, p().video["gadget-box"]], [shoes + 2, 0]);
    await video("double-coins"); // switched off
    assert.equal(p().boost, 0);
    __setVideoConfig(null);
    for (let i = 0; i < 10; i++) await video("rainbow-cloud");
    assert.ok(p().own.cloud.includes("rainbow") && p().eq.cloud === "rainbow");
    await video("rainbow-cloud"); // already owned: nothing more to earn
    assert.equal(c.got("videoOk").length, 13); // 1 spray + 2 gadget box + 10 rainbow
    assert.equal(c.got("videoNo").length, 3);
  });

  it("event knobs multiply rewards and reach every client", async () => {
    const r = await room();
    const c = await enter(r);
    await until(() => c.got("profile").length);
    __setKnobs({ coinsMultiplier: 2, weather: "snow", lightTint: "javascript:", cloudSize: 99 });
    await until(() => c.got("knobs").length);
    assert.deepEqual(c.got("knobs")[0].values, { coinsMultiplier: 2, weather: "snow", lightTint: "#ffffff", lightIntensity: 1, cloudSize: 1 });
    me(r, c).profile.tut = true;
    const before = me(r, c).profile.coins;
    assert.equal(r.host.grant(c.sessionId, 50), 100);
    assert.equal(me(r, c).profile.coins, before + 100);
  });

  it("a shutdown lets the round finish, refuses new ones and saves everybody", async () => {
    const db = fakePlayers();
    __setPlayersForTest(db);
    const r = await room();
    const c = await enter(r, "token-u9");
    c.send("play", { scene: 1 });
    await until(() => c.got("inst").length);
    const round = me(r, c).inst.round;
    void r.onBeforeShutdown();
    await sleep(100);
    assert.equal(r.locked, true);
    assert.equal(c.got("moving").length, 0, "still playing");
    round.t = 34.9;
    await until(() => c.got("result").length);
    await until(() => c.got("moving").length);
    assert.equal(db.docs.get("u9").profile.stats.rounds, 1);
  });
});
