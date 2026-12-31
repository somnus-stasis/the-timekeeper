import './hud.css'
import './consent.css'
import type { Brush, Controls, Hud, Ink, Mode, Point, Status } from './contract'

export const INKS: { ink: Ink; label: string }[] = [
  { ink: 'gold', label: 'Stardust Gold' },
  { ink: 'rose', label: 'Sakura Rose' },
  { ink: 'violet', label: 'Cosmic Violet' },
  { ink: 'blue', label: 'Celestial Blue' },
  { ink: 'mint', label: 'Aurora Mint' },
  { ink: 'silver', label: 'Moonlight Silver' },
  { ink: 'prism', label: 'Prism' },
]

// MediaPipe hand landmark connections (21 points).
const BONES: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
]
const INDEX_TIP = 8

const svg = (body: string, box = '0 0 24 24') =>
  `<svg class="hud-icon" viewBox="${box}" aria-hidden="true" focusable="false">${body}</svg>`

const ICON = {
  camera: svg(
    '<path d="M4 8.6A1.6 1.6 0 0 1 5.6 7h2.1l1.4-2h5.8l1.4 2h2.1A1.6 1.6 0 0 1 20 8.6v8.8a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 17.4z"/><circle cx="12" cy="12.8" r="3.3"/>',
  ),
  wave: svg(
    [3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36]
      .map((x, i) => {
        const h = [2, 4, 6, 9, 13, 19, 13, 8, 11, 6, 4, 2][i]
        return `<line class="hud-bar" style="--i:${i}" x1="${x}" x2="${x}" y1="${12 - h / 2}" y2="${12 + h / 2}"/>`
      })
      .join('') + '<line class="hud-mute" x1="8" y1="21" x2="32" y2="3"/>',
    '0 0 40 24',
  ),
  undo: svg(
    '<path d="M9.5 6.5 5 11l4.5 4.5"/><path d="M5.5 11H14a4.5 4.5 0 0 1 0 9h-2.5"/>',
  ),
  trash: svg(
    '<path d="M4.5 7h15"/><path d="M9.5 7V4.8h5V7"/><path d="m6.8 7 .9 12.2h8.6L17.2 7"/><path d="M10.4 10.6v5.4M13.6 10.6v5.4"/>',
  ),
  star: svg(
    '<path class="hud-fill" d="M12 2.2c.55 5 2.6 7.3 7.6 7.8-5 .55-7.05 2.8-7.6 7.8-.55-5-2.6-7.25-7.6-7.8 5-.5 7.05-2.8 7.6-7.8z"/><path class="hud-fill" d="M19 15.4c.2 1.9 1 2.8 2.8 3-1.9.2-2.6 1-2.8 2.9-.2-1.9-1-2.7-2.8-2.9 1.9-.2 2.6-1.1 2.8-3z"/>',
  ),
  eye: svg(
    '<path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/><path class="hud-slash" d="M4.5 4.5l15 15"/>',
  ),
}

const CAMERA_LABEL: Record<Mode, string> = {
  pointer: 'Use camera',
  starting: 'Cancel camera',
  camera: 'Stop camera',
}

export const BRUSHES = [
  ['Stardust', ICON.star],
  [
    'Aurora',
    svg(
      '<path d="M2 9Q7 1 12 7T22 5M2 14Q7 6 12 12T22 10M2 19Q7 11 12 17T22 15"/>',
    ),
  ],
  [
    'Nebula',
    svg(
      '<ellipse cx="12" cy="12" rx="11" ry="5" transform="rotate(-32 12 12)"/><circle cx="12" cy="12" r="3"/><path d="M4 4h.1M20 20h.1"/>',
    ),
  ],
  [
    'Constellation',
    svg(
      '<path d="M4 15 9 6l6 12 5-9"/><g fill="currentColor"><circle cx="4" cy="15" r="1.7"/><circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="18" r="1.7"/><circle cx="20" cy="9" r="1.7"/></g>',
    ),
  ],
] as const

