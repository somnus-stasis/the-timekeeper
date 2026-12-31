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
  preview: { host: '127.0.0.1', port: 4199, strictPort: true },
})
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.addInitScript(() => {
    const ctx = CanvasRenderingContext2D.prototype
    const draw = ctx.drawImage,
      stroke = ctx.stroke,
      clear = ctx.clearRect
    window.historyOfWeather = { clouds: [], rain: 0, frames: 0 }
    ctx.clearRect = function (...args) {
      if (this.canvas.id === 'starlight') {
        window.historyOfWeather = {
          clouds: [],
          rain: 0,
          frames: window.historyOfWeather.frames + 1,
        }
      }
      return clear.apply(this, args)
    }
    ctx.drawImage = function (...args) {
      if (this.canvas.id === 'starlight')
        window.historyOfWeather.clouds.push(args[1])
      return draw.apply(this, args)
    }
    ctx.stroke = function (...args) {
      if (this.canvas.id === 'starlight') window.historyOfWeather.rain++
      return stroke.apply(this, args)
    }
  })
  const snap = (name) =>
    p.screenshot({ path: output + 'weather-' + name + '.jpg', quality: 95 })
  const read = () => p.evaluate(() => window.historyOfWeather)
  await p.goto('http://127.0.0.1:4199/')
  await p.click('#sound')
  await p.waitForFunction(() => historyOfWeather.clouds.length >= 4)
  await p.waitForTimeout(1700)
  const clear = await read()
  assert.equal(clear.rain, 0)
  await snap('clear')
  await p.click('[data-ink=rose]')
  await p.mouse.move(270, 300)
  await p.mouse.down()
  for (let i = 1; i <= 54; i++)
    await p.mouse.move(270 + i * 17, 300 + 80 * Math.sin(i * 0.15) - 1.6 * i)
  await p.mouse.up()
  await p.hover('#sound')
  await p.waitForFunction(
    () =>
      Number(document.querySelector('#distant-stars').style.opacity) < 0.39,
  )
  await p.waitForTimeout(850)
  const rain = await read()
  assert.ok(rain.rain > 0)
  assert.notEqual(clear.clouds[0], rain.clouds[0])
  await snap('rain')
  await p.focus('#charge')
  await p.keyboard.down('Space')
  await p.waitForTimeout(180)
  const held = await read()
  await p.waitForTimeout(700)
  assert.deepEqual(await read(), held)
  await p.keyboard.up('Space')
  await p.waitForFunction(() => historyOfWeather.rain === 0)
  await snap('release')
  await p.setViewportSize({ width: 390, height: 844 })
  await p.waitForFunction(() => historyOfWeather.rain > 0)
  await p.waitForTimeout(1300)
  await snap('mobile')
  await p.waitForFunction(
    () =>
      Number(document.querySelector('#distant-stars').style.opacity) > 0.99,
  )
  assert.equal((await read()).rain, 0)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.reload()
  await p.waitForSelector('#street')
  await p.waitForTimeout(900)
  const calm = await read()
  assert.equal(calm.rain, 0)
  assert.equal(calm.clouds.length, 0)
  assert.deepEqual(errors, [])
  console.log(
    'Cloud movement, rain, hold, clearing on release, portrait, dry sky and reduced motion passed',
  )
} finally {
  await browser?.close()
  server.httpServer.close()
}
