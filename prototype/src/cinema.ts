import './cinema.css'
import { Ending, skyPoints } from './ending'
import type { LitStroke, Mode } from './contract'
import { createFireworks } from './fireworks'
import { createYear } from './year'
import { createKeepsake } from './keepsake'
import { glow, star } from '../../src/themes'

export function createCinema(
  ending: Ending,
  strokes: readonly LitStroke[],
  reduced: boolean,
  start: () => void,
  back: () => void,
  unlock: () => void,
  snapshot: () => HTMLCanvasElement,
  night: HTMLImageElement,
  restart: () => void,
) {
  const hud = document.querySelector<HTMLElement>('#hud')!
  const ready = document.createElement('button')
  ready.type = 'button'
  ready.id = 'ready'
  ready.hidden = true
  ready.title = "I'm ready for 2027"
  ready.setAttribute('aria-describedby', 'ready-hint')
  ready.innerHTML = '<span aria-hidden="true">✦</span> I’m ready for 2027'
  const readyHint = document.createElement('span')
  readyHint.id = 'ready-hint'
  readyHint.className = 'hud-sr'
  readyHint.textContent =
    'Starts a simulated midnight countdown from 23:59:50, then pauses at 23:59:59 for your wish. Your painting stays intact.'
  let returnFocus: HTMLElement | null = null
  ready.onclick = () => {
    returnFocus = ready
    start()
  }
  hud.append(ready, readyHint)
  const root = document.createElement('section')
  root.id = 'ending'
  root.hidden = true
  root.setAttribute('aria-label', 'Midnight')
  root.innerHTML = `
    <canvas aria-hidden="true"></canvas>
    <div class="midnight-copy">
      <time role="timer"></time>
      <h2>Make a wish</h2>
    </div>
    <div class="wish-action">
      <p id="wish-tip" role="status" aria-live="polite" aria-atomic="true"></p>
      <button id="wish" aria-describedby="wish-tip" type="button">Hold to make a wish</button>
    </div>
    <button id="back" title="Back to painting" aria-label="Back to painting" type="button">✕</button>
    <span class="hud-sr" role="status" aria-live="polite" aria-atomic="true" id="year-label"></span>
  `
  document.body.append(root)
  const canvas = root.querySelector('canvas')!
  const c = canvas.getContext('2d')!
  const time = root.querySelector('time')!
  const wish = root.querySelector<HTMLButtonElement>('#wish')!
  const exit = root.querySelector<HTMLButtonElement>('#back')!
  const tip = root.querySelector<HTMLElement>('#wish-tip')!
  const yearLabel = root.querySelector<HTMLElement>('#year-label')!
  const controls = ['.hud-dock', '#guide', '#charge'].map((selector) =>
    hud.querySelector<HTMLElement>(selector)!,
  )
  const fireworks = createFireworks(reduced)
  const year = createYear(reduced)
  const card = createKeepsake(root, strokes, snapshot, night, restart)
  let points: ReturnType<typeof skyPoints> = []
  let owner: number | string | null = null
  let w = 0,
    h = 0
  let prior = ending.phase
  let status = ''
  let offered = false
  function size() {
    if (!ending.active) return
    w = innerWidth
    h = innerHeight
    const ratio = Math.min(devicePixelRatio, 1.8, 1800 / Math.max(w, h))
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
    points = skyPoints(strokes, w, h)
  }
  exit.onclick = back
  function hold(id: number | string) {
    if (ending.phase !== 'wish' || owner !== null) return
    unlock()
    owner = id
    ending.hold(performance.now())
  }
  function release(id: number | string) {
    if (owner !== id) return
    owner = null
    ending.release(performance.now())
  }
  function cancel() {
    owner = null
    ending.cancel()
  }
  wish.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return
    wish.setPointerCapture(e.pointerId)
    hold(e.pointerId)
  }
  wish.onpointerup = (e) => release(e.pointerId)
  wish.onpointercancel = wish.onlostpointercapture = (e) => {
    if (owner === e.pointerId) cancel()
  }
  wish.oncontextmenu = (e) => e.preventDefault()
  wish.onkeydown = (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      if (!e.repeat) hold(e.key)
    }
  }
  wish.onkeyup = (e) => release(e.key)
  wish.onblur = () => {
    if (owner !== null) cancel()
  }
  function transition() {
    const previous = prior
    prior = ending.phase
    const active = ending.active
    const activeEl = document.activeElement
    const focusInEnding =
      !activeEl || activeEl === document.body || root.contains(activeEl)
    root.hidden = !active
    for (const el of controls) el.inert = active
    if (!active) {
      delete document.body.dataset.ending
      points = []
      canvas.width = canvas.height = 1
      owner = null
      status = ''
      tip.textContent = ''
      wish.classList.remove('held')
      wish.textContent = 'Hold to make a wish'
      yearLabel.textContent = ''
      const target = returnFocus
      returnFocus = null
      if (previous !== 'paint') {
        ready.hidden = false
        if (
          target &&
          target.isConnected &&
          !target.hidden &&
          !target.closest('[hidden], [inert]')
        ) {
          target.focus({ preventScroll: true })
        } else {
          ready.focus({ preventScroll: true })
        }
      }
      return
    }
    if (prior === 'release') {
      owner = null
      status = ''
      tip.textContent = ''
      wish.classList.remove('held')
      wish.textContent = 'Hold to make a wish'
    }
    document.body.dataset.ending = prior
    if (prior === 'countdown') {
      size()
      void document.fonts.load('500 100px Midnight', '2027').catch(() => {})
      exit.focus({ preventScroll: true })
    }
    if (prior === 'wish') wish.focus({ preventScroll: true })
    if (prior === 'release' && focusInEnding) {
      exit.focus({ preventScroll: true })
    }
    yearLabel.textContent = prior === 'release' ? 'Happy New Year 2027' : ''
  }
  function drawWish(power: number) {
    const x = w * 0.5,
      y = h * 0.505,
      s = Math.min(w, h)
    const breath = reduced ? 0 : Math.sin(ending.age * 2.6)
    const r = Math.max(6, s * 0.012) * (1 + power * 0.82 + breath * 0.09)
    c.save()
    c.translate(x, y)
    c.globalCompositeOperation = 'lighter'
    glow(c, 0, 0, r * 6, '#ff9421', 0.38 + power * 0.32)
    glow(c, 0, 0, r * 2, '#ffed98', 0.9)
    c.strokeStyle = '#ffcb73'
    for (let i = 0; i < 3; i++) {
      const size =
        (s * 0.061 + power * s * 0.03) * (1 + i * 0.49 + breath * 0.1)
      c.globalAlpha = 0.7 - i * 0.19
      c.beginPath()
      c.ellipse(0, 0, size, size * 0.19, 0, 0, Math.PI * 2)
      c.stroke()
    }
    c.globalAlpha = 1
    star(c, 0, 0, r * 1.7, '#fff7d8')
    c.restore()
  }
  return {
    size,
    cancel,
    get showingCard() {
      return card.visible
    },
    showReady(on: boolean) {
      if (ready.hidden === on) ready.hidden = !on
    },
    frame(now: number, mode: Mode) {
      const { phase, age, seconds } = ending
      if (phase !== prior) transition()
      if (!ending.active) return
      const value = '23:59:' + seconds
      if (time.textContent !== value) time.textContent = value
      const power = ending.power(now)
      if (phase === 'wish') {
        const camera = mode === 'camera'
        const key = [
          phase,
          camera,
          ending.owner,
          ending.needsOpen,
          power >= 0.26,
        ].join('-')
        if (status !== key) {
          status = key
          tip.textContent =
            ending.owner === 'hand'
              ? 'Open your palm to release.'
              : ending.owner === 'manual'
                ? ''
                : camera
                  ? ending.needsOpen
                    ? 'Open your palm, then make a fist.'
                    : 'Make a fist, or hold the button.'
                  : ''
          wish.textContent =
            ending.owner === 'manual'
              ? power >= 0.26
                ? 'Let go to release'
                : 'Keep holding…'
              : 'Hold to make a wish'
          wish.classList.toggle('held', !!ending.owner)
        }
      }
      if (phase === 'countdown' || phase === 'paint') return
      c.clearRect(0, 0, w, h)
      fireworks.draw(
        c,
        w,
        h,
        points,
        age,
        phase,
        phase === 'release' ? 1 : power,
      )
      if (phase === 'wish') drawWish(power)
      else {
        year.draw(c, w, h, age)
        if (age > 4 && !offered) {
          offered = true
          yearLabel.textContent =
            'Your 2027 wish card is ready. Open my card.'
          card.offer()
        }
      }
    },
    reset() {
      offered = false
      card.reset()
      transition()
    },
  }
}
