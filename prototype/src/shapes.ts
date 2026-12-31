import type { Point } from './contract'

type Path = readonly Point[]
export type Motif = 'heart' | 'star' | 'stars' | 'leaf' | 'moon' | 'sun'
type Template = Exclude<Motif, 'sun' | 'stars'> | 'plain'

export function bounds(paths: readonly Path[]) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (const path of paths)
    for (const { x, y } of path) {
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  return { left, top, width: right - left, height: bottom - top }
}

// Compare paths as small line drawings. Neither the sampling rate, starting
// point nor the order and direction of the separate pen strokes matters.
const side = 32
function raster(paths: readonly Path[]) {
  const b = bounds(paths)
  const field = new Float32Array(side * side).fill(side)
  const pixels: number[] = []
  const mark = (x: number, y: number) => {
    const i = Math.round(x) + side * Math.round(y)
    if (field[i] !== 0) {
      field[i] = 0
      pixels.push(i)
    }
  }
  for (const path of paths) {
    let prevX = 0,
      prevY = 0
    for (let i = 0; i < path.length; i++) {
      const x = ((path[i].x - b.left) * (side - 1)) / b.width
      const y = ((path[i].y - b.top) * (side - 1)) / b.height
      const dx = x - prevX,
        dy = y - prevY
      const steps =
        i === 0
          ? 1
          : Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))))
      for (let k = 1; k <= steps; k++)
        mark(prevX + (dx * k) / steps, prevY + (dy * k) / steps)
      prevX = x
      prevY = y
    }
  }
  // Two sweeps approximate distance to the nearest painted pixel.
  for (const step of [1, -1]) {
    for (
      let i = step === 1 ? 0 : field.length - 1;
      i >= 0 && i < field.length;
      i += step
    ) {
      const x = i % side
      const row = i - side * step
      const back = x - step >= 0 && x - step < side
      const ahead = x + step >= 0 && x + step < side
      if (back) field[i] = Math.min(field[i], field[i - step] + 1)
      if (row >= 0 && row < field.length) {
        field[i] = Math.min(field[i], field[row] + 1)
        if (back) field[i] = Math.min(field[i], field[row - step] + Math.SQRT2)
        if (ahead) field[i] = Math.min(field[i], field[row + step] + Math.SQRT2)
      }
    }
  }
  return { pixels, field }
}
type Raster = ReturnType<typeof raster>
function distance(a: Raster, b: Raster) {
  let sum = 0
  for (const i of a.pixels) sum += Math.min(8, b.field[i])
  return sum / a.pixels.length
}

