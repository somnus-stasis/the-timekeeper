interface Rgb {
  r: number
  g: number
  b: number
}

interface CelestialPalette {
  coreRgb: Rgb
  mainRgb: Rgb
  warmRgb: Rgb
  accentRgb: Rgb
  core: string
  main: string
  warm: string
  accent: string
}

const TAU = Math.PI * 2

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function smoothstep(e0: number, e1: number, x: number): number {
  if (e0 === e1) return x < e0 ? 0 : 1
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return s - Math.floor(s)
}

function createRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function parseHex(hex: string): Rgb {
  if (typeof hex === 'string') {
    const clean = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex
    if (clean.length === 6) {
      const n = Number.parseInt(clean, 16)
      if (Number.isFinite(n)) {
        return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
      }
    }
  }
  return { r: 255, g: 196, b: 112 }
}

function rgbStr(r: number, g: number, b: number): string {
  return (
    'rgb(' +
    Math.round(clamp(r, 0, 255)) +
    ',' +
    Math.round(clamp(g, 0, 255)) +
    ',' +
    Math.round(clamp(b, 0, 255)) +
    ')'
  )
}

function rgbaStr(c: Rgb, a: number): string {
  return (
    'rgba(' +
    Math.round(clamp(c.r, 0, 255)) +
    ',' +
    Math.round(clamp(c.g, 0, 255)) +
    ',' +
    Math.round(clamp(c.b, 0, 255)) +
    ',' +
    clamp(a, 0, 1).toFixed(3) +
    ')'
  )
}

function buildPalette(hex: string): CelestialPalette {
  const { r, g, b } = parseHex(hex)
  const coreRgb: Rgb = {
    r: 255 * 0.82 + r * 0.18,
    g: 250 * 0.82 + g * 0.18,
    b: 240 * 0.82 + b * 0.18,
  }
  const mainRgb: Rgb = {
    r: r * 0.86 + 36,
    g: g * 0.86 + 34,
    b: b * 0.86 + 36,
  }
  const warmRgb: Rgb = {
    r: 255 * 0.56 + r * 0.44,
    g: 214 * 0.56 + g * 0.44,
    b: 134 * 0.56 + b * 0.44,
  }
  const accentRgb: Rgb = {
    r: 178 * 0.52 + b * 0.28 + r * 0.20,
    g: 128 * 0.52 + r * 0.22 + g * 0.26,
    b: 255 * 0.52 + g * 0.24 + b * 0.24,
  }
  return {
    coreRgb,
    mainRgb,
    warmRgb,
    accentRgb,
    // Warm incandescent star-core tinted lightly by user ink
    core: rgbStr(coreRgb.r, coreRgb.g, coreRgb.b),
    // Luminous boosted user ink
    main: rgbStr(mainRgb.r, mainRgb.g, mainRgb.b),
    // Warm champagne stardust harmony
    warm: rgbStr(warmRgb.r, warmRgb.g, warmRgb.b),
    // Celestial lilac/rose/azure complementary nebula shift
    accent: rgbStr(accentRgb.r, accentRgb.g, accentRgb.b),
  }
}

function drawSpiralRibbon(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  baseAngle: number,
  spin: number,
  rStart: number,
  rSpan: number,
  twist: number,
  halfWidth: number,
  knots: number,
): void {
  const maxHalf = Math.min(rx, ry) * 0.22
  const hwCap = halfWidth < maxHalf ? halfWidth : maxHalf
  if (hwCap <= 0.2 || rSpan <= 0.01) return

  c.beginPath()
  for (let k = 0; k <= knots; k++) {
    const u = k / knots
    const r = rStart + u * rSpan
    const ang = baseAngle + u * twist + spin
    const cosA = Math.cos(ang)
    const sinA = Math.sin(ang)
    const px = x + cosA * r * rx
    const py = y + sinA * r * ry
    const tx = (rSpan * cosA - r * twist * sinA) * rx
    const ty = (rSpan * sinA + r * twist * cosA) * ry
    const tLen = Math.hypot(tx, ty) || 1
    const nx = -ty / tLen
    const ny = tx / tLen
    const hw = hwCap * (0.45 + 0.55 * smoothstep(0, 0.14, u)) * Math.pow(1 - u, 1.1)
    const ox = px + nx * hw
    const oy = py + ny * hw
    if (k === 0) c.moveTo(ox, oy)
    else c.lineTo(ox, oy)
  }
  for (let k = knots - 1; k >= 0; k--) {
    const u = k / knots
    const r = rStart + u * rSpan
    const ang = baseAngle + u * twist + spin
    const cosA = Math.cos(ang)
    const sinA = Math.sin(ang)
    const px = x + cosA * r * rx
    const py = y + sinA * r * ry
    const tx = (rSpan * cosA - r * twist * sinA) * rx
    const ty = (rSpan * sinA + r * twist * cosA) * ry
    const tLen = Math.hypot(tx, ty) || 1
    const nx = -ty / tLen
    const ny = tx / tLen
    const hw = hwCap * (0.45 + 0.55 * smoothstep(0, 0.14, u)) * Math.pow(1 - u, 1.1)
    c.lineTo(px - nx * hw, py - ny * hw)
  }
  c.closePath()
  c.fill()
}

