// A player's saved progress and every rule that changes it: purchases, results, quests, gifts,
// daily rewards, offline earnings. Pure functions on a plain object, run by the server (and by the
// client only when it plays without a server). Nothing here ever costs real money.
import {
  CHAPTER_LEVEL, CHAPTER_SIZE, CHAPTER_STARS, COIN, COSMETICS, DAILY, ENDLESS_FROM, GIFTS, ITEMS, ITEM_MAX, MODES, 
  OFFLINE, QUESTS, RATE, UPGRADES, chapterOf, clamp, itemPrice, levelOf, perks, questCoins, upgradeCost,
} from './balance.js'
import { SCENES, SCENE_BY_ID } from './scenes.js'

const DAY = 86_400_000
export const utcDay = (now) => Math.floor(now / DAY)
export const utcWeek = (now) => Math.floor((utcDay(now) + 3) / 7) // weeks start on Monday
const num = (v, lo, hi, def = lo) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : def)
const int = (v, lo, hi, def = lo) => Math.floor(num(v, lo, hi, def))
export const COINS_MAX = 1e15

export function newProfile(now = 0) {
  return {
    v: 1, coins: 0, earned: 0,
    stars: {}, // sceneId -> [normal, hard, nightmare] (0..3; -1 = not cleared)
    up: Object.fromEntries(Object.keys(UPGRADES).map((k) => [k, 0])),
    inv: { spray: 1, gum: 1, shoe: 0, nuke: 0 },
    own: Object.fromEntries(Object.keys(COSMETICS).map((k) => [k, [COSMETICS[k][0].id]])),
    eq: Object.fromEntries(Object.keys(COSMETICS).map((k) => [k, COSMETICS[k][0].id])),
    quest: { i: 0, n: 0 },
    gift: { i: 0, left: GIFTS.waits[0], day: 0, n: 0 },
    daily: { day: 0, last: -1, claimed: [] },
    offline: 0, // coins waiting on the "while you were away" screen
    offlineHours: 0,
    lastSeen: now, rate: RATE.start,
    stats: { rounds: 0, wins: 0, farts: 0, loud: 0, gas: 0, caught: 0, perfect: 0, combo: 0, endless: 0, play: 0, week: 0, weekFarts: 0 },
    video: {}, // video item progress
    boost: 0, // s of double coins left (video item)
    reviveOwed: false, // a watched revive that arrived too late
    tut: false,
    guestUsed: false,
  }
}

// Rebuilds a profile from a stored document, dropping anything malformed.
export function readProfile(raw, now = Date.now()) {
  const p = newProfile(now)
  if (!raw || typeof raw !== 'object') return p
  p.coins = num(raw.coins, 0, COINS_MAX)
  p.earned = num(raw.earned, 0, COINS_MAX)
  for (const s of SCENES) {
    const r = raw.stars?.[s.id]
    if (Array.isArray(r)) p.stars[s.id] = MODES.map((_, i) => int(r[i], -1, 3, -1))
  }
  for (const k in UPGRADES) p.up[k] = int(raw.up?.[k], 0, UPGRADES[k].max)
  for (const k in ITEMS) p.inv[k] = int(raw.inv?.[k], 0, ITEM_MAX)
  for (const k in COSMETICS) {
    const ids = COSMETICS[k].map((c) => c.id)
    p.own[k] = [...new Set([ids[0], ...(Array.isArray(raw.own?.[k]) ? raw.own[k].filter((id) => ids.includes(id)) : [])])]
    if (p.own[k].includes(raw.eq?.[k])) p.eq[k] = raw.eq[k]
  }
  p.quest = { i: int(raw.quest?.i, 0, 1e9), n: num(raw.quest?.n, 0, 1e9) }
  p.gift = { i: int(raw.gift?.i, 0, 1e9), left: num(raw.gift?.left, 0, 3600, GIFTS.waits[0]), day: int(raw.gift?.day, 0, 1e7), n: int(raw.gift?.n, 0, 1e6) }
  const d = raw.daily ?? {}
  p.daily = { day: int(d.day, 0, 7), last: int(d.last, -1, 1e7, -1), claimed: Array.isArray(d.claimed) ? [...new Set(d.claimed.filter((i) => Number.isInteger(i) && i >= 0 && i < 7))] : [] }
  p.offline = num(raw.offline, 0, COINS_MAX)
  p.offlineHours = num(raw.offlineHours, 0, 1e5)
  p.lastSeen = num(raw.lastSeen, 0, now, now)
  p.rate = num(raw.rate, 0, COINS_MAX, RATE.start)
  for (const k in p.stats) p.stats[k] = num(raw.stats?.[k], 0, COINS_MAX)
  if (raw.video && typeof raw.video === 'object') for (const [k, v] of Object.entries(raw.video).slice(0, 40)) if (/^[a-z0-9-]{1,32}$/.test(k)) p.video[k] = int(v, 0, 100)
  p.boost = num(raw.boost, 0, 1e5)
  p.reviveOwed = raw.reviveOwed === true
  p.tut = raw.tut === true
  p.guestUsed = raw.guestUsed === true
  return p
}

