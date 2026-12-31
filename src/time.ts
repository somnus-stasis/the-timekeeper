export type Phase =
  'intro' | 'choose' | 'day' | 'last' | 'held' | 'released' | 'card'
export type Pose = 'open' | 'fist' | 'changing' | 'none'
export const duration = 51
export const clamp = (n: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, n))
export const ramp = (v: number, a: number, b: number) =>
  clamp((v - a) / (b - a))
export function timeLabel(t: number) {
  const value = Math.floor(21600 + clamp(t) * 64799)
  return [Math.floor(value / 3600), Math.floor(value / 60) % 60, value % 60]
    .map((i) => String(i).padStart(2, '0'))
    .join(':')
}
export class World {
  phase: Phase = 'intro'
  t = 0
  motion = 0
  elapsed = 0
  paused = false
  rate = 1
  pose: Pose = 'none'
  since = 0
  lastSample = 0
  lastKnown = 0
  needsOpen = false
  armedBy: 'camera' | 'manual' | null = null
  start() {
    this.phase = 'day'
    this.motion = this.t = this.elapsed = 0
    this.resetControl()
  }
  resetControl() {
    this.pose = 'none'
    this.rate = 1
    this.lastSample = 0
    this.lastKnown = 0
    this.needsOpen = this.paused = false
    this.armedBy = null
    if (this.phase === 'held') this.phase = 'last'
  }
  seek(t: number) {
    if (this.phase !== 'day') return
    this.t = clamp(t)
    this.motion = this.t * duration
    if (this.t === 1) {
      const clenched = this.pose === 'fist'
      this.resetControl()
      this.needsOpen = clenched
      this.phase = 'last'
    }
  }
  step(dt: number) {
    if (this.phase === 'day' && !this.paused)
      this.seek(this.t + (dt * this.rate) / duration)
    else if (this.phase === 'last') this.motion += dt * 0.09
    else if (this.phase === 'released') {
      this.elapsed += dt
      this.motion += dt
    } else if (this.phase === 'intro' || this.phase === 'choose')
      this.motion += dt * 0.48
  }
  toggle() {
    if (this.phase === 'day') {
      this.paused = !this.paused
      this.rate = 1
    } else if (this.phase === 'last') {
      this.phase = 'held'
      this.armedBy = 'manual'
    } else if (this.phase === 'held') this.release()
  }
  release() {
    if (this.phase === 'held') {
      this.phase = 'released'
      this.elapsed = 0
    }
  }
  sample(next: Pose, x: number, now: number) {
    if (this.armedBy === 'manual') return
    if (this.lastSample && now - this.lastSample > 500) this.resetControl()
    this.lastSample = now
    if (next === 'none') {
      this.resetControl()
      return
    }
    // A still-tracked hand can be unclassified between fist and palm.
    // A missing hand must immediately disarm the last second.
    if (next === 'changing') {
      if (now - this.lastKnown > 650) this.resetControl()
      else this.pose = next
      return
    }
    this.lastKnown = now
    if (next !== this.pose) {
      this.pose = next
      this.since = now
      return
    }
    if (now - this.since < (next === 'fist' ? 240 : 155)) return
    if (this.phase === 'day') {
      this.paused = next === 'fist'
      this.rate = this.paused
        ? 1
        : x < 0.35
          ? -1 - 5 * clamp((0.35 - x) / 0.32)
          : x > 0.65
            ? 1 + 5 * clamp((x - 0.65) / 0.32)
            : 1
    } else if (this.phase === 'last') {
      if (next === 'open') this.needsOpen = false
      if (next === 'fist' && !this.needsOpen) {
        this.phase = 'held'
        this.armedBy = 'camera'
      }
    } else if (
      this.phase === 'held' &&
      this.armedBy === 'camera' &&
      next === 'open'
    )
      this.release()
  }
}
