import { detect, type Sketch } from './spells'
self.onmessage = ({ data }: { data: { id: number; sketch: Sketch } }) => {
  self.postMessage({ id: data.id, match: detect(data.sketch) })
}
