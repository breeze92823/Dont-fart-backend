// The rules of one round: the watcher's timeline, one player's gas / suspicion / coins, and the
// Round that ties up to three players together. Pure code: the server runs it as the truth, the
// client runs the same functions to predict its own effects and to play without a server.
import { COIN, DIFF, GAS, ITEMS, ROOM, SUS, TRAP, clamp, lerp, perks, roundParams, sceneMul } from './balance.js'
import { makeRng } from './rng.js'

export const LIGHT = { danger: 'red', trap: 'red', tell: 'yellow', warn: 'yellow', cover: 'green' }
const PASSIVE = { flare: 1, linger: 1, echo: 1, sensor: 1 }

export const endlessD = (t) => Math.min(DIFF.endless.max, DIFF.endless.from + (Math.max(0, t) / 60) * DIFF.endless.perMinute)

// --- Timeline ------------------------------------------------------------------------------
// Endless list of segments: danger (red) -> tell (yellow: a distraction starts) -> cover (green)
// -> warn (yellow: it is about to end) -> danger ... with traps, fake-outs, a second watcher's
// glance and overlapping events mixed in. `cover`: 0 watched, 1 nobody looks, 2 loud noise.
export class Timeline {
  constructor(scene, params, rng) {
    this.scene = scene
    this.p = params
    this.rng = rng
    this.queue = []
    this.i = 0
    this.t = 0
    this.sinceTrap = 0
    this.recent = []
    this.unseen = new Set(scene.covers.map((c) => c.id))
    this.push('danger', rng.range(1.6, 2.4))
    this.cycle()
  }

  push(type, dur, o = {}) {
    const trap = o.trap ? this.scene.trap : null
    const spec = trap && !PASSIVE[trap.type] ? TRAP[trap.type] : null
    const s = {
      i: this.i++, type, t0: this.t, t1: this.t + dur, ev: o.ev ?? null, cover: o.cover ?? 0,
      sus: spec?.sus ?? 1, gas: spec?.gas ?? 1, trap: trap?.id ?? null, who: o.who ?? 0,
    }
    this.t = s.t1
    this.queue.push(s)
    return s
  }

  pickEvent(kind) {
    const r = this.rng
    let list = this.scene.covers.filter((c) => !this.recent.includes(c.id) && (!kind || c.kind === kind))
    if (!list.length) list = this.scene.covers.filter((c) => !kind || c.kind === kind)
    const fresh = list.filter((c) => this.unseen.has(c.id)) // every event shows up before repeats
    const ev = r.weighted(fresh.length && r() < 0.65 ? fresh : list, (c) => c.w)
    this.unseen.delete(ev.id)
    this.recent.push(ev.id)
    if (this.recent.length > Math.min(2, this.scene.covers.length - 2)) this.recent.shift()
    return ev
  }

  cycle() {
    const { p, rng: r } = this
    const trap = this.scene.trap
    const trapNow = this.sinceTrap >= p.trapEvery
    const cover = (ev) => (ev.kind === 'loud' ? 2 : 1)
    let forceLoud = false
    // The watched stretch, or the trap in its place.
    if (this.i > 1) {
      if (trapNow && trap.type !== 'sudden') {
        const spec = TRAP[trap.type]
        this.push('trap', r.range(...(spec.dur ?? p.danger)), { trap: true })
        this.sinceTrap = 0
        forceLoud = trap.type === 'still' // "cheese!" always follows
      } else this.push('danger', r.range(...p.danger))
    }
    if (!forceLoud && this.i > 4 && r() < p.fake) {
      this.push('tell', p.tell, { ev: this.pickEvent().id }).fake = true // looks like a distraction... and isn't
      this.push('danger', r.range(p.danger[0] * 0.6, p.danger[0]))
    }
    const ev = this.pickEvent(forceLoud ? 'loud' : undefined)
    this.push('tell', forceLoud ? 0.35 : p.tell, { ev: ev.id })
    let dur = r.range(...p.window)
    let warn = p.warn
    let last = cover(ev)
    let lastEv = ev
    if (trapNow && trap.type === 'sudden') {
      // The cover breaks off early, with a shorter (never invisible) warning.
      dur *= r.range(...TRAP.sudden.cut)
      warn = Math.max(TRAP.sudden.minWarn, warn * TRAP.sudden.warn)
      this.push('cover', dur, { ev: ev.id, cover: last })
      this.push('warn', warn, { ev: ev.id, cover: last })
      this.push('danger', r.range(...p.danger), { trap: true })
      this.sinceTrap = 0
      return
    }
    if (last === 1 && dur > 1.5 && r() < p.glance) {
      this.push('cover', dur * 0.5, { ev: ev.id, cover: 1 })
      this.push('warn', Math.max(0.4, warn * 0.7), { ev: ev.id, cover: 1 })
      this.push('danger', 0.9, { who: 1 }) // somebody else glances over
      this.push('tell', 0.3, { ev: ev.id })
      dur = Math.max(1, dur * 0.7)
    } else if (last === 1 && r() < p.overlap) {
      this.push('cover', dur * 0.55, { ev: ev.id, cover: 1 })
      lastEv = this.pickEvent('loud')
      last = 2
      dur = Math.max(1, dur * 0.7)
    }
    this.push('cover', dur, { ev: lastEv.id, cover: last })
    this.push('warn', warn, { ev: lastEv.id, cover: last })
    this.sinceTrap++
  }

