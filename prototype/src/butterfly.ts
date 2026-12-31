type C = CanvasRenderingContext2D
const tau = Math.PI * 2
const gold = '#ffe1a0'
const pearl = '#fff9e8'

function ease(t: number) {
  const u = Math.max(0, Math.min(1, t))
  return u * u * (3 - 2 * u)
}

function glint(c: C, x: number, y: number, r: number) {
  c.beginPath()
  c.moveTo(x, y - r)
  c.quadraticCurveTo(x, y, x + r * 0.72, y)
  c.quadraticCurveTo(x, y, x, y + r)
  c.quadraticCurveTo(x, y, x - r * 0.72, y)
  c.quadraticCurveTo(x, y, x, y - r)
  c.fill()
}

// One side in local coordinates. Both lobes hinge at the thorax.
function wings(c: C, color: string, lite: boolean) {
  const silk = c.createRadialGradient(2, 0, 0, 2, 0, 62)
  silk.addColorStop(0, pearl)
  silk.addColorStop(0.24, color + 'ba')
  silk.addColorStop(0.62, color + '42')
  silk.addColorStop(0.88, color + 'a8')
  silk.addColorStop(1, '#fff5dcdd')
  c.fillStyle = silk
  c.strokeStyle = color
  c.lineWidth = 1.5
  c.beginPath()
  c.moveTo(1, 1)
  c.bezierCurveTo(15, -4, 42, -8, 37, 12)
  c.bezierCurveTo(36, 19, 32, 18, 31, 23)
  c.bezierCurveTo(30, 30, 23, 27, 19, 34)
  c.bezierCurveTo(17, 25, 3, 30, 1, 1)
  c.fill()
  c.stroke()
  c.beginPath()
  c.moveTo(1, 2)
  c.bezierCurveTo(7, -18, 26, -34, 47, -38)
  c.bezierCurveTo(51, -38, 46, -29, 46, -25)
  c.bezierCurveTo(47, -18, 42, -18, 42, -13)
  c.bezierCurveTo(40, 2, 18, 5, 1, 2)
  c.fill()
  c.stroke()

  c.strokeStyle = '#fff4dcbc'
  c.lineWidth = 0.85
  c.beginPath()
  c.moveTo(2, 1)
  c.quadraticCurveTo(18, -20, 46, -36)
  c.moveTo(2, 1)
  c.quadraticCurveTo(24, -1, 42, -14)
  c.moveTo(2, 3)
  c.quadraticCurveTo(18, 5, 30, 23)
  c.moveTo(2, 3)
  c.quadraticCurveTo(11, 20, 19, 31)
  if (!lite) {
    c.moveTo(12, -10)
    c.bezierCurveTo(28, -7, 36, -17, 38, -30)
    c.moveTo(29, -13)
    c.quadraticCurveTo(36, -13, 46, -25)
    c.moveTo(3, 3)
    c.bezierCurveTo(16, 2, 33, 1, 37, 11)
    c.moveTo(12, 7)
    c.bezierCurveTo(24, 25, 13, 22, 10, 17)
  }
  c.stroke()
  c.fillStyle = pearl
  glint(c, 32, -22, 4.6)
  glint(c, 27, 10, 3.7)
  if (lite) return
  c.fillStyle = gold
  c.beginPath()
  for (let i = 0; i < 6; i++) {
    const u = i / 5
    const px = 43 - 10 * u * u
    const py = -30 + 26 * u
    c.moveTo(px + 1.3, py)
    c.arc(px, py, 0.65 + 0.65 * u, 0, tau)
  }
  c.fill()
  c.strokeStyle = gold
  c.beginPath()
  c.ellipse(27, 10, 4.6, 6.3, -0.93, 0, tau)
  c.stroke()
}

