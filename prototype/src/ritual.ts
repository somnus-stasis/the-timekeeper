import { Hand, distance, mapFinger } from './gesture.ts'
import type { Point, Pose, Ink } from './contract'
export interface Actions {
  begin(p: Point, ink: Ink): void
  move(p: Point): void
  end(commit: boolean): void
  burst(p: Point, ink: Ink): void
}
export class Ritual {
  hand = new Hand()
  ink: Ink = 'gold'
  cursor: Point | null = null
  drawing = false
  count = 0
  private chargingAt: number | null = null
  private lastFist = -Infinity
  private owner: 'camera' | 'manual' | null = null
  private lastPoint?: Point
  private target?: Point
  private followMs = 16
  private transitionAt?: number
  get transitioning() {
    return this.transitionAt !== undefined
  }
  get charging() {
    return this.owner !== null
  }
  private effects: Actions
  constructor(effects: Actions) {
    this.effects = effects
  }
  strength(now: number) {
    return this.chargingAt === null
      ? 0
      : Math.min(1, 0.08 + Math.max(0, now - this.chargingAt) / 950)
  }
  begin(p: Point) {
    if (this.charging || this.drawing) return
    this.drawing = true
    this.count = Math.min(32, this.count + 1)
    this.lastPoint = this.cursor = p
    this.effects.begin(p, this.ink)
  }
  move(p: Point) {
    if (this.charging) return
    this.cursor = p
    if (this.drawing && this.lastPoint && distance(p, this.lastPoint) > 0.001) {
      this.effects.move(p)
      this.lastPoint = p
    }
  }
  end(commit = true) {
    this.transitionAt = undefined
    if (this.drawing) this.effects.end(commit)
    this.drawing = false
    this.lastPoint = undefined
    this.target = undefined
  }
  hold(now: number, source: 'manual' | 'camera' = 'manual') {
    if (this.charging) return
    this.end(false)
    this.owner = source
    this.chargingAt = now
    this.cursor ??= { x: 0.5, y: 0.34 }
  }
  cancel() {
    this.owner = null
    this.chargingAt = null
  }
  release(source: 'manual' | 'camera' = 'manual') {
    if (this.owner !== source) return
    this.cancel()
    if (this.cursor) this.effects.burst(this.cursor, this.ink)
  }
  reset() {
    this.cancel()
    this.end(false)
    this.cursor = null
    this.hand.reset()
    this.lastFist = -Infinity
  }
  expire(now: number) {
    if (this.transitionAt !== undefined && now - this.transitionAt > 120)
      this.end(false)
    if (this.owner === 'camera' && now - this.lastFist > 450) this.cancel()
    if (
      this.owner !== 'manual' &&
      this.hand.last !== -Infinity &&
      now - this.hand.last > 260
    )
      this.reset()
  }
  // Display the same interpolated tip on the trail and its cursor. The
  // interpolation runs on display frames, independently of camera cadence.
  advance(now: number, dt: number) {
    this.expire(now)
    const next = this.target,
      at = this.cursor
    if (!next || !at || !this.drawing) return
    const gap = distance(at, next)
    if (gap < 0.0015) {
      this.move(next)
      this.target = undefined
      return
    }
    // Close most of the gap on the very next display frame during a sweep.
    // Keep the cursor on the measured path even at reversals or tracking loss.
    const smooth = 1 - Math.exp(-Math.min(65, dt * 1000) / this.followMs)
    const a = smooth + (1 - smooth) * 0.94 * this.hand.fast
    this.move({ x: at.x + (next.x - at.x) * a, y: at.y + (next.y - at.y) * a })
  }
  sample(raw: Pose, points: Point[], now: number) {
    if (this.owner === 'manual') return
    this.expire(now)
    if (!points.length) {
      this.reset()
      return
    }
    const tip = mapFinger(points[8])
    this.followMs = Math.max(10, Math.min(34, (now - this.hand.last) * 0.38))
    const pose = this.hand.sample(raw, tip, now)
    // Show the tip as soon as it is detected. Keep the stability check for
    // permanent ink so a brief pose transition cannot leave a stray dot.
    if (raw === 'point' && pose !== 'point' && !this.charging)
      this.cursor = this.hand.point ?? tip
    // A palm can look like a V while the last fingers unfold. Pause at the
    // last measured tip until a fresh open sample confirms the release.
    if (this.drawing && (raw === 'navigate' || raw === 'idle')) {
      if (this.target) this.move(this.target)
      this.target = undefined
      this.transitionAt ??= now
      return
    }
    this.transitionAt = undefined
    if (raw !== 'point') {
      if (this.target) this.move(this.target)
      this.end(raw === 'open')
    }
    if (raw === 'fist' && pose === 'fist') {
      if (!this.charging) this.cursor = mapFinger(points[9])
      this.hold(now, 'camera')
      this.lastFist = now
    } else if (raw === 'open' && pose === 'open') {
      this.release('camera')
    } else if (raw === 'point' && pose === 'point') {
      this.cancel()
      const p = this.hand.point!
      if (this.lastPoint && distance(p, this.lastPoint) > 0.32) this.end(false)
      if (!this.drawing) this.begin(p)
      else {
        // A reversal can arrive before the next display frame. Preserve the
        // corner instead of overwriting the last measured endpoint.
        const prev = this.target,
          at = this.cursor
        if (
          prev &&
          at &&
          (prev.x - at.x) * (p.x - prev.x) + (prev.y - at.y) * (p.y - prev.y) <
            0
        )
          this.move(prev)
        this.target = p
      }
    }
  }
}
