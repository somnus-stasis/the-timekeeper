import type { Mode } from './contract'
type Action = 'draw' | 'stop' | 'navigate' | 'pick' | 'charge' | 'burst'
const camera: [Action, string][] = [
  ['draw', 'Point with just your index finger to draw.'],
  ['stop', 'Open your palm to finish the line.'],
  ['navigate', 'Hold a V still in the sky to open the palette.'],
  ['pick', 'Choose a colour or brush, then open your palm.'],
  ['charge', 'Make a fist to charge a firework.'],
  ['burst', 'Open your palm to launch it.'],
]
const pointer: [Action, string][] = [
  ['draw', 'Drag across the sky to draw.'],
  ['pick', 'Choose a colour or brush below.'],
  ['charge', 'Hold the fireworks button.'],
  ['burst', 'Let go to launch a firework.'],
]
export class Guide {
  private steps = pointer
  private index = -1
  private finishedUntil = 0
  get active() {
    return (
      this.index >= 0 &&
      (this.index < this.steps.length || performance.now() < this.finishedUntil)
    )
  }
  get text() {
    if (!this.active) return ''
    if (this.index === this.steps.length)
      return 'You’re ready. The sky is yours.'
    return (
      this.index +
      1 +
      ' / ' +
      this.steps.length +
      '   ' +
      this.steps[this.index][1]
    )
  }
  toggle(mode: Mode) {
    const closing = this.active
    this.steps = mode === 'pointer' ? pointer : camera
    this.index = closing ? -1 : 0
  }
  close() {
    this.index = -1
  }
  event(action: Action) {
    if (!this.active || this.steps[this.index]?.[0] !== action) return
    this.index++
    // Repeated palm samples after a burst should leave time to read the final tip.
    if (this.index === this.steps.length)
      this.finishedUntil = performance.now() + 3000
  }
}
