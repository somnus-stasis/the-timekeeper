type Phase = 'wish' | 'release'

interface PathPoint {
  stroke: number
  x: number
  y: number
  ink: string
}

interface Palette {
  core: string
  main: string
  accent: string
  mist: string
}

interface ShellSpec {
  launchAt: number
  burstAt: number
  life: number
  endAt: number
  launchX: number
  apexX: number
  apexYDesktop: number
  apexYPortrait: number
  radiusScale: number
  kind: 'champagne' | 'rose' | 'lilac' | 'gold'
  rayCount: number
  innerCount: number
  // Packed per-ray spherical direction & variance: [dx, dy, speedMul, huePick, seed]
  rays: Float32Array
}

const PALETTES: Record<string, Palette> = {
  gold: { core: '#fff9ea', main: '#ffd57e', accent: '#ff9f5a', mist: '#d78cff' },
  rose: { core: '#fff5f9', main: '#ff7db0', accent: '#ffc27e', mist: '#c880ff' },
  blue: { core: '#f2faff', main: '#5ebcff', accent: '#6ceeff', mist: '#778aff' },
  violet: { core: '#f8f2ff', main: '#c288ff', accent: '#ff80cc', mist: '#737eff' },
  mint: { core: '#f2fff9', main: '#58f5c2', accent: '#6ce0ff', mist: '#52bddc' },
  silver: { core: '#ffffff', main: '#dee8fa', accent: '#b7c8ec', mist: '#93a6cf' },
}

const PRISM_STOPS: readonly Palette[] = [
  PALETTES.gold,
  PALETTES.rose,
  PALETTES.violet,
  PALETTES.blue,
  PALETTES.mint,
]

const SHELL_COLORS: Record<
  ShellSpec['kind'],
  { core: string; trailA: string; trailB: string; inner: string; glow: string }
