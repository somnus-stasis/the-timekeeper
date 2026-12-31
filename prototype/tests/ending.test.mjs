import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Ending, skyPoints } from '../src/ending.ts'

function wish() {
  const e = new Ending()
  e.start()
  e.advance(9, 9000)
  return e
}
test('the clock waits for a fresh gesture at the last second', () => {
  const e = new Ending()
  e.advance(100, 0)
  assert.equal(e.phase, 'paint')
  e.start()
  for (let n = 0; n < 9; n++) {
    assert.equal(e.seconds, 50 + n)
    e.hand('fist', true, n * 1000 + 950)
    e.advance(1, n * 1000 + 1000)
  }
  assert.equal(e.seconds, 59)
  assert.equal(e.needsOpen, true)
  e.hand('fist', true, 9080)
  e.hand('fist', true, 9270)
  e.hand('open', true, 9340)
  e.hand('open', true, 9460)
  e.advance(500, 509460)
  assert.equal(e.phase, 'wish')
  assert.equal(e.owner, null)
})
test('a lost or stale fist cannot launch fireworks, an intentional release can', () => {
  const e = wish()
  for (const t of [9100, 9300]) e.hand('fist', true, t)
  assert.equal(e.owner, 'hand')
  e.hand('idle', false, 9340)
  for (const t of [9410, 9520]) e.hand('open', true, t)
  assert.equal(e.phase, 'wish')
  for (const t of [9600, 9800]) e.hand('fist', true, t)
  for (const t of [10200, 10300]) e.hand('open', true, t)
  assert.equal(e.phase, 'wish')
  for (const t of [10400, 10600]) e.hand('fist', true, t)
  e.hand('idle', true, 10650)
  e.hand('open', true, 10700)
  assert.equal(e.phase, 'wish')
  e.hand('open', true, 10800)
  assert.equal(e.phase, 'release')
  e.advance(3, 13800)
  e.release(13900)
  assert.equal(e.age, 3)
  e.exit()
  assert.equal(e.phase, 'paint')
})
test('manual input survives camera loss, can cancel, and ignores accidental taps', () => {
  const e = wish()
  e.hold(10)
  e.release(100)
  assert.equal(e.phase, 'wish')
  e.hold(300)
  e.cancel()
  e.release(1300)
  assert.equal(e.phase, 'wish')
  e.hold(1400)
  e.hand('idle', false, 1500)
  e.advance(1, 2400)
  assert.equal(e.power(2400), 1)
  e.release(2400)
  assert.equal(e.phase, 'release')
})
test('fireworks follow fitted drawing paths including dots without bridging gaps', () => {
  const marks = skyPoints(
    [
      {
        ink: 'prism',
        samples: [
          { x: 0.1, y: 0.3 },
          { x: 0.5, y: 0.3 },
        ],
      },
      {
        ink: 'blue',
        samples: [{ x: 0.5, y: 0.5 }],
        fitted: [{ x: 0.8, y: 0.1 }],
      },
    ],
    1000,
    600,
  )
  assert.deepEqual(marks[0], { x: 100, y: 180, ink: 'prism', stroke: 0 })
  assert.deepEqual(marks.at(-1), { x: 800, y: 60, ink: 'blue', stroke: 1 })
  assert.ok(marks.slice(0, -1).every((p) => p.x <= 500 && p.y === 180))
  assert.ok(marks.length > 150 && marks.length < 535)
})
