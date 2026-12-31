import { bounds, match } from './shapes.ts'
import type { Point } from './contract'

export type Spell =
  | 'galaxy'
  | 'constellation'
  | 'meteors'
  | 'aurora'
  | 'butterfly'
  | 'star'
export type Sketch = { paths: Point[][]; unit: number }
export type Match = { kind: Exclude<Spell, 'star'>; count: number }

export class StillTip {
  private start = 0
  private anchor: Point | null = null
  private camera = false
  private touch = false
  begin(p: Point, now: number, camera: boolean, touch = false) {
    this.start = now
    this.anchor = p
    this.camera = camera
    this.touch = touch
  }
  move(p: Point, w: number, h: number) {
    if (!this.anchor) return
    const slack = this.camera
      ? Math.max(12, Math.min(w, h) * 0.026)
      : this.touch
        ? 12
        : 7
    if (
      Math.hypot((p.x - this.anchor.x) * w, (p.y - this.anchor.y) * h) > slack
    )
      this.cancel()
  }
  power(now: number) {
    if (!this.anchor) return 0
    return Math.max(0, Math.min(1, (now - this.start - 450) / 1100))
  }
  cancel() {
    this.anchor = null
  }
}

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

function closure(path: Point[], span: number): Point[] | null {
  const last = path.length - 1
  if (gap(path[0], path[last]) < span * 0.4) return path
  if (path.length < 10) return null
  // Handle modest overshoot past the start or a short entry tail before closing.
  const limit = span * 0.22
  const tailStart = Math.max(4, Math.floor(last * 0.72))
  let best = -1,
    bestGap = limit
  for (let i = tailStart; i <= last; i++) {
    const d = gap(path[0], path[i])
    if (d < bestGap) {
      bestGap = d
      best = i
    }
  }
  if (best >= 4) return path.slice(0, best + 1)
  const headEnd = Math.min(last - 4, Math.ceil(last * 0.24))
  let headBest = -1
  bestGap = limit
  for (let i = 0; i <= headEnd; i++) {
    const d = gap(path[i], path[last])
    if (d < bestGap) {
      bestGap = d
      headBest = i
    }
  }
  if (headBest >= 0) return path.slice(headBest)
  return null
}

function circle(path: Point[]) {
  const b = bounds([path])
  if (
    b.width <= 0 ||
    b.height <= 0 ||
    Math.min(b.width, b.height) < Math.max(b.width, b.height) * 0.4
  )
    return false
  let error = 0,
    outliers = 0,
    rotation = 0,
    previous = 0
  for (let i = 0; i < path.length; i++) {
    const x = ((path[i].x - b.left) / b.width) * 2 - 1
    const y = ((path[i].y - b.top) / b.height) * 2 - 1
    const a = Math.atan2(y, x)
    if (i)
      rotation += Math.atan2(Math.sin(a - previous), Math.cos(a - previous))
    previous = a
    const delta = Math.abs(Math.hypot(x, y) - 1)
    if (delta > 0.44) return false
    if (delta > 0.31) outliers++
    error += delta
  }
  return (
    outliers <= Math.max(1, Math.floor(path.length * 0.08)) &&
    error / path.length < 0.126 &&
    Math.abs(rotation) > 5.25 &&
    Math.abs(rotation) < 8.4
  )
}

