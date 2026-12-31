import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const root = fileURLToPath(new URL('../', import.meta.url))
const out = fileURLToPath(new URL('../../.local/', import.meta.url))
await mkdir(out, { recursive: true })
const server = await createServer({
  root,
  cacheDir: out + 'magic-cache',
  server: { host: '127.0.0.1', port: 4195, strictPort: true, hmr: false },
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader', '--mute-audio'],
  })
  const p = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    hasTouch: true,
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 500))
  })
  await p.goto('http://127.0.0.1:4195/')
  await p.waitForSelector('#magic', { state: 'attached' })
  const shot = (name) =>
    p.screenshot({ path: out + 'magic-' + name + '.jpg', quality: 94 })
  const last = () => p.getAttribute('#magic', 'data-last')
  const pixels = () =>
    p.evaluate(() => {
      const c = document.querySelector('#magic')
      const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let s = 0
      for (let i = 3; i < a.length; i += 4) s += a[i]
      return s
    })
  const cast = async (kind, colour, mode = 'mouse') => {
    if (mode !== 'camera') await p.click('[data-ink=' + colour + ']')
    await p.evaluate(
      async ({ kind, mode }) => {
        const stage = document.querySelector('#stage')
        const mobile = innerWidth < 600
        const points = []
        for (let i = 0; i <= 100; i++) {
          const t = (i * Math.PI) / 50
          const s = mobile ? 0.18 : 0.135
          let x, y
          if (kind === 'galaxy') {
            x = (mobile ? 0.5 : 0.25) + s * Math.cos(t)
            y = 0.34 + 0.114 * Math.sin(t)
          } else if (kind === 'butterfly') {
            x = 0.5 + s * Math.sin(t)
            y = 0.34 + s * (innerWidth / innerHeight) * 0.42 * Math.sin(2 * t)
          } else if (kind === 'constellation') {
            x = (mobile ? 0.5 : 0.72) + s * Math.sin(t) ** 3
            y =
              0.335 -
              0.0088 *
                (13 * Math.cos(t) -
                  5 * Math.cos(2 * t) -
                  2 * Math.cos(3 * t) -
                  Math.cos(4 * t))
          } else if (kind === 'aurora') {
            x = 0.16 + (0.68 * i) / 100
            y = 0.555 + 0.043 * Math.sin(t * 1.85)
          } else {
            // Linear interpolation between the tips and valleys of a star.
            const k = Math.floor(i / 10)
            const f = i / 10 - k
            const coord = (j, fn) => (j % 2 ? 0.45 : 1) * fn((j * Math.PI) / 5)
            const blend = (fn) => coord(k, fn) * (1 - f) + coord(k + 1, fn) * f
            x = 0.5 + (mobile ? s : s * 0.5) * blend(Math.sin)
            y = (mobile ? 0.34 : 0.27) - 0.098 * blend(Math.cos)
          }
          points.push({ x, y })
        }
        if (mode === 'camera') {
          for (let i = 0; i < points.length; i += 2) {
            window.feed('point', points[i])
            await new Promise((r) => setTimeout(r, 23))
          }
          window.feed('open', points.at(-1))
          return
        }
        const native = stage.setPointerCapture
        stage.setPointerCapture = () => {}
        points.forEach(({ x, y }, i) =>
          stage.dispatchEvent(
            new PointerEvent(
              i === 0
                ? 'pointerdown'
                : i === points.length - 1
                  ? 'pointerup'
                  : 'pointermove',
              {
                pointerId: 5,
                isPrimary: true,
                pointerType: mode,
                clientX: x * innerWidth,
                clientY: y * innerHeight,
                bubbles: true,
              },
            ),
          ),
        )
        stage.setPointerCapture = native
      },
      { kind, mode },
    )
    try {
      await p.waitForSelector('#magic[data-last=' + kind + ']', {
        timeout: 3500,
      })
    } catch (e) {
      await shot('failure')
      console.log('Expected', kind, 'got', await last(), errors)
      throw e
    }
    await p.waitForTimeout(430)
    assert.ok((await pixels()) > 1000)
  }
  await cast('butterfly', 'prism')
  await p.waitForTimeout(920)
  await shot('butterfly')
  await p.focus('#charge')
  await p.keyboard.down('Space')
  await p.waitForSelector('#night[data-frozen]')
  const wings = await pixels()
  await p.waitForTimeout(380)
  await shot('freeze')
  assert.equal(await pixels(), wings, 'Wings moved during freeze')
  await p.keyboard.up('Space')
  await p.waitForSelector('#night:not([data-frozen])')
  await p.waitForTimeout(280)
  assert.notEqual(await pixels(), wings)
  await p.click('#undo')
  await p.waitForTimeout(200)
  assert.equal(await pixels(), 0)
  await cast('galaxy', 'violet')
  const a = await pixels()
  await p.waitForTimeout(300)
  assert.notEqual(await pixels(), a)
  await cast('constellation', 'rose')
  await cast('aurora', 'mint')
  await p.mouse.move(656, 329)
  await p.mouse.down()
  await p.waitForTimeout(1480)
  await p.mouse.up()
  assert.equal(await last(), 'star')
  // The galaxy is the oldest of four live decorations. A meteor shower
  // should never move it onto a static backdrop, even for a single frame.
  await p.evaluate(() => {
    const layer = document.querySelector('#magic').getContext('2d')
    window.backdropDraws = 0
    layer.drawImage = function (source, ...args) {
      if (source instanceof HTMLCanvasElement && source.width === this.canvas.width &&
          source.height === this.canvas.height) window.backdropDraws++
      return CanvasRenderingContext2D.prototype.drawImage.call(this, source, ...args)
    }
  })
  await cast('meteors', 'gold')
  await p.mouse.move(0, 0)
  await p.evaluate(() =>
    document
      .querySelector('#stage')
      .dispatchEvent(new PointerEvent('pointerleave')),
  )
  await p.waitForTimeout(810)
  await shot('all')
  await p.focus('#charge')
  await p.keyboard.down('Space')
  await p.waitForTimeout(180)
  const held = await pixels()
  await p.waitForTimeout(290)
  assert.equal(await pixels(), held)
  await p.keyboard.up('Space')
  await p.waitForSelector('#magic[data-last=star]', { timeout: 6000 })
  assert.equal(await p.evaluate(() => {
    delete document.querySelector('#magic').getContext('2d').drawImage
    return window.backdropDraws
  }), 0, 'transient shower displaced a live decoration')
  await p.setViewportSize({ width: 1100, height: 720 })
  await p.waitForTimeout(180)
  assert.ok((await pixels()) > 1000)
  await p.click('#clear')
  await p.waitForTimeout(200)
  assert.equal(await pixels(), 0)
  await p.mouse.click(360, 340)
  assert.equal(await last(), null)
  await p.click('#clear')
  await p.setViewportSize({ width: 390, height: 844 })
  await cast('butterfly', 'rose', 'touch')
  await p.waitForTimeout(900)
  await shot('butterfly-touch')
  await p.click('#clear')
  await p.waitForTimeout(200)
  assert.equal(await pixels(), 0)
  await cast('constellation', 'blue', 'touch')
  await shot('portrait')
  await p.click('#undo')
  await p.waitForTimeout(200)
  assert.equal(await pixels(), 0)
  await cast('galaxy', 'violet', 'touch')
  await cast('aurora', 'mint', 'touch')
  await cast('meteors', 'gold', 'touch')
  await p.evaluate(async () => {
    const stage = document.querySelector('#stage')
    const native = stage.setPointerCapture
    stage.setPointerCapture = () => {}
    for (const type of ['pointerdown', 'pointerup']) {
      stage.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 3,
          pointerType: 'touch',
          clientX: 156,
          clientY: 380,
          isPrimary: true,
          bubbles: true,
        }),
      )
      if (type === 'pointerdown') await new Promise((r) => setTimeout(r, 850))
    }
    stage.setPointerCapture = native
  })
  assert.equal(await last(), 'star')
  await p.click('#clear')
  await p.evaluate(async () => {
    const { Camera } = await import('/src/camera.ts')
    Camera.prototype.start = function (feed) {
      this.video.srcObject = this.stream = document
        .createElement('canvas')
        .captureStream(0)
      window.feed = (pose, p = { x: 0.43, y: 0.39 }) => {
        const pt = { x: 0.86 - p.x * 0.72, y: 0.06 + p.y * 0.71 }
        feed(
          pose,
          pose === 'lost' ? [] : Array.from({ length: 21 }, () => pt),
          performance.now(),
        )
      }
    }
  })
  assert.equal(await p.locator('.light-orb[data-ready]').count(),0)
  await p.click('#camera')
  await p.click('#camera-outline')
  const hold = async (ms, end) =>
    p.evaluate(
      async ({ ms, end }) => {
        const t = setInterval(() => feed('point'), 40)
        await new Promise((r) => setTimeout(r, ms))
        clearInterval(t)
        if (end === 'open') {
          feed('navigate')
          await new Promise(r=>setTimeout(r,40))
        }
        feed(end)
      },
      { ms, end },
    )
  await hold(1000, 'lost')
  await p.waitForTimeout(250)
  assert.equal(await last(), null)
  assert.equal(await pixels(), 0)
  await hold(1200, 'open')
  assert.equal(await last(), 'star')
  await p.click('#clear')
  await cast('galaxy', 'gold', 'camera')
  await shot('camera')
  for (const kind of ['constellation', 'aurora', 'meteors', 'butterfly']) {
    await p.click('#clear')
    await cast(kind, 'gold', 'camera')
  }
  await p.click('#camera')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.reload()
  await p.waitForSelector('#magic', { state: 'attached' })
  await cast('butterfly', 'prism', 'touch')
  await p.waitForTimeout(600)
  const resting = await pixels()
  await p.waitForTimeout(450)
  assert.equal(await pixels(), resting)
  await p.waitForSelector('#magic:not([data-last])', { timeout: 24000 })
  assert.equal(await pixels(), 0)
  assert.equal(await p.isEnabled('#undo'), true, 'Lost the original stroke')
  await p.click('#clear')
  // Draw twice over the same place with the mouse. A data-last check alone
  // would pass even if the detector missed the second mark. In reduced motion
  // the first butterfly stays still, so we can compare the rendered layer.
  const mouseEight = async (skew) => {
    for (let i = 0; i <= 32; i++) {
      const t = 2 * Math.PI * i / 32
      const side = Math.sign(Math.sin(t))
      const x = 92 * Math.sin(t) * (1 + skew * side)
      const y = 41 * Math.sin(2 * t) * (1 + skew * side)
      await p.mouse.move(195 + x, 280 + y + 0.05 * x)
      if (!i) await p.mouse.down()
    }
    await p.mouse.up()
    await p.waitForTimeout(950)
  }
  await mouseEight(0)
  assert.equal(await last(), 'butterfly')
  const first = await pixels()
  assert.ok(first > 1000)
  await mouseEight(0.17)
  assert.equal(await last(), 'butterfly')
  assert.ok((await pixels()) > first * 1.2, 'Missing second butterfly')
  await p.click('#undo')
  await p.waitForTimeout(200)
  assert.equal(await pixels(), first, 'Undo should leave the first butterfly')
  await p.click('#clear')
  await cast('galaxy', 'blue', 'touch')
  const quiet = await pixels()
  await p.waitForTimeout(450)
  assert.equal(await pixels(), quiet)
  assert.deepEqual(errors, [])
  console.log(
    'Sky Magic passed. Six effects, touch, camera simulation, freeze, hold, loss, Undo and Clear.',
  )
} finally {
  await browser?.close()
  await server.close()
}
