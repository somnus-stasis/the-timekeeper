import { bankHeight, bankWidth } from './clouds'
import { weatherAt } from './weather'
import { drawDrizzle } from './drizzle'
import { glow } from '../../src/themes'

type Context = CanvasRenderingContext2D
export type Plate = { left: number; top: number; width: number; height: number }
type Weather = ReturnType<typeof weatherAt>

const PLATE_W = 1672
const PLATE_H = 941

// Lightweight skyline and Monas silhouette in night.webp plate coordinates
// (1672x941). Shared by distant stars, twinkle stars and moving clouds so
// celestial layers stay behind the city while rain remains free in front.
const SKYLINE: readonly (readonly [number, number])[] = [
  [0, 212],
  [46, 212],
  [46, 160],
  [102, 160],
  [102, 110],
  [226, 110],
  [226, 296],
  [262, 296],
  [262, 240],
  [330, 240],
  [330, 434],
  [366, 434],
  [366, 354],
  [424, 354],
  [424, 390],
  [464, 390],
  [464, 506],
  [488, 506],
  [488, 444],
  [528, 444],
  [528, 514],
  [560, 514],
  [560, 538],
  [596, 538],
  [596, 570],
  [608, 570],
  [608, 538],
  [640, 538],
  [640, 552],
  [678, 552],
  [678, 566],
  [720, 566],
  [720, 582],
  [760, 582],
  [760, 600],
  [786, 600],
  [792, 595],
  [820, 595],
  [826, 491],
  [818, 488],
  [823, 473],
  [834, 442],
  [845, 473],
  [850, 488],
  [842, 491],
  [848, 595],
  [877, 595],
  [883, 600],
  [916, 600],
  [916, 578],
  [984, 578],
  [984, 592],
  [992, 592],
  [992, 550],
  [1030, 550],
  [1030, 588],
  [1066, 588],
  [1066, 506],
  [1110, 506],
  [1110, 564],
  [1146, 564],
  [1146, 454],
  [1188, 454],
  [1188, 490],
  [1236, 490],
  [1236, 368],
  [1318, 368],
  [1318, 488],
  [1328, 488],
  [1328, 424],
  [1412, 424],
  [1412, 504],
  [1426, 504],
  [1426, 286],
  [1526, 286],
  [1526, 326],
  [1548, 326],
  [1558, 294],
  [1574, 278],
  [1588, 255],
  [1602, 278],
  [1618, 294],
  [1630, 326],
  [1634, 326],
  [1634, 102],
  [1672, 102],
]

export function clipSky(c: Context, w: number, h: number, plate: Plate): void {
  if (w <= 0 || h <= 0 || plate.width <= 0 || plate.height <= 0) return
  const sx = plate.width / PLATE_W
  const sy = plate.height / PLATE_H
  const left = Math.min(-64, plate.left - 64)
  const right = Math.max(w + 64, plate.left + plate.width + 64)
  const top = Math.min(-64, plate.top - 64)
  const firstY = plate.top + SKYLINE[0][1] * sy
  const lastY = plate.top + SKYLINE[SKYLINE.length - 1][1] * sy
  c.beginPath()
  c.moveTo(left, top)
  c.lineTo(left, firstY)
  for (let i = 0; i < SKYLINE.length; i++) {
    const pt = SKYLINE[i]
    c.lineTo(plate.left + pt[0] * sx, plate.top + pt[1] * sy)
  }
  c.lineTo(right, lastY)
  c.lineTo(right, top)
  c.closePath()
  c.clip()
}

export function skyClipPolygon(
  w: number,
  h: number,
  plate: Plate,
  offsetX = 0,
  offsetY = 0,
): string {
  if (w <= 0 || h <= 0 || plate.width <= 0 || plate.height <= 0) return ''
  const sx = plate.width / PLATE_W
  const sy = plate.height / PLATE_H
  const ox = plate.left - offsetX
  const oy = plate.top - offsetY
  const q = (v: number) => Math.round(v * 2) / 2
  const left = q(Math.min(-64, ox - 64))
  const right = q(Math.max(w + 64, ox + plate.width + 64))
  // The cached clip travels down with the plate during the countdown pan.
  const top = q(Math.min(-64 - h * 0.075, oy - 64))
  const firstY = q(oy + SKYLINE[0][1] * sy)
  const lastY = q(oy + SKYLINE[SKYLINE.length - 1][1] * sy)
  let out = `${left}px ${top}px,${left}px ${firstY}px`
  for (let i = 0; i < SKYLINE.length; i++) {
    const pt = SKYLINE[i]
    out += `,${q(ox + pt[0] * sx)}px ${q(oy + pt[1] * sy)}px`
  }
  out += `,${right}px ${lastY}px,${right}px ${top}px`
  return `polygon(${out})`
}