  // Next segment starting before `until`, or null.
  take(until) {
    if (this.queue.length < 8) this.cycle()
    return this.queue[0].t0 <= until ? this.queue.shift() : null
  }
}

// What a client may know about a segment. How long danger, traps and covers last stays secret.
export function publicSeg(s) {
  const o = { i: s.i, type: s.type, t0: s.t0, ev: s.ev, cover: s.cover, trap: s.trap, who: s.who }
  if (s.type === 'tell' || s.type === 'warn') o.dur = s.t1 - s.t0
  return o
}

// The segment running at time t in a list ordered by t0.
export function segAt(segs, t) {
  for (let i = segs.length - 1; i >= 0; i--) if (segs[i].t0 <= t) return segs[i]
  return null
}

const NONE = { type: 'danger', cover: 0, trap: null, t0: 0, ev: null, who: 0 }
// Fills `ctx` with what counts at time t (latency grace included).
export function contextAt(ctx, segs, t, scene, nukeUntil = -1) {
  const s = segAt(segs, t) ?? NONE
  const g = segAt(segs, t - SUS.grace) ?? s
  const spec = s.trap && !PASSIVE[scene.trap.type] && s.type === 'trap' ? TRAP[scene.trap.type] : null
  ctx.seg = s
  ctx.cover = t < nukeUntil ? 2 : Math.max(s.cover, g.cover)
  ctx.sus = spec?.sus ?? 1
  ctx.gas = spec?.gas ?? 1
  ctx.spec = spec
  ctx.passive = PASSIVE[scene.trap.type] ? scene.trap.type : null
  ctx.warnLeft = s.type === 'warn' ? s.t0 + (s.dur ?? s.t1 - s.t0) - t : -1
  return ctx
}

// --- One player ---------------------------------------------------------------------------------
export function createPlayer(id, up = {}, seat = 0) {
  const k = perks(up)
  return {
    id, seat, k, max: 100 * k.capacity,
    gas: GAS.start, sus: 0, smell: 0, combo: 0, coins: 0, raw: 0,
    want: false, armed: true, farting: false, blow: false, fartT: 0, loudness: 0, cool: 0,
    fGas0: 0, fRel: 0, fCoin: 0, fExpo: 0, fMinCover: 2, fLoud: false, fSensor: false,
    gumT: 0, shoeT: 0, calmT: 9, echoT: 0, peak: 0, warned: false,
    caught: false, done: false, left: false, held: false,
    stats: { time: 0, farts: 0, quiet: 0, loud: 0, gas: 0, perfect: 0, close: 0, combo: 0, warnings: 0, blowouts: 0, items: 0, blame: 0 },
  }
}

export const gasPct = (p) => (p.gas / p.max) * 100

function addSus(p, v) {
  if (v <= 0 || p.shoeT > 0) return
  p.sus = Math.min(100, p.sus + v)
  p.fExpo += v
  p.calmT = 0
}

