import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createReader, interpret } from '../src/reading.ts'

const mark = (pairs, ink = 'blue') => ({
  ink,
  samples: pairs.map(([x, y]) => ({ x: x / 100, y: y / 100 })),
})
const read = (...lines) => interpret(lines, 1000, 1000)
const loop = (n, fn) =>
  Array.from({ length: n + 1 }, (_, i) => fn((2 * Math.PI * i) / n))
const heart = [
  [50, 31],
  [39, 20],
  [30, 18],
  [20, 22],
  [13, 30],
  [12, 40],
  [17, 51],
  [31, 66],
  [50, 84],
  [73, 61],
  [85, 47],
  [87, 37],
  [84, 27],
  [73, 20],
  [64, 19],
  [55, 24],
  [50, 31],
]
const star = [
  [50, 7],
  [60, 38],
  [94, 39],
  [66, 58],
  [77, 91],
  [50, 71],
  [21, 91],
  [32, 58],
  [6, 38],
  [39, 38],
  [50, 7],
]
const ring = loop(36, (a) => [50 + 21 * Math.cos(a), 50 + 21 * Math.sin(a)])
const ray = (a, r) => [50 + r * Math.cos(a), 50 + r * Math.sin(a)]

test('decorations do not outweigh a clear central shape and open arcs stay abstract', () => {
  const dots = ring.slice(0, 7).map((p) => mark([p], 'gold'))
  assert.equal(read(mark(heart), ...dots).motif, 'heart')
  assert.equal(read(mark(ring.slice(0, 25), 'mint')).motif, null)
})

test('small tracking errors, split strokes and a gap at the join still read as a heart', () => {
  const shaky = heart
    .slice(0, -1)
    .map(([x, y], i) => [
      x + Math.sin(i * 3.1) * 1.5,
      y + Math.cos(i * 2.3) * 2,
    ])
  assert.equal(read(mark(shaky)).motif, 'heart')
  assert.equal(
    read(mark(shaky.slice(0, 8)), mark(shaky.slice(8))).motif,
    'heart',
  )
})

test('blue freehand hearts override colour regardless of start, direction or stroke breaks', () => {
  const split = [mark(heart.slice(0, 9)), mark(heart.slice(8).reverse())]
  for (const strokes of [
    [mark(heart)],
    [mark([...heart].reverse())],
    split,
    split.slice().reverse(),
    [mark(heart), mark([[2, 3]])],
  ]) {
    assert.equal(read(...strokes).name, 'Love')
  }
  assert.equal(interpret(split, 390, 844).motif, 'heart')
  assert.equal(interpret(split, 1440, 900).motif, 'heart')
})
test('a single outlined or crossed star gives Discovery, a sky of stars gives Abundance', () => {
  assert.equal(read(mark(star)).motif, 'star')
  const crossed = [
    [20, 86],
    [48, 9],
    [76, 86],
    [9, 35],
    [92, 35],
    [20, 86],
  ]
  assert.equal(read(mark(crossed)).name, 'Discovery')
  const group = [0, 1, 2].map((i) =>
    mark(star.map(([x, y]) => [x / 4 + i * 31, y / 4 + 15 + i * 8])),
  )
  assert.equal(read(...group).motif, 'stars')
  assert.equal(read(...group).name, 'Abundance')
  assert.equal(read(...ring.slice(0, 8).map((p) => mark([p]))).motif, 'stars')
})
test('a crescent in either direction selects Peace', () => {
  const crescent = [
    [67, 10],
    [49, 10],
    [31, 17],
    [20, 31],
    [15, 48],
    [19, 66],
    [29, 79],
    [45, 88],
    [63, 91],
    [77, 85],
    [61, 79],
    [49, 69],
    [41, 55],
    [40, 43],
    [44, 28],
    [54, 17],
    [67, 10],
  ]
  for (const points of [crescent, crescent.map(([x, y]) => [100 - x, y])]) {
    assert.equal(read(mark(points, 'rose')).motif, 'moon')
    assert.equal(read(mark(points, 'rose')).name, 'Peace')
  }
})
test('a leaf can have a stem or a midrib and be drawn at an angle', () => {
  const leaf = [
    [18, 83],
    [18, 63],
    [24, 45],
    [34, 33],
    [51, 23],
    [76, 19],
    [83, 18],
    [81, 38],
    [75, 58],
    [66, 69],
    [49, 78],
    [29, 82],
    [18, 83],
  ]
  assert.equal(read(mark(leaf)).motif, 'leaf')
  assert.equal(
    read(
      mark(leaf),
      mark([
        [12, 89],
        [43, 57],
        [78, 24],
      ]),
    ).name,
    'Growth',
  )
  assert.equal(
    read(
      mark([
        [50, 10],
        [67, 28],
        [73, 50],
        [66, 72],
        [50, 90],
        [34, 73],
        [27, 48],
        [34, 28],
        [50, 10],
      ]),
    ).motif,
    'leaf',
  )
})
test('a sun needs rays, unadorned loops and ordinary geometry fall back to ink', () => {
  const rays = Array.from({ length: 8 }, (_, i) =>
    mark([ray(i * 0.785, 26), ray(i * 0.785, 40)]),
  )
  assert.equal(read(mark(ring), ...rays).motif, 'sun')
  for (const shape of [
    ring,
    [
      [9, 9],
      [9, 80],
      [85, 80],
      [85, 9],
      [9, 9],
    ],
    [
      [50, 12],
      [92, 86],
      [10, 83],
      [50, 12],
    ],
    [
      [14, 51],
      [57, 55],
      [87, 78],
    ],
  ]) {
    assert.equal(read(mark(shape, 'mint')).motif, null)
    assert.equal(read(mark(shape, 'mint')).name, 'Growth')
  }
})
test('abstract patterns use ink length, not input sample count, and respect the displayed refit', () => {
  const slow = mark(
    Array.from({ length: 100 }, (_, i) => [i / 10, 22]),
    'rose',
  )
  const long = mark(
    [
      [14, 30],
      [48, 47],
      [85, 61],
    ],
    'violet',
  )
  assert.equal(read(slow, long).ink, 'violet')
  assert.equal(read(slow, long).name, 'Discovery')
  assert.equal(read({ ...long, fitted: mark(heart).samples }).name, 'Love')
  assert.equal(
    read(
      mark([
        [45, 90],
        [45, 8],
      ]),
      mark([
        [52, 86],
        [52, 10],
      ]),
    ).name,
    'Growth',
  )
  assert.equal(
    read(
      mark(
        [
          [10, 40],
          [89, 40],
        ],
        'gold',
      ),
      mark(
        [
          [10, 46],
          [90, 46],
        ],
        'gold',
      ),
    ).name,
    'Peace',
  )
  assert.equal(read(mark([[51, 44]], 'gold')).name, 'Courage')
})
test('each theme cycles its own five messages, no ink history is needed', () => {
  const next = createReader()
  const first = next([mark(heart)], 600, 400)
  assert.equal(first.theme.name, 'Love')
  const messages = new Set([first.message])
  for (let i = 0; i < 4; i++) {
    next([mark(ring)], 600, 400)
    messages.add(next([mark(heart)], 600, 400).message)
  }
  assert.equal(messages.size, 5)
  assert.equal(next([mark(heart)], 600, 400).message, first.message)
})