// Project each bank relative to a focus plane at z=1 (the city). The camera
// moves in screen pixels, so nearby objects cross the view faster than Monas.
const banks = [
  // depth, horizontal centre, altitude on screen, width, drift rate, sprite
  [2.9, 0.27, 0.31, 0.46, 0.05, 2],
  [2.4, 0.73, 0.29, 0.44, 0.059, 1],
  [1.7, 0.13, 0.166, 0.55, 0.074, 0],
  [1.35, 0.88, 0.14, 0.53, 0.084, 3],
  [1.17, 0.49, 0.098, 0.49, 0.101, 4],
]

function drawHaze(c: Context, plate: Plate, mist: number) {
  // Scatter on the distant skyline only. Leave the dark foreground intact.
  const span = plate.width / 1672
  c.save()
  c.translate(plate.left + 834 * span, plate.top + 586 * span)
  c.scale(span, span * 0.24)
  c.globalCompositeOperation = 'lighter'
  glow(c, 0, 0, 550, '#709cfb', 0.21 * mist)
  glow(c, 0, -60, 172, '#ffc17d', 0.14 * mist)
  c.restore()
}

export function createAtmosphere(reduced: boolean) {
  const layers: HTMLCanvasElement[] = []
  let worker: Worker | undefined
  let disposed = false
  function stopWorker() {
    const active = worker
    worker = undefined
    if (!active) return
    active.onmessage = null
    active.onerror = null
    active.onmessageerror = null
    active.terminate()
  }
  if (!reduced) {
    try {
      worker = new Worker(new URL('./clouds.worker.ts', import.meta.url), {
        type: 'module',
      })
      worker.onmessage = ({ data }) => {
        if (disposed || !worker) return
        try {
          const canvas = document.createElement('canvas')
          canvas.width = bankWidth
          canvas.height = bankHeight
          const c = canvas.getContext('2d')
          if (!c) {
            stopWorker()
            return
          }
          c.putImageData(new ImageData(data, bankWidth, bankHeight), 0, 0)
          layers.push(canvas)
          if (layers.length === banks.length) stopWorker()
        } catch {
          stopWorker()
        }
      }
      worker.onerror = (event) => {
        event.preventDefault()
        stopWorker()
      }
      worker.onmessageerror = stopWorker
    } catch {
      // Keep haze and rain, plus any completed banks; never bake on this thread.
      stopWorker()
    }
  }
  let releaseTime = -Infinity
  let priorOpening = 0

  return {
    reset() {
      releaseTime = -Infinity
      priorOpening = 0
    },
    release(time: number) {
      if (reduced) return
      priorOpening = weatherAt(time, releaseTime, priorOpening).opening
      releaseTime = time
    },
    sample(time: number) {
      return weatherAt(time, releaseTime, priorOpening)
    },
    draw(
      c: Context,
      w: number,
      h: number,
      time: number,
      sky: Weather,
      plate: Plate,
      cameraX: number,
      cameraY: number,
      lite: boolean,
    ) {
      if (reduced) return
      const { mist, opening, rain, wind } = sky
      c.save()
      clipSky(c, w, h, plate)
      c.globalCompositeOperation = 'source-over'
      const width = Math.min(w, h * 2.1)
      const rise = Math.min(1, time * 0.65)
      for (let i = 0; i < banks.length; i++) {
        const [depth, cx, cy, scale, speed, kind] = banks[i]
        const layer = layers[kind]
        if (!layer || (lite && i === 4)) continue
        const direction = cx < 0.5 ? -1 : 1
        const size = Math.min(
          width * scale + Math.max(0, h - w) * 0.28,
          w * 0.86,
        )
        const tall = Math.min(size * 0.35, h * 0.245)
        const dx =
          width *
          (Math.sin(time * speed + i * 2.7) * 0.088 +
            direction * (opening * 0.075 - mist * 0.045))
        const dy = tall * Math.sin(time * 0.16 + i) * 0.07
        const x = cx * w + dx + cameraX / depth
        const y = cy * h + dy + cameraY / depth
        c.globalAlpha =
          rise *
          (0.39 + 0.32 * mist) *
          (1 - opening * 0.76) *
          (i === 4 ? 0.38 : 1)
        c.drawImage(layer, x - size / 2, y - tall / 2, size, tall)
      }
      c.restore()
      c.save()
      c.globalAlpha = 1
      if (mist > 0) drawHaze(c, plate, mist)
      if (rain > 0) drawDrizzle(c, w, h, time, rain, wind, lite)
      c.restore()
    },
    dispose() {
      if (disposed) return
      disposed = true
      stopWorker()
      layers.length = 0
    },
  }
}