export const hasProgress = (p) => p.earned > 0 || p.stats.rounds > 0

// --- Stars and unlocks -------------------------------------------------------------------------------
export function totalStars(p) {
  let n = 0
  for (const id in p.stars) for (const s of p.stars[id]) n += Math.max(0, s)
  return n
}
const clearedIn = (p, id, m = 0) => (p.stars[id]?.[m] ?? -1) >= 1
export const clearedCount = (p) => SCENES.filter((s) => clearedIn(p, s.id)).length

// null when the scene is open, else why not: { stars } or { level } needed, or { after: scene name }.
export function lockOf(p, n, mode = 'normal') {
  if (mode === 'endless') return clearedCount(p) >= ENDLESS_FROM ? null : { cleared: ENDLESS_FROM }
  const s = SCENES[n - 1]
  if (!s || !CHAPTER_LEVEL[mode]) return { stars: Infinity }
  const c = chapterOf(n) - 1
  if (mode === 'normal') {
    if (n > 1 && !clearedIn(p, SCENES[n - 2].id)) return { after: SCENES[n - 2].name }
    if (totalStars(p) < CHAPTER_STARS[c]) return { stars: CHAPTER_STARS[c] }
  } else if (!clearedIn(p, s.id, MODES.indexOf(mode) - 1)) return { after: mode === 'hard' ? s.name : `${s.name} (Hard)` }
  return levelOf(p.up) < CHAPTER_LEVEL[mode][c] ? { level: CHAPTER_LEVEL[mode][c] } : null
}
// The furthest normal scene the player may play, 1..30.
export function frontier(p) {
  let n = 1
  while (n < SCENES.length && !lockOf(p, n + 1)) n++
  return n
}
export const chapterNow = (p) => chapterOf(frontier(p))

function pay(p, price) {
  if (!(price >= 0) || p.coins < price) return false
  p.coins -= price
  return true
}

// The ONE way coins are given for play: applies the event multiplier (Bloxity events) and boosts.
export function reward(p, coins, { mul = 1 } = {}) {
  const got = Math.max(0, Math.round(coins * mul))
  p.coins = Math.min(COINS_MAX, p.coins + got)
  p.earned = Math.min(COINS_MAX, p.earned + got)
  return got
}

// --- Quests: one at a time, always moving on ------------------------------------------------------------
export const questOf = (p) => {
  const q = QUESTS[(p.quest.i * 7) % QUESTS.length]
  return { ...q, n: Math.min(q.need, Math.floor(p.quest.n)), reward: questCoins(q, chapterNow(p), p.stats.rounds > 10 ? p.rate : 0) }
}
// Adds progress; returns the finished quest (already paid) or null.
export function questStep(p, id, by = 1, opt) {
  const q = questOf(p)
  if (q.id !== id || by <= 0) return null
  p.quest.n += by
  if (p.quest.n < q.need) return null
  const coins = reward(p, q.reward, opt)
  p.quest = { i: p.quest.i + 1, n: 0 }
  return { id: q.id, name: q.name, coins }
}

// --- Finishing a round ---------------------------------------------------------------------------------------
// `res` is Round.settle()'s result. Writes coins, stars and stats; returns what the results panel shows.
export function applyResult(p, res, { now = Date.now(), mul = 1 } = {}) {
  const s = SCENE_BY_ID[res.scene]
  const m = MODES.indexOf(res.mode)
  const st = p.stats
  const before = frontier(p)
  st.rounds++
  st.farts += res.farts
  st.loud += res.stats.loud
  st.gas += res.stats.gas
  st.perfect += res.stats.perfect
  st.combo = Math.max(st.combo, res.stats.combo)
  st.play += res.time
  if (st.week !== utcWeek(now)) {
    st.week = utcWeek(now)
    st.weekFarts = 0
  }
  st.weekFarts += res.farts
  let best = false
  let first = false
  if (res.mode === 'endless') {
    best = res.time > st.endless
    if (best) st.endless = res.time
  } else if (res.win) {
    st.wins++
    const row = (p.stars[s.id] ??= [-1, -1, -1])
    first = row[m] < 1
    best = res.stars > row[m]
    if (best) row[m] = res.stars
  } else st.caught++
  const boost = p.boost > 0 ? 2 : 1
  const coins = reward(p, res.coins * (1 + (first ? COIN.firstClear : 0)) * boost, { mul })
  const hourly = (coins / Math.max(20, res.time + 12)) * 3600
  p.rate += (hourly - p.rate) * RATE.ease
  const after = frontier(p)
  return {
    ...res, stats: undefined, coins, first, best, boost,
    perfect: res.stats.perfect, combo: res.stats.combo,
    unlocked: after > before ? SCENES[after - 1].name : null,
    next: res.win && s.n < SCENES.length && !lockOf(p, s.n + 1) ? s.n + 1 : null,
    gate: res.win && s.n < SCENES.length ? lockOf(p, s.n + 1) : null,
  }
}

