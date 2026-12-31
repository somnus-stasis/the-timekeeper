import {
  OrthographicCamera,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three'
import type { Paint } from './contract'
import { PRINT_LAYER } from './paint'

const width = 900,
  height = 386

// Print only the ink meshes. The scene, HUD, video and landmarks are never inputs.
export function printInk(
  renderer: WebGLRenderer,
  paint: Paint,
  w: number,
  h: number,
  decorate?: (context: CanvasRenderingContext2D) => void,
  margin = 54,
) {
  let left = w,
    right = 0,
    low = h,
    high = 0
  for (const stroke of paint.strokes) {
    for (const p of stroke.fitted ?? stroke.samples) {
      const x = p.x * w,
        y = (1 - p.y) * h
      left = Math.min(left, x)
      right = Math.max(right, x)
      low = Math.min(low, y)
      high = Math.max(high, y)
    }
  }
  const cx = (left + right) / 2,
    cy = (low + high) / 2
  // Leave room around edge strokes for bloom. Limit magnification for a single tap.
  const scale = Math.max(
    (right - left + Math.max(120, 2 * margin)) / width,
    (high - low + 2 * margin) / height,
    0.32,
  )
  const dx = (width * scale) / 2,
    dy = (height * scale) / 2
  const lens = new OrthographicCamera(
    cx - dx,
    cx + dx,
    cy + dy,
    cy - dy,
    0.1,
    2000,
  )
  lens.position.z = 1000
  lens.layers.set(PRINT_LAYER)
  const target = new WebGLRenderTarget(width, height, { depthBuffer: false })
  const previous = renderer.getRenderTarget()
  const pixels = new Uint8Array(width * height * 4)
  try {
    renderer.setRenderTarget(target)
    renderer.render(paint.group, lens)
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels)
  } finally {
    renderer.setRenderTarget(previous)
    target.dispose()
  }
  const ink = document.createElement('canvas')
  ink.width = width
  ink.height = height
  const c = ink.getContext('2d')!
  const image = c.createImageData(width, height)
  // The ink shaders already emit luminous RGB. Keep it on black for screen blending.
  let lit = false
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i - 3] || pixels[i - 2] || pixels[i - 1]) lit = true
    pixels[i] = 255
  }
  if (!lit) throw new Error('Ink unavailable')
  const stride = width * 4
  for (let i = 0; i < height; i++) {
    image.data.set(
      pixels.subarray(i * stride, (i + 1) * stride),
      (height - 1 - i) * stride,
    )
  }
  c.putImageData(image, 0, 0)
  if (decorate) {
    c.save()
    c.translate(width / 2, height / 2)
    c.scale(1 / scale, 1 / scale)
    c.translate(-cx, cy - h)
    decorate(c)
    c.restore()
  }
  return ink
}
