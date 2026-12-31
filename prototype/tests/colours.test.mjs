import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ColourGesture, palmCentre } from '../src/colour-gesture.ts'

function fixture() {
  const picker = new ColourGesture()
  let time = 0
  function pose(gesture, duration, x = 0.5, overTools = false, y = 0.3) {
    const actions = []
    const until = time + duration
    do {
      const result = picker.sample(
        gesture,
        gesture === 'idle' ? undefined : { x, y },
        time,
        overTools,
      )
      if (result !== null) actions.push(result)
      time += 50
    } while (time <= until)
    return actions
  }
  return { picker, pose }
}
test('only a stationary V on the sky opens the colour selector', () => {
  const { pose } = fixture()
  assert.deepEqual(pose('point', 600), [])
  assert.deepEqual(pose('navigate', 800, 0.5, true), [])
  assert.deepEqual(pose('navigate', 200), [])
  assert.deepEqual(pose('navigate', 200, 0.6), [])
  assert.deepEqual(pose('navigate', 0, 0.61), ['show'])
})
test('closing the picker by button or Escape requires a fresh V', () => {
  const { picker, pose } = fixture()
  assert.deepEqual(pose('navigate', 250), ['show'])
  picker.dismiss()
  assert.deepEqual(pose('navigate', 800), [])
  assert.deepEqual(pose('open', 150), [])
  assert.deepEqual(pose('navigate', 250), ['show'])
  assert.deepEqual(pose('open', 200), ['confirm'])
  picker.dismiss()
  assert.deepEqual(pose('navigate', 250), ['show'])
})
test('small movements are ignored and holding a side repeats every 600 ms', () => {
  const { pose } = fixture()
  assert.deepEqual(pose('navigate', 500), ['show'])
  assert.deepEqual(pose('navigate', 400, 0.55), [])
  assert.deepEqual(pose('navigate', 1250, 0.56), [-1, -1, -1])
  assert.deepEqual(pose('navigate', 100, 0.505), [])
  assert.deepEqual(pose('navigate', 1200, 0.4), [1, 1])
  assert.deepEqual(pose('open', 100), [])
  assert.deepEqual(pose('fist', 200), [])
  assert.deepEqual(pose('open', 200), ['confirm'])
})
test('switching axis or reversing direction does not require recentring', () => {
  const { pose } = fixture()
  pose('navigate', 500)
  assert.deepEqual(pose('navigate', 500, 0.51, false, 0.17), ['up'])
  assert.deepEqual(pose('navigate', 500, 0.39, false, 0.28), [1])
  pose('navigate', 50)
  assert.deepEqual(pose('navigate', 500, 0.49, false, 0.42), ['down'])
  assert.deepEqual(pose('open', 200), ['confirm'])
})
test('centering or losing the V stops repeats, with no catch-up on return', () => {
  const { pose, picker } = fixture()
  pose('navigate', 250)
  assert.deepEqual(pose('navigate', 1250, 0.5, false, 0.22), ['up', 'up', 'up'])
  assert.deepEqual(pose('navigate', 900), [])
  assert.equal(picker.axis, 0)
  assert.deepEqual(pose('navigate', 650, 0.5, false, 0.4), ['down', 'down'])
  assert.deepEqual(pose('idle', 650), [])
  assert.equal(picker.axis, 0)
  assert.deepEqual(pose('navigate', 100, 0.5, false, 0.4), ['down'])
})
test('a small left shift of the knuckles works even if the fingertip is still', () => {
  const picker = new ColourGesture()
  const feed = (t, x) =>
    picker.sample('navigate', { x: 0.4, y: 0.3 }, t, false, { x, y: 0.58 })
  for (let t = 0; t <= 250; t += 50) feed(t, 0.5)
  assert.equal(feed(300, 0.56), null)
  assert.equal(feed(350, 0.56), -1)
  assert.equal(picker.axis, -1)
  assert.equal(feed(400, 0.5), null)
  assert.equal(picker.axis, 0)
})
test('a diagonal needs a dominant axis before selecting anything', () => {
  const { pose } = fixture()
  pose('navigate', 500)
  assert.deepEqual(pose('navigate', 350, 0.61, false, 0.41), [])
  assert.deepEqual(pose('navigate', 150, 0.62, false, 0.34), [-1])
})
test('losing tracking clears the candidate without confirming the colour', () => {
  const { pose, picker } = fixture()
  pose('navigate', 500)
  pose('open', 100)
  assert.deepEqual(pose('idle', 1200), ['cancel'])
  assert.equal(picker.active, false)
  assert.deepEqual(pose('open', 500), [])
})

test('short vertical movements work even with brief pose uncertainty', () => {
  const picker = new ColourGesture()
  const sample = (pose, ms, y) => {
    const hand = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.6 + y }))
    hand[8] = { x: 0.5, y: 0.23 + y / 4 }
    return picker.sample(pose, hand[8], ms, false, palmCentre(hand))
  }
  for (let ms = 0; ms <= 500; ms += 50) sample('navigate', ms, 0)
  assert.equal(sample('navigate', 550, -0.052), null)
  assert.equal(sample('idle', 600, -0.055), 'up')
  assert.equal(sample('point', 650, -0.06), null)
  sample('navigate', 700, 0)
  assert.equal(sample('point', 750, 0.054), null)
  assert.equal(sample('navigate', 800, 0.055), 'down')
  assert.equal(sample('navigate', 850, 0.06), null)
})
test('finger noise, prolonged pose loss and palm confirmation do not change the brush', () => {
  const picker = new ColourGesture()
  const sample = (pose, ms, y) =>
    picker.sample(pose, { x: 0.45, y }, ms, false, { x: 0.48, y: y + 0.25 })
  for (let ms = 0; ms <= 500; ms += 50) sample('navigate', ms, 0.35)
  for (let ms = 550; ms <= 750; ms += 50)
    assert.equal(sample('navigate', ms, 0.383), null)
  assert.equal(sample('idle', 1050, 0.48), null)
  assert.equal(sample('idle', 1100, 0.5), null)
  assert.equal(sample('open', 1150, 0.2), null)
  assert.equal(sample('open', 1300, 0.19), 'confirm')
})
