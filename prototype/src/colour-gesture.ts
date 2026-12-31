import type { Point, Pose } from './contract'

type Direction = -1 | 1 | 'up' | 'down'
type Change = 'show' | 'confirm' | 'cancel' | Direction | null

// The base knuckles stay in view when the V tips approach the camera edge.
export function palmCentre(points: Point[]): Point | undefined {
  if (points.length !== 21) return
  const [a, b, c, d] = [points[5], points[9], points[13], points[17]]
  return { x: (a.x + b.x + c.x + d.x) / 4, y: (a.y + b.y + c.y + d.y) / 4 }
}

const verticalStep = 0.048
const horizontalStep = 0.055
const repeatMs = 600

// All movement is relative to the V that opened the picker, in camera space.
// Only fresh tracking samples can advance the joystick, never a timer.
export class ColourGesture {
  active = false
  private origin?: Point
  private palmOrigin?: Point
  private lastV = -Infinity
  aim = { x: 0, y: 0 }
  private since = 0
  private last = -Infinity
  private seen = -Infinity
  private palm?: number
  private direction: Direction | 0 = 0
  private nextStep = Infinity
  private waitingForRelease = false
  get axis() {
    return this.direction
  }
  reset() {
    this.waitingForRelease = false
    this.active = false
    this.direction = 0
    this.aim.x = this.aim.y = 0
    this.palmOrigin = undefined
    this.lastV = -Infinity
    this.origin = this.palm = undefined
    this.last = this.seen = -Infinity
  }
  dismiss() {
    // A click or Escape can close the picker while the V is still raised.
    // A palm confirmation or tracking timeout has already reset the gesture.
    const wasOpen = this.active
    this.reset()
    this.waitingForRelease = wasOpen
  }
  expired(now: number) {
    return this.active && now - this.seen > 1000
  }
  sample(
    pose: Pose,
    tip: Point | undefined,
    now: number,
    overTools: boolean,
    centre?: Point,
  ): Change {
    if (this.waitingForRelease) {
      if (tip && pose === 'navigate') return null
      this.waitingForRelease = false
    }
    if (this.expired(now)) {
      this.reset()
      return 'cancel'
    }
    if (now - this.last > 260) {
      this.palm = undefined
      this.direction = 0
      if (!this.active) this.origin = undefined
    }
    this.last = now
    this.aim.x = this.aim.y = 0
    if (tip && pose === 'navigate') this.lastV = now
    if (!this.active) {
      if (!tip || pose !== 'navigate' || overTools) {
        this.origin = undefined
        return null
      }
      if (
        !this.origin ||
        Math.hypot(tip.x - this.origin.x, tip.y - this.origin.y) > 0.047
      ) {
        this.origin = tip
        this.since = now
      }
      if (now - this.since < 250) return null
      this.origin = tip
      this.palmOrigin = centre
      this.active = true
      this.seen = now
      return 'show'
    }
    if (tip) this.seen = now
    if (pose !== 'open' || !tip) this.palm = undefined
    // Brief label changes are common when a fingertip folds or is clipped.
    // Only trust the knuckles during that gap. A palm or fist always stops motion.
    const grace =
      centre &&
      this.palmOrigin &&
      now - this.lastV <= 240 &&
      (pose === 'point' || pose === 'idle')
    if (!tip || (pose !== 'navigate' && !grace)) {
      this.direction = 0
      if (tip && pose === 'open') {
        this.palm ??= now
        if (now - this.palm >= 140) {
          this.reset()
          return 'confirm'
        }
      }
      return null
    }
    let dx = this.origin!.x - tip.x
    let dy = tip.y - this.origin!.y
    if (centre && this.palmOrigin) {
      const px = this.palmOrigin.x - centre.x
      const py = centre.y - this.palmOrigin.y
      // Use the more stable knuckles when the hand has moved as a whole.
      if (
        grace ||
        Math.abs(px) >= horizontalStep ||
        Math.abs(py) >= verticalStep
      ) {
        dx = px
        dy = py
      }
    }
    const x = Math.abs(dx),
      y = Math.abs(dy)
    this.aim.x = dx / horizontalStep
    this.aim.y = dy / verticalStep
    // A smaller exit threshold prevents sensor noise from restarting repeats.
    let direction: Direction | 0 = 0
    const h = dx > 0 ? 1 : -1
    const v = dy > 0 ? 'down' : 'up'
    if (x > y * 1.12 && x >= (this.direction === h ? 0.038 : horizontalStep))
      direction = h
    if (y > x * 1.12 && y >= (this.direction === v ? 0.032 : verticalStep))
      direction = v
    if (direction !== this.direction) {
      this.direction = direction
      // Debounce the first step for one short camera interval.
      this.nextStep = now + 32
    }
    if (!direction || now < this.nextStep) return null
    this.nextStep = now + repeatMs
    return direction
  }
}
