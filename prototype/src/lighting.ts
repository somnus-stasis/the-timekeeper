import {
  CanvasTexture,
  DataTexture,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
} from 'three'
import { cityFragment } from './city-shader'
import { shellsEndAt } from './fireworks'
import { LightField, columns, type SkyLight } from './light-field'
import type { Ink, LitStroke, Point } from './contract'
import type { createNight } from './night'

function data(bytes: Uint8Array, width: number, height: number) {
  const t = new DataTexture(bytes, width, height)
  t.minFilter = t.magFilter = LinearFilter
  t.flipY = t.premultiplyAlpha = false
  t.needsUpdate = true
  return t
}

export function createLighting(
  strokes: readonly LitStroke[],
  night: ReturnType<typeof createNight>,
  reduced: boolean,
) {
  const { bounds: plate, artwork, street } = night
  // Both masks have their origin at the top of the artwork. Share the existing
  // street canvas directly with WebGL and only refresh it after a redraw.
  const occluders = new CanvasTexture(street)
  occluders.minFilter = occluders.magFilter = LinearFilter
  occluders.generateMipmaps = occluders.flipY = false
  // Only alpha is sampled. Keep the canvas in its premultiplied format.
  occluders.premultiplyAlpha = true
  let streetRevision = -1
  let streetWidth = street.width
  let streetHeight = street.height
  const rain = { value: 0 }
  const field = new LightField()
  const surface = data(new Uint8Array(4), 1, 1)
  let ready = false
  let disposed = false
  let worker: Worker | undefined
  function stopWorker() {
    const active = worker
    worker = undefined
    if (!active) return
    active.onmessage = null
    active.onerror = null
    active.onmessageerror = null
    active.terminate()
  }
  async function prepareMask() {
    let bitmap: ImageBitmap | null = null
    try {
      if (typeof createImageBitmap === 'function') {
        await artwork.decode()
        if (disposed || !worker) return
        bitmap = await createImageBitmap(artwork)
      }
    } catch {
      // A null plate keeps the geometric mask generation inside the worker.
    }
    if (disposed || !worker) {
      bitmap?.close()
      return
    }
    try {
      worker.postMessage(bitmap, bitmap ? [bitmap] : [])
    } catch {
      bitmap?.close()
      stopWorker()
    }
  }
  try {
    worker = new Worker(new URL('./city-mask.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.onmessage = ({ data }) => {
      if (disposed || !worker) return
      surface.image = {
        data: data.pixels,
        width: data.width,
        height: data.height,
      }
      surface.needsUpdate = true
      ready = true
      stopWorker()
    }
    worker.onerror = (event) => {
      event.preventDefault()
      stopWorker()
    }
    worker.onmessageerror = stopWorker
    void prepareMask()
  } catch {
    // City relighting is optional; painting never waits for a main-thread mask.
    stopWorker()
  }
  const light = data(field.pixels, columns, 2)
  const size = new Vector2()
  const time = { value: 0 },
    lite = { value: 0 }
  const material = new ShaderMaterial({
    uniforms: {
      uLight: { value: light },
      uSurface: { value: surface },
      uStreet: { value: occluders },
      uRain: rain,
      uViewport: { value: size },
      uTime: time,
      uLite: lite,
    },
    vertexShader: `
      uniform vec2 uViewport;
      varying vec2 vPlate;
      varying vec2 vScreen;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.0);
        vPlate=vec2(uv.x,1.0-uv.y);
        vScreen=vec2(world.x/uViewport.x,1.0-world.y/uViewport.y);
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: cityFragment,
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
  })
  const mesh = new Mesh(new PlaneGeometry(), material)
  mesh.renderOrder = -1
  mesh.visible = false
  mesh.frustumCulled = false
  let elapsed = 0,
    age = 0,
    dirty = true,
    hasPrism = false,
    wasReleasing = false,
    wasActive = false
  let flash = 0,
    burstX = 0.5,
    burstInk: Ink = 'gold'
  return {
    mesh,
    get revision() {
      return mesh.visible ? light.version : 0
    },
    sample(plateX: number) {
      if (!mesh.visible || !size.x) return null
      const x = (plate.left + plate.width * (plateX / 1672)) / size.x
      if (x < 0 || x >= 1) return null
      const i = Math.floor(x * columns) * 4
      const rgb = field.pixels
      if (!(rgb[i] || rgb[i + 1] || rgb[i + 2])) return null
      return `rgb(${rgb[i]},${rgb[i + 1]},${rgb[i + 2]})`
    },
    resize(w: number, h: number) {
      size.set(w, h)
      if (street.width !== streetWidth || street.height !== streetHeight) {
        occluders.dispose()
        streetWidth = street.width
        streetHeight = street.height
        streetRevision = -1
      }
      dirty = true
    },
    changed() {
      dirty = true
    },
    burst(p: Point, ink: Ink) {
      flash = reduced ? 0.28 : 1
      burstX = p.x
      burstInk = ink
      dirty = true
    },
    clear() {
      flash = 0
      dirty = true
    },
    frame(
      dt: number,
      cursor: Point | null,
      ink: Ink,
      drawing: boolean,
      charge: number,
      low: boolean,
      lights: readonly SkyLight[],
      releaseAge?: number,
    ) {
      elapsed += dt
      age += dt
      if (flash > 0) flash = flash < 0.01 ? 0 : flash * Math.exp(-dt * 3.6)
      const releasing =
        releaseAge !== undefined && releaseAge >= 0 && releaseAge < shellsEndAt
      // Refresh on cancellation even if another source keeps the mesh active.
      if (releasing !== wasReleasing) dirty = true
      wasReleasing = releasing
      const active = drawing || charge > 0 || flash > 0 || releasing
      mesh.visible = ready && (!!strokes.length || active)
      if (!mesh.visible) return
      rain.value = night.rain
      if (streetRevision !== night.streetRevision) {
        streetRevision = night.streetRevision
        occluders.needsUpdate = true
      }
      // Same transform as the HTML artwork; no layout reads in the render loop.
      mesh.position.set(
        plate.left + plate.width / 2,
        size.y - plate.top - plate.height / 2,
        0,
      )
      mesh.scale.set(plate.width, plate.height, 1)
      lite.value = low ? 1 : 0
      if (!reduced && !charge) time.value += dt
      if (!dirty && !active && !wasActive && !hasPrism) return
      if (!dirty && active === wasActive && age < 1 / (low ? 15 : 30)) return
      if (dirty) hasPrism = strokes.some((s) => s.ink === 'prism')
      field.update(
        strokes,
        size.x,
        size.y,
        elapsed * (reduced ? 0.035 : 0.16),
        cursor,
        ink,
        drawing ? 1 : charge,
        burstX,
        burstInk,
        flash,
        lights,
        releasing ? releaseAge : undefined,
        reduced,
      )
      light.needsUpdate = true
      dirty = false
      wasActive = active
      age = 0
    },
    dispose() {
      if (disposed) return
      disposed = true
      stopWorker()
      ready = mesh.visible = false
      surface.dispose()
      occluders.dispose()
      light.dispose()
      material.dispose()
      mesh.geometry.dispose()
    },
  }
}
