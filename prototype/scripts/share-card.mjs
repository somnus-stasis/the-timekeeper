// Render the social card from local scene assets without starting the app or a server.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { stripTypeScriptTypes } from 'node:module'
import { chromium } from 'playwright'

const root = new URL('../../', import.meta.url)
const output = fileURLToPath(new URL('public/paint-your-sky.jpg', root))
const font = 'node_modules/@fontsource/cormorant-garamond/files/cormorant-garamond-latin-'
async function data(file, mime) {
  return 'data:' + mime + ';base64,' + await readFile(new URL(file, root), 'base64')
}

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, offline: true })
  await page.setContent(`
    <style>
      @font-face { font-family: Title; src: url(${await data(font+'600-normal.woff2', 'font/woff2')}); }
      @font-face { font-family: Tagline; src: url(${await data(font+'600-italic.woff2', 'font/woff2')}); }
      body { margin: 0; background: #06132d; text-align: center; color: #fff4d9; }
      canvas, .sky { position: absolute; inset: 0; width: 100%; z-index: -1; }
      .mark { display: flex; align-items: center; justify-content: center; gap: 16px; padding-top: 44px; }
      .mark::before, .mark::after { content: ''; width: 98px; height: 1px; background: linear-gradient(90deg, transparent, #e8ba66); }
      .mark::after { transform: rotate(180deg); }
      .mark img { width: 29px; filter: drop-shadow(0 0 8px #ffc451ad); }
      h1 { font: 104px/1.06 Title; margin: 2px 0 0; letter-spacing: -3.5px; color: transparent;
        background: linear-gradient(#ffdd93 0%, #fff8d9 40%, #ffce7b 77%, #f1ad62 95%);
        background-clip: text; filter: drop-shadow(0 2px 3px #080e25) drop-shadow(0 0 18px #ffb14c48); }
      p { font: 34px/1.2 Tagline; margin: 8px 0 0; text-shadow: 0 2px 4px #010922, 0 0 16px #051532; }
    </style>
    <img class="sky" src="${await data('public/art/night.webp', 'image/webp')}">
    <canvas width="2400" height="1260"></canvas>
    <div class="mark"><img src="${await data('public/hourglass.svg', 'image/svg+xml')}"></div>
    <h1>The Timekeeper</h1>
    <p>Paint your sky. Make a wish. Welcome 2027.</p>
  `)
  const source = await readFile(new URL('prototype/src/butterfly.ts', root), 'utf8')
  await page.addScriptTag({ content: stripTypeScriptTypes(source) + '\nwindow.butterfly = drawButterfly', type: 'module' })
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map(img => img.decode()))
    const c = document.querySelector('canvas').getContext('2d')
    c.scale(2, 2)
    let seed = 2027
    function random() {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      return seed / 4294967296
    }
    function spark(x, y, r, colour) {
      c.fillStyle = colour
      c.beginPath()
      c.moveTo(x, y - r)
      for (const [dx, dy] of [[0.65, 0], [0, 1], [-0.65, 0], [0, -1]])
        c.quadraticCurveTo(x, y, x + r * dx, y + r * dy)
      c.fill()
    }
    c.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 1400; i++) {
      const x = random() * 1200, y = random() * 378
      if (y > 385 - 0.00094 * (600 - x) ** 2) continue
      const r = 0.4 + 1.85 * random() ** 5
      c.globalAlpha = (0.22 + random() * 0.75) * (x > 266 && x < 934 && y > 76 && y < 238 ? 0.23 : 1)
      c.fillStyle = i % 3 ? '#cadcff' : '#ffce82'
      c.fillRect(x, y, r, r)
      if (i % 39 === 0) spark(x, y, 3 + r * 2.5, '#fff1bd')
    }

    // Sample the light trail at equal distances along its loops.
    const trail = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    const curve = 'M238 234 C342 332 447 318 483 286 C528 247 450 247 476 285 C522 347 696 225 772 286 C815 320 733 349 750 296 C764 254 917 323 998 183'
    trail.setAttribute('d', curve)
    const path = new Path2D(curve)
    const ink = c.createLinearGradient(230, 0, 981, 0)
    for (const [at, colour] of [[0,'#ffbc4200'],[0.18,'#ffc143'],[0.35,'#ff739d'],[0.55,'#aa72ff'],[0.74,'#72ccff'],[0.9,'#ffc581'],[1,'#ffac4f']])
      ink.addColorStop(at, colour)
    c.strokeStyle = ink
    c.lineCap = 'round'
    for (const [width, opacity] of [[46,.035],[27,.065],[15,.11],[8,.19],[4,.44],[1.8,1]]) {
      c.globalAlpha = opacity
      c.lineWidth = width
      c.stroke(path)
    }
    const length = trail.getTotalLength()
    for (let i = 0; i < 3800; i++) {
      const t = random()
      const p = trail.getPointAtLength(t * length)
      const spread = 4 + 53 * random() ** 3
      const x = p.x + (random() - 0.5) * spread, y = p.y + (random() - 0.5) * spread
      c.globalAlpha = random() * Math.min(1, 5 * t)
      const size = .7 + random() ** 4 * 2.1
      c.fillStyle = i % 4 ? ink : '#fff2c7'
      c.fillRect(x, y, size, size)
      if (i % 68 === 0) spark(x, y, 3 + 7 * random(), '#fff1c7')
    }
    c.globalAlpha = 1
    c.translate(1008, 155)
    c.rotate(0.36)
    c.globalCompositeOperation = 'source-over'
    c.translate(-600, -315)
    window.butterfly(c, 1200, 630, 600, 315, 80, 80, 2, '#ffb445', true, false)
  })
  await page.screenshot({ path: output, type: 'jpeg', quality: 93 })
} finally {
  await browser.close()
}
