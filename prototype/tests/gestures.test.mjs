import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Ritual } from '../src/ritual.ts'
import { mapFinger, poseOf } from '../src/gesture.ts'
function setup() {
  const calls = []
  const r = new Ritual(
    Object.fromEntries(
      ['begin', 'end', 'move', 'burst'].map((name) => [
        name,
        () => calls.push(name),
      ]),
    ),
  )
  const sample = (pose, t, x = 0.5) =>
    r.sample(pose, pose === 'none' ? [] : Array(21).fill({ x, y: 0.4 }), t)
  return { r, calls, sample }
}
test('mirror and clamp to reachable edges', () => {
  assert.equal(mapFinger({ x: 0.99, y: 0.2 }).x, 0)
  assert.equal(mapFinger({ x: 0.02, y: 0.2 }).x, 1)
  const points = Array(21).fill({ x: 0.4, y: 0.5 })
  points[8] = { x: 0.4, y: 0.02 }
  assert.equal(poseOf(points, 'Pointing_Up', 0.95), 'point')
})
test('stable index starts a stroke and opening stops instantly', () => {
  const { sample, calls } = setup()
  sample('point', 0)
  sample('point', 60)
  sample('point', 110, 0.55)
  sample('open', 150)
  assert.deepEqual(calls, ['begin', 'move', 'end'])
})
test('the first index sample previews the tip without committing an accidental dot', () => {
  const { r, sample, calls } = setup()
  sample('point', 0)
  assert.deepEqual(r.cursor, mapFinger({ x: 0.5, y: 0.4 }))
  assert.equal(r.count, 0)
  sample('open', 30)
  assert.deepEqual(calls, [])
  sample('point', 100, 0.35)
  assert.deepEqual(r.cursor, mapFinger({ x: 0.35, y: 0.4 }))
  sample('point', 150, 0.35)
  assert.deepEqual(calls, ['begin'])
})
test('opening through a brief V or idle keeps the spell without a stray line', () => {
  for (const pose of ['navigate', 'idle']) {
    const ends = [],
      moves = []
    const game = new Ritual({
      begin() {},
      move: (p) => moves.push(p),
      end: (ok) => ends.push(ok),
      burst() {},
    })
    const hand = Array(21).fill({ x: 0.5, y: 0.4 })
    game.sample('point', hand, 0)
    game.sample('point', hand, 65)
    game.sample(pose, Array(21).fill({ x: 0.2, y: 0.5 }), 95)
    assert.equal(game.transitioning, true)
    game.advance(135, 0.016)
    game.sample('open', hand, 175)
    assert.deepEqual(ends, [true])
    assert.deepEqual(moves, [])
  }
})
test('sustained navigation, a fist and tracking loss cancel pending spells', () => {
  for (const next of ['navigate', 'fist', 'lost']) {
    const ends = []
    const game = new Ritual({
      begin() {},
      move() {},
      end: (ok) => ends.push(ok),
      burst() {},
    })
    const hand = Array(21).fill({ x: 0.5, y: 0.4 })
    game.sample('point', hand, 0)
    game.sample('point', hand, 70)
    game.sample('navigate', hand, 100)
    game.sample(
      next === 'lost' ? 'idle' : next,
      next === 'lost' ? [] : hand,
      next === 'navigate' ? 235 : 130,
    )
    game.sample('open', hand, 245)
    assert.deepEqual(ends, [false])
  }
})
test('stable grip then open creates exactly one burst', () => {
  const { sample, calls } = setup()
  sample('fist', 0)
  sample('fist', 170)
  sample('idle', 210)
  sample('open', 250)
  sample('open', 310)
  sample('open', 400)
  assert.deepEqual(calls, ['burst'])
})
test('missing hand or stale frames cancel pending release', () => {
  for (const lost of [true, false]) {
    const { sample, calls } = setup()
    sample('fist', 0)
    sample('fist', 170)
    if (lost) sample('none', 190)
    sample('open', lost ? 220 : 700)
    sample('open', lost ? 310 : 780)
    assert.deepEqual(calls, [])
  }
})
test('manual charge works without camera and cancellation is silent', () => {
  const { r, calls } = setup()
  r.hold(0)
  r.cancel()
  r.release()
  r.hold(100)
  r.release()
  r.release()
  assert.deepEqual(calls, ['burst'])
})
test('interpolates between camera samples and damps a stationary tip', () => {
  const { sample, r } = setup()
  sample('point', 0)
  sample('point', 70)
  const start = r.cursor.x
  sample('point', 135, 0.5004)
  r.advance(140, 0.016)
  assert.equal(r.cursor.x, start)
  sample('point', 205, 0.4)
  const target = r.hand.point.x
  r.advance(212, 0.016)
  const mid = r.cursor.x
  assert.ok(start < mid && mid < target)
  r.advance(228, 0.016)
  assert.ok(r.cursor.x > mid)
  sample('open', 245)
  assert.equal(r.drawing, false)
  assert.equal(r.cursor.x, target)
})
test('a single uncertain pose does not split strokes or join distant points', () => {
  const { sample, r, calls } = setup()
  sample('point', 0)
  sample('point', 70)
  sample('idle', 100)
  sample('point', 140, 0.49)
  r.advance(160, 0.016)
  assert.equal(r.count, 1)
  sample('point', 210, 0.1)
  assert.equal(r.count, 2)
  assert.deepEqual(calls, ['begin', 'move', 'end', 'begin'])
  r.advance(491, 0.016)
  assert.equal(r.drawing, false)
  assert.equal(r.cursor, null)
})

