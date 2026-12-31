import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detect, StillTip } from '../src/spells.ts'
const path = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n))
const curve = path(60, (t) => ({
  x: 320 + 128 * Math.cos(t * 6.28) + 3 * Math.sin(t * 47),
  y: 200 + 84 * Math.sin(t * 6.28),
}))
const heart = path(60, (t) => {
  const a = t * Math.PI * 2
  return {
    x: 320 + 130 * Math.sin(a) ** 3,
    y:
      200 -
      7 *
        (13 * Math.cos(a) -
          5 * Math.cos(a * 2) -
          2 * Math.cos(a * 3) -
          Math.cos(a * 4)),
  }
})
const star = path(5, (t) => ({
  x: 320 + 110 * Math.sin(t * 4 * Math.PI),
  y: 200 - 110 * Math.cos(t * 4 * Math.PI),
}))
const wave = path(90, (t) => ({
  x: 650 - t * 500,
  y: 200 + 55 * Math.sin(t * 11),
}))
const check = (...paths) => detect({ paths, unit: 720 })

const eight = path(80, (t) => ({
  x: 320 + 145 * Math.sin(t * 2 * Math.PI),
  y: 230 + 65 * Math.sin(t * 4 * Math.PI),
}))
const wing = [
  [0, -24], [46, -77], [104, -98], [130, -79],
  [122, -32], [72, 4], [102, 34], [98, 71],
  [65, 85], [30, 63], [0, 23],
]
const outline = wing
  .concat(wing.slice(0, -1).reverse().map(([x, y]) => [-x, y]))
  .map(([x, y]) => ({ x: 320 + x, y: 230 + y }))

test('butterflies accept lobed outlines and horizontal eights from either direction', () => {
  const wideEight = path(99, (u) => {
    const t = 2 * Math.PI * u
    return { x: 320 + 184 * Math.sin(t), y: 240 + 77 * Math.sin(2 * t) }
  })
  for (const [name, stroke] of Object.entries({ outline, eight, wideEight })) {
    const shifted = stroke.slice(4).concat(stroke.slice(1, 5))
    const noisy = shifted.map(({ x, y }, i) => ({
      x: x + 3 * Math.sin(i * 1.7),
      y: y + 4 * Math.cos(i * 2.3) + (x - 320) * 0.055,
    }))
    const variants = { clean: stroke, noisy, gapped: noisy.slice(0, -1) }
    for (const [variant, sample] of Object.entries(variants)) {
      const expected = { kind: 'butterfly', count: 1 }
      assert.deepEqual(check(sample), expected, `${name} ${variant} forward`)
      assert.deepEqual(
        check(sample.slice().reverse()),
        expected,
        `${name} ${variant} reverse`,
      )
    }
  }
})

test('repeated mouse eights tolerate a shifted crossing and a short gap at release', () => {
  const tilted = path(63, (u) => {
    const t = 2 * Math.PI * u
    const side = Math.sign(Math.sin(t))
    const x = 130 * Math.sin(t) * (1 + 0.18 * side)
    const y = 58 * Math.sin(2 * t) * (1 + 0.15 * side)
    return { x: 320 + x, y: 230 + y + 0.05 * x }
  })
  const short = eight.slice(0, 75)
  const expected = { kind: 'butterfly', count: 1 }
  assert.deepEqual(check(eight, tilted), expected)
  assert.deepEqual(check(eight, tilted, short), expected)
  assert.deepEqual(check(tilted, short, tilted.slice().reverse()), expected)
})

test('butterflies exclude other spells, vertical loops, retracing and scribbles', () => {
  const scribble = path(120, (t) => ({
    x: 320 + 130 * Math.sin(6 * Math.PI * t),
    y: 230 + 70 * Math.sin(10 * Math.PI * t),
  }))
  const uneven = eight.map(({ x, y }) => ({
    x, y: x < 320 ? 230 + (y - 230) * 0.3 : y,
  }))
  const negatives = {
    curve, heart, star, wave, scribble, uneven,
    vertical: eight.map(({ x, y }) => ({ x: y, y: x })),
    retraced: eight.concat(eight.slice(1)),
    incomplete: eight.slice(0, 61),
  }
  for (const [name, stroke] of Object.entries(negatives)) {
    assert.notEqual(check(stroke)?.kind, 'butterfly', `${name} forward`)
    assert.notEqual(
      check(stroke.slice().reverse())?.kind,
      'butterfly',
      `${name} reverse`,
    )
  }
})

