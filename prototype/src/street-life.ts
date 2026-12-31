interface PalmSpec {
  readonly cx: number;
  readonly cy: number;
  readonly sway: number;
  readonly phase: number;
  readonly warmSide: -1 | 1;
  readonly fronds: readonly (readonly [angle: number, length: number, droop: number, width: number])[];
}

interface BirdSpec {
  readonly dx: number;
  readonly dy: number;
  readonly span: number;
  readonly freq: number;
  readonly phase: number;
}

interface FlockSpec {
  readonly startSec: number;
  readonly duration: number;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly driftAmp: number;
  readonly birds: readonly BirdSpec[];
}

interface WalkerSpec {
  readonly dir: -1 | 1;
  readonly period: number;
  readonly phase: number;
  readonly scale: number;
  readonly laneOffset: number;
  readonly strideRate: number;
}

const CROP_TOP = 316;
const PLATE_W = 1672;
const PLATE_H = 941;
const BIRD_CYCLE_SEC = 42;

const PALMS: readonly PalmSpec[] = [
  // Far-left foreground palm catching warm Art-Deco facade glow
  {
    cx: 36,
    cy: 578,
    sway: 0.055,
    phase: 0.3,
    warmSide: 1,
    fronds: [
      [-1.12, 74, 18, 2.2],
      [-0.52, 88, 22, 2.5],
      [-0.06, 92, 26, 2.6],
      [0.38, 82, 24, 2.3],
      [0.82, 68, 20, 2.0],
    ],
  },
  // Left foreground palm beside elevated viaduct
  {
    cx: 190,
    cy: 626,
    sway: 0.06,
    phase: 1.5,
    warmSide: 1,
    fronds: [
      [-2.52, 66, 19, 2.1],
      [-1.92, 76, 18, 2.2],
      [-1.08, 78, 20, 2.3],
      [-0.42, 80, 23, 2.3],
      [0.18, 68, 21, 2.0],
    ],
  },
  // Mid-left palm peeking above the rail curve
  {
    cx: 406,
    cy: 636,
    sway: 0.052,
    phase: 2.8,
    warmSide: 1,
    fronds: [
      [-2.42, 48, 13, 1.7],
      [-1.74, 54, 13, 1.8],
      [-0.92, 58, 15, 1.8],
      [-0.26, 52, 16, 1.7],
    ],
  },
  // Center-left median palm 1 beside wet boulevard
  {
    cx: 872,
    cy: 694,
    sway: 0.05,
    phase: 4.1,
    warmSide: 1,
    fronds: [
      [-2.62, 46, 14, 1.6],
      [-1.88, 54, 13, 1.7],
      [-0.84, 56, 15, 1.8],
      [-0.18, 48, 15, 1.6],
    ],
  },
  // Center-left median palm 2 closer along boulevard edge
  {
    cx: 930,
    cy: 742,
    sway: 0.058,
    phase: 5.0,
    warmSide: 1,
    fronds: [
      [-2.54, 52, 16, 1.8],
      [-1.68, 60, 15, 1.9],
      [-0.72, 62, 18, 1.9],
      [-0.12, 54, 17, 1.7],
    ],
  },
  // Right boulevard mid-ground palm
  {
    cx: 1368,
    cy: 692,
    sway: 0.052,
    phase: 0.9,
    warmSide: -1,
    fronds: [
      [-2.48, 52, 15, 1.8],
      [-1.78, 58, 14, 1.9],
      [-0.94, 56, 15, 1.8],
      [-0.22, 48, 15, 1.6],
    ],
  },
  // Right foreground palm lit by boulevard lamp
  {
    cx: 1524,
    cy: 712,
    sway: 0.062,
    phase: 2.2,
    warmSide: -1,
    fronds: [
      [-2.6, 64, 18, 2.2],
      [-1.9, 68, 17, 2.2],
      [-1.08, 66, 18, 2.1],
      [-0.36, 60, 18, 2.0],
      [0.14, 54, 17, 1.8],
    ],
  },
];

// Both flocks stay strictly in the low sky (y=340..465) and >100px clear of the Monas flame (x834, y446..482).
const FLOCKS: readonly FlockSpec[] = [
  {
    startSec: 4,
    duration: 12,
    x0: 690,
    y0: 438,
    x1: 295,
    y1: 358,
    driftAmp: 7,
    birds: [
      { dx: 0, dy: 0, span: 12.0, freq: 2.45, phase: 0.0 },
      { dx: 18, dy: -11, span: 11.0, freq: 2.62, phase: 1.2 },
      { dx: 34, dy: 7, span: 10.2, freq: 2.35, phase: 2.5 },
      { dx: -20, dy: 12, span: 10.6, freq: 2.75, phase: 3.7 },
      { dx: 48, dy: -4, span: 9.4, freq: 2.52, phase: 4.9 },
    ],
  },
  {
    startSec: 24,
    duration: 12,
    x0: 972,
    y0: 444,
    x1: 1365,
    y1: 362,
    driftAmp: 6.5,
    birds: [
      { dx: 0, dy: 0, span: 11.6, freq: 2.4, phase: 0.7 },
      { dx: -22, dy: -10, span: 10.8, freq: 2.68, phase: 2.1 },
      { dx: -36, dy: 9, span: 9.8, freq: 2.55, phase: 3.4 },
      { dx: 19, dy: 11, span: 10.2, freq: 2.3, phase: 4.8 },
    ],
  },
];

