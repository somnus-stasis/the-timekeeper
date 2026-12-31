import { chromium } from 'playwright'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'

await mkdir('.local', { recursive: true })
const server = await preview({
  preview: { host: '127.0.0.1', port: 4197, strictPort: true, open: false },
})
const root = 'http://127.0.0.1:4197/'
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
  ],
})
const errors = [],
  requests = []
async function open(width, height, touch = false) {
  const p = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
  })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url())
  })
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  await p.goto(root)
  await p.evaluate(() => document.fonts.ready)
  return p
}
const phase = (p, name) =>
  p.waitForSelector('body[data-phase=' + name + ']', { timeout: 8000 })
const seek = (p, value) =>
  p.locator('input').evaluate((el, v) => {
    el.value = v
    el.dispatchEvent(new Event('input'))
  }, value)
const snap = async (p, name) => {
  await p.waitForTimeout(500)
  await p.screenshot({ path: '.local/' + name + '.jpg', quality: 86 })
}
try {
  for (const [w, h] of [
    [1366, 768],
    [390, 844],
    [320, 568],
    [844, 390],
  ]) {
    const mobile = w < 900
    const p = await open(w, h, mobile)
    const tap = (selector) => (mobile ? p.tap(selector) : p.click(selector))
    await snap(p, 'start' + w)
    await tap('#begin')
    await tap('#pointer')
    await phase(p, 'day')
    await tap('#sound')
    assert.equal(await p.getAttribute('#sound', 'aria-pressed'), 'false')
    await tap('#sound')
    await tap('#pause')
    await seek(p, 6900)
    const time = await p.textContent('time')
    await p.waitForTimeout(320)
    assert.equal(await p.textContent('time'), time)
    assert.equal(
      await p.getAttribute('#second', 'transform'),
      'rotate(' + Number(time.slice(-2)) * 6 + ')',
    )
    const ratio = await p
      .locator('#dawn')
      .evaluate(
        (img) =>
          img.getBoundingClientRect().width /
          img.getBoundingClientRect().height,
      )
    assert.ok(Math.abs(ratio - 1672 / 941) < 0.001)
    await seek(p, 3100)
    assert.ok((await p.textContent('time')) < time)
    await tap('#pause')
    await seek(p, 9200)
    await snap(p, 'rain' + w)
    await seek(p, 10000)
    await phase(p, 'last')
    await tap('#hold')
    await phase(p, 'held')
    await snap(p, 'held' + w)
    await tap('#hold')
    await phase(p, 'released')
    await p.waitForSelector('#view:visible')
    await snap(p, 'reveal' + w)
    await tap('#view')
    await phase(p, 'card')
    await snap(p, 'end' + w)
    const card = await p.locator('#portrait').boundingBox()
    assert.ok(card.y >= 0 && card.y + card.height <= h)
    const [download] = await Promise.all([
      p.waitForEvent('download'),
      tap('#save'),
    ])
    const png = await readFile(await download.path())
    assert.equal(png.readUInt32BE(16), 1080)
    assert.equal(png.readUInt32BE(20), 1350)
    console.log(w, h, download.suggestedFilename(), png.length)
    await tap('#replay')
    await phase(p, 'choose')
    await tap('#pointer')
    await phase(p, 'day')
    await p.close()
  }
  assert.ok(!requests.some((url) => url.includes('/vision/')))
  const denied = await open(960, 640)
  await denied.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Denied', 'NotAllowedError')
    }
  })
  await denied.click('#begin')
  await denied.click('#hand')
  await phase(denied, 'day')
  assert.ok((await denied.textContent('#notice')).includes('declined'))
  await denied.close()
  console.log('Camera denial fallback OK')
  const p = await open(1024, 700)
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 180))
  })
  await p.evaluate(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    )
    navigator.mediaDevices.getUserMedia = async (opts) => {
      window.stream = await original(opts)
      return window.stream
    }
  })
  await p.click('#begin')
  await p.click('#hand')
  await p.waitForSelector('body[data-phase=day]', { timeout: 28000 })
  console.log(
    'Camera state',
    await p.textContent('#camera'),
    await p.textContent('#notice'),
  )
  assert.ok(
    requests.some((u) => u.endsWith('.wasm')) &&
      requests.some((u) => u.endsWith('.task')),
  )
  assert.ok((await p.textContent('#camera')).includes('Switch'))
  await p.click('#camera')
  assert.ok(
    await p.evaluate(() =>
      window.stream.getTracks().every((t) => t.readyState === 'ended'),
    ),
  )
  console.log('Local WASM + model, virtual webcam and track cleanup OK')
  assert.deepEqual(
    [...new Set(requests.filter((u) => !u.startsWith(root)))],
    [],
  )
  assert.deepEqual(errors, [])
  console.log('No page errors or third-party requests')
} finally {
  await browser.close()
  server.httpServer.close()
}
