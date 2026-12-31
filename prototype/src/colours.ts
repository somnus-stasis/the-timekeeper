import './colours.css'
import type { Brush, Ink } from './contract'
import type { ColourGesture } from './colour-gesture'
import { BRUSHES, INKS } from './hud'

const hues: Record<Ink, string> = {
  gold: '#ffc35b',
  rose: '#ff8cac',
  violet: '#b384ff',
  blue: '#54beff',
  mint: '#53ffcc',
  silver: '#d6e7ff',
  prism: '#ffadf4',
}

const STEPS = 48
const MAX_PREVIEWS = 12
const SPECTRUM = ['#ff80b6', '#ffc75e', '#61ffcb', '#68caff', '#d087ff']

function seedFor(ink: Ink, brush?: Brush) {
  let h = 2166136261
  const text = ink + ':' + (brush ?? 'orb')
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0 || 1
}

function nextRand(state: { v: number }) {
  state.v = (Math.imul(state.v, 1664525) + 1013904223) >>> 0
  return state.v / 4294967296
}

// Render orb and brush textures without shadowBlur passes so lazy baking stays fast.
function texture(canvas: HTMLCanvasElement, ink: Ink, brush?: Brush) {
  const width = brush ? 640 : 320
  const height = brush ? 128 : 320
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const c = canvas.getContext('2d')!
  c.save()
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.clearRect(0, 0, width, height)

  const hue = hues[ink]
  let colour: string | CanvasGradient = hue
  if (ink === 'prism') {
    const spectrum = c.createLinearGradient(0, 0, width, 0)
    SPECTRUM.forEach((color, i) => spectrum.addColorStop(i / 4, color))
    colour = spectrum
  }

  const wave = (t: number) =>
    height / 2 - Math.sin(t * 2 * Math.PI) * (brush ? 28 : 43)

  const drawFlareStar = (x: number, y: number, r: number, haloAlpha: string) => {
    const hr = r * 3.6
    const halo = c.createRadialGradient(x, y, 0, x, y, hr)
    halo.addColorStop(0, hue + haloAlpha)
    halo.addColorStop(0.45, hue + '30')
    halo.addColorStop(1, hue + '00')
    c.globalAlpha = 1
    c.fillStyle = halo
    c.beginPath()
    c.arc(x, y, hr, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#ffffed'
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
    if (r > 2) {
      c.fillRect(x - 0.6, y - r * 4, 1.2, r * 8)
      c.fillRect(x - r * 3, y - 0.6, r * 6, 1.2)
    }
  }

  c.globalCompositeOperation = 'lighter'
  c.lineCap = 'round'
  c.lineJoin = 'round'

  if (brush === 'constellation') {
    const traceConstellation = () => {
      c.beginPath()
      for (let i = 0; i <= 6; i++) c.lineTo(24 + i * 98, wave(i / 6))
    }
    c.strokeStyle = colour
    traceConstellation()
    c.lineWidth = 14
    c.globalAlpha = 0.14
    c.stroke()
    c.lineWidth = 6
    c.globalAlpha = 0.34
    c.stroke()
    c.lineWidth = 2
    c.globalAlpha = 0.96
    c.stroke()
    for (let i = 0; i <= 6; i++)
      drawFlareStar(24 + i * 98, wave(i / 6), i % 2 ? 5 : 3, '90')
    c.restore()
    return
  }

  if (!brush) {
    c.translate(160, 160)
    c.rotate(-0.93)
    c.translate(-160, -160)
  }

  // Precompute base curve and trig tables once per texture.
  const xs = new Float32Array(STEPS + 1)
  const wy = new Float32Array(STEPS + 1)
  const sinP1 = new Float32Array(STEPS + 1)
  const cosP1 = new Float32Array(STEPS + 1)
  const sinP4 = new Float32Array(STEPS + 1)
  const cosP4 = new Float32Array(STEPS + 1)
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS
    const phase = t * Math.PI
    xs[i] = 17 + (width - 34) * t
    wy[i] = wave(t)
    const p1 = phase * 1.45
    const p4 = phase * 4
    sinP1[i] = Math.sin(p1)
    cosP1[i] = Math.cos(p1)
    sinP4[i] = Math.sin(p4)
    cosP4[i] = Math.cos(p4)
  }

  const strokeStrands = (
    count: number,
    lineWidth: number,
    alpha: number,
    spreadScale: number,
    phaseShift: number,
  ) => {
    c.strokeStyle = colour
    c.lineWidth = lineWidth
    c.globalAlpha = alpha
    const half = (count - 1) / 2 || 1
    for (let j = 0; j < count; j++) {
      const offset = (j - half) / half
      const spread =
        brush === 'aurora'
          ? -24 * (offset + 0.35) * spreadScale
          : offset * (brush === 'stardust' ? 12 : 48) * spreadScale
      const sinO = Math.sin(offset * 0.7)
      const cosO = Math.cos(offset * 0.7)
      const ripple = j * 2 + phaseShift
      const sinJ = Math.sin(ripple)
      const cosJ = Math.cos(ripple)
      c.beginPath()
      for (let i = 0; i <= STEPS; i++) {
        const y =
          wy[i] +
          spread * (sinP1[i] * cosO + cosP1[i] * sinO) +
          (sinP4[i] * cosJ + cosP4[i] * sinJ) * 3
        if (i === 0) c.moveTo(xs[i], y)
        else c.lineTo(xs[i], y)
      }
      c.stroke()
    }
  }

  if (brush === 'nebula') {
    strokeStrands(16, 16, 0.06, 1, 0)
    strokeStrands(10, 6, 0.09, 0.85, 1)
  } else if (brush === 'aurora') {
    strokeStrands(16, 6.5, 0.075, 1, 0)
    strokeStrands(10, 1.8, 0.11, 1, 1)
  } else if (brush === 'stardust') {
    strokeStrands(14, 5.5, 0.08, 1, 0)
  } else {
    strokeStrands(16, 8, 0.065, 1, 0)
    strokeStrands(8, 2.2, 0.1, 0.9, 1)
  }

  // Spine glow + core (replaces shadowBlur on the central stroke).
  const traceSpine = () => {
    const spread = brush === 'aurora' ? -24 * 0.35 : 0
    const sin18 = Math.sin(18)
    const cos18 = Math.cos(18)
    c.beginPath()
    for (let i = 0; i <= STEPS; i++) {
      const y =
        wy[i] +
        spread * sinP1[i] +
        (sinP4[i] * cos18 + cosP4[i] * sin18) * 3
      if (i === 0) c.moveTo(xs[i], y)
      else c.lineTo(xs[i], y)
    }
  }
  traceSpine()
  c.strokeStyle = colour
  if (brush === 'nebula') {
    c.lineWidth = 28
    c.globalAlpha = 0.11
    c.stroke()
    c.lineWidth = 14
    c.globalAlpha = 0.22
    c.stroke()
    c.lineWidth = 6
    c.globalAlpha = 0.45
    c.stroke()
  } else {
    c.lineWidth = brush === 'stardust' ? 22 : 26
    c.globalAlpha = 0.12
    c.stroke()
    c.lineWidth = 10
    c.globalAlpha = 0.26
    c.stroke()
    c.strokeStyle = '#ffffef'
    c.lineWidth = 3
    c.globalAlpha = 0.88
    c.stroke()
  }

  // Batched twinkling motes + a few flared stars (zero shadowBlur).
  const rng = { v: seedFor(ink, brush) }
  const dimX: number[] = []
  const dimY: number[] = []
  const dimR: number[] = []
  const brightX: number[] = []
  const brightY: number[] = []
  const brightR: number[] = []
  const flares: [number, number][] = []
  for (let j = 0; j < 140; j++) {
    const t = nextRand(rng)
    const alpha = 0.25 + nextRand(rng) * 0.75
    const x = t * width
    const y = brush
      ? wave(t) + (nextRand(rng) - 0.5) * 69
      : nextRand(rng) * height
    if (j % 31 === 0) {
      flares.push([x, y])
    } else {
      const r = 0.35 + nextRand(rng) * 1.15
      if (alpha < 0.62) {
        dimX.push(x)
        dimY.push(y)
        dimR.push(r)
      } else {
        brightX.push(x)
        brightY.push(y)
        brightR.push(r)
      }
    }
  }

  c.fillStyle = colour
  c.globalAlpha = 0.24
  c.beginPath()
  for (let i = 0; i < brightX.length; i++) {
    const r = brightR[i] * 2.2
    c.moveTo(brightX[i] + r, brightY[i])
    c.arc(brightX[i], brightY[i], r, 0, Math.PI * 2)
  }
  c.fill()

  c.fillStyle = '#ffffed'
  c.globalAlpha = 0.44
  c.beginPath()
  for (let i = 0; i < dimX.length; i++) {
    c.moveTo(dimX[i] + dimR[i], dimY[i])
    c.arc(dimX[i], dimY[i], dimR[i], 0, Math.PI * 2)
  }
  c.fill()

  c.globalAlpha = 0.86
  c.beginPath()
  for (let i = 0; i < brightX.length; i++) {
    c.moveTo(brightX[i] + brightR[i], brightY[i])
    c.arc(brightX[i], brightY[i], brightR[i], 0, Math.PI * 2)
  }
  c.fill()

  for (const [x, y] of flares) drawFlareStar(x, y, 2.6, '80')
  c.restore()
}
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function createColours(
  confirm: (i: Ink, brush: Brush) => void,
  cancel: () => void,
  tick: () => void,
) {
  const el = document.createElement('section')
  el.id = 'colours'
  el.hidden = true
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-modal', 'true')
  el.setAttribute('aria-labelledby', 'colour-title')
  el.setAttribute('aria-describedby', 'colour-help')
  el.innerHTML = `
  <div class="light-panel">
    <h2 id="colour-title">Choose your light</h2>
    <div class="light-row">
      <button type="button" aria-label="Previous colour" class="prev"></button>
      <div class="light-orbit"></div>
      <button type="button" aria-label="Next colour" class="next"></button>
    </div>
    <div class="light-choice">
      <output aria-live="polite"></output>
      <div class="light-tool" role="group" aria-label="Brush">
        <button type="button" aria-label="Previous brush" class="brush-up"></button>
        <span class="tool-name" aria-live="polite"></span>
        <button type="button" aria-label="Next brush" class="brush-down"></button>
      </div>
    </div>
    <canvas class="light-sample" aria-hidden="true"></canvas>
    <div class="light-actions">
      <button type="button" id="cancel-colours" class="light-btn light-cancel">Cancel</button>
      <button type="button" id="apply-colours" class="light-btn light-apply">Apply</button>
    </div>
  </div>
  <div class="light-help" id="colour-help">
    <svg class="stick" viewBox="-32 -32 64 64" aria-hidden="true" focusable="false">
      <circle r="17" stroke-opacity=".45"/>
      <path class="north" d="M-5-23 0-28 5-23"/>
      <path class="south" d="M-5 23 0 28 5 23"/>
      <path class="west" d="M-23-5 -28 0 -23 5"/>
      <path class="east" d="M23-5 28 0 23 5"/>
      <circle class="stick-dot" r="4.5"/>
    </svg>
    <div class="stick-info">
      <span class="axes"><svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="M3 16h26M10 9l-7 7 7 7M22 9l7 7-7 7"/></svg>Colour<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="M16 3v26M9 10l7-7 7 7M9 22l7 7 7-7"/></svg>Brush</span>
      <small>Hold to repeat · Centre to stop</small>
    </div>
    <div class="palm-info">
      <span class="palm-action"><svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="m11 28-8-12q0-4 3-2l4 5V7a2 2 0 0 1 4 0v8V4a2 2 0 0 1 4 0v11-9a2 2 0 0 1 4 0v10-6a2 2 0 0 1 4 0v11l-4 7Z"/></svg>Open palm to select</span>
      <small>Lower hand or Esc to cancel</small>
    </div>
  </div>`
  document.getElementById('hud')!.append(el)
  const orbit = el.querySelector<HTMLElement>('.light-orbit')!
  const label = el.querySelector('output')!
  const sample = el.querySelector<HTMLCanvasElement>('.light-sample')!
  const toolName = el.querySelector<HTMLElement>('.tool-name')!
  const dot = el.querySelector<SVGCircleElement>('.stick-dot')!
  let index = 0,
    brush: Brush = 'stardust'
  let previous: HTMLElement | null = null
  let savedInert: [HTMLElement, boolean][] | null = null
  const orbs = INKS.map(({ ink, label }, i) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'light-orb'
    b.setAttribute('aria-label', label)
    b.style.setProperty('--hue', hues[ink])
    b.innerHTML = '<span aria-hidden="true"><canvas></canvas></span>'
    b.onclick = () => {
      if (el.hidden) return
      if (i === index) confirm(ink, brush)
      else select(i)
    }
    orbit.append(b)
    return b
  })
  function prepareOrb(i: number) {
    const b = orbs[i]
    if (b.dataset.ready) return
    texture(b.querySelector('canvas')!, INKS[i].ink)
    b.dataset.ready = 'true'
  }
  const previews = new Map<string, HTMLCanvasElement>()
  function preview(ink: Ink, tool: Brush) {
    const key = ink + '-' + tool
    const hit = previews.get(key)
    if (hit) {
      previews.delete(key)
      previews.set(key, hit)
      return hit
    }
    let canvas: HTMLCanvasElement
    if (previews.size >= MAX_PREVIEWS) {
      const oldest = previews.keys().next().value!
      canvas = previews.get(oldest)!
      previews.delete(oldest)
    } else {
      canvas = document.createElement('canvas')
    }
    texture(canvas, ink, tool)
    previews.set(key, canvas)
    return canvas
  }
  // Prepare textures only on genuine idle slots after prepare() or open(),
  // never on app load and never with a forced timeout that competes with draws.
  const queue: { id: string; run: () => void }[] = []
  const queued = new Set<string>()
  let scheduled = false
  function enqueue(id: string, run: () => void) {
    if (queued.has(id)) return
    queued.add(id)
    queue.push({ id, run })
  }
  function scheduleIdle(delay = 0) {
    if (scheduled || !queue.length || !el.isConnected || document.hidden) return
    scheduled = true
    const stepIdle = (deadline?: IdleDeadline) => {
      scheduled = false
      if (!el.isConnected) {
        queue.length = 0
        queued.clear()
        return
      }
      if (document.hidden) return
      if (deadline && deadline.timeRemaining() < 2) {
        scheduleIdle(120)
        return
      }
      const next = queue.shift()
      if (next) {
        queued.delete(next.id)
        next.run()
      }
      if (queue.length) scheduleIdle()
    }
    if (delay > 0 || !window.requestIdleCallback) {
      window.setTimeout(() => {
        if (!el.isConnected || document.hidden) {
          scheduled = false
          return
        }
        if (window.requestIdleCallback && delay > 0)
          window.requestIdleCallback(stepIdle)
        else stepIdle()
      }, delay || 180)
    } else {
      window.requestIdleCallback(stepIdle)
    }
  }
  function queueRelevant(center: number, activeBrush: Brush) {
    // Drop stale sample warmups so rapid stepping never churns the bounded cache.
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].id.startsWith('sample:')) {
        queued.delete(queue[i].id)
        queue.splice(i, 1)
      }
    }
    const n = INKS.length
    for (const delta of [0, -1, 1, -2, 2, -3, 3]) {
      const i = (center + delta + n) % n
      if (!orbs[i].dataset.ready) enqueue('orb:' + i, () => prepareOrb(i))
    }
    const activeInk = INKS[center].ink
    const warmSamples: [Ink, Brush][] = [[activeInk, activeBrush]]
    for (const [tool] of BRUSHES) {
      const b = tool.toLowerCase() as Brush
      if (b !== activeBrush) warmSamples.push([activeInk, b])
    }
    for (const delta of [-1, 1]) {
      warmSamples.push([INKS[(center + delta + n) % n].ink, activeBrush])
    }
    for (const [ink, b] of warmSamples) {
      const key = ink + '-' + b
      if (!previews.has(key))
        enqueue('sample:' + key, () => {
          if (!previews.has(key)) preview(ink, b)
        })
    }
    scheduleIdle()
  }
  sample.width = 640
  sample.height = 128
  const sampleCtx = sample.getContext('2d')!
  function renderBrush() {
    const [name, icon] = BRUSHES.find(
      ([label]) => label.toLowerCase() === brush,
    )!
    toolName.innerHTML = icon + name
    sampleCtx.clearRect(0, 0, sample.width, sample.height)
    sampleCtx.drawImage(preview(INKS[index].ink, brush), 0, 0)
  }
  function stepBrush(delta: number) {
    const current = BRUSHES.findIndex(
      ([label]) => label.toLowerCase() === brush,
    )
    const next = (current + delta + BRUSHES.length) % BRUSHES.length
    brush = BRUSHES[next][0].toLowerCase() as Brush
    renderBrush()
    queueRelevant(index, brush)
    tick()
  }
  function select(n: number) {
    index = (n + INKS.length) % INKS.length
    const choice = INKS[index]
    label.value = choice.label
    label.style.color = hues[choice.ink]
    renderBrush()
    orbs.forEach((b, i) => {
      const half = Math.floor(INKS.length / 2)
      const pos = ((i - index + INKS.length + half) % INKS.length) - half
      b.dataset.pos = String(pos)
      b.tabIndex = pos === 0 ? 0 : -1
      b.setAttribute('aria-pressed', String(pos === 0))
      b.style.setProperty('--offset', String(pos))
      if (Math.abs(pos) <= 2) prepareOrb(i)
    })
    queueRelevant(index, brush)
    if (!el.hidden) orbs[index].focus({ preventScroll: true })
    tick()
  }
  function lockBackground() {
    if (savedInert) return
    const parent = el.parentElement
    if (!parent) return
    const targets = new Set<HTMLElement>()
    for (const child of Array.from(parent.children)) {
      if (child === el || !(child instanceof HTMLElement)) continue
      targets.add(child)
      for (const control of child.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]',
      )) {
        targets.add(control)
      }
    }
    savedInert = Array.from(targets, (node) => [node, node.inert])
    for (const [node] of savedInert) node.inert = true
  }
  function unlockBackground() {
    if (!savedInert) return
    const entries = savedInert
    savedInert = null
    for (const [node, wasInert] of entries) node.inert = wasInert
  }
  function clearAim() {
    el.classList.remove('aim-up', 'aim-down', 'aim-left', 'aim-right')
    dot.removeAttribute('transform')
  }
  function tabbables() {
    return Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (node) =>
        node.tabIndex >= 0 &&
        !node.hidden &&
        !node.closest('[hidden], [inert]'),
    )
  }
  function onDocumentKeydown(e: KeyboardEvent) {
    if (el.hidden || e.key !== 'Tab') return
    const list = tabbables()
    if (!list.length) {
      e.preventDefault()
      return
    }
    const first = list[0]
    const last = list[list.length - 1]
    const active = document.activeElement
    const pos = active instanceof HTMLElement ? list.indexOf(active) : -1
    if (pos < 0) {
      e.preventDefault()
      ;(e.shiftKey ? last : first).focus({ preventScroll: true })
    } else if (e.shiftKey && pos === 0) {
      e.preventDefault()
      last.focus({ preventScroll: true })
    } else if (!e.shiftKey && pos === list.length - 1) {
      e.preventDefault()
      first.focus({ preventScroll: true })
    }
  }
  const step = (delta: number) => select(index + delta)
  el.querySelector<HTMLButtonElement>('.prev')!.onclick = () => step(-1)
  el.querySelector<HTMLButtonElement>('.next')!.onclick = () => step(1)
  el.querySelector<HTMLButtonElement>('.brush-up')!.onclick = () =>
    stepBrush(-1)
  el.querySelector<HTMLButtonElement>('.brush-down')!.onclick = () =>
    stepBrush(1)
  el.querySelector<HTMLButtonElement>('#apply-colours')!.onclick = () => {
    if (!el.hidden) confirm(INKS[index].ink, brush)
  }
  el.querySelector<HTMLButtonElement>('#cancel-colours')!.onclick = () => {
    if (!el.hidden) cancel()
  }
  el.onclick = (e) => {
    if (e.target === el && !el.hidden) cancel()
  }
  el.onkeydown = (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      stepBrush(e.key === 'ArrowDown' ? 1 : -1)
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      step(e.key === 'ArrowRight' ? 1 : -1)
    }
  }
  return {
    get visible() {
      return !el.hidden
    },
    prepare(ink?: Ink, tool?: Brush) {
      const targetIndex =
        ink === undefined ? index : INKS.findIndex((s) => s.ink === ink)
      const center = targetIndex >= 0 ? targetIndex : index
      queueRelevant(center, tool ?? brush)
    },
    open(ink: Ink, tool: Brush) {
      if (el.hidden) {
        const active = document.activeElement
        previous =
          active instanceof HTMLElement && !el.contains(active) ? active : null
        lockBackground()
        document.addEventListener('keydown', onDocumentKeydown)
      }
      brush = tool
      el.hidden = false
      const idx = INKS.findIndex((s) => s.ink === ink)
      select(idx < 0 ? 0 : idx)
    },
    close() {
      document.removeEventListener('keydown', onDocumentKeydown)
      clearAim()
      if (el.hidden && !savedInert) return
      el.hidden = true
      unlockBackground()
      const restore = previous
      previous = null
      if (restore?.isConnected) restore.focus({ preventScroll: true })
    },
    hint({ axis, aim }: ColourGesture) {
      const radius = 16 / Math.max(1, Math.hypot(aim.x, aim.y))
      dot.setAttribute(
        'transform',
        'translate(' +
          (aim.x * radius).toFixed(1) +
          ' ' +
          (aim.y * radius).toFixed(1) +
          ')',
      )
      el.classList.toggle('aim-up', axis === 'up')
      el.classList.toggle('aim-down', axis === 'down')
      el.classList.toggle('aim-left', axis === -1)
      el.classList.toggle('aim-right', axis === 1)
    },
    step,
    stepBrush,
    commit() {
      if (!el.hidden) confirm(INKS[index].ink, brush)
    },
  }
}
