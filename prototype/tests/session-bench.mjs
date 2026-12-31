// Only the test page substitutes the camera and guides the returned hand.
// Real local inference runs on a moving open-palm image before substitution.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { startLoadSample } from './load.mjs'
import { chromium } from 'playwright'
import { preview } from 'vite'

const seconds = Number(process.argv[2] ?? 60)
assert.ok(seconds >= 10 && seconds <= 600)
const image = await readFile(new URL('../../.local/right_hands.jpg', import.meta.url))
const root = fileURLToPath(new URL('../', import.meta.url))
const buildPath = process.argv.find(arg => arg.startsWith('--dist='))?.slice(7)
const server = await preview({
  root,
  build: { outDir: buildPath ? resolve(buildPath) : 'dist' },
  preview: { host: '127.0.0.1', port: 4197, strictPort: true },
})
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader', '--mute-audio', '--use-fake-device-for-media-stream'],
  })
  const page = await browser.newPage({ viewport: { width: 1150, height: 647 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message.slice(0, 400)))
  page.on('console', message => {
    if (message.text().startsWith('Camera worker fallback')) console.warn(message.text().slice(0, 600))
  })
  await page.addInitScript(({gpuTrial, warm}) => {
    const stats = window.stats = {
      frames: [], hand: [], inference: [], nextFrame: [], capture: [], worker: [], compute: [], strokes: 0,
    }
    let lastStroke = -1
    window.Worker = class extends Worker {
      postMessage(data, ...rest) {
        // A test-only comparison. Never change device or app preferences.
        if (data?.options?.baseOptions) {
          this.boot = performance.now()
          stats.delegate = data.options.baseOptions.delegate
        }
        if (gpuTrial && data?.options?.baseOptions) {
          stats.delegate = 'GPU'
          const canvas = new OffscreenCanvas(1, 1)
          const options = { ...data.options, baseOptions: { ...data.options.baseOptions, delegate: 'GPU' }, canvas }
          return super.postMessage({ ...data, options }, [canvas])
        }
        if (data?.frame && Number.isFinite(data.stamp)) {
          this.posted = performance.now()
          stats.sent = (stats.sent ?? 0) + 1
        }
        return super.postMessage(data, ...rest)
      }
      constructor(...args) {
        super(...args)
        this.addEventListener('message', event => {
          const { data } = event
          if (this.boot && data?.error) stats.workerError = String(data.error).slice(0, 400)
          if (this.boot && data?.ready) {
            stats.readyMs = performance.now() - this.boot
            // Optional diagnostic only. Let the first graph run finish under
            // the startup deadline before the app starts its frame watchdog.
            if (warm && !this.warmStart) {
              event.stopImmediatePropagation()
              const blank = new OffscreenCanvas(352, 288)
              blank.getContext('2d').fillRect(0, 0, 352, 288)
              const frame = blank.transferToImageBitmap()
              this.warmStart = performance.now()
              super.postMessage({frame, stamp: this.warmStart}, [frame])
              return
            }
          }
          if (this.warmStart && data?.stamp === this.warmStart) {
            event.stopImmediatePropagation()
            stats.warmMs = performance.now() - this.warmStart
            this.dispatchEvent(new MessageEvent('message', {data: {ready: true}}))
            return
          }
          if (Number.isFinite(data?.stamp)) stats.replies = (stats.replies ?? 0) + 1
          if (!Number.isFinite(data?.stamp) || !stats.start) return
          const now = performance.now()
          const t = now - stats.start
          stats.inference.push(now - data.stamp)
          stats.capture.push(this.posted - data.stamp)
          stats.worker.push(now - this.posted)
          if (Number.isFinite(data.computeMs)) stats.compute.push(data.computeMs)
          if (data.points?.length !== 21 || now - data.stamp >= 400) return
          stats.hand.push(now)
          // Keep the detected wrist and steer the index tip through an arc.
          // Open the hand between strokes so real gesture timing gates apply.
          const stroke = Math.floor(t / 1150)
          const f = (t % 1150) / 900
          if (f > 1) return
          if (stroke !== lastStroke) {
            stats.strokes++
            lastStroke = stroke
          }
          const p = data.points
          for (const i of [12, 16, 20]) p[i] = p[0]
          p[6] = p[0]
          p[8] = { x: 0.73 - 0.46 * f, y: 0.17 + 0.032 * (stroke % 8) + 0.06 * Math.sin(f * Math.PI) }
          data.label = 'Pointing_Up'
          data.score = 1
          requestAnimationFrame(() => stats.nextFrame.push(performance.now() - data.stamp))
        })
        this.addEventListener('error', e => {
          if (this.boot) stats.workerError = e.message.slice(0, 400)
        })
      }
      terminate() {
        if (this.boot && this.posted)
          stats.terminatedAfterPostMs = performance.now() - this.posted
        super.terminate()
      }
    }
  }, {gpuTrial: process.argv.includes('--gpu'), warm: process.argv.includes('--warm')})
  await page.goto('http://127.0.0.1:4197/')
  await page.waitForSelector('#sound')
  const startup = await page.evaluate(async () => {
    await document.querySelector('#cityplate img').decode()
    await document.fonts.ready
    await new Promise(requestAnimationFrame)
    const files = performance.getEntriesByType('resource')
    return {
      artworkAndFontsMs: performance.now(),
      startupBytes: files.reduce((sum, file) => sum + file.encodedBodySize, 0),
      cameraAssetsBeforeConsent: files.filter(file => /vision|tracker/.test(file.name)).length,
    }
  })
  assert.equal(startup.cameraAssetsBeforeConsent, 0)
  await page.click('#sound')
  await page.evaluate(async (src) => {
    const img = new Image()
    img.src = src
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 480
    canvas.height = 400
    const ctx = canvas.getContext('2d')
    const update = () => {
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, 480, 400)
      ctx.drawImage(img, 360, 0, 360, 382, 60 + 38 * Math.sin(performance.now() / 500), 9, 360, 382)
    }
    update()
    window.timer = setInterval(update, 1000 / 30)
    navigator.mediaDevices.getUserMedia = async () => (window.stream = canvas.captureStream(30))
  }, 'data:image/jpeg;base64,' + image.toString('base64'))
  await page.click('#camera')
  const granted = Date.now()
  await page.click('#camera-outline')
  await page.waitForSelector('#hud[data-mode=camera][data-pose=open]')
  const firstHandMs = Date.now() - granted
  const detector = await page.evaluate(() => {
    const {delegate, readyMs, warmMs, sent, replies, terminatedAfterPostMs, workerError} = window.stats
    return {delegate, readyMs, warmMs, sent, replies, terminatedAfterPostMs, workerError}
  })
  console.log('Detector startup', detector)
  if (detector.terminatedAfterPostMs || detector.workerError) {
    await page.click('#camera')
    throw new Error('Tracking fell back to the main thread during startup. No worker benchmark.')
  }
  await page.waitForTimeout(2500)
  const cdp = await page.context().newCDPSession(page)
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage')
    const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage')
    return { jsMiB: +(usedSize / 1048576).toFixed(2), backingMiB: +(backingStorageSize / 1048576).toFixed(2) }
  }
  const before = await heap()
  const finishLoad = startLoadSample()
  const result = await page.evaluate(async (duration) => {
    const s = window.stats
    const stage = document.querySelector('#stage')
    const gl = stage.getContext('webgl2')
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const gpu = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
    const start = s.start = performance.now()
    let previous, mark = start, frames = 0, hands = 0
    const intervals = []
    await new Promise(resolve => {
      function tick(now) {
        if (previous) s.frames.push(now - previous)
        previous = now
        if (now - mark >= 15000 || now - start >= duration && now - mark > 1000) {
          const seconds = (now - mark) / 1000
          intervals.push({ seconds, fps: (s.frames.length - frames) / seconds, handsPerSec: (s.hand.length - hands) / seconds })
          frames = s.frames.length
          hands = s.hand.length
          mark = now
        }
        if (now - start >= duration) resolve()
        else requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    s.start = 0
    const elapsed = (performance.now() - start) / 1000
    function timing(list) {
      const sorted = list.slice().sort((a, b) => a - b)
      return { count: list.length, p50: sorted[Math.floor(list.length * 0.5)], p95: sorted[Math.floor(list.length * 0.95)] }
    }
    return {
      gpu, elapsed, width: stage.width, sweeps: s.strokes,
      fps: s.frames.length / elapsed, frameMs: timing(s.frames),
      validHandsPerSec: s.hand.length / elapsed,
      captureMs: timing(s.capture),
      workerComputeMs: timing(s.compute), workerError: s.workerError, intervals,
      workerRoundTripMs: timing(s.worker),
      captureToResultMs: timing(s.inference),
      captureToNextCallbackMs: timing(s.nextFrame),
      painted: document.querySelector('#undo').ariaDisabled === 'false',
    }
  }, seconds * 1000)
  const { cpuBusyPercent, freeMiB } = finishLoad()
  const after = await heap()
  await page.click('#camera')
  assert.ok(await page.evaluate(() => {
    clearInterval(window.timer)
    return window.stream.getTracks().every(t => t.readyState === 'ended')
  }))
  console.log(JSON.stringify({ startup, firstHandMs, cpuBusyPercent, freeMiB, ...result, before, after }, (_, v) => typeof v === 'number' ? +v.toFixed(2) : v))
  assert.ok(result.captureToResultMs.count, 'No detector worker samples. Main-thread fallback cannot produce a worker benchmark.')
  assert.ok(result.painted && result.validHandsPerSec > 0 && result.captureToNextCallbackMs.count)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