test('circles accept small gaps, jitter and modest overshoot but reject open arcs, squares and taps', () => {
  assert.equal(check(curve.slice(0, 58)).kind, 'galaxy')
  const gappedCircle = path(56, (t) => ({
    x: 320 + 110 * Math.cos(t * 5.58),
    y: 220 + 110 * Math.sin(t * 5.58),
  }))
  assert.equal(check(gappedCircle)?.kind, 'galaxy')
  const jitteredCircle = path(60, (t) => {
    const a = t * Math.PI * 2
    const r = 1 + 0.07 * Math.sin(a * 5) + 0.04 * Math.cos(a * 3)
    return {
      x: 320 + 115 * r * Math.cos(a),
      y: 220 + 95 * r * Math.sin(a),
    }
  })
  jitteredCircle[15] = {
    x: jitteredCircle[15].x,
    y: jitteredCircle[15].y - 36,
  }
  assert.equal(check(jitteredCircle)?.kind, 'galaxy')
  const overshotCircle = path(72, (t) => ({
    x: 320 + 110 * Math.cos(t * 7.42),
    y: 220 + 110 * Math.sin(t * 7.42),
  }))
  assert.equal(check(overshotCircle)?.kind, 'galaxy')
  assert.equal(check(curve.slice(0, 38)), null)
  const openArc = path(54, (t) => ({
    x: 320 + 110 * Math.cos(t * 4.71),
    y: 220 + 110 * Math.sin(t * 4.71),
  }))
  assert.equal(check(openArc), null)
  assert.equal(check([{ x: 2, y: 3 }]), null)
  assert.equal(
    check([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
      { x: 0, y: 0 },
    ]),
    null,
  )
  const denseSquare = [
    ...path(15, (t) => ({ x: 200 + t * 160, y: 140 })),
    ...path(15, (t) => ({ x: 360, y: 140 + t * 160 })).slice(1),
    ...path(15, (t) => ({ x: 360 - t * 160, y: 300 })).slice(1),
    ...path(15, (t) => ({ x: 200, y: 300 - t * 160 })).slice(1),
  ]
  assert.equal(check(denseSquare), null)
})
test('heart and star recognition handle modest overshoot and split gaps without reusing a distant mark', () => {
  assert.deepEqual(check(heart), { kind: 'constellation', count: 1 })
  assert.deepEqual(check(heart.concat(heart.slice(1, 14))), {
    kind: 'constellation',
    count: 1,
  })
  assert.deepEqual(check(heart.slice(0, 31), heart.slice(30).reverse()), {
    kind: 'constellation',
    count: 2,
  })
  const shiftedHalf = heart
    .slice(30)
    .reverse()
    .map((p) => ({ x: p.x - 18, y: p.y + 6 }))
  assert.deepEqual(check(heart.slice(0, 31), shiftedHalf), {
    kind: 'constellation',
    count: 2,
  })
  assert.deepEqual(check(star), { kind: 'meteors', count: 1 })
  assert.equal(
    check(heart, [
      { x: 850, y: 350 },
      { x: 930, y: 390 },
    ]),
    null,
  )
})
test('waves preserve shallow smooth curves in both directions while rejecting arches and shaky lines', () => {
  assert.equal(check(wave).kind, 'aurora')
  assert.equal(check(wave.slice().reverse()).kind, 'aurora')
  const shallowWave = path(100, (t) => ({
    x: 0.16 * 1366 + 0.68 * 1366 * t,
    y: 0.555 * 768 + 0.043 * 768 * Math.sin(t * Math.PI * 2 * 1.85),
  }))
  assert.equal(detect({ paths: [shallowWave], unit: 768 })?.kind, 'aurora')
  assert.equal(check(wave.slice(0, 25)), null)
  assert.equal(check(wave.map((p) => ({ ...p, y: p.y * 0.03 }))), null)
  const slopedShaky = path(80, (t) => ({
    x: 150 + t * 480,
    y: 220 + t * 42 + 6 * Math.sin(t * 24),
  }))
  assert.equal(check(slopedShaky), null)
  const buzzShaky = path(120, (t) => ({
    x: 150 + t * 420,
    y: 220 + 18 * Math.sin(t * Math.PI * 20),
  }))
  assert.equal(check(buzzShaky), null)
})
test('holding grows one star, respects camera, touch and mouse drift limits and cancels on drift or loss', () => {
  const tip = new StillTip()
  tip.begin({ x: 0.35, y: 0.3 }, 100, true)
  assert.equal(tip.power(510), 0)
  tip.move({ x: 0.358, y: 0.307 }, 1280, 720)
  assert.ok(tip.power(900) > 0.2)
  assert.equal(tip.power(2100), 1)
  tip.cancel()
  assert.equal(tip.power(2200), 0)
  tip.begin({ x: 0.4, y: 0.4 }, 100, false, true)
  assert.equal(tip.power(550), 0)
  tip.move({ x: 0.4 + 11 / 390, y: 0.4 }, 390, 844)
  assert.ok(tip.power(1100) > 0.45 && tip.power(1100) < 0.65)
  assert.equal(tip.power(1650), 1)
  tip.move({ x: 0.4 + 13 / 390, y: 0.4 }, 390, 844)
  assert.equal(tip.power(1700), 0)
  tip.begin({ x: 0.4, y: 0.4 }, 100, false, false)
  tip.move({ x: 0.4 + 6.5 / 1280, y: 0.4 }, 1280, 720)
  assert.ok(tip.power(1100) > 0.45)
  tip.move({ x: 0.4 + 8 / 1280, y: 0.4 }, 1280, 720)
  assert.equal(tip.power(1700), 0)
  tip.begin({ x: 0.35, y: 0.3 }, 100, false)
  tip.move({ x: 0.36, y: 0.3 }, 1280, 720)
  tip.move({ x: 0.35, y: 0.3 }, 1280, 720)
  assert.equal(tip.power(2100), 0)
})
