import { themes, type Reading } from '../../src/themes.ts'
import type { Ink, LitStroke, Point } from './contract'
import { bounds, recognize, type Motif } from './shapes.ts'

const shapes = {
  heart: 'Love',
  star: 'Discovery',
  leaf: 'Growth',
  moon: 'Peace',
  sun: 'Courage',
  stars: 'Abundance',
} satisfies Record<Motif, string>
const colours = {
  gold: 'Courage',
  rose: 'Love',
  violet: 'Discovery',
  blue: 'Peace',
  mint: 'Growth',
  silver: 'Peace',
  prism: 'Abundance',
} satisfies Record<Ink, string>

type Mark = Pick<LitStroke, 'samples' | 'fitted' | 'ink'>
function length(points: Point[]) {
  let total = 0
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y,
    )
  }
  return total
}

export function interpret(strokes: readonly Mark[], w: number, h: number) {
  const paths: Point[][] = []
  const weights = new Map<Ink, number>()
  const unit = Math.min(w, h)
  let travelled = 0
  for (const stroke of strokes) {
    const path = (stroke.fitted ?? stroke.samples).map((p) => ({
      x: p.x * w,
      y: p.y * h,
    }))
    if (!path.length) continue
    paths.push(path)
    const distance = length(path)
    travelled += distance
    // A tap still has visual weight. Flicks and slow strokes count equally per pixel.
    weights.set(
      stroke.ink,
      (weights.get(stroke.ink) ?? 0) + Math.max(unit * 0.025, distance),
    )
  }
  const ranked = [...weights.entries()].sort((a, b) => b[1] - a[1])
  const ink = ranked[0]?.[0] ?? 'gold'
  const motif = recognize(paths, unit)
  const { width, height } = bounds(paths)
  const span = paths.length ? Math.hypot(width, height) : 0
  const winding = span ? travelled / span : 0
  const bundled =
    ranked.length >= 3 && ranked[0][1] < ranked[1][1] + ranked[2][1]
  // Distinct shapes take priority. Use colour for abstract art, with pattern
  // cues for mixed palettes and highly repetitive or directional strokes.
  let name = colours[ink]
  if (motif) name = shapes[motif]
  else if (bundled || paths.length >= 8) name = 'Abundance'
  else if (winding > 5) name = 'Discovery'
  else if (height > width * 3 && height > unit * 0.18 && paths.length >= 2)
    name = 'Growth'
  else if (width > height * 3 && winding > 1.3 && paths.length >= 2)
    name = 'Peace'

  // Similar drawings start on the same line of the theme's five-message deck.
  const start =
    Object.keys(colours).indexOf(ink) + paths.length + Math.round(winding * 2)
  return { name, ink, motif, start }
}

// Keep only message indices between paintings. No paths, camera data or profile.
export function createReader() {
  const seen = new Map<string, Set<number>>()
  return (strokes: readonly Mark[], w: number, h: number): Reading => {
    const { name, start } = interpret(strokes, w, h)
    const theme = themes.find((t) => t.name === name)!
    const used = seen.get(name) ?? new Set<number>()
    if (used.size === theme.messages.length) used.clear()
    let index = start % theme.messages.length
    while (used.has(index)) index = (index + 1) % theme.messages.length
    used.add(index)
    seen.set(name, used)
    return { theme, message: theme.messages[index] }
  }
}
