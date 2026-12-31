// Classic worker: this MediaPipe release loads its local WASM bootstrap via
// importScripts. A module worker would reject that call.
let detector
self.onmessage = async ({ data }) => {
  const { frame, stamp } = data
  try {
    if (!frame) {
      const { FilesetResolver, GestureRecognizer } = await import(
        /* @vite-ignore */ data.bundle
      )
      const files = await FilesetResolver.forVisionTasks('/vision/wasm')
      detector = await GestureRecognizer.createFromOptions(files, data.options)
      self.postMessage({ ready: true })
      return
    }
    const start = performance.now()
    const result = detector.recognizeForVideo(frame, stamp)
    const best = result.gestures[0]?.[0]
    self.postMessage({
      computeMs: performance.now() - start,
      points: result.landmarks[0] ?? [],
      label: best?.categoryName ?? '',
      score: best?.score ?? 0,
      stamp,
    })
  } catch (err) {
    self.postMessage({ error: String(err).slice(0, 600) })
  } finally {
    frame?.close()
  }
}
