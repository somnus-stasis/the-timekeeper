import { clamp, ramp, World } from './time'
import { glow, star, random, skyArt, type Theme } from './themes'
import { readyBackdrop } from './backdrops'

const tau = Math.PI * 2
type C = CanvasRenderingContext2D
const rnd = random(2027)
const mod = (n: number) => n - Math.floor(n)
const noise = Array.from({ length: 950 }, () => [rnd(), rnd(), rnd(), rnd()])
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
type RGB = [number, number, number]
type Light = {
  dawn: number
  day: number
  dusk: number
  night: number
  dark: number
  warm: number
  wet: number
  rain: number
}
const cardLight: Light = {
  dawn: 0.62,
  day: 0,
  dusk: 0.24,
  night: 0.14,
  dark: 0.86,
  warm: 0.58,
  wet: 0.66,
  rain: 0,
}
function lightFrom(opacity: number[], rain: number): Light {
  const night = opacity[2]
  const dusk = opacity[1] * (1 - night)
  const day = opacity[0] * (1 - opacity[1]) * (1 - night)
  const dawn = (1 - opacity[0]) * (1 - opacity[1]) * (1 - night)
  const dark = clamp(night + dawn * 0.78 + dusk * 0.68)
  const warm = clamp(dusk + dawn * 0.55)
  const wet = clamp(0.32 + dark * 0.38 + rain * 0.3)
  return { dawn, day, dusk, night, dark, warm, wet, rain }
}
function mix3(day: RGB, dusk: RGB, night: RGB, l: Light, alpha = 1) {
  const wDay = l.day
  const wWarm = l.dusk + l.dawn * 0.62
  const wCool = l.night + l.dawn * 0.38
  const sum = wDay + wWarm + wCool || 1
  const r = Math.round(
    (day[0] * wDay + dusk[0] * wWarm + night[0] * wCool) / sum,
  )
  const g = Math.round(
    (day[1] * wDay + dusk[1] * wWarm + night[1] * wCool) / sum,
  )
  const b = Math.round(
    (day[2] * wDay + dusk[2] * wWarm + night[2] * wCool) / sum,
  )
  return alpha >= 1
    ? `rgb(${r},${g},${b})`
    : `rgba(${r},${g},${b},${alpha.toFixed(3)})`
}
const skyStops = [
  [18, 44, 102],
  [29, 119, 201],
  [83, 40, 78],
  [3, 18, 44],
]
function skyColor(opacity: number[]) {
  const channels = skyStops[0].map((start, k) =>
    Math.round(
      opacity.reduce((v, a, i) => v * (1 - a) + skyStops[i + 1][k] * a, start),
    ),
  )
  return 'rgb(' + channels.join(',') + ')'
}
function line(
  c: C,
  x: number,
  y: number,
  X: number,
  Y: number,
  stroke: string,
  width: number,
) {
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(X, Y)
  c.strokeStyle = stroke
  c.lineWidth = width
  c.stroke()
}