// Advances one player by dt. `emit(type, data)` reports what happened.
export function stepPlayer(p, dt, ctx, R, emit) {
  if (p.caught || p.done) return
  p.stats.time += dt
  p.cool -= dt
  p.gumT -= dt
  p.shoeT -= dt
  p.calmT += dt
  if (!p.want) p.armed = true

  if (!p.farting) {
    p.gas += R.gasRate * ctx.gas * (p.gumT > 0 ? clamp(ITEMS.gum.gas / p.k.items, 0.1, 1) : 1) * dt
    if (p.gas >= p.max) {
      p.gas = p.max
      startFart(p, true)
      p.stats.blowouts++
      addSus(p, (ctx.cover === 2 ? GAS.blowoutSuspicionLoud : ctx.cover === 1 ? GAS.blowoutSuspicionLook : GAS.blowoutSuspicion) * R.sus)
      emit('blowout')
      emit('fart', { loud: true, blow: true })
    } else if (p.want && p.armed && p.cool <= 0 && p.gas > 2) {
      startFart(p, false)
      emit('fart', { loud: false })
    }
  }
  if (p.farting) stepFart(p, dt, ctx, R, emit)

  // An echo keeps sounding after a loud fart (Museum).
  if (p.echoT > 0) {
    p.echoT -= dt
    if (ctx.cover < 2) addSus(p, SUS.loudRate * 0.45 * R.sus * dt)
  }
  // Smell and a shaking belly give you away while somebody looks.
  const watched = ctx.cover === 0 && ctx.seg.type !== 'tell'
  const linger = ctx.passive === 'linger'
  p.smell = Math.max(0, p.smell - SUS.smellDecay * (linger ? TRAP.linger.decay : 1) * dt)
  if (watched && p.smell > 0.15) addSus(p, p.smell * (ctx.spec?.smell ?? SUS.smellSus * (linger ? TRAP.linger.sus : 1)) * R.sus * dt)
  if (ctx.spec?.holdAt && gasPct(p) > ctx.spec.holdAt) addSus(p, ctx.spec.holdSus * R.sus * dt)

  if (p.calmT > SUS.decayDelay) p.sus = Math.max(0, p.sus - SUS.decay * R.decay * p.k.calm * dt)
  if (p.sus > p.peak) p.peak = p.sus
  if (p.sus >= SUS.warnAt && !p.warned) {
    p.warned = true
    p.stats.warnings++
    emit('warning')
  } else if (p.sus < SUS.warnAt - 10) p.warned = false
  if (p.sus >= 100) {
    if (p.farting) endFart(p, ctx, R, emit)
    p.caught = true
    emit('caught')
  }
}

function startFart(p, blow) {
  p.farting = true
  p.blow = blow
  p.armed = false
  p.fartT = blow ? GAS.tapWindow : 0
  p.loudness = blow ? 1 : 0
  p.fGas0 = p.gas
  p.fRel = p.fCoin = p.fExpo = 0
  p.fMinCover = 2
  p.fLoud = blow
  p.fSensor = false
}

function release(p, amount, ctx, R) {
  const rel = Math.min(p.gas, amount)
  if (rel <= 0) return
  const cover = p.shoeT > 0 ? Math.max(1, ctx.cover) : ctx.cover
  const q = cover === 2 ? COIN.coverLoud : cover === 1 ? COIN.coverLook : COIN.coverNone
  p.gas -= rel
  p.fRel += rel
  p.stats.gas += rel
  p.fMinCover = Math.min(p.fMinCover, cover)
  p.fCoin += rel * R.coins * lerp(COIN.quiet, COIN.loud, p.loudness) * q * (1 + (COIN.pressure * p.fGas0) / p.max)
  p.smell = Math.min(1, p.smell + rel * SUS.smellGain)
}

