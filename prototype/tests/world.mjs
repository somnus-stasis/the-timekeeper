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
  preview: { host: '127.0.0.1', port: 4198, strictPort: true },
})
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  // Use one raster backend for all samples to avoid a CPU fallback partway
  // through readback. Count repaints independently of the image comparison.
  await p.addInitScript(() => {
    window.streetDraws = 0
    const context = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      if (this.id === 'street' && type === '2d') {
        return context.call(this, type, {
          ...options,
          willReadFrequently: true,
        })
      }
      return context.call(this, type, options)
    }
    const clear = CanvasRenderingContext2D.prototype.clearRect
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.id === 'street') window.streetDraws++
      return clear.apply(this, args)
    }
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const open = async () => {
    await p.goto('http://127.0.0.1:4198/')
    await p.waitForSelector('#street')
    await p.click('#sound')
    await p.waitForTimeout(900)
  }
  const snap = (name) =>
    p.screenshot({ path: output + 'world-' + name + '.jpg', quality: 94 })
  const frame = () =>
    p.evaluate(() => {
      const canvas = document.querySelector('#street')
      const plate = document.querySelector('#cityplate')
      const ctx = canvas.getContext('2d')
      const measure = (x, y, w, h) => {
        const pixels = ctx.getImageData(
          (x * canvas.width) / 1672,
          ((y - 316) * canvas.height) / 625,
          (w * canvas.width) / 1672,
          (h * canvas.height) / 625,
        ).data
        let sum = 0
        for (let i = 0; i < pixels.length; i += 4)
          sum += (pixels[i] + pixels[i + 1] + pixels[i + 2]) * pixels[i + 3]
        return sum
      }
      return {
        draws: window.streetDraws,
        traffic: measure(1020, 720, 540, 165),
        train: measure(15, 548, 752, 289),
        palms: measure(20, 420, 450, 210),
        transform: plate.style.transform,
      }
    })
  await open()
  const moving = await frame()
  await p.waitForTimeout(620)
  const later = await frame()
  console.log('Street samples', moving, later)
  for (const key of ['traffic', 'train', 'palms']) {
    assert.ok(moving[key] > 0, key + ' is visible')
    assert.notEqual(moving[key], later[key], key + ' moves')
  }
  await snap('night')
  await p.click('[data-ink=prism]')
  await p.mouse.move(260, 252)
  await p.mouse.down()
  for (let i = 1; i <= 50; i++)
    await p.mouse.move(260 + i * 19, 252 + 76 * Math.sin(i * 0.15) - 1.4 * i)
  await p.mouse.up()
  await p.hover('#sound')
  await p.waitForTimeout(470)
  await snap('paint')
  await p.focus('#charge')
  await p.keyboard.down('Space')
  await p.waitForTimeout(180)
  const still = await frame()
  await p.waitForTimeout(700)
  assert.deepEqual(await frame(), still)
  await snap('held')
  await p.keyboard.up('Space')
  await p.waitForTimeout(350)
  const resumed = await frame()
  assert.notEqual(resumed.traffic, still.traffic)
  assert.notEqual(resumed.train, still.train)
  await snap('release')
  await p.setViewportSize({ width: 390, height: 844 })
  await p.waitForTimeout(570)
  await snap('portrait')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.setViewportSize({ width: 1440, height: 900 })
  await open()
  const quiet = await frame()
  await p.waitForTimeout(500)
  assert.deepEqual(await frame(), quiet)
  // With traffic motion disabled, only the sampled car highlights can change.
  await p.click('[data-ink=mint]')
  await p.mouse.move(755, 185)
  await p.mouse.down()
  await p.mouse.move(1390, 185, { steps: 12 })
  await p.mouse.up()
  await p.waitForTimeout(400)
  const tinted = await frame()
  assert.ok(tinted.traffic > quiet.traffic)
  assert.equal(tinted.train, quiet.train)
  await p.click('#undo')
  await p.waitForTimeout(400)
  // Re-rasterizing antialiased sprite edges can vary slightly after a readback.
  const restored = await frame()
  console.log(
    'Traffic intensity before, tinted and undone',
    quiet.traffic,
    tinted.traffic,
    restored.traffic,
  )
  const tolerance = Math.min(
    quiet.traffic * 0.001,
    (tinted.traffic - quiet.traffic) * 0.02,
  )
  assert.ok(Math.abs(restored.traffic - quiet.traffic) < tolerance)
  assert.equal(restored.train, quiet.train)
  assert.equal(restored.palms, quiet.palms)
  assert.deepEqual(errors, [])
  console.log('Street motion, hold, resume and reduced motion passed')
} finally {
  await browser?.close()
  server.httpServer.close()
}
