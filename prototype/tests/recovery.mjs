import { chromium } from 'playwright'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const port = 4213
const origin = `http://127.0.0.1:${port}/`
const server = await preview({ root, preview: { host: '127.0.0.1', port, strictPort: true } })
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--mute-audio', '--use-fake-device-for-media-stream'],
  })
  const errors = []
  const page = await browser.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => {
    const url = route.request().url()
    if (url.startsWith(origin)) return route.continue()
    errors.push(url)
    return route.abort()
  })
  const main = '**/assets/index-*.js'
  await page.route(main, r => r.abort())
  await page.goto(origin)
  await page.waitForSelector('#boot a', { timeout: 20000 })
  await page.unroute(main)
  await page.click('#boot a')
  await page.waitForSelector('#camera')
  assert.equal(await page.locator('#boot').count(), 0)
  console.log('Entry failure and reload passed')
  await page.addInitScript(() => {
    const fault = location.search.slice(1)
    if (fault === 'unsupported') {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        return type === 'webgl2' ? null : getContext.call(this, type, ...args)
      }
    }
    if (fault === 'constructor') window.Worker = class {
      constructor() { throw new DOMException('Workers blocked', 'SecurityError') }
    }
    if (fault === 'post') Worker.prototype.postMessage = () => { throw Error('Transfer failed') }
    if (fault === 'silent') {
      window.replies = []
      window.stops = 0
      class SilentSpells {
        postMessage({ id }) {
          // Capture the handler to simulate messages already queued at termination.
          const deliver = this.onmessage
          window.replies.push((match = { kind: 'galaxy', count: 1 }) => deliver({ data: { id, match } }))
        }
        terminate() {
          window.stops++
          // Count only the synchronous fallback batch, excluding adaptive resizes.
          const changes = window.observeEffects()
          queueMicrotask(() => { window.recovered = changes() })
        }
      }
      window.Worker = new Proxy(Worker, {
        construct(target, args, newTarget) {
          const url = new URL(args[0], document.baseURI)
          if (url.origin === location.origin && /^\/assets\/spells\.worker-[\w-]+\.js$/.test(url.pathname))
            return new SilentSpells()
          return Reflect.construct(target, args, newTarget)
        },
      })
    }
    if (fault === 'bootstrap') window.Worker = class extends EventTarget {
      constructor() {
        super()
        setTimeout(() => this.onerror?.(new ErrorEvent('error')), 10)
      }
      postMessage() {}
      terminate() {}
    }
    if (fault === 'bitmap') window.createImageBitmap = undefined
    navigator.mediaDevices.getUserMedia = async () => {
      const c = document.createElement('canvas')
      window.timer = setInterval(() => c.getContext('2d').fillRect(0, 0, 10, 10), 50)
      return window.stream = c.captureStream(20)
    }
  })
  await page.goto(origin + '?unsupported')
  await page.waitForSelector('#unsupported')
  assert.equal(await page.locator('#camera').count(), 0)
  function drawCircle(cancel) {
    const c = document.querySelector('#stage')
    c.setPointerCapture = () => {}
    for (let i = 0; i <= 80; ++i) {
      const angle = i * Math.PI / 40
      c.dispatchEvent(new PointerEvent(i === 0 ? 'pointerdown' : i === 80 ? 'pointerup' : 'pointermove', {
        pointerId: 1, isPrimary: true, pointerType: 'mouse', bubbles: true,
        clientX: 420 + 96 * Math.cos(angle), clientY: 250 + 96 * Math.sin(angle),
      }))
    }
    if (cancel) document.querySelector(cancel).click()
  }
  const feedback = text => page.waitForFunction(
    expected => document.querySelector('.hud-message')?.textContent === expected, text,
  )
  for (const fault of ['constructor', 'bootstrap', 'post', 'bitmap', 'plate']) {
    if (fault === 'plate') await page.route('**/night.webp', r => r.abort())
    await page.goto(origin + '?' + fault)
    await page.waitForSelector('#camera')
    await page.evaluate(drawCircle)
    await page.waitForSelector('#magic[data-last=galaxy]', { state: 'attached' })
    await feedback('A galaxy begins to turn.')
    await page.click('#undo')
    assert.equal(await page.getAttribute('#undo', 'aria-disabled'), 'true')
    if (fault === 'plate') await page.unroute('**/night.webp')
    console.log(fault, 'painting, local spell and undo passed')
  }
  await page.goto(origin + '?silent')
  await page.waitForSelector('#camera')
  await page.evaluate(() => {
    window.observeEffects = () => {
      let count = 0
      const observer = new MutationObserver(records => { count += records.length })
      observer.observe(document.querySelector('#magic'), { attributeFilter: ['data-last'] })
      return () => {
        count += observer.takeRecords().length
        observer.disconnect()
        return count
      }
    }
  })
  for (const action of ['#undo', '#clear']) {
    await page.evaluate(drawCircle, action)
    assert.equal(await page.evaluate(() => window.replies.length), 1, 'Expected one spells request')
    assert.equal(await page.getAttribute('#undo', 'aria-disabled'), 'true')
    // A reply would drain the request and hide a missing cancellation.
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 1700)))
    assert.equal(await page.evaluate(() => window.stops), 0, action + ' kept a watchdog')
    assert.equal(await page.getAttribute('#magic', 'data-last'), null)
    assert.equal(await page.evaluate(() => {
      const changes = window.observeEffects()
      const reply = window.replies.shift()
      reply()
      reply(null)
      return changes()
    }), 0, action + ' accepted a late reply')
  }

  await page.evaluate(drawCircle)
  await page.evaluate(drawCircle)
  await page.evaluate(drawCircle)
  assert.equal(await page.evaluate(() => {
    const changes = window.observeEffects()
    window.replies[0]()
    return changes()
  }), 1)
  await page.waitForFunction(() => window.stops === 1, undefined, { timeout: 5000 })
  assert.equal(await page.evaluate(() => window.recovered), 2, 'Each pending sketch should resolve once')
  assert.equal(await page.evaluate(() => {
    const changes = window.observeEffects()
    for (const reply of window.replies) {
      reply(null)
      reply()
    }
    return changes()
  }), 0, 'Late replies repeated effects')
  await page.click('#clear')
  await page.evaluate(drawCircle)
  await feedback('A galaxy begins to turn.')
  assert.equal(await page.evaluate(() => window.replies.length), 3, 'Terminated worker was reused')
  await page.click('#clear')
  await page.mouse.move(420, 250)
  await page.mouse.down()
  await page.waitForTimeout(1200)
  await page.mouse.up()
  await page.waitForSelector('#magic[data-last=star]', { state: 'attached' })
  await feedback('A new star shines.')
  for (const [action, label] of [['#undo', 'Stroke undone'], ['#clear', 'Sky cleared']]) {
    await page.evaluate(drawCircle, action)
    // Allow any stale microtask to reach the next HUD render before checking.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal(await page.textContent('.hud-message'), label)
  }
  assert.equal(await page.getAttribute('#magic', 'data-last'), null)
  console.log('Silent worker recovery, late replies, feedback and cleanup passed')
  // Verify that the main-thread detector can load the same module as the worker.
  await page.goto(origin + '?constructor')
  await page.click('#camera')
  await page.click('#camera-outline')
  await page.waitForSelector('#hud[data-mode=camera]', {timeout: 26000})
  await page.evaluate(() => {
    window.loss = document.querySelector('#stage').getContext('webgl2').getExtension('WEBGL_lose_context')
    window.loss.loseContext()
  })
  await page.waitForSelector('#graphics-lost[open]')
  assert.ok(await page.evaluate(() => {
    clearInterval(window.timer)
    return window.stream.getTracks().every(t => t.readyState === 'ended')
  }))
  await page.waitForTimeout(300)
  await page.evaluate(() => window.loss.restoreContext())
  await page.waitForSelector('#graphics-lost', {state:'detached'})
  await page.mouse.click(340, 200)
  await page.waitForSelector('#ready')
  assert.equal(await page.getAttribute('#hud', 'data-mode'), 'pointer')
  assert.deepEqual(errors, [])
  console.log('Detector fallback, graphics recovery and camera cleanup passed')
  // Check both HTTP representations against the uncompressed build, including WASM.
  const entries = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(r => r.name.startsWith(location.origin) && /\.(?:m?js|css|wasm|task)$/.test(r.name))
    .map(r => ({ path: new URL(r.name).pathname, size: r.encodedBodySize, full: r.decodedBodySize })))
  assert.ok(entries.some(r => r.path.endsWith('.wasm')))
  for (const {path, full, size} of entries) {
    if (full < 4096) continue
    const original = await readFile(root + 'dist' + path)
    for (const encoding of ['identity', 'br']) {
      const response = await fetch(origin + path.slice(1), { headers: { 'Accept-Encoding': encoding } })
      assert.equal(response.headers.get('content-encoding'), encoding === 'br' ? 'br' : null)
      const bytes = Buffer.from(await response.arrayBuffer())
      assert.ok(bytes.equals(original), 'Corrupt ' + encoding + ' file ' + path)
    }
    assert.ok(size < full, 'Uncompressed ' + path)
  }
  console.log('Compressed and identity responses match', entries)
} finally {
  await browser?.close()
  await server.close()
}
