import type {
  GestureRecognizer,
  GestureRecognizerOptions,
} from '@mediapipe/tasks-vision'
import bundle from '../../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs?url'
import type { Point, Pose } from './contract'
import { poseOf } from './gesture'

export class Camera {
  readonly video = document.createElement('video')
  private stream?: MediaStream
  private model?: GestureRecognizer
  private token = 0
  private worker?: Worker
  private callback = 0
  private raf = 0
  private watchdog = 0
  private timeout = 0
  stop() {
    ++this.token
    clearInterval(this.watchdog)
    this.video.cancelVideoFrameCallback?.(this.callback)
    cancelAnimationFrame(this.raf)
    this.worker?.terminate()
    this.worker = undefined
    clearTimeout(this.timeout)
    this.stream?.getTracks().forEach((track) => track.stop())
    this.video.srcObject = null
    this.stream = undefined
    this.model?.close()
    this.model = undefined
  }
  async start(
    report: (pose: Pose, points: Point[], now: number) => void,
    fail: (reason: string) => void,
  ) {
    this.stop()
    const token = this.token
    const current = () => token === this.token
    const error = (message: string) => {
      if (current()) {
        this.stop()
        fail(message)
      }
    }
    if (!navigator.mediaDevices?.getUserMedia)
      return error('Camera needs HTTPS or localhost.')
    this.timeout = window.setTimeout(() => error('Camera timed out.'), 25000)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 384 },
          height: { ideal: 288 },
          facingMode: 'user',
          frameRate: { ideal: 30, max: 30 },
        },
        audio: false,
      })
      if (!current()) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      this.stream = stream
      stream.getVideoTracks()[0].onended = () => error('Camera disconnected.')
      const v = this.video
      v.playsInline = v.muted = true
      v.srcObject = stream
      await v.play()
      if (!current()) return
      const options: GestureRecognizerOptions = {
        baseOptions: {
          modelAssetPath: '/vision/gesture_recognizer.task',
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
      }
      let last = -1,
        seen = performance.now(),
        busy = false,
        fallback = false
      let pendingAt = 0,
        newerFrame = false
      const captureWidth = Math.min(v.videoWidth, 352)
      const captureHeight = Math.round(
        (captureWidth * v.videoHeight) / v.videoWidth,
      )
      const deliver = (
        p: Point[],
        label: string,
        score: number,
        stamp: number,
      ) => {
        if (!current()) return
        busy = false
        const arrived = performance.now()
        // Expire gestures from the time the last result was delivered. A
        // slow inference must not consume the next pose's whole dwell time.
        if (arrived - stamp < 400) {
          if (p.length) seen = arrived
          report(poseOf(p, label, score), p, arrived)
        }
        if (newerFrame && current()) void capture()
      }
      const schedule = () => {
        if (typeof v.requestVideoFrameCallback === 'function')
          this.callback = v.requestVideoFrameCallback(scan)
        else this.raf = requestAnimationFrame(scan)
      }
      const scan = () => {
        if (!current()) return
        schedule()
        if (v.readyState < 2 || v.currentTime === last) return
        if (busy) {
          newerFrame = true
          return
        }
        void capture()
      }
      const capture = async () => {
        // Drop frames during inference. Never queue snapshots of an old pose.
        newerFrame = false
        if (busy || v.readyState < 2 || v.currentTime === last) return
        last = v.currentTime
        const now = performance.now()
        busy = true
        pendingAt = now
        const worker = this.worker
        try {
          if (worker) {
            const frame = await createImageBitmap(v, {
              resizeWidth: captureWidth,
              resizeHeight: captureHeight,
              resizeQuality: 'low',
            })
            if (!current() || worker !== this.worker) {
              frame.close()
              return
            }
            try {
              worker.postMessage({ frame, stamp: now }, [frame])
            } catch (e) {
              frame.close()
              throw e
            }
          } else if (this.model) {
            const r = this.model.recognizeForVideo(v, now)
            const best = r.gestures[0]?.[0]
            deliver(
              r.landmarks[0] ?? [],
              best?.categoryName ?? '',
              best?.score ?? 0,
              now,
            )
          }
        } catch {
          if (worker) void useMain()
          else error('Tracking unavailable.')
        }
      }
      const ready = () => {
        clearTimeout(this.timeout)
        seen = performance.now()
        busy = false
        this.watchdog = window.setInterval(() => {
          if (performance.now() - seen > 30000)
            error('Camera paused after inactivity.')
          else if (busy && performance.now() - pendingAt > 3000) void useMain()
        }, 500)
        void scan()
      }
      const useMain = async () => {
        if (!current() || fallback) return
        fallback = true
        newerFrame = false
        this.worker?.terminate()
        this.worker = undefined
        v.cancelVideoFrameCallback?.(this.callback)
        cancelAnimationFrame(this.raf)
        clearInterval(this.watchdog)
        clearTimeout(this.timeout)
        this.timeout = window.setTimeout(
          () => error('Tracking timed out.'),
          15000,
        )
        try {
          // Reuse the same local file if the worker fails after fetching it.
          const { GestureRecognizer, FilesetResolver }: typeof import('@mediapipe/tasks-vision') =
            await import(/* @vite-ignore */ new URL(bundle, location.href).href)
          const files = await FilesetResolver.forVisionTasks('/vision/wasm')
          if (!current()) return
          const detector = await GestureRecognizer.createFromOptions(
            files,
            options,
          )
          if (!current()) {
            detector.close()
            return
          }
          this.model = detector
          ready()
        } catch {
          error('Tracking unavailable.')
        }
      }
      if (
        !window.Worker ||
        !window.OffscreenCanvas ||
        !window.createImageBitmap
      )
        return useMain()
      try {
        const worker = (this.worker = new Worker(
          new URL('./tracker.worker.js', import.meta.url),
        ))
        worker.onerror = (e) => {
          e.preventDefault()
          void useMain()
        }
        worker.onmessage = ({ data }) => {
          if (!current() || worker !== this.worker) return
          if (data.error) {
            console.warn('Camera worker fallback', data.error)
            void useMain()
          } else if (data.ready) ready()
          else deliver(data.points, data.label, data.score, data.stamp)
        }
        worker.postMessage({
          bundle: new URL(bundle, location.href).href,
          options,
        })
      } catch {
        void useMain()
      }
    } catch (e) {
      error(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Camera declined.'
          : 'Camera unavailable.',
      )
    }
  }
}
