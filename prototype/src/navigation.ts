import type { Point, Pose } from './contract'
import { mapFinger } from './gesture.ts'

export class Dwell<T> {
  target: T | null = null
  private entered = 0
  private last = -Infinity
  private fired = false
  reset() {
    this.target = null
    this.fired = false
    this.last = -Infinity
  }
  progress(now: number, delay: number) {
    return this.target === null || now - this.last > 260
      ? 0
      : Math.min(1, (now - this.entered) / delay)
  }
  sample(target: T | null, now: number, delay: number) {
    if (target === null) {
      this.reset()
      return false
    }
    if (target !== this.target || now - this.last > 260) {
      this.entered = now
      this.fired = false
      this.target = target
    }
    this.last = now
    if (this.fired || now - this.entered < delay) return false
    this.fired = true
    return true
  }
}

const duration = (b: HTMLButtonElement) =>
  b.id === 'clear' || b.id === 'camera' || b.id === 'mg-stop' || b.id === 'ready'
    ? 1500
    : b.id === 'undo'
      ? 800
      : 700

export function createNavigation(burst: () => void) {
  const ring = document.createElement('div')
  ring.className = 'nav-ring'
  ring.setAttribute('aria-hidden', 'true')
  ring.hidden = true
  document.body.append(ring)
  const dwell = new Dwell<HTMLButtonElement>()
  let last = -Infinity,
    goal: Point | null = null,
    cursor: Point | null = null
  const targetAt = (p: Point) =>
    document.elementFromPoint(
      Math.max(0.5, Math.min(innerWidth - 0.5, p.x * innerWidth)),
      Math.max(0.5, Math.min(innerHeight - 0.5, p.y * innerHeight)),
    )
  const overUI = (p: Point) => !!targetAt(p)?.closest('#hud')
  function reset() {
    dwell.target?.classList.remove('aimed')
    dwell.reset()
    ring.hidden = true
    last = -Infinity
    goal = cursor = null
  }
  function sample(pose: Pose, points: Point[], now: number) {
    if (!points.length || (pose !== 'navigate' && pose !== 'point')) {
      reset()
      return false
    }
    const p = mapFinger(points[8])
    // Select with the index fingertip. A V sign moves freely across the sky.
    const hit = targetAt(p)
    if (pose !== 'navigate' && !hit?.closest('#hud')) {
      reset()
      return false
    }
    if (now - last > 260) reset()
    last = now
    cursor ??= p
    goal = p
    let button = hit?.closest<HTMLButtonElement>('button') ?? null
    if (button?.getAttribute('aria-disabled') === 'true' || button?.disabled)
      button = null
    if (button !== dwell.target) dwell.target?.classList.remove('aimed')
    button?.classList.add('aimed')
    const fire = dwell.sample(button, now, button ? duration(button) : 700)
    if (fire && button) {
      if (button.id === 'charge') burst()
      else button.click()
    }
    return true
  }
  function frame(now: number, dt: number) {
    if (!goal || !cursor) return
    if (now - last > 260) {
      reset()
      return
    }
    const a = 1 - Math.exp(-dt / 0.028)
    cursor.x += (goal.x - cursor.x) * a
    cursor.y += (goal.y - cursor.y) * a
    ring.hidden = false
    ring.style.transform =
      'translate3d(' +
      cursor.x * innerWidth +
      'px,' +
      cursor.y * innerHeight +
      'px,0) translate(-50%,-50%)'
    const btn = dwell.target
    const progress = btn ? dwell.progress(now, duration(btn)) : 0
    ring.style.setProperty('--sweep', progress * 360 + 'deg')
  }
  return {
    sample,
    frame,
    reset,
    setLayer(host: HTMLElement) {
      reset()
      host.append(ring)
    },
    overUI,
    get active() {
      return !!goal
    },
    get aiming() {
      return dwell.target !== null
    },
    get label() {
      return dwell.target?.title
    },
  }
}
