export class Score {
  private ctx?: AudioContext
  private master?: GainNode
  private music = new Audio('/last-day.mp3')
  muted = false
  constructor() {
    this.music.loop = true
    this.music.volume = 0.43
  }
  begin() {
    try {
      this.ctx ??= new AudioContext()
      if (!this.master) {
        this.master = this.ctx.createGain()
        this.master.connect(this.ctx.destination)
      }
      this.master.gain.value = this.muted ? 0 : 1
      void this.ctx.resume().catch(() => {})
    } catch {
      /* The silent experience is complete. */
    }
    this.play(true)
  }
  play(on: boolean) {
    if (on && !this.muted && !document.hidden)
      void this.music.play().catch(() => {})
    else this.music.pause()
  }
  mute(silent: boolean) {
    this.muted = !this.muted
    if (this.master) this.master.gain.value = this.muted ? 0 : 1
    this.play(!silent)
  }
  tick(release = false) {
    const c = this.ctx
    if (!c || this.muted || !this.master) return
    // A short clock escapement or one resonant bronze bell.
    for (const [hz, level, length] of release
      ? [
          [523, 0.12, 4],
          [1046, 0.065, 3],
          [1414, 0.03, 2.5],
          [2110, 0.018, 1.6],
        ]
      : [
          [1260, 0.1, 0.055],
          [2270, 0.065, 0.04],
        ]) {
      const osc = c.createOscillator(),
        gain = c.createGain(),
        now = c.currentTime
      osc.frequency.value = hz
      gain.gain.setValueAtTime(0, now)
      gain.gain.linearRampToValueAtTime(level, now + 0.005)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + length)
      osc.connect(gain).connect(this.master)
      osc.start(now)
      osc.stop(now + length + 0.01)
    }
  }
}
