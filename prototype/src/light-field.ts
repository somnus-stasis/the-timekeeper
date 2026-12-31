import type { Ink, LitStroke, Point } from './contract'
import { sampleShells } from './fireworks.ts'

type StaticInk = Exclude<Ink, 'prism'>
const hues: Record<StaticInk, readonly [number, number, number]> = {
  gold: [1, 0.62, 0.13],
  rose: [1, 0.19, 0.47],
  violet: [0.53, 0.21, 1],
  blue: [0.09, 0.47, 1],
  mint: [0.09, 1, 0.65],
  silver: [0.71, 0.81, 1],
}
export const columns = 128
export type SkyLight = { x: number; ink: Ink; power: number }
const stride = 4 * columns
const maxCached = 32

function kernel(spread: number) {
  const radius = Math.ceil(spread * 3)
  const weights = new Float32Array(radius + 1)
  for (let j = 0; j <= radius; j++)
    weights[j] = Math.exp(-0.5 * (j / spread) ** 2)
  return weights
}
const narrowKernel = kernel(3.8)
const wideKernel = kernel(17)
const reflectionKernel = kernel(6)
const spillKernel = kernel(28)

function columnOf(x: number) {
  return Math.max(0, Math.min(columns - 1, Math.floor(x * columns)))
}

type StrokeCache = {
  path: readonly Point[]
  length: number
  first: Point | undefined
  last: Point | undefined
  ink: StaticInk
  energy: Float32Array
}

function bakeEnergy(path: readonly Point[], width: number, height: number) {
  const bins = new Float32Array(columns)
  if (!path.length) return bins
  const unit = width / columns
  let a = path[0]
  bins[columnOf(a.x)] += 0.55
  for (let i = 1; i < path.length; i++) {
    const p = path[i],
      dx = p.x - a.x
    const length = Math.hypot(dx * width, (p.y - a.y) * height)
    const steps = Math.max(1, Math.ceil(Math.abs(dx) * columns))
    const energy = (0.105 * Math.min(length / unit, 5 * steps)) / steps
    for (let j = 1; j <= steps; j++) {
      const t = j / steps
      bins[columnOf(a.x + dx * t)] += energy
    }
    a = p
  }
  return bins
}

function matchesEntry(
  entry: StrokeCache | undefined,
  stroke: LitStroke,
  path: readonly Point[],
): entry is StrokeCache {
  return (
    !!entry &&
    entry.path === path &&
    entry.length === path.length &&
    entry.ink === stroke.ink &&
    entry.first === path[0] &&
    entry.last === path[path.length - 1]
  )
}

// Each column collects the light above it. Two spatial scales preserve
// individual highlights on wet roads and a softer wash on distant surfaces.
export class LightField {
  readonly pixels = new Uint8Array(stride * 2)
  private sources = new Float32Array(stride)
  private staticSources = new Float32Array(stride)
  private staticEntries = new Map<LitStroke, StrokeCache>()
  private staticStrokes: LitStroke[] = []
  private prismStrokes: LitStroke[] = []
  private cachedWidth = -1
  private cachedHeight = -1

  // Screen the shell into the finished rows so dense paint cannot dilute
  // the burst and a fading shell never darkens existing highlights.
  private reflectShell = (x: number, rgb: number, power: number) => {
    const center = columnOf(x)
    const r = (rgb >> 16) / 255
    const g = ((rgb >> 8) & 255) / 255
    const b = (rgb & 255) / 255
    for (let row = 0; row < 2; row++) {
      // The broader atmospheric spill reaches the central Monas rim.
      const weights = row ? spillKernel : reflectionKernel
      const radius = weights.length - 1
      const end = Math.min(columns - 1, center + radius)
      const gain = power * (row ? 1.15 : 1.85)
      for (let i = Math.max(0, center - radius); i <= end; i++) {
        const a = weights[Math.abs(i - center)] * gain
        const k = row * stride + i * 4
        this.pixels[k] += Math.round((255 - this.pixels[k]) * r * a)
        this.pixels[k + 1] += Math.round((255 - this.pixels[k + 1]) * g * a)
        this.pixels[k + 2] += Math.round((255 - this.pixels[k + 2]) * b * a)
      }
    }
  }

  private add(x: number, ink: Ink, phase: number, amount: number) {
    const offset = columnOf(x) * 4
    if (ink === 'prism') {
      for (let c = 0; c < 3; c++) {
        this.sources[offset + c] +=
          amount * (0.53 + 0.47 * Math.cos(2 * Math.PI * (phase + c / 3)))
      }
    } else {
      const colour = hues[ink]
      this.sources[offset] += amount * colour[0]
      this.sources[offset + 1] += amount * colour[1]
      this.sources[offset + 2] += amount * colour[2]
    }
    this.sources[offset + 3] += amount
  }

  private addStroke(
    stroke: LitStroke,
    width: number,
    height: number,
    unit: number,
    phase: number,
    ink: Ink,
    tipPhase: number,
  ) {
    const path = stroke.fitted ?? stroke.samples
    if (!path.length) return tipPhase
    let a = path[0],
      arc = 0
    const offset = stroke.seed * 3.7 - phase
    this.add(a.x, stroke.ink, offset, 0.55)
    for (let i = 1; i < path.length; i++) {
      const p = path[i],
        dx = p.x - a.x
      const length = Math.hypot(dx * width, (p.y - a.y) * height)
      const steps = Math.max(1, Math.ceil(Math.abs(dx) * columns))
      const energy = (0.105 * Math.min(length / unit, 5 * steps)) / steps
      for (let j = 1; j <= steps; j++) {
        const t = j / steps
        this.add(
          a.x + dx * t,
          stroke.ink,
          offset + (arc + t * length) * 0.0022,
          energy,
        )
      }
      arc += length
      a = p
    }
    return stroke.ink === ink ? offset + arc * 0.0022 : tipPhase
  }

