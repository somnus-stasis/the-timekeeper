import { test } from 'node:test'
import assert from 'node:assert/strict'
import { weatherAt } from '../src/weather.ts'
import { bankWidth, bankHeight, bakeBank } from '../src/clouds.ts'
import { drawDrizzle } from '../src/drizzle.ts'

test('showers ease into a dry cycle and releases briefly clear the sky', () => {
  assert.equal(weatherAt(0).rain, 0)
  assert.equal(weatherAt(15).rain, 1)
  assert.equal(weatherAt(16, 15).rain, 0)
  const clearing = weatherAt(18, 15)
  assert.deepEqual(weatherAt(18, 18, clearing.opening), clearing)
  assert.equal(weatherAt(21, 15).rain, weatherAt(21).rain)
  assert.equal(weatherAt(48).mist, 0)
  let last = weatherAt(0)
  for (let i = 1; i <= 960; i++) {
    const next = weatherAt(i / 10)
    assert.ok(Math.abs(next.rain - last.rain) < 0.025)
    assert.ok(
      next.rain >= 0 && next.rain <= 1 && next.mist >= 0 && next.mist <= 1,
    )
    assert.ok(Math.abs(next.wind) <= 1)
    last = next
  }
})

test('cloud banks have transparent margins and distinct shaded interiors', () => {
  const image = bakeBank(211)
  assert.equal(image.length, bankWidth * bankHeight * 4)
  let covered = 0,
    bright = 0
  for (let i = 0; i < image.length; i += 4) {
    const x = (i / 4) % bankWidth,
      y = Math.floor(i / 4 / bankWidth)
    if (x === 0 || x === bankWidth - 1 || y === 0 || y === bankHeight - 1)
      assert.equal(image[i + 3], 0)
    if (image[i + 3] > 100) {
      covered++
      if (image[i + 2] > 150) bright++
    }
  }
  assert.ok(covered > 4000 && bright > 100 && bright < covered)
  assert.notDeepEqual(image, bakeBank(702))
})

test('rain is deterministic, quiet in dry weather and cheaper in lite mode', () => {
  function sample(intensity, lite) {
    const drops = []
    const ctx = {
      save() {},
      restore() {},
      beginPath() {},
      moveTo() {},
      lineTo(x, y) {
        drops.push([x, y])
      },
      stroke() {},
    }
    drawDrizzle(ctx, 1366, 768, 14, intensity, 0.5, lite)
    return drops
  }
  assert.deepEqual(sample(0, false), [])
  const drops = sample(1, false)
  assert.deepEqual(drops, sample(1, false))
  assert.ok(drops.length > sample(1, true).length)
  assert.ok(sample(1, true).length > 5)
})
