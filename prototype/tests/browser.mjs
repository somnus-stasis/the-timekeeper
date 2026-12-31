import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
const output = fileURLToPath(new URL('../../.local/', import.meta.url))
await mkdir(output, { recursive: true })
const server = await preview({
  root,
  configFile: false,
  preview: { host: '127.0.0.1', port: 4183, strictPort: true },
})
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream'],
})
const errors = []
try {
  const p = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    hasTouch: true,
  })
  p.on('pageerror', (e) => {
    console.log(e.message)
    errors.push(e.message)
  })
  p.on('console', (m) => {
    // MediaPipe writes this initialization notice to stderr.
    if (m.text().trim() === 'INFO: Created TensorFlow Lite XNNPACK delegate for CPU.') return
    if (m.type() === 'error') {
      console.log(m.text().slice(0, 1000))
      errors.push(m.text())
    }
  })
  p.on('request', (r) => {
    if (
      r.url().startsWith('http') &&
      !r.url().startsWith('http://127.0.0.1:4183/')
    )
      errors.push(r.url())
  })
  await p.goto('http://127.0.0.1:4183/')
  await p.waitForSelector('#camera')
  await p.evaluate(() => document.fonts.ready)
  const snap = async (name) => {
    await p.waitForTimeout(280)
    await p.screenshot({ path: output + 'sky-' + name + '.jpg', quality: 91 })
    console.log(name)
  }
  const checkControls = async (mode) => {
    const issues = await p.evaluate(() => {
      const problems = []
      const labels = document.querySelectorAll('#camera span')
      if ([...labels].filter(el => el.getClientRects().length && el.textContent.trim()).length !== 1)
        problems.push('Expected a single camera label')
      const controls = document.querySelectorAll(
        '#camera, #charge, #clear, #undo, #sound, #guide, #ready, .hud-swatch, .hud-brush, .hud-privacy',
      )
      for (const el of controls) {
        if (el.matches('.hud-privacy') && !el.getClientRects().length) continue
        const r = el.getBoundingClientRect()
        const label = el.id || el.getAttribute('aria-label')
        if (r.width < 43.99 || r.height < 43.99)
          problems.push(label + ' size ' + r.width + ' × ' + r.height)
        if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
          problems.push(label + ' outside viewport')
        if (!el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
          problems.push(label + ' covered')
      }
      return problems
    })
    errors.push(...issues.map(issue => mode + ' ' + p.viewportSize().width + ' ' + issue))
  }
  await snap('intro')
  await p.mouse.move(663, 200)
  await p.mouse.down()
  await p.evaluate(() => {
    const stage = document.querySelector('#stage')
    const trace = (x, y) =>
      stage.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 1,
          isPrimary: true,
          pointerType: 'mouse',
          clientX: x,
          clientY: y,
          bubbles: true,
        }),
      )
    for (let i = 0; i <= 112; i++) {
      const t = (i / 112) * 2 * Math.PI
      trace(
        663 + 177 * Math.sin(t) ** 3,
        239 -
          9 *
            (13 * Math.cos(t) -
              5 * Math.cos(2 * t) -
              2 * Math.cos(3 * t) -
              Math.cos(4 * t)),
      )
    }
  })
  await p.mouse.up()
  assert.equal(await p.getAttribute('#undo', 'aria-disabled'), 'false')
  await snap('heart')
  if (process.argv.includes('--hands')) {
    const pics = await Promise.all(
      ['fist', 'right_hands'].map(
        async (name) =>
          'data:image/jpeg;base64,' +
          (await readFile(output + name + '.jpg')).toString('base64'),
      ),
    )
    await p.evaluate(async (data) => {
      const imgs = await Promise.all(
        data.map(async (src) => {
          const i = new Image()
          i.src = src
          await i.decode()
          return i
        }),
      )
      const el = document.createElement('canvas')
      el.width = 480
      el.height = 400
      const c = el.getContext('2d')
      window.pose = 'open'
      const frame = () => {
        c.fillStyle = '#fff'
        c.fillRect(0, 0, 480, 400)
        if (window.pose === 'open')
          c.drawImage(imgs[1], 360, 0, 360, 382, 60, 9, 360, 382)
        else c.drawImage(imgs[0], 60, 20, 360, 360)
      }
      frame()
      window.poseTimer = setInterval(frame, 45)
      navigator.mediaDevices.getUserMedia = async () =>
        (window.stream = el.captureStream(20))
    }, pics)
    await p.click('#camera')
    assert.equal(await p.evaluate(() => !!window.stream), false)
    await p.keyboard.press('Escape')
    assert.equal(await p.isVisible('#camera-consent'), false)
    assert.equal(await p.evaluate(() => !!window.stream), false)
    await p.click('#camera')
    await snap('camera-consent')
    await p.click('#camera-video')
    const pose = async (name) => {
      await p.evaluate((n) => (window.pose = n), name)
      try {
        await p.waitForSelector(
          '#hud[data-mode=camera][data-pose=' + name + ']',
          { timeout: 24000 },
        )
      } catch (e) {
        console.log(await p.textContent('.hud-message'))
        throw e
      }
    }
    await pose('open')
    await snap('camera')
    await checkControls('camera')
    await p.click('.hud-privacy')
    await p.setViewportSize({ width: 320, height: 568 })
    await pose('fist')
    await snap('private')
    await pose('open')
    await checkControls('private')
    await p.click('#camera')
    assert.ok(
      await p.evaluate(() =>
        window.stream.getTracks().every((t) => t.readyState === 'ended'),
      ),
    )
    assert.equal(
      await p.locator('.hud-preview-canvas').evaluate((c) => c.width),
      0,
    )
    await p.evaluate(() => clearInterval(window.poseTimer))
    await p.setViewportSize({ width: 1366, height: 768 })
    console.log('Camera tracking, skeleton preview and cleanup passed')
  }
  await p.click('#undo')
  assert.equal(await p.getAttribute('#undo', 'aria-disabled'), 'true')
  await p.click('[data-ink=violet]')
  await p.mouse.move(300, 280)
  await p.mouse.down()
  await p.mouse.move(950, 210, { steps: 8 })
  await p.mouse.up()
  await p.focus('#charge')
  await p.keyboard.down('Space')
  await p.waitForTimeout(750)
  await snap('held')
  await p.keyboard.up('Space')
  await snap('burst')
  await p.click('#clear')
  assert.equal(await p.getAttribute('#undo', 'aria-disabled'), 'true')
  await p.click('#sound')
  assert.equal(await p.getAttribute('#sound', 'aria-pressed'), 'false')
  await p.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Denied', 'NotAllowedError')
    }
  })
  await p.click('#camera')
  await p.click('#camera-outline')
  await p.waitForSelector('#hud[data-mode=pointer]')
  assert.match(await p.textContent('.hud-message'), /declined/i)
  console.log('denied', await p.textContent('.hud-message'))
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [568, 320],
    [640, 360],
    [667, 375],
    [720, 375],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(120)
    await p.touchscreen.tap(width * 0.45, height * 0.38)
    assert.equal(await p.getAttribute('#undo', 'aria-disabled'), 'false')
    await snap(width)
    await checkControls('touch')
    await p.click('#camera')
    await p.waitForSelector('#camera-consent[open]')
    assert.equal(await p.evaluate(() => document.activeElement.id), 'camera-outline')
    if ([320, 667].includes(width)) await snap('consent-' + width)
    await p.click('#camera-cancel')
    assert.equal(await p.getAttribute('#hud', 'data-mode'), 'pointer')
    assert.equal(await p.evaluate(() => document.activeElement.id), 'camera')
    await p.tap('#clear')
  }
  // A grant arriving after cancellation must immediately release the stream.
  await p.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      new Promise((resolve) => {
        window.lateGrant = () => {
          const stream = document.createElement('canvas').captureStream(0)
          window.lateTrack = stream.getVideoTracks()[0]
          resolve(stream)
        }
      })
  })
  await p.click('#camera')
  await p.click('#camera-outline')
  await p.waitForSelector('#hud[data-mode=starting]')
  await p.click('#camera')
  await p.evaluate(() => window.lateGrant())
  await p.waitForFunction(() => window.lateTrack.readyState === 'ended')
  assert.equal(await p.getAttribute('#hud', 'data-mode'), 'pointer')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  server.httpServer.close()
}