// Track points measured in the 1672 × 941 background. The accumulated
// length in carriage heights compensates for perspective around the bend.
const track = [
  [-90, 912, 166],
  [0, 875, 150],
  [200, 803, 124],
  [400, 743, 92],
  [576, 701, 65],
  [686, 675, 47],
  [727, 661, 40],
  [738, 650, 37],
  [728, 641, 34],
  [675, 630, 30],
  [588, 619, 26],
  [535, 609, 22],
  [515, 600, 19],
  [524, 593, 16],
  [568, 585, 12],
  [624, 585, 7],
]
const stops = [0]
for (let i = 1; i < track.length; i++) {
  const [x, y, h] = track[i],
    [a, b, k] = track[i - 1]
  stops.push(stops[i - 1] + (Math.hypot(x - a, y - b) * 2) / (k + h))
}
const end = stops.at(-1)!
// Chord-weighted cubic Hermite tangents smooth the bend while passing
// through every measured viaduct anchor without vertical overshoot.
const tangents = track.map((pt, i) => {
  if (i === 0) {
    const dt = stops[1] - stops[0]
    return pt.map((v, j) => (track[1][j] - v) / dt)
  }
  if (i === track.length - 1) {
    const dt = stops[i] - stops[i - 1]
    return pt.map((v, j) => (v - track[i - 1][j]) / dt)
  }
  const dt0 = stops[i] - stops[i - 1],
    dt1 = stops[i + 1] - stops[i]
  return pt.map((v, j) => {
    const s0 = (v - track[i - 1][j]) / dt0,
      s1 = (track[i + 1][j] - v) / dt1
    if (j > 0 && s0 * s1 <= 0) return 0
    return (s0 * dt1 + s1 * dt0) / (dt0 + dt1)
  })
})
function at(d: number): [number, number, number] {
  const cl = clamp(d, 0, end)
  const i = Math.max(
    1,
    stops.findIndex((u) => u >= cl),
  )
  const dt = stops[i] - stops[i - 1]
  const t = dt > 0 ? (cl - stops[i - 1]) / dt : 0
  const t2 = t * t,
    t3 = t2 * t
  const h00 = 2 * t3 - 3 * t2 + 1,
    h10 = t3 - 2 * t2 + t,
    h01 = -2 * t3 + 3 * t2,
    h11 = t3 - t2
  const a = track[i - 1],
    b = track[i],
    ma = tangents[i - 1],
    mb = tangents[i]
  return [
    h00 * a[0] + h10 * dt * ma[0] + h01 * b[0] + h11 * dt * mb[0],
    h00 * a[1] + h10 * dt * ma[1] + h01 * b[1] + h11 * dt * mb[1],
    Math.max(4, h00 * a[2] + h10 * dt * ma[2] + h01 * b[2] + h11 * dt * mb[2]),
  ]
}
// Monotonic depth legs from farthest to nearest prevent self-overlap around
// the S-bend while drawing each carriage as continuous curved ribbons.
const railLegs: [number, number][] = [
  [end - 0.85, end],
  [end - 1.8, end - 0.85],
  [end - 2.9, end - 1.8],
  [stops[12], end - 2.9],
  [stops[7], stops[12]],
  [0, stops[7]],
]
export function rail(c: C, seconds: number, light: Light = cardLight) {
  const front = mod(seconds / 13 + 0.263) * (end + 18)
  const roofTint = mix3([220, 238, 255], [244, 212, 174], [176, 200, 226], light)
  const roofSub = mix3([186, 206, 224], [202, 198, 204], [178, 202, 214], light)
  const upperBody = mix3([84, 114, 146], [62, 86, 116], [42, 64, 92], light)
  const midBody = mix3([48, 74, 108], [32, 50, 76], [22, 36, 58], light)
  const beltTone = mix3([118, 140, 166], [96, 110, 132], [74, 88, 108], light)
  const lowerBody = mix3([44, 62, 86], [36, 50, 70], [28, 40, 58], light)
  const stripeTone = mix3([214, 150, 76], [226, 154, 72], [207, 135, 63], light)
  const trimTone = mix3([152, 176, 198], [156, 166, 180], [132, 154, 176], light)
  const doorOuter = mix3([50, 70, 96], [42, 56, 78], [34, 48, 68], light)
  const doorInner = mix3([88, 106, 128], [76, 88, 106], [62, 74, 92], light)
  const winBaseA = mix3([58, 92, 124], [218, 132, 56], [214, 128, 52], light)
  const winBaseB = mix3([70, 106, 138], [230, 163, 88], [226, 158, 82], light)
  const winUpper = mix3([126, 168, 206], [255, 204, 117], [255, 200, 110], light)
  const winPeak = mix3([186, 218, 242], [255, 243, 200], [255, 242, 196], light)
  const winBar = mix3([42, 62, 84], [83, 56, 33], [78, 52, 30], light)
  const personTone = mix3([34, 52, 74], [74, 48, 38], [70, 44, 34], light)
  const hazeTint = mix3([168, 206, 238], [212, 132, 116], [24, 44, 84], light)
  // Paint from the farthest carriage to the nearest.
  for (let n = 0; n < 7; n++) {
    const nose = front - n * 2.55,
      tail = nose - 2.55
    if (nose <= 0 || tail >= end) continue
    for (const [legStart, legEnd] of railLegs) {
      const u = Math.max(legStart, tail),
        v = Math.min(legEnd, nose)
      if (u >= v) continue
      const mid = (u + v) * 0.5
      const exitFade = ramp(end - mid, 0.12, 2.75)
      if (exitFade <= 0.01) continue
      const [, , uh] = at(u),
        [, , vh] = at(v)
      const avgH = (uh + vh) * 0.5
      const band = (
        a: number,
        b: number,
        low: number,
        high: number,
        fill: string,
      ) => {
        const s0 = Math.max(a, u),
          s1 = Math.min(b, v)
        if (s1 <= s0) return
        const steps = Math.max(1, Math.ceil((s1 - s0) / 0.3))
        c.beginPath()
        for (let k = 0; k <= steps; k++) {
          const [px, py, ph] = at(s0 + ((s1 - s0) * k) / steps)
          if (k === 0) c.moveTo(px, py - low * ph)
          else c.lineTo(px, py - low * ph)
        }
        for (let k = steps; k >= 0; k--) {
          const [px, py, ph] = at(s0 + ((s1 - s0) * k) / steps)
          c.lineTo(px, py - high * ph)
        }
        c.closePath()
        c.fillStyle = fill
        c.fill()
      }
      c.save()
      if (exitFade < 0.999) c.globalAlpha *= exitFade
      // Grounding track shadow + soft warm cabin light spill along near rail.
      band(u, v, -0.055, 0.04, 'rgba(3,10,22,0.34)')
      band(u, v, -0.018, 0.08, 'rgba(2,8,18,0.74)')
      if (light.dark > 0.12 && avgH > 14)
        band(
          u,
          v,
          -0.095,
          -0.008,
          `rgba(255,180,86,${(0.15 * light.dark * light.wet).toFixed(3)})`,
        )
      // Continuous perspective-converging hull bands (zero segment seams).
      band(u, v, 0.01, 1, midBody)
      band(u, v, 0.84, 0.99, upperBody)
      band(u, v, 0.984, 1, roofTint)
      band(u, v, 0.964, 0.98, roofSub)
      band(u, v, 0.946, 0.952, '#24384b')
      band(u, v, 0.805, 0.816, trimTone)
      band(u, v, 0.19, 0.345, beltTone)
      band(u, v, 0.09, 0.192, lowerBody)
      band(u, v, 0.25, 0.272, stripeTone)
      band(u, v, 0.175, 0.192, '#101823')
      band(u, v, 0.01, 0.095, '#07101e')
      // Inter-carriage gangway only between coupled cars (never on rear cab).
      if (n < 6) {
        band(tail, tail + 0.042, 0, 1, '#070e18')
        band(tail + 0.042, tail + 0.052, 0.13, 0.96, '#a2b4c9')
      } else {
        band(tail, tail + 0.022, 0.03, 0.97, trimTone)
      }
      // Leading nose bevel on the front carriage so it never looks scissor-cut.
      if (n === 0) {
        band(nose - 0.045, nose, 0.02, 0.97, '#101c2f')
        band(nose - 0.055, nose - 0.042, 0.16, 0.95, roofTint)
      }
      for (let k = 0; k < 6; k++) {
        const a = tail + 0.08 + k * 0.41,
          b = a + 0.355
        if (b <= u || a >= v) continue
        const door = k === 1 || k === 4
        if (door) {
          band(a, b, 0.152, 0.84, doorOuter)
          band(a + 0.014, b - 0.014, 0.155, 0.83, doorInner)
          band(a + 0.164, a + 0.182, 0.155, 0.83, '#101829')
        }
        band(a, b, 0.34, 0.78, '#0a1423')
        band(a + 0.019, b - 0.019, 0.38, 0.74, (k + n) % 4 ? winBaseA : winBaseB)
        band(a + 0.019, b - 0.019, 0.56, 0.73, winUpper)
        band(a + 0.019, b - 0.019, 0.675, 0.703, winPeak)
        band(a + 0.019, b - 0.019, 0.62, 0.637, winBar)
        band(a + 0.167, a + 0.179, 0.35, 0.76, '#223043')
        for (let l = 0; l < 3; l++) {
          const pd = a + 0.068 + 0.102 * l
          if (
            pd < u ||
            pd > v ||
            door ||
            noise[n * 21 + k * 3 + l][0] < 0.35
          )
            continue
          const [px, py, ph] = at(pd)
          const size = ph * 2 * (0.015 + 0.007 * noise[n * 21 + k * 3 + l][1])
          if (size < 1) continue
          c.fillStyle = personTone
          c.beginPath()
          c.arc(px, py - 0.5 * ph, size * 0.72, 0, tau)
          c.fill()
          c.beginPath()
          c.ellipse(
            px,
            py - 0.5 * ph + size * 1.85,
            size * 1.06,
            size * 1.38,
            0,
            0,
            tau,
          )
          c.fill()
        }
        const midWin = a + 0.18
        if (light.dark > 0.08 && midWin >= u && midWin <= v) {
          const [cx, cy, ch] = at(midWin)
          glow(c, cx, cy - 0.56 * ch, ch * 0.3, '#ffb344', 0.22 * light.dark)
        }
      }
      // Subtle atmospheric distance mist on the far S-bend.
      const farHaze = ramp(mid, stops[9], end) * 0.34
      if (farHaze > 0.01) {
        c.globalAlpha *= farHaze
        band(u, v, 0.01, 1, hazeTint)
      }
      c.restore()
    }
    // Only the last carriage has a lit rear. It turns with the track
    // instead of stamping an end cap on every connection.
    if (n === 6 && tail > 0 && tail < end) {
      const exitFade = ramp(end - tail, 0.12, 2.75)
      if (exitFade <= 0.01) continue
      const [x, y, h] = at(tail)
      const [ax, ay] = at(Math.max(0, tail - 0.14))
      const [bx, by] = at(Math.min(end, tail + 0.14))
      const yaw = (bx - ax) / (Math.hypot(bx - ax, by - ay) || 1)
      const width = 0.78 - 0.24 * Math.abs(yaw)
      const offset = -width * (0.5 + 0.485 * yaw)
      c.save()
      if (exitFade < 0.999) c.globalAlpha *= exitFade
      // Twin red taillight reflection trailing behind the cab on glossy rails.
      const railVis = ramp(yaw, 0.2, 0.65)
      if (light.dark > 0.1 && railVis > 0.01 && tail > 0.06 && h > 22) {
        const trailLen = Math.min(tail, 1.15)
        const steps = 6
        const railStrength = light.dark * light.wet * railVis
        for (const railSide of [0.14, 0.84]) {
          const xOff = (offset + width * railSide) * 0.95
          c.beginPath()
          for (let k = 0; k <= steps; k++) {
            const d = tail - (trailLen * k) / steps
            const [rx, ry, rh] = at(d)
            const px = rx + xOff * rh
            const py = ry + (0.01 + 0.045 * yaw * xOff) * rh
            if (k === 0) c.moveTo(px, py)
            else c.lineTo(px, py)
          }
          const [tx, ty, th] = at(tail - trailLen)
          const rg = c.createLinearGradient(
            x + xOff * h,
            y,
            tx + xOff * th,
            ty,
          )
          const ra = (0.44 * railStrength).toFixed(3)
          rg.addColorStop(0, `rgba(255,60,28,${ra})`)
          rg.addColorStop(
            0.55,
            `rgba(255,44,18,${(0.18 * railStrength).toFixed(3)})`,
          )
          rg.addColorStop(1, 'rgba(255,44,18,0)')
          c.strokeStyle = rg
          c.lineWidth = Math.max(1.2, h * 0.062)
          c.lineCap = 'round'
          c.stroke()
        }
      }
      c.translate(x, y)
      c.scale(h, h)
      // Subtle cross-tie perspective skew keeps the x=0 side seam flush.
      c.transform(1, 0.045 * yaw, 0, 1, 0, 0)
      c.translate(offset, 0)
      // Grounded undercarriage contact shadow beneath the rear cab.
      c.fillStyle = 'rgba(2,8,18,0.62)'
      c.beginPath()
      c.ellipse(width * 0.5, 0.025, width * 0.56, 0.055, 0, 0, tau)
      c.fill()
      c.fillStyle = '#060d19'
      c.fillRect(width * 0.14, -0.04, width * 0.72, 0.06)
      const panel = c.createLinearGradient(0, -1, 0, 0)
      panel.addColorStop(0, roofTint)
      panel.addColorStop(0.13, upperBody)
      panel.addColorStop(0.64, midBody)
      panel.addColorStop(0.74, beltTone)
      panel.addColorStop(1, '#091222')
      c.fillStyle = panel
      c.beginPath()
      c.roundRect(0, -1, width, 1, [0.068, 0.068, 0.055, 0.055])
      c.fill()
      c.strokeStyle = '#071225'
      c.lineWidth = 0.014
      c.stroke()
      // Match roof highlight & orange belt height with the side carriage.
      line(c, 0.05, -0.986, width - 0.05, -0.986, roofTint, 0.016)
      c.fillStyle = '#08101f'
      c.beginPath()
      c.roundRect(0.035, -0.91, width - 0.07, 0.55, 0.055)
      c.fill()
      c.fillStyle = mix3([58, 86, 118], [46, 62, 86], [34, 48, 70], light)
      c.fillRect(0.06, -0.785, width - 0.12, 0.34)
      line(c, width / 2, -0.795, width / 2, -0.44, '#0a1423', 0.02)
      line(c, 0.03, -0.26, width - 0.03, -0.26, stripeTone, 0.024)
      c.fillStyle = mix3([194, 212, 224], [255, 207, 124], [255, 204, 118], light)
      c.fillRect(width * 0.29, -0.875, width * 0.42, 0.044)
      const tailGlow = 0.36 + 0.58 * light.dark
      for (const dx of [0.09, width - 0.09]) {
        glow(c, dx, -0.295, 0.12 + 0.05 * light.dark, '#ff3614', tailGlow)
        c.fillStyle = light.dark > 0.2 ? '#ffdd97' : '#ff684a'
        c.fillRect(dx - 0.032, -0.307, 0.064, 0.022)
      }
      c.restore()
    }
  }
}
// Draw a small three-quarter view in road space. Each lane below has its own
// vanishing ray. A vehicle moving into the city shows its rear on the right.
function vehicle(c: C, away: boolean, paint: string, light: Light) {
  const lamp = away ? '#ff3f23' : '#ffeac1'
  const highlight = away ? '#ffb475' : '#ffffea'
  const roofGlow = mix3([232, 244, 255], [248, 208, 166], [166, 186, 212], light)
  const trimGlow = mix3([216, 234, 252], [248, 206, 158], [164, 186, 212], light)
  const glassTone = mix3([52, 82, 114], [38, 36, 58], [11, 24, 44], light)
  const lowerTone = mix3([62, 74, 92], [44, 52, 68], [32, 42, 60], light)
  const shell = c.createLinearGradient(0, -39, 0, 0)
  shell.addColorStop(0, roofGlow)
  shell.addColorStop(0.21, paint)
  shell.addColorStop(0.52, paint)
  shell.addColorStop(0.62, lowerTone)
  shell.addColorStop(0.76, '#1f293c')
  shell.addColorStop(1, '#08101e')
  // Soft inverted wet-asphalt body reflection beneath the car.
  const bodyRef = c.createLinearGradient(0, -2, 0, 22)
  bodyRef.addColorStop(0, `rgba(4,12,26,${(0.32 * light.wet).toFixed(3)})`)
  bodyRef.addColorStop(1, 'rgba(4,12,26,0)')
  c.fillStyle = bodyRef
  c.beginPath()
  c.ellipse(0, 6, 40, 11, 0.16, 0, tau)
  c.fill()
  // Soft vertical wet-asphalt lamp reflections aligned with the painted road.
  const refAlpha = light.dark * light.wet
  if (refAlpha > 0.06) {
    const streakLen = 28 + 38 * light.wet
    for (const x of [3, 32]) {
      const topY = -1
      const rg = c.createLinearGradient(x, topY, x, topY + streakLen)
      const outerA = clamp((away ? 0.56 : 0.62) * refAlpha)
      const midA = clamp((away ? 0.24 : 0.28) * refAlpha)
      const rgb = away ? '255,58,30' : '255,236,192'
      rg.addColorStop(0, `rgba(${rgb},${outerA.toFixed(3)})`)
      rg.addColorStop(0.35, `rgba(${rgb},${midA.toFixed(3)})`)
      rg.addColorStop(1, `rgba(${rgb},0)`)
      c.fillStyle = rg
      c.beginPath()
      c.ellipse(x, topY + streakLen * 0.48, 5.2, streakLen * 0.52, 0, 0, tau)
      c.fill()
      const cg = c.createLinearGradient(x, topY, x, topY + streakLen * 0.55)
      cg.addColorStop(
        0,
        `rgba(${away ? '255,186,120' : '255,252,232'},${(0.55 * refAlpha).toFixed(3)})`,
      )
      cg.addColorStop(1, `rgba(${rgb},0)`)
      c.fillStyle = cg
      c.fillRect(x - 1.2, topY, 2.4, streakLen * 0.55)
    }
    // Subtle forward headlight road wash for oncoming cars at dusk/night/dawn.
    if (!away) {
      c.save()
      c.translate(30, 8)
      c.scale(1.9, 0.55)
      glow(c, 0, 0, 26, '#ffe7b8', 0.22 * light.dark * (0.65 + 0.35 * light.wet))
      c.restore()
    }
  }
  // Layered contact shadow firmly grounding the chassis & wheels.
  c.fillStyle = `rgba(3,10,22,${(0.42 + 0.16 * light.day).toFixed(3)})`
  c.beginPath()
  c.ellipse(-1, -4, 44, 7.5, 0.21, 0, tau)
  c.fill()
  c.fillStyle = 'rgba(2,6,14,0.82)'
  for (const [tx, ty] of [
    [-30, -8],
    [1, 1.5],
    [32, 2.5],
  ]) {
    c.beginPath()
    c.ellipse(tx, ty, 8.5, 2.8, 0.16, 0, tau)
    c.fill()
  }
  for (const [x, y] of [
    [-30, -14],
    [1, -4.5],
    [32, -3.5],
  ]) {
    c.fillStyle = '#050918'
    c.beginPath()
    c.ellipse(x, y, 5.4, 7.4, 0, 0, tau)
    c.fill()
    c.fillStyle = mix3([104, 118, 136], [88, 98, 114], [74, 86, 104], light)
    c.beginPath()
    c.ellipse(x, y, 2.6, 4.1, 0, 0, tau)
    c.fill()
  }
  c.fillStyle = shell
  c.beginPath()
  c.moveTo(-42, -19)
  c.quadraticCurveTo(-43, -28, -34, -29)
  c.lineTo(-27, -37)
  c.quadraticCurveTo(-23, -41, 2, -38)
  if (away) {
    c.quadraticCurveTo(13, -37, 25, -26)
    c.lineTo(37, -23)
    c.quadraticCurveTo(42, -21, 41, -6)
  } else {
    c.quadraticCurveTo(10, -37, 22, -26)
    c.lineTo(36, -21)
    c.quadraticCurveTo(42, -20, 41, -6)
  }
  c.lineTo(37, -2)
  c.lineTo(5, -2)
  c.lineTo(-42, -16)
  c.closePath()
  c.fill()
  c.fillStyle = glassTone
  c.beginPath()
  c.moveTo(-30, -29)
  c.lineTo(-25, -36)
  c.lineTo(-15, -34)
  c.lineTo(-5, -24)
  c.closePath()
  c.fill()
  c.beginPath()
  c.moveTo(-10, -34)
  c.lineTo(4, -34)
  c.lineTo(19, -25)
  c.lineTo(0, -24)
  c.closePath()
  c.fill()
  line(c, -22, -38, 2, -36, roofGlow, 1.45)
  line(c, -41, -24, 0, -15, trimGlow, 1.15)
  line(c, 0, -15, 38, -17, trimGlow, 1.05)
  if (away) {
    line(c, 6, -13.5, 29, -14, 'rgba(130,22,18,0.75)', 2.4)
    line(c, 13, -8, 22, -8, '#cfd8e4', 2.2)
  } else {
    line(c, 11, -10, 24, -10, '#071222', 4)
    line(c, 14, -7, 21, -7, '#c2cddd', 2)
  }
  const lampAlpha = (away ? 0.16 : 0.1) + 0.65 * light.dark
  const lampRad = 8 + 12 * light.dark
  for (const x of [3, 32]) {
    if (lampAlpha > 0.12) glow(c, x, -13, lampRad, lamp, lampAlpha)
    line(c, x - 5, -13, x + 5, -14, lamp, away ? 4.4 : 4.2)
    line(
      c,
      x - 4,
      -13,
      x + 4,
      -14,
      highlight,
      1.1 + 0.7 * light.dark,
    )
  }
}
const paints = [
  '#314661',
  '#9aaac3',
  '#3a465b',
  '#793a36',
  '#2b3142',
  '#d4d1c9',
]

