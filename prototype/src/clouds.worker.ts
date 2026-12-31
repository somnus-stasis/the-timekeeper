import { bakeBank } from './clouds'

for (const seed of [211, 702, 1227, 3765, 6182]) {
  const pixels = bakeBank(seed)
  postMessage(pixels, { transfer: [pixels.buffer] })
}
close()
