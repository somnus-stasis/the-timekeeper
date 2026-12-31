import type { Point, Pose } from './contract'
const clamp = (n: number) => Math.max(0, Math.min(1, n))
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export function poseOf(p: Point[], label: string, score: number): Pose {
  if (p.length !== 21) return 'idle'
  // Wrist-relative finger lengths are independent of the hand's orientation.
  const extended = (tip: number) =>
    distance(p[0], p[tip]) > distance(p[0], p[tip - 2]) * 1.18
  const others = [12, 16, 20].filter(extended).length
  if ((label === 'Open_Palm' && score >= 0.52) || (extended(8) && others === 3))
    return 'open'
  if (extended(8) && extended(12) && !extended(16) && !extended(20))
    return 'navigate'
  if (label === 'Victory' && score >= 0.62 && others <= 1) return 'navigate'
  if (label === 'Closed_Fist' && score >= 0.58 && !extended(8)) return 'fist'
  if (
    extended(8) &&
    (others === 0 || (label === 'Pointing_Up' && score >= 0.55))
  )
    return 'point'
  return 'idle'
}

export function mapFinger(p: Point): Point {
  return { x: clamp((0.86 - p.x) / 0.72), y: clamp((p.y - 0.06) / 0.71) }
}

export class Hand {
  pose: Pose = 'idle'
  candidate: Pose = 'idle'
  since = 0
  last = -Infinity
  point?: Point
  // Camera-only response, from steady precision work to a fast sweep.
  fast = 0
  reset() {
    this.pose = this.candidate = 'idle'
    this.last = -Infinity
    this.point = undefined
    this.fast = 0
  }
  sample(raw: Pose, p: Point, now: number) {
    if (now - this.last > 260) this.reset()
    const dt = Math.max(1, now - this.last)
    this.last = now
    this.fast = 0
    if (raw !== this.candidate) {
      this.candidate = raw
      this.since = now
    }
    // Brief uncertain classifications are common between consecutive points.
    // Hold the last coordinate still, but don't bridge a lost hand or open palm.
    if (raw === 'idle' && this.pose === 'point' && now - this.since < 90)
      return this.pose
    if (raw === 'idle' || now - this.since >= (raw === 'fist' ? 140 : 40))
      this.pose = raw
    if (raw !== 'point') {
      this.point = undefined
      if (this.pose === 'point') this.pose = 'idle'
    } else if (this.point) {
      const gap = distance(p, this.point)
      if (gap < 0.0018) return this.pose
      // Near rest, damp sensor noise. On an intentional movement smoothly
      // shorten the time constant instead of switching at a fixed distance.
      const speed = gap / Math.max(12, Math.min(dt, 100))
      // At 6–12 Hz a deliberate sweep can move several percent of the
      // canvas between samples while its measured speed is still modest.
      // Catch up to that measured position without extrapolating the path.
      const travel = clamp((gap - 0.018) / 0.065)
      const ramp = Math.max(travel, clamp((speed - 0.00045) / 0.001))
      this.fast = ramp * ramp * (3 - 2 * ramp)
      const tau = 7 + 85 / (1 + (speed / 0.00036) ** 2) - 4 * this.fast
      const a = 1 - Math.exp(-Math.min(dt, 65) / tau)
      this.point = {
        x: this.point.x + (p.x - this.point.x) * a,
        y: this.point.y + (p.y - this.point.y) * a,
      }
    } else this.point = p
    return this.pose
  }
}