function drawTaperedStreak(
  c: CanvasRenderingContext2D,
  headX: number,
  headY: number,
  dx: number,
  dy: number,
  len: number,
  halfW: number,
): void {
  const nx = -dy
  const ny = dx
  const nose = Math.min(len * 0.06, halfW * 1.35)
  const s1 = len * 0.05
  const s2 = len * 0.34
  const s3 = len * 0.68
  const w2 = halfW * 0.56
  const w3 = halfW * 0.2
  const tailX = headX - dx * len
  const tailY = headY - dy * len
  c.beginPath()
  c.moveTo(headX + dx * nose, headY + dy * nose)
  c.lineTo(headX - dx * s1 + nx * halfW, headY - dy * s1 + ny * halfW)
  c.lineTo(headX - dx * s2 + nx * w2, headY - dy * s2 + ny * w2)
  c.lineTo(headX - dx * s3 + nx * w3, headY - dy * s3 + ny * w3)
  c.lineTo(tailX, tailY)
  c.lineTo(headX - dx * s3 - nx * w3, headY - dy * s3 - ny * w3)
  c.lineTo(headX - dx * s2 - nx * w2, headY - dy * s2 - ny * w2)
  c.lineTo(headX - dx * s1 - nx * halfW, headY - dy * s1 - ny * halfW)
  c.closePath()
  c.fill()
}

function drawDiamondStar(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
): void {
  const inner = r * 0.22
  c.beginPath()
  c.moveTo(x, y - r)
  c.lineTo(x + inner, y - inner)
  c.lineTo(x + r, y)
  c.lineTo(x + inner, y + inner)
  c.lineTo(x, y + r)
  c.lineTo(x - inner, y + inner)
  c.lineTo(x - r, y)
  c.lineTo(x - inner, y - inner)
  c.closePath()
  c.fill()
}

// ============================================================================
// Precomputed Deterministic Galaxy Star Table (zero per-frame allocations)
// Packed per star (6 floats): [armAngle, u, radialOffset, tangentJitter, size, colorSlot]
// ============================================================================
const GALAXY_STARS_MAX = 152
const GALAXY_STARS = new Float32Array(GALAXY_STARS_MAX * 6)
{
  const rng = createRng(902107)
  for (let i = 0; i < GALAXY_STARS_MAX; i++) {
    const off = i * 6
    const isHalo = i >= 120
    const isSpur = !isHalo && i >= 88
    const armIndex = i & 1
    const baseArmAngle = isSpur
      ? armIndex * Math.PI + Math.PI * 0.52
      : armIndex * Math.PI

    // Bias star density gently toward luminous inner-mid arms
    const uRaw = rng()
    const u = isHalo ? 0.10 + Math.sqrt(uRaw) * 0.88 : 0.06 + Math.pow(uRaw, 0.82) * 0.88
    // Gaussian-like scatter around the spiral arm ridge
    const scatter = (rng() + rng() - 1) * (isHalo ? 0.34 : isSpur ? 0.14 : 0.11) * (0.4 + 0.9 * u)
    const tangJitter = isHalo ? rng() * TAU : (rng() + rng() - 1) * (0.28 + 0.26 * u)
    const size = 0.75 + Math.pow(rng(), 2.2) * 2.15
    // 0: core cream, 1: warm champagne, 2: user ink, 3: complementary accent
    const pick = rng()
    const colorSlot = pick < 0.30 ? 0 : pick < 0.62 ? 1 : pick < 0.86 ? 2 : 3

    GALAXY_STARS[off] = baseArmAngle
    GALAXY_STARS[off + 1] = u
    GALAXY_STARS[off + 2] = scatter
    GALAXY_STARS[off + 3] = tangJitter
    GALAXY_STARS[off + 4] = size
    GALAXY_STARS[off + 5] = colorSlot
  }
}

