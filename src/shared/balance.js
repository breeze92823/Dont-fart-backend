// EVERY gameplay and economy number lives in this one file. It is shared: the same file is in the
// client (src/shared) and the server (src/shared); `npm run sync:shared` copies client -> server.
// Pure data and arithmetic: no Three.js, no DOM.
export const RULES_VERSION = 1 // sent on join; a client with another version is told to reload

export const lerp = (a, b, t) => a + (b - a) * t
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)

// --- Rooms --------------------------------------------------------------------
export const ROOM = {
  maxClients: 10,
  seats: 3, // real players per scene instance; bots fill the rest
  joinWindow: 8, // s after the start in which another player may still join
  countdown: 3, // s of 3-2-1 before the round clock starts
  tick: 1 / 20, // s, server simulation step
  vitalsEvery: 0.2, // s between private gas/suspicion corrections
  eventLead: 0.45, // s a timeline change may be announced early (never more than ~0.5)
  reconnect: 25, // s a dropped connection keeps its seat
  hold: 120, // s per round a player may be held safe: ad break, hidden tab, lost connection
}

// --- Gas and farting ------------------------------------------------------------
export const GAS = {
  start: 15, // % at round start
  yellow: 50,
  red: 80,
  tapWindow: 0.25, // s: released sooner = quiet fart, held longer = loud
  quietRate: 32, // gas/s while still quiet (a full tap window lets out 8)
  tapMin: 5, // gas the shortest tap lets out
  loudRate: 45, // gas/s while loud
  loudRamp: 1, // s from quiet-ish to full loudness
  cooldown: 0.22, // s between farts
  blowoutTime: 1.6, // s an uncontrolled blowout lasts
  blowoutSuspicion: 35, // jump with nobody distracted
  blowoutSuspicionLook: 16, // jump while nobody looks
  blowoutSuspicionLoud: 4, // jump under a loud noise
}

// --- Suspicion --------------------------------------------------------------------
export const SUS = {
  quietTap: 9, // added by a whole quiet tap in plain sight
  loudRate: 46, // /s at full loudness in plain sight
  loudBase: 14, // the instant a loud fart starts in plain sight
  lookLoudRate: 17, // /s at full loudness when nobody looks but it is quiet
  decay: 3.2, // /s once calm
  decayDelay: 1.4, // s without exposure before it falls
  grace: 0.15, // s of latency favour at every cover change
  warnAt: 50, // crossing this counts as a warning
  smellGain: 0.012, // smell per gas unit released
  smellDecay: 0.12, // /s
  smellSus: 1.6, // /s at full smell while watched
  decayEnd: 0.6, // difficulty: decay multiplier at scene 30
  scale: 0.9, // difficulty: multiplier at scene 1 ...
  scaleEnd: 1.55, // ... and at scene 30
}

// --- Coins ---------------------------------------------------------------------------
export const COIN = {
  perGas: 0.155,
  quiet: 0.9, // loudness factor of a tap
  loud: 1.7, // loudness factor at full volume
  coverNone: 0.25,
  coverLook: 1,
  coverLoud: 1.35,
  pressure: 0.9, // extra factor at a completely full belly
  perfect: 1.5, // a big fart that fits completely inside one window
  perfectGas: 40, // % of the meter released in one go
  close: 1.25, // stopped within closeTime of being seen
  closeTime: 0.35,
  comboStep: 0.12, // per combo point
  comboMax: 10,
  comboTap: 0.34, // combo points for a tap (a loud fart is worth 1)
  sceneGrowth: 1.07, // coin multiplier per scene
  mode: { normal: 1, hard: 1.7, nightmare: 2.8, endless: 1.3 },
  winBonus: 0.25, // share of the round's coins added for surviving
  firstClear: 1, // extra share the first time a scene is cleared in a mode
  caughtKeep: 0.4, // share kept when caught
  targetPerGas: 0.21, // star-3 coin target per gas unit the round produces, at scene 1 ...
  targetEnd: 0.4, // ... and at scene 30 (longer combos)
}