test('fast camera sweeps stay close to the newest tip without leading it', () => {
  for (const hz of [15, 20, 30]) {
    const { r, sample } = setup()
    const interval = 60 / hz
    let lastTip
    // Frame 24 is a measured turning point at all three sampling rates.
    for (let frame = 0; frame <= 48; frame++) {
      const now = (frame * 1000) / 60
      const measured = frame % interval === 0
      if (measured) {
        const x = 0.15 + (0.7 * Math.abs(frame - 24)) / 30
        sample('point', now, x)
        lastTip = mapFinger({ x, y: 0.4 }).x
      }
      r.advance(now + 3, 1 / 60)
      if (frame < 12) continue
      if (measured)
        assert.ok(
          Math.abs(lastTip - r.cursor.x) < 0.006,
          'first display frame at ' + hz + 'Hz',
        )
      // Until the camera delivers the first post-turn sample, the target
      // is still the peak. The renderer must not guess the reversal early.
      if (frame < 24 + interval)
        assert.ok(r.cursor.x <= lastTip, hz + 'Hz frame ' + frame)
      else assert.ok(r.cursor.x >= lastTip, hz + 'Hz frame ' + frame)
    }
    assert.equal(r.count, 1)
    sample('none', 820)
    r.advance(830, 1 / 60)
    assert.equal(r.cursor, null)
    assert.equal(r.drawing, false)
  }
})
test('sparse camera sweeps catch up on the first frame and stay inside the measured path', () => {
  for (const hz of [6, 8, 10, 12]) {
    const { r, sample } = setup()
    const interval = 1000 / hz
    sample('point', 0)
    sample('point', interval)
    const start = r.cursor.x
    sample('point', 2 * interval, 0.44)
    const target = mapFinger({ x: 0.44, y: 0.4 }).x
    r.advance(2 * interval + 2, 1 / 60)
    assert.ok(r.cursor.x <= target && r.cursor.x > start + 0.9 * (target - start))
    sample('point', 3 * interval, 0.5)
    r.advance(3 * interval + 2, 1 / 60)
    assert.ok(r.cursor.x >= start && r.cursor.x < start + 0.1 * (target - start))
    sample('none', 4 * interval)
    assert.equal(r.cursor, null)
    assert.equal(r.drawing, false)
  }
})

test('a camera reversal within one display frame keeps its turning point', () => {
  const { r, sample, calls } = setup()
  sample('point', 0)
  sample('point', 50)
  sample('point', 85, 0.42)
  const corner = r.hand.point
  sample('point', 118, 0.5)
  assert.deepEqual(r.cursor, corner)
  r.advance(122, 1 / 60)
  assert.ok(r.cursor.x < corner.x)
  sample('open', 140)
  assert.equal(r.drawing, false)
  assert.equal(r.count, 1)
  assert.equal(calls.at(-1), 'end')
})
