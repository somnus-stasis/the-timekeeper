function ease(t: number) {
  const u = Math.max(0, Math.min(1, t))
  return u * u * (3 - 2 * u)
}

// Ambient seconds advance only while the world is running. A firework
// opens a break in the clouds without resetting the weather cycle.
export function weatherAt(seconds: number, released = -Infinity, from = 0) {
  const t = seconds % 48
  const storm = ease((t - 3) / 10) * ease((36 - t) / 12)
  const shower = ease((t - 7) / 7) * ease((29 - t) / 8)
  const age = seconds - released
  const opening = (from + (1 - from) * ease(age / 0.65)) * ease((6 - age) / 4)
  return {
    mist: storm * (1 - 0.85 * opening),
    rain: shower * (1 - opening),
    wind:
      0.44 + 0.32 * Math.sin(seconds * 0.33) + 0.15 * Math.sin(seconds * 0.87),
    opening,
  }
}
