// Runs players and scene instances. The server's room wraps one Host (10 players, sockets, database);
// the client runs a one-player Host itself when no server can be reached. So there is exactly one
// implementation of matching, seats, items, quests and results.
import { ITEMS, MODES, ROOM, TROLLS, itemPrice } from './balance.js'
import { Round, publicSeg } from './round.js'
import { SCENES } from './scenes.js'
import { applyAction, applyResult, chapterNow, lockOf, onJoin, questOf, questStep, reward, tickProfile } from './profile.js'

const REVIVE_WAIT = 45 // s a caught player may think about a revive

export class Host {
  /**
   * send(id, type, data) delivers a message; save(id) is called whenever a profile changed for good.
   * @param {{ send: (id: string, type: string, data: any) => void, save?: (id: string) => void, now?: () => number, random?: () => number, rewardMul?: () => number }} o
   */
  constructor({ send, save = () => {}, now = Date.now, random = Math.random, rewardMul = () => 1 }) {
    this.send = send
    this.save = save
    this.now = now
    this.random = random
    this.rewardMul = rewardMul
    this.players = new Map() // id -> { id, name, look, profile, inst, friends, party, trollAt, nukeAt, away }
    this.instances = new Map()
    this.nextKey = 1
    /** @type {any} called with (player, result) after a paid round */
    this.onResult = null
    this.vitals = 0
    this.minute = 0
  }

  opt() {
    return { mul: this.rewardMul(), now: this.now() }
  }

  join(id, { name = 'Player', look = null, profile, party = '', friends = [], uid = '' }) {
    onJoin(profile, this.now())
    const pl = { id, uid, name, look, profile, party, friends: new Set(friends), inst: null, trollAt: 0, nukeAt: 0, away: false, hold: false }
    this.players.set(id, pl)
    this.sendProfile(pl)
    this.save(id)
    return pl
  }

  leave(id) {
    const pl = this.players.get(id)
    if (!pl) return
    this.quit(pl)
    pl.profile.lastSeen = this.now()
    this.save(id)
    this.players.delete(id)
  }

  // Connection lost / back: the seat is kept, but nobody farts by themselves while away.
  away(id, on) {
    const pl = this.players.get(id)
    if (!pl) return
    pl.away = on // held safe meanwhile, see tick()
    pl.inst?.round.want(id, false)
    if (!on) {
      this.sendProfile(pl)
      if (pl.inst) this.sendInstance(pl)
    }
  }

  sendProfile(pl) {
    this.send(pl.id, 'profile', { ...pl.profile, now: this.now(), questView: questOf(pl.profile) })
  }

  // --- Messages ------------------------------------------------------------------------------------
  message(id, type, m) {
    const pl = this.players.get(id)
    if (!pl) return
    const inst = pl.inst
    if (type === 'fart') return inst?.round.want(id, m?.on === true)
    if (type === 'play') return this.play(pl, m)
    if (type === 'item') return this.useItem(pl, m?.id)
    if (type === 'troll') return this.troll(pl, m?.id)
    if (type === 'hold') {
      // An ad covers the game or the tab is hidden: nothing may happen to this player meanwhile.
      pl.hold = m?.on === true
      if (pl.hold) inst?.round.want(id, false)
      return
    }
    if (type === 'giveup') return this.giveUp(pl)
    if (type === 'quit') return this.quit(pl)
    if (type === 'emote') {
      if (inst && typeof m?.id === 'string' && /^[a-zA-Z0-9]{1,40}$/.test(m.id)) this.others(inst, id, 'emote', { from: id, id: m.id })
      return
    }
    if (type === 'act') {
      const res = applyAction(pl.profile, m, this.now(), this.opt())
      this.send(id, 'acted', { do: String(m?.do ?? ''), id: typeof m?.id === 'string' ? m.id.slice(0, 32) : undefined, ...res })
      if (res.ok) {
        this.sendProfile(pl)
        this.save(id)
        if (m.do === 'cosmetic' && inst) this.all(inst, 'seat', this.seatOf(pl))
      }
    }
  }

