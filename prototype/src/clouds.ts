// A small moonlit bank baked once per depth layer. Its height field gives
// the billows a bright upper edge and a cool, self-shadowed underside.
export const bankWidth = 480
export const bankHeight = 168

function smooth(t: number) {
  const u = Math.max(0, Math.min(1, t))
  return u * u * (3 - 2 * u)
}

export function bakeBank(seed: number) {
  const w = bankWidth,
    h = bankHeight
  const noise = new Float32Array(256 * 256)
  for (let i = 0; i < noise.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    noise[i] = seed / 4294967296 - 0.5
  }
  function at(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y)
    const a = smooth(x - i),
      b = smooth(y - j)
    const x0 = i & 255,
      x1 = (i + 1) & 255
    const y0 = (j & 255) * 256,
      y1 = ((j + 1) & 255) * 256
    return (
      (1 - b) * ((1 - a) * noise[y0 + x0] + a * noise[y0 + x1]) +
      b * ((1 - a) * noise[y1 + x0] + a * noise[y1 + x1])
    )
  }
  const depth = new Float32Array(w * h)
  const pixels = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x / w) * 2 - 1,
        dy = (y / h) * 2 - 1
      let u = x * 0.018,
        v = y * 0.024
      const curl = at(u * 0.7, v * 0.7)
      u += curl * 0.7
      v += Math.abs(dx) * 1.25 + curl * 0.43
      let f = 0,
        gain = 1
      for (let octave = 0; octave < 6; octave++) {
        f += gain * at(u, v)
        const next = 1.71 * u + 1.13 * v
        v = 1.71 * v - 1.13 * u
        u = next
        gain *= 0.54
      }
      const base = 0.6 - dx * dx - 1.44 * (dy - dx * 0.14) ** 2
      depth[y * w + x] =
        Math.max(0, base + 0.92 * f) *
        smooth((1 - Math.abs(dx)) * 4) *
        smooth((1 - Math.abs(dy)) * 4)
    }
  }
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x,
        d = depth[i]
      if (!d) continue
      const normal =
        (depth[i + w] - depth[i - w]) * 2.6 +
        (depth[i + 1] - depth[i - 1]) * 1.6
      const occlusion =
        (depth[i - 5 * w] || 0) * 0.9 + (depth[i - 18 * w] || 0) * 1.8
      const light = smooth(
        0.25 + normal + 0.64 * Math.exp(-occlusion) - (0.36 * y) / h,
      )
      pixels[i * 4] = 14 + 83 * light
      pixels[i * 4 + 1] = 27 + 105 * light
      pixels[i * 4 + 2] = 63 + 153 * light
      pixels[i * 4 + 3] = 230 * (1 - Math.exp(-d * 4.4))
    }
  }
  return pixels
}
