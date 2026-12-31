import type { Group } from 'three'

export type Point = { x: number; y: number } // normalized viewport, top left = (0,0)
export type Ink = 'gold' | 'rose' | 'violet' | 'blue' | 'mint' | 'silver' | 'prism'
export type Brush = 'stardust' | 'aurora' | 'nebula' | 'constellation'
export type Mode = 'pointer' | 'starting' | 'camera'
export type Pose = 'point' | 'navigate' | 'open' | 'fist' | 'idle'
export interface Controls {
  camera: () => void // toggle camera
  sound: () => void // toggle sound
  undo: () => void
  clear: () => void
  ink: (ink: Ink) => void
  brush: (brush: Brush) => void
  guide: () => void
  charge: (active: boolean) => void // hold / release on-screen star button
  cancelCharge: () => void // e.g. pointercancel
}
export interface Status {
  mode: Mode
  pose: Pose
  ink: Ink
  brush: Brush
  muted: boolean
  canUndo: boolean
  message: string // exact one-line English guidance provided by coordinator
  guide: string
}
export interface Hud {
  update(state: Status): void
  // Raw unmirrored normalized MediaPipe points, or empty list when missing.
  // Only called while camera is active. Video is detached, owned by coordinator.
  preview(video: HTMLVideoElement, points: Point[]): void
}
// Lighting reads the same projected path as the drawing layer, including
// refits after rotation, eviction of old strokes and undo.
export interface LitStroke {
  readonly samples: readonly Point[]
  readonly fitted?: readonly Point[]
  readonly ink: Ink
  readonly seed: number
}
export interface Paint {
  group: Group
  readonly strokes: readonly LitStroke[]
  resize(width: number, height: number): void
  begin(p: Point, ink: Ink, brush?: Brush): void
  move(p: Point): void
  end(): void
  undo(): void
  clear(): void
  burst(p: Point, ink: Ink): void
  frame(dt: number, cursor: Point | null, charge: number, ink: Ink): void
  dispose(): void
}
