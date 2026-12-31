import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = fileURLToPath(new URL('../../.local/', import.meta.url))
await mkdir(output, { recursive: true })
// Use Vite's source modules for a deterministic camera input boundary.
const server = await createServer({
  root,
  cacheDir: output + 'painting-cache',
  server: { host: '127.0.0.1', port: 4185, strictPort: true, hmr: false },
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300))
  })
  await p.goto('http://127.0.0.1:4185/')
  await p.waitForSelector('#guide', { timeout: 10000 })
  await p.evaluate(() => document.fonts.ready)
  await p.click('#guide')
  await p.waitForSelector('#magic-guide[open]')
  assert.equal(await p.locator('[data-lesson]').count(), 6)
  await p.click('[data-lesson=butterfly]')
  assert.equal(await p.textContent('#magic-guide h3'), 'Butterfly')
  await p.keyboard.press('ArrowRight')
  assert.equal(await p.getAttribute('[data-lesson=galaxy]', 'aria-pressed'), 'true')
  await p.keyboard.press('Escape')
  assert.equal(await p.isVisible('#magic-guide'), false)
  await p.click('#guide')
  await p.click('#mg-practice')
  const bends = process.argv.includes('--bends')
  const brushes = bends
    ? ['aurora', 'aurora', 'nebula', 'nebula']
    : ['stardust', 'aurora', 'nebula', 'constellation']
  const inks = ['gold', 'rose', 'violet', 'blue', 'mint', 'silver', 'prism']
  for (const [row, brush] of brushes.entries()) {
    for (const [col, ink] of inks.entries()) {
      const x = 65 + 182 * col,
        y = 150 + 115 * row
      await p.evaluate(
        ({ brush, ink }) => {
          const b = document.querySelector(
            '.hud-brush[data-brush=' + brush + ']',
          )
          const c = document.querySelector('[data-ink=' + ink + ']')
          b.click()
          c.click()
          if (b.ariaPressed !== 'true' || c.ariaChecked !== 'true')
            throw Error(brush + ' ' + ink)
        },
        { brush, ink },
      )
      const reverse = bends && row % 2 === 1
      await p.mouse.move(reverse ? x + 120 : x, y)
      await p.mouse.down()
      await p.evaluate(
        ({ x, y, reverse, bends }) => {
          const stage = document.querySelector('#stage')
          for (let i = 1; i <= 40; i++)
            stage.dispatchEvent(
              new PointerEvent('pointermove', {
                isPrimary: true,
                pointerId: 1,
                pointerType: 'mouse',
                bubbles: true,
                clientX: x + (reverse ? 40 - i : i) * 3,
                clientY: y - (bends ? 30 : 22) * Math.sin(((reverse ? 40 - i : i) * Math.PI) / 20),
              }),
            )
        },
        { x, y, reverse, bends },
      )
      await p.mouse.move(reverse ? x : x + 120, y)
      await p.mouse.up()
    }
  }
  await p.mouse.move(15, 600)
  await p.waitForTimeout(1100)
  // Sample only the transparent WebGL ink layer immediately after a render.
  const pixels = await p.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => {
          const source = document.querySelector('#stage')
          const copy = document.createElement('canvas')
          copy.width = innerWidth
          copy.height = innerHeight
          const ctx = copy.getContext('2d')
          // The test swatches use CSS coordinates even when the renderer
          // changes its backing resolution to keep up with the strokes.
          ctx.drawImage(source, 0, 0, copy.width, copy.height)
          const counts = []
          for (let row = 0; row < 4; row++)
            for (let col = 0; col < 7; col++) {
              const { data } = ctx.getImageData(
                65 + 182 * col,
                110 + 115 * row,
                120,
                80,
              )
              let count = 0
              for (let i = 3; i < data.length; i += 4) if (data[i] > 24) count++
              counts.push(count)
            }
          resolve(counts)
        }),
      ),
  )
  await p.screenshot({
    path: output + (bends ? 'sky-bends.jpg' : 'sky-matrix.jpg'),
    quality: 94,
  })
  assert.ok(
    pixels.every((n) => n > 70),
    JSON.stringify(pixels),
  )
  console.log(bends ? 'Aurora and Nebula, both directions in seven inks' : '28 visible brush and ink combinations')
  await p.focus('#charge')
  await p.keyboard.down('Space')
  await p.keyboard.up('Space')
  assert.match(await p.textContent('.hud-message'), /sky is yours/)
  await p.waitForSelector('#guide[aria-pressed=false]', { timeout: 8000 })
  await p.click('#clear')
  await p.evaluate(async () => {
    const { Camera } = await import('/src/camera.ts')
    const { poseOf } = await import('/src/gesture.ts')
    Camera.prototype.start = function (feed) {
      this.video.srcObject = this.stream = document
        .createElement('canvas')
        .captureStream(0)
      let t = performance.now()
      window.holdPose = (pose, target, ms = 0, vertical = 0.33, bend = 0) => {
        const rect =
          typeof target === 'string'
            ? document.querySelector(target).getBoundingClientRect()
            : null
        const x = rect
          ? (rect.left + rect.width / 2) / innerWidth
          : (target ?? 0.5)
        const y = rect ? (rect.top + rect.height / 2) / innerHeight : vertical
        const points = Array.from({ length: 21 }, () => ({
          x: 0.86 - x * 0.72,
          y: 0.06 + y * 0.71,
        }))
        if (pose === 'navigate') {
          const offsets = [
            [0.12, 0.56],
            [0.02, 0.47],
            [-0.02, 0.38],
            [0.06, 0.32],
            [0.13, 0.37],
            [0.05, 0.28],
            [0.03, 0.16],
            [0.01, 0.08],
            [0, 0],
            [0.13, 0.27],
            [0.17, 0.14],
            [0.2, 0.05],
            [0.22, -0.03],
            [0.19, 0.31],
            [0.24, 0.25],
            [0.21, 0.38],
            [0.17, 0.39],
            [0.24, 0.36],
            [0.29, 0.33],
            [0.26, 0.42],
            [0.23, 0.42],
          ]
          for (const [i, [dx, dy]] of offsets.entries()) {
            points[i].x -= dx
            points[i].y += dy
          }
          points[8].y += bend
          pose = poseOf(points, '', 0)
        }
        for (let i = 0; i <= ms; i += 50)
          feed(pose, pose === 'idle' ? [] : points, (t += 50))
      }
    }
  })
  await p.click('#camera')
  await p.click('#camera-outline')
  assert.equal(await p.getAttribute('.hud-privacy', 'aria-pressed'), 'true')
  const events = await p.evaluate(() => {
    const hold = window.holdPose
    const disabled = () => document.querySelector('#undo').ariaDisabled
    const checks = {}
    hold('navigate', null, 150)
    hold('navigate', '#guide', 700)
    checks.handbook = document.querySelector('#magic-guide').open
    hold('navigate', '#mg-practice', 700)
    checks.guide = document
      .querySelector('.hud-message')
      .textContent.startsWith('1 / 6')
    hold('point', '[data-ink=blue]', 700)
    checks.noInk = disabled() === 'true'
    hold('point', null, 200)
    hold('open', null, 150)
    hold('navigate', null, 150)
    checks.briefV = document.querySelector('.hud-message').textContent.startsWith('3 / 6')
    hold('navigate', '[data-ink=mint]', 600)
    checks.aimed = document.querySelector('.hud-message').textContent.startsWith('4 / 6')
    checks.wait =
      document.querySelector('[data-ink=mint]').ariaChecked === 'false'
    hold('navigate', '[data-ink=mint]', 50)
    checks.mint =
      document.querySelector('[data-ink=mint]').ariaChecked === 'true'
    hold('navigate', '.hud-brush[data-brush=aurora]', 700)
    checks.aurora =
      document.querySelector('.hud-brush[data-brush=aurora]').ariaPressed ===
      'true'
    hold('fist', null, 300)
    hold('open', null, 300)
    checks.finish = document
      .querySelector('.hud-message')
      .textContent.includes('sky is yours')
    hold('point', null, 200)
    hold('navigate', '#undo', 2000)
    checks.once = disabled() === 'false'
    hold('navigate', '#clear', 1400)
    hold('idle', null, 100)
    hold('navigate', '#clear', 1000)
    checks.loss = disabled() === 'false'
    hold('navigate', null, 100)
    hold('navigate', '#clear', 1400)
    checks.exit = disabled() === 'false'
    hold('navigate', '#clear', 50)
    checks.clear = disabled() === 'true'
    return checks
  })
  console.log(events)
  assert.ok(Object.values(events).every(Boolean))
  // The synthetic poses arrive in one task. The ring paints on the next frame.
  await p.locator('.nav-ring').waitFor({ state: 'visible', timeout: 1500 })
  const picker = p.locator('#colours')
  await p.evaluate(() => window.holdPose('navigate', null, 250))
  await picker.waitFor({ state: 'visible', timeout: 4000 })
  assert.equal(await picker.locator('output').textContent(), 'Aurora Mint')
  assert.equal(await picker.getAttribute('aria-modal'), 'true')
  assert.ok(await p.locator('#guide').evaluate((b) => !!b.closest('[inert]')))
  for (let i = 0; i < 12; i++) {
    await p.keyboard.press(i < 10 ? 'Tab' : 'Shift+Tab')
    assert.ok(await picker.evaluate((el) => el.contains(document.activeElement)))
  }
  const snapshot = async (name) => {
    await p.waitForTimeout(420)
    await p.screenshot({
      path: output + 'sky-colours-' + name + '.jpg',
      quality: 94,
    })
  }
  const activeBrush = () =>
    p.getAttribute('.hud-brush[aria-pressed=true]', 'data-brush')
  const sample = () =>
    picker.locator('.light-sample').evaluate((c) => c.toDataURL())
  const original = await sample()
  await p.evaluate(() => {
    window.holdPose('navigate', 0.53, 150, 0.41, -0.042)
  })
  assert.ok(await picker.evaluate((el) => el.classList.contains('aim-down')))
  await snapshot('joystick')
  await p.evaluate(() => window.holdPose('navigate', 0.5, 2350, 0.41))
  assert.equal(await picker.locator('.tool-name').textContent(), 'Nebula')
  await p.evaluate(() => window.holdPose('navigate', null, 150))
  assert.equal(await picker.locator('.tool-name').textContent(), 'Nebula')
  assert.notEqual(await sample(), original)
  assert.equal(await activeBrush(), 'aurora')
  assert.equal(await picker.locator('output').textContent(), 'Aurora Mint')
  await snapshot('desktop')
  await p.evaluate(() => window.holdPose('navigate', 0.65, 650))
  assert.equal(await picker.locator('output').textContent(), 'Prism')
  await p.evaluate(() => window.holdPose('navigate', 0.41, 150))
  assert.ok(await picker.evaluate((el) => el.classList.contains('aim-left')))
  assert.equal(await picker.locator('output').textContent(), 'Moonlight Silver')
  assert.equal(await p.getAttribute('[data-ink=mint]', 'aria-checked'), 'true')
  await p.evaluate(() => {
    window.holdPose('navigate', null, 850)
    window.holdPose('navigate', 0.35, 4250)
    window.holdPose('open', null, 200)
  })
  assert.equal(await picker.isVisible(), false)
  assert.equal(await activeBrush(), 'nebula')
  assert.equal(await p.getAttribute('[data-ink=mint]', 'aria-checked'), 'true')
  await p.evaluate(() => {
    window.holdPose('navigate', null, 550)
    window.holdPose('navigate', 0.48, 150, 0.25, 0.038)
    window.holdPose('navigate', null, 100)
    window.holdPose('navigate', 0.35, 250)
    window.holdPose('open', null, 200)
  })
  assert.equal(await p.getAttribute('[data-ink=blue]', 'aria-checked'), 'true')
  assert.equal(await activeBrush(), 'aurora')
  assert.equal(await p.getAttribute('#undo', 'aria-disabled'), 'true')
  await p.evaluate(() => window.holdPose('navigate', null, 550))
  await p.keyboard.press('ArrowDown')
  await p.click('#cancel-colours')
  assert.equal(await activeBrush(), 'aurora')
  await p.evaluate(() => window.holdPose('navigate', null, 600))
  assert.equal(await picker.isVisible(), false)
  assert.equal(await p.locator('#guide').evaluate((b) => !!b.closest('[inert]')), false)
  await p.evaluate(() => {
    window.holdPose('open', null, 150)
    window.holdPose('navigate', null, 550)
  })
  await p.keyboard.press('ArrowDown')
  await p.click('#apply-colours')
  assert.equal(await activeBrush(), 'nebula')
  assert.equal(await picker.isVisible(), false)
  await p.click('.hud-brush[data-brush=aurora]')
  await p.evaluate(() => window.holdPose('open', null, 150))
  await p.focus('#guide')
  await p.evaluate(() => window.holdPose('navigate', null, 550))
  await p.click('.light-orb[data-pos="2"]')
  assert.notEqual(await picker.locator('output').textContent(), 'Celestial Blue')
  await p.keyboard.press('Escape')
  assert.equal(await picker.isVisible(), false)
  assert.equal(await p.evaluate(() => document.activeElement.id), 'guide')
  assert.equal(await p.getAttribute('[data-ink=blue]', 'aria-checked'), 'true')
  // Leave a mark so the camera preview, Ready and toolbar coexist on resize.
  await p.evaluate(() => {
    window.holdPose('open', null, 150)
    window.holdPose('point', null, 150)
    window.holdPose('open', null, 150)
  })
  await p.waitForSelector('#ready')
  for (const [width, height] of [
    [1024, 768],
    [825, 600],
    [768, 1024],
    [721, 600],
    [667, 540],
    [667, 375],
    [568, 320],
    [540, 360],
    [520, 360],
    [480, 320],
    [390, 844],
    [320, 568],
  ]) {
    await p.setViewportSize({ width, height })
    await p.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    )
    const misses = await p.evaluate(() =>
      Array.from(document.querySelectorAll('#hud button'))
        .filter((b) => {
          const r = b.getBoundingClientRect()
          return (
            r.width > 0 &&
            (r.width < 43.99 ||
              r.height < 43.99 ||
              r.left < -1 ||
              r.right > innerWidth + 1 ||
              r.top < -1 ||
              r.bottom > innerHeight + 1 ||
              !b.contains(
                document.elementFromPoint(
                  r.left + r.width / 2,
                  r.top + r.height / 2,
                ),
              ))
          )
        })
        .map((b) => b.title || b.id),
    )
    if (misses.length) errors.push(width + 'px unreachable controls: ' + misses)
    if (width === 480) await snapshot('camera-480')
    await p.evaluate(() => window.holdPose('navigate', null, 550))
    assert.ok(await picker.isVisible())
    for (const name of ['Nebula', 'Constellation', 'Stardust', 'Aurora']) {
      await p.keyboard.press('ArrowDown')
      assert.equal(await picker.locator('.tool-name').textContent(), name)
    }
    await p.keyboard.press('ArrowUp')
    assert.equal(await picker.locator('.tool-name').textContent(), 'Stardust')
    if (width === 667 && height === 540) await snapshot('667-tall')
    else if ([320, 480, 568, 390, 667].includes(width)) await snapshot(width)
    const smallButtons = await picker.locator('button').evaluateAll(buttons =>
      buttons.filter(el => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && (r.width < 43.99 || r.height < 43.99)
      }).map(el => el.id || el.className))
    if (smallButtons.length) errors.push(width + 'px small buttons: ' + smallButtons)
    const overlaps = await p.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect()
      const panel = box('.light-panel'),
        help = box('.light-help'),
        camera = box('.hud-preview')
      return (
        panel.left < -1 ||
        panel.right > innerWidth + 1 ||
        panel.top < box('.hud-top').bottom ||
        panel.bottom > help.top ||
        (help.left < camera.right && help.bottom > camera.top)
      )
    })
    if (overlaps) errors.push('Picker layout ' + width)
    await p.evaluate(() => {
      window.holdPose('navigate', 0.65, 200)
      window.holdPose('idle', null, 1150)
    })
    assert.equal(await activeBrush(), 'aurora')
    assert.equal(await picker.isVisible(), false)
    assert.equal(
      await p.getAttribute('[data-ink=blue]', 'aria-checked'),
      'true',
    )
  }
  await p.evaluate(() => window.holdPose('navigate', '#camera', 1500))
  assert.equal(await p.getAttribute('#hud', 'data-mode'), 'pointer')
  assert.deepEqual(errors, [])
  console.log(
    'Tutorial, picker actions, hands-free controls, camera exit and twelve layouts passed',
  )
} finally {
  await browser?.close()
  await server.close()
}
