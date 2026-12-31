import { cpus, freemem } from 'node:os'

// Whole-machine counters include the browser as well as background work.
function sample() {
  let total = 0, idle = 0
  for (const { times } of cpus()) {
    idle += times.idle
    for (const time of Object.values(times)) total += time
  }
  return { total, idle, freeMiB: Math.round(freemem() / 1048576) }
}

export function startLoadSample() {
  const before = sample()
  return () => {
    const after = sample()
    const ticks = Math.max(1, after.total - before.total)
    return {
      cpuBusyPercent: Math.round(100 * (1 - (after.idle - before.idle) / ticks)),
      freeMiB: [before.freeMiB, after.freeMiB],
    }
  }
}