type CarRenderer = (c: C, away: boolean, colour: number, x: number) => void

// During painting the weather is fixed, so cache the chassis and wet-road
// reflections. Only the colour caught on each roof changes with the sky.
export function createNightTraffic(light: Light) {
  const sprites = Array.from({ length: paints.length * 2 }, (_, i) => {
    const sprite = document.createElement('canvas')
    sprite.width = 168
    sprite.height = 128
    const c = sprite.getContext('2d')!
    c.translate(60, 51)
    const away = i >= paints.length
    vehicle(c, away, paints[i % paints.length], light)
    // Preserve the twin lamps when the sprite is tiny near the vanishing point.
    c.globalCompositeOperation = 'lighter'
    for (const x of [3, 32]) {
      glow(c, x, -13, 14, away ? '#ff2610' : '#ffd598', 0.82)
      line(c, x - 5, -13, x + 5, -14, away ? '#ff6440' : '#fffbe2', 4)
      c.fillStyle = away ? 'rgba(255,55,22,0.42)' : 'rgba(255,224,160,0.36)'
      c.fillRect(x - 2, 3, 4, 19)
    }
    return sprite
  })
  return (ctx: C, time: number, sample: (x: number) => string | null) => {
    traffic(ctx, time, light, (c, away, colour, x) => {
      c.drawImage(sprites[colour + (away ? paints.length : 0)], -60, -51)
      const tint = sample(x)
      if (!tint) return
      c.globalCompositeOperation = 'screen'
      c.globalAlpha *= 0.85
      line(c, -24, -38, 3, -36, tint, 3)
      line(c, 4, -35, 19, -25, tint, 2.5)
      line(c, -39, -24, 0, -15, tint, 1.8)
      c.globalAlpha *= 0.4
      c.fillStyle = tint
      c.beginPath()
      c.moveTo(-25, -36)
      c.lineTo(4, -34)
      c.lineTo(19, -25)
      c.lineTo(-31, -29)
      c.fill()
    })
  }
}

