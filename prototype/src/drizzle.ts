interface DrizzleDrop {
  readonly id: number
  readonly x0: number
  readonly y0: number
  readonly len: number
  readonly speed: number
  readonly slant: number
  readonly threshold: number
  readonly warm: boolean
}

interface LayerSpec {
  readonly count: number
  readonly baseSpeed: number
  readonly baseLen: number
  readonly width: number
  readonly peripheryBias: number
  readonly centerFloor: number
  readonly coolAlpha: number
  readonly warmAlpha: number
  readonly warmOnlyBelow: boolean
}

const WIND_SLANT = 0.26
const PAD_Y = 64

const LAYER_SPECS: readonly LayerSpec[] = [
  // Far: fine subtle dark-sky drizzle for atmospheric depth
  {
    count: 84,
    baseSpeed: 0.42,
    baseLen: 16,
    width: 0.72,
    peripheryBias: 0.52,
    centerFloor: 0.3,
    coolAlpha: 0.17,
    warmAlpha: 0.14,
    warmOnlyBelow: true,
  },
  // Mid: light-catching drizzle around periphery and skyline lights
  {
    count: 84,
    baseSpeed: 0.68,
    baseLen: 28,
    width: 0.96,
    peripheryBias: 0.72,
    centerFloor: 0.14,
    coolAlpha: 0.22,
    warmAlpha: 0.25,
    warmOnlyBelow: true,
  },
  // Near: peripheral & city-light parallax accents, leaving central sky clean
  {
    count: 52,
    baseSpeed: 1.02,
    baseLen: 44,
    width: 1.24,
    peripheryBias: 0.88,
    centerFloor: 0.0,
    coolAlpha: 0.24,
    warmAlpha: 0.3,
    warmOnlyBelow: true,
  },
]

