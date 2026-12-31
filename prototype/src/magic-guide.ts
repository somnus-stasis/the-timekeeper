import { drawGuideArt, guideIcon } from './guide-art'
import type { Spell } from './spells'
import './magic-guide.css'

type Lesson = {
  kind: Spell
  shape: string
  title: string
  color: string
  tip: string
  trace: string
}

const lessons: Lesson[] = [
  {
    kind: 'galaxy', shape: 'Circle', title: 'Spiral galaxy', color: '#c0a2ff',
    tip: 'Draw a circle for a galaxy.',
    trace: 'Draw one round loop. Bring the line back to the start to make the stars spiral.',
  },
  {
    kind: 'constellation', shape: 'Heart', title: 'Constellation', color: '#ff94b9',
    tip: 'Trace a heart to connect the stars.',
    trace: 'Start at the notch. Trace both curves and the bottom point, then close the heart.',
  },
  {
    kind: 'meteors', shape: 'Star', title: 'Meteor shower', color: '#ffd386',
    tip: 'Draw a star for a meteor shower.',
    trace: 'Draw a five-point star in one stroke. Close the shape and watch the sky above it.',
  },
  {
    kind: 'aurora', shape: 'Wave', title: 'Aurora', color: '#76edca',
    tip: 'Draw a wave for an aurora.',
    trace: 'Sweep across the sky in a long wave with one clear peak and dip.',
  },
  {
    kind: 'star', shape: 'Hold', title: 'Growing star', color: '#92cfff',
    tip: 'Hold one spot in the sky to grow a star.',
    trace: 'Hold still on the open sky for a second. Keep holding to grow the star.',
  },
  {
    kind: 'butterfly', shape: 'Infinity', title: 'Butterfly', color: '#ffb789',
    tip: 'Draw a sideways 8 for a butterfly.',
    trace: 'Draw a sideways 8 in one stroke. Start and finish at the crossing. Try Prism!',
  },
]

// The extra slot is the fireworks hint, which depends on the input mode.
export function drawingTip(mark: number) {
  return lessons[(mark - 1) % (lessons.length + 1)]?.tip
}

export function createMagicGuide(
  reduced: boolean,
  onClose: (action: 'close' | 'practice' | 'try' | 'stop', tip: string) => void,
) {
  const dialog = document.createElement('dialog')
  dialog.id = 'magic-guide'
  dialog.setAttribute('aria-labelledby', 'magic-title')
  dialog.innerHTML = `
    <section class="mg-book">
      <header>
        <h2 id="magic-title">Magic Guide</h2>
        <button id="mg-stop" type="button" hidden>Stop camera</button>
        <button id="mg-close" type="button" aria-label="Close Magic Guide" title="Close">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg>
        </button>
      </header>
      <div class="mg-demo">
        <div class="mg-sky">
          <canvas width="360" height="180" aria-hidden="true"></canvas>
          <button id="mg-motion" type="button">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>
          </button>
        </div>
        <div class="mg-copy" aria-live="polite" aria-atomic="true">
          <h3></h3>
          <p></p>
          <p class="mg-release"></p>
        </div>
      </div>
      <div class="mg-shapes" role="group" aria-label="Choose a drawing">
        ${lessons.map(({ kind, shape, color, title }) => `
          <button type="button" data-lesson="${kind}" style="--ink:${color}" aria-label="${shape} for ${title}" title="${title}">
            <span aria-hidden="true">${guideIcon(kind)}</span>${shape}
          </button>`).join('')}
      </div>
      <footer>
        <button type="button" id="mg-practice">Start tutorial</button>
        <button type="button" id="mg-try">Try it <span aria-hidden="true">✦</span></button>
      </footer>
    </section>`
  document.body.append(dialog)
  const get = <T extends HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!
  const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-lesson]'))
  const canvas = get<HTMLCanvasElement>('canvas')
  let ctx: CanvasRenderingContext2D | null = null
  const motion = get<HTMLButtonElement>('#mg-motion')
  const stop = get<HTMLButtonElement>('#mg-stop')
  let index = 0
  let paused = reduced
  let time = 0
  let last = 0

  function paint() {
    if (!ctx) return
    ctx.clearRect(0, 0, 360, 180)
    ctx.save()
    drawGuideArt(ctx, lessons[index].kind, time / 4800, reduced)
    ctx.restore()
  }
  function select(i: number) {
    index = i
    const lesson = lessons[i]
    buttons.forEach((button, j) => button.setAttribute('aria-pressed', String(i === j)))
    dialog.style.setProperty('--accent', lesson.color)
    get('h3').textContent = lesson.title
    get('.mg-copy p').textContent = lesson.trace
    time = paused ? 3600 : 0
    last = performance.now()
    paint()
  }
  function showMotionState() {
    motion.hidden = reduced
    motion.title = paused ? 'Play example' : 'Pause example'
    motion.setAttribute('aria-label', motion.title)
    motion.querySelector('path')!.setAttribute('d', paused ? 'M7 4l12 8-12 8z' : 'M8 5v14M16 5v14')
  }
  function close(action: Parameters<typeof onClose>[0] = 'close') {
    if (!dialog.open) return
    dialog.close()
    onClose(action, lessons[index].tip)
  }
  buttons.forEach((button, i) => button.onclick = () => select(i))
  motion.onclick = () => {
    paused = !paused
    last = performance.now()
    showMotionState()
  }
  get('#mg-close').onclick = () => close()
  get('#mg-try').onclick = () => close('try')
  get('#mg-practice').onclick = () => close('practice')
  stop.onclick = () => close('stop')
  dialog.oncancel = (event) => {
    event.preventDefault()
    close()
  }
  dialog.onclick = (event) => {
    if (event.target === dialog) close()
  }
  dialog.onkeydown = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    select((index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length)
    buttons[index].focus()
  }
  return {
    dialog,
    close,
    open(camera: boolean) {
      // Allocate the high-density preview only when someone opens the guide.
      if (!ctx) {
        canvas.width = 720
        canvas.height = 360
        ctx = canvas.getContext('2d')
        ctx?.scale(2, 2)
      }
      stop.hidden = !camera
      get('.mg-release').textContent = camera
        ? 'Choose here with a V. Finish drawing with an open palm.'
        : 'Lift your finger or release the mouse to finish.'
      showMotionState()
      dialog.showModal()
      select(index)
      buttons[index].focus({ preventScroll: true })
    },
    frame(now: number) {
      if (paused || now - last < 1000 / 30) return
      time = (time + now - last) % 4800
      last = now
      paint()
    },
  }
}