> = {
  champagne: {
    core: '#fffaf0',
    trailA: '#ffe0a3',
    trailB: '#f7b96b',
    inner: '#ffadc9',
    glow: '#ffcf7d',
  },
  rose: {
    core: '#fff5f9',
    trailA: '#ff82b8',
    trailB: '#ffb685',
    inner: '#ffd994',
    glow: '#ff70a8',
  },
  lilac: {
    core: '#f9f3ff',
    trailA: '#cf92ff',
    trailB: '#ff88c8',
    inner: '#ffe0a6',
    glow: '#b474ff',
  },
  gold: {
    core: '#fff9e8',
    trailA: '#ffd274',
    trailB: '#ff9666',
    inner: '#ffe9b8',
    glow: '#ffc15c',
  },
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function smoothstep(e0: number, e1: number, x: number): number {
  if (e0 === e1) return x < e0 ? 0 : 1
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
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

function resolvePalette(ink: string, idx: number, age: number, reduced: boolean): Palette {
  if (ink === 'prism') {
    const shift = reduced ? 0 : age * 0.55
    const slot = Math.floor((idx * 0.035 + shift) % PRISM_STOPS.length)
    return PRISM_STOPS[(slot + PRISM_STOPS.length) % PRISM_STOPS.length]
  }
  return PALETTES[ink] ?? PALETTES.gold
}

function drawFourPointStar(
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

type ShellCue = Omit<ShellSpec, 'endAt' | 'rayCount' | 'innerCount' | 'rays'> & {
  grand: boolean
}

const cues: readonly ShellCue[] = [
    // Opening symmetrical champagne pair
    { launchAt: 0.06, burstAt: 0.72, life: 2.35, launchX: 0.19, apexX: 0.16, apexYDesktop: 0.31, apexYPortrait: 0.21, radiusScale: 0.94, kind: 'champagne', grand: true },
    { launchAt: 0.08, burstAt: 0.74, life: 2.35, launchX: 0.81, apexX: 0.84, apexYDesktop: 0.31, apexYPortrait: 0.21, radiusScale: 0.94, kind: 'champagne', grand: true },

    // Early horizon rose & lilac accents
    { launchAt: 0.54, burstAt: 1.12, life: 1.95, launchX: 0.24, apexX: 0.22, apexYDesktop: 0.53, apexYPortrait: 0.54, radiusScale: 0.56, kind: 'rose', grand: false },
    { launchAt: 0.58, burstAt: 1.16, life: 1.95, launchX: 0.76, apexX: 0.78, apexYDesktop: 0.53, apexYPortrait: 0.54, radiusScale: 0.56, kind: 'lilac', grand: false },

    // PEAK hero grand champagne chrysanthemums (blooms 1.6..3.8s)
    { launchAt: 0.92, burstAt: 1.62, life: 2.65, launchX: 0.15, apexX: 0.135, apexYDesktop: 0.27, apexYPortrait: 0.165, radiusScale: 1.12, kind: 'champagne', grand: true },
    { launchAt: 0.94, burstAt: 1.64, life: 2.65, launchX: 0.85, apexX: 0.865, apexYDesktop: 0.27, apexYPortrait: 0.165, radiusScale: 1.12, kind: 'champagne', grand: true },

    // PEAK upper-flank rose-lilac jewels
    { launchAt: 1.55, burstAt: 2.18, life: 2.10, launchX: 0.26, apexX: 0.24, apexYDesktop: 0.21, apexYPortrait: 0.125, radiusScale: 0.68, kind: 'lilac', grand: false },
    { launchAt: 1.58, burstAt: 2.21, life: 2.10, launchX: 0.74, apexX: 0.76, apexYDesktop: 0.21, apexYPortrait: 0.125, radiusScale: 0.68, kind: 'rose', grand: false },

    // PEAK far-horizon warm gold & rose pair
    { launchAt: 2.12, burstAt: 2.68, life: 1.90, launchX: 0.09, apexX: 0.08, apexYDesktop: 0.47, apexYPortrait: 0.49, radiusScale: 0.54, kind: 'gold', grand: false },
    { launchAt: 2.16, burstAt: 2.72, life: 1.90, launchX: 0.91, apexX: 0.92, apexYDesktop: 0.47, apexYPortrait: 0.49, radiusScale: 0.54, kind: 'rose', grand: false },

    // Sustain wave 1: continuing symmetrical/staggered side chrysanthemums
    { launchAt: 3.15, burstAt: 3.82, life: 2.35, launchX: 0.18, apexX: 0.165, apexYDesktop: 0.30, apexYPortrait: 0.20, radiusScale: 0.92, kind: 'champagne', grand: true },
    { launchAt: 3.55, burstAt: 4.22, life: 2.35, launchX: 0.82, apexX: 0.835, apexYDesktop: 0.29, apexYPortrait: 0.19, radiusScale: 0.92, kind: 'lilac', grand: true },

    // Sustain wave 2: rose & gold tapering side bursts
    { launchAt: 4.72, burstAt: 5.32, life: 2.05, launchX: 0.14, apexX: 0.13, apexYDesktop: 0.43, apexYPortrait: 0.48, radiusScale: 0.66, kind: 'rose', grand: false },
    { launchAt: 5.18, burstAt: 5.78, life: 2.05, launchX: 0.86, apexX: 0.87, apexYDesktop: 0.42, apexYPortrait: 0.47, radiusScale: 0.66, kind: 'gold', grand: false },

    // Final gentle encore pair tapering toward 9s
    { launchAt: 6.32, burstAt: 6.95, life: 2.05, launchX: 0.21, apexX: 0.19, apexYDesktop: 0.33, apexYPortrait: 0.22, radiusScale: 0.72, kind: 'champagne', grand: true },
    { launchAt: 6.72, burstAt: 7.35, life: 2.00, launchX: 0.79, apexX: 0.81, apexYDesktop: 0.33, apexYPortrait: 0.22, radiusScale: 0.72, kind: 'champagne', grand: true },
  ]

function shellGlow(normT: number, reduced: boolean) {
  return reduced
    ? smoothstep(0, 0.35, normT) * (1 - smoothstep(0.45, 1, normT)) * 0.22
    : smoothstep(0, 0.05, normT) * Math.pow(1 - normT, 2.4) * 0.42
}

const glowRGB = cues.map(({ kind }) => parseInt(SHELL_COLORS[kind].glow.slice(1), 16))
export const shellsEndAt = Math.max(...cues.map(cue => cue.burstAt + cue.life))

// Sample the same halo as the canvas without creating any particle buffers.
export function sampleShells(
  age: number,
  reduced: boolean,
  emit: (x: number, rgb: number, power: number) => void,
) {
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i]
    const t = (age - cue.burstAt) / cue.life
    if (!(t > 0 && t < 1)) continue
    const power = shellGlow(t, reduced) * cue.radiusScale
    emit(cue.apexX, glowRGB[i], reduced ? power * 0.55 : power)
  }
}

function buildShells(reduced: boolean, rng: () => number): ShellSpec[] {
  const goldenAngle = Math.PI * (3 - Math.sqrt(5))

  return cues.map((d) => {
    const rayCount = d.grand ? (reduced ? 28 : 64) : reduced ? 18 : 38
    const innerCount = d.grand ? (reduced ? 10 : 22) : 0
    const total = rayCount + innerCount
    const rays = new Float32Array(total * 5)

    for (let i = 0; i < total; i++) {
      const isInner = i >= rayCount
      const k = isInner ? i - rayCount : i
      const count = isInner ? innerCount : rayCount
      // 3D Fibonacci sphere projection for authentic dense chrysanthemum silhouette
      const z = 1 - ((k + 0.5) / count) * 2
      const ringR = Math.sqrt(Math.max(0, 1 - z * z))
      const theta = goldenAngle * k + (rng() - 0.5) * 0.24
      const dx = Math.cos(theta) * ringR
      const dy = Math.sin(theta) * ringR
      const speedMul = isInner
        ? 0.36 + rng() * 0.20
        : 0.68 + 0.36 * Math.sqrt(Math.max(0.08, dx * dx + dy * dy)) * (0.86 + rng() * 0.26)

      const off = i * 5
      rays[off] = dx
      rays[off + 1] = dy
      rays[off + 2] = speedMul
      rays[off + 3] = isInner ? 2 : rng() < 0.65 ? 0 : 1
      rays[off + 4] = rng()
    }

    return {
      launchAt: d.launchAt,
      burstAt: d.burstAt,
      life: d.life,
      endAt: d.burstAt + d.life,
      launchX: d.launchX,
      apexX: d.apexX,
      apexYDesktop: d.apexYDesktop,
      apexYPortrait: d.apexYPortrait,
      radiusScale: d.radiusScale,
      kind: d.kind,
      rayCount,
      innerCount,
      rays,
    }
  })
}

export function createFireworks(reduced: boolean) {
  const rng = createRng(20271231)
  const shells = buildShells(reduced, rng)

  // Precomputed bounded particle seeds for path spark showers & fairy dust embers (zero per-frame allocations)
  const pathSparkSlots = reduced ? 120 : 280
  // Packed: [normPos, delay, angleJitter, speedMul, life, size, isStar, seed]
  const pathSparks = new Float32Array(pathSparkSlots * 8)
  for (let i = 0; i < pathSparkSlots; i++) {
    const wave2 = i % 3 === 0
    const off = i * 8
    pathSparks[off] = (i + rng() * 0.85) / pathSparkSlots
    pathSparks[off + 1] = wave2 ? 1.05 + rng() * 1.45 : rng() * 0.65
    pathSparks[off + 2] = (rng() - 0.5) * 1.35
    pathSparks[off + 3] = 0.52 + rng() * 0.88
    pathSparks[off + 4] = wave2 ? 1.45 + rng() * 1.35 : 1.55 + rng() * 1.55
    pathSparks[off + 5] = 0.9 + rng() * 1.6
    pathSparks[off + 6] = rng() > 0.62 ? 1 : 0
    pathSparks[off + 7] = rng()
  }

  const fairySlots = reduced ? 48 : 130
  // Packed: [normPos, delay, driftX, fallSpeed, life, size, phase, swayAmp]
  const fairyDust = new Float32Array(fairySlots * 8)
  for (let i = 0; i < fairySlots; i++) {
    const off = i * 8
    fairyDust[off] = (i + rng()) / fairySlots
    fairyDust[off + 1] = 0.25 + rng() * 3.8
    fairyDust[off + 2] = (rng() - 0.5) * 44
    fairyDust[off + 3] = 16 + rng() * 34
    fairyDust[off + 4] = 2.6 + rng() * 3.2
    fairyDust[off + 5] = 0.8 + rng() * 1.6
    fairyDust[off + 6] = rng() * Math.PI * 2
    fairyDust[off + 7] = 6 + rng() * 16
  }

  // Soft legibility shield around central digits / wish text at (0.5w, 0.39h)
  function centerShield(
    x: number,
    y: number,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    floor: number,
  ): number {
    const dx = (x - cx) / rx
    const dy = (y - cy) / ry
    const d2 = dx * dx + dy * dy
    if (d2 >= 1) return 1
    return floor + (1 - floor) * smoothstep(0.14, 1, d2)
  }

  function drawWishPhase(
    c: CanvasRenderingContext2D,
    w: number,
    h: number,
    paths: readonly PathPoint[],
    age: number,
    power: number,
  ): void {
    const count = paths.length
    if (count === 0) return

    const minDim = Math.min(w, h)
    const scale = clamp(minDim / 820, 0.7, 1.35)
    const isPortrait = h > w * 1.05
    const cx = w * 0.5
    const cy = h * 0.39
    const safeRx = w * (isPortrait ? 0.30 : 0.21)
    const safeRy = h * (isPortrait ? 0.085 : 0.115)
    const gapSq = (minDim * 0.065) * (minDim * 0.065)
    const tRate = reduced ? 0.18 : 1.0
    const intensity = 0.72 + 0.48 * power

    c.globalCompositeOperation = 'lighter'
    c.lineCap = 'round'

    // 1. Delicate luminous silk trace following user strokes (never bridging stroke gaps)
    const segStep = reduced ? 3 : 2
    c.lineWidth = (2.2 + 1.2 * power) * scale
    for (let i = segStep; i < count; i += segStep) {
      const a = paths[i - segStep]
      const b = paths[i]
      const dx = b.x - a.x
      const dy = b.y - a.y
      if (a.stroke !== b.stroke || dx * dx + dy * dy > gapSq) continue
      const shield = centerShield(b.x, b.y, cx, cy, safeRx, safeRy, 0.38)
      const pal = resolvePalette(b.ink, i, age, reduced)
      const pulse = 0.65 + 0.35 * Math.sin(i * 0.09 - age * (2.6 + power * 2.4) * tRate)
      c.globalAlpha = 0.25 * intensity * pulse * shield
      c.strokeStyle = pal.main
      c.beginPath()
      c.moveTo(a.x, a.y)
      c.lineTo(b.x, b.y)
      c.stroke()
    }

    // 2. Brilliant twinkling stardust & intermittent 4-point glints tracing strokes
    const dotStep = reduced ? 3 : 1
    for (let i = 0; i < count; i += dotStep) {
      const p = paths[i]
      const h1 = Math.sin(i * 12.9898 + 78.233) * 43758.5453
      const r1 = h1 - Math.floor(h1)
      const h2 = Math.sin(i * 39.346 + 11.135) * 43758.5453
      const r2 = h2 - Math.floor(h2)
      const h3 = Math.sin(i * 73.156 + 41.721) * 43758.5453
      const r3 = h3 - Math.floor(h3)

      const spread = (2.5 + r1 * 11 * (0.75 + 0.35 * power)) * scale
      const ang = r2 * Math.PI * 2 + (reduced ? 0 : age * 0.35 * (r3 - 0.5))
      const sx = p.x + Math.cos(ang) * spread
      const sy = p.y + Math.sin(ang) * spread
      const shield = centerShield(sx, sy, cx, cy, safeRx, safeRy, 0.36)

      const pal = resolvePalette(p.ink, i, age, reduced)
      const tw = 0.5 + 0.5 * Math.sin(age * (2.2 + r3 * 4.2) * tRate + r1 * 62.8)
      const twinkle = reduced ? 0.68 + 0.32 * tw : 0.25 + 0.75 * tw * tw

      if (r1 > 0.84) {
        // Crisp 4-point diamond star glint
        const starR = (4.2 + r2 * 5.8 + power * 2.8) * scale
        c.globalAlpha = clamp(0.88 * twinkle * intensity * shield, 0, 1)
        c.fillStyle = pal.core
        drawFourPointStar(c, sx, sy, starR)
        c.globalAlpha = clamp(0.28 * twinkle * intensity * shield, 0, 1)
        c.fillStyle = pal.main
        c.beginPath()
        c.arc(sx, sy, starR * 0.8, 0, Math.PI * 2)
        c.fill()
      } else {
        // Fast pinpoint stardust sparkle
        const rad = (0.52 + r2 * 0.85) * scale
        c.globalAlpha = clamp(0.76 * twinkle * intensity * shield, 0, 1)
        c.fillStyle = r3 > 0.45 ? pal.core : pal.main
        c.fillRect(sx - rad, sy - rad, rad * 2, rad * 2)
      }
    }
  }

  function drawShell(
    c: CanvasRenderingContext2D,
    w: number,
    h: number,
    shell: ShellSpec,
    age: number,
    powerBoost: number,
  ): void {
    if (age < shell.launchAt || age > shell.endAt) return

    const isPortrait = h > w * 1.05
    const portraitMix = clamp((h / Math.max(w, 1) - 0.9) / 0.8, 0, 1)
    const minDim = Math.min(w, h)
    const scale = clamp(minDim / 820, 0.68, 1.35)
    const cx = w * 0.5
    const cy = h * 0.355
    const safeRx = w * (isPortrait ? 0.30 : 0.21)
    const safeRy = h * (isPortrait ? 0.085 : 0.115)

    const apexX = shell.apexX * w
    const apexY = (shell.apexYDesktop * (1 - portraitMix) + shell.apexYPortrait * portraitMix) * h
    const launchX = shell.launchX * w
    const launchY = h * (0.67 + 0.04 * portraitMix)
    const colors = SHELL_COLORS[shell.kind]

    // Phase 1: Upward launch comet (omitted as rapid streak in reduced mode)
    if (age < shell.burstAt) {
      if (reduced) return
      const dur = Math.max(0.1, shell.burstAt - shell.launchAt)
      const u = clamp((age - shell.launchAt) / dur, 0, 1)
      const ease = 1 - (1 - u) * (1 - u) * (1 - u)
      const uPrev = Math.max(0, u - 0.14)
      const easePrev = 1 - (1 - uPrev) * (1 - uPrev) * (1 - uPrev)

      const xNow = launchX + (apexX - launchX) * ease + Math.sin(u * Math.PI) * (apexX < cx ? -10 : 10) * scale
      const yNow = launchY + (apexY - launchY) * ease
      const xTail = launchX + (apexX - launchX) * easePrev + Math.sin(uPrev * Math.PI) * (apexX < cx ? -10 : 10) * scale
      const yTail = launchY + (apexY - launchY) * easePrev

      const fade = smoothstep(0, 0.12, u) * (1 - smoothstep(0.88, 1, u) * 0.35)
      c.lineCap = 'round'
      c.lineWidth = 2.0 * scale
      c.strokeStyle = colors.trailA
      c.globalAlpha = 0.55 * fade
      c.beginPath()
      c.moveTo(xTail, yTail)
      c.lineTo(xNow, yNow)
      c.stroke()

      c.fillStyle = colors.core
      c.globalAlpha = 0.90 * fade
      c.beginPath()
      c.arc(xNow, yNow, 2.2 * scale, 0, Math.PI * 2)
      c.fill()
      return
    }

    // Phase 2: Grand spherical chrysanthemum bloom with ballistic gravity droop
    const t = age - shell.burstAt
    const normT = clamp(t / shell.life, 0, 1)
    if (normT >= 1) return

    const maxR =
      Math.min(w * (isPortrait ? 0.25 : 0.165), h * (isPortrait ? 0.175 : 0.245)) *
      shell.radiusScale *
      powerBoost
    const drag = reduced ? 1.8 : 2.35
    const gravity = (reduced ? 18 : 88) * scale
    const velScale = maxR * drag * (reduced ? 0.65 : 1.0)
    const trailDur = reduced ? 0.18 : 0.69

    // Soft atmospheric apex halo (calm & non-flashing in reduced mode)
    const bloomGlow = shellGlow(normT, reduced)
    if (bloomGlow > 0.008) {
      const shield = centerShield(apexX, apexY, cx, cy, safeRx, safeRy, 0.25)
      const radius = maxR * (0.95 + normT)
      const halo = c.createRadialGradient(apexX, apexY, 0, apexX, apexY, radius)
      halo.addColorStop(0, colors.core)
      halo.addColorStop(0.16, colors.glow + 'db')
      halo.addColorStop(0.52, colors.glow + '62')
      halo.addColorStop(1, colors.glow + '00')
      c.fillStyle = halo
      c.globalAlpha = bloomGlow * shield
      c.fillRect(apexX - radius, apexY - radius, radius * 2, radius * 2)

      if (!reduced && normT < 0.22) {
        const corePop = (1 - normT / 0.22) * (1 - normT / 0.22)
        c.fillStyle = colors.core
        c.globalAlpha = corePop * 0.55 * shield
        drawFourPointStar(c, apexX, apexY, maxR * 0.11 * corePop)
      }
    }

    const t0 = Math.max(0, t - trailDur)
    const tm = (t0 + t) * 0.5
    const disp = (1 - Math.exp(-drag * t)) / drag
    const disp0 = (1 - Math.exp(-drag * t0)) / drag
    const dispM = (1 - Math.exp(-drag * tm)) / drag
    const grav = 0.5 * gravity * t * t
    const grav0 = 0.5 * gravity * t0 * t0
    const gravM = 0.5 * gravity * tm * tm

    const fadeIn = smoothstep(0, reduced ? 0.22 : 0.04, normT)
    const fadeOut = Math.pow(1 - normT, reduced ? 1.35 : 1.55)
    const baseAlpha = fadeIn * fadeOut

    const total = shell.rayCount + shell.innerCount
    const rays = shell.rays
    c.lineCap = 'round'

    for (let i = 0; i < total; i++) {
      const off = i * 5
      const dx = rays[off]
      const dy = rays[off + 1]
      const speedMul = rays[off + 2]
      const huePick = rays[off + 3]
      const seed = rays[off + 4]

      const vx = dx * velScale * speedMul
      const vy = dy * velScale * speedMul

      const xHead = apexX + vx * disp
      const yHead = apexY + vy * disp + grav
      const xMid = apexX + vx * dispM
      const yMid = apexY + vy * dispM + gravM
      const xTail = apexX + vx * disp0
      const yTail = apexY + vy * disp0 + grav0

      const shield = centerShield(xHead, yHead, cx, cy, safeRx, safeRy, 0.20)
      const isInner = huePick > 1.5

      // Late-stage gentle glitter/crackle on outer chrysanthemum tips (calm steady in reduced)
      let shimmer = 1
      if (!reduced && normT > 0.42) {
        const crackle = 0.5 + 0.5 * Math.sin(t * (11 + seed * 10) + seed * 62.8)
        shimmer = 0.45 + 0.65 * crackle * crackle
      }

      const alpha = baseAlpha * shield * shimmer * (isInner ? 0.82 : 0.96)
      if (alpha < 0.015) continue

      // Curved drooping chrysanthemum ray
      c.strokeStyle = isInner ? colors.inner : huePick < 0.5 ? colors.trailA : colors.trailB
      c.lineWidth = (0.42 + seed * 0.78) * scale * (1 - 0.35 * normT)
      c.globalAlpha = alpha * (0.25 + seed * 0.35)
      c.beginPath()
      c.moveTo(xTail, yTail)
      c.quadraticCurveTo(xMid, yMid, xHead, yHead)
      c.stroke()

      // Sparks fall behind the head and spread as they cool.
      if (!reduced && !isInner) {
        c.fillStyle = c.strokeStyle
        for (let j = 1; j <= 7; j++) {
          const u = (j - seed) / 7
          const v = 1 - u
          const scatter = scale * (1 + 7 * u)
          const x = v*v*xHead + 2*u*v*xMid + u*u*xTail + Math.sin(j*14 + seed*73)*scatter
          const y = v*v*yHead + 2*u*v*yMid + u*u*yTail + Math.cos(j*17 + seed*61)*scatter + u*u*grav*0.15
          const r = (0.7 + seed * 1.5) * scale
          c.globalAlpha = alpha * v * (0.64 + 0.34 * Math.sin(j * 5 + seed * 30 + t * 7))
          c.fillRect(x, y, r, r)
        }
      }
      const tipR = (0.6 + seed * 0.76) * scale * (1 - 0.4 * normT)
      c.fillStyle = colors.core
      c.globalAlpha = clamp(alpha * 1.15, 0, 1)
      if (!isInner && seed > 0.78 && normT < 0.75) {
        drawFourPointStar(c, xHead, yHead, tipR * 3.1)
      } else {
        c.fillRect(xHead - tipR, yHead - tipR, tipR * 2, tipR * 2)
      }

      // Delicate falling fairy-dust ember peeling off outer chrysanthemum tips
      if (!isInner && i % 4 === 0 && normT > 0.34) {
        const dtEmber = (normT - 0.34) * shell.life
        const ex = xHead + Math.sin(t * 2.4 + seed * 25) * 6 * scale * (reduced ? 0.2 : 1)
        const ey = yHead + dtEmber * (reduced ? 12 : 34) * scale
        const eAlpha = alpha * 0.58 * (reduced ? 1 : 0.55 + 0.45 * Math.sin(t * 9 + seed * 40))
        if (eAlpha > 0.02) {
          const er = 1.15 * scale
          c.fillStyle = colors.trailA
          c.globalAlpha = eAlpha
          c.fillRect(ex - er, ey - er, er * 2, er * 2)
        }
      }
    }
  }

  function drawReleasePaths(
    c: CanvasRenderingContext2D,
    w: number,
    h: number,
    paths: readonly PathPoint[],
    age: number,
    powerBoost: number,
  ): void {
    const count = paths.length
    if (count === 0) return

    const minDim = Math.min(w, h)
    const scale = clamp(minDim / 820, 0.7, 1.35)
    const isPortrait = h > w * 1.05
    const cx = w * 0.5
    const cy = h * 0.355
    const safeRx = w * (isPortrait ? 0.30 : 0.21)
    const safeRy = h * (isPortrait ? 0.085 : 0.115)
    const gapSq = (minDim * 0.065) * (minDim * 0.065)

    // 1. Radiant path-outline lance-work core (bright at peak 0..3.5s, tapering to delicate glimmers after 9s)
    const peakEnvelope = reduced
      ? smoothstep(0, 0.5, age) * (1 - smoothstep(2.8, 7.5, age))
      : smoothstep(0, 0.14, age) * (1 - smoothstep(2.4, 6.8, age))
    const afterglow = 0.26 * smoothstep(0.6, 2.0, age) * (0.85 + 0.15 * Math.sin(age * (reduced ? 0.25 : 0.9)))

    c.lineCap = 'round'
    if (peakEnvelope > 0.01) {
      const segStep = reduced ? 3 : 2
      c.lineWidth = (2.6 + 1.8 * peakEnvelope) * scale
      for (let i = segStep; i < count; i += segStep) {
        const a = paths[i - segStep]
        const b = paths[i]
        const dx = b.x - a.x
        const dy = b.y - a.y
        if (a.stroke !== b.stroke || dx * dx + dy * dy > gapSq) continue
        const shield = centerShield(b.x, b.y, cx, cy, safeRx, safeRy, 0.26)
        const pal = resolvePalette(b.ink, i, age, reduced)
        c.strokeStyle = pal.main
        c.globalAlpha = 0.38 * peakEnvelope * powerBoost * shield
        c.beginPath()
        c.moveTo(a.x, a.y)
        c.lineTo(b.x, b.y)
        c.stroke()
      }
    }

    // 2. Delicate artwork glimmers along the user's painted strokes (persisting softly after 9s!)
    const glimmerStep = reduced ? 4 : 2
    const tRate = reduced ? 0.18 : 1.0
    for (let i = 0; i < count; i += glimmerStep) {
      const p = paths[i]
      const h1 = Math.sin(i * 19.19 + 31.7) * 43758.5453
      const r1 = h1 - Math.floor(h1)
      const h2 = Math.sin(i * 47.73 + 9.41) * 43758.5453
      const r2 = h2 - Math.floor(h2)

      // After 7s, keep sparse delicate starlight glimmers so the sky feels serene and magical
      const sparseKeep = age > 7 ? (r1 > 0.42 ? 1 : 0.28) : 1
      const shield = centerShield(p.x, p.y, cx, cy, safeRx, safeRy, 0.34)
      const pal = resolvePalette(p.ink, i, age, reduced)

      const wave = 0.5 + 0.5 * Math.sin(age * (1.4 + r2 * 2.6) * tRate + r1 * 62.8)
      const tw = reduced ? 0.68 + 0.32 * wave : 0.24 + 0.76 * wave * wave
      const alpha = clamp((peakEnvelope * 0.75 + afterglow) * tw * sparseKeep * shield, 0, 1)
      if (alpha < 0.02) continue

      const jx = p.x + (r1 - 0.5) * 6 * scale
      const jy = p.y + (r2 - 0.5) * 6 * scale
      if (r1 > 0.82) {
        c.fillStyle = pal.core
        c.globalAlpha = alpha
        drawFourPointStar(c, jx, jy, (3.2 + r2 * 4.4 + peakEnvelope * 2.6) * scale)
      } else {
        const rad = (0.45 + r2 * 0.9 + peakEnvelope * 0.15) * scale
        c.fillStyle = r2 > 0.45 ? pal.core : pal.main
        c.globalAlpha = alpha * 0.85
        c.fillRect(jx - rad, jy - rad, rad * 2, rad * 2)
      }
    }

    // 3. Shape-respecting spark showers erupting outward along user paths (0..5.2s)
    if (age < 5.6) {
      const drag = reduced ? 2.1 : 2.6
      const gravity = (reduced ? 18 : 64) * scale
      const trailDur = reduced ? 0.12 : 0.16
      const speedBase = (reduced ? 48 : 118) * scale * powerBoost

      for (let i = 0; i < pathSparkSlots; i++) {
        const off = i * 8
        const delay = pathSparks[off + 1]
        const life = pathSparks[off + 4]
        const t = age - delay
        if (t <= 0 || t >= life) continue

        const pIdx = Math.min(count - 1, Math.floor(pathSparks[off] * count))
        const pt = paths[pIdx]
        const prev = paths[pIdx-1]?.stroke === pt.stroke ? paths[pIdx-1] : pt
        const next = paths[pIdx+1]?.stroke === pt.stroke ? paths[pIdx+1] : pt

        // Outward normal biased gently away from central digits to frame text cleanly
        let ox = pt.x - cx
        let oy = pt.y - cy
        const oLen = Math.hypot(ox, oy)
        if (oLen > 4) {
          ox /= oLen
          oy /= oLen
        } else {
          ox = 0
          oy = -1
        }

        let tx = next.x - prev.x
        let ty = next.y - prev.y
        const tLen = Math.hypot(tx, ty)
        let dirX = ox
        let dirY = oy
        if (tLen > 1 && tLen < minDim * 0.12) {
          let nx = -ty / tLen
          let ny = tx / tLen
          if (nx * ox + ny * oy < 0) {
            nx = -nx
            ny = -ny
          }
          dirX = nx * 0.65 + ox * 0.35
          dirY = ny * 0.65 + oy * 0.35
          const dLen = Math.hypot(dirX, dirY)
          if (dLen > 0.01) {
            dirX /= dLen
            dirY /= dLen
          }
        }

        const baseAng = Math.atan2(dirY, dirX) + pathSparks[off + 2]
        const spd = speedBase * pathSparks[off + 3]
        const vx = Math.cos(baseAng) * spd
        const vy = Math.sin(baseAng) * spd - (reduced ? 6 : 22) * scale

        const t0 = Math.max(0, t - trailDur)
        const disp = (1 - Math.exp(-drag * t)) / drag
        const disp0 = (1 - Math.exp(-drag * t0)) / drag
        const xHead = pt.x + vx * disp
        const yHead = pt.y + vy * disp + 0.5 * gravity * t * t
        const xTail = pt.x + vx * disp0
        const yTail = pt.y + vy * disp0 + 0.5 * gravity * t0 * t0

        const normT = t / life
        const fade = smoothstep(0, reduced ? 0.2 : 0.06, normT) * Math.pow(1 - normT, 1.5)
        const shield = centerShield(xHead, yHead, cx, cy, safeRx, safeRy, 0.22)
        const seed = pathSparks[off + 7]
        const sparkle = reduced ? 1 : 0.6 + 0.4 * Math.sin(t * 14 + seed * 50)
        const alpha = fade * shield * sparkle
        if (alpha < 0.015) continue

        const pal = resolvePalette(pt.ink, pIdx, age, reduced)
        const sz = pathSparks[off + 5] * scale

        c.strokeStyle = seed > 0.55 ? pal.main : pal.accent
        c.lineWidth = sz * (1 - 0.35 * normT)
        c.globalAlpha = alpha * 0.82
        c.beginPath()
        c.moveTo(xTail, yTail)
        c.lineTo(xHead, yHead)
        c.stroke()

        c.fillStyle = pal.core
        c.globalAlpha = clamp(alpha * 1.15, 0, 1)
        if (pathSparks[off + 6] > 0.5 && normT < 0.72) {
          drawFourPointStar(c, xHead, yHead, sz * 2.4)
        } else {
          const rTip = sz * 0.72
          c.fillRect(xHead - rTip, yHead - rTip, rTip * 2, rTip * 2)
        }
      }
    }

    // 4. Drifting fairy-dust embers peeling gently off the artwork (0.25..9s)
    if (age < 9.5) {
      for (let i = 0; i < fairySlots; i++) {
        const off = i * 8
        const delay = fairyDust[off + 1]
        const life = fairyDust[off + 4]
        const t = age - delay
        if (t <= 0 || t >= life) continue

        const pIdx = Math.min(count - 1, Math.floor(fairyDust[off] * count))
        const pt = paths[pIdx]
        const driftX = fairyDust[off + 2] * scale * (reduced ? 0.3 : 1)
        const fallSpd = fairyDust[off + 3] * scale * (reduced ? 0.35 : 1)
        const phase = fairyDust[off + 6]
        const sway = fairyDust[off + 7] * scale * (reduced ? 0.25 : 1)

        const x = pt.x + driftX * (t * 0.45) + Math.sin(t * 1.6 + phase) * sway
        const y = pt.y + fallSpd * t
        const normT = t / life
        const fade = smoothstep(0, 0.14, normT) * Math.pow(1 - normT, 1.35)
        const shield = centerShield(x, y, cx, cy, safeRx, safeRy, 0.28)
        const tw = reduced ? 0.8 : 0.45 + 0.55 * Math.sin(t * 5.2 + phase)
        const alpha = fade * shield * tw * 0.82
        if (alpha < 0.015) continue

        const pal = resolvePalette(pt.ink, pIdx, age, reduced)
        const rad = fairyDust[off + 5] * scale * (1 - 0.3 * normT)
        c.fillStyle = phase > 3.14 ? pal.core : pal.main
        c.globalAlpha = alpha
        c.fillRect(x - rad, y - rad, rad * 2, rad * 2)
      }
    }
  }

  return {
    draw(
      c: CanvasRenderingContext2D,
      w: number,
      h: number,
      paths: readonly PathPoint[],
      age: number,
      phase: Phase,
      power: number,
    ): void {
      if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return
      const safeAge = Number.isFinite(age) ? Math.max(0, age) : 0
      const safePower = Number.isFinite(power) ? clamp(power, 0, 1) : 0

      c.save()
      try {
        if (phase === 'wish') {
          drawWishPhase(c, w, h, paths, safeAge, safePower)
        } else {
          const powerBoost = 0.84 + 0.28 * safePower
          c.globalCompositeOperation = 'lighter'

          // Grand symmetrical champagne chrysanthemums & rose/lilac/gold side fireworks
          for (let i = 0; i < shells.length; i++) {
            drawShell(c, w, h, shells[i], safeAge, powerBoost)
          }

          // Shape-respecting spark showers, fairy dust embers & lingering artwork glimmers
          drawReleasePaths(c, w, h, paths, safeAge, powerBoost)
        }
      } finally {
        c.restore()
      }
    },
  }
}