function traffic(c: C, seconds: number, light: Light, drawCar?: CarRenderer) {
  c.save()
  // The palms and street lamps in the painting are in front of the road.
  c.beginPath()
  c.moveTo(835, 633)
  c.lineTo(1672, 866)
  c.lineTo(1672, 941)
  c.lineTo(1265, 941)
  c.lineTo(1080, 806)
  c.lineTo(972, 743)
  c.closePath()
  c.rect(1511, 714, 10, 187)
  c.rect(1508, 901, 17, 40)
  c.rect(987, 660, 5, 132)
  c.rect(933, 650, 3, 75)
  c.clip('evenodd')
  // Subtle wet-asphalt lamp shimmer & rain splash ripples on the boulevard.
  if (light.dark > 0.14) {
    c.save()
    c.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 24; i++) {
      const [rx, ry, rz, rd] = noise[i + 420]
      const depth = 0.18 + ry * 0.8
      const d = depth * depth
      const slope = 1.65 + rx * 2.25
      const sx = 839 + d * 350 * slope
      const sy = 635 + d * 350
      if (sx > 1672 || sy > 941) continue
      const pulse = reduced.matches
        ? 0.72
        : 0.45 + 0.55 * Math.sin(seconds * (1.8 + rd * 1.4) + i * 2.3)
      const alpha = (0.06 + 0.08 * light.rain) * light.dark * light.wet * pulse
      c.fillStyle = `rgba(255,196,104,${alpha.toFixed(3)})`
      const w = (7 + rz * 16) * (0.2 + d)
      c.fillRect(sx - w * 0.5, sy, w, 1.3 + d * 1.8)
    }
    c.restore()
  }
  if (light.rain > 0.02) {
    c.save()
    c.strokeStyle = `rgba(202,228,255,${(0.32 * light.rain).toFixed(3)})`
    const count = reduced.matches ? 8 : 22
    for (let i = 0; i < count; i++) {
      const [rx, ry, rz, rd] = noise[i + 510]
      const p = mod(seconds * (1.1 + rd * 0.65) + rz)
      const depth = 0.25 + ry * 0.72
      const d = depth * depth
      const sx = 839 + d * 350 * (1.7 + rx * 2.2)
      const sy = 635 + d * 350
      if (sx > 1672 || sy > 941) continue
      const r = (2 + p * 12) * (0.25 + d * 0.9)
      c.globalAlpha = (1 - p) * (1 - p) * light.rain * 0.45
      c.lineWidth = 0.7 + d * 0.7
      c.beginPath()
      c.ellipse(sx, sy, r, r * 0.26, 0, 0, tau)
      c.stroke()
    }
    c.restore()
  }
  const cars = []
  for (const [lane, slope] of [1.87, 2.38, 3.13, 3.83].entries()) {
    const away = lane >= 2
    for (let j = 0; j < 5; j++) {
      const index = lane * 5 + j
      const f = mod(
        (j + noise[index][0] * 0.32) / 5 +
          lane * 0.17 +
          seconds * (away ? -1 : 1) * (0.084 + 0.008 * lane),
      )
      const d = f * f
      cars.push({
        x: 839 + d * 350 * slope,
        y: 635 + d * 350,
        s: 0.05 + d,
        fade: ramp(f, 0.04, 0.17),
        away,
        colour: index % paints.length,
      })
    }
  }
  for (const car of cars.sort((a, b) => a.y - b.y)) {
    if (car.x > 1740 || car.fade <= 0.01) continue
    c.save()
    if (car.fade < 0.999) c.globalAlpha *= car.fade
    c.translate(car.x, car.y)
    c.scale(car.s, car.s)
    if (drawCar) drawCar(c, car.away, car.colour, car.x)
    else vehicle(c, car.away, paints[car.colour], light)
    c.restore()
  }
  c.restore()
}
function atmosphere(c: C, seconds: number, light: Light) {
  if (light.dark <= 0.1) return
  const pulse = reduced.matches ? 1 : 0.92 + 0.08 * Math.sin(seconds * 1.65)
  c.save()
  c.globalCompositeOperation = 'screen'
  // Subtle living golden aura around the Monas flame at dawn, dusk and night.
  const monasA = (0.14 + 0.12 * light.night + 0.09 * light.dusk) * pulse
  glow(c, 836, 468, 56, '#ffae3c', monasA)
  glow(c, 836, 466, 20, '#fff0ba', monasA * 0.72)
  // Delicate humid air bloom on the foreground streetlamps during night/rain.
  const lampA = (0.06 + 0.09 * light.rain) * light.dark * pulse
  glow(c, 1516, 709, 44, '#ffbe62', lampA)
  glow(c, 1198, 678, 28, '#ffbe62', lampA * 0.8)
  c.restore()
}
function birds(c: C, s: number, t: number, light: Light) {
  const vis = ramp(t, 0.02, 0.11) * (1 - ramp(t, 0.54, 0.64))
  if (vis <= 0.01) return
  const stroke = mix3([42, 66, 102], [58, 36, 56], [23, 34, 56], light)
  c.save()
  c.strokeStyle = stroke
  c.lineCap = 'round'
  for (let i = 0; i < 8; i++) {
    const [r, u, z] = noise[i + 10]
    const x = mod(0.11 + s * 0.024 + r * 0.2) * 2000 - 160,
      y = 319 + u * 83 + Math.sin(s + i) * 5
    c.save()
    c.globalAlpha *= vis * (0.45 + 0.45 * z)
    c.translate(x, y)
    c.scale(z + 0.35, z + 0.35)
    const dy = Math.sin(s * 5 + i) * 6
    c.lineWidth = 1.75
    c.beginPath()
    c.moveTo(-11, dy - 2)
    c.quadraticCurveTo(-5, -5, 0, 1)
    c.quadraticCurveTo(6, -5, 11, dy - 2)
    c.stroke()
    c.restore()
  }
  c.restore()
}
function drop(c: C, x: number, y: number, r: number) {
  c.save()
  c.translate(x, y)
  c.scale(r, r)
  const g = c.createLinearGradient(-1, 0, 1, 0)
  g.addColorStop(0, '#dfeeffca')
  g.addColorStop(0.23, '#446c9844')
  g.addColorStop(0.62, '#01132799')
  g.addColorStop(1, '#adceffc9')
  c.fillStyle = g
  c.beginPath()
  c.moveTo(0, -1.9)
  c.bezierCurveTo(0.2, -1.15, 1, -0.5, 1, 0.12)
  c.bezierCurveTo(1, 1.53, -1, 1.53, -1, 0.12)
  c.bezierCurveTo(-1, -0.5, -0.2, -1.15, 0, -1.9)
  c.fill()
  c.lineWidth = 0.06
  c.strokeStyle = '#c9e2ffab'
  c.stroke()
  glow(c, 0.17, 0.6, 0.54, '#ffbf67', 0.95)
  c.fillStyle = '#fff'
  c.beginPath()
  c.ellipse(-0.58, 0, 0.11, 0.29, 0.25, 0, tau)
  c.fill()
  c.fillStyle = 'rgba(255,244,214,0.82)'
  c.beginPath()
  c.arc(0.38, 0.72, 0.09, 0, tau)
  c.fill()
  c.restore()
}
export class Scene {
  world = document.querySelector<HTMLCanvasElement>('#world')!
  magic = document.querySelector<HTMLCanvasElement>('#magic')!
  ctx = this.world.getContext('2d')!
  overlay = this.magic.getContext('2d')!
  layers = ['day', 'dusk', 'night'].map(
    (id) => document.getElementById(id) as HTMLImageElement,
  )
  w = 0
  h = 0
  city = document.getElementById('city')!
  scenery = { left: 0, top: 0, zoom: 1 }
  sky = document.createElement('canvas')
  skyName = ''
  targets: number[][] = []
  constructor() {
    this.resize()
    window.addEventListener('resize', () => this.resize())
  }
  resize() {
    this.w = innerWidth
    this.h = innerHeight
    // One undistorted camera projection for all plates and moving objects.
    const portrait = this.w <= this.h
    const zoom = Math.max(this.w / 1672, (this.h * (portrait ? 0.69 : 1)) / 941)
    const left = (this.w - 1672 * zoom) / 2
    const top = portrait
      ? this.h * 0.55 - 455 * zoom
      : (this.h - 941 * zoom) / 2
    this.scenery = { left, top, zoom }
    for (const [key, value] of Object.entries({
      left,
      top,
      width: 1672 * zoom,
      height: 941 * zoom,
    }))
      this.city.style.setProperty('--scene-' + key, value + 'px')
    const scale = Math.min(devicePixelRatio, 1.65, 2100 / this.w)
    for (const el of [this.world, this.magic, this.sky]) {
      el.width = Math.round(this.w * scale)
      el.height = Math.round(this.h * scale)
      el.getContext('2d')!.setTransform(scale, 0, 0, scale, 0, 0)
    }
    this.skyName = ''
    this.targets = []
  }
  arc(c: C) {
    const { w, h } = this,
      narrow = w <= h
    const radius = narrow ? w * 0.48 : Math.min(w * 0.365, h * 0.585)
    c.save()
    c.translate(w * 0.5, radius + h * (narrow ? 0.105 : 0.025))
    if (!narrow) c.scale(1.15, 1)
    const end = narrow ? 1.54 : 1.13
    for (const [diff, lw] of [
      [0, 1.6],
      [5, 0.7],
    ]) {
      c.strokeStyle = '#ffd799'
      c.lineWidth = lw
      c.beginPath()
      c.arc(0, 0, radius - diff, -Math.PI / 2 - end, -Math.PI / 2 + end)
      c.stroke()
    }
    for (let i = -12; i <= 12; i++) {
      const a = (i * end) / 12,
        major = i % 4 === 0
      c.save()
      c.rotate(a)
      const size = radius * (major ? 0.092 : 0.028)
      line(c, 0, -radius + 6, 0, -radius + size + 5, '#f8bc68', major ? 3 : 1)
      if (major) line(c, 1, -radius + 6, 1, -radius + size + 4, '#fff5ca', 1)
      c.restore()
    }
    c.restore()
  }
  frame(world: World, theme?: Theme) {
    const { w, h, ctx: c, overlay: m } = this
    const { t, phase, elapsed } = world,
      s = world.motion
    const intro = phase === 'intro' || phase === 'choose',
      release = phase === 'released'
    const still = phase === 'held' || world.paused
    const fade = release ? ramp(elapsed, 0.15, 2.15) : 0
    const opacity = [
      ramp(t, 0.01, 0.24),
      ramp(t, 0.41, 0.64),
      ramp(t, 0.64, 0.82),
    ]
    if (theme && release) {
      if (theme.sky === 'dusk') opacity[2] = 1 - fade
      if (theme.sky === 'dawn')
        for (let i = 0; i < 3; i++) opacity[i] *= 1 - fade
    }
    this.layers.forEach((el, i) => {
      const v = opacity[i].toFixed(3)
      if (el.style.opacity !== v) el.style.opacity = v
    })
    const rain = ramp(t, 0.7, 0.85) * (1 - ramp(elapsed, 0, 0.85))
    const light = lightFrom(opacity, rain)
    c.clearRect(0, 0, w, h)
    m.clearRect(0, 0, w, h)
    const mobile = w <= h,
      { left, top, zoom } = this.scenery
    c.save()
    if (mobile) {
      const tone = skyColor(opacity)
      if (this.city.style.getPropertyValue('--sky') !== tone)
        this.city.style.setProperty('--sky', tone)
      c.beginPath()
      c.rect(0, 0, w, top + 941 * zoom)
      c.clip()
    }
    c.translate(left, top)
    c.scale(zoom, zoom)
    if (readyBackdrop('dawn')) {
      atmosphere(c, s, light)
      traffic(c, s, light)
      rail(c, s, light)
      if (!intro && t < 0.64) birds(c, s, t, light)
    }
    c.restore()
    if (theme && release) {
      if (this.skyName !== theme.name) {
        const sc = this.sky.getContext('2d')!
        sc.clearRect(0, 0, w, h)
        skyArt(sc, w, h, theme)
        this.skyName = theme.name
      }
      c.globalAlpha = fade
      c.drawImage(this.sky, 0, 0, w, h)
      c.globalAlpha = 1
    }
    if (phase === 'intro') this.arc(m)
    if (rain) {
      c.globalAlpha = rain
      const total = reduced.matches ? 100 : 720
      const split = Math.floor(total * 0.72)
      c.beginPath()
      for (const [x, y, z] of noise.slice(0, split)) {
        const dx = mod(x - s * 0.082) * w,
          dy = mod(y + s * (0.4 + z * 0.38)) * h
        c.moveTo(dx, dy)
        c.lineTo(dx + z * 2.4, dy - z * (still ? 2.6 : 15))
      }
      c.lineWidth = 0.7
      c.strokeStyle = '#a8cdf258'
      c.stroke()
      c.beginPath()
      for (const [x, y, z] of noise.slice(split, total)) {
        const dx = mod(x - s * 0.1) * w,
          dy = mod(y + s * (0.5 + z * 0.5)) * h
        c.moveTo(dx, dy)
        c.lineTo(dx + z * 3.4, dy - z * (still ? 3.2 : 23))
      }
      c.lineWidth = 1.05
      c.strokeStyle = '#dceeff78'
      c.stroke()
      for (const [x, y, z] of noise.slice(0, 33)) {
        const left = mod(x - s * 0.018)
        if (left > 0.33 && left < 0.67) continue
        drop(
          c,
          w * left,
          h * mod(y + s * (0.18 + z * 0.12)),
          (mobile ? 3 : 4) + z * (still ? 10 : 6),
        )
      }
      c.globalAlpha = 1
    }
    if (intro || release || (t > 0.45 && t < 0.75)) {
      const color = theme?.foil ?? '#ffcd72'
      m.save()
      m.globalCompositeOperation = 'lighter'
      for (const [x, y, z, d] of noise.slice(0, release ? 185 : 74)) {
        const X = mod(x + Math.sin(d * 15 + s * 0.5) * 0.035),
          Y = mod(y - s * (0.02 + d * 0.033))
        if (!release && Y < 0.42 && X > 0.24 && X < 0.76) continue
        m.globalAlpha =
          (0.54 + 0.42 * Math.sin(d * 42 + s * 2)) *
          (intro || release ? 1 : Math.sin((Math.PI * (t - 0.45)) / 0.3))
        const r = 0.5 + 2.2 * z * z
        glow(m, w * X, h * Y, r * 4, '#ff982c', 0.48)
        star(m, w * X, h * Y, r * 1.7, color)
      }
      m.restore()
    }
    if (release) {
      // Lift the suspended rain back into light at the same coordinates.
      const p = ramp(elapsed, 0, 1.65)
      if (!reduced.matches && p < 1) {
        const v = 1 - (1 - p) ** 2
        m.save()
        m.globalAlpha = 1 - p
        for (const [x, y, z] of noise.slice(0, 33)) {
          const u = mod(x - (s - elapsed) * 0.018)
          if (u > 0.33 && u < 0.67) continue
          const X = w * (u * (1 - v) + (0.5 + (z - 0.5) * 0.24) * v)
          const Y =
            h *
            (mod(y + (s - elapsed) * (0.18 + z * 0.12)) * (1 - v) + 0.21 * v)
          glow(m, X, Y, 22, '#ffbc50')
          star(m, X, Y, 10, theme!.foil)
        }
        const size = Math.min(w * 0.34, h * 0.22)
        for (let i = 0; i < 12; i++) {
          const a = (i * tau) / 12 + v * 0.22
          m.save()
          m.translate(w * 0.5, h * 0.24)
          m.rotate(a)
          const radius = size * (1 + v * (1 + (i % 3) * 0.12))
          line(m, 0, -radius, 0, -radius + size * 0.16, theme!.foil, 3)
          m.restore()
        }
        m.restore()
      }
      this.fireflies(m, elapsed, theme!.foil)
    }
  }
  fireflies(c: C, elapsed: number, color: string) {
    const { w, h } = this
    // A few winged sparks emerge from the foreground drops.
    for (const [x, y, z] of noise.slice(0, 10)) {
      const p = mod(elapsed * 0.08 + z)
      const X =
        (x > 0.5 ? 0.82 : 0.18) * w + Math.sin(p * tau + x * 7) * w * 0.12
      const Y = h * (0.76 - 0.7 * p)
      const k = Math.min(w, h) * 0.008 * (0.6 + y)
      c.save()
      c.translate(X, Y)
      c.rotate(x > 0.5 ? 0.58 : -0.58)
      c.scale(k, k)
      c.globalAlpha = Math.sin(Math.PI * p)
      glow(c, 0, 0, 2.8, color, 0.75)
      c.fillStyle = color
      c.beginPath()
      c.ellipse(0, 0, 0.5, 0.73, 0, 0, tau)
      c.fill()
      c.strokeStyle = color
      c.lineWidth = 0.08
      c.fillStyle = color + '28'
      for (const direction of [-1, 1]) {
        const flap = direction * (0.4 + 0.25 * Math.sin(elapsed * 19 + x * 8))
        c.beginPath()
        c.ellipse(flap * 1.3, -1.3, 0.44, 1.54, flap, 0, tau)
        c.fill()
        c.stroke()
      }
      c.restore()
    }
    if (!this.targets.length) {
      const mask = document.createElement('canvas')
      mask.width = 500
      mask.height = 200
      const g = mask.getContext('2d')!
      g.font = 'italic 200px "Times New Roman", serif'
      g.letterSpacing = '-7px'
      g.textAlign = 'center'
      g.fillText('2027', 250, 166)
      const data = g.getImageData(0, 0, 500, 200).data
      for (let i = 0; i < data.length; i += 4)
        if (data[i + 3] > 128)
          this.targets.push([((i / 4) % 500) - 250, Math.floor(i / 2000) - 100])
    }
    if (!this.targets.length) return
    const box = document.getElementById('year')!.getBoundingClientRect(),
      u =
        parseFloat(
          getComputedStyle(document.getElementById('year')!).fontSize,
        ) / 200
    c.save()
    c.fillStyle = color
    for (const [x, y, z, d] of noise) {
      const [dx, dy] = this.targets[Math.floor(z * this.targets.length)]
      const p = reduced.matches
        ? 1
        : 1 - (1 - ramp(elapsed, d * 0.4, 1.7 + d * 0.8)) ** 3
      const X =
        x * w * (1 - p) +
        (w / 2 + dx * u) * p +
        Math.sin(p * tau + z * 13) * w * 0.07 * (1 - p)
      const Y =
        (0.3 + y * 0.7) * h * (1 - p) + (box.y + box.height / 2 + dy * u) * p
      const r = 0.46 + d * 1.12
      c.globalAlpha = 0.6 + 0.38 * Math.sin(x * 72 + elapsed * 4)
      if (d > 0.87) glow(c, X, Y, r * 3, color, 0.46)
      c.fillRect(X, Y, r, r)
    }
    c.restore()
  }
}
