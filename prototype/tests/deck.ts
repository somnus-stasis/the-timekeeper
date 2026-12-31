import { WebGLRenderer } from 'three'
import { createPaint } from '../src/paint'
import { printInk } from '../src/print'
import { paintCard } from '../../src/cards'
import { themes } from '../../src/themes'
import { createReader } from '../src/reading'
import type { Brush, Ink } from '../src/contract'

// Independent drawings in CSS pixels. The expected theme never enters the reader.
const curve = (n: number, point: (t: number) => number[]) =>
  Array.from({ length: n + 1 }, (_, i) => point(i / n))
const radial = (t: number, r: number, x = 0, y = 0) => [
  x + r * Math.sin(t * Math.PI * 2),
  y - r * Math.cos(t * Math.PI * 2),
]
const star = (x: number, y: number, size: number) =>
  curve(10, (t) => radial(t, Math.round(t * 10) % 2 ? size * 0.45 : size, x, y))
const drawings = [
  [
    curve(64, (t) => radial(t, 103)),
    ...Array.from({ length: 12 }, (_, i) => [
      radial(i / 12, 130),
      radial(i / 12, 184),
    ]),
  ],
  [
    [
      ...curve(48, (t) => radial(0.08 - 0.66 * t, 174)),
      ...curve(36, (t) => [84 - 340 * t * (1 - t), 152 - 304 * t]),
    ],
  ],
  [star(0, 0, 208)],
  [
    curve(128, (t) => {
      const a = t * Math.PI * 2
      return [
        230 * Math.sin(a) ** 3,
        -12 *
          (13 * Math.cos(a) -
            5 * Math.cos(2 * a) -
            2 * Math.cos(3 * a) -
            Math.cos(4 * a)),
      ]
    }),
  ],
  [
    [
      ...curve(32, (t) => [-180 + 350 * t, 150 - 300 * t - 430 * t * (1 - t)]),
      ...curve(32, (t) => [170 - 350 * t, -150 + 300 * t + 430 * t * (1 - t)]),
    ],
    [
      [-210, 175],
      [136, -120],
    ],
  ],
  [
    star(-260, 0, 100),
    star(0, -35, 138),
    star(240, 15, 83),
    [[-125, 88]],
    [[150, -86]],
  ],
]

export async function composeDeck() {
  await document.fonts.ready
  const grid = document.createElement('canvas')
  grid.width = 1200
  grid.height = 1000
  const g = grid.getContext('2d')!
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const c = canvas.getContext('2d')!
  const text = c.fillText.bind(c)
  c.fillText = (str, x, y, maxWidth) => {
    if (c.textAlign === 'center' && y >= 800 && c.measureText(str).width > 881)
      throw new Error('Reading overflow ' + str)
    text(str, x, y, maxWidth)
  }
  const art = createPaint(true)
  const renderer = new WebGLRenderer({ alpha: true, depth: false })
  const labels: string[] = []
  const inks: Ink[] = ['gold', 'silver', 'prism', 'blue', 'mint', 'rose']
  const read = createReader()
  const brushes: Brush[] = [
    'stardust',
    'aurora',
    'nebula',
    'stardust',
    'constellation',
    'stardust',
  ]
  art.resize(1280, 720)
  for (const [i, theme] of themes.entries()) {
    const sky = new Image()
    sky.src = '/art/' + theme.sky + '.webp'
    await sky.decode()
    art.clear()
    for (const path of drawings[i]) {
      path.forEach(([x, y], index) => {
        const p = { x: 0.5 + x / 1280, y: 0.4 + y / 720 }
        if (index === 0) art.begin(p, inks[i], brushes[i])
        else art.move(p)
      })
      art.end()
    }
    art.frame(0.016, null, 0, inks[i])
    const result = read(art.strokes, 1280, 720)
    if (result.theme.name !== theme.name)
      throw new Error('Expected ' + theme.name + ', got ' + result.theme.name)
    const ink = printInk(renderer, art, 1280, 720)
    const pixels = ink
      .getContext('2d')!
      .getImageData(0, 0, ink.width, ink.height).data
    if (!pixels.some((v, k) => k % 4 !== 3 && v > 50))
      throw new Error('No ink for ' + theme.name)
    // A live cursor and a burst in the frame must never be printed.
    const cursor = { x: 0.5, y: 0.34 }
    art.burst(cursor, 'violet')
    art.frame(0, cursor, 0.8, 'gold')
    const again = printInk(renderer, art, 1280, 720)
    const withEffects = again
      .getContext('2d')!
      .getImageData(0, 0, again.width, again.height).data
    if (!pixels.every((v, k) => v === withEffects[k])) {
      let count = 0, peak = 0
      for (let k = 0; k < pixels.length; k++) {
        const diff = Math.abs(pixels[k] - withEffects[k])
        if (diff) count++
        peak = Math.max(peak, diff)
      }
      throw new Error(`Print changed for ${theme.name} (${brushes[i]}): ${count} channels, max difference ${peak}`)
    }
    for (const message of theme.messages) {
      paintCard(canvas, { theme, message }, { ink, sky })
      const label = canvas.getAttribute('aria-label')!
      if (!label.includes(message.replace('|', ' '))) throw new Error(label)
      labels.push(label)
      if (message === result.message)
        g.drawImage(canvas, (i % 3) * 400, Math.floor(i / 3) * 500, 400, 500)
    }
  }
  // Compare an incremental print after two evictions against a full re-fit.
  art.clear()
  for (let i = 0; i < 34; i++) {
    const y = 0.16 + 0.014 * i
    art.begin({ x: 0.21, y }, inks[i % inks.length], brushes[i % brushes.length])
    if (i % 5) art.move({ x: 0.73, y: y + 0.03 })
    art.end()
    if (i >= 31) {
      art.frame(0, null, 0, 'gold')
      printInk(renderer, art, 1280, 720)
    }
  }
  const wrapped = printInk(renderer, art, 1280, 720).toDataURL()
  art.resize(390, 844)
  art.resize(1280, 720)
  art.frame(0, null, 0, 'gold')
  if (wrapped !== printInk(renderer, art, 1280, 720).toDataURL())
    throw new Error('Eviction changed the printed drawing')
  renderer.dispose()
  art.dispose()
  return {
    jpeg: grid.toDataURL('image/jpeg', 0.95),
    count: labels.length,
    labels,
  }
}
