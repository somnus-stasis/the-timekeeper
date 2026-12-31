import { gsap } from 'gsap'
import { World, timeLabel, clamp } from './time'
import { Scene } from './scene'
import { Camera } from './camera'
import { Score } from './audio'
import { draw, type Reading } from './themes'
import { paintCard } from './cards'
import { watchBackdrops } from './backdrops'
watchBackdrops()
const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!
const world = new World(),
  scene = new Scene(),
  camera = new Camera(),
  sound = new Score()
const scrub = $<HTMLInputElement>('input'),
  canvas = $<HTMLCanvasElement>('#portrait')
const sectionNames = ['intro', 'choose', 'journey', 'release', 'card']
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let result: Reading | undefined
let previous = '',
  lastSound = false,
  noticeTimer = 0,
  drag: number | undefined,
  holdStart = 0
let cardUrl = ''
const onJourney = () => ['day', 'last', 'held'].includes(world.phase)
const silent = () =>
  world.paused || world.phase === 'held' || world.phase === 'intro'
function notice(message: string) {
  window.clearTimeout(noticeTimer)
  $('#notice').textContent = message
  noticeTimer = window.setTimeout(() => ($('#notice').textContent = ''), 3700)
}
function goHome() {
  camera.stop()
  sound.play(false)
  world.resetControl()
  world.phase = 'intro'
  world.t = world.motion = world.elapsed = 0
  result = undefined
  drag = undefined
  notice('')
  if (cardUrl) URL.revokeObjectURL(cardUrl)
  cardUrl = ''
  update()
}
function fallback(why = '') {
  camera.stop()
  world.resetControl()
  if (world.phase === 'choose') world.start()
  if (why) notice(why + ' Use mouse or touch.')
  update()
}
function useHand() {
  if (camera.pending || camera.active) {
    fallback()
    return
  }
  if (world.armedBy === 'manual') world.resetControl()
  void camera
    .start(
      (p, x, s) => world.sample(p, x, s),
      (why) => fallback(why),
    )
    .then(() => {
      if (camera.active && world.phase === 'choose') world.start()
      update()
    })
  update()
}
$('#begin').onclick = () => {
  sound.begin()
  world.phase = 'choose'
  update()
}
$('#home').onclick = goHome
$('#hand').onclick = $('#camera').onclick = useHand
$('#pointer').onclick = () => fallback()
$('#replay').onclick = () => {
  goHome()
  sound.begin()
  world.phase = 'choose'
  update()
}
$('#sound').onclick = () => {
  sound.mute(silent())
  const name = sound.muted ? 'Turn on sound' : 'Mute sound'
  $('#sound').title = name
  $('#sound').setAttribute('aria-label', name)
  $('#sound').setAttribute('aria-pressed', String(!sound.muted))
}
$('#pause').onclick = $('#hold').onclick = () => {
  if (camera.active || camera.pending) {
    if (world.armedBy === 'camera') {
      camera.stop()
      world.armedBy = 'manual'
    } else {
      camera.stop()
      world.pose = 'none'
      world.rate = 1
    }
  }
  world.toggle()
  update()
}
function manual() {
  if (camera.active || camera.pending) fallback()
}
scrub.oninput = () => {
  manual()
  world.seek(+scrub.value / 10000)
  update()
}
$('#journey').onpointerdown = (e) => {
  if (world.phase !== 'day' || (e.target as Element).closest('input,button'))
    return
  manual()
  drag = e.clientX
  holdStart = world.t
  $('#journey').setPointerCapture(e.pointerId)
}
$('#journey').onpointermove = (e) => {
  if (drag !== undefined)
    world.seek(holdStart + (e.clientX - drag) / innerWidth)
}
$('#journey').onlostpointercapture = () => (drag = undefined)
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && world.phase !== 'intro') {
    goHome()
    return
  }
  if (!onJourney() || e.target === scrub) return
  if (world.phase === 'day' && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    manual()
    world.seek(world.t + (e.key === 'ArrowRight' ? 0.04 : -0.04))
    update()
  }
  if (
    e.code === 'Space' &&
    !e.repeat &&
    !(e.target instanceof HTMLButtonElement)
  ) {
    e.preventDefault()
    $(world.phase === 'day' ? '#pause' : '#hold').click()
  }
})
$('#view').onclick = async () => {
  if (!result || world.phase !== 'released') return
  const current = result
  await document.fonts.ready
  if (result !== current) return
  paintCard(canvas, current)
  canvas.toBlob((blob) => {
    if (result !== current || world.phase !== 'released') return
    if (!blob) {
      notice('Could not create the card. Try again.')
      return
    }
    cardUrl = URL.createObjectURL(blob)
    const a = $<HTMLAnchorElement>('#save')
    a.href = cardUrl
    a.download = 'The-Timekeeper-2027-' + current.theme.name + '.png'
    world.phase = 'card'
    update()
  })
}
canvas.onpointermove = (e) => {
  if (reduced.matches) return
  const r = canvas.getBoundingClientRect()
  canvas.style.setProperty(
    '--x',
    (0.5 - (e.clientY - r.top) / r.height) * 14 + 'deg',
  )
  canvas.style.setProperty(
    '--y',
    ((e.clientX - r.left) / r.width - 0.5) * 14 + 'deg',
  )
}
canvas.onpointerleave = () => {
  canvas.style.removeProperty('--x')
  canvas.style.removeProperty('--y')
}
const tick = Array.from(
  { length: 60 },
  (_, i) =>
    '<path transform="rotate(' +
    i * 6 +
    ')" d="M0 -151v' +
    (i % 5 ? 8 : 27) +
    '" stroke-width="' +
    (i % 5 ? 1.1 : 3) +
    '"/>',
).join('')
$('#dial').innerHTML =
  '<g fill="none" stroke="#ffda92"><circle r="154"/><circle r="151"/>' +
  tick +
  '<path id="minute" d="M0 15V-134" stroke-width="3"/><path id="hour" d="M0 12V-90" stroke-width="5"/><path id="second" d="M0 15V-137" stroke="#eb8755" stroke-width="1.6"/><circle r="9" fill="#7d2e21" stroke-width="3"/><circle r="2.5" fill="#ffcf81"/></g>'