function template(): string {
  const brushes = BRUSHES.map(
    ([label, icon]) =>
      `<button type="button" class="hud-brush" data-brush="${label.toLowerCase()}" title="${label}" aria-label="${label}" aria-pressed="false">${icon}<span>${label}</span></button>`,
  ).join('')
  const swatches = INKS.map(
    ({ ink, label }) =>
      `<button type="button" class="hud-swatch" role="radio" aria-checked="false" tabindex="-1" data-ink="${ink}" aria-label="${label}" title="${label}"><span class="hud-swatch-dot" aria-hidden="true"></span></button>`,
  ).join('')
  return `
  <header class="hud-top">
    <h1 class="hud-brand"><img class="hud-brand-mark" src="/hourglass.svg" alt="" width="32" height="32" draggable="false"><span>The Timekeeper</span></h1>
    <div class="hud-tools">
      <button type="button" id="guide" class="hud-pill" aria-label="Magic Guide" title="Magic Guide" aria-controls="magic-guide" aria-pressed="false">${svg('<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2.2Q12 12.4 12 14m0 2.6v.2"/>')}</button>
      <button type="button" id="camera" class="hud-pill hud-camera" title="Use camera">
        <span class="hud-camera-glyph">${ICON.camera}<span class="hud-spinner" aria-hidden="true"></span></span>
        <span class="hud-camera-text">Use camera</span>
        <span class="hud-camera-short">Camera</span>
      </button>
      <button type="button" id="sound" class="hud-pill hud-sound" aria-label="Sound" aria-pressed="true" title="Sound on">${ICON.wave}</button>
    </div>
  </header>
  <div class="hud-bottom">
    <section class="hud-preview" aria-label="Camera preview" hidden>
      <canvas class="hud-preview-canvas" role="img" aria-label="Mirrored camera preview with your hand outline"></canvas>
      <span class="hud-live" aria-hidden="true"></span>
      <span class="hud-preview-note" aria-hidden="true">Starting camera…</span>
      <button type="button" class="hud-privacy" aria-pressed="false" aria-label="Hide camera video, show hand outline only" title="Hide camera video">${ICON.eye}</button>
    </section>
    <div class="hud-dock">
      <p class="hud-message" aria-live="polite"></p>
      <div class="hud-palette">
      <div class="hud-brushes" role="group" aria-label="Brush">${brushes}</div>
      <div class="hud-actions">
        <button type="button" id="undo" class="hud-icon-btn" aria-label="Undo last stroke" title="Undo" aria-disabled="true">${ICON.undo}</button>
        <span class="hud-sep" aria-hidden="true"></span>
        <div class="hud-swatches" role="radiogroup" aria-label="Ink colour">${swatches}</div>
        <span class="hud-sep" aria-hidden="true"></span>
        <button type="button" id="clear" class="hud-icon-btn" aria-label="Clear the sky" title="Clear" aria-disabled="true">${ICON.trash}</button>
      </div>
      </div>
    </div>
    <button type="button" id="charge" class="hud-charge" aria-pressed="false" aria-describedby="hud-charge-hint">
      ${ICON.star}<span class="hud-charge-text">Hold for fireworks</span>
    </button>
    <span id="hud-charge-hint" class="hud-sr">Hold and release to launch a firework. With a keyboard, hold Space or Enter.</span>
  </div>
  <dialog id="camera-consent" aria-labelledby="camera-title" aria-describedby="camera-note">
    <button type="button" id="camera-cancel" aria-label="Cancel camera setup">${svg('<path d="m6 6 12 12M18 6 6 18"/>')}</button>
    <h2 id="camera-title">Paint with your hand</h2>
    <p id="camera-note">Your camera tracks your hand on this device. Video is never saved or uploaded.</p>
    <button type="button" id="camera-outline" autofocus>
      ${svg('<path d="M7 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-12.5 4.4L2.8 14a1.6 1.6 0 0 1 2.4-2l1.8 1.8"/>')}
      <span>Hand outline only<small>Keep your video hidden</small></span>
    </button>
    <button type="button" id="camera-video">
      ${ICON.camera}<span>Mini video preview<small>See your hand and tracking points</small></span>
    </button>
    <p class="camera-switch">Switch views anytime with the eye icon.</p>
  </dialog>`
}

