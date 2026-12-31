import type { Ink, LitStroke, Pose } from './contract'

export type Phase = 'paint' | 'countdown' | 'wish' | 'release'
type Owner = 'hand' | 'manual'
const stale = 260

export class Ending {
  phase: Phase = 'paint'
  age = 0
  owner: Owner | null = null
  private lastSeen = -Infinity
  private lastFist = -Infinity
  private fistAt = -Infinity
  private openAt = -Infinity
  private heldAt = 0
  private previous: Pose = 'idle'
  needsOpen = false

  get active() {
    return this.phase !== 'paint'
  }
  get seconds() {
    return this.phase === 'countdown' ? 50 + Math.floor(this.age) : 59
  }
  power(now: number) {
    return this.owner ? Math.max(0, Math.min(1, (now - this.heldAt) / 850)) : 0
  }
  private enter(phase: Phase) {
    this.phase = phase
    this.age = 0
    this.cancel()
  }
  start() {
    if (!this.active) this.enter('countdown')
  }
  exit() {
    this.enter('paint')
  }
  advance(dt: number, now: number) {
    if (!this.active) return
    this.age += dt
    if (this.phase === 'countdown' && this.age >= 9) {
      const early = this.previous === 'fist' && now - this.lastSeen <= stale
      this.enter('wish')
      this.needsOpen = early
      if (early) this.lastSeen = now
    }
    if (
      this.owner === 'hand' &&
      (now - this.lastSeen > stale || now - this.lastFist > 500)
    )
      this.cancel()
  }
  cancel() {
    this.previous = 'idle'
    this.owner = null
    this.needsOpen = false
    this.lastSeen = this.lastFist = this.openAt = this.fistAt = -Infinity
  }
  hold(now: number) {
    if (this.phase !== 'wish') return
    this.cancel()
    this.owner = 'manual'
    this.heldAt = now
  }
  release(now: number) {
    if (this.owner !== 'manual') return
    if (now - this.heldAt >= 220) this.enter('release')
    else this.cancel()
  }
  hand(pose: Pose, tracked: boolean, now: number) {
    if (!this.active || this.phase === 'release' || this.owner === 'manual')
      return
    if (
      !tracked ||
      now - this.lastSeen > stale ||
      (this.owner && now - this.lastFist > 500)
    )
      this.cancel()
    if (!tracked) return
    const prev = this.previous
    this.previous = pose
    this.lastSeen = now
    if (this.phase !== 'wish') return
    if (this.needsOpen) {
      if (pose === 'open') this.needsOpen = false
      return
    }
    if (pose === 'fist') {
      this.lastFist = now
      if (prev !== 'fist') this.fistAt = now
      if (!this.owner && now - this.fistAt >= 180) {
        this.owner = 'hand'
        this.heldAt = this.fistAt
      }
    } else if (this.owner === 'hand' && pose === 'open') {
      if (prev !== 'open') this.openAt = now
      if (now - this.openAt >= 90) this.enter('release')
    }
  }
}

// Preserve disconnected marks and single dots. Distribute the remaining
// sparks by screen length rather than the number of captured camera samples.
export function skyPoints(strokes: readonly LitStroke[], w: number, h: number) {
  let total = 0
  const paths = strokes.map((s) => {
    const points = s.fitted ?? s.samples
    let length = 0
    const distances = points.map((p, i) => {
      if (i)
        length += Math.hypot(
          (p.x - points[i - 1].x) * w,
          (p.y - points[i - 1].y) * h,
        )
      return length
    })
    total += length
    return { points, distances, length, ink: s.ink }
  })
  const result: { x: number; y: number; ink: Ink; stroke: number }[] = []
  for (const [stroke, { points, distances, length, ink }] of paths.entries()) {
    if (!points.length) continue
    const count = length
      ? Math.min(Math.ceil(length / 1.7), Math.ceil((470 * length) / total))
      : 0
    let segment = 1
    for (let j = 0; j <= count; j++) {
      const arc = (j * length) / (count || 1)
      while (segment < points.length - 1 && distances[segment] < arc) segment++
      const a = points[segment - 1],
        b = points[segment] ?? a
      const t =
        (arc - distances[segment - 1]) /
        (distances[segment] - distances[segment - 1] || 1)
      result.push({
        stroke,
        x: w * (a.x + (b.x - a.x) * t),
        y: h * (a.y + (b.y - a.y) * t),
        ink,
      })
    }
  }
  return result
}
