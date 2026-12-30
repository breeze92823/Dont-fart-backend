import assert from "assert";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { cleanLook } from "../src/rooms/GameRoom.js";
import { RIBBONS, VIDEO_ITEMS, statValues } from "../src/platform/reports.js";
import { newProfile } from "../src/shared/profile.js";

describe("shared rules and input cleaning", () => {
  it("the shared rules are an unedited copy of the client's (npm run sync:shared there)", () => {
    const dir = new URL("../src/shared/", import.meta.url);
    const h = createHash("sha256");
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".js")).sort()) h.update(f + "\n" + readFileSync(new URL(f, dir), "utf8").replace(/\r\n/g, "\n"));
    assert.equal(h.digest("hex"), readFileSync(new URL("HASH", dir), "utf8").trim());
  });
  it("looks keep plain ids and drop URLs, scripts and huge values", () => {
    const l = cleanLook({ key: "o1_s69cb.f05", equipped: { hatId: "12", evil: "https://x/y.glb", ["__proto__x"]: "1", faceId: 3 }, proportions: { height: 99, headScale: "2" } });
    assert.deepEqual(l, { key: "o1_s69cb.f05", equipped: { hatId: "12", faceId: "3" }, proportions: { height: 5 } });
    assert.equal(cleanLook({ key: "<script>" }).key, "");
    assert.deepEqual(cleanLook(null), { key: "", equipped: null, proportions: null });
  });
  it("ribbons and video items fit the platform's rules, and a new player only has the first ribbon", () => {
    const keys = RIBBONS.map((b) => b.key);
    assert.deepEqual(keys, ["welcome", "exam", "wedding", "combo10", "perfect50", "summit", "endless5", "hardall", "allstars"]);
    for (const b of RIBBONS) assert.ok(/^[a-z0-9_-]{1,50}$/.test(b.key) && ["common", "uncommon", "rare", "epic", "legendary"].includes(b.rarity));
    for (const v of VIDEO_ITEMS) assert.ok(/^[a-z0-9-]{1,32}$/.test(v.id) && v.videos >= 1 && v.videos <= 20);
    const p: any = newProfile(1);
    assert.deepEqual(RIBBONS.filter((b) => b.has(p)).map((b) => b.key), ["welcome"]);
    p.stars.exam = [1, -1, -1];
    p.stats.combo = 10;
    assert.deepEqual(RIBBONS.filter((b) => b.has(p)).map((b) => b.key), ["welcome", "exam", "combo10"]);
  });
  it("profile stats are finite and below the platform's ceilings", () => {
    const p: any = newProfile(1);
    p.coins = 1e14;
    assert.ok(!("coins" in statValues(p)));
    p.coins = 12.7;
    assert.equal(statValues(p).coins, 12);
  });
});