export function createHud(root: HTMLElement, controls: Controls): Hud {
  root.classList.add('hud')
  root.innerHTML = template()

  const q = <T extends Element>(sel: string): T => {
    const el = root.querySelector<T>(sel)
    if (!el) throw new Error(`HUD element missing: ${sel}`)
    return el
  }
  const cameraBtn = q<HTMLButtonElement>('#camera')
  const cameraText = q<HTMLSpanElement>('.hud-camera-text')
  const shortLabel = q<HTMLSpanElement>('.hud-camera-short')
  const consent = q<HTMLDialogElement>('#camera-consent')
  const soundBtn = q<HTMLButtonElement>('#sound')
  const undoBtn = q<HTMLButtonElement>('#undo')
  const clearBtn = q<HTMLButtonElement>('#clear')
  const chargeBtn = q<HTMLButtonElement>('#charge')
  const message = q<HTMLParagraphElement>('.hud-message')
  const guide = q<HTMLButtonElement>('#guide')
  const brushes = Array.from(
    root.querySelectorAll<HTMLButtonElement>('.hud-brush'),
  )
  guide.addEventListener('click', controls.guide)
  for (const b of brushes)
    b.addEventListener('click', () => controls.brush(b.dataset.brush as Brush))
  const previewBox = q<HTMLElement>('.hud-preview')
  const canvas = q<HTMLCanvasElement>('.hud-preview-canvas')
  const privacyBtn = q<HTMLButtonElement>('.hud-privacy')
  const swatches = Array.from(
    root.querySelectorAll<HTMLButtonElement>('.hud-swatch'),
  )
  const ctx = canvas.getContext('2d')

  let mode: Mode | null = null
  let videoHidden = false

  const setText = (el: Element, text: string) => {
    if (el.textContent !== text) el.textContent = text
  }
  const setAttr = (el: Element, name: string, value: string) => {
    if (el.getAttribute(name) !== value) el.setAttribute(name, value)
  }
  const isDisabled = (el: Element) =>
    el.getAttribute('aria-disabled') === 'true'

  // ---- Top tools -------------------------------------------------------
  cameraBtn.addEventListener('click', () => {
    if (mode !== 'pointer') return controls.camera()
    consent.showModal()
  })
  q<HTMLButtonElement>('#camera-cancel').onclick = () => consent.close()
  consent.onclick = (event) => {
    if (event.target !== consent) return
    const rect = consent.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) consent.close()
  }
  function startCamera(hideVideo: boolean) {
    if (!consent.open || mode !== 'pointer' || document.hidden) return
    setPrivate(hideVideo)
    consent.close()
    controls.camera()
  }
  q<HTMLButtonElement>('#camera-outline').onclick = () => startCamera(true)
  q<HTMLButtonElement>('#camera-video').onclick = () => startCamera(false)
  soundBtn.addEventListener('click', () => controls.sound())

  // ---- Dock ------------------------------------------------------------
  undoBtn.addEventListener('click', () => {
    if (!isDisabled(undoBtn)) controls.undo()
  })
  clearBtn.addEventListener('click', () => {
    if (!isDisabled(clearBtn)) controls.clear()
  })

  const selectSwatch = (ink: Ink) => {
    for (const s of swatches) {
      const on = s.dataset.ink === ink
      setAttr(s, 'aria-checked', String(on))
      s.tabIndex = on ? 0 : -1
    }
  }
  for (const s of swatches) {
    s.addEventListener('click', () => {
      const ink = s.dataset.ink as Ink
      selectSwatch(ink)
      controls.ink(ink)
    })
    s.addEventListener('keydown', (e) => {
      const i = swatches.indexOf(s)
      let next = -1
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown')
        next = (i + 1) % swatches.length
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp')
        next = (i - 1 + swatches.length) % swatches.length
      else if (e.key === 'Home') next = 0
      else if (e.key === 'End') next = swatches.length - 1
      if (next < 0) return
      e.preventDefault()
      const target = swatches[next]
      const ink = target.dataset.ink as Ink
      selectSwatch(ink)
      target.focus()
      controls.ink(ink)
    })
  }
  selectSwatch('gold')

  // ---- Fireworks -------------------------------------------------------
  let held = false
  let pointerId: number | null = null
  let heldKey: string | null = null

  const setHeld = (on: boolean) => {
    held = on
    chargeBtn.classList.toggle('is-held', on)
    setAttr(chargeBtn, 'aria-pressed', String(on))
    if (!on) {
      heldKey = null
      if (pointerId !== null && chargeBtn.hasPointerCapture?.(pointerId)) {
        try {
          chargeBtn.releasePointerCapture(pointerId)
        } catch {
          /* already released */
        }
      }
      pointerId = null
    }
  }
  const press = () => {
    if (held) return
    setHeld(true)
    controls.charge(true)
  }
  const release = () => {
    if (!held) return
    setHeld(false)
    controls.charge(false)
  }
  const cancel = () => {
    if (!held) return
    setHeld(false)
    controls.cancelCharge()
  }

  chargeBtn.addEventListener('pointerdown', (e) => {
    if (held || (e.pointerType === 'mouse' && e.button !== 0)) return
    e.preventDefault()
    pointerId = e.pointerId
    try {
      chargeBtn.setPointerCapture(e.pointerId)
    } catch {
      /* capture unsupported */
    }
    press()
  })
  chargeBtn.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pointerId) return
    pointerId = null
    release()
  })
  const onPointerLost = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return
    pointerId = null
    cancel()
  }
  chargeBtn.addEventListener('pointercancel', onPointerLost)
  chargeBtn.addEventListener('lostpointercapture', onPointerLost)
  chargeBtn.addEventListener('contextmenu', (e) => e.preventDefault())
  chargeBtn.addEventListener('keydown', (e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return
    e.preventDefault()
    if (e.repeat || held) return
    heldKey = e.key
    press()
  })
  chargeBtn.addEventListener('keyup', (e) => {
    if (e.key !== heldKey) return
    e.preventDefault()
    release()
  })
  chargeBtn.addEventListener('blur', () => {
    if (heldKey) cancel()
  })
  window.addEventListener('blur', cancel)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancel()
  })

  // ---- Camera preview --------------------------------------------------
  let backdrop: CanvasGradient | undefined
  let backdropHeight = 0
  let halo: CanvasGradient | undefined
  let haloRadius = 0
  const joints = Array.from({length: 21}, () => ({ x: 0, y: 0 }))
  const paintBackdrop = () => {
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    const { width: w, height: h } = canvas
    if (!backdrop || backdropHeight !== h) {
      backdropHeight = h
      backdrop = ctx.createLinearGradient(0, 0, 0, h)
      backdrop.addColorStop(0, '#0d1838')
      backdrop.addColorStop(1, '#060c22')
    }
    ctx.fillStyle = backdrop
    ctx.fillRect(0, 0, w, h)
  }
  const clearPreview = () => {
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    canvas.width = 0
    canvas.height = 0
    for (const point of joints) point.x = point.y = 0
    previewBox.classList.remove('has-frame')
  }

  function setPrivate(hidden: boolean) {
    videoHidden = hidden
    setAttr(privacyBtn, 'aria-pressed', String(videoHidden))
    const label = videoHidden
      ? 'Show camera video'
      : 'Hide camera video, show hand outline only'
    setAttr(privacyBtn, 'aria-label', label)
    setAttr(
      privacyBtn,
      'title',
      videoHidden ? 'Show camera video' : 'Hide camera video',
    )
    previewBox.classList.toggle('is-private', videoHidden)
    setAttr(canvas, 'aria-label', videoHidden ? 'Tracked hand outline' : 'Mirrored camera preview with your hand outline')
    // Remove the last video frame immediately, the next sample redraws the outline.
    if (videoHidden && canvas.width > 0) paintBackdrop()
  }
  privacyBtn.addEventListener('click', () => setPrivate(!videoHidden))

  let previewWidth = 0, previewHeight = 0
  const observer = new ResizeObserver(([entry]) => {
    previewWidth = entry.contentRect.width
    previewHeight = entry.contentRect.height
  })
  observer.observe(canvas)
  const drawPreview = (video: HTMLVideoElement, points: Point[]) => {
    if (!ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = Math.round(previewWidth * dpr)
    const h = Math.round(previewHeight * dpr)
    if (!w || !h) return
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h

    // object-fit: cover mapping shared by video and skeleton, then mirrored.
    const vw = video.videoWidth || w
    const vh = video.videoHeight || h
    const s = Math.max(w / vw, h / vh)
    const dw = vw * s
    const dh = vh * s
    const ox = (w - dw) / 2
    const oy = (h - dh) / 2

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, w, h)
    if (!videoHidden && video.videoWidth > 0 && video.readyState >= 2) {
      ctx.save()
      ctx.translate(w, 0)
      ctx.scale(-1, 1)
      ctx.drawImage(video, ox, oy, dw, dh)
      ctx.restore()
      ctx.fillStyle = 'rgba(6, 12, 34, 0.22)'
      ctx.fillRect(0, 0, w, h)
    } else {
      paintBackdrop()
    }
    previewBox.classList.add('has-frame')

    if (points.length !== joints.length) return
    const pts = joints
    for (let i = 0; i < pts.length; i++) {
      pts[i].x = w - (ox + points[i].x * dw)
      pts[i].y = oy + points[i].y * dh
    }

    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(244, 196, 110, 0.22)'
    ctx.lineWidth = 4.5 * dpr
    ctx.beginPath()
    for (const [a, b] of BONES) {
      const pa = pts[a]
      const pb = pts[b]
      if (!pa || !pb) continue
      ctx.moveTo(pa.x, pa.y)
      ctx.lineTo(pb.x, pb.y)
    }
    ctx.stroke()
    ctx.strokeStyle = 'rgba(244, 204, 128, 0.92)'
    ctx.lineWidth = 1.6 * dpr
    ctx.stroke()

    ctx.fillStyle = '#fff3d6'
    // Batch joints in one fill. Keep the brightest glow at the fingertip.
    ctx.beginPath()
    for (let i = 0; i < pts.length && i < 21; i++) {
      if (i === INDEX_TIP) continue
      ctx.moveTo(pts[i].x + 2.1 * dpr, pts[i].y)
      ctx.arc(pts[i].x, pts[i].y, 2.1 * dpr, 0, Math.PI * 2)
    }
    ctx.fill()

    const tip = pts[INDEX_TIP]
    if (tip) {
      ctx.shadowBlur = 0
      const r = 13 * dpr
      if (!halo || haloRadius !== r) {
        haloRadius = r
        halo = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
        halo.addColorStop(0, 'rgba(255, 244, 214, 0.95)')
        halo.addColorStop(0.35, 'rgba(246, 200, 112, 0.6)')
        halo.addColorStop(1, 'rgba(246, 200, 112, 0)')
      }
      ctx.translate(tip.x, tip.y)
      ctx.fillStyle = halo
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#fffaf0'
      ctx.beginPath()
      ctx.arc(0, 0, 3.2 * dpr, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  // ---- Public API ------------------------------------------------------
  return {
    update(state: Status) {
      mode = state.mode
      root.dataset.mode = state.mode
      root.dataset.pose = state.pose

      const camLabel = CAMERA_LABEL[state.mode]
      setText(cameraText, camLabel)
      setText(shortLabel, state.mode === 'pointer' ? 'Camera' : state.mode === 'starting' ? 'Cancel' : 'Stop')
      setAttr(cameraBtn, 'aria-label', camLabel)
      setAttr(cameraBtn, 'title', camLabel)
      setAttr(cameraBtn, 'aria-busy', String(state.mode === 'starting'))
      cameraBtn.classList.toggle('is-on', state.mode === 'camera')

      setAttr(soundBtn, 'aria-pressed', String(!state.muted))
      setAttr(soundBtn, 'title', state.muted ? 'Sound off' : 'Sound on')

      setAttr(undoBtn, 'aria-disabled', String(!state.canUndo))
      setAttr(clearBtn, 'aria-disabled', String(!state.canUndo))

      selectSwatch(state.ink)
      for (const b of brushes)
        setAttr(b, 'aria-pressed', String(b.dataset.brush === state.brush))
      setAttr(guide, 'aria-pressed', String(!!state.guide))
      const guideTitle = state.guide ? 'End tutorial' : 'Magic Guide'
      setAttr(guide, 'title', guideTitle)
      setAttr(guide, 'aria-label', guideTitle)
      setText(message, state.guide || state.message)

      const showPreview = state.mode !== 'pointer'
      if (previewBox.hidden === showPreview) previewBox.hidden = !showPreview
      setAttr(previewBox, 'data-state', state.mode)
      if (
        state.mode !== 'camera' &&
        (canvas.width > 0 || previewBox.classList.contains('has-frame'))
      )
        clearPreview()
    },
    preview(video: HTMLVideoElement, points: Point[]) {
      if (mode !== 'camera') return
      drawPreview(video, points)
    },
  }
}