// --- Difficulty: scene 1 -> 30 -----------------------------------------------------------
export const DIFF = {
  round: [35, 90], // s
  roundCurve: 0.65,
  gasFill: [35, 12], // s to fill the meter
  window: [[4, 6], [1.5, 2]], // s of cover
  warn: [1.2, 0.5], // s of warning before cover ends
  tell: [1.1, 0.6], // s a distraction announces itself
  danger: [[2.4, 3.6], [2.2, 4]], // s watched between covers
  fakeFrom: 8, // scene from which fake-outs appear
  fake: 0.22, // chance at scene 30
  glanceFrom: 12, // a second watcher looks up in the middle of a quiet window
  glance: 0.3,
  overlapFrom: 10, // a loud event starts during a quiet one
  overlap: 0.3,
  trapEvery: [3, 2], // covers between traps
  hard: { speed: 1.12, window: 0.9, sus: 1.12, extra: 0.15 },
  nightmare: { speed: 1.22, window: 0.82, sus: 1.25, extra: 0.28 },
  endless: { from: 0.1, perMinute: 0.17, max: 1.35 },
}

export const TRAP = {
  silence: { dur: [2.6, 3.8], sus: 1.7, gas: 1 },
  inspect: { dur: [2.4, 3.4], sus: 1.45, gas: 1, holdAt: 70, holdSus: 7 }, // a full belly shows
  sniff: { dur: [2.2, 3], sus: 1.2, gas: 1, smell: 14 }, // smell gives you away
  poses: { dur: [3, 4], sus: 1, gas: 1.9 },
  still: { dur: [2.4, 3], sus: 1.8, gas: 1.15 },
  sudden: { warn: 0.6, minWarn: 0.35, cut: [0.35, 0.6] }, // a cover that ends early
  linger: { decay: 0.3, sus: 3 }, // passive: smell stays and matters more
  flare: { sus: 1.9 }, // passive: loud farts under quiet cover are noticed more
  echo: { time: 0.6 }, // passive: a loud fart keeps sounding this long
  sensor: { jump: 16 }, // passive: any loud fart without a loud noise trips it
}

// --- Items ---------------------------------------------------------------------------------
export const ITEMS = {
  spray: { price: 40, sus: 45, name: 'Fresh Spray', text: 'Clears the smell. Suspicion drops a lot.' },
  gum: { price: 35, time: 7, gas: 0.3, name: 'Mint Gum', text: 'Gas builds up much slower for 7 seconds.' },
  shoe: { price: 60, time: 4.5, sus: 12, name: 'Stinky Shoe', text: 'Everyone blames somebody else for a moment.' },
  nuke: { price: 400, cover: 3.4, bonus: 14, cooldown: 60, gas: 60, name: 'Nuke', text: 'A gigantic fart covers the whole room. Everyone gets coins.' },
}
export const ITEM_MAX = 99
export const itemPrice = (id, chapter) => Math.round((ITEMS[id].price * 1.55 ** (chapter - 1)) / 5) * 5
export const TROLLS = {
  cooldown: 9,
  list: [
    { id: 'squeak', name: 'Squeaky chair' },
    { id: 'fake', name: 'Fake fart' },
    { id: 'confetti', name: 'Confetti' },
  ],
}

// --- Upgrades (coins). cost(l) = base * growth^l, with a discount on the first few levels ----------
export const UPGRADES = {
  capacity: { name: 'Big Belly', text: 'Hold more gas', max: 25, base: 650, growth: 1.31, per: 0.03, icon: 'belly' },
  value: { name: 'Golden Gas', text: 'Farts pay more coins', max: 40, base: 480, growth: 1.184, per: 0.1, icon: 'coin' },
  quiet: { name: 'Silencer', text: 'Loud farts draw less attention', max: 25, base: 750, growth: 1.31, per: 0.012, icon: 'quiet' },
  calm: { name: 'Poker Face', text: 'Suspicion falls faster', max: 25, base: 750, growth: 1.31, per: 0.04, icon: 'calm' },
  items: { name: 'Better Gadgets', text: 'Items work better', max: 20, base: 960, growth: 1.401, per: 0.04, icon: 'gadget' },
  offline: { name: 'Dream Farts', text: 'Earn more while you are away', max: 15, base: 1610, growth: 1.568, per: 0.004, icon: 'moon' },
}
const tidy = (n) => (n < 100 ? Math.round(n) : n < 1000 ? Math.round(n / 5) * 5 : Number(n.toPrecision(3)))
export const upgradeCost = (id, level) => tidy(UPGRADES[id].base * UPGRADES[id].growth ** level * Math.min(1, 0.11 + level * 0.11))

