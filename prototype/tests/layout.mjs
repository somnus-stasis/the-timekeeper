import { chromium } from 'playwright'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

// Run against an existing production build; this script never builds or uses a camera.
const root = fileURLToPath(new URL('../', import.meta.url))
const origin = 'http://127.0.0.1:4196'
const sizes = [
  [320, 568], [360, 640], [390, 844], [430, 932],
  [480, 320], [520, 360], [540, 360], [568, 320],
  [667, 375], [720, 375], [740, 360], [768, 1024], [820, 1180],
  [844, 390], [896, 414], [960, 600], [1024, 768], [1366, 768],
]
const inks = ['gold', 'rose', 'violet', 'blue', 'mint', 'silver', 'prism']
const brushes = ['stardust', 'aurora', 'nebula', 'constellation']
const header = ['.hud-brand', '#ready', '#guide', '#camera', '#sound']
const bottom = ['#undo', '#clear', '#charge', ...inks.map(i => `[data-ink=${i}]`),
  ...brushes.map(b => `.hud-brush[data-brush=${b}]`)]
const failures = []
let scope = 'startup', browser
const fail = message => failures.push(`[${scope}] ${message}`)
const attempt = async (name, action) => {
  try { await action() } catch (error) { fail(`${name}: ${error.message}`) }
}
const server = await preview({
  root,
  configFile: false,
  preview: { host: '127.0.0.1', port: 4196, strictPort: true },
})

// Check actual geometry, clipping ancestors, text fragments and hit testing.
// Explicit selectors make a missing/hidden control a failure instead of skipping it.
async function inspect(page, selectors, labels) {
  const issues = await page.evaluate(({ selectors, labels }) => {
    const issues = [], elements = []
    const name = el => el.id ? `#${el.id}` : el.getAttribute('aria-label') || el.className
    const visible = el => {
      if (!el.getClientRects().length) return false
      let opacity = 1
      for (let node = el; node; node = node.parentElement) {
        const style = getComputedStyle(node)
        opacity *= Number(style.opacity)
        if (style.display === 'none' || style.visibility !== 'visible' ||
            style.contentVisibility === 'hidden') return false
      }
      return opacity >= 0.5
    }
    const outside = (r, box, x = true, y = true) =>
      (x && (r.left < box.left - 1 || r.right > box.right + 1)) ||
      (y && (r.top < box.top - 1 || r.bottom > box.bottom + 1))
    const viewport = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
    const clipped = (el, rect) => {
      if (outside(rect, viewport)) return 'viewport'
      for (let node = el.parentElement; node; node = node.parentElement) {
        const style = getComputedStyle(node), r = node.getBoundingClientRect()
        const box = { left: r.left + node.clientLeft, top: r.top + node.clientTop,
          right: r.left + node.clientLeft + node.clientWidth,
          bottom: r.top + node.clientTop + node.clientHeight }
        if (outside(rect, box, /hidden|clip|auto|scroll/.test(style.overflowX),
          /hidden|clip|auto|scroll/.test(style.overflowY))) return name(node)
      }
      return ''
    }
    for (const selector of selectors) {
      const el = document.querySelector(selector)
      if (!el || !visible(el)) {
        issues.push(`${selector} missing or not visible`)
        continue
      }
      elements.push(el)
      const r = el.getBoundingClientRect(), label = name(el)
      if (r.width <= 0 || r.height <= 0) issues.push(`${label} has no visible area`)
      const clip = clipped(el, r)
      if (clip) issues.push(`${label} clipped by ${clip}`)
      if (el.matches('button')) {
        if (r.width < 43.99 || r.height < 43.99)
          issues.push(`${label} touch target ${r.width.toFixed(1)} x ${r.height.toFixed(1)}; needs 44 x 44`)
        if (el.disabled || el.getAttribute('aria-disabled') === 'true')
          issues.push(`${label} unexpectedly disabled after first mark`)
        if (!(el.getAttribute('aria-label') || el.textContent).trim())
          issues.push(`${label} has no readable accessible label`)
        // Sample the centre and cardinal points of a 44px target, avoiding
        // rounded corners that intentionally lie outside circular buttons.
        for (const [dx, dy] of [[0, 0], [-20, 0], [20, 0], [0, -20], [0, 20]]) {
          const x = r.left + r.width / 2 + dx, y = r.top + r.height / 2 + dy
          if (!el.contains(document.elementFromPoint(x, y))) {
            issues.push(`${label} not reachable at (${x.toFixed(1)}, ${y.toFixed(1)})`)
            break
          }
        }
      }
    }
    for (let i = 0; i < elements.length; i++) {
      for (const b of elements.slice(i + 1)) {
        const a = elements[i], ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect()
        if (a.contains(b) || b.contains(a)) continue
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left)
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
        if (w > 0.5 && h > 0.5) issues.push(`${name(a)} overlaps ${name(b)} (${w.toFixed(1)} x ${h.toFixed(1)})`)
      }
    }
    for (const selector of labels) {
      const el = document.querySelector(selector)
      if (!el || !visible(el) || !el.textContent.trim()) {
        issues.push(`${selector} label missing or hidden`)
        continue
      }
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      let node
      while ((node = walker.nextNode())) {
        if (!node.textContent.trim()) continue
        const parent = node.parentElement
        if (!visible(parent)) {
          issues.push(`${selector} contains hidden label text`)
          continue
        }
        const style = getComputedStyle(parent)
        if (parseFloat(style.fontSize) < 10 || style.color === 'rgba(0, 0, 0, 0)')
          issues.push(`${selector} unreadable text styling`)
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const r of range.getClientRects()) {
          const clip = clipped(parent, r)
          const owner = parent.closest('button, h1, h2, p')
          if (clip || (owner && outside(r, owner.getBoundingClientRect()))) {
            issues.push(`${selector} text clipped${clip ? ` by ${clip}` : ' by its label box'}`)
            break
          }
        }
      }
    }
    for (const el of [document.documentElement, document.body]) {
      if (el.scrollWidth > innerWidth + 1 || el.scrollHeight > innerHeight + 1)
        issues.push(`${el.tagName.toLowerCase()} overflows viewport (${el.scrollWidth} x ${el.scrollHeight})`)
    }
    return [...new Set(issues)]
  }, { selectors, labels })
  issues.forEach(fail)
}

