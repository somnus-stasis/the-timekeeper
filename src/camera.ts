import type { GestureRecognizer } from '@mediapipe/tasks-vision'
import type { Pose } from './time'

export class Camera {
  private video = document.createElement('video')
  private stream?: MediaStream
  private detector?: GestureRecognizer
  private generation = 0
  private timer = 0
  private last = -1
  private lastHand = 0
  active = false
  pending = false
  tracked = false
  stop() {
    this.generation++
    window.clearTimeout(this.timer)
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = undefined
    this.video.srcObject = null
    this.detector?.close()
    this.detector = undefined
    this.active = this.pending = this.tracked = false
    this.last = -1
  }
  async start(
    report: (pose: Pose, x: number, t: number) => void,
    fail: (why: string) => void,
  ) {
    this.stop()
    this.pending = true
    const id = this.generation
    const current = () => id === this.generation
    const error = (message: string) => {
      if (current()) {
        this.stop()
        fail(message)
      }
    }
    if (!navigator.mediaDevices?.getUserMedia)
      return error('Camera needs HTTPS or localhost.')
    const timeout = setTimeout(() => error('Camera took too long.'), 22000)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: 480 },
          height: { ideal: 360 },
          facingMode: 'user',
          frameRate: { ideal: 24 },
        },
      })
      if (!current()) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      this.stream = stream
      stream.getVideoTracks()[0].onended = () => error('Camera disconnected.')
      const video = this.video
      video.muted = video.playsInline = true
      video.srcObject = stream
      await video.play()
      const { GestureRecognizer, FilesetResolver } =
        await import('@mediapipe/tasks-vision')
      if (!current()) return
      const vision = await FilesetResolver.forVisionTasks('/vision/wasm')
      if (!current()) return
      const detector = await GestureRecognizer.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: '/vision/gesture_recognizer.task',
          delegate: 'CPU',
        },
        // Re-detect on each sampled frame. A fast fist-to-palm change can
        // escape the previous frame's crop and look like a missing hand.
        runningMode: 'IMAGE',
        numHands: 1,
      })
      if (!current()) {
        detector.close()
        return
      }
      this.detector = detector
      this.pending = false
      this.active = true
      this.lastHand = performance.now()
      const scan = () => {
        if (!current()) return
        const now = performance.now()
        try {
          if (video.readyState >= 2 && this.last !== video.currentTime) {
            this.last = video.currentTime
            const result = detector.recognize(video)
            const best = result.gestures[0]?.[0]
            const points = result.landmarks[0]
            this.tracked = !!points
            if (points) this.lastHand = now
            // Require both the palm label and four extended fingers for
            // borderline scores. Stable timing is checked by World.sample.
            const distance = (i: number) =>
              Math.hypot(points[i].x - points[0].x, points[i].y - points[0].y)
            const open =
              points &&
              best?.categoryName === 'Open_Palm' &&
              best.score >= 0.5 &&
              (best.score >= 0.68 ||
                [8, 12, 16, 20].every(
                  (tip) => distance(tip) > distance(tip - 2) * 1.13,
                ))
            const pose: Pose = !points
              ? 'none'
              : open
                ? 'open'
                : best?.categoryName === 'Closed_Fist' && best.score >= 0.62
                  ? 'fist'
                  : 'changing'
            report(pose, points ? 1 - points[9].x : 0.5, now)
          }
          if (now - this.lastHand > 7500) return error('Hand tracking lost.')
          if (current()) this.timer = window.setTimeout(scan, 68)
        } catch {
          error('Tracking unavailable.')
        }
      }
      scan()
    } catch (e) {
      error(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Camera access declined.'
          : 'Camera unavailable.',
      )
    } finally {
      clearTimeout(timeout)
    }
  }
}
