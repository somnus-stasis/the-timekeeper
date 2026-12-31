import type { Spell } from './spells'
import { drawButterfly } from './butterfly'
import { drawGalaxy } from './celestial'

type C = CanvasRenderingContext2D
const tau = Math.PI * 2
const colors: Record<Spell, string> = {
  galaxy: '#c0a2ff',
  constellation: '#ff94b9',
  meteors: '#ffd386',
  aurora: '#76edca',
  star: '#92cfff',
  butterfly: '#ffb789',
}

const icons: Record<Spell, string> = {
  galaxy: '<circle cx="12" cy="12" r="9"/>',
  constellation: '<path d="M12 6C5 -2 -5 9 12 21C29 9 19 -2 12 6Z"/>',
  meteors: '<path d="M12 2L15 9L22 9.5L16.5 14.5L18 22L12 18L6 22L7.5 14.5L2 9.5L9 9Z"/>',
  aurora: '<path d="M2 12Q7 0 12 12T22 12"/>',
  star: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
  butterfly: '<path d="M12 12C26 -7 26 31 12 12C-2 -7 -2 31 12 12Z"/>',
}

export function guideIcon(kind: Spell): string {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${icons[kind]}</svg>`
}

function point(kind: Spell, t: number): [number, number] {
  const a = tau * t
  const s = Math.sin(a), b = Math.cos(a)
  switch (kind) {
    case 'galaxy': return [57 * s, -57 * b]
    case 'constellation':
      return [64 * s ** 3, 4 * (-13 * b + 5 * Math.cos(2*a) + 2 * Math.cos(3*a) + Math.cos(4*a)) - 10]
    case 'meteors': {
      const r = Math.round(t * 10) % 2 ? 30 : 66
      return [r * s, 6 - r * b]
    }
    case 'aurora': return [240 * t - 120, -34 * s]
    case 'butterfly': return [94 * s, -40 * Math.sin(2 * a)]
    case 'star': return [0, 0]
  }
}

// Measure the polyline once so the tip travels at constant speed through turns.
function measure(kind: Spell) {
  const count = kind === 'meteors' ? 10 : kind === 'star' ? 1 : 160
  let length = 0
  let [px, py] = point(kind, 0)
  return Array.from({ length: count + 1 }, (_, i) => {
    const [x, y] = point(kind, i / count)
    length += Math.hypot(x - px, y - py)
    px = x
    py = y
    return { x, y, length }
  })
}
const traces = new Map<Spell, ReturnType<typeof measure>>()

function light(c: C, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, '#fff')
  g.addColorStop(0.17, color)
  g.addColorStop(0.42, color + '55')
  g.addColorStop(1, color + '00')
  c.fillStyle = g
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
}

function glint(c: C, x: number, y: number, r: number, color: string) {
  light(c, x, y, r, color)
  c.beginPath()
  c.moveTo(x, y - r)
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    c.quadraticCurveTo(x, y, x + dx * r, y + dy * r)
  }
  c.fillStyle = '#fffaf1'
  c.fill()
}

function result(c: C, kind: Spell, age: number, reduced: boolean) {
  const color = colors[kind]
  c.globalCompositeOperation = 'lighter'
  switch (kind) {
    case 'galaxy':
      c.rotate(-0.32)
      drawGalaxy(c, 0, 0, 86, 49, age, color, reduced, true)
      break
    case 'butterfly':
      c.scale(1.4, 1.4)
      c.translate(-180, -90)
      drawButterfly(c, 360, 180, 180, 90, 94, 40, age * 0.56, color, reduced, true)
      break
    case 'constellation': {
      const nodes = [0, .1, .17, .24, .31, .4, .5, .6, .69, .76, .83, .9]
      c.beginPath()
      for (const t of nodes) c.lineTo(...point(kind, t))
      c.closePath()
      c.strokeStyle = '#ffe1e6'
      c.lineWidth = 1.2
      c.stroke()
      nodes.forEach((t, i) => {
        glint(c, ...point(kind, t), 8 + 3 * Math.cos(age * 4 + i) + (i % 3 ? 0 : 6), color)
      })
      break
    }
    case 'meteors':
      for (let i = 0; i < 5; i++) {
        const t = (age * .63 + i * .38) % 1
        const x = 32 + (i - 2) * 37 - t * 115
        const y = -19 + t * 87 - i * 5
        c.save()
        c.globalAlpha *= Math.sin(t * Math.PI)
        const tail = c.createLinearGradient(x, y, x + 70, y - 39)
        tail.addColorStop(0, '#fff4ce')
        tail.addColorStop(.32, color + 'bb')
        tail.addColorStop(1, color + '00')
        c.fillStyle = tail
        c.beginPath()
        c.moveTo(x, y - 2)
        c.lineTo(x + 70, y - 39)
        c.lineTo(x, y + 2)
        c.fill()
        glint(c, x, y, i === 2 ? 17 : 10, color)
        c.restore()
      }
      break
    case 'aurora': {
      const veil = c.createLinearGradient(0, -48, 0, 10)
      veil.addColorStop(0, '#8d86ff00')
      veil.addColorStop(.6, '#6bcfff44')
      veil.addColorStop(.83, color + '99')
      veil.addColorStop(1, color + '00')
      c.fillStyle = veil
      const alpha = c.globalAlpha
      for (let i = 0; i <= 160; i++) {
        const [x, y] = point(kind, i / 160)
        c.save()
        c.translate(x, y + 7 + 5 * Math.sin(i * .09 + age * 3))
        c.scale(1, .85 + .3 * Math.cos(i * .13 - age * 2))
        c.globalAlpha = alpha * Math.sin(i * Math.PI / 160) ** .4 * (.78 + .22 * Math.sin(i * 9 + age))
        c.fillRect(-1, -48, 2, 58)
        c.restore()
      }
      break
    }
    case 'star':
      c.scale(1, 1.1)
      c.rotate(Math.PI / 4)
      glint(c, 0, 0, 34, color)
      c.rotate(-Math.PI / 4)
      glint(c, 0, 0, 65 + 4 * Math.sin(age * 4), color)
      for (let i = 0; i < 12; i++) {
        c.rotate(tau / 12)
        light(c, 0, 47 + 6 * Math.sin(age * 2 + i), 3 + i % 4, color)
      }
  }
}

export function drawGuideArt(c: CanvasRenderingContext2D, kind: Spell, progress: number, reduced: boolean): void {
  const p = reduced ? .8 : Math.max(0, Math.min(1, progress))
  const trace = Math.min(1, p * 2)
  const age = Math.max(0, (p - .5) * 4.8)
  const reveal = Math.min(1, age * 2.8)
  const color = colors[kind]
  const path = traces.get(kind) ?? measure(kind)
  traces.set(kind, path)
  const distance = trace * path[path.length - 1].length
  const start = path[0]
  c.save()
  c.translate(180, 90)
  c.lineJoin = c.lineCap = 'round'
  const alpha = c.globalAlpha * Math.min(1, (1 - p) * 14)
  c.globalAlpha = alpha * (1 - .62 * reveal)
  c.strokeStyle = color
  c.lineWidth = 1.6
  c.beginPath()
  c.arc(start.x, start.y, 8, 0, tau)
  c.stroke()
  let x = start.x, y = start.y
  if (kind !== 'star') {
    c.beginPath()
    c.moveTo(x, y)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i]
      const f = Math.min(1, (distance - a.length) / (b.length - a.length))
      x = a.x + f * (b.x - a.x)
      y = a.y + f * (b.y - a.y)
      c.lineTo(x, y)
      if (f < 1) break
    }
    c.lineWidth = 3.2
    c.shadowColor = color
    c.shadowBlur = 9
    c.stroke()
    c.shadowBlur = 0
    c.strokeStyle = '#fff9ef'
    c.lineWidth = 1.15
    c.stroke()
  }
  c.globalAlpha = alpha * (1 - reveal)
  glint(c, x, y, kind === 'star' ? 10 + 24 * trace : 14, color)
  if (reveal > 0) {
    c.globalAlpha = alpha * reveal
    result(c, kind, age, reduced)
  }
  c.restore()
}