// Boulevard streetlamp x-anchors and trunk/foliage occlusion pockets along the right sidewalk.
const LAMPS_X: readonly number[] = [1085, 1196, 1514];
const TRUNK_GAPS: readonly (readonly [x: number, halfW: number])[] = [
  [1158, 20],
  [1288, 22],
  [1396, 24],
  [1516, 22],
];

const WALKERS: readonly WalkerSpec[] = [
  { dir: 1, period: 50, phase: 0.09, scale: 1.0, laneOffset: -1.5, strideRate: 1.7 },
  { dir: -1, period: 56, phase: 0.36, scale: 0.94, laneOffset: -3.2, strideRate: 1.62 },
  // Subtle evening pair strolling together
  { dir: 1, period: 64, phase: 0.61, scale: 1.03, laneOffset: -1.8, strideRate: 1.54 },
  { dir: 1, period: 64, phase: 0.632, scale: 0.93, laneOffset: -4.0, strideRate: 1.6 },
  { dir: -1, period: 58, phase: 0.85, scale: 0.97, laneOffset: -2.4, strideRate: 1.68 },
];

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function posMod(a: number, m: number): number {
  return ((a % m) + m) % m;
}

function sidewalkY(x: number): number {
  return 635 + (x - 835) * 0.26;
}

function drawPalmFronds(c: CanvasRenderingContext2D, seconds: number): void {
  c.lineCap = 'round';
  c.lineJoin = 'round';

  for (let i = 0; i < PALMS.length; i++) {
    const p = PALMS[i];
    // Slow tropical breeze wave traveling gently across the scene
    const gust = 0.68 + 0.32 * Math.sin(seconds * 0.24 - p.cx * 0.0022 + p.phase);

    for (let j = 0; j < p.fronds.length; j++) {
      const [baseAngle, len, droop, width] = p.fronds[j];
      const fPhase = p.phase + j * 1.17;
      const sway =
        (Math.sin(seconds * 0.92 + fPhase) * 0.66 +
          Math.sin(seconds * 1.88 + fPhase * 1.7) * 0.34) *
        p.sway *
        gust;

      const angle = baseAngle + sway;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const perpX = -sin;
      const perpY = cos;

      // Start slightly out from crown center so static palm core stays untouched
      const sx = p.cx + cos * (len * 0.26);
      const sy = p.cy + sin * (len * 0.26);
      const mx = p.cx + cos * (len * 0.62) + perpX * (sway * len * 0.16);
      const my = p.cy + sin * (len * 0.62) + droop * 0.34;
      const ex = p.cx + cos * len + perpX * (sway * len * 0.42);
      const ey = p.cy + sin * len + droop;

      // Soft dark tropical frond arch
      c.strokeStyle = 'rgba(20, 34, 18, 0.38)';
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(sx, sy);
      c.quadraticCurveTo(mx, my, ex, ey);
      c.stroke();

      // Delicate feathery leaflet tips along outer half of the frond
      c.strokeStyle = 'rgba(26, 44, 21, 0.32)';
      c.lineWidth = Math.max(0.85, width * 0.46);
      c.beginPath();
      for (let k = 0; k < 5; k++) {
        const u = 0.44 + k * 0.125;
        const inv = 1 - u;
        const bx = inv * inv * sx + 2 * inv * u * mx + u * u * ex;
        const by = inv * inv * sy + 2 * inv * u * my + u * u * ey;
        const leafLen = (7.5 + (1 - u) * 7.5) * (len / 72);
        const leafBend = sway * 5.5;
        c.moveTo(bx, by);
        c.lineTo(bx + cos * (leafLen * 0.35) + leafBend, by + leafLen);
      }
      c.stroke();

      // Subtle warm golden rim highlight on lantern/building-facing frond edge
      const rimShift = p.warmSide * 0.9;
      c.strokeStyle = 'rgba(246, 200, 118, 0.28)';
      c.lineWidth = Math.max(0.8, width * 0.42);
      c.beginPath();
      c.moveTo(sx + rimShift, sy + 0.8);
      c.quadraticCurveTo(mx + rimShift, my + 0.9, ex + rimShift * 0.6, ey + 0.8);
      c.stroke();
    }
  }
}

