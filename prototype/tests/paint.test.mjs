import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPaint } from '../src/paint.ts'

test('Aurora reaches higher above a horizontal path in both directions', () => {
  const paint = createPaint(true)
  paint.resize(1280, 720)
  const ribbon = paint.group.children[0].geometry
  const position = ribbon.getAttribute('position')
  for (const direction of [1, -1]) {
    const point = (i) => ({ x: 0.5 + direction * (i - 40) / 100, y: 0.5 })
    paint.begin(point(0), 'mint', 'aurora')
    for (let i = 1; i <= 80; i++) paint.move(point(i))
    paint.end()
    paint.frame(0, null, 0, 'mint')
    const heights = Array.from(
      ribbon.index.array.subarray(0, ribbon.drawRange.count),
      (i) => position.getY(i) - 360,
    )
    assert.ok(heights.length && heights.every(Number.isFinite))
    assert.ok(Math.max(...heights) > -Math.min(...heights), 'curtain flipped')
    paint.clear()
  }
  paint.dispose()
})

test('wrapped stroke slots update one stroke and preserve all three passes in print order', () => {
  const paint = createPaint(false)
  const frame = () => paint.frame(1 / 60, null, 0, 'gold')
  paint.resize(1280, 720)
  const layers = paint.group.children.slice(0, 3).map((m) => m.geometry)
  const draw = (i) => {
    paint.begin(
      { x: 0.1, y: 0.24 },
      'gold',
      ['stardust', 'aurora', 'nebula', 'constellation'][i % 4],
    )
    if (i % 7)
      for (let k = 1; k <= 160; k++)
        paint.move({
          x: 0.1 + 0.005 * k,
          y: 0.35 + 0.1 * Math.sin(k * 0.05 + i),
        })
    paint.end()
  }
  for (let i = 0; i < 32; i++) draw(i)
  frame()
  for (let i = 32; i < 70; i++) {
    draw(i)
    frame()
    if (i % 7) {
      const a = layers[0].getAttribute('position')
      assert.ok(a.updateRanges[0].count <= 384 * 3)
      assert.equal(a.updateRanges[0].start, (i % 32) * 384 * 3)
    }
  }
  paint.undo()
  draw(71)
  draw(72)
  draw(73)
  frame()
  const snapshot = () =>
    layers.map((g) => {
      const positions = g.getAttribute('position')
      const indices = g.index.array.slice(0, g.drawRange.count)
      assert.ok(indices.length > 0)
      return Array.from(indices, (i) => {
        assert.ok(i < positions.count)
        return [positions.getX(i), positions.getY(i)]
      })
    })
  const expected = snapshot()
  paint.resize(390, 844)
  frame()
  paint.resize(1280, 720)
  frame()
  assert.deepEqual(snapshot(), expected)
  paint.clear()
  frame()
  assert.ok(layers.every((g) => g.drawRange.count === 0))
  paint.dispose()
})

test('only the active stroke is repacked, once per display frame', () => {
  const paint = createPaint(false)
  const frame = () => paint.frame(1 / 60, null, 0, 'gold')
  const ribbon = paint.group.children[0].geometry
  const position = ribbon.getAttribute('position')
  const stroke = (row) => {
    paint.begin({ x: 0.1, y: row }, 'gold')
    for (let i = 1; i <= 100; i++)
      paint.move({ x: 0.1 + i * 0.008, y: row + 0.05 * Math.sin(i * 0.1) })
    paint.end()
  }
  stroke(0.2)
  frame()
  const first = ribbon.drawRange.count
  const version = position.version
  assert.ok(first > 0)
  stroke(0.4)
  assert.equal(position.version, version)
  frame()
  assert.equal(position.version, version + 1)
  assert.ok(position.updateRanges[0].start > 0)
  assert.ok(ribbon.drawRange.count > first)
  paint.undo()
  frame()
  assert.equal(ribbon.drawRange.count, first)
  for (let i = 0; i < 34; i++) {
    stroke(0.25 + i / 60)
    frame()
  }
  paint.resize(320, 568)
  frame()
  assert.ok(ribbon.drawRange.count <= ribbon.index.count)
  for (let i = 0; i < 32; i++) paint.undo()
  frame()
  assert.equal(ribbon.drawRange.count, 0)
  assert.equal(paint.group.children[0].visible, false)
  paint.dispose()
})