try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream'],
  })
  const context = await browser.newContext({ hasTouch: true, permissions: [], serviceWorkers: 'block' })
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol) && url.origin !== origin) {
      fail(`blocked non-local request: ${url.href}`)
      return route.abort()
    }
    return route.continue()
  })
  await context.addInitScript(() => {
    window.layoutCameraCalls = []
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true,
      value: async () => {
        // Capture the chosen view at the permission boundary, before denial resets the HUD.
        window.layoutCameraCalls.push({
          private: document.querySelector('.hud-preview').classList.contains('is-private'),
          pressed: document.querySelector('.hud-privacy').getAttribute('aria-pressed'),
        })
        throw new DOMException('Layout test: camera blocked', 'NotAllowedError')
      },
    })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(4000)
  page.setDefaultNavigationTimeout(20000)
  page.on('pageerror', error => fail(`page error: ${error.message}`))
  page.on('console', message => {
    if (message.type() === 'error') fail(`console error: ${message.text()}`)
  })
  const settle = () => page.waitForTimeout(650) // Includes ready-in and HUD transitions.
  const check = async (condition, message) => assert.ok(await condition(), message)
  const tap = selector => page.locator(selector).tap() // Never force or scroll into view manually.
  const openConsent = async () => {
    await tap('#camera')
    await page.waitForSelector('#camera-consent[open]')
  }

  for (const [width, height] of sizes) {
    scope = `${width} x ${height}`
    await attempt('viewport', async () => {
      await page.setViewportSize({ width, height })
      await page.goto(origin + '/')
      await page.waitForSelector('#camera')
      await page.evaluate(() => document.fonts.ready)
      // Find a clear patch of sky without changing the UI or bypassing hit testing.
      const start = await page.evaluate(() => {
        for (const fy of [0.36, 0.28, 0.44]) {
          const x = innerWidth * 0.4, y = innerHeight * fy
          if ([0, 10, 20, 30].every(dx => document.elementFromPoint(x + dx, y)?.id === 'stage'))
            return { x, y }
        }
        throw Error('No reachable sky for the first mark')
      })
      await page.mouse.move(start.x, start.y)
      await page.mouse.down()
      await page.mouse.move(start.x + 30, start.y + 3, { steps: 6 })
      await page.mouse.up()
      await page.waitForSelector('#ready:not([hidden])')
      await settle()
      const compactBrand = width > height && height <= 520 && width <= 560
      await inspect(page, [...header, '.hud-brand-mark', ...bottom, '.hud-message'], [
        ...(compactBrand ? [] : ['.hud-brand span']), '#ready', '.hud-charge-text', '.hud-message',
        ...brushes.map(b => `[data-brush=${b}] span`),
      ])
      await attempt('brand logo', async () => {
        assert.ok(await page.locator('.hud-brand-mark').evaluate(img => img.complete && img.naturalWidth > 0),
          'Hourglass image did not load')
      })
      await attempt('camera label', async () => {
        const count = await page.locator('.hud-camera-text:visible, .hud-camera-short:visible').count()
        assert.equal(count, 1, 'Expected exactly one visible camera label')
        const selector = await page.locator('.hud-camera-text').isVisible()
          ? '.hud-camera-text' : '.hud-camera-short'
        await inspect(page, [], [selector])
      })
      for (const selector of [...header.slice(1), ...bottom])
        await attempt(`${selector} touch reachability`, () => page.locator(selector).tap({ trial: true }))
      for (const ink of inks) await attempt(`${ink} swatch`, async () => {
        const selector = `[data-ink=${ink}]`
        await tap(selector)
        assert.equal(await page.getAttribute(selector, 'aria-checked'), 'true')
      })
      for (const brush of brushes) await attempt(`${brush} brush`, async () => {
        const selector = `.hud-brush[data-brush=${brush}]`
        await tap(selector)
        assert.equal(await page.getAttribute(selector, 'aria-pressed'), 'true')
      })
      await attempt('guide text', async () => {
        if (await page.getAttribute('#guide', 'aria-pressed') !== 'true') {
          await tap('#guide')
          await tap('[data-lesson=butterfly]')
          await inspect(page, ['#mg-close', '#mg-practice', '#mg-try',
            ...['galaxy', 'constellation', 'meteors', 'aurora', 'star', 'butterfly']
              .map(kind => `[data-lesson=${kind}]`)], ['#magic-title', '#magic-guide h3', '.mg-copy p', '.mg-release'])
          await tap('#mg-practice')
        }
        await settle()
        await inspect(page, [...header, ...bottom, '.hud-message'], ['.hud-message'])
      })
      await check(() => page.evaluate(() => window.layoutCameraCalls.length === 0), 'Camera requested before consent')

      scope = `${width} x ${height} consent`
      await openConsent()
      await settle()
      await inspect(page, [
        '#camera-consent', '#camera-title', '#camera-note', '#camera-outline',
        '#camera-video', '#camera-cancel', '.camera-switch',
      ], [
        '#camera-title', '#camera-note', '#camera-outline span', '#camera-video span', '.camera-switch',
      ])
      assert.equal(await page.evaluate(() => document.activeElement.id), 'camera-outline', 'Consent initial focus')
      assert.equal(await page.evaluate(() => window.layoutCameraCalls.length), 0, 'Opening consent requested camera')
      // Both choices must accept a normal tap. The stub always denies access.
      for (const [index, selector] of ['#camera-outline', '#camera-video'].entries()) {
        if (index) await openConsent()
        await attempt(`${selector} activation`, async () => {
          await tap(selector)
          await page.waitForSelector('#camera-consent[open]', { state: 'hidden' })
          await page.waitForSelector('#hud[data-mode=pointer]')
          const calls = await page.evaluate(() => window.layoutCameraCalls)
          assert.equal(calls.length, index + 1)
          const outline = selector === '#camera-outline'
          assert.deepEqual(calls[index], { private: outline, pressed: String(outline) },
            `${selector} requested permission with the wrong preview mode`)
        })
        // Recover only by normal keyboard dismissal; never hide a failed element.
        await page.keyboard.press('Escape')
      }
      await openConsent()
      await attempt('consent cancel', async () => {
        await tap('#camera-cancel')
        await page.waitForSelector('#camera-consent[open]', { state: 'hidden' })
        assert.equal(await page.evaluate(() => document.activeElement.id), 'camera')
      })
      await page.keyboard.press('Escape')
      await openConsent()
      await page.keyboard.press('Escape')
      assert.equal(await page.locator('#camera-consent').isVisible(), false, 'Escape must dismiss consent')
      assert.equal(await page.evaluate(() => window.layoutCameraCalls.length), 2, 'Dismissal must not request camera')
      console.log(`Checked ${width} x ${height}`)
    })
  }
} catch (error) {
  fail(error.stack || error.message)
} finally {
  await attempt('browser cleanup', () => browser?.close())
  await attempt('preview cleanup', () => new Promise((resolve, reject) =>
    server.httpServer.close(error => error ? reject(error) : resolve())))
}

const unique = [...new Set(failures)]
console.log(`\nResponsive layout: ${unique.length} failure(s), ${sizes.length} requested viewports.`)
unique.forEach((failure, index) => console.log(`${index + 1}. ${failure}`))
assert.equal(unique.length, 0, 'Responsive layout failures listed above')
