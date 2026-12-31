import { preview } from 'vite'
import { chromium } from 'playwright'
import { readdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const server = await preview({
  preview: { host: '127.0.0.1', port: 4199, strictPort: true },
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('http://127.0.0.1:4199/')
  const entries = await readdir('dist', {
    recursive: true,
    withFileTypes: true,
  })
  const files = entries
    .filter((e) => e.isFile())
    .map((e) =>
      (e.parentPath + '/' + e.name).replaceAll('\\', '/').split('dist/').pop(),
    )
  for (const f of files) {
    try {
      const data = await readFile('dist/' + f)
      assert(data.length > 0)
      if (f.endsWith('.task'))
        assert(data.equals(await readFile('public/' + f)))
      if (f.startsWith('vision/wasm/'))
        assert(
          data.equals(
            await readFile(
              'node_modules/@mediapipe/tasks-vision/wasm/' + f.split('/').pop(),
            ),
          ),
        )
      const info = await page.evaluate(
        async ([path, size]) => {
          const res = await fetch(path)
          const bytes = await res.arrayBuffer()
          if (!res.ok || bytes.byteLength !== size)
            throw Error('Missing or truncated')
          if (/\.(webp|svg)$/.test(path)) {
            const i = new Image()
            i.src = path
            await i.decode()
            if (!i.naturalWidth || !i.naturalHeight) throw Error('Empty image')
            return [i.naturalWidth, i.naturalHeight].join('x')
          }
          if (/\.woff2?$/.test(path)) {
            await new FontFace('Probe', bytes).load()
            return 'decoded'
          }
          if (path.endsWith('.mp3')) {
            const ctx = new OfflineAudioContext(1, 44100, 44100)
            const buf = await ctx.decodeAudioData(bytes)
            if (
              Math.abs(buf.duration - 42) > 0.2 ||
              !buf.getChannelData(0).some((x) => Math.abs(x) > 0.01)
            )
              throw Error('Unexpected audio')
            return buf.duration + ' seconds'
          }
          if (path.endsWith('.wasm')) {
            await WebAssembly.compile(bytes)
            return 'compiled'
          }
          return 'served'
        },
        ['/' + f, data.length],
      )
      console.log('OK', f, info)
    } catch (e) {
      errors.push(f + ' ' + e.message)
    }
  }
  console.log(files.length, 'files', errors.length, 'errors')
  assert.deepEqual(errors, [])
  // Force only the daytime image to load. Every other layer must recover
  // without a broken image or an infinite retry loop.
  const failed = []
  await page.route('**/art/*.webp', (route) => {
    const url = route.request().url()
    if (url.endsWith('/day.webp')) return route.continue()
    failed.push(url)
    return route.abort()
  })
  await page.reload()
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('#city img')).every(
        (i) => i.complete && i.naturalWidth > 0 && i.src.endsWith('/day.webp'),
      ),
    null,
    { timeout: 6000 },
  )
  assert.ok(new Set(failed).size === 3 && failed.length < 12)
  assert.deepEqual(errors, [])
  console.log('Simulated missing skies recovered', failed.length)
} finally {
  await browser.close()
  server.httpServer.close()
}
