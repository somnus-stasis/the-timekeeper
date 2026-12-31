import {
  createCityMask,
  CITY_MASK_WIDTH as width,
  CITY_MASK_HEIGHT as height,
} from './city-mask'

function clamp01(value: number) {
  return value <= 0 ? 0 : value >= 1 ? 1 : value
}

function lumaAt(image: Uint8ClampedArray, x: number, y: number) {
  const i = (y * width + x) * 4
  return (0.299 * image[i] + 0.587 * image[i + 1] + 0.114 * image[i + 2]) / 255
}

// Generate once off the drawing thread. The only input is the static city art.
const pixels = createCityMask()
onmessage = ({ data: plate }: MessageEvent<ImageBitmap | null>) => {
  try {
    if (!plate || typeof OffscreenCanvas === 'undefined') return
    const ctx = new OffscreenCanvas(width, height).getContext('2d')
    if (!ctx) return
    ctx.drawImage(plate, 0, 0, width, height)
    const image = ctx.getImageData(0, 0, width, height).data
    for (let y = 0; y < height; y++) {
      const yUp1 = y > 0 ? y - 1 : 0
      const yUp2 = y > 1 ? y - 2 : 0
      const row = y * width
      for (let x = 0; x < width; x++) {
        const i = (row + x) * 4
        const r = image[i]
        const g = image[i + 1]
        const b = image[i + 2]

        // The blue highlights follow the actual illustrated cloud edges.
        if (pixels[i + 2] > 0) {
          const crest = clamp01((b - 63) / 112)
          pixels[i + 2] *= 0.065 + 0.935 * crest * crest
        }

        // Pick up the vertical pools of lamplight and preserve the dark asphalt.
        const warmth = Math.min(1, (r + g) / 190)
        if (pixels[i + 1] > 0) {
          pixels[i + 1] *= 0.14 + 0.86 * warmth
        }

        // Preserve lit windows while lifting dark glass facades and crisp roof/side rims.
        if (pixels[i] > 0) {
          const windowLight = clamp01((r - b + 48) / 104)
          const windowTone = windowLight * warmth
          const blueBias = (b - r) / (b + 10)
          const cloudReject = clamp01((82 - (b - r)) / 24)
          const facadeNeutral = clamp01((0.57 - blueBias) / 0.14) * cloudReject
          if (facadeNeutral > 0) {
            const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255
            const glassTone = clamp01((luma - 0.035) / 0.20)
            const glass = facadeNeutral * (0.12 + 0.28 * glassTone)
            const lumaUp = Math.min(
              lumaAt(image, x, yUp1),
              lumaAt(image, x, yUp2),
            )
            const roofEdge = clamp01((luma - lumaUp - 0.045) / 0.20)
            const xLeft = x > 1 ? x - 2 : 0
            const xRight = x < width - 2 ? x + 2 : width - 1
            const lumaSide = Math.min(
              lumaAt(image, xLeft, y),
              lumaAt(image, xRight, y),
            )
            const sideEdge = clamp01((luma - lumaSide - 0.055) / 0.24)
            const edge =
              facadeNeutral * Math.max(roofEdge * 0.62, sideEdge * 0.44)
            const facade = Math.max(windowTone, glass, edge)
            pixels[i] *= 0.04 + 0.96 * facade
          } else {
            pixels[i] *= 0.04 + 0.96 * windowTone
          }
        }
      }
    }
  } finally {
    plate?.close()
    postMessage({ pixels, width, height }, { transfer: [pixels.buffer] })
  }
}
