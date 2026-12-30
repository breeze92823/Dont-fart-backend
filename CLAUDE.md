# Don't Fart: SERVER

Colyseus + MongoDB (TypeScript, ESM, Node 22+). The client is `../Dont-fart` (its own git repo). Rules: `../GAME_SPEC.md`; state of the work: `../PROGRESS.md`.

## Commands
`npm start` (tsx watch, port 2567) · `npm run build` · `npm test` (mocha, in-memory database, mocked platform). `/health` is for Legion; `/monitor` and the playground are dev only.

## The server owns the truth
- `src/shared/` is a **copy** of the client's rules. Never edit it here: edit the client's and run `npm run sync:shared` there (a test compares the hash).
- `rooms/GameRoom.ts`: room `game`, at most 10 players (`ROOM_MAX_CLIENTS`, also sent as `roomSize` by the deploy). It wraps one `Host`, which runs the scene instances (3 real players each). No schema state: everything is messages, and each player gets only their own instance.
- Client -> server (intentions only): `play {scene, mode}`, `fart {on}`, `item {id}`, `troll {id}`, `act {do, ...}` (buy, equip, claim), `giveup`, `quit`, `emote {id}`, `hold {on}` (ad break or hidden tab: kept safe, limited by `ROOM.hold`), `look`, `identify {token}`, `revive {token}`, `video {id, token}`. Unknown messages are ignored; prices and rewards are looked up here.
- Server -> client: `hello`, `profile`, `inst`, `seg` (at most 0.45 s early, without durations), `me` (5/s), `seat`, `gone`, `pfart`, `item`, `nuke`, `troll`, `emote`, `caught`, `pcaught`, `revive`, `result`, `quest`, `questn`, `acted`, `denied`, `notice`, `knobs`, `moving`, `reviveNo`, `videoOk`, `videoNo`.
- Identity: only `verifyToken` (`platform/boxity.ts`) decides who somebody is. No or refused token = guest, never saved. When the platform or the database cannot answer, the join is refused rather than risking a wrong save.
- `db.ts`: one document per account, `{ profile, session }`. The newest connection takes the `session` over; an older one can no longer write. `carriedFrom` moves a guest save into an empty account once. `test/mongo.test.ts` needs `MONGODB_TEST_URI` (set in the workflow).
- SIGTERM: the room locks, running rounds finish (max 110 s), everything is saved, clients get `moving` and rejoin elsewhere.

## Platform (`src/platform/`, all no-ops outside Bloxity hosting)
`events.ts` (knobs; every reward is multiplied through `Host.opt()` -> `profile.reward()`), `reports.ts` (leaderboards, profile stats, ribbons, video items), `room-reporter.ts` (Open Rooms).
Ribbons and video items are on (`APPROVED`): the owner approved `RIBBONS_AND_VIDEO_ITEMS.md` in the client repo on 30 December 2026. Keys and ids are permanent; ask the owner before adding one.

Deploy: `.github/workflows/deploy.yml` (main = prod channel, dev = dev channel, optional stage). Needs `LEGION_GAME_ID` and `LEGION_DEPLOY_TOKEN`.