  setLook(id, look, name) {
    const pl = this.players.get(id)
    if (!pl) return
    pl.look = look
    if (name) pl.name = name
    if (pl.inst) this.all(pl.inst, 'seat', this.seatOf(pl))
  }

  // --- Instances -------------------------------------------------------------------------------------
  play(pl, m) {
    const mode = m?.mode === 'endless' || MODES.includes(m?.mode) ? m.mode : 'normal'
    let n = Number.isInteger(m?.scene) ? m.scene : 0
    if (mode === 'endless' && !(n >= 1 && n <= SCENES.length && !lockOf(pl.profile, n))) n = 1
    if (n < 1 || n > SCENES.length) return this.send(pl.id, 'denied', { reason: 'unknown' })
    const lock = lockOf(pl.profile, n, mode)
    if (lock) return this.send(pl.id, 'denied', { reason: 'locked', lock })
    this.quit(pl)
    let inst = this.findInstance(pl, n, mode)
    if (!inst) {
      inst = this.create(n, mode)
      this.rebalance(inst, pl)
    }
    this.sit(pl, inst)
  }

  findInstance(pl, n, mode) {
    let best = null
    let score = -1
    for (const inst of this.instances.values()) {
      if (inst.n !== n || inst.mode !== mode || !inst.round.open || inst.members.size >= ROOM.seats) continue
      let s = inst.members.size
      for (const o of inst.members.values()) if (this.together(pl, o)) s += 10
      if (s > score) {
        score = s
        best = inst
      }
    }
    return best
  }

  together(a, b) {
    return (a.party && a.party === b.party) || (b.uid && a.friends.has(b.uid)) || (a.uid && b.friends.has(a.uid))
  }

  // Everyone else's instance is full: if one of them is still counting down, one player of it comes
  // along, so nobody sits alone (10 players = 3, 3, 2, 2).
  rebalance(fresh, pl) {
    for (const inst of [...this.instances.values()].reverse()) {
      if (inst === fresh || inst.n !== fresh.n || inst.mode !== fresh.mode || inst.members.size < ROOM.seats || inst.round.t > -0.8) continue
      const members = [...inst.members.values()]
      const mover = members.reverse().find((x) => !members.some((o) => o !== x && this.together(x, o)))
      if (!mover) continue
      this.quit(mover)
      fresh.round.t = Math.max(fresh.round.t, inst.round.t)
      this.sit(mover, fresh)
      return
    }
  }

  create(n, mode) {
    const key = `i${this.nextKey++}`
    const inst = { key, n, mode, members: new Map(), round: null }
    inst.round = new Round({
      scene: SCENES[n - 1], mode, seed: Math.floor(this.random() * 2 ** 31),
      emit: (to, type, data) => this.onRound(inst, to, type, data),
    })
    this.instances.set(key, inst)
    return inst
  }

  sit(pl, inst) {
    const taken = new Set([...inst.members.values()].map((o) => o.seat))
    pl.seat = [0, 1, 2].find((s) => !taken.has(s))
    pl.inst = inst
    pl.paid = false
    pl.caughtAt = 0
    pl.revives = 0
    pl.holdLeft = ROOM.hold
    inst.members.set(pl.id, pl)
    inst.round.add(pl.id, pl.profile.up, pl.seat)
    this.sendInstance(pl)
    this.others(inst, pl.id, 'seat', this.seatOf(pl))
  }

  seatOf(pl) {
    return { id: pl.id, uid: pl.uid, name: pl.name, seat: pl.seat, look: pl.look, eq: pl.profile.eq, caught: !!pl.inst?.round.players.get(pl.id)?.caught }
  }

