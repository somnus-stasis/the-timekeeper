import type { Phase } from './ending'

// Procedural Foley and the project's original local piano recording.
export class Sound {
  muted = false
  private ctx?: AudioContext
  private output?: GainNode
  private buffer?: AudioBuffer
  private last = -1
  private pending = false
  private track?: Promise<AudioBuffer | null>
  private piano?: Promise<AudioBuffer | null>
  private holding = false
  private pianoOffset = 0
  private pianoStart = 0
  private score?: { source: AudioBufferSourceNode; gain: GainNode }
  private cueId = 0
  private scene: Phase = 'paint'
  private second = -1
  private sceneAge = 0

  prepare() {
    const ctx = this.ctx
    if (!ctx || this.muted) return
    this.track ??= fetch('/last-day.mp3')
      .then((response) => response.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .catch(() => null)
  }
  private fade() {
    this.cueId++
    if (!this.score || !this.ctx) return
    const { source, gain } = this.score
    const now = this.ctx.currentTime
    if (source.loop && source.buffer)
      this.pianoOffset = (now - this.pianoStart) % source.buffer.duration
    gain.gain.cancelScheduledValues(now)
    gain.gain.setTargetAtTime(0, now, 0.065)
    source.stop(now + 0.45)
    this.score = undefined
  }
  hold(active: boolean) {
    this.holding = active
    if (this.ctx && this.score?.source.loop)
      this.score.gain.gain.setTargetAtTime(
        active ? 0.045 : 0.34,
        this.ctx.currentTime,
        active ? 0.12 : 0.38,
      )
  }
  private music() {
    this.fade()
    const ctx = this.ctx,
      output = this.output
    if (!ctx || !output || this.muted || this.scene === 'wish') return
    const id = this.cueId
    if (this.scene === 'paint') {
      this.piano ??= fetch(new URL('./quiet-hours.wav', import.meta.url))
        .then((response) => response.arrayBuffer())
        .then((data) => ctx.decodeAudioData(data))
        .catch(() => null)
      void this.piano.then((buffer) => {
        if (!buffer || id !== this.cueId) return
        const source = ctx.createBufferSource()
        const gain = ctx.createGain()
        source.buffer = buffer
        source.loop = true
        gain.gain.value = 0
        source.connect(gain).connect(output)
        this.score = { source, gain }
        this.hold(this.holding)
        const now = ctx.currentTime
        this.pianoStart = now - this.pianoOffset
        source.start(now, this.pianoOffset)
      })
      return
    }
    this.prepare()
    void this.track?.then((buffer) => {
      if (!buffer || id !== this.cueId) return
      const age = this.sceneAge
      const opening = this.scene === 'countdown'
      // The second swell on the local recording starts around 15 seconds.
      const offset = (opening ? 0 : 14.25) + age
      const remaining = Math.min(
        buffer.duration - offset,
        (opening ? 9 : 16) - age,
      )
      if (remaining < 0.15) return
      const source = ctx.createBufferSource(),
        gain = ctx.createGain()
      source.buffer = buffer
      const now = ctx.currentTime
      gain.gain.setValueAtTime(0, now)
      gain.gain.linearRampToValueAtTime(
        opening ? 0.68 : 1.25,
        now + Math.min(remaining * 0.25, 0.28),
      )
      gain.gain.setValueAtTime(
        opening ? 0.68 : 1.25,
        now + remaining - Math.min(remaining * 0.5, opening ? 1.1 : 3),
      )
      gain.gain.linearRampToValueAtTime(0, now + remaining)
      source.connect(gain).connect(output)
      source.start(now, offset, remaining)
      this.score = { source, gain }
    })
  }
  private chime(bell: boolean) {
    const ctx = this.ctx
    if (!ctx || !this.output || this.muted) return
    const now = ctx.currentTime
    const partials = bell
      ? [
          [523, 0.26, 3.4],
          [1046, 0.14, 2.1],
          [1414, 0.066, 2.4],
          [2110, 0.034, 1.6],
        ]
      : [
          [1260, 0.18, 0.055],
          [2270, 0.1, 0.04],
        ]
    for (const [hz, level, length] of partials) {
      const osc = ctx.createOscillator(),
        gain = ctx.createGain()
      osc.frequency.value = hz
      gain.gain.setValueAtTime(0, now)
      gain.gain.linearRampToValueAtTime(level, now + 0.005)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + length)
      osc.connect(gain).connect(this.output)
      osc.start(now)
      osc.stop(now + length + 0.01)
    }
  }
  ending(phase: Phase, age: number, second: number) {
    this.sceneAge = age
    const changed = this.scene !== phase
    if (changed) {
      this.scene = phase
      this.music()
      if (phase === 'release') {
        this.chime(true)
        this.play('burst')
      }
    }
    if (
      (phase === 'countdown' || phase === 'wish') &&
      (changed || second !== this.second)
    )
      this.chime(false)
    this.second = second
  }
  pause() {
    if (this.ctx) void this.ctx.suspend().catch(() => {})
  }
  // Starting the audio device can block for several frames. Give the first
  // dot a chance to paint before doing that work on a fresh page.
  startInk() {
    if (this.muted || this.pending) return
    if (this.ctx) return this.resume()
    this.pending = true
    requestAnimationFrame(() =>
      setTimeout(() => {
        this.pending = false
        if (this.ctx || document.hidden) return
        if (this.unlock()?.state === 'running') this.play('ink')
      }, 0),
    )
  }
  resume() {
    if (!this.muted && this.ctx?.state === 'suspended')
      void this.ctx.resume().catch(() => {})
  }
  unlock() {
    if (this.muted || !window.AudioContext) return
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext())
      const gain = (this.output = ctx.createGain())
      gain.gain.value = 0.45
      gain.connect(ctx.destination)
      this.buffer = ctx.createBuffer(1, ctx.sampleRate * 1.4, ctx.sampleRate)
      const data = this.buffer.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      this.music()
    }
    this.resume()
    return this.ctx
  }
  toggle() {
    this.muted = !this.muted
    if (this.ctx) {
      this.resume()
      this.music()
    } else this.unlock()
    if (this.output && this.ctx)
      this.output.gain.setTargetAtTime(
        this.muted ? 0 : 0.45,
        this.ctx.currentTime,
        0.012,
      )
  }
  play(kind: 'ink' | 'charge' | 'burst' | 'select') {
    if (this.muted || !this.ctx || !this.output || !this.buffer) return
    const c = this.ctx,
      t = c.currentTime
    if (kind === 'ink' && t - this.last < 0.075) return
    this.last = t
    const wave = (
      from: number,
      to: number,
      duration: number,
      volume: number,
      attack: number,
    ) => {
      const source = c.createBufferSource(),
        filter = c.createBiquadFilter(),
        gain = c.createGain()
      source.buffer = this.buffer!
      filter.type = 'bandpass'
      filter.Q.value = kind === 'ink' ? 9 : 1.3
      filter.frequency.setValueAtTime(from, t)
      filter.frequency.exponentialRampToValueAtTime(to, t + duration)
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(volume, t + attack)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
      source.connect(filter).connect(gain).connect(this.output!)
      source.start(t)
      source.stop(t + duration)
    }
    if (kind === 'ink')
      wave(1800 + Math.random() * 1200, 4200, 0.24, 0.08, 0.033)
    if (kind === 'charge') wave(230, 2200, 0.82, 0.22, 0.49)
    if (kind === 'select') wave(1350, 4100, 0.16, 0.28, 0.009)
    if (kind === 'burst') {
      wave(230, 50, 1.32, 1.35, 0.015)
      wave(6200, 860, 1.24, 0.23, 0.05)
    }
  }
}
