import { chromium } from 'playwright'
import { preview, createServer } from 'vite'
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const root = fileURLToPath(new URL('../', import.meta.url))
const output = fileURLToPath(new URL('../../.local/', import.meta.url))
await mkdir(output, { recursive: true })
const simulate = process.argv.includes('--hands')
const host = { host: '127.0.0.1', port: 4192, strictPort: true }
const server = simulate
  ? await createServer({
      root,
      cacheDir: output + 'ending-cache',
      server: { ...host, hmr: false },
    })
  : await preview({ root, configFile: false, preview: host })
if (simulate) await server.listen()
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader', '--mute-audio'],
  })
  const p = await browser.newPage({
    viewport: simulate
      ? { width: 390, height: 844 }
      : { width: 1440, height: 900 },
    hasTouch: true,
  })
  const prefix = simulate ? 'ending-mobile-' : 'ending-'
  const shot = (name) =>
    p.screenshot({ path: output + prefix + name + '.jpg', quality: 95 })
  const phase = async (name) =>
    p.waitForSelector('body[data-ending=' + name + ']', { timeout: 17000 })
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  p.on('request', (r) => {
    if (
      r.url().startsWith('http') &&
      !r.url().startsWith('http://127.0.0.1:4192/')
    )
      errors.push(r.url())
  })
  await p.addInitScript((simulate) => {
    // Never open the OS share sheet. Capture the PNG in this page only.
    Object.defineProperties(navigator, {
      canShare: { value: ({ files }) => simulate && files?.[0]?.type === 'image/png' },
      share: { value: async ({ files }) => {
        if (!simulate) throw Error('Unexpected share action')
        window.shareCalls++
        if (window.shareCalls === 1) throw new DOMException('Cancelled', 'AbortError')
        if (window.shareCalls === 2) throw new Error('Unavailable')
        const bytes = await files[0].arrayBuffer()
        const digest = await crypto.subtle.digest('SHA-256', bytes)
        window.shared = Array.from(new Uint8Array(digest))
      } },
    })
    window.shareCalls = 0
    window.tracks = []
    window.loops = []
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (to, ...args) {
      if (this instanceof AudioBufferSourceNode && this.loop) this.volume = to.gain
      return connect.call(this, to, ...args)
    }
    const play = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop) window.loops.push(this)
      else if (this.buffer?.duration > 30) window.tracks.push(args[1])
      return play.apply(this, args)
    }
  }, simulate)
  await p.goto('http://127.0.0.1:4192/')
  await p.waitForSelector('#sound')
  assert.equal(await p.isVisible('#ready'), false)
  assert.equal(await p.evaluate(() => loops.length), 0)
  // A blue heart should receive Love even though blue normally suggests Peace.
  await p.click('[data-ink=blue]')
  await p.evaluate(() => {
    const c = document.querySelector('#stage')
    const saved = c.setPointerCapture
    c.setPointerCapture = () => {}
    for (let i = 0; i <= 180; i++) {
      const t = (i * Math.PI) / 90
      const x = 0.5 + 0.31 * Math.sin(t) ** 3
      const y =
        0.355 -
        0.015 *
          (13 * Math.cos(t) -
            5 * Math.cos(2 * t) -
            2 * Math.cos(3 * t) -
            Math.cos(4 * t))
      c.dispatchEvent(
        new PointerEvent(
          i === 0 ? 'pointerdown' : i === 180 ? 'pointerup' : 'pointermove',
          {
            bubbles: true,
            isPrimary: true,
            pointerType: 'mouse',
            pointerId: 7,
            clientX: x * innerWidth,
            clientY: y * innerHeight,
          },
        ),
      )
    }
    c.setPointerCapture = saved
  })
  await p.waitForSelector('#ready')
  await p.waitForTimeout(600)
  await shot('ready')
  await p.waitForFunction(() => loops.length === 1 && loops[0].volume.value > .24)
  await p.click('#sound')
  await p.waitForFunction(() => loops[0].volume.value < .01)
  await p.click('#sound')
  await p.waitForFunction(() => loops.length === 2 && loops[1].volume.value > .24)
  await p.focus('#charge')
  await p.keyboard.down('Space')
  await p.waitForFunction(() => loops[1].volume.value < .08)
  await p.evaluate(() => window.dispatchEvent(new Event('blur')))
  await p.keyboard.up('Space')
  await p.waitForSelector('#night:not([data-frozen])')
  await p.waitForFunction(() => loops[1].volume.value > .24)
  await p.focus('#charge')
  await p.keyboard.down('Space')
  await p.keyboard.up('Space')
  assert.equal(await p.isVisible('#ending'), false)
  if (simulate) {
    await p.evaluate(async () => {
      const { Camera } = await import('/src/camera.ts')
      Camera.prototype.start = function (feed) {
        const stream =
          (this.video.srcObject =
          this.stream =
            document.createElement('canvas').captureStream(0))
        window.track = stream.getTracks()[0]
        window.feed = (pose, ms = 0) => {
          const b = document.querySelector('#ready').getBoundingClientRect()
          const pt = {
            x: 0.86 - ((b.x + b.width / 2) / innerWidth) * 0.72,
            y: 0.06 + ((b.y + b.height / 2) / innerHeight) * 0.71,
          }
          const points = Array.from({ length: 21 }, () => pt)
          const now = performance.now()
          for (let i = 0; i <= ms; i += 50)
            feed(pose, pose === 'idle' ? [] : points, now + i)
        }
      }
    })
    await p.click('#camera')
    await p.click('#camera-outline')
    await p.evaluate(() => window.feed('idle'))
    await p.waitForSelector('#ready')
    await p.waitForTimeout(520)
    await p.evaluate(() => window.feed('navigate', 1400))
    assert.equal(await p.isVisible('#ending'), false)
    await p.evaluate(() => window.feed('idle'))
    await p.evaluate(() => window.feed('navigate', 1550))
  } else await p.click('#ready')
  await phase('countdown')
  const skyPosition = () => p.evaluate(() => {
    const stars = document.querySelector('#distant-stars')
    const mask = stars.parentElement
    const plate = document.querySelector('#cityplate')
    const city = plate.getBoundingClientRect()
    const sky = stars.getBoundingClientRect()
    const clip = mask.getBoundingClientRect()
    const zoom = clip.width / innerWidth
    return {
      polygon: mask.style.clipPath,
      // The plate origin in the mask must follow the same pan and zoom.
      alignment: Math.max(
        Math.abs(clip.x + parseFloat(plate.style.left) * zoom - city.x),
        Math.abs(clip.y + parseFloat(plate.style.top) * zoom - city.y),
        Math.abs(parseFloat(plate.style.width) * zoom - city.width),
      ),
      drift: Math.max(Math.abs(sky.x), Math.abs(sky.y)),
      stretch: Math.abs(sky.width - innerWidth),
      zoom,
    }
  })
  const initialSky = await skyPosition()
  await p.waitForTimeout(4800)
  await shot('countdown')
  const midSky = await skyPosition()
  await phase('wish')
  await p.waitForTimeout(900)
  const finalSky = await skyPosition()
  assert.ok(await p.evaluate(() => loops.length === 2 && loops[1].volume.value < .01))
  assert.ok(initialSky.polygon.startsWith('polygon('))
  for (const sky of [initialSky, midSky, finalSky]) {
    assert.equal(sky.polygon, initialSky.polygon, 'Skyline changed during the pan')
    assert.ok(sky.alignment < 1, 'Skyline separated from the city')
    assert.ok(sky.drift < 4 && sky.stretch < 1, 'Distant stars moved with the foreground')
  }
  assert.ok(finalSky.zoom > 1.07, 'Missing countdown camera push')
  assert.equal(await p.textContent('#ending time'), '23:59:59')
  await shot('wish')
  if (simulate) {
    await p.evaluate(() => {
      feed('fist', 250)
      feed('idle')
      feed('open', 150)
    })
    await p.waitForTimeout(400)
    assert.equal(await p.getAttribute('body', 'data-ending'), 'wish')
    await p.evaluate(() => {
      const t = setInterval(() => feed('fist'), 50)
      setTimeout(() => {
        clearInterval(t)
        feed('open', 150)
      }, 700)
    })
  } else {
    await p.focus('#wish')
    await p.keyboard.down('Space')
    await p.waitForTimeout(500)
    await p.keyboard.up('Space')
  }
  await phase('release')
  await p.waitForTimeout(1830)
  await shot('reveal')
  const tracks = await p.evaluate(() => window.tracks)
  console.log('Music offsets', tracks)
  assert.ok(tracks.some((t) => t < 9) && tracks.some((t) => t >= 14))
  if (simulate)
    assert.equal(await p.evaluate(() => window.track.readyState), 'ended')
  await p.waitForSelector('#open-card')
  await shot('return')
  await p.click('#open-card')
  await p.waitForSelector('#portrait')
  await p.waitForTimeout(800)
  await shot('card')
  const portrait = await p.evaluate(async () => {
    const img = document.querySelector('#portrait')
    const data = await (await fetch(img.src)).arrayBuffer()
    const digest = await crypto.subtle.digest('SHA-256', data)
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      alt: img.alt,
      digest: Array.from(new Uint8Array(digest)),
    }
  })
  assert.equal(portrait.width, 1080)
  assert.equal(portrait.height, 1350)
  assert.match(portrait.alt, /2027 .*The Year of Love\./)
  assert.equal(await p.isVisible('#share-card'), simulate)
  const creator = p.locator('#keepsake #card-creator')
  assert.equal(await creator.getAttribute('href'), 'https://x.com/zarkai_dev')
  assert.equal(await creator.getAttribute('target'), '_blank')
  assert.match(await creator.getAttribute('rel'), /\bnoopener\b/)
  await p.focus('#replay')
  await p.keyboard.press('Tab')
  assert.ok(await creator.evaluate(el => el === document.activeElement))
  await creator.tap({ trial: true })
  for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab']) {
    await p.keyboard.press(key)
    assert.ok(await p.evaluate(() =>
      !!document.activeElement.closest('#keepsake, #back'),
    ), 'Card dialog lost focus')
  }
  if (simulate) {
    assert.equal(await p.evaluate(() => window.shareCalls), 0)
    await p.click('#share-card')
    assert.equal(await p.isVisible('#portrait'), true)
    assert.equal(await p.textContent('#card-status'), '')
    await p.click('#share-card')
    assert.equal(await p.isVisible('#save-card'), true)
    assert.match(await p.textContent('#card-status'), /Save PNG.*press and hold/i)
    for (const [width, height] of [[320, 568], [568, 320], [390, 844]]) {
      await p.setViewportSize({ width, height })
      await p.waitForTimeout(200)
      await shot('fallback-' + width)
      const issues = await p.evaluate(() => {
        const nodes = document.querySelectorAll('#portrait, #back, #save-card, #share-card, #replay, #card-creator, #card-status')
        return [...nodes].filter(el => {
          const r = el.getBoundingClientRect()
          return r.x < 0 || r.y < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 ||
            (el.matches('a, button') && (r.width < 44 || r.height < 44 ||
              !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))))
        }).map(el => el.id)
      })
      assert.deepEqual(issues, [], 'Card fallback at ' + width + 'px: ' + issues)
    }
    await p.click('#share-card')
    await p.waitForFunction(() => !!window.shared)
    assert.deepEqual(await p.evaluate(() => window.shared), portrait.digest)
  }
  const [download] = await Promise.all([
    p.waitForEvent('download'),
    p.click('#save-card'),
  ])
  assert.match(download.suggestedFilename(), /^The-Timekeeper-2027-\w+\.png$/)
  await download.saveAs(output + prefix + 'saved.png')
  const png = await readFile(output + prefix + 'saved.png')
  assert.match(await p.textContent('#card-status'), /Download requested.*press and hold/i)
  assert.equal(png.toString('ascii', 1, 4), 'PNG')
  const digest = await crypto.subtle.digest('SHA-256', png)
  assert.deepEqual(Array.from(new Uint8Array(digest)), portrait.digest)
  console.log('Preview and downloaded PNG match', portrait.alt)
  await p.click('#back')
  await p.waitForSelector('#ready')
  await p.waitForFunction(() => loops.length === 3 && loops[2].volume.value > .22)
  await p.click('#undo')
  await p.waitForSelector('#ready', { state: 'hidden' })
  if (!simulate) {
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await p.reload()
    await p.waitForSelector('#sound')
    await p.tap('#sound')
    await p.touchscreen.tap(420, 300)
    await p.waitForSelector('#ready')
    for (const [width, height] of [
      [320, 568],
      [640, 360],
      [667, 375],
      [720, 375],
      [568, 320],
    ]) {
      await p.setViewportSize({ width, height })
      await p.waitForTimeout(240)
      const collisions = await p.evaluate(() => {
        const r = document.querySelector('#ready').getBoundingClientRect()
        return ['.hud-brand', '#sound', '#camera', '#guide'].filter((s) => {
          const b = document.querySelector(s).getBoundingClientRect()
          return (
            b.left < r.right &&
            b.right > r.left &&
            b.top < r.bottom &&
            b.bottom > r.top
          )
        })
      })
      assert.deepEqual(
        collisions,
        [],
        'Ready button overlaps at ' + width + 'px: ' + collisions,
      )
    }
    await shot('landscape-ready')
    await p.tap('#ready')
    await phase('countdown')
    await p.keyboard.press('Escape')
    await p.tap('#ready')
    await phase('wish')
    await shot('landscape-wish')
    const button = await p.locator('#wish').boundingBox()
    const session = await p.context().newCDPSession(p)
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: button.x + 30, y: button.y + 20 }],
    })
    await p.waitForTimeout(400)
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
    await phase('release')
    await p.waitForTimeout(2000)
    await shot('landscape-reveal')
    await p.tap('#open-card')
    await p.waitForSelector('#portrait')
    assert.match(
      await p.getAttribute('#portrait', 'alt'),
      /The Year of Courage\./,
    )
    await shot('landscape-card')
    await p.tap('#replay')
    await p.waitForSelector('#ending', { state: 'hidden' })
    assert.equal(await p.isVisible('#ready'), false)
    assert.equal(await p.getAttribute('#undo', 'aria-disabled'), 'true')
    assert.equal(await p.getAttribute('#hud', 'data-mode'), 'pointer')
    assert.equal(await p.getAttribute('#portrait', 'src'), null)
    await p.touchscreen.tap(245, 105)
    await p.waitForSelector('#ready')
    assert.deepEqual(await p.evaluate(() => window.tracks), [])
    assert.equal(await p.evaluate(() => loops.length), 0)
  }
  assert.deepEqual(errors, [])
  console.log(
    prefix,
    'ready, ordinary burst, countdown, wish, release, audio, artwork preservation and undo passed',
  )
} finally {
  await browser?.close()
  if (simulate) await server.close()
  else server.httpServer.close()
}