function stepFart(p, dt, ctx, R, emit) {
  p.fartT += dt
  const flare = ctx.passive === 'flare' ? TRAP.flare.sus : 1
  if (!p.fLoud && p.fartT >= GAS.tapWindow && p.want) {
    p.fLoud = true
    if (ctx.cover === 0) addSus(p, SUS.loudBase * ctx.sus * R.sus * p.k.quiet)
    emit('loud')
  }
  if (p.fLoud) {
    p.loudness = p.blow ? 1 : Math.min(1, 0.35 + (0.65 * (p.fartT - GAS.tapWindow)) / GAS.loudRamp)
    release(p, (p.blow ? p.max / GAS.blowoutTime : GAS.loudRate) * dt, ctx, R)
    if (ctx.passive === 'sensor' && ctx.cover < 2 && !p.fSensor && p.loudness > 0.5) {
      p.fSensor = true
      addSus(p, TRAP.sensor.jump * R.sus)
      emit('sensor')
    }
    if (ctx.cover === 0 && !p.blow) addSus(p, SUS.loudRate * p.loudness * ctx.sus * R.sus * p.k.quiet * dt)
    else if (ctx.cover === 1 && !p.blow) addSus(p, SUS.lookLoudRate * p.loudness * flare * R.sus * p.k.quiet * dt)
  } else {
    release(p, GAS.quietRate * dt, ctx, R)
    if (ctx.cover === 0) addSus(p, (SUS.quietTap / GAS.tapWindow) * ctx.sus * R.sus * dt)
  }
  if (p.gas <= 0.5 || (!p.want && !p.blow) || (p.blow && p.fartT > GAS.blowoutTime + GAS.tapWindow)) {
    if (!p.fLoud && p.fRel < GAS.tapMin) {
      // Even the shortest tap lets a little out (and is seen as a whole tap in plain sight).
      if (ctx.cover === 0) addSus(p, SUS.quietTap * (1 - p.fartT / GAS.tapWindow) * ctx.sus * R.sus)
      release(p, GAS.tapMin - p.fRel, ctx, R)
    }
    endFart(p, ctx, R, emit)
  }
}

function endFart(p, ctx, R, emit) {
  p.farting = false
  p.cool = GAS.cooldown
  const loud = p.fLoud
  const pct = (p.fRel / p.max) * 100
  // Loud in the quiet earns a little suspicion but still counts as hidden; being watched does not.
  const hidden = p.fMinCover > 0 && !p.blow
  const perfect = hidden && pct >= COIN.perfectGas
  const close = hidden && ctx.warnLeft >= 0 && ctx.warnLeft <= COIN.closeTime
  if (hidden) p.combo = Math.min(COIN.comboMax, p.combo + (loud ? 1 : COIN.comboTap))
  else p.combo = 0
  const mul = (1 + COIN.comboStep * Math.floor(p.combo)) * (perfect ? COIN.perfect : 1) * (close ? COIN.close : 1)
  const raw = p.fCoin * mul
  const coins = raw * p.k.value
  p.raw += raw
  p.coins += coins
  const s = p.stats
  s.farts++
  if (loud) s.loud++
  else s.quiet++
  if (hidden && !loud) s.sneaky = (s.sneaky ?? 0) + 1
  if (perfect) s.perfect++
  if (close) s.close++
  s.combo = Math.max(s.combo, Math.floor(p.combo))
  if (loud && ctx.passive === 'echo') p.echoT = TRAP.echo.time
  emit('fartEnd', { loud, blow: p.blow, pct, coins, hidden, perfect, close, combo: Math.floor(p.combo), cover: p.fMinCover, expo: p.fExpo })
  p.blow = false
  p.loudness = 0
}

// Applies a consumable to one player (the caller has already paid for it).
export function applyItem(p, id) {
  const m = p.k.items
  p.stats.items++
  if (id === 'spray') {
    p.smell = 0
    p.sus = Math.max(0, p.sus - ITEMS.spray.sus * m)
  } else if (id === 'gum') p.gumT = ITEMS.gum.time * m
  else if (id === 'shoe') {
    p.shoeT = ITEMS.shoe.time * m
    p.sus = Math.max(0, p.sus - ITEMS.shoe.sus * m)
    p.stats.blame++
  }
}

export function starsFor(p, R) {
  if (p.caught) return 0
  if (p.peak >= 50) return 1
  return p.peak < 25 && p.raw >= R.target ? 3 : 2
}

// --- The round -----------------------------------------------------------------------------------------
// `emit(to, type, data)`: to = a player id, or null for everyone in the instance.
export class Round {
  constructor({ scene, mode = 'normal', seed = 1, emit = () => {} }) {
    this.scene = scene
    this.mode = mode
    this.rng = makeRng(seed)
    this.R = roundParams(scene.n, mode, mode === 'endless' ? endlessD(0) : undefined)
    this.timeline = new Timeline(scene, this.R, this.rng)
    this.segs = []
    this.players = new Map()
    this.t = -ROOM.countdown
    this.emit = emit
    this.over = false
    this.nukeUntil = -99
    this.ctx = {}
    this.endlessAt = 0
  }

