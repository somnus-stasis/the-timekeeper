import { createNightTraffic, rail } from '../../src/scene'
import { drawStreetLife } from './street-life'
import { clipSky, createAtmosphere, skyClipPolygon } from './atmosphere'
import { random, star, glow } from '../../src/themes'
import type { Point } from './contract'

type GlowSprite = {
  readonly color: string
  readonly radius: number
  readonly half: number
  readonly size: number
  readonly canvas: HTMLCanvasElement
  pattern: CanvasPattern | null
}

function createGlowSprite(
  ctx: CanvasRenderingContext2D,
  color: string,
  radius: number,
): GlowSprite {
  const half = radius + 2
  const size = half * 2
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const gctx = canvas.getContext('2d')
  if (gctx) glow(gctx, half, half, radius, color, 1)
  return {
    color,
    radius,
    half,
    size,
    canvas,
    pattern: gctx ? ctx.createPattern(canvas, 'no-repeat') : null,
  }
}

function createSoftBokehSprite(
  ctx: CanvasRenderingContext2D,
  radius: number,
): GlowSprite {
  const half = radius + 2
  const size = half * 2
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const gctx = canvas.getContext('2d')
  if (gctx) {
    const g = gctx.createRadialGradient(half, half, 0, half, half, radius)
    g.addColorStop(0, 'rgba(255, 214, 146, 0.56)')
    g.addColorStop(0.52, 'rgba(255, 206, 129, 0.36)')
    g.addColorStop(0.8, 'rgba(255, 198, 114, 0.12)')
    g.addColorStop(1, 'rgba(255, 193, 102, 0)')
    gctx.fillStyle = g
    gctx.fillRect(0, 0, size, size)
  }
  return {
    color: '#ffce81',
    radius,
    half,
    size,
    canvas,
    pattern: gctx ? ctx.createPattern(canvas, 'no-repeat') : null,
  }
}

function drawGlowSprite(
  ctx: CanvasRenderingContext2D,
  sprite: GlowSprite,
  x: number,
  y: number,
  r: number,
  alpha: number,
) {
  if (r <= 0 || alpha <= 0) return
  if (!sprite.pattern) {
    glow(ctx, x, y, r, sprite.color, alpha)
    return
  }
  const scale = r / sprite.radius
  const span = sprite.half * scale
  ctx.save()
  ctx.globalAlpha *= alpha
  ctx.translate(x - span, y - span)
  ctx.scale(scale, scale)
  ctx.fillStyle = sprite.pattern
  ctx.fillRect(0, 0, sprite.size, sprite.size)
  ctx.restore()
}