function transition() {
  const p = world.phase
  if (p === previous) return
  previous = p
  const name = onJourney() ? 'journey' : p === 'released' ? 'release' : p
  document.body.dataset.phase = p
  for (const id of sectionNames) $('#' + id).hidden = id !== name
  if (p === 'released') {
    $('#view').hidden = true
    camera.stop()
    result = draw()
    $('#reveal').textContent = 'The Year of ' + result.theme.name
    $('#year').style.color = result.theme.foil
    sound.tick(true)
  }
  if (p === 'last' || p === 'held') drag = undefined
  if (p === 'card') $('#save').focus({ preventScroll: true })
  if (!reduced.matches) {
    const target = $('#' + name)
    gsap.killTweensOf(target)
    if (p !== 'last' && p !== 'held')
      gsap.fromTo(
        target,
        { opacity: 0.1 },
        {
          opacity: 1,
          duration: p === 'released' ? 1.55 : 0.38,
          delay: p === 'released' ? 0.55 : 0,
        },
      )
    else gsap.set(target, { opacity: 1 })
  }
}
function update() {
  transition()
  const p = world.phase
  if (silent() !== lastSound) {
    lastSound = silent()
    sound.play(!lastSound)
    if (lastSound && p !== 'intro') sound.tick()
  }
  const cam = $('#camera')
  cam.hidden = !onJourney()
  const status = camera.pending
    ? 'Cancel camera'
    : camera.active
      ? camera.tracked
        ? 'Hand connected · Switch'
        : 'Show hand · Switch'
      : 'Use camera'
  if (cam.textContent !== status) cam.textContent = status
  if (p === 'choose') {
    const button = camera.pending ? 'Cancel camera' : 'Use my hand'
    if ($('#hand span').textContent !== button) {
      $('#hand span').textContent = button
      $('#privacy').textContent = camera.pending
        ? 'Allow access to start hand tracking…'
        : 'Camera stays on your device. No recording.'
    }
  }
  if (!onJourney()) return
  $('#scrub').hidden = p !== 'day'
  $('#hold').hidden = p === 'day'
  $('#hold').textContent = p === 'held' ? 'Let go' : 'Hold time'
  $('#pause').classList.toggle('play', world.paused)
  $('#pause').setAttribute(
    'aria-label',
    world.paused ? 'Resume time' : 'Pause time',
  )
  const time = timeLabel(world.t)
  $('time').textContent = time
  const seconds = world.t * 64799
  $('#hour').setAttribute('transform', 'rotate(' + (180 + seconds / 120) + ')')
  $('#minute').setAttribute('transform', 'rotate(' + seconds / 10 + ')')
  // Avoid strobing through 21 revolutions a second during time-lapse.
  // Show the exact seconds hand only when the clock is held.
  $('#second').setAttribute(
    'visibility',
    world.paused || p !== 'day' ? 'visible' : 'hidden',
  )
  $('#second').setAttribute(
    'transform',
    'rotate(' + (Math.floor(seconds) % 60) * 6 + ')',
  )
  const value = Math.round(world.t * 10000)
  scrub.value = String(value)
  scrub.style.setProperty('--value', value / 100 + '%')
  scrub.setAttribute('aria-valuetext', time)
  const hand = camera.active
  const hint =
    p === 'last'
      ? hand
        ? world.needsOpen
          ? 'Open your hand first.'
          : 'Make a fist to hold the last second.'
        : 'Hold the last second. Make a wish.'
      : p === 'held'
        ? hand
          ? 'Make a wish. Open your hand to let go.'
          : 'Make a wish. Let go when you’re ready.'
        : world.paused
          ? hand
            ? 'Open your hand to resume.'
            : 'Time is still. Resume when you’re ready.'
          : hand && !camera.tracked
            ? 'Show your open palm.'
            : hand && world.rate < 0
              ? 'Rewinding · Move to the center to play.'
              : hand && world.rate > 1
                ? 'Fast forward · Move to the center to play.'
                : world.t > 0.54 && world.t < 0.69
                  ? 'Let the past fade with the light.'
                  : hand
                    ? world.t < 0.37
                      ? 'Move left to rewind, right to speed up.'
                      : 'Make a fist to freeze the city.'
                    : world.t > 0.72
                      ? 'Pause to freeze the rain.'
                      : 'Drag left or right to move through time.'
  if ($('#hint').textContent !== hint) $('#hint').textContent = hint
}
let prev = performance.now(),
  lastPaint = -1,
  lastPaused = false,
  prevPhase = ''
function frame(now: number) {
  requestAnimationFrame(frame)
  if (document.hidden || now - prev < 1000 / 42) return
  const dt = clamp((now - prev) / 1000, 0, 0.15)
  prev = now
  if (drag === undefined) world.step(dt)
  if (world.phase !== prevPhase || onJourney()) update()
  if (world.phase === 'released') $('#view').hidden = world.elapsed < 2.3
  if (world.phase === 'card') return
  if (
    lastPaint !== world.motion ||
    world.phase !== prevPhase ||
    lastPaused !== world.paused
  ) {
    scene.frame(world, result?.theme)
    lastPaused = world.paused
    lastPaint = world.motion
    prevPhase = world.phase
  }
}
function suspend() {
  if (camera.pending || camera.active) fallback('Camera stopped.')
  sound.play(false)
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspend()
  else {
    prev = performance.now()
    sound.play(!silent())
  }
})
window.addEventListener('pagehide', suspend)
window.addEventListener('resize', () => (lastPaint = -1))
update()
requestAnimationFrame(frame)