// --- Time-based rewards ---------------------------------------------------------------------------------------------
const hoursOf = (p, h, min) => Math.max(min, Math.round(p.rate * h))

// On joining: offline earnings since lastSeen, and today's daily reward unlocks.
export function onJoin(p, now) {
  const hours = Math.max(0, now - p.lastSeen) / 3_600_000
  if (p.stats.rounds > 0 && hours * 60 >= OFFLINE.minMinutes) {
    const paid = Math.min(OFFLINE.capHours, hours)
    const back = hours >= OFFLINE.welcomeHours ? OFFLINE.welcomeBonus : 1
    p.offline += Math.round(p.rate * (OFFLINE.share + perks(p.up).offline) * paid * back)
    p.offlineHours = hours
  }
  p.lastSeen = now
  rollDaily(p, now)
}

export function rollDaily(p, now) {
  const d = p.daily
  const today = utcDay(now)
  if (d.last >= today) return false
  if (d.day === 0 || d.claimed.length >= 7) {
    d.day = 1
    d.claimed = []
  } else d.day = Math.min(7, d.day + 1)
  d.last = today
  return true
}

// Time online: the gift timer and the double-coin boost run down.
export function tickProfile(p, dt) {
  p.gift.left = Math.max(0, p.gift.left - dt)
  p.boost = Math.max(0, p.boost - dt)
}

export const dailyCoins = (p, i) => hoursOf(p, DAILY.hours[i], DAILY.min[i])

function giveItems(p, items) {
  for (const k in items) p.inv[k] = Math.min(ITEM_MAX, p.inv[k] + items[k])
}

// --- Actions a player may ask for ---------------------------------------------------------------------------------------
// Returns { ok, reason?, ... }. Prices are looked up here, never taken from the message.
export function applyAction(p, msg, now = Date.now(), opt = {}) {
  const no = (reason) => ({ ok: false, reason })
  switch (msg?.do) {
    case 'upgrade': {
      const u = Object.hasOwn(UPGRADES, msg.id) && UPGRADES[msg.id]
      if (!u) return no('unknown')
      if (p.up[msg.id] >= u.max) return no('max')
      if (!pay(p, upgradeCost(msg.id, p.up[msg.id]))) return no('coins')
      return { ok: true, level: ++p.up[msg.id] }
    }
    case 'item': {
      if (!Object.hasOwn(ITEMS, msg.id)) return no('unknown')
      if (p.inv[msg.id] >= ITEM_MAX) return no('max')
      if (!pay(p, itemPrice(msg.id, chapterNow(p)))) return no('coins')
      p.inv[msg.id]++
      return { ok: true, count: p.inv[msg.id] }
    }
    case 'cosmetic': {
      const c = Object.hasOwn(COSMETICS, msg.kind) && COSMETICS[msg.kind].find((x) => x.id === msg.id)
      if (!c) return no('unknown')
      if (!p.own[msg.kind].includes(c.id)) {
        if (!pay(p, c.price)) return no('coins')
        p.own[msg.kind].push(c.id)
        p.eq[msg.kind] = c.id
        return { ok: true, bought: true }
      }
      p.eq[msg.kind] = c.id
      return { ok: true }
    }
    case 'gift': {
      if (p.gift.left > 0) return no('wait')
      const g = p.gift
      if (g.day !== utcDay(now)) {
        g.day = utcDay(now)
        g.n = 0
      }
      const i = Math.min(g.n, GIFTS.waits.length - 1)
      const coins = reward(p, hoursOf(p, GIFTS.hours[i], GIFTS.min[i]) * (g.n < GIFTS.perDay ? 1 : 0.25), opt)
      const item = GIFTS.item[g.i % GIFTS.item.length]
      giveItems(p, { [item]: 1 })
      g.i++
      g.n++
      g.left = GIFTS.waits[Math.min(g.n, GIFTS.waits.length - 1)]
      return { ok: true, coins, item, next: g.left }
    }
    case 'daily': {
      rollDaily(p, now)
      const i = msg.day
      const d = p.daily
      if (!Number.isInteger(i) || i < 0 || i >= d.day || d.claimed.includes(i)) return no('locked')
      d.claimed.push(i)
      giveItems(p, DAILY.items[i])
      return { ok: true, day: i, coins: reward(p, dailyCoins(p, i), opt), items: DAILY.items[i] }
    }
    case 'offline': {
      if (!(p.offline > 0)) return no('none')
      const coins = reward(p, p.offline)
      p.offline = 0
      return { ok: true, coins }
    }
    case 'tut':
      if (p.tut) return no('done')
      p.tut = true
      return { ok: true, coins: reward(p, 25) }
    default:
      return no('unknown')
  }
}

export const canAfford = (p, price) => p.coins >= price
export { CHAPTER_SIZE, levelOf, perks }
