import { test } from 'node:test'
import assert from 'node:assert/strict'
import { draw, themes } from '../src/themes.ts'
import { World } from '../src/time.ts'
test('all 30 readings are distinct, with no repeats in each deck', () => {
  assert.equal(themes.length, 6)
  for (let round = 0; round < 2; round++) {
    const deck = Array.from({ length: 30 }, draw)
    assert.equal(new Set(deck.map((d) => d.message)).size, 30)
    for (const theme of themes) {
      assert.equal(deck.filter((d) => d.theme === theme).length, 5)
      for (const message of theme.messages)
        assert.equal(message.split('|').length, 2)
    }
  }
})
test('direction control includes a neutral zone and respects pauses', () => {
  const w = new World()
  w.start()
  w.seek(0.5)
  let time = 0
  const detect = (pose, x) => {
    w.sample(pose, x, (time += 100))
    w.sample(pose, x, (time += 300))
    w.step(0.6)
  }
  detect('open', 0.1)
  assert.ok(w.t < 0.5)
  detect('open', 0.9)
  assert.ok(Math.abs(w.t - 0.5) < 0.001)
  detect('open', 0.55)
  assert.equal(w.rate, 1)
  const t = w.t
  detect('fist', 0.9)
  assert.equal(w.t, t)
  detect('open', 0.5)
  assert.ok(w.t > t)
})
test('a tracked hand may pass through a transitional pose while opening', () => {
  const w = new World()
  w.start()
  w.seek(1)
  w.sample('fist', 0.5, 10)
  w.sample('fist', 0.5, 300)
  w.sample('changing', 0.5, 390)
  w.sample('open', 0.5, 450)
  w.sample('open', 0.5, 650)
  assert.equal(w.phase, 'released')
})
