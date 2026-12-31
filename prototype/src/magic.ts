import type { LitStroke, Point, Ink } from './contract'
import type { SkyLight } from './light-field'
import { StillTip, detect, type Match, type Sketch, type Spell } from './spells'
import { geometry, illustrate, type Charm, type Geometry } from './magic-art'

type Effect = Charm & { shape: Geometry; order: number; settled?: number }
type Request = { parts: LitStroke[]; sketch: Sketch; deadline: number }

const WORKER_TIMEOUT_MS = 1500
const LIVE_LIMIT = 4
const SETTLE_MIN_AGE = 0.36

export function createMagic(
  stage: HTMLCanvasElement,
  strokes: readonly LitStroke[],
  reduced: boolean,
  onMagic: (kind: Spell, p: Point, ink: Ink) => void,
) {
  const canvas = document.createElement('canvas')
  canvas.id = 'magic'
  canvas.setAttribute('aria-hidden', 'true')
  stage.after(canvas)
  const c = canvas.getContext('2d')!
  const still = new StillTip()
  let persistent: Effect[] = []
  let transient: Effect[] = []
  let live: Effect | undefined
  let current: LitStroke | undefined
  let w = 0,
    h = 0,
    clock = 0,
    last = -Infinity
  let dirty = false
  let serial = 0
  let orderSerial = 0
  const waiting = new Map<number, Request>()
  let worker: Worker | undefined
  let watchdog: number | undefined
  let disposed = false
  const lights: SkyLight[] = []
  let backdrop: CanvasRenderingContext2D | null = null
  let bakedCount = 0

  function expired(e: Effect) {
    return clock - e.born >= (e.kind === 'butterfly' ? 10 : 4)
  }

  function changing(e: Effect) {
    // In reduced motion the wings are still between the two fades.
    return e.kind !== 'butterfly' || last - e.born < 0.68 || clock - e.born >= 8.4
  }

  function updateLast() {
    const lastPersistent = persistent[persistent.length - 1]
    const lastTransient = transient[transient.length - 1]
    const latest =
      lastPersistent && lastTransient
        ? lastTransient.order > lastPersistent.order
          ? lastTransient
          : lastPersistent
        : (lastTransient ?? lastPersistent)
    if (latest) canvas.dataset.last = latest.kind
    else delete canvas.dataset.last
  }

  function updateLights() {
    lights.length = 0
    if (w <= 0) return
    for (const e of persistent) {
      const ink = e.parts[e.parts.length - 1].ink
      const power =
        e.kind === 'star' ? 2.2 * e.power : e.kind === 'galaxy' ? 1.6 : 0.8
      lights.push({ x: e.shape.x / w, ink, power })
    }
  }

  function invalidateBackdrop() {
    bakedCount = 0
  }

  function add(kind: Spell, parts: LitStroke[], power = 1, born = clock) {
    const e: Effect = {
      kind,
      parts,
      power,
      born,
      order: ++orderSerial,
      shape: geometry(parts, w, h),
    }
    const temporary = kind === 'meteors' || kind === 'butterfly'
    if (temporary) transient.push(e)
    else {
      persistent.push(e)
      updateLights()
    }
    updateLast()
    dirty = true
    // Ritual.end clears drawing only after synchronous detection and held stars.
    queueMicrotask(() => {
      if (disposed || !(temporary ? transient : persistent).includes(e))
        return
      onMagic(
        kind,
        { x: e.shape.x / w, y: e.shape.y / h },
        parts[parts.length - 1].ink,
      )
    })
  }
  function cancelWatchdog() {
    if (watchdog !== undefined) window.clearTimeout(watchdog)
    watchdog = undefined
  }
  function watchOldest() {
    if (watchdog !== undefined || !worker) return
    const oldest = waiting.values().next().value
    if (!oldest) return
    // New submissions never extend an older request's deadline. If it was
    // answered or undone, wake only for the remaining time of the next one.
    watchdog = window.setTimeout(() => {
      watchdog = undefined
      const pending = waiting.values().next().value
      if (pending && pending.deadline <= performance.now()) fallback()
      else watchOldest()
    }, Math.ceil(oldest.deadline - performance.now()))
  }
  function result(id: number, match: Match | null) {
    const request = waiting.get(id)
    waiting.delete(id)
    if (!waiting.size) cancelWatchdog()
    if (!request || !match) return
    const parts = request.parts.slice(-match.count)
    if (
      parts.every(
        (p) =>
          strokes.includes(p) &&
          !persistent.some((e) => e.parts.includes(p)) &&
          !transient.some((e) => e.parts.includes(p)),
      )
    )
      add(match.kind, parts)
  }
  function stopWorker() {
    cancelWatchdog()
    const active = worker
    worker = undefined
    if (!active) return
    active.onmessage = null
    active.onerror = null
    active.onmessageerror = null
    active.terminate()
  }
  function fallback() {
    stopWorker()
    for (const [id, request] of waiting) result(id, detect(request.sketch))
  }
  try {
    worker = new Worker(new URL('./spells.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.onmessage = ({ data }) => result(data.id, data.match)
    worker.onerror = (event) => {
      event.preventDefault()
      fallback()
    }
    worker.onmessageerror = fallback
  } catch {
    fallback()
  }

  function sync() {
    const retained = (p: LitStroke) => strokes.includes(p)
    const prevPersistent = persistent.length
    const prevTransient = transient.length
    let settledRemoved = false
    const nextPersistent: Effect[] = []
    for (let i = 0; i < persistent.length; i++) {
      const e = persistent[i]
      if (e.parts.every(retained)) nextPersistent.push(e)
      else if (i < bakedCount) settledRemoved = true
    }
    persistent = nextPersistent
    transient = transient.filter((e) => e.parts.every(retained))
    for (const [id, request] of waiting)
      if (!retained(request.parts[request.parts.length - 1])) waiting.delete(id)
    if (!waiting.size) cancelWatchdog()
    if (persistent.length !== prevPersistent) {
      const nextSplit = Math.max(0, persistent.length - LIVE_LIMIT)
      for (let i = nextSplit; i < persistent.length; i++) {
        const e = persistent[i]
        if (e.settled !== undefined) {
          e.born += clock - e.settled
          e.settled = undefined
        }
      }
      if (settledRemoved || nextSplit < bakedCount) invalidateBackdrop()
      updateLights()
      updateLast()
      dirty = true
    } else if (transient.length !== prevTransient) {
      updateLast()
      dirty = true
    }
  }
  function finish(commit: boolean) {
    const stroke = current
    current = undefined
    still.cancel()
    const held = live
    live = undefined
    if (held) dirty = true
    if (!commit || !stroke) return
    if (held) {
      add('star', [stroke], held.power, held.born)
      return
    }
    if (stroke.samples.length < 2) return
    const parts = strokes.slice(-3)
    const paths = parts.map((s) =>
      (s.fitted ?? s.samples).map((p) => ({ x: p.x * w, y: p.y * h })),
    )
    const sketch = { paths, unit: Math.min(w, h) }
    const id = ++serial
    waiting.set(id, {
      parts,
      sketch,
      deadline: performance.now() + WORKER_TIMEOUT_MS,
    })
    if (worker) {
      try {
        worker.postMessage({ id, sketch })
        watchOldest()
      } catch {
        fallback()
      }
    } else result(id, detect(sketch))
  }
  return {
    lights,
    get printMargin() {
      return persistent.some((e) => e.kind === 'aurora')
        ? 104
        : persistent.some((e) => e.kind === 'star')
          ? 76
          : 54
    },
    resize(width: number, height: number, limit: number) {
      w = width
      h = height
      const ratio = Math.min(
        devicePixelRatio,
        1.5,
        Math.min(limit, 1560) / Math.max(w, h),
      )
      canvas.width = Math.round(w * ratio)
      canvas.height = Math.round(h * ratio)
      c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
      for (const e of persistent) e.shape = geometry(e.parts, w, h)
      for (const e of transient) e.shape = geometry(e.parts, w, h)
      if (live) live.shape = geometry(live.parts, w, h)
      invalidateBackdrop()
      updateLights()
      updateLast()
      dirty = true
    },
    begin(p: Point, camera: boolean, touch: boolean) {
      current = strokes[strokes.length - 1]
      still.begin(p, performance.now(), camera, touch)
      sync()
    },
    move(p: Point) {
      still.move(p, w, h)
      if (live && !still.power(performance.now())) {
        live = undefined
        dirty = true
      }
    },
    finish,
    sync,
    clear() {
      finish(false)
      cancelWatchdog()
      waiting.clear()
      persistent = []
      transient = []
      backdrop = null
      bakedCount = 0
      updateLights()
      updateLast()
      dirty = true
    },
    frame(
      now: number,
      dt: number,
      lite: boolean,
      ambientDue: boolean,
      transitioning: boolean,
    ) {
      clock += dt
      const power = still.power(now)
      if (current && !transitioning && power > 0) {
        if (!live)
          live = {
            parts: [current],
            kind: 'star',
            power,
            born: clock,
            order: 0,
            shape: geometry([current], w, h),
          }
        live.power = power
        dirty = true
      }
      // Defer background shimmer by at most one display frame on busy ticks.
      // Never delay direct feedback, resize, Undo or Clear.
      // A deferred tick must not repaint the wings after a hold has begun.
      if (!dirty && dt === 0) return
      const hasEffects = persistent.length > 0 || transient.length > 0
      const interval = 1 / (lite ? 15 : 26)
      if (
        !dirty &&
        (!hasEffects || clock - last < interval + (ambientDue ? 0.012 : 0))
      )
        return
      if (!dirty && reduced && !transient.some(changing)) return
      dirty = false
      last = clock
      if (transient.length && transient.some(expired)) {
        transient = transient.filter((e) => !expired(e))
        updateLast()
      }
      c.clearRect(0, 0, w, h)
      // Keep the last four persistent decorations live independently of
      // temporary effects. Older persistent decorations settle near their
      // current appearance into a single cached layer.
      const split = Math.max(0, persistent.length - LIVE_LIMIT)
      if (split > 0) {
        backdrop ??= document.createElement('canvas').getContext('2d')!
        if (
          backdrop.canvas.width !== canvas.width ||
          backdrop.canvas.height !== canvas.height
        ) {
          backdrop.canvas.width = canvas.width
          backdrop.canvas.height = canvas.height
          bakedCount = 0
        }
        if (bakedCount === 0) {
          backdrop.setTransform(c.getTransform())
          backdrop.clearRect(0, 0, w, h)
        }
        if (bakedCount < split) {
          backdrop.setTransform(c.getTransform())
          for (let i = bakedCount; i < split; i++) {
            const e = persistent[i]
            e.settled ??= Math.max(clock, e.born + SETTLE_MIN_AGE)
            illustrate(backdrop, e, e.shape, w, h, e.settled, reduced, lite)
          }
          bakedCount = split
        }
        c.drawImage(backdrop.canvas, 0, 0, w, h)
      }
      for (let i = split; i < persistent.length; i++) {
        const e = persistent[i]
        illustrate(c, e, e.shape, w, h, clock, reduced, lite)
      }
      for (const e of transient) {
        illustrate(c, e, e.shape, w, h, clock, reduced, lite)
      }
      if (live) illustrate(c, live, live.shape, w, h, clock, reduced, lite)
    },
    print(ctx: CanvasRenderingContext2D) {
      for (const e of persistent) {
        const at = e.settled ?? Math.max(clock, e.born + SETTLE_MIN_AGE)
        illustrate(ctx, e, e.shape, w, h, at, reduced, false)
      }
    },
    dispose() {
      disposed = true
      stopWorker()
      waiting.clear()
      still.cancel()
      canvas.remove()
    },
  }
}