// --- Progression gates -------------------------------------------------------------------------------
// A chapter (5 scenes) opens with enough stars AND a high enough Fart Level (= all upgrade levels
// added up, 150 at most), so upgrades carry the player through Normal, Hard and Nightmare.
export const CHAPTER_SIZE = 5
export const CHAPTER_STARS = [0, 10, 21, 33, 46, 60]
export const CHAPTER_LEVEL = {
  normal: [0, 8, 18, 30, 42, 54],
  hard: [36, 46, 56, 66, 76, 86],
  nightmare: [82, 92, 102, 112, 122, 132],
}
export const ENDLESS_FROM = 5 // cleared scenes that open Endless
export const MODES = ['normal', 'hard', 'nightmare']

// --- Retention -------------------------------------------------------------------------------------
export const OFFLINE = { share: 0.2, capHours: 12, minMinutes: 5, welcomeHours: 48, welcomeBonus: 1.5 }
export const RATE = { ease: 0.12, start: 1500 } // coins per hour: running average of active play
export const GIFTS = {
  waits: [150, 300, 420, 600, 900], // s online until each gift; the last repeats
  hours: [0.02, 0.03, 0.035, 0.045, 0.06], // hours of income each is worth
  min: [40, 60, 90, 120, 200], // never less than this many coins
  item: ['gum', 'spray', 'shoe', 'gum', 'spray'],
  perDay: 6, // coin gifts per UTC day at full value; later ones are worth a quarter
}
export const DAILY = {
  hours: [0.1, 0.12, 0.15, 0.18, 0.22, 0.28, 0.5],
  min: [100, 150, 220, 300, 420, 600, 1200],
  items: [{ spray: 1 }, { gum: 2 }, { shoe: 1 }, { spray: 2 }, { gum: 3 }, { shoe: 2 }, { nuke: 1, spray: 3 }],
}
// Rotating quests, one at a time. Reward = coins * the chapter's quest multiplier.
export const QUESTS = [
  { id: 'sneaky', name: 'Sneaky farts', need: 3, coins: 30 },
  { id: 'loud', name: 'Loud farts', need: 4, coins: 40 },
  { id: 'wins', name: 'Win rounds', need: 2, coins: 60 },
  { id: 'blame', name: 'Blame someone', need: 1, coins: 40 },
  { id: 'combo', name: 'Reach combo x4', need: 1, coins: 45 },
  { id: 'perfect', name: 'Perfect farts', need: 2, coins: 55 },
  { id: 'gas', name: 'Release gas', need: 300, coins: 35 },
  { id: 'star3', name: 'Earn 3 stars', need: 1, coins: 70 },
  { id: 'items', name: 'Use items', need: 2, coins: 40 },
  { id: 'close', name: 'Close calls', need: 1, coins: 50 },
]
export const questCoins = (q, chapter, rate = 0) => Math.round(Math.max(q.coins * 1.7 ** (chapter - 1), rate * q.coins * 0.00015))

// --- Collections (cosmetic, coins) --------------------------------------------------------------------
const cos = (id, name, price, extra) => ({ id, name, price, ...extra })
export const COSMETICS = {
  sound: [
    cos('classic', 'Classic', 0, { pitch: 1, wet: 0.35, buzz: 0.5 }),
    cos('squeaker', 'Squeaker', 1100, { pitch: 1.9, wet: 0.05, buzz: 0.2 }),
    cos('tuba', 'Tuba', 3200, { pitch: 0.62, wet: 0.1, buzz: 0.85 }),
    cos('duck', 'Rubber Duck', 9400, { pitch: 1.55, wet: 0.2, buzz: 1 }),
    cos('swamp', 'Swamp', 29000, { pitch: 0.8, wet: 1, buzz: 0.45 }),
    cos('motor', 'Motorbike', 86000, { pitch: 0.7, wet: 0, buzz: 1.2 }),
    cos('robot', 'Robot', 290000, { pitch: 1.1, wet: 0, buzz: 1, steps: 6 }),
    cos('opera', 'Opera Star', 940000, { pitch: 1.35, wet: 0, buzz: 0.4, vibrato: 1 }),
  ],
  cloud: [
    cos('green', 'Fresh Green', 0, { color: '#8fd14a' }),
    cos('lime', 'Toxic Lime', 900, { color: '#d4ff3a' }),
    cos('pink', 'Bubblegum', 3600, { color: '#ff8fd0' }),
    cos('blue', 'Blue Cheese', 11000, { color: '#6ec6ff' }),
    cos('purple', 'Grape Soda', 32000, { color: '#b37bff' }),
    cos('fire', 'Chilli', 110000, { color: '#ff7a2e' }),
    cos('gold', 'Pure Gold', 400000, { color: '#ffd23c' }),
    cos('rainbow', 'Rainbow', 1300000, { color: '#ffffff', rainbow: true }),
  ],
  desk: [
    cos('none', 'Nothing', 0),
    cos('duckie', 'Duckie', 1400),
    cos('cactus', 'Cactus', 4700),
    cos('beans', 'Can of Beans', 14000),
    cos('globe', 'Snow Globe', 47000),
    cos('trophy', 'Tiny Trophy', 160000),
    cos('ufo', 'Little UFO', 540000),
    cos('crown', 'Crown', 1500000),
  ],
  pose: [
    cos('cheer', 'Cheer', 0),
    cos('flex', 'Flex', 1800),
    cos('wave', 'Royal Wave', 5800),
    cos('dab', 'Dab', 20000),
    cos('robot', 'Robot Arms', 65000),
    cos('fan', 'Fan the Air', 220000),
    cos('zen', 'Zen Master', 720000),
    cos('king', 'Champion', 1800000),
  ],
}

