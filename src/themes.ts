export const themes = [
  {
    name: 'Courage',
    foil: '#ffdb91',
    color: '#ff8538',
    sky: 'dusk',
    messages: [
      'Even with shaking hands,|you can begin.',
      'Let your voice shake.|Say it anyway.',
      'The first step can be|smaller than you think.',
      'This time, save a seat|at the table for yourself.',
      'Walk in before you know|how the story ends.',
    ],
  },
  {
    name: 'Peace',
    foil: '#e5f3ff',
    color: '#669be3',
    sky: 'night',
    messages: [
      'Tonight, the world can wait.|Take a breath.',
      'Leave a little room|in your day for silence.',
      'Some mornings are meant|for taking your time.',
      'You can put it down now.|The sky will stay up.',
      'May the kettle sing before|your phone does.',
    ],
  },
  {
    name: 'Discovery',
    foil: '#ffe1ac',
    color: '#ae5bff',
    sky: 'night',
    messages: [
      'Take the unfamiliar turn.|See where it leads.',
      'Ask the question you kept|for the walk home.',
      'Follow the light in a window|you usually pass by.',
      'Take the long way home.|Look up this time.',
      'May you find a new sky|on a familiar street.',
    ],
  },
  {
    name: 'Love',
    foil: '#ffe2de',
    color: '#ff6589',
    sky: 'dawn',
    messages: [
      'Tell them the little things|you thought they knew.',
      'Let someone see the parts|you usually edit out.',
      'May there always be time|for one more goodnight.',
      'Save the last warm light|of the day for you, too.',
      'Send the letter.|Keep the door open.',
    ],
  },
  {
    name: 'Growth',
    foil: '#d4ffcf',
    color: '#33edac',
    sky: 'night',
    messages: [
      'Roots grow in the dark, too.|Give yours time.',
      'Water the small habit|that makes you feel alive.',
      'May you grow into a life|that feels like your own.',
      'One new leaf is enough|to announce the spring.',
      'Leave a page for the person|you are becoming.',
    ],
  },
  {
    name: 'Abundance',
    foil: '#ffe6a4',
    color: '#ffc444',
    sky: 'night',
    messages: [
      'Notice how much light|a single window holds.',
      'May your table be full|of stories worth retelling.',
      'Collect the small joys.|Let them add up.',
      'May you have time to enjoy|what you worked so hard for.',
      'Keep a little extra space|for unexpected good news.',
    ],
  },
]
export type Theme = (typeof themes)[number]
export type Reading = { theme: Theme; message: string }
const deck: Reading[] = []
export function draw() {
  if (!deck.length)
    for (const theme of themes)
      for (const message of theme.messages) deck.push({ theme, message })
  return deck.splice(Math.floor(Math.random() * deck.length), 1)[0]
}
export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
type C = CanvasRenderingContext2D
export function glow(
  c: C,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha = 1,
) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, color + '00')
  c.save()
  c.globalAlpha *= alpha
  c.fillStyle = g
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
  c.restore()
}
export function star(c: C, x: number, y: number, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.moveTo(x, y - r)
  c.quadraticCurveTo(x, y, x + r * 0.76, y)
  c.quadraticCurveTo(x, y, x, y + r)
  c.quadraticCurveTo(x, y, x - r * 0.76, y)
  c.quadraticCurveTo(x, y, x, y - r)
  c.fill()
}
export function skyArt(c: C, w: number, h: number, theme: Theme, card = false) {
  const rnd = random(2027),
    { name, color, foil } = theme
  const horizon = card ? 0.72 : 0.51
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, w * 0.53, h * horizon, w * 0.5, color, 0.4)
  if (name === 'Growth') {
    for (let i = 0; i < 180; i++) {
      const x = (w * i) / 180,
        y = h * (horizon - 0.21 + Math.sin(i * 0.042) * 0.075)
      const g = c.createLinearGradient(x, y, x, y - h * 0.31)
      g.addColorStop(0, '#51ffbd05')
      g.addColorStop(0.13, '#51ffbd55')
      g.addColorStop(1, '#00e7be00')
      c.fillStyle = g
      c.save()
      c.translate(x, y)
      c.transform(1, 0, -0.23, 1, 0, 0)
      c.translate(-x, -y)
      c.fillRect(x, y - h * 0.32, w / 175, h * 0.32)
      c.restore()
    }
  }
  if (name === 'Peace') {
    const x = 0.675 * w,
      y = h * (horizon - 0.125),
      r = Math.min(w, h) * 0.037
    glow(c, x, y, r * 4, foil, 0.65)
    c.fillStyle = '#f1f6fa'
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
    c.globalCompositeOperation = 'source-over'
    for (let i = 0; i < 60; i++) {
      const a = rnd() * 6.28,
        d = rnd() * r * 0.86
      glow(
        c,
        x + Math.sin(a) * d,
        y + Math.cos(a) * d,
        r * 0.2,
        '#56779b',
        0.26,
      )
    }
  }
  if (name === 'Love' || name === 'Courage')
    glow(c, 0.56 * w, h * horizon, w * 0.25, color, 0.5)
  if (name === 'Discovery') {
    for (let i = 0; i < 1650; i++) {
      const u = rnd(),
        x = w * (0.15 + u * 0.9),
        y = (horizon + 0.01 - u * u * 0.58 + (rnd() + rnd() - 1) * 0.135) * h
      if (i % 14 === 0) glow(c, x, y, w * 0.09, color, 0.09)
      c.fillStyle = i % 3 ? '#fff9' : '#ebacff'
      c.fillRect(x, y, rnd() * 2, 1.6)
    }
  }
  for (let i = 0; i < (name === 'Abundance' ? 460 : 130); i++) {
    const x = rnd() * w,
      y = rnd() * h * horizon,
      r = ((0.5 + rnd() ** 6 * 6) * Math.min(w, h)) / 950
    star(c, x, y, r, foil)
    if (r > 2) glow(c, x, y, r * 3, color, 0.6)
  }
  c.restore()
}