  sendInstance(pl) {
    const { inst } = pl
    this.send(pl.id, 'inst', {
      key: inst.key, scene: inst.n, mode: inst.mode, t: inst.round.t, seat: pl.seat, nuke: inst.round.nukeUntil,
      segs: inst.round.segs.map(publicSeg), players: [...inst.members.values()].map((o) => this.seatOf(o)),
      me: this.vitalsOf(inst.round.players.get(pl.id)),
    })
  }

  // Leaves the current round (menu, retry, disconnect). An unfinished round pays nothing extra.
  quit(pl) {
    const inst = pl.inst
    if (!inst) return
    const p = inst.round.players.get(pl.id)
    if (p && !pl.paid && p.caught) this.pay(pl, inst.round.settle(p), true)
    if (p) p.left = true
    inst.round.players.delete(pl.id)
    inst.members.delete(pl.id)
    pl.inst = null
    this.all(inst, 'gone', { id: pl.id })
    if (!inst.members.size) this.instances.delete(inst.key)
  }

  // Caught and not reviving: settle now and show the results.
  giveUp(pl) {
    const p = pl.inst?.round.players.get(pl.id)
    if (!p || pl.paid || (!p.caught && pl.inst.mode !== 'endless')) return
    p.waiting = false
    this.pay(pl, pl.inst.round.settle(p))
  }

  canRevive(id) {
    const pl = this.players.get(id)
    const p = pl?.inst?.round.players.get(id)
    return !!p?.caught && !pl.paid && !pl.inst.round.over
  }

  revive(id) {
    const pl = this.players.get(id)
    if (!this.canRevive(id)) return false
    pl.inst.round.players.get(id).waiting = false
    pl.revives++
    return pl.inst.round.revive(id)
  }

  pay(pl, res, silent = false) {
    if (pl.paid) return
    pl.paid = true
    const opt = this.opt()
    const out = applyResult(pl.profile, res, opt)
    const done = [questStep(pl.profile, 'wins', res.win ? 1 : 0, opt), questStep(pl.profile, 'star3', res.stars === 3 ? 1 : 0, opt)].filter(Boolean)
    for (const q of done) this.send(pl.id, 'quest', q)
    this.sendProfile(pl)
    if (!silent) this.send(pl.id, 'result', out)
    this.onResult?.(pl, out)
    this.save(pl.id)
  }

  onRound(inst, to, type, data) {
    if (to === null) {
      if (type !== 'over') this.all(inst, type, data)
      return
    }
    const pl = inst.members.get(to)
    if (!pl) return
    if (type === 'result') return this.pay(pl, data)
    if (type === 'fartEnd') {
      const steps = [['gas', data.pct]]
      if (data.hidden) steps.push([data.loud ? 'loud' : 'sneaky', 1])
      if (data.perfect) steps.push(['perfect', 1])
      if (data.close) steps.push(['close', 1])
      if (data.combo >= 4) steps.push(['combo', 1])
      const before = pl.profile.quest.n
      for (const [id, by] of steps) {
        if (this.quest(pl, id, by)) return
      }
      if (pl.profile.quest.n !== before) this.send(pl.id, 'questn', { n: questOf(pl.profile).n })
      return
    }
    if (type === 'caught') {
      const p = inst.round.players.get(to)
      p.waiting = true
      pl.caughtAt = this.now()
      if (pl.profile.reviveOwed) {
        pl.profile.reviveOwed = false
        this.revive(to)
        return
      }
      this.send(to, 'caught', { t: inst.round.t })
    }
  }

  quest(pl, id, by) {
    const q = questStep(pl.profile, id, by, this.opt())
    if (!q) return false
    this.send(pl.id, 'quest', q)
    this.sendProfile(pl)
    this.save(pl.id)
    return true
  }

