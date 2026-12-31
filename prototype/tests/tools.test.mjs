import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Dwell } from '../src/navigation.ts'
import { poseOf } from '../src/gesture.ts'
import { Guide } from '../src/guide.ts'
import { Ritual } from '../src/ritual.ts'

function fingers(tips) {
  const points = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }))
  points[0].y = 0.83
  for (const tip of tips) points[tip].y = 0.13
  return points
}
test('two raised fingers navigate without drawing, even with an ambiguous index label', () => {
  const p = fingers([8, 12])
  const pose = poseOf(p, 'Pointing_Up', 0.8)
  assert.equal(pose, 'navigate')
  const r = new Ritual({ begin() {}, move() {}, end() {}, burst() {} })
  for (let t = 0; t <= 900; t += 70) r.sample(pose, p, t)
  assert.equal(r.count, 0)
  assert.equal(r.hand.pose, 'navigate')
  assert.equal(poseOf(fingers([8]), '', 0), 'point')
  assert.equal(poseOf(fingers([8, 12, 16, 20]), '', 0), 'open')
})
for (const delay of [700, 800, 1500]) {
  test('hold activates once per entry at ' + delay + ' ms', () => {
    const dwell = new Dwell()
    for (let t = 0; t < delay; t += 100)
      assert.equal(dwell.sample('A', t, delay), false)
    assert.equal(dwell.sample('A', delay, delay), true)
    for (let t = delay + 100; t < delay * 3; t += 100)
      assert.equal(dwell.sample('A', t, delay), false)
    dwell.reset()
    assert.equal(dwell.sample('A', delay * 3, delay), false)
  })
}
test('changing targets, leaving or losing tracking cancels selection', () => {
  for (const interrupt of ['B', null, 'stale']) {
    const dwell = new Dwell()
    for (let t = 0; t <= 1300; t += 100) dwell.sample('clear', t, 1500)
    if (interrupt !== 'stale') dwell.sample(interrupt, 1400, 1500)
    assert.equal(dwell.sample('clear', 1600, 1500), false)
    assert.equal(dwell.progress(1600, 1500), 0)
  }
})
test('interactive guide waits for the correct input in both modes', () => {
  for (const mode of ['camera', 'pointer']) {
    const guide = new Guide()
    guide.toggle(mode)
    guide.event('burst')
    assert.match(guide.text, /^1 /)
    for (const action of [
      'draw',
      'stop',
      'navigate',
      'pick',
      'charge',
      'burst',
    ])
      guide.event(action)
    guide.event('stop')
    assert.match(guide.text, /sky is yours/)
    guide.close()
    assert.equal(guide.text, '')
  }
})
