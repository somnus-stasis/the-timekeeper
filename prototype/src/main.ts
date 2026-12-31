import './night.css'
import { WebGLRenderer, OrthographicCamera, Scene, Mesh } from 'three'
import { createPaint } from './paint'
import { createHud, INKS } from './hud'
import { createColours } from './colours'
import { ColourGesture, palmCentre } from './colour-gesture'
import { mapFinger } from './gesture'
import './palette.css'
import { createNavigation } from './navigation'
import { Guide } from './guide'
import { createMagicGuide, drawingTip } from './magic-guide'
import { createNight } from './night'
import { createLighting } from './lighting'
import { Camera } from './camera'
import { Ritual } from './ritual'
import { Sound } from './sound'
import { Ending } from './ending'
import { createCinema } from './cinema'
import { printInk } from './print'
import { createMagic } from './magic'
import type { Brush, Ink, Mode, Point, Status } from './contract'

const stage = document.querySelector<HTMLCanvasElement>('#stage')!
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const night = createNight(reduced)
// Brush shaders already feather their edges. Avoid a full-screen MSAA resolve.
const gl = stage.getContext('webgl2', {
  alpha: true,
  antialias: false,
  depth: false,
})
if (!gl) {
  stage.remove()
  const message = document.createElement('p')
  message.id = 'unsupported'
  message.textContent =
    'Painting needs WebGL 2. Enable graphics acceleration in your browser and reload.'
  document.body.append(message)
} else run(gl)
document.dispatchEvent(new Event('skyready'))