function references() {
  const refs: { kind: Template; mask: Raster }[] = []
  const loop = (steps: number, point: (t: number) => Point) =>
    Array.from({ length: steps + 1 }, (_, i) => point(i / steps))
  const add = (kind: Template, paths: Path[], degrees = 0) => {
    const a = (degrees * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a)
    refs.push({
      kind,
      mask: raster(
        paths.map((path) =>
          path.map(({ x, y }) => ({ x: x * c - y * s, y: x * s + y * c })),
        ),
      ),
    })
  }
  const tau = Math.PI * 2
  const polar = (a: number, r = 1) => ({
    x: Math.sin(a) * r,
    y: -Math.cos(a) * r,
  })
  // Include ordinary geometry so an oval or a triangle can win over a motif.
  for (const n of [3, 4, 5, 72]) add('plain', [loop(n, (t) => polar(t * tau))])
  add('plain', [loop(4, (t) => polar(t * tau + Math.PI / 4))])
  const heart = loop(96, (t) => {
    const a = t * tau
    return {
      x: 16 * Math.sin(a) ** 3,
      y:
        -13 * Math.cos(a) +
        5 * Math.cos(2 * a) +
        2 * Math.cos(3 * a) +
        Math.cos(4 * a),
    }
  })
  const lobes = [-1, 1].map((sign) =>
    loop(64, (t) =>
      t < 0.5
        ? {
            x: sign * (0.5 - 0.5 * Math.cos(t * tau)),
            y: -0.58 * Math.sin(t * tau),
          }
        : { x: sign * (1 - (t * 2 - 1) ** 1.4), y: (t * 2 - 1) * 1.55 },
    ),
  )
  for (const a of [-12, 0, 12]) {
    add('heart', [heart], a)
    add('heart', lobes, a)
  }
  for (let a = 0; a < 72; a += 12) {
    add('star', [loop(5, (t) => polar(t * tau * 2))], a)
    for (const radius of [0.4, 0.57])
      add(
        'star',
        [loop(10, (t) => polar(t * tau, Math.round(t * 10) % 2 ? radius : 1))],
        a,
      )
  }
  for (let a = 0; a < 90; a += 15)
    add(
      'star',
      [loop(8, (t) => polar(t * tau, Math.round(t * 8) % 2 ? 0.29 : 1))],
      a,
    )
  const leaf = [-1, 1].map((sign) =>
    loop(36, (t) => ({ x: sign * 1.9 * t * (1 - t), y: t * 2 - 1 })),
  )
  const vein = [
    { x: 0, y: -0.86 },
    { x: 0, y: 1.25 },
  ]
  for (let a = 0; a < 180; a += 15) {
    add('leaf', leaf, a)
    add('leaf', [...leaf, vein], a)
    add('leaf', [...leaf, vein], a + 180)
  }
  for (const depth of [0.18, 0.56]) {
    const outer = loop(48, (t) => ({
      x: -Math.cos((t - 0.5) * 4.1),
      y: Math.sin((t - 0.5) * 4.1),
    }))
    const inner = loop(48, (t) => ({
      x: outer[0].x - depth * 4 * t * (1 - t) * 2,
      y: outer[0].y * (1 - 2 * t),
    }))
    for (let a = 0; a < 360; a += 20) add('moon', [outer, inner], a)
  }
  return refs
}
let library: ReturnType<typeof references> | undefined
export function match(paths: Path[]): Template {
  const { width, height } = bounds(paths)
  if (
    Math.min(width, height) < 1 ||
    Math.min(width, height) / Math.max(width, height) < 0.22
  )
    return 'plain'
  if (paths.length === 1) {
    const first = paths[0][0],
      last = paths[0][paths[0].length - 1]
    // A small gap is common when drawing in the air. A wide open arc
    // should not become a crescent or leaf just because its outline fits.
    if (
      Math.hypot(first.x - last.x, first.y - last.y) >
      Math.hypot(width, height) * 0.38
    )
      return 'plain'
  }
  const ink = raster(paths)
  let best: Template = 'plain',
    score = 1.68
  for (const { kind, mask } of (library ??= references())) {
    const ratio = ink.pixels.length / mask.pixels.length
    if (ratio < 0.52 || ratio > 1.85) continue
    const cost = (distance(ink, mask) + distance(mask, ink)) * 0.5
    if (cost < score) {
      score = cost
      best = kind
    }
  }
  return best
}

function isSun(paths: Path[]) {
  if (paths.length < 5) return false
  for (const path of paths) {
    if (path.length < 6) continue
    const { left, top, width, height } = bounds([path])
    if (Math.min(width, height) < 1) continue
    const relative = (p: Point) => ({
      x: ((p.x - left) / width) * 2 - 1,
      y: ((p.y - top) / height) * 2 - 1,
    })
    const sectors = new Set<number>()
    const sector = (p: Point) =>
      Math.floor(((Math.atan2(p.y, p.x) + Math.PI) * 4) / Math.PI) % 8
    let error = 0
    for (const p of path) {
      const q = relative(p)
      sectors.add(sector(q))
      error += Math.abs(Math.hypot(q.x, q.y) - 1)
    }
    if (sectors.size < 7 || error / path.length > 0.14) continue
    const rays = new Set<number>()
    for (const ray of paths) {
      if (ray === path) continue
      const a = relative(ray[0]),
        b = relative(ray[ray.length - 1])
      const r = Math.hypot(a.x, a.y),
        s = Math.hypot(b.x, b.y)
      if (
        Math.min(r, s) < 0.7 ||
        Math.min(r, s) > 1.75 ||
        Math.abs(r - s) < 0.2 ||
        Math.max(r, s) > 3
      )
        continue
      if ((a.x * b.x + a.y * b.y) / (r * s) > 0.93) rays.add(sector(a))
    }
    if (rays.size >= 4) return true
  }
  return false
}

export function recognize(paths: Path[], unit: number): Motif | null {
  const lines = paths.filter((path) => {
    const b = bounds([path])
    return Math.max(b.width, b.height) > unit * 0.024
  })
  if (isSun(lines)) return 'sun'
  const dots = paths.length - lines.length
  const individual = lines.map((line) => match([line]))
  const stars = individual.filter((m) => m === 'star').length
  if (stars >= 3) return 'stars'
  if (!lines.length) return dots >= 5 ? 'stars' : null
  const kind = lines.length === 1 ? individual[0] : match(lines)
  if (kind !== 'plain') return kind
  // Allow small disconnected flourishes around a larger recognizable drawing.
  const all = bounds(lines)
  for (const [i, line] of lines.entries()) {
    const b = bounds([line])
    const part = individual[i]
    if (part !== 'plain' && b.width * b.height > all.width * all.height * 0.6)
      return part
  }
  return dots >= 5 && dots > lines.length * 2 ? 'stars' : null
}