// ============================================================================
// Precomputed Deterministic Meteor Shower Table (fades fully by 4.0s)
// Packed per meteor (8 floats): [startAt, duration, offX, offY, lenMul, angJitter, weight, seed]
// ============================================================================
const METEOR_MAX = 13
const METEORS = new Float32Array(METEOR_MAX * 8)
{
  const specs: Array<[number, number, number, number, number, number, number]> = [
    // Staggered opening volley of 4 legible streaks sweeping across upper sky together
    [0.02, 1.66, -0.05, -0.09, 1.18, 0.0, 1.0],
    [0.16, 1.6, 0.17, -0.15, 1.06, -0.035, 0.94],
    [0.32, 1.62, -0.23, -0.01, 1.1, 0.03, 0.92],
    [0.48, 1.56, 0.07, 0.05, 0.98, -0.02, 0.88],
    // Follow-ups in slots 4..5 so reduced (6) keeps full 4.0s shower pacing
    [1.56, 1.44, -0.15, -0.12, 0.96, 0.04, 0.86],
    [2.46, 1.42, 0.2, -0.06, 0.9, -0.03, 0.82],
    // Mid-shower additions for lite (8) & full
    [1.06, 1.42, 0.24, -0.1, 0.94, 0.025, 0.86],
    [2.02, 1.4, -0.28, 0.02, 0.88, -0.04, 0.82],
    // Full-quality shower enrichment (13 total)
    [0.82, 1.38, -0.08, -0.16, 0.92, -0.025, 0.84],
    [1.34, 1.36, 0.02, 0.06, 0.88, 0.035, 0.82],
    [1.82, 1.38, 0.14, -0.14, 0.9, -0.03, 0.82],
    [2.26, 1.34, -0.18, 0.04, 0.84, 0.03, 0.78],
    [2.68, 1.24, 0.04, -0.09, 0.82, -0.02, 0.76],
  ]
  const rng = createRng(4042027)
  for (let i = 0; i < METEOR_MAX; i++) {
    const off = i * 8
    const sp = specs[i]
    METEORS[off] = sp[0]
    METEORS[off + 1] = sp[1]
    METEORS[off + 2] = sp[2]
    METEORS[off + 3] = sp[3]
    METEORS[off + 4] = sp[4]
    METEORS[off + 5] = sp[5]
    METEORS[off + 6] = sp[6]
    METEORS[off + 7] = rng()
  }
}