function wave(path: Point[], unit: number) {
  const { width, height } = bounds([path])
  if (width < height * 1.45 || height < width * 0.065) return false
  const first = path[0],
    last = path[path.length - 1]
  const dx = last.x - first.x
  if (Math.abs(dx) <= width * 0.82) return false
  const dy = last.y - first.y
  let across = 0,
    minY = Infinity,
    maxY = -Infinity
  const ys = new Float64Array(path.length)
  for (let i = 0; i < path.length; i++) {
    if (i) across += Math.abs(path[i].x - path[i - 1].x)
    const y = path[i].y - (first.y + (dy * (path[i].x - first.x)) / dx)
    ys[i] = y
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  const spanY = maxY - minY
  if (
    across > width * 1.23 ||
    spanY < width * 0.065 ||
    spanY <= Math.max(18, unit * 0.028)
  )
    return false
  let dir = 0,
    extreme = ys[0],
    turns = 0
  // Count meaningful reversals along the detrended wave. Ignore hand tremor.
  for (let i = 1; i < ys.length; i++) {
    const y = ys[i]
    if (dir && dir * (y - extreme) > 0) extreme = y
    else if (Math.abs(y - extreme) > spanY * 0.36) {
      if (dir) turns++
      dir = Math.sign(y - extreme)
      extreme = y
    }
  }
  return turns >= 2 && turns <= 7
}

function butterfly(path: Point[], box: ReturnType<typeof bounds>) {
  const { left, top, width, height } = box
  if (
    path.length < 12 ||
    width < height * 0.88 ||
    width > height * 3.7 ||
    gap(path[0], path[path.length - 1]) > width * 0.35
  )
    return false

  // Measure each half in its own unit square. Integrating x dy gives signed
  // area even when the two loops cancel in the drawing as a whole.
  const wing = () => ({
    area: 0,
    upper: 0,
    lower: 0,
    waist: 1,
    outer: 0,
  })
  const wings = [wing(), wing()]
  const points = path.map((p) => ({
    x: ((p.x - left) / width) * 2 - 1,
    y: (p.y - top) / height,
  }))
  let across = 0,
    vertical = 0,
    torsoTop = 1,
    torsoBottom = 0
  let a = points[points.length - 1]
  for (const b of points) {
    const dx = b.x - a.x
    const dy = b.y - a.y
    across += Math.abs(dx)
    vertical += Math.abs(dy)
    // Interpolate sparse segments so fast strokes cannot skip the torso.
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) * 20))
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps
      const x = a.x + dx * t
      const y = a.y + dy * t
      const r = Math.abs(x)
      const side = wings[Number(x > 0)]
      side.area += (r * dy) / steps
      if (r < 0.09) {
        torsoTop = Math.min(torsoTop, y)
        torsoBottom = Math.max(torsoBottom, y)
      }
      if (y < 0.31) side.upper = Math.max(side.upper, r)
      if (y > 0.69) side.lower = Math.max(side.lower, r)
      // A tilted wing can put its upper tip inside the notch search band.
      // Measure the outer edge only along the narrow horizontal midline.
      const mid = Math.abs(y - 0.5)
      if (mid < 0.14 && r > 0.25) side.waist = Math.min(side.waist, r)
      if (mid < 0.06) side.outer = Math.max(side.outer, r)
    }
    a = b
  }
  if (
    torsoTop < 0.17 ||
    torsoBottom > 0.83 ||
    across > 7.8 ||
    vertical > 5.6
  )
    return false
  // For a sideways eight the loops wind in opposite directions. Mirroring
  // the left loop gives both signed areas the same sign. Compare the areas
  // directly so a tilted or off-centre crossing can still have two full loops.
  const [l, r] = wings
  const small = Math.min(Math.abs(l.area), Math.abs(r.area))
  const large = Math.max(Math.abs(l.area), Math.abs(r.area))
  if (
    l.area * r.area > 0 &&
    width >= height * 1.15 &&
    across <= 5.5 &&
    small >= Math.max(0.29, large * 0.4) &&
    small + large >= 0.8
  )
    return true
  // A lobed outline still needs close endpoints and matching wing tips.
  if (gap(path[0], path[path.length - 1]) > width * 0.22) return false
  if (
    Math.abs(Math.abs(l.area) - Math.abs(r.area)) > 0.27 ||
    Math.abs(l.upper - r.upper) > 0.32 ||
    Math.abs(l.lower - r.lower) > 0.32
  )
    return false
  if (Math.min(l.upper, l.lower, r.upper, r.lower) < 0.5) return false
  return wings.every(
    (side) =>
      Math.abs(side.area) > 0.32 &&
      side.waist < Math.min(side.upper, side.lower) - 0.09 &&
      side.outer < 0.94,
  )
}

export function detect({ paths, unit }: Sketch): Match | null {
  // Try the last mark first. Only join neighbours with nearby loose ends.
  const latest = paths[paths.length - 1]
  if (!latest?.length) return null
  const b = bounds([latest])
  if (Math.max(b.width, b.height) < Math.max(23, unit * 0.055)) return null
  if (latest.length >= 5 && b.height > unit * 0.02 && wave(latest, unit))
    return { kind: 'aurora', count: 1 }
  let joined = latest
  for (let n = 1; n <= paths.length; n++) {
    const box = bounds([joined])
    const span = Math.max(box.width, box.height)
    const closed =
      joined.length >= 5 && Math.min(box.width, box.height) > unit * 0.035
        ? closure(joined, span)
        : null
    if (closed && closed.length >= 5) {
      const cBox = closed === joined ? box : bounds([closed])
      if (Math.min(cBox.width, cBox.height) > unit * 0.035) {
        if (closed.length >= 8 && circle(closed))
          return { kind: 'galaxy', count: n }
        if (n === 1 && butterfly(closed, cBox))
          return { kind: 'butterfly', count: 1 }
        const shape = match([closed])
        if (shape === 'heart' || shape === 'star')
          return {
            kind: shape === 'heart' ? 'constellation' : 'meteors',
            count: n,
          }
      }
    }
    const prev = paths[paths.length - 1 - n]
    if (!prev || prev.length < 2) break
    const prevBox = bounds([prev])
    const joinSpan = Math.max(span, prevBox.width, prevBox.height)
    const a = prev[0],
      bEnd = prev[prev.length - 1],
      c = joined[0],
      d = joined[joined.length - 1]
    const min = Math.min(gap(a, c), gap(a, d), gap(bEnd, c), gap(bEnd, d))
    if (min > Math.max(18, joinSpan * 0.22)) break
    if (min === gap(a, c) || min === gap(a, d))
      joined = [...prev]
        .reverse()
        .concat(min === gap(a, c) ? joined : [...joined].reverse())
    else
      joined = prev.concat(min === gap(bEnd, c) ? joined : [...joined].reverse())
  }
  return null
}