  useItem(pl, id) {
    if (!pl.inst || !Object.hasOwn(ITEMS, id)) return
    const prof = pl.profile
    const now = this.now()
    if (id === 'nuke' && now < pl.nukeAt) return this.send(pl.id, 'denied', { reason: 'cooldown', id, left: (pl.nukeAt - now) / 1000 })
    const p = pl.inst.round.players.get(pl.id)
    if (!p || p.caught || p.done || pl.inst.round.t < 0) return
    const have = prof.inv[id] > 0
    const price = itemPrice(id, chapterNow(prof))
    // An empty nuke slot buys one on the spot with coins; the others are bought in the shop.
    if (!have && (id !== 'nuke' || prof.coins < price)) return this.send(pl.id, 'denied', { reason: id === 'nuke' ? 'coins' : 'empty', id })
    if (!pl.inst.round.item(pl.id, id)) return
    if (have) prof.inv[id]--
    else prof.coins -= price
    if (id === 'nuke') pl.nukeAt = now + ITEMS.nuke.cooldown * 1000
    if (!this.quest(pl, 'items', 1) && !(id === 'shoe' && this.quest(pl, 'blame', 1))) this.sendProfile(pl)
    this.save(pl.id)
  }

  // A harmless prank: shown and heard by everyone, never touches anyone's round.
  troll(pl, id) {
    if (!pl.inst || !TROLLS.list.some((t) => t.id === id)) return
    const now = this.now()
    if (now < pl.trollAt) return this.send(pl.id, 'denied', { reason: 'cooldown', id: 'troll', left: (pl.trollAt - now) / 1000 })
    pl.trollAt = now + TROLLS.cooldown * 1000
    const others = [...pl.inst.members.values()].filter((o) => o !== pl)
    const target = others.length ? others[Math.floor(this.random() * others.length)].seat : -1
    this.all(pl.inst, 'troll', { from: pl.id, id, seat: target })
  }

  grant(id, coins) {
    const pl = this.players.get(id)
    if (!pl) return 0
    const got = reward(pl.profile, coins, this.opt())
    this.sendProfile(pl)
    this.save(id)
    return got
  }

  // --- Clock --------------------------------------------------------------------------------------------
  tick(dt) {
    for (const inst of this.instances.values()) {
      const { round } = inst
      const members = [...inst.members.values()]
      for (const pl of members) {
        const p = round.players.get(pl.id)
        if (p) {
          p.held = (pl.hold || pl.away) && pl.holdLeft > 0
          if (p.held) pl.holdLeft -= dt
        }
        if (p?.waiting && !pl.paid && this.now() - pl.caughtAt > REVIVE_WAIT * 1000) this.giveUp(pl)
      }
      // Nobody can play right now (caught and deciding, or held): the whole room waits.
      const frozen = members.length > 0 && members.every((pl) => {
        const p = round.players.get(pl.id)
        return p?.waiting || p?.done || p?.held
      })
      if (!frozen) round.tick(dt)
      if (round.over && !inst.members.size) this.instances.delete(inst.key)
    }
    for (const pl of this.players.values()) if (!pl.away) tickProfile(pl.profile, dt)
    this.vitals += dt
    if (this.vitals >= ROOM.vitalsEvery) {
      this.vitals = 0
      for (const pl of this.players.values()) {
        const p = pl.inst?.round.players.get(pl.id)
        if (p && !p.done && !pl.away && pl.inst.round.t >= -0.5) this.send(pl.id, 'me', this.vitalsOf(p, pl.inst.round.t))
      }
    }
  }

  vitalsOf(p, t) {
    const r = (v) => Math.round(v * 100) / 100
    return { t, gas: r(p.gas), sus: r(p.sus), smell: r(p.smell), coins: r(p.coins), raw: r(p.raw), combo: r(p.combo), peak: r(p.peak), gum: r(p.gumT), shoe: r(p.shoeT), f: p.farting, c: p.caught }
  }

  all(inst, type, data) {
    for (const id of inst.members.keys()) this.send(id, type, data)
  }

  others(inst, id, type, data) {
    for (const o of inst.members.keys()) if (o !== id) this.send(o, type, data)
  }
}