export function drawGalaxy(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  age: number,
  color: string,
  reduced: boolean,
  lite: boolean,
): void {
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(rx) ||
    !Number.isFinite(ry) ||
    !Number.isFinite(age) ||
    rx <= 1 ||
    ry <= 1 ||
    age < 0
  ) {
    return
  }

  const baseAlpha = c.globalAlpha
  if (baseAlpha <= 0.002) return

  const pal = buildPalette(color)
  const seed = hash01(Math.round(x * 0.1) * 17.3 + Math.round(y * 0.1) * 31.7)
  const unfurl = 0.25 + 0.75 * smoothstep(0, reduced ? 0.55 : 0.36, age)
  const spin = seed * TAU + (reduced ? age * 0.022 : age * 0.24)
  const rAvg = Math.sqrt(rx * ry)
  const scale = clamp(rAvg / 108, 0.55, 1.48)
  const windTurns = 3.05

  c.save()
  try {
    c.globalCompositeOperation = 'lighter'

    // 1. Soft tilted galactic nebula disc & warm inner bulge (fits user ellipse)
    c.save()
    c.translate(x, y)
    c.scale(rx * unfurl, ry * unfurl)

    const disc = c.createRadialGradient(0, 0, 0, 0, 0, 1)
    disc.addColorStop(0, rgbaStr(pal.warmRgb, 0.74))
    disc.addColorStop(0.22, rgbaStr(pal.mainRgb, 0.46))
    disc.addColorStop(0.55, rgbaStr(pal.accentRgb, 0.18))
    disc.addColorStop(1, rgbaStr(pal.mainRgb, 0))
    c.fillStyle = disc
    c.globalAlpha = baseAlpha * 0.56
    c.fillRect(-1, -1, 2, 2)
    c.restore()

    // 2. Sculpted, tapered spiral arms boosted to read clearly against bright ink
    const armCount = lite ? 2 : 4
    const knots = lite ? 16 : 22
    const armBreath = reduced ? 1 : 0.93 + 0.07 * Math.sin(age * 1.05 + seed * TAU)

    for (let arm = 0; arm < armCount; arm++) {
      const isSpur = arm >= 2
      const baseAngle = isSpur
        ? (arm - 2) * Math.PI + Math.PI * 0.52
        : arm * Math.PI
      const maxR = (isSpur ? 0.74 : 0.91) * unfurl
      const twist = isSpur ? windTurns * 0.82 : windTurns

      // Outer nebula dust arm halo
      c.fillStyle = isSpur ? pal.accent : pal.main
      c.globalAlpha = baseAlpha * (isSpur ? 0.15 : 0.22) * armBreath
      drawSpiralRibbon(
        c,
        x,
        y,
        rx,
        ry,
        baseAngle,
        spin,
        0.05,
        maxR,
        twist,
        (isSpur ? 8.5 : 13.5) * scale,
        knots,
      )

      // Mid luminous stardust ribbon
      c.fillStyle = isSpur ? pal.main : pal.warm
      c.globalAlpha = baseAlpha * (isSpur ? 0.19 : 0.3) * armBreath
      drawSpiralRibbon(
        c,
        x,
        y,
        rx,
        ry,
        baseAngle,
        spin,
        0.045,
        maxR * 0.95,
        twist,
        (isSpur ? 4.2 : 6.8) * scale,
        knots,
      )

      // Crisp starlight spine along primary arms
      if (!isSpur) {
        c.fillStyle = pal.core
        c.globalAlpha = baseAlpha * 0.34 * armBreath
        drawSpiralRibbon(
          c,
          x,
          y,
          rx,
          ry,
          baseAngle,
          spin,
          0.04,
          maxR * 0.86,
          twist,
          2.6 * scale,
          knots,
        )
      }
    }

    // 3. Lots of fine colored stars orbiting inside the spiral ellipse (crisp un-squashed stars)
    const starCount = lite ? 96 : reduced ? 108 : GALAXY_STARS_MAX
    const twRate = reduced ? 0.25 : 2.1
    const diffRate = reduced ? 0.008 : 0.10

    for (let i = 0; i < starCount; i++) {
      const off = i * 6
      const baseArmAngle = GALAXY_STARS[off]
      const u = GALAXY_STARS[off + 1]
      const radialOff = GALAXY_STARS[off + 2]
      const tangJitter = GALAXY_STARS[off + 3]
      const size = GALAXY_STARS[off + 4]
      const colorSlot = GALAXY_STARS[off + 5]

      const rNorm = clamp(0.05 + u * 0.88 + radialOff, 0.03, 0.98) * unfurl
      // Subtle differential rotation: inner stars turn gently faster than outer rim
      const ang = baseArmAngle + u * windTurns + tangJitter + spin + 0.24 * Math.sin(age * diffRate) * (1 - u)
      const sx = x + Math.cos(ang) * rNorm * rx
      const sy = y + Math.sin(ang) * rNorm * ry

      const wave = 0.5 + 0.5 * Math.sin(age * twRate * (0.7 + (i % 5) * 0.22) + i * 2.37)
      const twinkle = reduced ? 0.78 + 0.22 * wave : 0.48 + 0.52 * wave
      const rimFade = 1 - smoothstep(0.76, 1.0, rNorm)
      const alpha = baseAlpha * twinkle * (0.42 + 0.58 * rimFade) * 0.92
      if (alpha <= 0.01) continue

      c.fillStyle =
        colorSlot < 0.5
          ? pal.core
          : colorSlot < 1.5
            ? pal.warm
            : colorSlot < 2.5
              ? pal.main
              : pal.accent
      c.globalAlpha = alpha

      const rad = size * scale * 0.78
      if (size > 2.15 && i % 2 === 0) {
        drawDiamondStar(c, sx, sy, rad * 2.1)
      } else {
        c.fillRect(sx - rad * 0.5, sy - rad * 0.5, rad, rad)
      }
    }

    // 4. Luminous incandescent galactic core & gentle diamond gleam
    const coreR = Math.max(4, Math.min(rx, ry) * 0.16) * unfurl
    const corePulse = reduced ? 1 : 0.94 + 0.06 * Math.sin(age * 1.8 + seed * 12)

    const halo = c.createRadialGradient(x, y, 0, x, y, coreR * 2.2)
    halo.addColorStop(0, pal.core)
    halo.addColorStop(0.32, rgbaStr(pal.warmRgb, 0.52))
    halo.addColorStop(1, rgbaStr(pal.warmRgb, 0))
    c.fillStyle = halo
    c.globalAlpha = baseAlpha * corePulse
    c.fillRect(x - 2.2 * coreR, y - 2.2 * coreR, 4.4 * coreR, 4.4 * coreR)
    c.fillStyle = pal.core
    drawDiamondStar(c, x, y, coreR * 1.35)
  } finally {
    c.restore()
  }
}

