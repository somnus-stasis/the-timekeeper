import { random, glow, star, skyArt, type Reading, type Theme } from './themes'
import { rail } from './scene'
import { readyBackdrop } from './backdrops'
type C = CanvasRenderingContext2D
const font = '"Cormorant Garamond",Georgia,serif'
const ink = '#010618'
// Ask for the exact faces the card uses so document.fonts.ready covers them
// even when the page has not rendered those weights yet.
if (typeof document !== 'undefined' && document.fonts)
  for (const face of ['italic 500 64px ', '600 78px '])
    document.fonts.load(face + font).catch(() => {})

// A soft elliptical pool of night ink that lifts text off bright sky.
function pool(
  c: C,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha: number,
) {
  c.save()
  c.translate(x, y)
  c.scale(1, ry / rx)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, rx)
  g.addColorStop(0, '#040d20')
  g.addColorStop(0.55, '#040d20b0')
  g.addColorStop(1, '#040d2000')
  c.globalAlpha = alpha
  c.fillStyle = g
  c.fillRect(-rx, -rx, 2 * rx, 2 * rx)
  c.restore()
}

// Small engraved sigil for each theme, drawn at the centre of the divider.
function emblem(c: C, x: number, y: number, theme: Theme) {
  const foil = theme.foil
  glow(c, x, y, 36, theme.color, 0.32)
  c.save()
  c.translate(x, y)
  c.strokeStyle = foil
  c.fillStyle = foil
  c.lineWidth = 2.2
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.shadowColor = theme.color
  c.shadowBlur = 8
  const soft = foil + '40'
  switch (theme.name) {
    case 'Courage': {
      c.beginPath()
      c.moveTo(-21, 7)
      c.lineTo(21, 7)
      c.moveTo(-9, 7)
      c.arc(0, 7, 9, Math.PI, 0)
      for (let i = 1; i < 6; i++) {
        const a = Math.PI + (i * Math.PI) / 6
        c.moveTo(Math.cos(a) * 13, 7 + Math.sin(a) * 13)
        c.lineTo(Math.cos(a) * 19, 7 + Math.sin(a) * 19)
      }
      c.stroke()
      break
    }
    case 'Peace': {
      c.beginPath()
      c.arc(0, 0, 13, 0, Math.PI * 2)
      c.clip()
      c.beginPath()
      c.rect(-20, -20, 40, 40)
      c.arc(6, -4, 11, 0, Math.PI * 2, true)
      c.fill()
      break
    }
    case 'Discovery': {
      c.lineWidth = 1.4
      c.beginPath()
      c.arc(0, 0, 12, 0, Math.PI * 2)
      c.stroke()
      star(c, 0, 0, 21, foil)
      break
    }
    case 'Love': {
      c.beginPath()
      c.moveTo(0, 12)
      c.bezierCurveTo(-24, 0, -13, -20, 0, -7)
      c.bezierCurveTo(13, -20, 24, 0, 0, 12)
      c.closePath()
      c.fillStyle = soft
      c.fill()
      c.stroke()
      break
    }
    case 'Growth': {
      c.beginPath()
      c.moveTo(-10, 13)
      c.lineTo(10, 13)
      c.moveTo(0, 13)
      c.quadraticCurveTo(-2, 3, 0, -6)
      c.stroke()
      c.beginPath()
      c.moveTo(-1, 2)
      c.quadraticCurveTo(-5, -10, -16, -9)
      c.quadraticCurveTo(-13, 3, -1, 2)
      c.moveTo(0, -5)
      c.quadraticCurveTo(5, -17, 16, -15)
      c.quadraticCurveTo(12, -3, 0, -5)
      c.fillStyle = soft
      c.fill()
      c.stroke()
      break
    }
    case 'Abundance': {
      star(c, 0, -5, 14, foil)
      star(c, -15, 7, 8, foil)
      star(c, 15, 7, 8, foil)
      break
    }
    default:
      star(c, 0, 0, 21, foil)
  }
  c.restore()
}

