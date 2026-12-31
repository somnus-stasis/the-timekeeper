// Quiet Hours. Render the original painting cue locally with Node.
// Each bar spans three beats. Pedal tails and room reflections wrap across bar 1.
import { writeFileSync } from 'node:fs'

const bars = [
  // Bass, two left hand notes, right hand [beat, pitch, optional softness].
  [38, 57, 64, [[0.48, 69], [1.51, 73], [2.18, 76, .7]]],
  [45, 56, 61, [[0.07, 71], [1.78, 69, .8]]],
  [47, 54, 62, [[0.55, 66], [1.47, 69], [2.48, 64, .68]]],
  [43, 57, 59, [[0.12, 62, .88]]],
  [42, 57, 61, [[0.45, 69], [1.56, 73], [2.22, 78, .72]]],
  [40, 59, 66, [[0.04, 76], [1.9, 71, .79]]],
  [43, 54, 62, [[0.57, 69], [1.1, 71, .78], [2.02, 66]]],
  [45, 52, 59, [[0.42, 64, .72]]],
  [38, 57, 64, [[0.49, 69], [1.51, 73], [2.08, 76, .8], [2.55, 78, .67]]],
  [49, 57, 64, [[0.05, 81, .79], [1.89, 76]]],
  [47, 54, 62, [[0.23, 73], [1.47, 69], [2.45, 71, .75]]],
  [40, 55, 62, [[0.1, 66], [1.79, 64, .62]]],
  [43, 59, 62, [[0.52, 71], [1.86, 69, .89]]],
  [42, 57, 61, [[0.12, 64], [1.18, 66, .75], [2.06, 69]]],
  [40, 59, 62, [[0.56, 66], [1.94, 62, .67]]],
  [45, 52, 59, [[0.23, 64, .69]]],
]
const rate = 22050, beat = 60 / 58
const n = Math.round(rate * beat * bars.length * 3)
const dry = new Float32Array(n)
function key(at, pitch, level) {
  const freq = 440 * 2 ** ((pitch - 69) / 12)
  const start = Math.round(at * beat * rate)
  const decay = 0.85 * (freq / 440) ** 0.26
  const harmonics = [1, .51, .255, .115, .088, .035, .019, .012]
  for (const [index, strength] of harmonics.entries()) {
    const h = index + 1
    const hz = freq * h * Math.sqrt(1 + .00016 * h * h)
    const speed = Math.PI * 2 * hz / rate
    const damping = decay * (1 + .22 * index * index)
    const length = Math.min(rate * 6, rate * 9 / damping)
    for (let i = 0; i < length; i++) {
      const t = i / rate
      const envelope = Math.min(1, t * 135, (6 - t) * 3) *
        (.61 * Math.exp(-damping * t) + .39 * Math.exp(-4 * damping * t))
      // Two slightly detuned strings under a soft hammer.
      const z = i * speed + .3 * index
      dry[(start + i) % n] += level * strength * envelope *
        (.62 * Math.sin(z) + .38 * Math.sin(z * 1.00093))
    }
  }
}
bars.forEach(([bass, low, high, melody], i) => {
  const at = i * 3
  key(at, bass, .43)
  key(at + .79 + .03 * (i % 3), low, .28)
  key(at + 1.32, high, .23)
  for (const [delay, pitch, weight = 1] of melody)
    key(at + delay, pitch, .66 * weight)
})
const mix = dry.slice()
for (const delay of [937, 1553, 2539, 3823, 5531]) {
  // Run the feedback lines for two cycles to settle the seam.
  const line = new Float32Array(delay)
  for (let i = 0; i < 2 * n; i++) {
    const j = i % delay
    if (i >= n) mix[i - n] += line[j] * .095
    line[j] = dry[i % n] + line[j] * .55
  }
}
const wav = Buffer.alloc(44 + n * 2)
wav.write('RIFF')
wav.writeUInt32LE(wav.length - 8, 4)
wav.write('WAVEfmt ', 8)
wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20)
wav.writeUInt16LE(1, 22)
wav.writeUInt32LE(rate, 24)
wav.writeUInt32LE(rate * 2, 28)
wav.writeUInt16LE(2, 32)
wav.writeUInt16LE(16, 34)
wav.write('data', 36)
wav.writeUInt32LE(n * 2, 40)
const peak = mix.reduce((p, x) => Math.max(p, Math.abs(x)), 0)
for (let i = 0; i < n; i++)
  wav.writeInt16LE(Math.round(24576 * mix[i] / peak), 44 + i * 2)
writeFileSync(new URL('../src/quiet-hours.wav', import.meta.url), wav)