export function drawButterfly(
  c: C, w: number, h: number, x: number, y: number, rx: number, ry: number,
  age: number, color: string, reduced: boolean, lite: boolean,
): void {
  if (age <= 0 || age >= 10 || w <= 0 || h <= 0) return
  const radius = Math.min(76, w * 0.135, h * 0.14, Math.max(32, (rx + ry) * 0.53))
  const margin = radius * 1.42
  const ax = Math.max(margin, Math.min(w - margin, x))
  const ay = Math.max(margin, Math.min(h - margin, y))
  const direction = ax < w / 2 ? 1 : -1
  const reach = Math.min(w * 0.19, radius * 2.8)
  const rise = Math.min(h * 0.24, radius * 3.8, ay - margin)

  // Replay the same flight at earlier times for a frame-rate independent trail.
  function flight(t: number) {
    const u = ease(t / 1.5)
    const dx = direction * reach * u * (0.55 + 0.69 * Math.sin(1.58 * t) + 0.16 * Math.sin(3.5 * t))
    const baseY = ay - rise * ease(t / 5)
    const bob = u * (0.37 * Math.sin(2.8 * t) + 0.09 * Math.sin(6 * t))
    const room = bob < 0 ? baseY - margin : h - margin - baseY
    return {
      x: ax + dx * Math.min(1, (dx < 0 ? ax - margin : w - margin - ax) / (reach * 1.4)),
      y: baseY + bob * Math.min(radius, room * 2),
    }
  }
  const p = reduced ? { x: ax, y: ay } : flight(age)
  const alpha = c.globalAlpha * ease(age / 0.68) * ease((10 - age) / 1.6)
  c.save()
  c.lineCap = 'round'
  c.lineJoin = 'round'
  const count = lite ? 12 : 36
  for (let i = 0; i < count; i++) {
    const u = ((reduced ? 0 : age / 1.55) + i / count) % 1
    const t = age - u * 1.55
    if (!reduced && t < 0) continue
    const origin = reduced ? p : flight(t)
    const a = i * 2.4
    const spread = radius * (reduced ? 1.08 : 0.3 + 0.71 * u)
    const px = origin.x + spread * Math.cos(a)
    const py = origin.y + spread * Math.sin(a) + (reduced ? 0 : radius * u * u)
    c.globalAlpha = alpha * Math.sin(Math.PI * u) * 0.85
    c.fillStyle = i % 3 === 0 ? gold : color
    if (i % 4 === 0) glint(c, px, py, 2 + u * 2)
    else c.fillRect(px, py, 1.5, 1.5)
  }

  c.globalAlpha = alpha
  c.translate(p.x, p.y)
  const scale = radius / 50 * (reduced ? 1 : 0.22 + 0.78 * ease(age / 0.8))
  c.scale(scale, scale)
  if (!lite) {
    const aura = c.createRadialGradient(0, 0, 0, 0, 0, 72)
    aura.addColorStop(0, color + '70')
    aura.addColorStop(0.64, color + '24')
    aura.addColorStop(1, color + '00')
    c.fillStyle = aura
    c.fillRect(-72, -72, 144, 144)
  }
  const bank = reduced ? 0 : direction * 0.27 * Math.cos(1.58 * age)
  c.rotate(bank)
  const phase = tau * 2.15 * age + 1.25 * Math.sin(3.7 * age)
  const fold = reduced ? 0 : (0.5 + 0.5 * Math.cos(phase)) ** 2
  for (const side of [-1, 1]) {
    c.save()
    c.transform(side * (1 - fold * 0.77 + side * bank * 0.2), -0.25 * fold, 0, 1, 0, 0)
    wings(c, color, lite)
    c.restore()
  }
  c.strokeStyle = gold
  c.lineWidth = 1
  c.beginPath()
  for (const side of [-1, 1]) {
    c.moveTo(0, -6)
    c.quadraticCurveTo(side * 2, -17, side * 10, -20)
  }
  c.stroke()
  c.fillStyle = pearl
  c.beginPath()
  c.ellipse(0, 4, 2, 12, 0, 0, tau)
  c.fill()
  glint(c, 0, -5, 6)
  c.restore()
}