function drawBirdFlocks(c: CanvasRenderingContext2D, seconds: number): void {
  const cycleT = posMod(seconds, BIRD_CYCLE_SEC);
  c.lineCap = 'round';
  c.lineJoin = 'round';

  for (let f = 0; f < FLOCKS.length; f++) {
    const flock = FLOCKS[f];
    const localT = cycleT - flock.startSec;
    if (localT < 0 || localT > flock.duration) continue;

    const u = localT / flock.duration;
    const fade = smoothstep(0, 0.16, u) * (1 - smoothstep(0.82, 1, u));
    if (fade <= 0.01) continue;

    const leadX = flock.x0 + (flock.x1 - flock.x0) * u;
    const leadY =
      flock.y0 +
      (flock.y1 - flock.y0) * u +
      Math.sin(u * Math.PI * 2.2 + f * 1.4) * flock.driftAmp;
    const heading = flock.x1 >= flock.x0 ? 1 : -1;

    for (let i = 0; i < flock.birds.length; i++) {
      const b = flock.birds[i];
      const bx = leadX + b.dx + Math.sin(seconds * 0.6 + b.phase) * 3.5;
      const by = leadY + b.dy + Math.cos(seconds * 0.75 + b.phase) * 2.2;
      if (by < CROP_TOP + 8 || by > PLATE_H - 12 || bx < -20 || bx > PLATE_W + 20) continue;

      // Alternate gentle wingbeats with brief relaxed glides
      const glideMod = 0.35 + 0.65 * smoothstep(-0.2, 0.55, Math.sin(seconds * 0.48 + b.phase));
      const flap = Math.sin(seconds * b.freq * Math.PI * 2 + b.phase) * glideMod;
      const halfSpan = b.span * 0.5;
      const wingLift = flap * halfSpan * 0.58;
      const sweep = -heading * halfSpan * 0.24;

      const lx = bx - halfSpan;
      const rx = bx + halfSpan;
      const ly = by - wingLift;
      const ry = by - wingLift * 0.92;
      const midLift = -Math.max(0, flap) * halfSpan * 0.22;

      // Dark midnight-blue silhouette wings
      c.strokeStyle = `rgba(14, 22, 38, ${(0.68 * fade).toFixed(3)})`;
      c.lineWidth = 1.45;
      c.beginPath();
      c.moveTo(lx + sweep, ly);
      c.quadraticCurveTo(bx - halfSpan * 0.36, by + midLift - 1.2, bx, by);
      c.quadraticCurveTo(bx + halfSpan * 0.36, by + midLift - 1.2, rx + sweep, ry);
      c.stroke();

      // Subtle warm city-glow rimlight along the underside of the wings
      c.strokeStyle = `rgba(255, 208, 138, ${(0.44 * fade).toFixed(3)})`;
      c.lineWidth = 0.85;
      c.beginPath();
      c.moveTo(lx + sweep * 0.85, ly + 0.85);
      c.quadraticCurveTo(bx - halfSpan * 0.34, by + midLift - 0.3, bx, by + 0.75);
      c.quadraticCurveTo(bx + halfSpan * 0.34, by + midLift - 0.3, rx + sweep * 0.85, ry + 0.85);
      c.stroke();
    }
  }
}

function sidewalkVisibility(x: number): number {
  let vis = smoothstep(1030, 1054, x) * (1 - smoothstep(1594, 1620, x));
  if (vis <= 0.01) return 0;
  for (let i = 0; i < TRUNK_GAPS.length; i++) {
    const [tx, hw] = TRUNK_GAPS[i];
    const d = (x - tx) / hw;
    if (d > -2.5 && d < 2.5) {
      vis *= 1 - 0.82 * Math.exp(-d * d);
    }
  }
  return vis;
}

function lampWarmth(x: number): { glow: number; rimDir: number } {
  let glow = 0.24;
  let rimDir = 0;
  for (let i = 0; i < LAMPS_X.length; i++) {
    const dx = LAMPS_X[i] - x;
    const w = Math.exp(-(dx * dx) / (78 * 78));
    if (w > 0.01) {
      glow += w * 0.72;
      rimDir += Math.sign(dx) * w;
    }
  }
  return { glow: clamp01(glow), rimDir: rimDir === 0 ? 1 : rimDir > 0 ? 1 : -1 };
}

