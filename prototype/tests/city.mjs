import { chromium } from 'playwright'
import { preview } from 'vite'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const root = fileURLToPath(new URL('../', import.meta.url))
const output = fileURLToPath(new URL('../../.local/', import.meta.url))
await mkdir(output, { recursive: true })
const server = await preview({
  root,
  configFile: false,
  preview: { host: '127.0.0.1', port: 4195, strictPort: true },
})
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 450))
  })
  await p.goto('http://127.0.0.1:4195/')
  await p.waitForSelector('#sound', { timeout: 10000 })
  await p.click('#sound')
  await p.waitForTimeout(1250)
  const snap = async (name) =>
    p.screenshot({ path: output + 'city-' + name + '.jpg', quality: 95 })
  const draw = async (ink, brush, fn) => {
    await p.click('[data-ink=' + ink + ']')
    await p.click('.hud-brush[data-brush=' + brush + ']')
    const pts = Array.from({ length: 101 }, (_, i) => fn(i / 100))
    await p.mouse.move(...pts[0])
    await p.mouse.down()
    await p.evaluate((pts) => {
      const canvas = document.querySelector('#stage')
      for (const [clientX, clientY] of pts)
        canvas.dispatchEvent(
          new PointerEvent('pointermove', {
            pointerId: 1,
            pointerType: 'mouse',
            isPrimary: true,
            bubbles: true,
            clientX,
            clientY,
          }),
        )
    }, pts)
    await p.mouse.move(...pts.at(-1))
    await p.mouse.up()
    await p.hover('#sound')
  }
  // Sample plated surfaces in the composited WebGL layer, away from the strokes.
  const inspect = () =>
    p.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => {
            const rect = document
              .querySelector('#cityplate')
              .getBoundingClientRect()
            const canvas = document.querySelector('#stage')
            const scaleX = canvas.width / innerWidth
            const scaleY = canvas.height / innerHeight
            const plate = {
              left: rect.left * scaleX,
              top: rect.top * scaleY,
              width: rect.width * scaleX,
              height: rect.height * scaleY,
            }
            const gl = canvas.getContext('webgl2')
            const data = new Uint8Array(canvas.width * canvas.height * 4)
            gl.readPixels(
              0,
              0,
              canvas.width,
              canvas.height,
              gl.RGBA,
              gl.UNSIGNED_BYTE,
              data,
            )
            const region = (x0, y0, x1, y1) => {
              const x = Math.max(
                0,
                Math.round(plate.left + (plate.width * x0) / 1672),
              )
              const y = Math.max(
                0,
                Math.round(plate.top + (plate.height * y0) / 941),
              )
              const endX = Math.min(
                canvas.width,
                Math.round(plate.left + (plate.width * x1) / 1672),
              )
              const endY = Math.min(
                canvas.height,
                Math.round(plate.top + (plate.height * y1) / 941),
              )
              const rgb = [0, 0, 0]
              for (let row = y; row < endY; row++)
                for (let col = x; col < endX; col++) {
                  const i = ((canvas.height - row - 1) * canvas.width + col) * 4
                  for (let k = 0; k < 3; k++) rgb[k] += data[i + k]
                }
              return rgb.map(
                (c) =>
                  Math.round((c / Math.max(1, (endX - x) * (endY - y))) * 10) /
                  10,
              )
            }
            resolve({
              west: region(15, 335, 195, 510),
              east: region(1440, 390, 1650, 585),
              road: region(1030, 738, 1500, 872),
              testPatch: region(1150, 760, 1380, 844),
              rail: region(90, 770, 390, 840),
              monas: region(822, 501, 846, 598),
              sky: region(733, 34, 911, 94),
            })
          }),
        ),
    )
  await snap('before')
  const wave = (t) => Math.sin(2 * Math.PI * t)
  await draw('blue', 'aurora', (t) => [
    68 + 554 * t,
    180 + 116 * t + 52 * wave(t),
  ])
  await draw('rose', 'stardust', (t) => [
    1298 - 554 * t,
    180 + 116 * t + 52 * wave(t),
  ])
  await p.waitForTimeout(1150)
  await snap('split')
  const split = await inspect()
  console.log('City channels', split)
  assert.deepEqual(errors, [])
  assert.ok(split.west[2] > split.west[0] + 1)
  assert.ok(split.rail[2] > split.rail[0] + 1)
  assert.ok(split.east[0] > split.east[2] + 1)
  assert.ok(split.road[0] > split.road[2] + 1)
  assert.ok(Math.max(...split.monas) > 1)
  assert.deepEqual(split.sky, [0, 0, 0])
  // Stand in for an opaque car at a fixed plate coordinate. The WebGL
  // reflection should disappear behind it while the rest of the road stays lit.
  await p.evaluate(() => {
    const ctx = document.querySelector('#street').getContext('2d')
    ctx.clearRect = function (...args) {
      CanvasRenderingContext2D.prototype.clearRect.apply(this, args)
      this.save()
      this.globalAlpha = 1
      this.fillStyle = '#222'
      this.fillRect(1140, 750, 250, 104)
      this.restore()
      window.patchDrawn = true
    }
  })
  await p.waitForFunction(() => window.patchDrawn)
  const masked = await inspect()
  assert.ok(split.testPatch[0] > 5)
  assert.ok(masked.testPatch[0] < split.testPatch[0] * 0.12)
  assert.ok(masked.road[0] > 5)
  await p.evaluate(() => {
    delete document.querySelector('#street').getContext('2d').clearRect
  })
  await p.click('#undo')
  await p.waitForTimeout(200)
  const undone = await inspect()
  assert.ok(undone.road[0] < split.road[0] * 0.5)
  await p.click('#clear')
  await p.waitForTimeout(250)
  assert.deepEqual((await inspect()).west, [0, 0, 0])
  await draw('prism', 'stardust', (t) => [
    130 + 1106 * t,
    235 + 67 * Math.sin(3 * Math.PI * t) - 66 * Math.sin(t * Math.PI),
  ])
  await p.waitForTimeout(1350)
  await snap('prism')
  const before = await inspect()
  await p.waitForTimeout(650)
  assert.notDeepEqual((await inspect()).road, before.road)
  await p.setViewportSize({ width: 390, height: 844 })
  await p.waitForTimeout(450)
  await snap('mobile')
  assert.ok(Math.max(...(await inspect()).monas) > 1)
  await p.click('#clear')
  await p.click('[data-ink=mint]')
  await p.focus('#charge')
  await p.keyboard.down('Space')
  await p.waitForTimeout(450)
  await p.keyboard.up('Space')
  await p.waitForTimeout(125)
  const flash = await inspect()
  assert.ok(flash.monas[1] > 1)
  await snap('burst')
  await p.waitForTimeout(1700)
  assert.deepEqual((await inspect()).monas, [0, 0, 0])
  assert.deepEqual(errors, [])
  console.log(
    'Surface alignment, palette, undo, clear, portrait and burst decay passed',
  )
} finally {
  await browser?.close()
  server.httpServer.close()
}
