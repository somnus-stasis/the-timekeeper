import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPaint } from '../src/paint.ts'
import { LightField, columns } from '../src/light-field.ts'

function setup() {
  const paint = createPaint(false)
  paint.resize(1366, 768)
  const field = new LightField()
  const update = (phase = 0, flash = 0, lights = [], releaseAge, reduced = false) =>
    field.update(
      paint.strokes,
      1366,
      768,
      phase,
      null,
      'gold',
      0,
      0.5,
      'mint',
      flash,
      lights,
      releaseAge,
      reduced,
    )
  const rgb = (x, row = 0) => {
    const i = (row * columns + Math.floor(columns * x)) * 4
    return Array.from(field.pixels.slice(i, i + 3))
  }
  function dot(x, ink) {
    paint.begin({ x, y: 0.3 }, ink)
    paint.end()
  }
  return { paint, field, rgb, dot, update }
}

test('shell halos follow the staggered bursts, locations and colors', () => {
  const { paint, rgb, update } = setup()
  update(0, 0, [], 0.7)
  assert.deepEqual(rgb(0.16), [0, 0, 0])
  update(0, 0, [], 0.735)
  assert.ok(rgb(0.16)[0] > 0)
  assert.deepEqual(rgb(0.84), [0, 0, 0])
  update(0, 0, [], 0.87)
  const [r, g, b] = rgb(0.16)
  assert.ok(r > g && g > b)
  assert.deepEqual(rgb(0.5), [0, 0, 0])
  assert.ok(rgb(0.5, 1)[0] > 0)
  update(0, 0, [], 4.36)
  assert.ok(rgb(0.165)[0] > rgb(0.165)[2])
  assert.ok(rgb(0.835)[2] > rgb(0.835)[0])
  paint.dispose()
})

test('reduced halos rise gently and cancellation or expiry restores paint', () => {
  const { paint, field, rgb, dot, update } = setup()
  dot(0.16, 'mint')
  update()
  const baseline = field.pixels.slice()
  update(0, 0, [], 0.87)
  const peak = rgb(0.16)[0]
  update(0, 0, [], 0.87, true)
  const early = rgb(0.16)[0]
  update(0, 0, [], 1.55, true)
  assert.ok(early < rgb(0.16)[0] && rgb(0.16)[0] < peak)
  update()
  assert.deepEqual(field.pixels, baseline)
  update(0, 0, [], 7.5)
  assert.ok(rgb(0.81)[0] > 0)
  update(0, 0, [], 10)
  assert.deepEqual(field.pixels, baseline)
  paint.dispose()
})

test('a retained star brightens the city in its ink after the flash fades', () => {
  const { paint, rgb, dot, update } = setup()
  dot(0.3, 'mint')
  update()
  const base = rgb(0.3)
  update(0, 0, [{ x: 0.3, ink: 'mint', power: 2.2 }])
  const lit = rgb(0.3)
  assert.ok(lit[1] > base[1] && lit[1] > lit[2] && lit[2] > lit[0])
  assert.deepEqual(rgb(0.8), [0, 0, 0])
  update()
  assert.deepEqual(rgb(0.3), base)
  paint.dispose()
})
test('separate strokes light local surfaces and follow undo and clear', () => {
  const { paint, rgb, dot, update } = setup()
  dot(0.2, 'blue')
  dot(0.8, 'rose')
  update()
  assert.ok(rgb(0.2)[2] > rgb(0.2)[0] * 3)
  assert.ok(rgb(0.8)[0] > rgb(0.8)[2] * 1.8)
  assert.deepEqual(rgb(0.5), [0, 0, 0])
  assert.ok(rgb(0.36, 1)[2] > 0)
  paint.undo()
  update()
  assert.deepEqual(rgb(0.8), [0, 0, 0])
  paint.clear()
  update()
  assert.deepEqual(rgb(0.2), [0, 0, 0])
  paint.dispose()
})
test('prism lighting follows the path and time with transient firework energy', () => {
  const { paint, field, rgb, update } = setup()
  paint.begin({ x: 0.2, y: 0.3 }, 'prism')
  paint.move({ x: 0.8, y: 0.3 })
  paint.end()
  update()
  assert.notDeepEqual(rgb(0.3), rgb(0.45))
  const first = rgb(0.45)
  update(0.4)
  assert.notDeepEqual(rgb(0.45), first)
  const old = field.pixels.slice()
  update(0.4, 1)
  assert.ok(rgb(0.5)[1] > old[columns * 2 + 1])
  update(0.4, 0)
  assert.deepEqual(field.pixels, old)
  paint.dispose()
})
test('lighting follows the 32-stroke limit and the refitted path', () => {
  const { paint, rgb, dot, update } = setup()
  dot(0.08, 'blue')
  for (let i = 0; i < 31; i++) dot(0.8, 'rose')
  update()
  assert.ok(rgb(0.08)[2] > 0)
  dot(0.8, 'rose')
  update()
  assert.deepEqual(rgb(0.08), [0, 0, 0])
  paint.resize(2200, 500)
  update()
  assert.deepEqual(rgb(0.8), [0, 0, 0])
  assert.ok(rgb(paint.strokes[0].fitted[0].x)[0] > 0)
  paint.dispose()
})

test('cached mixed lighting agrees with a fresh field across edits and rotation', () => {
  const { paint, field } = setup()
  function check(phase, width = 1366, height = 768) {
    const args = [
      paint.strokes,
      width,
      height,
      phase,
      { x: 0.4, y: 0.4 },
      'prism',
      0.9,
      0.27,
      'mint',
      0.2,
    ]
    const fresh = new LightField()
    field.update(...args)
    fresh.update(...args)
    assert.deepEqual(field.pixels, fresh.pixels)
  }
  for (let i = 0; i < 40; i++) {
    paint.begin({ x: 0.17, y: 0.3 }, ['prism', 'rose', 'mint'][i % 3])
    paint.move({ x: 0.35 + i * 0.008, y: 0.6 })
    check(i / 40)
    paint.move({ x: 0.7, y: 0.2 })
    paint.end()
    check(i / 40 + 0.01)
  }
  paint.resize(390, 844)
  check(0.9, 390, 844)
  paint.undo()
  check(0.7, 390, 844)
  paint.clear()
  check(0.4, 390, 844)
  paint.dispose()
})