function drawWalkers(c: CanvasRenderingContext2D, seconds: number): void {
  c.lineCap = 'round';
  c.lineJoin = 'round';

  for (let i = 0; i < WALKERS.length; i++) {
    const w = WALKERS[i];
    const raw = posMod(seconds / w.period + w.phase, 1);
    const travel = w.dir > 0 ? raw : 1 - raw;
    // Perspective foreshortening: slower apparent speed far away, faster in foreground
    const p = Math.pow(travel, 1.32);
    const x = 1030 + p * (1620 - 1030);
    const vis = sidewalkVisibility(x);
    if (vis <= 0.04) continue;

    const footY = sidewalkY(x) + w.laneOffset;
    const h = (10.5 + 17.5 * p) * w.scale;
    const stride = seconds * w.strideRate * Math.PI * 2 + i * 2.1;
    const step = Math.sin(stride);
    const bob = Math.abs(step) * h * 0.032;
    const lean = w.dir * h * 0.045;

    const { glow, rimDir } = lampWarmth(x);
    const alpha = vis * (0.64 + 0.24 * p);

    const hipY = footY - h * 0.44 - bob;
    const shoulderY = footY - h * 0.78 - bob;
    const headY = footY - h * 0.9 - bob;
    const headR = Math.max(1.3, h * 0.095);
    const strideX = step * h * 0.16;

    // Grounded soft foot shadow + faint wet curb sheen directly under feet
    c.fillStyle = `rgba(10, 10, 16, ${(alpha * 0.42).toFixed(3)})`;
    c.beginPath();
    c.ellipse(x, footY + 0.8, h * 0.18, Math.max(0.8, h * 0.045), 0, 0, Math.PI * 2);
    c.fill();

    if (glow > 0.35) {
      c.fillStyle = `rgba(255, 198, 118, ${(alpha * glow * 0.13).toFixed(3)})`;
      c.beginPath();
      c.ellipse(x, footY + h * 0.14, h * 0.1, h * 0.16, 0, 0, Math.PI * 2);
      c.fill();
    }

    // Back and front legs
    c.strokeStyle = `rgba(18, 16, 24, ${(alpha * 0.92).toFixed(3)})`;
    c.lineWidth = Math.max(1.0, h * 0.088);
    c.beginPath();
    c.moveTo(x - lean * 0.2, hipY);
    c.lineTo(x - strideX, footY - Math.max(0, step * w.dir) * h * 0.04);
    c.moveTo(x + lean * 0.2, hipY);
    c.lineTo(x + strideX, footY - Math.max(0, -step * w.dir) * h * 0.04);
    c.stroke();

    // Tapered coat/torso silhouette
    const shHalf = h * 0.13;
    const hipHalf = h * 0.105;
    c.fillStyle = `rgba(18, 17, 26, ${(alpha * 0.95).toFixed(3)})`;
    c.beginPath();
    c.moveTo(x + lean - shHalf, shoulderY);
    c.lineTo(x + lean + shHalf, shoulderY);
    c.lineTo(x + hipHalf, hipY + h * 0.05);
    c.lineTo(x - hipHalf, hipY + h * 0.05);
    c.closePath();
    c.fill();

    // Subtle counter-swinging arm
    c.strokeStyle = `rgba(20, 18, 28, ${(alpha * 0.84).toFixed(3)})`;
    c.lineWidth = Math.max(0.85, h * 0.07);
    c.beginPath();
    c.moveTo(x + lean, shoulderY + h * 0.04);
    c.lineTo(x + lean - strideX * 0.65, hipY + h * 0.04);
    c.stroke();

    // Head silhouette
    c.fillStyle = `rgba(20, 18, 27, ${(alpha * 0.95).toFixed(3)})`;
    c.beginPath();
    c.arc(x + lean * 1.15, headY, headR, 0, Math.PI * 2);
    c.fill();

    // Warm streetlamp rimlight along lamp-facing head & coat edge
    const rimAlpha = alpha * (0.28 + 0.56 * glow);
    c.strokeStyle = `rgba(255, 214, 146, ${rimAlpha.toFixed(3)})`;
    c.lineWidth = Math.max(0.75, h * 0.052);
    c.beginPath();
    c.arc(
      x + lean * 1.15,
      headY,
      headR,
      rimDir > 0 ? -Math.PI * 0.45 : Math.PI * 0.55,
      rimDir > 0 ? Math.PI * 0.35 : Math.PI * 1.45,
    );
    c.moveTo(x + lean + rimDir * shHalf * 0.92, shoulderY + 0.6);
    c.lineTo(x + rimDir * hipHalf * 0.92, hipY + h * 0.04);
    c.stroke();
  }
}

export function drawStreetLife(c: CanvasRenderingContext2D, seconds: number): void {
  if (!Number.isFinite(seconds)) return;
  c.save();
  drawPalmFronds(c, seconds);
  drawBirdFlocks(c, seconds);
  drawWalkers(c, seconds);
  c.restore();
}