function run(context: WebGL2RenderingContext) {
  const renderer = new WebGLRenderer({
    canvas: stage,
    context,
    alpha: true,
    antialias: false,
  })
  renderer.setClearColor(0, 0)
  const view = new OrthographicCamera(0, innerWidth, innerHeight, 0, 0.1, 2000)
  view.position.z = 1000
  const scene = new Scene()
  const paint = createPaint(reduced)
  const lighting = createLighting(paint.strokes, night, reduced)
  scene.add(lighting.mesh, paint.group)
  // All ink meshes start hidden. Compile their programs together, then prime
  // the pooled vertex buffers and draw state without adding a real stroke.
  let primeInk = false
  function prepareInk() {
    // If parallel compilation is unavailable the renderer compiles on draw.
    void renderer.compileAsync(scene, view).then(
      () => { primeInk = true },
      () => { primeInk = false },
    )
  }
  function primeBuffers() {
    const hidden = paint.group.children.filter(
      (obj): obj is Mesh => obj instanceof Mesh && !obj.visible,
    )
    const counts = hidden.map((mesh) => mesh.geometry.drawRange.count)
    renderer.setScissor(0, 0, 1, 1)
    renderer.setScissorTest(true)
    try {
      for (const mesh of hidden) {
        mesh.visible = true
        mesh.geometry.drawRange.count = 6
      }
      renderer.render(scene, view)
    } finally {
      hidden.forEach((mesh, i) => {
        mesh.visible = false
        mesh.geometry.drawRange.count = counts[i]
      })
      renderer.setScissorTest(false)
      primeInk = false
    }
  }
  const sound = new Sound(),
    camera = new Camera()
  const guide = new Guide()
  const ending = new Ending()
  const colourGesture = new ColourGesture()
  const magic = createMagic(stage, paint.strokes, reduced, (kind, p, ink) => {
    if (ending.active) return
    lighting.burst(p, ink)
    if (game.drawing || game.charging || colours.visible) return
    message = {
      galaxy: 'A galaxy begins to turn.',
      constellation: 'Your heart became a constellation.',
      meteors: 'Look up for a meteor shower.',
      butterfly: 'Your butterfly takes flight.',
      aurora: 'An aurora follows your wave.',
      star: 'A new star shines.',
    }[kind]
    until = performance.now() + 1900
    sound.play('select')
  })
  let brush: Brush = 'stardust'
  const nav = createNavigation(() => {
    game.cursor = lastDraw ?? { x: 0.5, y: 0.34 }
    game.hold(performance.now())
    game.release()
  })
  const game = new Ritual({
    begin(p, i) {
      markNumber++
      paint.begin(p, i, brush)
      magic.begin(p, mode === 'camera', mode === 'pointer' && touch)
      lighting.changed()
      guide.event('draw')
      sound.play('ink')
    },
    move(p) {
      paint.move(p)
      magic.move(p)
      sound.play('ink')
    },
    end(commit) {
      paint.end()
      magic.finish(commit)
      lighting.changed()
    },
    burst(p, i) {
      guide.event('burst')
      paint.burst(p, i)
      lighting.burst(p, i)
      night.release()
      sound.play('burst')
    },
  })
  let mode: Mode = 'pointer',
    pointer: number | null = null,
    message = '',
    until = 0,
    touch = false,
    held = false
  let previous: Status | undefined
  // The paint pool retains 32 strokes, but new strokes still advance the tips.
  let markNumber = 0
  let waitForVRelease = false
  let lastDraw: Point | null = null
  let landmarks: Point[] = []
  let previewPoints: Point[] = []
  let lastPreview = -Infinity
  let lastResult = -Infinity
  let previewFollow = 16
  let slowSamples = 0
  let lightMode = false
  let constrained = false
  let renderCap = 2200
  let samples = 0,
    delayed = 0,
    windowAge = 0
  function resolution() {
    samples = delayed = windowAge = 0
    const limit = constrained ? 900 : lightMode ? 1150 : renderCap
    document.body.toggleAttribute('data-lite', limit <= 1150)
    night.resize(limit <= 1150)
    lighting.resize(innerWidth, innerHeight)
    magic.resize(innerWidth, innerHeight, limit)
    const ratio = Math.min(
      devicePixelRatio,
      lightMode ? 1.15 : 1.65,
      limit / Math.max(innerWidth, innerHeight),
    )
    // setPixelRatio also resizes the drawing buffer. Apply both dimensions
    // and density in one operation, and leave an unchanged buffer alone.
    if (
      renderer.getPixelRatio() !== ratio ||
      stage.width !== Math.floor(innerWidth * ratio) ||
      stage.height !== Math.floor(innerHeight * ratio)
    ) renderer.setDrawingBufferSize(innerWidth, innerHeight, ratio)
  }
  function preview(now: number) {
    if (now - lastPreview < 30) return
    const a = 1 - Math.exp(-(now - lastPreview) / previewFollow)
    lastPreview = now
    if (now - lastResult > 260) landmarks = []
    if (previewPoints.length !== landmarks.length) {
      previewPoints = landmarks.map(({ x, y }) => ({ x, y }))
    } else {
      for (let i = 0; i < landmarks.length; i++) {
        const point = previewPoints[i],
          next = landmarks[i]
        point.x += (next.x - point.x) * a
        point.y += (next.y - point.y) * a
      }
    }
    hud.preview(camera.video, previewPoints)
  }
  function stop(reason = '') {
    handbook.close()
    waitForVRelease = false
    cinema.cancel()
    dismissColours()
    guide.close()
    nav.reset()
    if (lightMode || constrained) {
      lightMode = false
      constrained = false
      resolution()
    }
    slowSamples = 0
    mode = 'pointer'
    landmarks = []
    previewPoints = []
    lastPreview = lastResult = -Infinity
    camera.stop()
    game.reset()
    message = reason
    until = reason ? performance.now() + 3200 : 0
    update()
  }
  let readyHintUntil = 0
  function guidance() {
    if (game.charging)
      return mode === 'camera'
        ? 'Open your palm to release.'
        : 'Release to light up the sky.'
    if (mode === 'starting') return 'Waking up the camera…'
    const now = performance.now()
    if (now < until) return message
    if (game.count && !game.drawing && !nav.active && now < readyHintUntil)
      return '“Ready for 2027” starts the countdown.'
    const tip = drawingTip(markNumber)
    if (mode === 'camera') {
      if (nav.active)
        return nav.label
          ? 'Hold to select · ' + nav.label
          : 'Hold the V still for colours and brushes.'
      if (game.drawing) return 'Open your palm to stop drawing.'
      if (game.hand.pose === 'open' && game.count)
        return tip ?? 'Make a fist to gather light.'
      return 'One finger paints. Hold a V for colours and brushes.'
    }
    return game.count
      ? (tip ?? 'Hold the fireworks button, then let go.')
      : 'Drag to paint the sky.'
  }
  function update() {
    const ready =
      !ending.active &&
      game.count > 0 &&
      (game.count > 1 || !game.drawing) &&
      !game.charging &&
      mode !== 'starting' &&
      !colours.visible
    if (ready && !readyHintUntil && !guide.active)
      readyHintUntil = performance.now() + 5200
    cinema.showReady(ready)
    if (game.charging !== held) {
      held = game.charging
      sound.hold(held)
      const sky = document.getElementById('night')!
      if (held) {
        const { x, y } = game.cursor ?? { x: 0.5, y: 0.32 }
        sky.style.setProperty('--origin-x', x * 100 + '%')
        sky.style.setProperty('--origin-y', y * 100 + '%')
        const far = Math.hypot(
          Math.max(x, 1 - x) * innerWidth,
          Math.max(y, 1 - y) * innerHeight,
        )
        sky.style.setProperty('--reach', String(far / 215))
        guide.event('charge')
        sound.play('charge')
      }
      sky.toggleAttribute('data-frozen', held)
    }
    const state: Status = {
      mode,
      pose: game.hand.pose,
      muted: sound.muted,
      canUndo: game.count > 0,
      ink: game.ink,
      brush,
      guide: guide.text,
      message: guidance(),
    }
    if (
      !previous ||
      previous.mode !== mode ||
      previous.pose !== state.pose ||
      previous.muted !== state.muted ||
      previous.canUndo !== state.canUndo ||
      previous.ink !== state.ink ||
      previous.brush !== brush ||
      previous.guide !== state.guide ||
      previous.message !== state.message
    ) {
      previous = state
      hud.update(state)
    }
  }
  function selected(label: string) {
    message = label
    until = performance.now() + 1050
    sound.unlock()
    sound.play('select')
  }
  function chooseInk(ink: Ink) {
    game.end(false)
    game.ink = ink
    guide.event('pick')
    selected(INKS.find((s) => s.ink === ink)!.label)
    update()
  }
  function dismissColours() {
    colourGesture.dismiss()
    if (!colours.visible) return
    colours.close()
    nav.reset()
    game.reset()
  }
  function showColours() {
    nav.reset()
    game.reset()
    pointer = null
    guide.event('navigate')
    colours.open(game.ink, brush)
    colours.hint(colourGesture)
  }
  window.addEventListener('keydown', (e) => {
    if (handbook.dialog.open) return
    if (e.key === 'Escape' && ending.active) return leaveEnding()
    if (e.key === 'Escape') dismissColours()
  })
  const hud = createHud(document.getElementById('hud')!, {
    guide() {
      if (ending.active || colours.visible || game.charging) return
      until = 0
      if (guide.active) guide.close()
      else {
        pointer = null
        game.reset()
        colourGesture.reset()
        nav.setLayer(handbook.dialog)
        handbook.open(mode !== 'pointer')
      }
      sound.unlock()
      sound.play('select')
      update()
    },
    camera() {
      if (mode !== 'pointer') return stop()
      sound.unlock()
      pointer = null
      game.reset()
      mode = 'starting'
      colours.prepare(game.ink, brush)
      until = 0
      if (guide.active) {
        guide.close()
        guide.toggle(mode)
      }
      update()
      void camera.start((pose, points, now) => {
        mode = 'camera'
        if (!lightMode && lastResult !== -Infinity) {
          slowSamples = Math.max(
            0,
            slowSamples + (now - lastResult > 72 ? 1 : -1),
          )
          if (slowSamples >= 4 && !game.charging && ending.phase !== 'wish') {
            lightMode = true
            resolution()
          }
        }
        previewFollow = Math.max(10, Math.min(34, (now - lastResult) * 0.38))
        lastResult = now
        landmarks = points
        if (ending.active) {
          ending.hand(pose, points.length === 21, now)
          return
        }
        if (handbook.dialog.open) {
          // Only the V can select a lesson. A pointing hand never leaves ink here.
          waitForVRelease = pose === 'navigate'
          nav.sample(waitForVRelease ? 'navigate' : 'idle', points, now)
          return
        }
        if (waitForVRelease && pose === 'navigate') return
        waitForVRelease = false
        const tip = points[8]
        const overTools =
          !colours.visible &&
          pose === 'navigate' &&
          !!tip &&
          nav.overUI(mapFinger(tip))
        const change = colourGesture.sample(
          pose,
          tip,
          now,
          overTools,
          palmCentre(points),
        )
        if (change === 'show') showColours()
        if (colours.visible) {
          if (change === 'confirm') colours.commit()
          else if (change === 'cancel') dismissColours()
          else {
            if (typeof change === 'number') colours.step(change)
            if (change === 'up' || change === 'down')
              colours.stepBrush(change === 'down' ? 1 : -1)
            colours.hint(colourGesture)
          }
          return
        }
        const navigating = nav.sample(pose, points, now)
        if (ending.active || handbook.dialog.open) return
        if (camera.video.srcObject === null) return
        if (navigating) {
          game.cancel()
          if (pose !== 'navigate' || overTools) game.end(false)
          if (pose === 'navigate' && nav.aiming) guide.event('navigate')
        }
        if (pose === 'open') guide.event('stop')
        game.sample(navigating ? 'navigate' : pose, points, now)
        if (game.drawing) lastDraw = game.cursor
        update()
      }, stop)
    },
    sound() {
      sound.toggle()
      if (!sound.muted) sound.play('select')
      update()
    },
    undo() {
      game.end(false)
      if (game.count) {
        game.count--
        markNumber = game.count ? markNumber - 1 : 0
        if (!game.count) readyHintUntil = 0
        lastDraw = null
        paint.undo()
        magic.sync()
        lighting.clear()
        selected('Stroke undone')
      }
      update()
    },
    clear() {
      game.reset()
      game.count = 0
      markNumber = readyHintUntil = 0
      lastDraw = null
      paint.clear()
      magic.clear()
      lighting.clear()
      selected('Sky cleared')
      update()
    },
    ink: chooseInk,
    brush(b) {
      game.end(false)
      brush = b
      guide.event('pick')
      selected(b[0].toUpperCase() + b.slice(1))
      update()
    },
    charge(active) {
      if (active) {
        sound.unlock()
        game.cancel()
        game.cursor = lastDraw ?? { x: 0.5, y: 0.32 }
        game.hold(performance.now())
      } else game.release()
      update()
    },
    cancelCharge() {
      game.cancel()
      update()
    },
  })
  const handbook = createMagicGuide(reduced, (action, tip) => {
    nav.setLayer(document.body)
    if (action === 'stop') return stop()
    if (action === 'practice') guide.toggle(mode)
    if (action === 'try') {
      message = tip
      until = performance.now() + 5200
    }
    update()
  })
  const colours = createColours(
    (ink, tool) => {
      dismissColours()
      brush = tool
      chooseInk(ink)
    },
    dismissColours,
    () => sound.play('select'),
  )
  const cinema = createCinema(
    ending,
    paint.strokes,
    reduced,
    () => {
      if (
        ending.active ||
        !paint.strokes.length ||
        game.charging ||
        mode === 'starting'
      )
        return
      sound.unlock()
      guide.close()
      dismissColours()
      pointer = null
      nav.reset()
      game.reset()
      ending.start()
      update()
    },
    leaveEnding,
    () => sound.unlock(),
    () =>
      printInk(
        renderer,
        paint,
        innerWidth,
        innerHeight,
        magic.print,
        magic.printMargin,
      ),
    night.artwork,
    restart,
  )
  function restart() {
    leaveEnding()
    markNumber = readyHintUntil = 0
    game.count = 0
    game.ink = 'gold'
    brush = 'stardust'
    lastDraw = null
    paint.clear()
    magic.clear()
    lighting.clear()
    night.reset()
    delete stage.dataset.brush
    update()
    document
      .querySelector<HTMLButtonElement>('#guide')
      ?.focus({ preventScroll: true })
  }
  function leaveEnding() {
    if (!ending.active) return
    ending.exit()
    sound.ending('paint', 0, 0)
    cinema.reset()
    stop()
  }
  let celebrating = false
  let gathering = false
  const point = (e: PointerEvent) => ({
    x: Math.max(0, Math.min(1, e.clientX / innerWidth)),
    y: Math.max(0, Math.min(1, e.clientY / innerHeight)),
  })
  stage.onpointerdown = (e) => {
    if (
      handbook.dialog.open ||
      ending.active ||
      !e.isPrimary ||
      e.button !== 0 ||
      game.charging ||
      mode !== 'pointer'
    )
      return
    until = 0
    pointer = e.pointerId
    touch = e.pointerType === 'touch'
    stage.setPointerCapture(pointer)
    game.begin(point(e))
    lastDraw = game.cursor
    update()
    sound.startInk()
  }
  stage.onpointermove = (e) => {
    if (handbook.dialog.open || ending.active || mode !== 'pointer' || !e.isPrimary || game.charging)
      return
    if (pointer !== null && e.pointerId !== pointer) return
    if (pointer !== null && nav.overUI(point(e))) {
      game.end(false)
      return
    }
    game.move(point(e))
    if (game.drawing) lastDraw = game.cursor
    stage.dataset.brush = 'active'
  }
  const end = (e: PointerEvent) => {
    if (pointer !== e.pointerId) return
    if (e.type === 'pointerup' && game.drawing && !nav.overUI(point(e)))
      game.move(point(e))
    pointer = null
    game.end(e.type === 'pointerup' && !nav.overUI(point(e)))
    if (e.type === 'pointerup') sound.resume()
    update()
    if (e.pointerType !== 'mouse') game.cursor = null
  }
  stage.onpointerup = stage.onpointercancel = stage.onlostpointercapture = end
  stage.onpointerleave = () => {
    if (pointer === null && mode === 'pointer' && !game.charging)
      game.cursor = null
    delete stage.dataset.brush
  }
  function resize() {
    dismissColours()
    nav.reset()
    pointer = null
    lastDraw = null
    game.reset()
    renderCap = 2200
    constrained = false
    view.right = innerWidth
    view.top = innerHeight
    view.updateProjectionMatrix()
    paint.resize(innerWidth, innerHeight)
    resolution()
    cinema.size()
  }
  resize()
  prepareInk()
  window.addEventListener('resize', resize)
  let previousTime = performance.now()
  let ambientTime = 0
  function render(now: number) {
    const elapsed = Math.max(0, (now - previousTime) / 1000)
    const dt = Math.min(0.08, elapsed)
    previousTime = now
    ending.advance(elapsed, now)
    const wishing = ending.phase === 'wish'
    const release = ending.phase === 'release'
    if (release && !celebrating) {
      stop()
      night.release()
      lighting.burst({ x: 0.5, y: 0.39 }, game.ink)
    }
    celebrating = release
    if (ending.owner && !gathering) sound.play('charge')
    gathering = !!ending.owner
    if (ending.active) {
      sound.ending(ending.phase, ending.age, ending.seconds)
      if (cinema.showingCard) return
      cinema.frame(now, mode)
    }
    if (mode === 'camera') {
      if (colourGesture.expired(now)) dismissColours()
      game.advance(now, dt)
      if (game.drawing) lastDraw = game.cursor
      nav.frame(now, dt)
      preview(now)
    }
    if (handbook.dialog.open) handbook.frame(now)
    update()
    const charge = game.strength(now)
    // Slow presentation can happen even with fast hand detection. Only step
    // down on sustained load. A resize would redraw the frozen decorations
    // at a different density, so defer adaptive changes until release.
    const low = lightMode || renderCap === 1150
    if (
      !constrained &&
      !game.charging &&
      !wishing &&
      (paint.strokes.length || mode === 'camera')
    ) {
      windowAge += dt
      samples++
      if (dt > 0.025) delayed++
      if (windowAge >= 1.8) {
        if (low && delayed >= 10 && delayed / samples > 0.18) {
          // At the lowest regular tier, leave extra headroom for inference
          // and compositing only when frames are still frequently missed.
          constrained = true
          resolution()
        } else if (!low && delayed >= 6 && delayed / samples > 0.08) {
          // Skip a no-op tier on screens already below 1600 physical pixels.
          const nativeEdge = Math.max(innerWidth, innerHeight) * Math.min(devicePixelRatio, 1.65)
          renderCap = renderCap === 2200 && nativeEdge > 1600 ? 1600 : 1150
          resolution()
        }
        samples = delayed = windowAge = 0
      }
    }
    ambientTime += dt
    // Keep the brush at display cadence. The distant scene can update less often.
    const ambientDue = night.needsFrame || ambientTime >= (constrained ? 1 / 18 : low ? 1 / 24 : 1 / 31)
    const pan =
      ending.phase === 'countdown'
        ? Math.min(1, ending.age / 8.8)
        : ending.active
          ? 1
          : 0
    const freeze = wishing ? 1 : charge
    night.motion(dt, game.cursor, freeze, pan)
    if (ambientDue) {
      night.frame(freeze, lighting, lightMode || renderCap < 2200)
      ambientTime = 0
    }
    magic.frame(
      now,
      wishing || game.charging ? 0 : elapsed,
      low,
      ambientDue,
      game.transitioning,
    )
    paint.frame(
      wishing ? 0 : dt,
      nav.active ? null : game.cursor,
      charge,
      game.ink,
    )
    lighting.frame(
      wishing ? 0 : dt,
      game.cursor,
      game.ink,
      game.drawing,
      charge,
      low,
      magic.lights,
      release ? ending.age : undefined,
    )
    if (primeInk) primeBuffers()
    renderer.render(scene, view)
  }
  renderer.setAnimationLoop(render)
  function pause() {
    pointer = null
    stop()
    sound.pause()
    renderer.setAnimationLoop(null)
  }
  function resume() {
    if (!document.hidden && !context.isContextLost()) {
      previousTime = performance.now()
      sound.resume()
      renderer.setAnimationLoop(render)
    }
  }
  document.addEventListener('visibilitychange', () =>
    document.hidden ? pause() : resume(),
  )
  window.addEventListener('pagehide', pause)
  window.addEventListener('pageshow', resume)
  window.addEventListener('blur', () => {
    cinema.cancel()
    dismissColours()
    nav.reset()
    pointer = null
    game.reset()
  })
  stage.addEventListener('webglcontextlost', () => {
    pause()
    const message = document.createElement('dialog')
    message.id = 'graphics-lost'
    message.setAttribute('aria-labelledby', 'graphics-note')
    message.innerHTML = '<p id="graphics-note">Graphics paused. Waiting for the sky to return…</p><a href="">Reload and start over</a>'
    message.oncancel = (event) => event.preventDefault()
    document.body.append(message)
    message.showModal()
  })
  stage.addEventListener('webglcontextrestored', () => {
    const message = document.querySelector<HTMLDialogElement>('#graphics-lost')
    message?.close()
    message?.remove()
    prepareInk()
    resume()
  })
  import.meta.hot?.dispose(() => {
    pause()
    handbook.dialog.remove()
    paint.dispose()
    magic.dispose()
    night.dispose()
    lighting.dispose()
    renderer.dispose()
  })
  update()
}