  private syncStatic(
    strokes: readonly LitStroke[],
    staticLimit: number,
    width: number,
    height: number,
  ) {
    const sized = width === this.cachedWidth && height === this.cachedHeight
    if (!sized) {
      this.cachedWidth = width
      this.cachedHeight = height
      this.staticEntries.clear()
      this.staticStrokes.length = 0
      this.prismStrokes.length = 0
      this.staticSources.fill(0)
    }

    let matched = sized && this.staticStrokes.length === staticLimit
    if (matched) {
      for (let i = 0; i < staticLimit; i++) {
        const s = strokes[i]
        if (this.staticStrokes[i] !== s) {
          matched = false
          break
        }
        if (s.ink === 'prism') {
          if (this.staticEntries.has(s)) {
            matched = false
            break
          }
        } else if (
          !matchesEntry(this.staticEntries.get(s), s, s.fitted ?? s.samples)
        ) {
          matched = false
          break
        }
      }
    }
    if (matched) return

    this.staticSources.fill(0)
    this.staticStrokes.length = 0
    this.prismStrokes.length = 0
    if (staticLimit === 0) {
      this.staticEntries.clear()
      return
    }

    const nextEntries = new Map<LitStroke, StrokeCache>()
    for (let i = 0; i < staticLimit; i++) {
      const s = strokes[i]
      this.staticStrokes.push(s)
      if (s.ink === 'prism') {
        this.prismStrokes.push(s)
        continue
      }
      const path = s.fitted ?? s.samples
      const cached = this.staticEntries.get(s)
      const entry: StrokeCache = matchesEntry(cached, s, path)
        ? cached
        : {
            path,
            length: path.length,
            first: path[0],
            last: path[path.length - 1],
            ink: s.ink,
            energy: bakeEnergy(path, width, height),
          }
      nextEntries.set(s, entry)
      const colour = hues[s.ink]
      const energy = entry.energy
      for (let col = 0; col < columns; col++) {
        const amount = energy[col]
        if (amount === 0) continue
        const offset = col * 4
        this.staticSources[offset] += amount * colour[0]
        this.staticSources[offset + 1] += amount * colour[1]
        this.staticSources[offset + 2] += amount * colour[2]
        this.staticSources[offset + 3] += amount
      }
    }
    this.staticEntries = nextEntries
  }

  private row(row: number, weights: Float32Array) {
    const radius = weights.length - 1
    const decay = row ? 3.8 : 1.8
    const rowOffset = row * stride
    const sources = this.sources
    const pixels = this.pixels
    for (let i = 0; i < columns; i++) {
      let r = 0,
        g = 0,
        b = 0,
        weight = 0
      const end = Math.min(columns - 1, i + radius)
      for (let j = Math.max(0, i - radius); j <= end; j++) {
        const factor = weights[Math.abs(j - i)],
          base = j * 4
        r += factor * sources[base]
        g += factor * sources[base + 1]
        b += factor * sources[base + 2]
        weight += factor * sources[base + 3]
      }
      const k = i * 4 + rowOffset
      const gain =
        weight > 0 ? (255 * (1 - Math.exp(-weight / decay))) / weight : 0
      pixels[k] = r * gain
      pixels[k + 1] = g * gain
      pixels[k + 2] = b * gain
      pixels[k + 3] = 255
    }
  }

  update(
    strokes: readonly LitStroke[],
    width: number,
    height: number,
    phase: number,
    cursor: Point | null,
    ink: Ink,
    power: number,
    burstX: number,
    burstInk: Ink,
    flash: number,
    lights: readonly SkyLight[] = [],
    releaseAge?: number,
    reduced = false,
  ) {
    // Keep the final stroke uncached because its samples can mutate while active.
    const staticLimit = Math.min(Math.max(0, strokes.length - 1), maxCached)
    this.syncStatic(strokes, staticLimit, width, height)
    this.sources.set(this.staticSources)
    const unit = width / columns
    let tipPhase = -phase
    for (const stroke of this.prismStrokes) {
      tipPhase = this.addStroke(
        stroke,
        width,
        height,
        unit,
        phase,
        ink,
        tipPhase,
      )
    }
    for (let i = staticLimit; i < strokes.length; i++) {
      tipPhase = this.addStroke(
        strokes[i],
        width,
        height,
        unit,
        phase,
        ink,
        tipPhase,
      )
    }
    for (const source of lights)
      this.add(source.x, source.ink, -phase, source.power)
    if (cursor && power > 0) {
      this.add(cursor.x, ink, tipPhase, 2.5 * power)
    }
    if (flash > 0) {
      for (let j = -8; j <= 8; j++)
        this.add(
          burstX + j * 0.035,
          burstInk,
          j * 0.08 - phase,
          flash * (1 - Math.abs(j) / 10),
        )
    }
    this.row(0, narrowKernel)
    this.row(1, wideKernel)
    if (releaseAge !== undefined)
      sampleShells(releaseAge, reduced, this.reflectShell)
  }
}
