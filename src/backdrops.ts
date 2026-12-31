// All four paintings use the same projected rail and road. A missing
// phase may borrow a nearby painting, never another failed URL.
const plates = Array.from(
  document.querySelectorAll<HTMLImageElement>('#city img'),
)
const sources = new Map(plates.map((img) => [img.id, img.src]))
const alternatives: Record<string, string[]> = {
  dawn: ['night', 'dusk', 'day'],
  day: ['dawn', 'dusk', 'night'],
  dusk: ['dawn', 'night', 'day'],
  night: ['dawn', 'dusk', 'day'],
}
const failed = new Set<string>()
function recover(img: HTMLImageElement) {
  if (!img.complete || img.naturalWidth) return
  failed.add(img.src)
  const src = alternatives[img.id]
    .map((id) => sources.get(id))
    .find((url) => url && !failed.has(url))
  if (src) img.src = src
  else img.hidden = true
}
export function watchBackdrops() {
  for (const img of plates) {
    img.addEventListener('error', () => recover(img))
    if (img.complete && !img.naturalWidth) recover(img)
  }
}
export function readyBackdrop(id: string) {
  const ready = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0
  return plates.find((img) => img.id === id && ready(img)) ?? plates.find(ready)
}
