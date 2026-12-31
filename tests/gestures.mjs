// Optional offline integration fixture. Download the two MediaPipe sample
// images listed in README to .local before running this test.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const pics = await Promise.all(
  ['fist', 'right_hands'].map(
    async (name) =>
      'data:image/jpeg;base64,' +
      (await readFile('.local/' + name + '.jpg')).toString('base64'),
  ),
)
const server = await preview({
  preview: { host: '127.0.0.1', port: 4198, strictPort: true },
})
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-fake-device-for-media-stream'],
})
try {
  const p = await browser.newPage({ viewport: { width: 1024, height: 700 } })
  p.on('pageerror', (e) => console.log(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 150))
  })
  await p.goto('http://127.0.0.1:4198/')
  await p.evaluate(async (pics) => {
    const imgs = await Promise.all(
      pics.map(async (s) => {
        const i = new Image()
        i.src = s
        await i.decode()
        return i
      }),
    )
    const el = document.createElement('canvas')
    el.width = 480
    el.height = 400
    const ctx = el.getContext('2d')
    window.pose = 'open'
    function render() {
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, 480, 400)
      if (window.pose === 'open')
        ctx.drawImage(imgs[1], 360, 0, 360, 382, 60, 9, 360, 382)
      if (window.pose === 'right')
        ctx.drawImage(imgs[1], 360, 0, 360, 382, -6, 56, 266, 282)
      if (window.pose === 'left')
        ctx.drawImage(imgs[1], 360, 0, 360, 382, 212, 56, 266, 282)
      if (window.pose === 'fist') ctx.drawImage(imgs[0], 60, 20, 360, 360)
    }
    setInterval(render, 48)
    render()
    navigator.mediaDevices.getUserMedia = async () =>
      (window.stream = el.captureStream(20))
  }, pics)
  const state = async (want, timeout = 4200) => {
    try {
      await p.waitForFunction((q) => document.body.dataset.phase === q, want, {
        timeout,
      })
    } catch (err) {
      console.log(await p.locator('body').innerText())
      throw err
    }
    console.log('Reached', want, await p.textContent('#camera'))
  }
  const show = (pose) => p.evaluate((pose) => (window.pose = pose), pose)
  await p.click('#begin')
  await p.click('#hand')
  await state('day', 25000)
  await p.waitForFunction(
    () =>
      document
        .querySelector('#camera')
        .textContent.startsWith('Hand connected'),
    null,
    { timeout: 4000 },
  )
  await show('fist')
  await p.waitForSelector('#pause.play', { timeout: 4000 })
  console.log('Recognized closed fist')
  await show('open')
  await p.waitForSelector('#pause:not(.play)', { timeout: 4000 })
  console.log('Recognized open palm')
  await show('left')
  await p.waitForFunction(
    () => document.querySelector('#hint').textContent.includes('Rewinding'),
    null,
    { timeout: 5000 },
  )
  console.log('Recognized rewind')
  await show('right')
  await p.waitForFunction(
    () => document.querySelector('#hint').textContent.includes('Fast forward'),
    null,
    { timeout: 5000 },
  )
  await state('last', 45000)
  await show('open')
  await p.waitForTimeout(700)
  assert.equal(await p.getAttribute('body', 'data-phase'), 'last')
  await show('fist')
  await state('held')
  await show('blank')
  await state('last')
  await show('open')
  await p.waitForTimeout(700)
  assert.equal(await p.getAttribute('body', 'data-phase'), 'last')
  await show('fist')
  await state('held')
  await show('open')
  await state('released')
  assert.ok(
    await p.evaluate(() =>
      window.stream.getTracks().every((t) => t.readyState === 'ended'),
    ),
  )
  console.log('Recognition via simulated video and release cleanup passed')
} finally {
  await browser.close()
  server.httpServer.close()
}