function clamp(v: number, lo: number, hi: number): number {
  return v <= lo ? lo : v >= hi ? hi : v
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

function posMod(a: number, m: number): number {
  return ((a % m) + m) % m
}

function hash1(n: number): number {
  let x = Math.imul(n | 0, 374761393) + 668265263
  x = Math.imul(x ^ (x >>> 13), 1274126177) >>> 0
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295
}

function createPrng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function biasedX(rand: () => number, peripheryBias: number): number {
  const r = rand()
  if (rand() < peripheryBias) {
    // Concentrate gracefully toward left and right thirds while remaining smooth
    const side = r < 0.5 ? 0 : 1
    const u = Math.pow(rand(), 1.45) * 0.38
    return side === 0 ? u : 1 - u
  }
  return r
}

function buildLayers() {
  const rand = createPrng(31047)
  let nextId = 1

  return LAYER_SPECS.map((spec, l) => {
    const drops: DrizzleDrop[] = []
    for (let i = 0; i < spec.count; i++) {
      drops.push({
        id: nextId++,
        x0: biasedX(rand, spec.peripheryBias),
        y0: rand(),
        len: 0.78 + rand() * 0.44,
        speed: 0.86 + rand() * 0.28,
        slant: 0.9 + rand() * 0.2,
        threshold: rand() * 0.86,
        warm: rand() < (l === 0 ? 0.36 : 0.46),
      })
    }
    // Sort by rain threshold so light rain can early-exit cleanly
    drops.sort((a, b) => a.threshold - b.threshold)
    // Select every other drop before splitting by colour so adapting quality
    // keeps exactly the same streaks, in the same threshold order.
    const lite = drops.filter((_, i) => i % 2 === 0)
    return {
      warm: drops.filter(d => d.warm),
      cool: drops.filter(d => !d.warm),
      liteWarm: l === 0 ? [] : lite.filter(d => d.warm),
      liteCool: l === 2 ? [] : lite.filter(d => !d.warm),
    }
  })
}

const LAYERS = buildLayers()

function centerClearWeight(u: number, v: number): number {
  const dx = (u - 0.5) / 0.26
  const dy = (v - 0.3) / 0.25
  return smoothstep(0.62, 1.24, Math.hypot(dx, dy))
}

function cityLightWeight(u: number, v: number): number {
  const lowerBand = smoothstep(0.46, 0.68, v)
  const sideTowers =
    smoothstep(0.2, 0.42, v) * smoothstep(0.22, 0.36, Math.abs(u - 0.5))
  const monasHalo =
    smoothstep(0.4, 0.56, v) *
    (1 - smoothstep(0.68, 0.8, v)) *
    (1 - smoothstep(0.06, 0.22, Math.abs(u - 0.5)))
  return Math.max(lowerBand, sideTowers, monasHalo * 0.75)
}

function strokePass(
  c: CanvasRenderingContext2D,
  drops: readonly DrizzleDrop[],
  spec: LayerSpec,
  width: number,
  height: number,
  seconds: number,
  rain: number,
  wind: number,
  warmPass: boolean,
  scale: number,
  alpha: number,
): void {
  if (alpha <= 0.005 || !drops.length || drops[0].threshold >= rain) return

  const spanX = width + 80
  const spanY = height + PAD_Y * 2
  const driftX = wind * WIND_SLANT * height
  const baseLen = spec.baseLen * scale

  c.lineWidth = spec.width * scale
  c.strokeStyle = warmPass
    ? `rgba(255, 218, 158, ${alpha.toFixed(3)})`
    : `rgba(202, 226, 255, ${alpha.toFixed(3)})`
  c.beginPath()

  let segments = 0
  for (let i = 0; i < drops.length; i++) {
    const d = drops[i]
    if (d.threshold >= rain) break

    const rainFade = smoothstep(d.threshold, d.threshold + 0.16, rain)
    const age = seconds * spec.baseSpeed * d.speed + d.y0
    const cycle = Math.floor(age)
    const fracY = age - cycle

    // Slight per-cycle horizontal jitter keeps periphery natural without wind-whip on wind changes
    const jitter = (hash1(cycle * 31 + d.id) - 0.5) * 0.12
    const x =
      posMod((d.x0 + jitter) * spanX + (fracY - 0.5) * driftX, spanX) - 40

    const y = -PAD_Y + fracY * spanY
    const u = x / width
    const v = y / height

    const clear = centerClearWeight(u, v)
    let weight = spec.centerFloor + (1 - spec.centerFloor) * clear
    if (warmPass && spec.warmOnlyBelow) {
      weight *= cityLightWeight(u, v)
    }
    // Gentle fade at top and bottom viewport edges
    const edgeFade =
      smoothstep(-0.04, 0.08, v) * (1 - smoothstep(0.92, 1.04, v))
    const len = baseLen * d.len * rainFade * weight * edgeFade
    if (len < 2.2) continue

    const dx = wind * WIND_SLANT * d.slant * len
    c.moveTo(x - dx * 0.5, y - len * 0.5)
    c.lineTo(x + dx * 0.5, y + len * 0.5)
    segments++
  }

  if (segments > 0) c.stroke()
}

export function drawDrizzle(
  c: CanvasRenderingContext2D,
  width: number,
  height: number,
  seconds: number,
  rain: number,
  wind: number,
  lite: boolean,
): void {
  if (!Number.isFinite(seconds) || width <= 0 || height <= 0) return
  const r = clamp(Number.isFinite(rain) ? rain : 0, 0, 1)
  if (r <= 0.004) return
  const w = clamp(Number.isFinite(wind) ? wind : 0, -1, 1)

  const scale = clamp(height / 900, 0.78, 1.25)
  const rainAlpha = smoothstep(0, 0.35, r) * (0.48 + 0.52 * r)

  c.save()
  c.globalCompositeOperation = 'lighter'
  c.lineCap = 'butt'

  for (let l = 0; l < LAYERS.length; l++) {
    const spec = LAYER_SPECS[l]
    const drops = LAYERS[l]
    strokePass(
      c,
      lite ? drops.liteWarm : drops.warm,
      spec,
      width,
      height,
      seconds,
      r,
      w,
      true,
      scale,
      spec.warmAlpha * rainAlpha,
    )
    strokePass(
      c,
      lite ? drops.liteCool : drops.cool,
      spec,
      width,
      height,
      seconds,
      r,
      w,
      false,
      scale,
      spec.coolAlpha * rainAlpha,
    )
  }

  c.restore()
}