// --- Derived ----------------------------------------------------------------------------------------------
export const levelOf = (up) => Object.keys(UPGRADES).reduce((n, k) => n + (up[k] | 0), 0)
export const chapterOf = (n) => Math.ceil(n / CHAPTER_SIZE)
export const sceneMul = (n) => COIN.sceneGrowth ** (n - 1)

// The numbers one round runs on. `d` is the difficulty 0..1 (scene 1..30), above 1 in Endless.
export function roundParams(n, mode = 'normal', d = (n - 1) / 29) {
  const m = DIFF[mode] ?? { speed: 1, window: 1, sus: 1, extra: 0 }
  const speed = m.speed ?? 1
  const w = m.window ?? 1
  const extra = m.extra ?? 0
  const e = clamp(d, 0, 1)
  const over = Math.max(0, d - 1)
  const duration = mode === 'endless' ? Infinity : Math.round(lerp(DIFF.round[0], DIFF.round[1], e ** DIFF.roundCurve))
  const gasFill = Math.max(8, lerp(DIFF.gasFill[0], DIFF.gasFill[1], e) / (speed * (1 + over * 0.5)))
  const window = [0, 1].map((i) => Math.max(1.1, lerp(DIFF.window[0][i], DIFF.window[1][i], e) * w * (1 - over * 0.3)))
  const ramp = (from) => clamp((d * 29 + 1 - from) / (30 - from), 0, 1)
  return {
    n,
    mode,
    d,
    duration,
    gasRate: 100 / gasFill,
    window,
    warn: Math.max(0.4, lerp(DIFF.warn[0], DIFF.warn[1], e) * (w > 0.8 ? 1 : 0.9)),
    tell: Math.max(0.45, lerp(DIFF.tell[0], DIFF.tell[1], e)),
    danger: [0, 1].map((i) => lerp(DIFF.danger[0][i], DIFF.danger[1][i], e)),
    fake: ramp(DIFF.fakeFrom) * DIFF.fake + (n >= 3 || mode === 'endless' ? extra * 0.7 : extra * 0.4),
    glance: ramp(DIFF.glanceFrom) * DIFF.glance + extra * 0.6,
    overlap: ramp(DIFF.overlapFrom) * DIFF.overlap,
    trapEvery: Math.round(lerp(DIFF.trapEvery[0], DIFF.trapEvery[1], e)),
    sus: lerp(SUS.scale, SUS.scaleEnd, e) * (m.sus ?? 1) * (1 + over * 0.4),
    decay: lerp(1, SUS.decayEnd, e),
    coins: COIN.perGas * sceneMul(n) * COIN.mode[mode],
    target: mode === 'endless' ? 0 : Math.round((duration / gasFill) * 100 * lerp(COIN.targetPerGas, COIN.targetEnd, e) * sceneMul(n) * COIN.mode[mode]),
  }
}

// What a player's upgrades do in a round.
export function perks(up = {}) {
  const l = (id) => clamp(up[id] | 0, 0, UPGRADES[id].max) * UPGRADES[id].per
  return { capacity: 1 + l('capacity'), value: 1 + l('value'), quiet: 1 - l('quiet'), calm: 1 + l('calm'), items: 1 + l('items'), offline: l('offline') }
}
