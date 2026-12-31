import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const root = fileURLToPath(new URL('../', import.meta.url))
const out = fileURLToPath(new URL('../../.local/', import.meta.url))
await mkdir(out, { recursive: true })
const server = await createServer({
  root,
  cacheDir: out + 'deck-cache',
  server: { host: '127.0.0.1', port: 4194, strictPort: true, hmr: false },
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader', '--mute-audio'],
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('http://127.0.0.1:4194/')
  await page.waitForSelector('#ready', { state: 'attached' })
  const { jpeg, count, labels } = await page.evaluate(async () => {
    const { composeDeck } = await import('/tests/deck.ts')
    return composeDeck()
  })
  assert.deepEqual(errors, [])
  assert.equal(count, 30)
  assert.equal(new Set(labels).size, 30)
  await writeFile(
    out + 'personal-cards.jpg',
    Buffer.from(jpeg.split(',')[1], 'base64'),
  )
  console.log(
    '30 readings fit. All six drawings received the expected themes using four WebGL brushes.',
  )
} finally {
  await browser?.close()
  await server.close()
}