export function drawMeteors(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  x: number,
  y: number,
  age: number,
  color: string,
  reduced: boolean,
  lite: boolean,
): void {
  if (
    !Number.isFinite(w) ||
    !Number.isFinite(h) ||
    !Number.isFinite(age) ||
    w <= 0 ||
    h <= 0 ||
    age < 0 ||
    age >= 4
  ) {
    return
  }

  const baseAlpha = c.globalAlpha
  if (baseAlpha <= 0.002) return

  const masterFade = 1 - smoothstep(3.45, 4.0, age)
  if (masterFade <= 0.002) return

  const pal = buildPalette(color)
  const ax = clamp(Number.isFinite(x) ? x : w * 0.5, w * 0.08, w * 0.92)
  const ay = clamp(Number.isFinite(y) ? y : h * 0.24, h * 0.07, h * 0.44)
  const minDim = Math.min(w, h)
  const scale = clamp(minDim / 820, 0.72, 1.35)

  // Sweep gracefully across the upper sky toward the wider open half
  const sweepRight = ax < w * 0.52
  const baseAngle = sweepRight ? 0.42 : Math.PI - 0.42
  const meteorCount = reduced ? 6 : lite ? 8 : METEOR_MAX
  const wakeCount = reduced ? 4 : lite ? 4 : 8

  c.save()
  try {
    c.globalCompositeOperation = 'lighter'

    for (let i = 0; i < meteorCount; i++) {
      const off = i * 8
      const startAt = METEORS[off]
      const dur = METEORS[off + 1]
      const t = age - startAt
      if (t <= 0 || t >= dur) continue

      const u = t / dur
      const offX = METEORS[off + 2]
      const offY = METEORS[off + 3]
      const lenMul = METEORS[off + 4]
      const angJitter = METEORS[off + 5]
      const weight = METEORS[off + 6]
      const seed = METEORS[off + 7]

      const ang = baseAngle + angJitter
      const dx = Math.cos(ang)
      const dy = Math.sin(ang)

      const travelDist = minDim * (reduced ? 0.26 : 0.48) * lenMul
      const prog = 1 - Math.pow(1 - u, reduced ? 1.2 : 1.45)

      // Center trajectory near trigger (ax, ay) and keep shower within upper sky
      const midX = clamp(ax + offX * w * 0.78, w * 0.07, w * 0.93)
      const midY = clamp(ay + offY * h * 0.62, h * 0.06, h * 0.45)
      const startX = midX - dx * travelDist * 0.46
      const startY = midY - dy * travelDist * 0.46

      const headX = startX + dx * travelDist * prog
      const headY = startY + dy * travelDist * prog

      const tailLen =
        travelDist *
        (reduced ? 0.34 : 0.48) *
        smoothstep(0, 0.2, u) *
        (1 - 0.32 * smoothstep(0.66, 1.0, u))
      if (tailLen < 2) continue

      const fade =
        smoothstep(0, reduced ? 0.22 : 0.12, u) *
        (1 - smoothstep(0.58, 1.0, u)) *
        (0.35 + 0.65 * weight) *
        masterFade
      if (fade <= 0.01) continue

      const widthDecay = 1 - 0.25 * u
      const wakeRgb = i % 3 === 2 ? pal.accentRgb : pal.warmRgb

      // 1. Soft lingering atmospheric wake plume extending behind the streak
      const wakeLen = tailLen * 1.22
      const wakeGrad = c.createLinearGradient(
        headX,
        headY,
        headX - dx * wakeLen,
        headY - dy * wakeLen,
      )
      wakeGrad.addColorStop(0, rgbaStr(wakeRgb, 0.52))
      wakeGrad.addColorStop(0.38, rgbaStr(pal.mainRgb, 0.24))
      wakeGrad.addColorStop(1, rgbaStr(wakeRgb, 0))
      c.fillStyle = wakeGrad
      c.globalAlpha = baseAlpha * fade * 0.72
      drawTaperedStreak(
        c,
        headX,
        headY,
        dx,
        dy,
        wakeLen,
        (4.8 + 2.0 * weight) * scale * widthDecay,
      )

      // 2. Primary tapered luminous meteor streak
      const bodyGrad = c.createLinearGradient(
        headX,
        headY,
        headX - dx * tailLen,
        headY - dy * tailLen,
      )
      bodyGrad.addColorStop(0, rgbaStr(pal.coreRgb, 1))
      bodyGrad.addColorStop(0.24, rgbaStr(pal.mainRgb, 0.88))
      bodyGrad.addColorStop(0.68, rgbaStr(pal.warmRgb, 0.34))
      bodyGrad.addColorStop(1, rgbaStr(pal.warmRgb, 0))
      c.fillStyle = bodyGrad
      c.globalAlpha = baseAlpha * fade * 0.94
      drawTaperedStreak(
        c,
        headX,
        headY,
        dx,
        dy,
        tailLen,
        (2.5 + 1.05 * weight) * scale * widthDecay,
      )

      // 3. Incandescent inner leading spine
      if (!lite) {
        c.fillStyle = pal.core
        c.globalAlpha = baseAlpha * fade * 0.86
        drawTaperedStreak(
          c,
          headX,
          headY,
          dx,
          dy,
          tailLen * 0.52,
          (1.15 + 0.4 * weight) * scale * (1 - 0.22 * u),
        )
      }

      // 4. Glowing star head
      if (!lite) {
        const headR = (6.5 + 3.2 * weight) * scale * widthDecay
        const headGlow = c.createRadialGradient(headX, headY, 0, headX, headY, headR)
        headGlow.addColorStop(0, pal.core)
        headGlow.addColorStop(0.38, rgbaStr(pal.warmRgb, 0.38))
        headGlow.addColorStop(1, rgbaStr(pal.warmRgb, 0))
        c.fillStyle = headGlow
        c.globalAlpha = baseAlpha * fade * 0.65
        c.fillRect(headX - headR, headY - headR, headR * 2, headR * 2)
      }
      c.fillStyle = pal.core
      c.globalAlpha = baseAlpha * clamp(fade * 1.08, 0, 1)
      if (!lite && !reduced && weight >= 0.82 && u < 0.78) {
        drawDiamondStar(c, headX, headY, (4.8 + 2.2 * weight) * scale * (1 - 0.28 * u))
      } else {
        const hr = (2.0 + 0.8 * weight) * scale
        c.beginPath()
        c.arc(headX, headY, hr, 0, TAU)
        c.fill()
      }

      // 5. Gently shimmering stardust wake motes trailing behind the meteor
      const nx = -dy
      const ny = dx
      for (let s = 0; s < wakeCount; s++) {
        const frac = (s + 0.5) / wakeCount
        const backDist = tailLen * (0.16 + frac * 1.04)
        const sSeed = hash01(i * 41.3 + s * 19.7 + seed * 97.1)
        const lateral = (sSeed - 0.5) * (4.5 + frac * 16) * scale
        const driftDown = frac * (reduced ? 2.5 : 9) * scale * u
        const sx = headX - dx * backDist + nx * lateral
        const sy = headY - dy * backDist + ny * lateral + driftDown

        const tw = reduced
          ? 0.8
          : 0.66 + 0.34 * (0.5 + 0.5 * Math.sin(t * 3.4 + s * 2.3))
        const sAlpha = baseAlpha * fade * (1 - frac * 0.68) * tw * 0.84
        if (sAlpha <= 0.015) continue

        const sr = (0.95 + sSeed * 1.25) * scale * (1 - 0.38 * frac)
        c.fillStyle = s % 3 === 0 ? pal.core : s % 3 === 1 ? pal.warm : pal.main
        c.globalAlpha = sAlpha
        if (!lite && !reduced && s < 2 && sSeed > 0.45) {
          drawDiamondStar(c, sx, sy, sr * 2.1)
        } else {
          c.fillRect(sx - sr, sy - sr, sr * 2, sr * 2)
        }
      }
    }
  } finally {
    c.restore()
  }
}