export function createNight(reduced: boolean) {
  const atmosphere = createAtmosphere(reduced)
  const container = document.createElement('div')
  container.id = 'night'
  container.setAttribute('aria-hidden', 'true')
  container.innerHTML =
    '<div id="cityplate"><img src="/art/night.webp" alt=""><canvas></canvas></div><canvas id="starlight"></canvas>'
  document.body.prepend(container)
  const plate = container.querySelector<HTMLElement>('#cityplate')!
  const street = plate.querySelector('canvas')!
  street.id = 'street'
  const stars = container.querySelector<HTMLCanvasElement>('#starlight')!
  const skyline = document.createElement('div')
  Object.assign(skyline.style, {
    position: 'absolute',
    inset: '0',
    willChange: 'transform',
  })
  const distant = document.createElement('canvas')
  distant.id = 'distant-stars'
  const far = distant.getContext('2d')!
  skyline.append(distant)
  stars.before(skyline)
  distant.style.transformOrigin = '0 0'
  distant.style.willChange = 'transform'
  const layer = street.getContext('2d')!,
    c = stars.getContext('2d')!
  // Cache soft radial glow sprites as patterns to avoid per-tick CanvasGradient
  // allocation while keeping #starlight drawImage calls exclusive to clouds.
  const warmStarGlow = createGlowSprite(c, '#ffc882', 16)
  const coolStarGlow = createGlowSprite(c, '#d5e4ff', 16)
  const bokehGlow = createGlowSprite(c, '#ffc166', 32)
  const bokehDisc = createSoftBokehSprite(c, 32)
  const bokehCore = createGlowSprite(c, '#fff2b0', 8)
  const glowSprites = [
    warmStarGlow,
    coolStarGlow,
    bokehGlow,
    bokehDisc,
    bokehCore,
  ]
  const nightLight = {
    night: 1,
    day: 0,
    dawn: 0,
    dusk: 0,
    dark: 1,
    warm: 0,
    wet: 0.8,
    rain: 0,
  }
  const drawTraffic = createNightTraffic(nightLight)
  const seed = random(5027)
  const lights = Array.from({ length: 1350 }, () => [
    seed(),
    seed(),
    seed(),
    seed(),
  ])
  const twinkle: Array<{
    index: number
    a: number
    b: number
    z: number
    d: number
    warm: boolean
  }> = []
  for (let i = 0; i < 1300; i++) {
    const [a, b, z, d] = lights[i]
    if (z > 0.96) twinkle.push({ index: i, a, b, z, d, warm: i % 5 === 0 })
  }
  let time = 0,
    x = 0,
    y = 0,
    w = 0,
    h = 0,
    lastDpr = 0,
    lowDensity = false,
    lastTint = -1,
    lastPan = 0,
    streetRev = 0,
    currentRain = 0
  const bounds = { left: 0, top: 0, width: 0, height: 0 }
  let baseLeft = 0,
    baseTop = 0,
    baseWidth = 0,
    baseHeight = 0

  const applyCamera = (pan: number) => {
    const clampedPan = pan > 0 ? (pan < 1 ? pan : 1) : 0
    lastPan = clampedPan
    if (reduced) {
      bounds.left = baseLeft
      bounds.top = baseTop
      bounds.width = baseWidth
      bounds.height = baseHeight
      return
    }
    const push = clampedPan * clampedPan * (3 - 2 * clampedPan)
    const zoom = 1 + push * 0.085
    const dx =
        -x * 24 +
        Math.sin(time * 0.21) * 3 -
        (baseWidth * (zoom - 1)) / 2,
      dy = -y * 16 + h * 0.075 * push
    plate.style.transform =
      'translate3d(' + dx + 'px,' + dy + 'px,0) scale(' + zoom + ')'
    bounds.left = baseLeft + dx
    bounds.top = baseTop + dy
    bounds.width = baseWidth * zoom
    bounds.height = (bounds.width * 941) / 1672
    // The fixed polygon follows the plate. Cancel its transform on the
    // child so only the distant stars' own parallax reaches the screen.
    const tx = dx + baseLeft * (1 - zoom)
    const ty = dy + baseTop * (1 - zoom)
    skyline.style.transform = `translate3d(${tx}px,${ty}px,0) scale(${zoom})`
    distant.style.transform =
      `scale(${1 / zoom}) translate3d(${-x * 5 - tx}px,${-y * 3 - ty}px,0)`
  }

  const syncSky = (sky: ReturnType<typeof atmosphere.sample>) => {
    const r = Math.max(0, Math.min(1, sky.rain))
    currentRain = r
    nightLight.rain = r
    nightLight.wet = 0.8 + 0.2 * r
    return sky
  }

  const stepMotion = (
    dt: number,
    p: Point | null,
    charge: number,
    pan: number,
  ) => {
    if (charge || reduced) return
    const step = dt > 0 && Number.isFinite(dt) ? dt : 0
    time += step
    const ease = 1 - Math.exp(-step * 4)
    x += ((p?.x ?? 0.5) - 0.5 - x) * ease
    y += ((p?.y ?? 0.5) - 0.5 - y) * ease
    applyCamera(pan)
  }

  const resize = (low = false) => {
    const nextW = innerWidth
    const nextH = innerHeight
    const nextDpr = devicePixelRatio || 1
    if (nextW === w && nextH === h && nextDpr === lastDpr && lowDensity === low) return
    lowDensity = low
    w = nextW
    h = nextH
    lastDpr = nextDpr
    const scale = Math.max((w + 44) / 1672, (h * 0.78) / 941)
    const height = 941 * scale
    const top = Math.max(h - height + 16, h * 0.58 - 468 * scale)
    baseWidth = bounds.width = 1672 * scale
    baseHeight = bounds.height = height
    baseLeft = bounds.left = (w - baseWidth) / 2
    baseTop = bounds.top = top
    skyline.style.transformOrigin = '0 0'
    skyline.style.clipPath = skyClipPolygon(w, h, bounds)
    Object.assign(plate.style, {
      transformOrigin: '0 0',
      width: baseWidth + 'px',
      height: height + 'px',
      left: baseLeft + 'px',
      top: top + 'px',
    })
    // All moving details share a cropped surface and the artwork transform.
    // In low mode this surface also supplies the live WebGL occlusion mask.
    // Scale its upload with the renderer while leaving the city image sharp.
    const density = low ? 0.54 : Math.min(0.86, Math.max(0.65, scale))
    street.width = Math.round(1672 * density)
    street.height = Math.round(625 * density)
    Object.assign(street.style, {
      height: (625 / 941) * 100 + '%',
      top: (316 / 941) * 100 + '%',
    })
    layer.scale(street.width / 1672, street.height / 625)
    layer.translate(0, -316)
    lastTint = -1
    streetRev++
    const dpr = Math.min(1.25, nextDpr, 1500 / w)
    // Keep the once-drawn distant stars sharp. Clouds and soft light need
    // fewer samples and share their lower resolution with the rain.
    // At the lowest adaptive tier, cut the animated surface's pixel count
    // by 23% on capped screens. Keep the static reduced-motion frame intact.
    const ambientCap = low ? (reduced ? 820 : 720) : 1080
    const ambientDpr = Math.min(dpr, ambientCap / Math.max(w, h))
    stars.width = w * ambientDpr
    stars.height = h * ambientDpr
    c.setTransform(ambientDpr, 0, 0, ambientDpr, 0, 0)
    distant.width = w * dpr
    distant.height = h * dpr
    far.setTransform(dpr, 0, 0, dpr, 0, 0)
    const amount = Math.min(1300, Math.max(370, (w * h) / 900))
    for (let i = 0; i < amount; i++) {
      const [a, b, z, d] = lights[i]
      if (z > 0.96) continue
      const size = 0.45 + z * z * 1.15
      far.fillStyle = i % 5 === 0 ? '#ffc882' : '#d5e4ff'
      far.globalAlpha = (0.28 + 0.65 * d) * (1 - b * b)
      far.fillRect(a * w, b * h * 0.63, size, size)
    }
    far.globalAlpha = 1
    glow(far, w * 0.52, h * 0.6, w * 0.45, '#af478e', 0.16)
    if (reduced) {
      plate.style.transform = ''
      skyline.style.transform = ''
      distant.style.transform = ''
    } else {
      applyCamera(lastPan)
    }
  }
  resize()
  return {
    resize,
    bounds,
    street,
    get streetRevision() {
      return streetRev
    },
    get needsFrame() {
      return lastTint < 0
    },
    get rain() {
      return currentRain
    },
    release() {
      atmosphere.release(time)
      if (!reduced) syncSky(atmosphere.sample(time))
    },
    dispose() {
      atmosphere.dispose()
      for (const sprite of glowSprites) {
        sprite.canvas.width = 0
        sprite.canvas.height = 0
        sprite.pattern = null
      }
    },
    reset() {
      time = x = y = lastPan = currentRain = 0
      lastTint = -1
      nightLight.rain = 0
      nightLight.wet = 0.8
      atmosphere.reset()
      plate.style.transform = ''
      skyline.style.transform = ''
      distant.style.transform = ''
      distant.style.opacity = ''
      bounds.left = baseLeft
      bounds.top = baseTop
      bounds.width = baseWidth
      bounds.height = baseHeight
    },
    artwork: plate.querySelector('img')!,
    motion: stepMotion,
    frame(
      charge: number,
      lighting: { revision: number; sample: (x: number) => string | null },
      lite: boolean,
    ) {
      // Stop the world clock and parallax together. The brush, hand preview
      // and charging light remain interactive on their own layer.
      if (
        lastTint >= 0 &&
        (charge || (reduced && lastTint === lighting.revision))
      )
        return
      const tintOnly = reduced && lastTint >= 0
      lastTint = lighting.revision
      if (tintOnly) {
        // Redraw only the boulevard. Leave the frozen train, sky and stars
        // untouched even as new strokes and fireworks change the paint.
        layer.save()
        layer.beginPath()
        layer.rect(820, 620, 852, 321)
        layer.clip()
        layer.clearRect(820, 620, 852, 321)
        drawStreetLife(layer, time)
        drawTraffic(layer, time, lighting.sample)
        layer.restore()
        streetRev++
        return
      }
      const sky = syncSky(atmosphere.sample(time))
      layer.clearRect(0, 316, 1672, 625)
      drawStreetLife(layer, time)
      drawTraffic(layer, time, lighting.sample)
      rail(layer, time, nightLight)
      streetRev++
      c.clearRect(0, 0, w, h)
      if (!reduced) {
        distant.style.opacity = String(1 - sky.mist * 0.62)
      }
      c.save()
      clipSky(c, w, h, bounds)
      c.globalCompositeOperation = 'lighter'
      const amount = Math.min(1300, Math.max(370, (w * h) / 900))
      for (let i = 0; i < twinkle.length; i++) {
        const t = twinkle[i]
        if (t.index >= amount) break
        const { a, b, z, d, warm } = t
        const sx = a * w - (reduced ? 0 : x * (4 + z * 3)),
          sy = b * h * 0.63 - (reduced ? 0 : y * (2.5 + z * 2))
        const alpha =
          (0.6 + 0.35 * Math.sin(time * (0.55 + z) + d * 50)) *
          Math.max(0, 1 - b * b)
        const col = warm ? '#ffc882' : '#d5e4ff'
        if (z > 0.974) {
          drawGlowSprite(
            c,
            warm ? warmStarGlow : coolStarGlow,
            sx,
            sy,
            10,
            alpha * 0.24,
          )
          c.globalAlpha = alpha
          star(c, sx, sy, 1.6 + 2 * d, col)
        } else {
          c.globalAlpha = alpha
          c.fillStyle = col
          const size = 0.45 + z * z * 1.15
          c.fillRect(sx, sy, size, size)
        }
      }
      c.restore()
      c.globalAlpha = 1
      atmosphere.draw(
        c,
        w,
        h,
        time,
        sky,
        bounds,
        bounds.left - baseLeft,
        bounds.top - baseTop,
        lite,
      )
      c.save()
      c.globalCompositeOperation = 'lighter'
      const bokehScale = Math.min(1, w / 770 + 0.35)
      for (let i = 0; i < 27; i++) {
        const [a, b, z, d] = lights[i + 700]
        const px =
          w * a +
          Math.sin(time * 0.6 + d * 12) * 20 -
          (reduced ? 0 : x * (30 + z * 54))
        const py =
          h * (0.81 + 0.23 * b) +
          10 * Math.sin(time * 0.45 + z * 21) -
          (reduced ? 0 : y * (14 + z * 22))
        const lowFade = Math.min(1, Math.max(0, (py / h - 0.74) / 0.12))
        if (lowFade <= 0) continue
        const alpha =
          (0.16 + 0.11 * Math.sin(d * 13 + time * 1.3)) * lowFade
        // Simulate a soft circle of confusion on lights close to the lens.
        const defocus = Math.max(0, (z - 0.52) / 0.48)
        const radius = (1.2 + z * 3.8 + defocus ** 2 * 14) * bokehScale
        drawGlowSprite(
          c,
          bokehGlow,
          px,
          py,
          radius,
          alpha * (1 - 0.32 * defocus),
        )
        if (z < 0.64) drawGlowSprite(c, bokehCore, px, py, 2, alpha * 1.4)
        if (defocus > 0.35 && !lite) {
          drawGlowSprite(
            c,
            bokehDisc,
            px,
            py,
            radius * 0.78,
            alpha * defocus * (0.42 + 0.34 * sky.mist),
          )
        }
      }
      c.restore()
    },
  }
}
