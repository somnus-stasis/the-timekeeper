import { drawGalaxy, drawMeteors } from './celestial'
import { drawButterfly } from './butterfly'
import { glow, star } from '../../src/themes'
import { bounds } from './shapes'
import type { Spell } from './spells'
import type { Ink, LitStroke, Point } from './contract'

type C = CanvasRenderingContext2D
const shades = {
  gold: '#ffc15b',
  rose: '#ff79ab',
  blue: '#58beff',
  mint: '#57efc0',
  silver: '#c8deff',
  violet: '#b289ff',
  prism: '#ff9fd8',
}
const spectrum = ['#ff96a5', '#ffcd78', '#74f8c9', '#6fc8ff', '#c39aff']
const spectrumRgb = spectrum.map(
  (hex) =>
    [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
    ] as const,
)
function hex2(n: number) {
  const v = Math.max(0, Math.min(255, Math.round(n)))
  return (v < 16 ? '0' : '') + v.toString(16)
}
function prismColor(phase: number): string {
  const n = spectrumRgb.length
  const wrapped = ((phase % n) + n) % n
  const i = Math.floor(wrapped)
  const f = wrapped - i
  const a = spectrumRgb[i]
  const b = spectrumRgb[(i + 1) % n]
  return (
    '#' +
    hex2(a[0] + (b[0] - a[0]) * f) +
    hex2(a[1] + (b[1] - a[1]) * f) +
    hex2(a[2] + (b[2] - a[2]) * f)
  )
}
export type Charm = {
  kind: Spell
  parts: LitStroke[]
  born: number
  power: number
}
export function geometry(parts: LitStroke[], w: number, h: number) {
  const paths = parts.map((s) =>
    (s.fitted ?? s.samples).map((p) => ({ x: p.x * w, y: p.y * h })),
  )
  const b = bounds(paths)
  const x = b.left + b.width / 2,
    y = b.top + b.height / 2
  // Sample evenly along arc length so a slow stroke doesn't accumulate stars.
  const strings = paths.map((path) => {
    const pts: Point[] = [path[0]]
    let travel = 0
    const step = Math.max(8, Math.hypot(b.width, b.height) * 0.074)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        dx = path[i].x - a.x,
        dy = path[i].y - a.y
      const d = Math.hypot(dx, dy)
      if (!d) continue
      for (let j = step - travel; j <= d; j += step)
        pts.push({ x: a.x + (dx * j) / d, y: a.y + (dy * j) / d })
      travel = (travel + d) % step
    }
    if (travel > step * 0.3) pts.push(path[path.length - 1])
    return pts
  })
  return { x, y, rx: b.width / 2, ry: b.height / 2, paths, strings }
}
export type Geometry = ReturnType<typeof geometry>
function jewel(c: C, x: number, y: number, r: number, color: string) {
  glow(c, x, y, r * 2.7, color, 0.28)
  glow(c, x, y, r * 1.1, color, 0.72)
  star(c, x, y, r, color)
  star(c, x, y, r * 0.72, '#fffbea')
}
function curtain(
  c: C,
  points: Point[],
  ink: Ink,
  age: number,
  height: number,
  lite: boolean,
  prismPhase: number,
) {
  const color = shades[ink]
  const bands = lite ? 9 : 16
  const shifts = points.map(
    (_, i) =>
      height *
      (0.73 +
        0.17 * Math.sin(i * 0.18 - age * 1.5) +
        0.1 * Math.sin(i * 0.41 + age)),
  )
  const g = c.createLinearGradient(
    points[0].x,
    0,
    points[points.length - 1].x,
    0,
  )
  const stops =
    ink === 'prism'
      ? spectrum.map((_, i) => prismColor(prismPhase + i))
      : [color, '#aeeeff', color]
  g.addColorStop(0, stops[0] + '00')
  stops.forEach((s, i) =>
    g.addColorStop(0.055 + (0.89 * i) / (stops.length - 1), s),
  )
  g.addColorStop(1, stops[stops.length - 1] + '00')
  c.fillStyle = g
  const alpha = c.globalAlpha
  for (let k = 0; k < bands; k++) {
    const t = k / bands
    c.globalAlpha = alpha * 0.42 * (1 - t) ** 2
    c.beginPath()
    for (let j = 0; j < points.length; j++)
      c.lineTo(points[j].x + shifts[j] * 0.2 * t, points[j].y - shifts[j] * t)
    for (let j = points.length - 1; j >= 0; j--) {
      const s = (k + 1) / bands
      c.lineTo(points[j].x + shifts[j] * 0.2 * s, points[j].y - shifts[j] * s)
    }
    c.closePath()
    c.fill()
  }
  c.strokeStyle = g
  c.lineWidth = 1.25
  for (let i = 0; i < points.length; i += lite ? 4 : 2) {
    const p = points[i]
    c.globalAlpha =
      alpha * (0.08 + 0.1 * (0.5 + 0.5 * Math.sin(i * 0.37 - age * 1.6)))
    c.beginPath()
    c.moveTo(p.x, p.y)
    c.lineTo(p.x + shifts[i] * 0.14, p.y - shifts[i] * 0.7)
    c.stroke()
  }
}
export function illustrate(
  c: C,
  charm: Charm,
  shape: Geometry,
  w: number,
  h: number,
  clock: number,
  reduced: boolean,
  lite: boolean,
) {
  const { kind, parts, power } = charm
  const { x, y, rx, ry, strings, paths } = shape
  const age = Math.max(0, clock - charm.born)
  const ink = parts[parts.length - 1].ink
  const prismPhase = (reduced ? 0 : age) * 0.7
  const color = ink === 'prism' ? prismColor(prismPhase) : shades[ink]
  const size = Math.min(1.25, Math.max(0.67, Math.min(w, h) / 740))
  const t = reduced ? 1.4 : age
  c.save()
  const parentAlpha = c.globalAlpha
  c.globalCompositeOperation = 'lighter'
  if (kind !== 'star' && !reduced)
    c.globalAlpha = parentAlpha * Math.min(1, age * 3.5)
  if (kind === 'galaxy') drawGalaxy(c, x, y, rx, ry, t, color, reduced, lite)
  if (kind === 'meteors') drawMeteors(c, w, h, x, y, age, color, reduced, lite)
  if (kind === 'butterfly')
    drawButterfly(c, w, h, x, y, rx, ry, age, color, reduced, lite)
  if (kind === 'star') {
    const r = size * (9 + power * 35) * (1 + 0.035 * Math.sin(t * 2.8))
    const p = paths[0][0]
    c.save()
    c.translate(p.x, p.y)
    c.rotate(0.785)
    star(c, 0, 0, r * 0.65, color)
    c.restore()
    jewel(c, p.x, p.y, r, color)
    const innerR = r * 0.48
    const outerR = r * 0.96
    const halo = c.createRadialGradient(p.x, p.y, innerR, p.x, p.y, outerR)
    halo.addColorStop(0, color + '00')
    halo.addColorStop(0.48, color + '5c')
    halo.addColorStop(0.7, color + '24')
    halo.addColorStop(1, color + '00')
    c.fillStyle = halo
    c.globalAlpha = parentAlpha * 0.52
    c.fillRect(p.x - outerR, p.y - outerR, outerR * 2, outerR * 2)
    c.strokeStyle = color
    c.globalAlpha = parentAlpha * 0.16
    c.lineWidth = size * 1.4
    c.beginPath()
    c.arc(p.x, p.y, r * 0.72, 0, Math.PI * 2)
    c.stroke()
    c.globalAlpha = parentAlpha * 0.72
    for (let i = 0; i < 7; i++) {
      const a = t * 0.35 + (i * Math.PI * 2) / 7
      const d = r * (0.91 + 0.24 * Math.sin(i * 7 + t))
      star(c, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, size * 4, color)
    }
  }
  if (kind === 'aurora')
    curtain(
      c,
      paths[0],
      ink,
      t,
      Math.min(h * 0.18, rx * 0.52, 108),
      lite,
      prismPhase * 0.5,
    )
  if (kind === 'constellation') {
    for (const line of strings) {
      const alpha = c.globalAlpha
      c.strokeStyle = '#ebf6ff'
      c.lineWidth = 1.4 * size
      c.globalAlpha = alpha * 0.72
      c.beginPath()
      for (const p of line) c.lineTo(p.x, p.y)
      c.stroke()
      c.globalAlpha = alpha
      for (const [i, p] of line.entries()) {
        const bright = (0.5 + 0.5 * Math.cos(i * 0.82 - t * 3)) ** 4
        const radius =
          Math.min(size * 10, Math.max(3, Math.hypot(rx, ry) * 0.048)) *
          (0.75 + bright * 0.95)
        const tint = ink === 'prism' ? prismColor(prismPhase + i) : color
        if (lite && bright < 0.3 && i % 2) star(c, p.x, p.y, radius, '#fffaff')
        else jewel(c, p.x, p.y, radius, tint)
      }
    }
  }
  c.restore()
}