  get open() {
    return !this.over && this.t < ROOM.joinWindow
  }

  add(id, up, seat) {
    const p = createPlayer(id, up, seat)
    this.players.set(id, p)
    return p
  }

  want(id, on) {
    const p = this.players.get(id)
    if (p) p.want = !!on && this.t >= 0
  }

  item(id, item) {
    const p = this.players.get(id)
    if (!p || p.caught || p.done || this.t < 0 || this.over) return false
    if (item === 'nuke') {
      this.nukeUntil = this.t + ITEMS.nuke.cover
      p.stats.items++
      p.gas = Math.max(0, p.gas - ITEMS.nuke.gas)
      const bonus = ITEMS.nuke.bonus * COIN.perGas * 6 * sceneMul(this.scene.n) * COIN.mode[this.mode]
      for (const q of this.players.values()) if (!q.caught && !q.done) q.coins += bonus * q.k.value
      this.emit(null, 'nuke', { from: id, until: this.nukeUntil, bonus })
      return true
    }
    applyItem(p, item)
    this.emit(null, 'item', { from: id, item })
    return true
  }

  // Back in the game after a revive video: suspicion halved and a few safe seconds.
  revive(id) {
    const p = this.players.get(id)
    if (!p?.caught || this.over) return false
    p.caught = false
    p.sus = 35
    p.gas = Math.min(p.gas, 30)
    p.shoeT = 4
    p.combo = 0
    this.emit(null, 'revive', { from: id })
    return true
  }

  tick(dt) {
    if (this.over) return
    this.t += dt
    if (this.mode === 'endless' && this.t > this.endlessAt) {
      this.endlessAt = this.t + 5
      this.R = this.timeline.p = roundParams(this.scene.n, 'endless', endlessD(this.t))
    }
    for (let s; (s = this.timeline.take(this.t + ROOM.eventLead)); ) {
      if (s.t0 >= this.R.duration) break
      this.segs.push(s)
      if (this.segs.length > 12) this.segs.shift()
      this.emit(null, 'seg', publicSeg(s))
    }
    if (this.t >= 0) {
      contextAt(this.ctx, this.segs, this.t, this.scene, this.nukeUntil)
      for (const p of this.players.values()) if (!p.held) stepPlayer(p, dt, this.ctx, this.R, (type, data) => this.onPlayer(p, type, data))
    }
    if (this.t >= this.R.duration) return this.finish()
    if (this.players.size && ![...this.players.values()].some((p) => !p.left && !p.done && (!p.caught || p.waiting))) this.finish()
  }

  onPlayer(p, type, data) {
    if (type === 'fart' || type === 'loud' || type === 'fartEnd') this.emit(null, 'pfart', { from: p.id, k: type, blow: p.blow, ...(type === 'fartEnd' ? { pct: data.pct } : null) })
    this.emit(p.id, type, data ?? {})
    if (type === 'caught') this.emit(null, 'pcaught', { from: p.id })
  }

  // Closes one player's round and returns the result.
  settle(p) {
    if (p.result) return p.result
    if (p.farting) endFart(p, this.ctx, this.R, () => {})
    p.done = true
    const win = !p.caught && !p.left && (this.t >= this.R.duration || this.mode === 'endless')
    const stars = win && this.mode !== 'endless' ? starsFor(p, this.R) : 0
    const keep = this.mode === 'endless' ? 1 : win ? 1 + COIN.winBonus : COIN.caughtKeep
    p.result = { scene: this.scene.id, mode: this.mode, win: this.mode === 'endless' ? false : win, stars, time: Math.floor(Math.max(0, Math.min(this.t, this.R.duration))), farts: p.stats.farts, warnings: p.stats.warnings, peak: Math.round(p.peak), coins: Math.round(p.coins * keep), raw: Math.round(p.raw), target: this.R.target, stats: p.stats }
    return p.result
  }

  finish() {
    if (this.over) return
    this.over = true
    for (const p of this.players.values()) if (!p.left && !p.result) this.emit(p.id, 'result', this.settle(p))
    this.emit(null, 'over', {})
  }
}
