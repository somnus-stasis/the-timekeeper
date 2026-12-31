// Run the same 32-stroke workload on a local production build, no webcam needed.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { startLoadSample } from './load.mjs'
const root = fileURLToPath(new URL('../', import.meta.url))
const server = await preview({
  root,
  configFile: false,
  build: {
    outDir: resolve(
      process.argv.slice(2).find((a) => !a.startsWith('--')) || root + 'dist',
    ),
  },
  preview: { host: '127.0.0.1', port: 4193, strictPort: true },
})
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 350))
  })
  const turnover = process.argv.includes('--turnover')
  const wide = process.argv.includes('--wide')
  for (const width of turnover ? [1150] : wide ? [2200] : [1150, 2200]) {
    await page.setViewportSize({ width, height: Math.round((width * 9) / 16) })
    await page.goto('http://127.0.0.1:4193/')
    await page.waitForSelector('#sound')
    await page.click('#sound')
    if (process.argv.includes('--rain')) {
      await page.waitForFunction(() => {
        const stars = document.querySelector('#distant-stars') ?? document.querySelector('#night > canvas')
        const opacity = stars.style.opacity
        return opacity !== '' && Number(opacity) < 0.45
      }, undefined, {timeout: 60000})
    }
    const finishLoad = startLoadSample()
    const result = await page.evaluate(async ({turnover, arcs}) => {
      const canvas = document.querySelector('#stage')
      const gl = canvas.getContext('webgl2')
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'
      // Synthetic events have no native pointer to capture.
      canvas.setPointerCapture = () => {}
      const event = (type, x, y) =>
        canvas.dispatchEvent(
          new PointerEvent(type, {
            clientX: x * innerWidth,
            clientY: y * innerHeight,
            isPrimary: true,
            pointerId: 1,
            pointerType: 'mouse',
            bubbles: true,
          }),
        )
      const draw = (n) => {
        document.querySelectorAll('.hud-brush')[n % 4].click()
        document.querySelectorAll('.hud-swatch')[n % 7].click()
        const x = 0.08 + 0.205 * (n % 4),
          y = 0.14 + 0.069 * Math.floor((n % 32) / 4)
        event('pointerdown', x, y)
        for (let i = 1; i <= 18; i++)
          event(
            'pointermove',
            x + (0.18 * i) / 18,
            y + 0.028 * Math.sin(i * (turnover || arcs ? 0.17 : 0.35)),
          )
        event('pointerup', x + 0.18, y)
      }
      if (turnover) {
        // Count typed-array bytes submitted during each replacement frame.
        // Use open arcs to keep shape recognition from triggering extra effects.
        const frame = () => new Promise(requestAnimationFrame)
        for (let i = 0; i < 32; i++) draw(i)
        await frame()
        await frame()
        const upload = gl.bufferSubData
        let bytes = 0
        gl.bufferSubData = function (target, offset, data, start = 0, count = 0) {
          const size = data.BYTES_PER_ELEMENT || 1
          bytes += count ? count * size : data.byteLength - start * size
          return upload.apply(this, arguments)
        }
        const uploads = []
        try {
          for (let i = 32; i < 40; i++) {
            bytes = 0
            draw(i)
            await frame()
            uploads.push(bytes)
          }
        } finally {
          gl.bufferSubData = upload
        }
        return { gpu, uploads, totalBytes: uploads.reduce((a, b) => a + b, 0) }
      }
      for (let i = 0; i < 31; i++) draw(i)
      event('pointerdown', 0.5, 0.5)
      const frames = [],
        work = []
      let prev, start, sent
      const percentile = (a, p) =>
        a.slice().sort((a, b) => a - b)[Math.floor(a.length * p)]
      const round = (v) => Number(v.toFixed(2))
      return new Promise((resolve) => {
        function tick(t) {
          start ??= t
          const elapsed = t - start
          if (elapsed > 2500) {
            frames.push(t - prev)
            work.push(performance.now() - sent)
          }
          if (elapsed >= 12500) {
            event('pointerup', 0.5, 0.5)
            resolve({
              gpu,
              viewportWidth: innerWidth,
              lastSpell: document.querySelector('#magic').dataset.last ?? null,
              width: canvas.width,
              frames: frames.length,
              over25ms: frames.filter(ms => ms > 25).length,
              medianMs: round(percentile(frames, 0.5)),
              p95Ms: round(percentile(frames, 0.95)),
              meanMs: round(frames.reduce((a, b) => a + b) / frames.length),
              inputToNextCallbackP95: round(percentile(work, 0.95)),
            })
            return
          }
          prev = t
          sent = performance.now()
          event(
            'pointermove',
            0.5 + 0.12 * Math.sin(elapsed * 0.003),
            0.53 + 0.08 * Math.cos(elapsed * 0.004),
          )
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
    }, {turnover, arcs: process.argv.includes('--arcs')})
    console.log({ ...result, ...finishLoad() })
    if (turnover) assert.ok(result.uploads.every((bytes) => bytes > 0))
    assert.deepEqual(errors, [])
  }
} finally {
  await browser?.close()
  server.httpServer.close()
}