export function paintCard(
  canvas: HTMLCanvasElement,
  reading: Reading,
  painting?: { ink: HTMLCanvasElement; sky: HTMLImageElement | undefined },
) {
  const { theme, message } = reading
  const c = canvas.getContext('2d')!,
    foil = theme.foil,
    rnd = random(117)
  const img = painting ? painting.sky : readyBackdrop(theme.sky)
  // Isolate every paint so replays always start from a clean context.
  c.save()
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.fillStyle = '#040d20'
  c.fillRect(0, 0, 1080, 1350)
  if (img) {
    const height = painting ? 790 : 916
    const width = painting ? 1404 : 1630
    const left = (1080 - width) / 2
    const bottom = 1351 - height
    c.drawImage(img, left, bottom, width, height)
    c.save()
    c.translate(left, bottom)
    c.scale(width / 1672, height / 941)
    rail(c, 0)
    c.restore()
  } else {
    glow(c, 540, 1060, 640, theme.color, 0.45)
  }
  const fade = c.createLinearGradient(0, painting ? 560 : 380, 0, 1350)
  fade.addColorStop(0, '#040d20')
  fade.addColorStop(0.12, '#040d20eb')
  fade.addColorStop(0.48, '#040d2000')
  fade.addColorStop(0.77, '#040d2000')
  fade.addColorStop(1, '#040916ff')
  c.fillStyle = fade
  c.fillRect(0, 380, 1080, 970)
  c.save()
  c.beginPath()
  c.rect(32, 32, 1016, 1286)
  c.clip()
  if (painting) c.translate(0, 134)
  skyArt(c, 1080, 1350, theme, true)
  c.restore()
  if (painting) {
    glow(c, 540, 412, 425, theme.color, 0.14)
    c.save()
    c.globalCompositeOperation = 'screen'
    c.drawImage(painting.ink, 90, 226, 900, 386)
    c.restore()
  }

  // Reading layout: largest size that keeps every line inside a comfortable
  // measure. Measured first so the ink pools sit beneath all foil work.
  const lines = message.split('|')
  let size = 68
  c.font = 'italic 500 ' + size + 'px ' + font
  while (size > 44 && lines.some((line) => c.measureText(line).width > 880))
    c.font = 'italic 500 ' + --size + 'px ' + font
  const leading = Math.round(size * 1.17),
    top = painting ? 801 : 606
  pool(
    c,
    540,
    top - size * 0.3 + ((lines.length - 1) * leading) / 2,
    540,
    140,
    painting ? 0.85 : 0.5,
  )
  // Signature pool over the bright river reflections.
  pool(c, 540, 1266, 400, 64, 0.75)

  // Foil frame.
  c.strokeStyle = foil
  c.lineWidth = 2
  c.strokeRect(22, 22, 1036, 1306)
  c.lineWidth = 1
  c.strokeRect(31, 31, 1018, 1288)
  for (const x of [52, 1028])
    for (const y of [52, 1298]) star(c, x, y, 17, foil)

  // Engraved clock dial, echoing the opening: hairline minutes, bold hours.
  c.save()
  if (painting) {
    c.translate(540, 417)
    c.scale(0.72, 0.72)
  } else c.translate(540, 557)
  for (const radius of [493, 500]) {
    c.beginPath()
    c.arc(0, 0, radius, -2.52, -0.62)
    c.stroke()
  }
  c.fillStyle = foil
  for (let i = -19; i <= 19; i++) {
    if (i % 4 === 0) continue
    c.save()
    c.rotate((i * Math.PI) / 64)
    c.globalAlpha = 0.55
    c.fillRect(-0.7, -482, 1.4, 9)
    c.restore()
  }
  for (let i = -5; i <= 5; i++) {
    c.save()
    c.rotate((i * Math.PI) / 16)
    c.fillRect(-1.5, -482, 3, i % 2 ? 15 : 30)
    c.restore()
  }
  c.restore()

  // Year.
  c.textAlign = 'center'
  c.save()
  if (painting) {
    c.translate(540, 39)
    c.scale(0.51, 0.51)
    c.translate(-540, 0)
  }
  c.fillStyle = foil
  c.font = 'italic 290px "Times New Roman",serif'
  c.shadowColor = theme.color
  c.shadowBlur = 25
  c.fillText('2027', 531, 350)
  c.shadowBlur = 0
  for (let i = 0; i < 410; i++) {
    const x = rnd() * 760 + 160,
      y = 155 + rnd() * 200
    c.fillStyle = foil
    c.fillRect(x, y, 1.6, 1.6)
    if (i % 24 === 0) glow(c, x, y, 8, foil, 0.6)
  }

  c.restore()
  c.save()
  if (painting) c.translate(0, 195)
  // Theme title with a quiet ink shadow for contrast against coloured sky.
  c.fillStyle = foil
  c.font = '600 78px ' + font
  c.shadowColor = ink
  c.shadowBlur = 14
  c.fillText('The Year of ' + theme.name, 540, 466, 950)
  c.shadowBlur = 0

  // Divider: foil rules that fade outward into the sky, theme sigil at centre.
  for (const [from, to] of [
    [268, 498],
    [812, 582],
  ]) {
    const rule = c.createLinearGradient(from, 0, to, 0)
    rule.addColorStop(0, foil + '00')
    rule.addColorStop(0.35, foil + 'b0')
    rule.addColorStop(1, foil)
    c.fillStyle = rule
    c.fillRect(Math.min(from, to), 508, Math.abs(to - from), 2)
  }
  emblem(c, 540, 509, theme)
  c.restore()

  // Reading.
  c.font = 'italic 500 ' + size + 'px ' + font
  c.fillStyle = '#fff4df'
  c.shadowColor = ink
  c.shadowBlur = 16
  lines.forEach((line, i) => c.fillText(line, 540, top + i * leading))
  // Second, tight pass keeps glyph edges crisp when the card is shown small.
  c.shadowColor = ink + 'c0'
  c.shadowBlur = 3
  c.shadowOffsetY = 2
  lines.forEach((line, i) => c.fillText(line, 540, top + i * leading))
  c.shadowOffsetY = 0
  c.shadowBlur = 0

  // Signature with a foil star as separator.
  c.font = '600 39px ' + font
  c.letterSpacing = '1.5px'
  const name = 'The Timekeeper',
    handle = '@zarkai_dev',
    gap = 30,
    w1 = c.measureText(name).width,
    w2 = c.measureText(handle).width,
    x0 = 540 - (w1 + 2 * gap + w2) / 2
  c.textAlign = 'left'
  c.fillStyle = foil
  c.shadowColor = ink
  c.shadowBlur = 10
  c.fillText(name, x0, 1280)
  c.fillText(handle, x0 + w1 + 2 * gap, 1280)
  c.shadowBlur = 0
  star(c, x0 + w1 + gap, 1267, 8, foil)
  c.restore()
  canvas.setAttribute(
    'aria-label',
    '2027 • The Year of ' + theme.name + '. ' + message.replace('|', ' '),
  )
}
