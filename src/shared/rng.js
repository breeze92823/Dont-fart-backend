// Small deterministic random generator (mulberry32) with helpers.
export function makeRng(seed) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  next.range = (lo, hi) => lo + (hi - lo) * next()
  next.int = (n) => Math.floor(next() * n)
  next.pick = (list) => list[Math.floor(next() * list.length)]
  next.weighted = (list, weight) => {
    let total = 0
    for (const x of list) total += weight(x)
    let r = next() * total
    for (const x of list) if ((r -= weight(x)) < 0) return x
    return list[list.length - 1]
  }
  return next
}
