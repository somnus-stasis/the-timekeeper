import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
} from 'three'
import type { Brush, Ink, Paint, Point } from './contract'

// Bounded capacities for pooled GPU buffers (strictly < 65,535 verts for Uint16 indices)
// A separate camera layer for exporting retained strokes without live effects.
export const PRINT_LAYER = 1
const MAX_STROKES = 32
const MAX_SAMPLES_PER_STROKE = 190
const MAX_NODES_PER_STROKE = 190
const MAX_CONSTELLATION_ANCHORS = 28
const MAX_RIBBON_VERTS = 12288 // 32 * 192 * 2
const MAX_RIBBON_INDICES = 36864
const MAX_FILAMENT_VERTS = 16384 // 2 strands * 32 strokes * ~128 nodes * 2
const MAX_FILAMENT_INDICES = 49152
const MAX_STROKE_STARS = 1024
const MAX_BURST_RINGS = 6
const MAX_TOTAL_RINGS = 8 // 2 contracting charge rings + 6 expanding burst rings

// Z-layering strictly within 0..120 (positive Z is nearer to camera at z = 1000)
const Z_STROKE_MIN = 10
const Z_STROKE_MAX = 76
const Z_SPARK_MIN = 78
const Z_SPARK_MAX = 96
const Z_CHARGE_MOTE = 102
const Z_RING = 106
const Z_CURSOR = 112

interface StrokeSample {
  x: number // normalized 0..1
  y: number // normalized 0..1
  speed: number // CSS px/s
}

interface StrokeRecord {
  originalWidth: number
  originalHeight: number
  fitted?: StrokeSample[]
  id: number
  ink: Ink
  inkId: number
  brush: Brush
  brushId: number
  seed: number
  bornAt: number
  closed: boolean
  samples: StrokeSample[]
}

interface SparkParticle {
  active: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  age: number
  life: number
  size: number
  stretch: number
  drag: number
  gravity: number
  inkId: number
  hueMix: number
  kind: number // 0 = dust ember, 1 = 4-pt star spark, 2 = elongated comet/firework streak
  seed: number
  angle: number
  spin: number
}

interface ChargeMote {
  phase: number // 0..1 radial inward progress
  speed: number
  angle: number
  swirl: number
  outerRadius: number
  size: number
  seed: number
}

interface BurstRing {
  active: boolean
  x: number
  y: number
  age: number
  life: number
  maxRadius: number
  inkId: number
  seed: number
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

function inkToId(ink: Ink): number {
  if (ink === 'rose') return 1
  if (ink === 'violet') return 2
  if (ink === 'blue') return 3
  if (ink === 'mint') return 4
  if (ink === 'silver') return 5
  if (ink === 'prism') return 6
  return 0
}

function brushToId(brush?: Brush): number {
  if (brush === 'aurora') return 1
  if (brush === 'nebula') return 2
  if (brush === 'constellation') return 3
  return 0
}

function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return s - Math.floor(s)
}

function createRng(initialSeed: number): () => number {
  let state = initialSeed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Shared GLSL chunk: 7 celestial ink palettes (incl. flowing multicolor prism) + lightweight 2D noise
const GLSL_COMMON = /* glsl */ `
  vec3 prismColor(float t) {
    vec3 c = 0.56 + 0.44 * cos(6.2831853 * (t + vec3(0.00, 0.33, 0.67)));
    return clamp(pow(max(c, vec3(0.001)), vec3(0.84)), vec3(0.0), vec3(1.0));
  }

  void getInkPalette(
    float inkId,
    float gradPhase,
    out vec3 coreCol,
    out vec3 primaryCol,
    out vec3 secondaryCol,
    out vec3 outerCol
  ) {
    if (inkId < 0.5) {
      // 0: gold — warm ivory core -> molten honey gold -> sunset rose blush -> twilight violet mist
      coreCol      = vec3(1.00, 0.985, 0.92);
      primaryCol   = vec3(1.00, 0.78, 0.34);
      secondaryCol = vec3(0.95, 0.48, 0.56);
      outerCol     = vec3(0.54, 0.30, 0.88);
    } else if (inkId < 1.5) {
      // 1: rose — pearlescent blush core -> luminous rose -> peach-gold shimmer -> amethyst mist
      coreCol      = vec3(1.00, 0.96, 0.98);
      primaryCol   = vec3(1.00, 0.42, 0.68);
      secondaryCol = vec3(1.00, 0.70, 0.44);
      outerCol     = vec3(0.60, 0.26, 0.88);
    } else if (inkId < 2.5) {
      // 2: violet — starlight lavender core -> vivid amethyst -> nebula rose -> deep astral indigo
      coreCol      = vec3(0.96, 0.95, 1.00);
      primaryCol   = vec3(0.74, 0.44, 1.00);
      secondaryCol = vec3(0.96, 0.42, 0.80);
      outerCol     = vec3(0.34, 0.38, 0.98);
    } else if (inkId < 3.5) {
      // 3: blue — glacial starlight core -> luminous cerulean sapphire -> sky cyan -> midnight cobalt
      coreCol      = vec3(0.94, 0.98, 1.00);
      primaryCol   = vec3(0.28, 0.68, 1.00);
      secondaryCol = vec3(0.32, 0.90, 0.98);
      outerCol     = vec3(0.24, 0.34, 0.94);
    } else if (inkId < 4.5) {
      // 4: mint — crisp aurora white -> radiant aurora mint -> turquoise aqua -> deep jade teal
      coreCol      = vec3(0.93, 1.00, 0.97);
      primaryCol   = vec3(0.26, 0.96, 0.72);
      secondaryCol = vec3(0.30, 0.82, 0.98);
      outerCol     = vec3(0.16, 0.56, 0.80);
    } else if (inkId < 5.5) {
      // 5: silver — pure diamond core -> moonlit platinum silver -> pearl ice -> cool starlight mist
      coreCol      = vec3(1.00, 1.00, 1.00);
      primaryCol   = vec3(0.84, 0.89, 0.98);
      secondaryCol = vec3(0.70, 0.79, 0.95);
      outerCol     = vec3(0.46, 0.54, 0.74);
    } else {
      // 6: prism — flowing iridescent multicolor celestial gradient
      vec3 p0 = prismColor(gradPhase);
      vec3 p1 = prismColor(gradPhase + 0.22);
      vec3 p2 = prismColor(gradPhase + 0.48);
      coreCol      = mix(vec3(1.00, 0.99, 0.98), p0, 0.18);
      primaryCol   = p0;
      secondaryCol = p1;
      outerCol     = p2 * 0.88;
    }
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm2(vec2 p) {
    float v = 0.0;
    v += 0.62 * vnoise(p);
    v += 0.38 * vnoise(p * 2.07 + vec2(7.3, -4.1));
    return v;
  }

  float safePow(float x, float p) {
    return pow(max(x, 0.0001), p);
  }

  vec4 packLuminous(vec3 col) {
    vec3 c = max(col, vec3(0.0));
    float peak = max(c.r, max(c.g, c.b));
    // Soft highlight rolloff preserves color warmth while keeping crisp bright cores
    if (peak > 1.0) {
      c = c / (0.65 + 0.35 * peak);
    }
    float alpha = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
    return vec4(c, alpha);
  }
`

// Pass A: Unified multi-brush ribbon shader (stardust, aurora, nebula, constellation)
const RIBBON_VERT = /* glsl */ `
  attribute vec4 aUv;    // x: u (0..1), y: v (-1..1), z: arcPx, w: taper (0..1)
  attribute vec4 aMeta;  // x: inkId, y: seed, z: bornAt, w: speedNorm
  attribute vec4 aBrush; // x: brushId, y: normalX, z: normalY, w: waveAmp

  uniform float uTime;
  uniform float uReduced;
  uniform float uPxScale;

  varying vec4 vUv;
  varying vec4 vMeta;
  varying float vBrushId;
  varying float vBend;

  void main() {
    vUv = aUv;
    vMeta = aMeta;
    vBrushId = aBrush.x;
    vBend = clamp(aBrush.w / (4.8 * max(uPxScale, 0.01)), 0.08, 1.0);

    vec3 pos = position;
    float brushId = aBrush.x;
    float waveAmp = aBrush.w * mix(1.0, 0.20, uReduced);

    if (waveAmp > 0.01 && brushId < 2.5) {
      float arcPx = aUv.z;
      float v = aUv.y;
      float taper = aUv.w;
      float seed = aMeta.y;
      float age = max(uTime - aMeta.z, 0.0);
      vec2 nrm = aBrush.yz;
      float rateScale = mix(1.0, 0.22, uReduced);

      if (brushId < 0.5) {
        // Stardust: gentle living breath along the trail
        float w = sin(arcPx * 0.016 - uTime * 0.95 * rateScale + seed * 25.1);
        pos.xy += nrm * (w * waveAmp * taper);
      } else if (brushId < 1.5) {
        // Aurora: coherent travelling curtain folds (anchored softly at lower hem, billowing skyward)
        float curtainH = smoothstep(-0.62, 1.0, v);
        float w1 = sin(arcPx * 0.015 - uTime * 1.48 * rateScale + seed * 19.3);
        float w2 = sin(arcPx * 0.031 - uTime * 2.24 * rateScale + seed * 11.7);
        float wave = w1 + 0.46 * w2;
        pos.xy += nrm * (wave * waveAmp * (0.18 + 1.02 * curtainH) * taper);
        pos.x += sin(arcPx * 0.019 - uTime * 1.12 * rateScale + seed * 7.3) * waveAmp * 0.28 * curtainH * taper;
        pos.y += cos(arcPx * 0.013 - uTime * 1.20 * rateScale + seed * 13.7) * waveAmp * 0.46 * curtainH * taper;
      } else {
        // Nebula: mist gently expands from the drawn line, then settles into slow cosmic breathing
        float vPath = aMeta.w;
        float expand = 1.0 - exp(-age * 1.15);
        float settle = 1.0 - 0.12 * smoothstep(2.0, 5.2, age);
        float breath = sin(uTime * 0.62 * rateScale - arcPx * 0.008 + seed * 19.7) * 0.10;
        float spread = mix(expand * settle + breath, 0.90 + breath * 0.35, uReduced);
        float w1 = sin(arcPx * 0.010 - uTime * 0.52 * rateScale + seed * 17.3);
        float w2 = cos(arcPx * 0.018 + uTime * 0.36 * rateScale + (v - vPath) * 1.6 + seed * 9.1);
        pos.xy += nrm * ((w1 + 0.45 * w2) * waveAmp * taper);
        pos.xy += nrm * ((v - vPath) * (spread - 0.84) * waveAmp * 2.35 * taper);
      }
    }

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`

const RIBBON_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uReduced;

  varying vec4 vUv;
  varying vec4 vMeta;
  varying float vBrushId;
  varying float vBend;

  ${GLSL_COMMON}

  void main() {
    float u = vUv.x;
    float v = vUv.y;
    float arcPx = vUv.z;
    float taper = vUv.w;

    float inkId = vMeta.x;
    float seed = vMeta.y;
    float bornAt = vMeta.z;
    float speedNorm = vMeta.w;

    float absV = abs(v);
    if (absV >= 0.995) discard;

    float prismRate = mix(0.16, 0.035, uReduced);
    float gradPhase = arcPx * 0.0022 - uTime * prismRate + seed * 3.7 + v * 0.08;

    vec3 coreCol, primaryCol, secondaryCol, outerCol;
    getInkPalette(inkId, gradPhase, coreCol, primaryCol, secondaryCol, outerCol);

    float age = max(uTime - bornAt, 0.0);
    float freshBoost = 1.0 + 0.24 * exp(-age * 3.8);
    float flowSpeed = mix(0.42, 0.08, uReduced);

    vec3 col = vec3(0.0);

    if (vBrushId < 0.5) {
      // =====================================================================
      // BRUSH 0: STARDUST — fine warm silky core + translucent nebula + twinkles
      // =====================================================================
      vec2 flowUv = vec2(arcPx * 0.020 - uTime * flowSpeed + seed * 43.0, v * 2.15 + seed * 17.0);
      float n1 = fbm2(flowUv);
      float n2 = fbm2(flowUv * 2.1 + vec2(5.2, -3.7) - vec2(uTime * flowSpeed * 0.55, 0.0));

      float edgeMask = smoothstep(0.06, 0.62, absV);
      float dSilk = abs(v + (n1 - 0.5) * 0.34 * edgeMask);
      float dMist = abs(v + (n2 - 0.5) * 0.48 * edgeMask);
      float edgeFade = 1.0 - smoothstep(0.52, 1.0, absV);

      float endCap = smoothstep(0.0, 0.032, u) * smoothstep(0.0, 0.042, 1.0 - u);
      float envelope = endCap * (0.28 + 0.72 * taper);

      float shimmerRate = mix(2.1, 0.45, uReduced);
      float shimmer = 0.88 + 0.12 * sin(arcPx * 0.065 - uTime * shimmerRate + seed * 31.4);

      float coreWidth = mix(0.058, 0.046, speedNorm * 0.5);
      float coreRatio = absV / coreWidth;
      float core = exp(-(coreRatio * coreRatio)) * shimmer * (0.65 + 0.35 * taper);
      float innerGlow = exp(-safePow(absV / 0.195, 1.72)) * (0.82 + 0.18 * n2);
      float silkVeil = exp(-safePow(dSilk / 0.43, 1.55)) * (0.50 + 0.62 * n1) * edgeFade;
      float outerNebula = exp(-safePow(dMist / 0.80, 1.38)) * (0.34 + 0.72 * n2) * (1.0 - smoothstep(0.20, 1.0, absV));

      vec2 dustGrid = vec2(arcPx * 0.19, v * 6.4 + seed * 11.0);
      vec2 dustCell = floor(dustGrid);
      float cellRnd = hash21(dustCell + vec2(seed * 91.0, 3.7));
      float cellRnd2 = hash21(dustCell + vec2(19.7, seed * 53.0));
      float cellRnd3 = hash21(dustCell.yx + vec2(seed * 41.0, 11.3));
      vec2 dustLocal = fract(dustGrid) - 0.5 - (vec2(cellRnd2, cellRnd3) - 0.5) * 0.44;
      float dustMask = step(0.80, cellRnd) * smoothstep(0.06, 0.22, absV) * (1.0 - smoothstep(0.46, 0.90, absV));
      float dotSharp = mix(34.0, 22.0, cellRnd3);
      float dustDot = exp(-dot(dustLocal, dustLocal) * dotSharp);
      // Independent per-mote twinkle tempo (3.5x range), phase, and peak sparkle brightness
      float moteRate = mix(2.0, 0.42, uReduced) * (0.55 + cellRnd2 * 1.45);
      float twinklePhase = uTime * moteRate + cellRnd3 * 62.8318;
      float tw = max(0.5 + 0.5 * sin(twinklePhase), 0.0);
      float tw2 = tw * tw;
      float dustTwinkle = mix(0.10 + 0.90 * (tw2 * tw2), 0.54 + 0.34 * tw, uReduced);
      float moteBright = 0.58 + 0.72 * cellRnd3;
      float microDust = dustMask * dustDot * dustTwinkle * moteBright;
      vec3 moteCol = mix(primaryCol, coreCol, 0.52 + 0.42 * tw2);

      col =
        outerCol * (outerNebula * 0.42) +
        secondaryCol * (silkVeil * 0.50) +
        primaryCol * (innerGlow * 0.86) +
        coreCol * (core * 1.24) +
        moteCol * (microDust * 1.12);
      col *= envelope * freshBoost;
    } else if (vBrushId < 1.5) {
      // =====================================================================
      // BRUSH 1: AURORA — broad translucent waving pleated sky curtain
      // =====================================================================
      float curtainRate = mix(0.76, 0.14, uReduced);
      vec2 aUv = vec2(arcPx * 0.015 - uTime * curtainRate * 1.15 + seed * 27.0, v * 1.35 + seed * 9.0);
      float n1 = fbm2(aUv);
      float n2 = fbm2(vec2(arcPx * 0.036 - uTime * curtainRate * 0.85 + seed * 15.0, v * 2.2));

      // Coherent travelling curtain folds rippling visibly along the ribbon
      float foldA = 0.5 + 0.5 * sin(arcPx * 0.056 - uTime * curtainRate * 3.15 + n1 * 2.8 + seed * 31.0);
      float foldB = 0.5 + 0.5 * sin(arcPx * 0.132 - uTime * curtainRate * 2.15 - n2 * 2.2 + seed * 17.0);
      float travelWave = max(0.5 + 0.5 * sin(arcPx * 0.022 - uTime * curtainRate * 2.55 + seed * 11.0), 0.0);
      float travelCrest = travelWave * travelWave * (0.55 + 0.45 * travelWave);
      float rays = (0.24 + 0.76 * (foldA * foldA)) * (0.64 + 0.36 * foldB);

      // Luminous lower curtain hem near v = -0.38 keeps the drawn line crisp while folds rise upward
      float vShift = v + (n1 - 0.5) * 0.18 * smoothstep(-0.35, 0.75, v);
      float hemDist = (vShift + 0.38) / 0.155;
      float lowerHem = exp(-(hemDist * hemDist)) * (0.68 + 0.32 * foldA);
      float rise = clamp((vShift + 0.42) / 1.38, 0.0, 1.0);
      float bottomFade = smoothstep(-0.98, -0.36, vShift);
      float topFade = 1.0 - smoothstep(0.32, 0.98, vShift);
      float veilBody = exp(-safePow(rise / 0.74, 1.30)) * bottomFade * topFade;

      // Translucent upper shimmer band energized by travelling fold crests
      float crown = smoothstep(0.16, 0.64, rise) * topFade * (0.42 + 0.58 * n2);

      float endCap = smoothstep(0.0, 0.06, u) * smoothstep(0.0, 0.08, 1.0 - u);
      float envelope = endCap * (0.24 + 0.76 * taper);

      vec3 veilColor = mix(primaryCol, secondaryCol, smoothstep(0.08, 0.56, rise));
      veilColor = mix(veilColor, outerCol, smoothstep(0.45, 0.92, rise));

      float crestBoost = 1.0 + mix(0.34, 0.08, uReduced) * travelCrest;
      col =
        outerCol * (crown * rays * 0.44 * crestBoost) +
        veilColor * (veilBody * rays * 0.72 * crestBoost) +
        primaryCol * (lowerHem * (0.68 + 0.22 * travelCrest)) +
        coreCol * (lowerHem * (0.44 + 0.18 * travelCrest) * (0.72 + 0.28 * foldB));
      col *= envelope * freshBoost;
    } else if (vBrushId < 2.5) {
      // =====================================================================
      // BRUSH 2: NEBULA — glowing mist that expands and settles around a clear line
      // =====================================================================
      float nebRate = mix(0.28, 0.055, uReduced);
      // Smooth outward mist expansion on birth (~2.4s), gentle settling & slow cosmic breath
      float expand = 1.0 - exp(-age * 1.15);
      float settle = 1.0 - 0.12 * smoothstep(2.0, 5.2, age);
      float breath = sin(uTime * mix(0.62, 0.12, uReduced) - arcPx * 0.008 + seed * 19.7) * 0.08;
      float mistSpread = clamp(mix(0.48 + 0.52 * expand * settle + breath, 0.92 + breath * 0.3, uReduced), 0.40, 1.04);

      // Re-center spine and noise on the original drawn path when tight bends pinch the inner edge
      float vPath = vMeta.w;
      float outerFactor = 0.56 + 0.44 * vBend;
      float widthRatio = clamp(outerFactor / (1.0 + abs(vPath)), 0.14, 1.0);
      float dv = v - vPath;
      float edgeDenom = dv >= 0.0 ? max(1.0 - vPath, 0.08) : max(1.0 + vPath, 0.08);
      float absEdge = abs(dv) / edgeDenom;
      float absPhys = abs(dv) * widthRatio;
      float absSpine = min(absPhys, absEdge);
      float spineEdgeMask = 1.0 - smoothstep(0.70, 0.98, absEdge);

      float vPhys = dv * widthRatio;
      vec2 cUv = vec2(arcPx * 0.012 - uTime * nebRate + seed * 31.0, vPhys * 1.85 / max(mistSpread, 0.55) + seed * 13.0);
      vec2 warp = vec2(fbm2(cUv), fbm2(cUv + vec2(4.7, -2.9)));
      float c1 = fbm2(cUv * 1.45 + (warp - 0.5) * 1.65 - vec2(uTime * nebRate * 0.6, 0.0));
      float c2 = fbm2(cUv * 2.55 - (warp - 0.5) * 1.15 + vec2(0.0, uTime * nebRate * 0.45));

      float radialSpan = mix(0.36, 0.72, mistSpread);
      float radial = exp(-safePow(absEdge / radialSpan, 1.48)) * (1.0 - smoothstep(0.46, 1.0, absEdge));
      float cloudBody = smoothstep(0.16, 0.84, c1 * 0.65 + c2 * 0.35) * radial;
      float densePocket =
        smoothstep(0.40, 0.88, c1) *
        exp(-safePow(absEdge / mix(0.24, 0.44, mistSpread), 1.65)) *
        (1.0 - smoothstep(0.65, 1.0, absEdge));

      // Preserved luminous inner spine keeps the user's drawn shape legible as mist expands
      float spineHalo = exp(-safePow(absSpine / 0.15, 1.80)) * (0.76 + 0.24 * c1) * spineEdgeMask;
      float spineCore = exp(-safePow(absSpine / 0.068, 2.0)) * (0.86 + 0.14 * c2) * spineEdgeMask;

      // Subtle starlight motes glowing softly inside the cosmic cloud (attenuated on extreme bends)
      vec2 starGrid = vec2(arcPx * 0.14, vPhys * 5.0 + seed * 17.0);
      vec2 sCell = floor(starGrid);
      vec2 sLoc = fract(starGrid) - 0.5;
      float sRnd = hash21(sCell + vec2(seed * 73.0, 5.1));
      float sMask = step(0.87, sRnd) * (1.0 - smoothstep(0.45, 0.88, absEdge)) * smoothstep(0.18, 0.58, vBend);
      float sDot = exp(-dot(sLoc, sLoc) * 32.0);
      float sWave = max(0.5 + 0.5 * sin(uTime * mix(2.4, 0.5, uReduced) * (0.7 + sRnd * 0.8) + sRnd * 62.8), 0.0);
      float nebStars = sMask * sDot * (0.30 + 0.70 * sWave * sWave) * 0.76;

      float endCap = smoothstep(0.0, 0.08, u) * smoothstep(0.0, 0.10, 1.0 - u);
      float envelope = endCap * (0.30 + 0.70 * taper);
      float mistVis = 0.72 + 0.28 * expand;

      col =
        outerCol * (radial * (0.24 + 0.34 * c2) * mistVis) +
        secondaryCol * (cloudBody * 0.56 * mistVis) +
        primaryCol * (densePocket * 0.62 * mistVis + spineHalo * 0.56) +
        coreCol * (densePocket * densePocket * 0.34 + spineCore * 0.66) +
        mix(coreCol, primaryCol, 0.35) * nebStars;
      col *= envelope * freshBoost;
    } else {
      // =====================================================================
      // BRUSH 3: CONSTELLATION — crisp celestial lines with travelling light glints
      // =====================================================================
      float tRate = mix(1.0, 0.22, uReduced);
      float breathe = 0.56 + 0.18 * sin(uTime * 1.45 * tRate + seed * 17.0);

      // Primary travelling light packet synchronized in phase with star node flares
      float pktPhase = arcPx * 0.0285 - uTime * 2.65 * tRate + seed * 29.0;
      float wA = max(0.5 + 0.5 * sin(pktPhase), 0.0);
      float wA2 = wA * wA;
      float wA4 = wA2 * wA2;
      float glintHead = wA4 * wA4 * wA2;
      // Soft luminous tail trailing slightly behind the travelling glint
      float wTail = max(0.5 + 0.5 * sin(pktPhase + 0.42), 0.0);
      float glintTail = (wTail * wTail) * (wTail * wTail) * 0.42;

      // Subtle counter-travelling shimmer echo so long spans stay alive
      float wB = max(0.5 + 0.5 * sin(arcPx * 0.017 + uTime * 1.65 * tRate - seed * 19.0), 0.0);
      float wB2 = wB * wB;
      float wB4 = wB2 * wB2;
      float glintEcho = (wB4 * wB4 * wB2) * 0.48;

      float pulseGlint = mix(glintHead + glintTail + glintEcho, (glintHead + glintTail) * 0.45, uReduced);

      float cr = absV / (0.105 + 0.045 * clamp(glintHead, 0.0, 1.0));
      float lineCore = exp(-(cr * cr));
      float lineHalo = exp(-safePow(absV / (0.42 + 0.14 * clamp(pulseGlint, 0.0, 1.0)), 1.55)) * (1.0 - smoothstep(0.52, 1.0, absV));
      float segFade = smoothstep(0.0, 0.032, u) * smoothstep(0.0, 0.032, 1.0 - u);

      col =
        outerCol * (lineHalo * (0.24 * breathe + 0.22 * pulseGlint)) +
        primaryCol * (lineHalo * (0.38 * breathe + 0.68 * pulseGlint) + lineCore * 0.42) +
        coreCol * (lineCore * (0.68 * breathe + 1.05 * pulseGlint));
      col *= segFade * freshBoost;
    }

    gl_FragColor = packLuminous(col);
  }
`

// Pass B: Gossamer drifting edge filaments (stardust threads, aurora upper veil, nebula mist)
const FILAMENT_VERT = /* glsl */ `
  attribute vec4 aUv;    // x: u (0..1), y: v (-1..1), z: arcPx, w: env (0..1)
  attribute vec4 aMeta;  // x: inkId, y: seed, z: strandSign (-1/+1), w: driftScale
  attribute vec2 aNormal;

  uniform float uTime;
  uniform float uReduced;

  varying vec4 vUv;
  varying vec4 vMeta;

  void main() {
    vUv = aUv;
    vMeta = aMeta;

    float arcPx = aUv.z;
    float env = aUv.w;
    float seed = aMeta.y;
    float strandSign = aMeta.z;
    float driftScale = aMeta.w;

    float rate = mix(0.85, 0.16, uReduced);
    float amp = mix(1.0, 0.22, uReduced) * driftScale;
    float wave = sin(arcPx * 0.017 - uTime * rate + seed * 19.3 + strandSign * 2.1)
               + 0.45 * cos(arcPx * 0.031 + uTime * rate * 0.62 - seed * 11.7);

    vec3 pos = position;
    pos.xy += aNormal * (wave * amp * env);

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`

const FILAMENT_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uReduced;

  varying vec4 vUv;
  varying vec4 vMeta;

  ${GLSL_COMMON}

  void main() {
    float u = vUv.x;
    float v = vUv.y;
    float arcPx = vUv.z;
    float env = vUv.w;

    float inkId = vMeta.x;
    float seed = vMeta.y;
    float strandSign = vMeta.z;

    float absV = abs(v);
    if (absV >= 0.995) discard;

    float prismRate = mix(0.16, 0.035, uReduced);
    float gradPhase = arcPx * 0.0022 - uTime * prismRate + seed * 3.7 + strandSign * 0.16;

    vec3 coreCol, primaryCol, secondaryCol, outerCol;
    getInkPalette(inkId, gradPhase, coreCol, primaryCol, secondaryCol, outerCol);

    float rate = mix(0.55, 0.10, uReduced);
    float wispNoise = fbm2(vec2(arcPx * 0.018 - uTime * rate + seed * 29.0, v * 1.8 + strandSign * 4.2));
    float d = abs(v + (wispNoise - 0.5) * 0.24);

    float dr = d / 0.13;
    float threadCore = exp(-(dr * dr));
    float threadHalo = exp(-safePow(d / 0.56, 1.55)) * (1.0 - smoothstep(0.30, 1.0, absV));

    float strandMod = 0.42 + 0.58 * smoothstep(0.18, 0.85, wispNoise);
    float endFade = smoothstep(0.0, 0.07, u) * smoothstep(0.0, 0.08, 1.0 - u);

    vec3 tint = mix(secondaryCol, outerCol, smoothstep(0.12, 0.65, absV));
    vec3 col =
      tint * (threadHalo * 0.46) +
      mix(primaryCol, coreCol, 0.42) * (threadCore * 0.48);

    col *= strandMod * endFade * env;
    gl_FragColor = packLuminous(col);
  }
`

// Pass C: Stroke stars, constellation hero star nodes, & brush-distinct single-point dots
const STROKE_STAR_VERT = /* glsl */ `
  attribute vec2 aLocal; // -1..1 quad coords
  attribute vec4 aInfo;  // x: inkId, y: kind (0=pinpoint, 1=4pt glint, 2=stardust dot, 3=constellation star, 4=aurora dot, 5=nebula dot), z: phase, w: freq

  varying vec2 vLocal;
  varying vec4 vInfo;

  void main() {
    vLocal = aLocal;
    vInfo = aInfo;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const STROKE_STAR_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uReduced;

  varying vec2 vLocal;
  varying vec4 vInfo;

  ${GLSL_COMMON}

  void main() {
    vec2 p = vLocal;
    float r = length(p);
    if (r >= 1.0) discard;

    float inkId = vInfo.x;
    float kind = vInfo.y;
    float phase = vInfo.z;
    float freq = vInfo.w;

    float prismRate = mix(0.16, 0.035, uReduced);
    float angle = atan(p.y, p.x + 0.0001);
    float isDotLike = step(1.5, kind);
    float gradPhase = phase * 0.15915 - uTime * prismRate * 0.75 + isDotLike * (angle * 0.15915 + r * 0.35);

    vec3 coreCol, primaryCol, secondaryCol, outerCol;
    getInkPalette(inkId, gradPhase, coreCol, primaryCol, secondaryCol, outerCol);

    float bounds = 1.0 - smoothstep(0.62, 1.0, r);
    float tRate = mix(1.0, 0.22, uReduced);
    float wave = max(0.5 + 0.5 * sin(uTime * freq * tRate + phase), 0.0);
    float w2 = wave * wave;

    vec3 col = vec3(0.0);

    if (kind < 0.5) {
      // 0: Pinpoint stardust glint with independent per-mote tempo & brightness
      float moteVar = hash21(vec2(phase, freq));
      float twinkle = mix(0.14 + (0.62 + 0.44 * moteVar) * (w2 * w2), 0.62 + 0.30 * wave, uReduced);
      float rc = r / 0.18;
      float core = exp(-(rc * rc));
      float halo = exp(-safePow(r / 0.52, 1.6)) * bounds;
      col = (coreCol * core * 1.12 + mix(primaryCol, secondaryCol, fract(phase)) * halo * 0.56) * twinkle;
    } else if (kind < 1.5) {
      // 1: Intermittent crisp 4-point glinting star with varied brightness peaks
      float starVar = hash21(vec2(freq, phase));
      float glint = mix(0.10 + (0.72 + 0.48 * starVar) * (w2 * w2 * wave), 0.56 + 0.36 * wave, uReduced);
      float ax = abs(p.x);
      float ay = abs(p.y);
      float rays = (exp(-ay / 0.042) * exp(-ax / 0.44) + exp(-ax / 0.042) * exp(-ay / 0.44)) * bounds;
      float rc = r / 0.13;
      float core = exp(-(rc * rc));
      float halo = exp(-safePow(r / 0.42, 1.6)) * bounds;
      col = (coreCol * (core * 1.18 + rays * 0.80) + primaryCol * (halo * 0.54 + rays * 0.38)) * glint;
    } else if (kind < 2.5) {
      // 2: Stardust single-point luminous dot
      float pulse = mix(0.88 + 0.16 * wave, 0.94 + 0.06 * wave, uReduced);
      float ax = abs(p.x);
      float ay = abs(p.y);
      float rays = (exp(-ay / 0.026) * exp(-ax / 0.52) + exp(-ax / 0.026) * exp(-ay / 0.52)) * bounds;
      float rc = r / 0.12;
      float core = exp(-(rc * rc));
      float inner = exp(-safePow(r / 0.30, 1.65));
      float nebula = exp(-safePow(r / 0.72, 1.45)) * bounds;
      col = (
        outerCol * (nebula * 0.44) +
        secondaryCol * (nebula * 0.28) +
        primaryCol * (inner * 0.88 + rays * 0.38) +
        coreCol * (core * 1.25 + rays * 0.62)
      ) * pulse;
    } else if (kind < 3.5) {
      // 3: Constellation hero star node (independent star pulse + phase-locked arrival flare)
      float arrival = max(0.5 + 0.5 * sin(phase - uTime * 2.65 * tRate), 0.0);
      float a2 = arrival * arrival;
      float a4 = a2 * a2;
      float arrivalFlare = a4 * a4;
      float starPulse = 0.66 + 0.22 * (w2 * wave);
      float pulse = mix(starPulse + 0.52 * arrivalFlare, 0.84 + 0.14 * wave + 0.16 * arrivalFlare, uReduced);
      float rayReach = 0.54 + mix(0.14, 0.04, uReduced) * arrivalFlare;
      float ax = abs(p.x);
      float ay = abs(p.y);
      float mainRays = (exp(-ay / 0.025) * exp(-ax / rayReach) + exp(-ax / 0.025) * exp(-ay / rayReach)) * bounds;
      vec2 dp = vec2(p.x + p.y, p.x - p.y) * 0.70710678;
      float diagReach = 0.24 + mix(0.10, 0.03, uReduced) * arrivalFlare;
      float diagRays = (exp(-abs(dp.y) / 0.028) * exp(-abs(dp.x) / diagReach)
                     + exp(-abs(dp.x) / 0.028) * exp(-abs(dp.y) / diagReach)) * bounds;
      float rc = r / 0.115;
      float core = exp(-(rc * rc));
      float inner = exp(-safePow(r / 0.27, 1.65));
      float halo = exp(-safePow(r / 0.58, 1.50)) * bounds;
      col = (
        outerCol * (halo * 0.28) +
        secondaryCol * (diagRays * 0.42 + halo * 0.20) +
        primaryCol * (inner * 0.84 + mainRays * 0.54) +
        coreCol * (core * 1.38 + mainRays * 0.94 + diagRays * 0.38)
      ) * pulse;
    } else if (kind < 4.5) {
      // 4: Aurora single-point luminous curtain puff with travelling pleat ripple
      float flow = uTime * mix(1.05, 0.20, uReduced);
      float pleat = 0.5 + 0.5 * sin(p.x * 11.0 - flow * 2.6 + phase);
      float hem = exp(-((p.y + 0.32) / 0.20) * ((p.y + 0.32) / 0.20)) * (1.0 - smoothstep(0.35, 0.92, abs(p.x)));
      float veil = exp(-safePow(length(vec2(p.x * 1.15, (p.y - 0.08) * 0.95)) / 0.62, 1.45)) * bounds;
      col = (
        outerCol * (veil * 0.38 * smoothstep(-0.2, 0.7, p.y)) +
        mix(primaryCol, secondaryCol, smoothstep(-0.4, 0.5, p.y)) * (veil * (0.36 + 0.56 * pleat * pleat)) +
        coreCol * (hem * 0.64)
      );
    } else {
      // 5: Nebula single-point diffusing luminous cloud puff with gentle breath & clear core
      float nebRate = mix(0.28, 0.06, uReduced);
      float breath = 1.0 + mix(0.10, 0.03, uReduced) * sin(uTime * mix(0.65, 0.14, uReduced) + phase);
      vec2 nUv = p * (2.4 / breath) + vec2(phase * 3.1 - uTime * nebRate, phase * 1.7 + uTime * nebRate * 0.6);
      float n1 = fbm2(nUv);
      float n2 = fbm2(nUv * 1.9 + vec2(n1 * 1.6, -n1 * 1.2));
      float cloud = exp(-safePow(r / (0.64 * breath), 1.45)) * bounds * smoothstep(0.14, 0.88, n1 * 0.6 + n2 * 0.4);
      float pocket = exp(-safePow(r / (0.34 * breath), 1.6)) * smoothstep(0.38, 0.88, n2);
      float coreSpot = exp(-safePow(r / 0.16, 1.9)) * 0.55;
      col =
        outerCol * (exp(-safePow(r / (0.76 * breath), 1.4)) * bounds * 0.38) +
        secondaryCol * (cloud * 0.62) +
        primaryCol * (pocket * 0.74 + coreSpot * 0.42) +
        coreCol * (pocket * pocket * 0.46 + coreSpot * 0.52);
    }

    gl_FragColor = packLuminous(col);
  }
`

// Pass D & E: Dynamic sparks, enhanced fast-motion comets, firework streaks, & charge inflow motes
const SPARK_VERT = /* glsl */ `
  attribute vec2 aLocal; // -1..1 local quad space (+x = travel/streak forward)
  attribute vec4 aData;  // x: inkId, y: kind (0=ember, 1=4pt, 2=comet/streak, 3=chargeInflow), z: alpha, w: hueMix
  attribute vec2 aExtra; // x: seed, y: lifeFrac (0..1)

  varying vec2 vLocal;
  varying vec4 vData;
  varying vec2 vExtra;

  void main() {
    vLocal = aLocal;
    vData = aData;
    vExtra = aExtra;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const SPARK_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uReduced;

  varying vec2 vLocal;
  varying vec4 vData;
  varying vec2 vExtra;

  ${GLSL_COMMON}

  void main() {
    vec2 p = vLocal;
    float r = length(p);
    if (r >= 1.0) discard;

    float inkId = vData.x;
    float kind = vData.y;
    float alpha = vData.z;
    float hueMix = vData.w;
    float seed = vExtra.x;

    float prismRate = mix(0.18, 0.04, uReduced);
    float gradPhase = seed + hueMix * 0.65 - uTime * prismRate + p.x * 0.14;

    vec3 coreCol, primaryCol, secondaryCol, outerCol;
    getInkPalette(inkId, gradPhase, coreCol, primaryCol, secondaryCol, outerCol);

    vec3 accent = mix(primaryCol, mix(secondaryCol, outerCol, smoothstep(0.55, 1.0, hueMix)), hueMix);
    float bounds = 1.0 - smoothstep(0.62, 1.0, r);
    vec3 col = vec3(0.0);

    if (kind < 0.5) {
      // Soft stardust ember
      float rc = r / 0.20;
      float core = exp(-(rc * rc));
      float halo = exp(-safePow(r / 0.55, 1.6)) * bounds;
      col = coreCol * (core * 0.95) + accent * (halo * 0.72);
    } else if (kind < 1.5) {
      // Twinkling 4-point spark star
      float twinkleRate = mix(9.0, 2.2, uReduced);
      float twinkle = 0.58 + 0.42 * sin(uTime * twinkleRate + seed * 62.8);
      float ax = abs(p.x);
      float ay = abs(p.y);
      float rays = (exp(-ay / 0.048) * exp(-ax / 0.46) + exp(-ax / 0.048) * exp(-ay / 0.46)) * bounds;
      float rc = r / 0.14;
      float core = exp(-(rc * rc));
      float halo = exp(-safePow(r / 0.42, 1.6)) * bounds;
      col = (coreCol * (core * 1.15 + rays * 0.80) + accent * (halo * 0.60 + rays * 0.35)) * twinkle;
    } else if (kind < 2.5) {
      // Enhanced fast-motion comet & firework streak (blazing head at +x, luminous shimmering tail toward -x)
      float headDist = length(vec2((p.x - 0.42) * 1.45, p.y * 1.85));
      float hr = headDist / 0.21;
      float head = exp(-(hr * hr));
      // Micro 4-point glint right on the comet head
      float hax = abs(p.x - 0.42);
      float hay = abs(p.y);
      float headGlint = (exp(-hay / 0.055) * exp(-hax / 0.24) + exp(-hax / 0.055) * exp(-hay / 0.28)) * 0.55;

      float tailProg = smoothstep(-0.98, 0.42, p.x);
      float tailMask = tailProg * (1.0 - smoothstep(0.34, 0.96, p.x));
      float tc = abs(p.y) / mix(0.055, 0.17, tailProg);
      float tailCore = exp(-(tc * tc)) * tailMask;
      float tailHalo = exp(-safePow(abs(p.y) / 0.42, 1.55)) * tailMask * (1.0 - smoothstep(0.45, 1.0, abs(p.x)));
      float tailShimmer = 0.80 + 0.20 * sin(p.x * 16.0 - uTime * mix(12.0, 2.5, uReduced) + seed * 41.0);
      vec3 tailCol = mix(outerCol, accent, tailProg);

      col =
        coreCol * (head * 1.38 + headGlint + tailCore * 0.82 * tailShimmer) +
        tailCol * (tailHalo * 0.78 * tailShimmer + head * 0.38);
    } else {
      // Inward-streaming charge mote (needle streak aimed straight into the fingertip)
      float tailMask = smoothstep(-0.98, 0.45, p.x) * (1.0 - smoothstep(0.35, 0.98, p.x));
      float sc = abs(p.y) / 0.11;
      float spine = exp(-(sc * sc)) * tailMask;
      float halo = exp(-safePow(abs(p.y) / 0.38, 1.6)) * tailMask * bounds;
      float hr = length(vec2((p.x - 0.35) * 1.4, p.y * 1.8)) / 0.22;
      float head = exp(-(hr * hr));
      col = coreCol * (head * 1.15 + spine * 0.75) + accent * (halo * 0.72);
    }

    col *= alpha;
    gl_FragColor = packLuminous(col);
  }
`

// Pass F: Contracting charge energy rings + expanding firework burst flash & shockwave rings
const RING_VERT = /* glsl */ `
  attribute vec2 aLocal;
  attribute vec4 aRing; // x: inkId, y: progress (0..1), z: intensity, w: mode (0=chargeRing, 1=burstRing)

  varying vec2 vLocal;
  varying vec4 vRing;

  void main() {
    vLocal = aLocal;
    vRing = aRing;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const RING_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uReduced;

  varying vec2 vLocal;
  varying vec4 vRing;

  ${GLSL_COMMON}

  void main() {
    vec2 p = vLocal;
    float r = length(p);
    if (r >= 1.0) discard;

    float inkId = vRing.x;
    float progress = vRing.y;
    float intensity = vRing.z;
    float mode = vRing.w;

    float angle = atan(p.y, p.x + 0.0001);
    float prismRate = mix(0.22, 0.05, uReduced);
    float gradPhase = angle * 0.15915 + progress * 0.45 - uTime * prismRate;

    vec3 coreCol, primaryCol, secondaryCol, outerCol;
    getInkPalette(inkId, gradPhase, coreCol, primaryCol, secondaryCol, outerCol);

    float bounds = 1.0 - smoothstep(0.72, 1.0, r);
    vec3 col = vec3(0.0);

    if (mode < 0.5) {
      // Contracting luminous gathering ring
      float ringRadius = mix(0.86, 0.12, progress);
      float ringThick = mix(0.055, 0.028, progress);
      float d = abs(r - ringRadius);
      float dc = d / ringThick;
      float ringCore = exp(-(dc * dc));
      float ringHalo = exp(-safePow(d / (ringThick * 3.2), 1.6)) * bounds;
      float swirlRate = mix(2.4, 0.5, uReduced);
      float arcShimmer = 0.70 + 0.30 * sin(angle * 4.0 + uTime * swirlRate + progress * 6.28);
      float fade = smoothstep(0.0, 0.18, progress) * (1.0 - smoothstep(0.72, 1.0, progress));
      col = (coreCol * ringCore * 0.85 + mix(primaryCol, secondaryCol, progress) * ringHalo * 0.65) * arcShimmer * fade * intensity;
    } else {
      // Brief expanding firework shockwave ring + central 4-point ignition flash
      float rem = max(1.0 - progress, 0.0);
      float ringRadius = mix(0.08, 0.90, 1.0 - safePow(rem, 2.2));
      float d = abs(r - ringRadius);
      float dc = d / 0.032;
      float ringCore = exp(-(dc * dc));
      float ringHalo = exp(-safePow(d / 0.14, 1.5)) * bounds;
      float ringFade = smoothstep(0.0, 0.08, progress) * safePow(rem, 1.6) * step(0.001, rem);

      // Fast bright ignition flash in the first ~45% of burst life
      float ff = max(1.0 - progress * 2.1, 0.0);
      float flashFade = ff * ff;
      float ax = abs(p.x);
      float ay = abs(p.y);
      float flashRays = (exp(-ay / 0.024) * exp(-ax / 0.62) + exp(-ax / 0.024) * exp(-ay / 0.62)) * bounds;
      float fr = r / 0.18;
      float flashCore = exp(-(fr * fr));

      float shimmer = 0.78 + 0.22 * sin(angle * 8.0 + progress * 5.0);
      col =
        (coreCol * ringCore * 0.78 + mix(primaryCol, secondaryCol, progress) * ringHalo * 0.68 + outerCol * ringHalo * 0.25) * ringFade * shimmer +
        (coreCol * (flashCore * 1.35 + flashRays * 1.05) + primaryCol * (flashRays * 0.45 + flashCore * 0.45)) * flashFade;
      col *= intensity;
    }

    gl_FragColor = packLuminous(col);
  }
`

// Pass G: Bright elegant 4-point fingertip cursor starflare with vivid charging aura
const CURSOR_VERT = /* glsl */ `
  attribute vec2 aLocal;
  varying vec2 vLocal;

  void main() {
    vLocal = aLocal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const CURSOR_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uReduced;
  uniform float uInkId;
  uniform float uCharge;
  uniform float uOpacity;

  varying vec2 vLocal;

  ${GLSL_COMMON}

  void main() {
    vec2 p = vLocal;
    float r = length(p);
    if (r >= 1.0 || uOpacity <= 0.002) discard;

    float bounds = 1.0 - smoothstep(0.62, 1.0, r);
    float c = clamp(uCharge, 0.0, 1.0);

    // Subtle energetic rotation only as charge builds
    float spin = mix(0.0, sin(uTime * mix(2.6, 0.5, uReduced)) * 0.14 * c + c * 0.35, 1.0 - uReduced * 0.65);
    float cs = cos(spin);
    float sn = sin(spin);
    vec2 rp = mat2(cs, -sn, sn, cs) * p;

    float prismRate = mix(0.20, 0.045, uReduced);
    float angle = atan(rp.y, rp.x + 0.0001);
    float gradPhase = angle * 0.15915 + r * 0.35 - uTime * prismRate;

    vec3 coreCol, primaryCol, secondaryCol, outerCol;
    getInkPalette(uInkId, gradPhase, coreCol, primaryCol, secondaryCol, outerCol);

    float ax = abs(rp.x);
    float ay = abs(rp.y);

    // Primary razor-crisp horizontal & vertical 4-point starflare rays
    float rayLen = 0.46 + 0.20 * c;
    float rayWidth = 0.014 + 0.010 * c;
    float rayH = exp(-ay / rayWidth) * exp(-ax / rayLen);
    float rayV = exp(-ax / rayWidth) * exp(-ay / rayLen);

    // Ultra-crisp incandescent inner needle blades
    float needleH = exp(-ay / 0.0065) * exp(-ax / (0.28 + 0.16 * c));
    float needleV = exp(-ax / 0.0065) * exp(-ay / (0.28 + 0.16 * c));
    float primaryRays = (rayH + rayV) * bounds;
    float needles = (needleH + needleV) * bounds;

    // Delicate 45-degree secondary diamond glints that blossom during charge
    vec2 dp = vec2(rp.x + rp.y, rp.x - rp.y) * 0.70710678;
    float diagLen = 0.14 + 0.18 * c;
    float diagRays = (exp(-abs(dp.y) / 0.018) * exp(-abs(dp.x) / diagLen)
                   + exp(-abs(dp.x) / 0.018) * exp(-abs(dp.y) / diagLen)) * bounds * (0.25 + 0.70 * c);

    // Jewel-like warm white core + multi-stop ambient halo
    float pulseFreq = mix(5.5, 1.2, uReduced);
    float pulse = 1.0 + (0.06 + 0.14 * c) * sin(uTime * pulseFreq);
    float hc = r / (0.068 + 0.042 * c);
    float hotCore = exp(-(hc * hc));
    float innerHalo = exp(-safePow(r / (0.20 + 0.10 * c), 1.65));
    float outerAura = exp(-safePow(r / (0.54 + 0.16 * c), 1.45)) * bounds;

    // Tight radiant energy collar hugging the core when charge is high
    float collarR = mix(0.32, 0.17, c);
    float cd = abs(r - collarR) / 0.026;
    float collar = exp(-(cd * cd)) * smoothstep(0.08, 0.85, c) * bounds;

    vec3 col =
      outerCol * (outerAura * (0.24 + 0.36 * c)) +
      secondaryCol * (outerAura * (0.18 + 0.24 * c) + diagRays * 0.42) +
      primaryCol * (innerHalo * (0.78 + 0.45 * c) + primaryRays * 0.55 + collar * 0.72) +
      coreCol * (hotCore * (1.28 + 0.42 * c) + needles * 1.05 + primaryRays * 0.52 + diagRays * 0.36 + collar * 0.55);

    col *= pulse * uOpacity;
    gl_FragColor = packLuminous(col);
  }
`

function createLuminousMaterial(
  vertexShader: string,
  fragmentShader: string,
  uniforms: ShaderMaterial['uniforms'],
): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    blendEquationAlpha: AddEquation,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneMinusSrcAlphaFactor,
  })
}

function writeQuadIndices(indices: Uint16Array, quadCount: number, first = 0, offset = 0): void {
  for (let i = 0; i < quadCount; i++) {
    const v = (first + i) * 4
    const idx = offset + i * 6
    indices[idx] = v
    indices[idx + 1] = v + 1
    indices[idx + 2] = v + 2
    indices[idx + 3] = v
    indices[idx + 4] = v + 2
    indices[idx + 5] = v + 3
  }
}

export function createPaint(reduced: boolean): Paint {
  const group = new Group()
  group.name = 'paint-your-sky'

  const rng = createRng(20270101)

  let width = 1280
  let height = 720
  let pxScale = 1
  let elapsed = 0
  let disposed = false

  // Retained stroke state (max 32 strokes, normalized coordinates)
  const strokes: StrokeRecord[] = []
  let activeStroke: StrokeRecord | null = null
  let nextStrokeId = 1
  let lastMoveTime = 0
  let sparkCarry = 0

  // Cursor state
  let cursorOpacity = 0
  let cursorWorldX = width * 0.5
  let cursorWorldY = height * 0.5
  let cursorHasPos = false
  let smoothedCharge = 0

  // Shared uniforms
  const uTime = { value: 0 }
  const uReduced = { value: reduced ? 1 : 0 }
  const uPxScale = { value: 1 }

  // =========================================================================
  // PASS A: Main Multi-Brush Luminous Ribbon Pool
  // =========================================================================
  const ribbonPos = new Float32Array(MAX_RIBBON_VERTS * 3)
  const ribbonUv = new Float32Array(MAX_RIBBON_VERTS * 4)
  const ribbonMeta = new Float32Array(MAX_RIBBON_VERTS * 4)
  const ribbonBrush = new Float32Array(MAX_RIBBON_VERTS * 4)
  const ribbonIndices = new Uint16Array(MAX_RIBBON_INDICES)

  const ribbonPosAttr = new BufferAttribute(ribbonPos, 3).setUsage(DynamicDrawUsage)
  const ribbonUvAttr = new BufferAttribute(ribbonUv, 4).setUsage(DynamicDrawUsage)
  const ribbonMetaAttr = new BufferAttribute(ribbonMeta, 4).setUsage(DynamicDrawUsage)
  const ribbonBrushAttr = new BufferAttribute(ribbonBrush, 4).setUsage(DynamicDrawUsage)
  const ribbonIndexAttr = new BufferAttribute(ribbonIndices, 1).setUsage(DynamicDrawUsage)

  const ribbonGeo = new BufferGeometry()
  ribbonGeo.setAttribute('position', ribbonPosAttr)
  ribbonGeo.setAttribute('aUv', ribbonUvAttr)
  ribbonGeo.setAttribute('aMeta', ribbonMetaAttr)
  ribbonGeo.setAttribute('aBrush', ribbonBrushAttr)
  ribbonGeo.setIndex(ribbonIndexAttr)
  ribbonGeo.setDrawRange(0, 0)

  const ribbonMat = createLuminousMaterial(RIBBON_VERT, RIBBON_FRAG, {
    uTime,
    uReduced,
    uPxScale,
  })
  const ribbonMesh = new Mesh(ribbonGeo, ribbonMat)
  ribbonMesh.frustumCulled = false
  ribbonMesh.renderOrder = 2
  ribbonMesh.visible = false
  group.add(ribbonMesh)

  // =========================================================================
  // PASS B: Drifting Edge Filament Pool
  // =========================================================================
  const filPos = new Float32Array(MAX_FILAMENT_VERTS * 3)
  const filUv = new Float32Array(MAX_FILAMENT_VERTS * 4)
  const filMeta = new Float32Array(MAX_FILAMENT_VERTS * 4)
  const filNormal = new Float32Array(MAX_FILAMENT_VERTS * 2)
  const filIndices = new Uint16Array(MAX_FILAMENT_INDICES)

  const filPosAttr = new BufferAttribute(filPos, 3).setUsage(DynamicDrawUsage)
  const filUvAttr = new BufferAttribute(filUv, 4).setUsage(DynamicDrawUsage)
  const filMetaAttr = new BufferAttribute(filMeta, 4).setUsage(DynamicDrawUsage)
  const filNormalAttr = new BufferAttribute(filNormal, 2).setUsage(DynamicDrawUsage)
  const filIndexAttr = new BufferAttribute(filIndices, 1).setUsage(DynamicDrawUsage)

  const filGeo = new BufferGeometry()
  filGeo.setAttribute('position', filPosAttr)
  filGeo.setAttribute('aUv', filUvAttr)
  filGeo.setAttribute('aMeta', filMetaAttr)
  filGeo.setAttribute('aNormal', filNormalAttr)
  filGeo.setIndex(filIndexAttr)
  filGeo.setDrawRange(0, 0)

  const filMat = createLuminousMaterial(FILAMENT_VERT, FILAMENT_FRAG, {
    uTime,
    uReduced,
  })
  const filMesh = new Mesh(filGeo, filMat)
  filMesh.frustumCulled = false
  filMesh.renderOrder = 1
  filMesh.visible = false
  group.add(filMesh)

  // =========================================================================
  // PASS C: Stroke-Attached Glinting Stars, Constellation Nodes & Dots Pool
  // =========================================================================
  const starPos = new Float32Array(MAX_STROKE_STARS * 4 * 3)
  const starLocal = new Float32Array(MAX_STROKE_STARS * 4 * 2)
  const starInfo = new Float32Array(MAX_STROKE_STARS * 4 * 4)
  const starIndices = new Uint16Array(MAX_STROKE_STARS * 6)
  const starIndexAttr = new BufferAttribute(starIndices, 1).setUsage(DynamicDrawUsage)

  const starPosAttr = new BufferAttribute(starPos, 3).setUsage(DynamicDrawUsage)
  const starLocalAttr = new BufferAttribute(starLocal, 2).setUsage(DynamicDrawUsage)
  const starInfoAttr = new BufferAttribute(starInfo, 4).setUsage(DynamicDrawUsage)

  const starGeo = new BufferGeometry()
  starGeo.setAttribute('position', starPosAttr)
  starGeo.setAttribute('aLocal', starLocalAttr)
  starGeo.setAttribute('aInfo', starInfoAttr)
  starGeo.setIndex(starIndexAttr)
  starGeo.setDrawRange(0, 0)

  const starMat = createLuminousMaterial(STROKE_STAR_VERT, STROKE_STAR_FRAG, {
    uTime,
    uReduced,
  })
  const starMesh = new Mesh(starGeo, starMat)
  starMesh.frustumCulled = false
  starMesh.renderOrder = 3
  starMesh.visible = false
  group.add(starMesh)
  for (const mesh of [ribbonMesh, filMesh, starMesh]) mesh.layers.enable(PRINT_LAYER)

  // =========================================================================
  // PASS D: Dynamic Peeling Sparks, Fast-Motion Comets & Firework Pool
  // =========================================================================
  const maxSparks = reduced ? 280 : 620
  const sparks: SparkParticle[] = Array.from({ length: maxSparks }, () => ({
    active: false,
    x: 0,
    y: 0,
    z: Z_SPARK_MIN,
    vx: 0,
    vy: 0,
    age: 0,
    life: 1,
    size: 8,
    stretch: 1,
    drag: 2,
    gravity: 0,
    inkId: 0,
    hueMix: 0,
    kind: 0,
    seed: 0,
    angle: 0,
    spin: 0,
  }))
  let sparkCursor = 0

  const sparkPos = new Float32Array(maxSparks * 4 * 3)
  const sparkLocal = new Float32Array(maxSparks * 4 * 2)
  const sparkData = new Float32Array(maxSparks * 4 * 4)
  const sparkExtra = new Float32Array(maxSparks * 4 * 2)
  const sparkIndices = new Uint16Array(maxSparks * 6)
  writeQuadIndices(sparkIndices, maxSparks)

  const sparkPosAttr = new BufferAttribute(sparkPos, 3).setUsage(DynamicDrawUsage)
  const sparkLocalAttr = new BufferAttribute(sparkLocal, 2).setUsage(DynamicDrawUsage)
  const sparkDataAttr = new BufferAttribute(sparkData, 4).setUsage(DynamicDrawUsage)
  const sparkExtraAttr = new BufferAttribute(sparkExtra, 2).setUsage(DynamicDrawUsage)

  const sparkGeo = new BufferGeometry()
  sparkGeo.setAttribute('position', sparkPosAttr)
  sparkGeo.setAttribute('aLocal', sparkLocalAttr)
  sparkGeo.setAttribute('aData', sparkDataAttr)
  sparkGeo.setAttribute('aExtra', sparkExtraAttr)
  sparkGeo.setIndex(new BufferAttribute(sparkIndices, 1))
  sparkGeo.setDrawRange(0, 0)

  const sparkMat = createLuminousMaterial(SPARK_VERT, SPARK_FRAG, {
    uTime,
    uReduced,
  })
  const sparkMesh = new Mesh(sparkGeo, sparkMat)
  sparkMesh.frustumCulled = false
  sparkMesh.renderOrder = 4
  sparkMesh.visible = false
  group.add(sparkMesh)

  // =========================================================================
  // PASS E: Charge Inward-Gathering Energy Motes Pool
  // =========================================================================
  const maxChargeMotes = reduced ? 24 : 56
  const chargeMotes: ChargeMote[] = Array.from({ length: maxChargeMotes }, (_, idx) => ({
    phase: idx / maxChargeMotes,
    speed: 0.65 + rng() * 0.75,
    angle: rng() * Math.PI * 2,
    swirl: (rng() < 0.5 ? -1 : 1) * (0.45 + rng() * 0.95),
    outerRadius: 68 + rng() * 105,
    size: 7 + rng() * 9,
    seed: rng(),
  }))

  const cmPos = new Float32Array(maxChargeMotes * 4 * 3)
  const cmLocal = new Float32Array(maxChargeMotes * 4 * 2)
  const cmData = new Float32Array(maxChargeMotes * 4 * 4)
  const cmExtra = new Float32Array(maxChargeMotes * 4 * 2)
  const cmIndices = new Uint16Array(maxChargeMotes * 6)
  writeQuadIndices(cmIndices, maxChargeMotes)

  const cmPosAttr = new BufferAttribute(cmPos, 3).setUsage(DynamicDrawUsage)
  const cmLocalAttr = new BufferAttribute(cmLocal, 2).setUsage(DynamicDrawUsage)
  const cmDataAttr = new BufferAttribute(cmData, 4).setUsage(DynamicDrawUsage)
  const cmExtraAttr = new BufferAttribute(cmExtra, 2).setUsage(DynamicDrawUsage)

  const cmGeo = new BufferGeometry()
  cmGeo.setAttribute('position', cmPosAttr)
  cmGeo.setAttribute('aLocal', cmLocalAttr)
  cmGeo.setAttribute('aData', cmDataAttr)
  cmGeo.setAttribute('aExtra', cmExtraAttr)
  cmGeo.setIndex(new BufferAttribute(cmIndices, 1))
  cmGeo.setDrawRange(0, 0)

  const cmMesh = new Mesh(cmGeo, sparkMat)
  cmMesh.frustumCulled = false
  cmMesh.renderOrder = 5
  cmMesh.visible = false
  group.add(cmMesh)

  // =========================================================================
  // PASS F: Charge Contracting Rings & Expanding Burst Shockwave Rings
  // =========================================================================
  const burstRings: BurstRing[] = Array.from({ length: MAX_BURST_RINGS }, () => ({
    active: false,
    x: 0,
    y: 0,
    age: 0,
    life: 0.55,
    maxRadius: 150,
    inkId: 0,
    seed: 0,
  }))
  let burstRingCursor = 0

  const ringPos = new Float32Array(MAX_TOTAL_RINGS * 4 * 3)
  const ringLocal = new Float32Array(MAX_TOTAL_RINGS * 4 * 2)
  const ringInfo = new Float32Array(MAX_TOTAL_RINGS * 4 * 4)
  const ringIndices = new Uint16Array(MAX_TOTAL_RINGS * 6)
  writeQuadIndices(ringIndices, MAX_TOTAL_RINGS)

  const ringPosAttr = new BufferAttribute(ringPos, 3).setUsage(DynamicDrawUsage)
  const ringLocalAttr = new BufferAttribute(ringLocal, 2).setUsage(DynamicDrawUsage)
  const ringInfoAttr = new BufferAttribute(ringInfo, 4).setUsage(DynamicDrawUsage)

  const ringGeo = new BufferGeometry()
  ringGeo.setAttribute('position', ringPosAttr)
  ringGeo.setAttribute('aLocal', ringLocalAttr)
  ringGeo.setAttribute('aRing', ringInfoAttr)
  ringGeo.setIndex(new BufferAttribute(ringIndices, 1))
  ringGeo.setDrawRange(0, 0)

  const ringMat = createLuminousMaterial(RING_VERT, RING_FRAG, {
    uTime,
    uReduced,
  })
  const ringMesh = new Mesh(ringGeo, ringMat)
  ringMesh.frustumCulled = false
  ringMesh.renderOrder = 5
  ringMesh.visible = false
  group.add(ringMesh)

  // =========================================================================
  // PASS G: Fingertip 4-Point Cursor Starflare
  // =========================================================================
  const cursorPos = new Float32Array(4 * 3)
  const cursorLocal = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1])
  const cursorIndices = new Uint16Array([0, 1, 2, 0, 2, 3])

  const cursorPosAttr = new BufferAttribute(cursorPos, 3).setUsage(DynamicDrawUsage)
  const cursorGeo = new BufferGeometry()
  cursorGeo.setAttribute('position', cursorPosAttr)
  cursorGeo.setAttribute('aLocal', new BufferAttribute(cursorLocal, 2))
  cursorGeo.setIndex(new BufferAttribute(cursorIndices, 1))

  const uCursorInk = { value: 0 }
  const uCursorCharge = { value: 0 }
  const uCursorOpacity = { value: 0 }
  const cursorMat = createLuminousMaterial(CURSOR_VERT, CURSOR_FRAG, {
    uTime,
    uReduced,
    uInkId: uCursorInk,
    uCharge: uCursorCharge,
    uOpacity: uCursorOpacity,
  })
  const cursorMesh = new Mesh(cursorGeo, cursorMat)
  cursorMesh.frustumCulled = false
  cursorMesh.renderOrder = 6
  cursorMesh.visible = false
  group.add(cursorMesh)

  // =========================================================================
  // Reusable Scratch Buffers for Allocation-Free Stroke Tessellation
  // =========================================================================
  const nodeX = new Float32Array(MAX_NODES_PER_STROKE)
  const nodeY = new Float32Array(MAX_NODES_PER_STROKE)
  const nodeS = new Float32Array(MAX_NODES_PER_STROKE)
  const nodeSpeed = new Float32Array(MAX_NODES_PER_STROKE)
  const nodeNx = new Float32Array(MAX_NODES_PER_STROKE)
  const nodeNy = new Float32Array(MAX_NODES_PER_STROKE)
  const bendScale = new Float32Array(MAX_NODES_PER_STROKE)
  const bendScaleNeg = new Float32Array(MAX_NODES_PER_STROKE)
  const bendScalePos = new Float32Array(MAX_NODES_PER_STROKE)
  const nodeCurv = new Float32Array(MAX_NODES_PER_STROKE)

  const anchorX = new Float32Array(MAX_CONSTELLATION_ANCHORS)
  const anchorY = new Float32Array(MAX_CONSTELLATION_ANCHORS)
  const anchorS = new Float32Array(MAX_CONSTELLATION_ANCHORS)

  function updateScale(): void {
    pxScale = clamp(Math.min(width, height) / 820, 0.72, 1.38)
    uPxScale.value = pxScale
  }

  function toWorldX(nx: number): number {
    return nx * width
  }

  function toWorldY(ny: number): number {
    return (1 - ny) * height
  }

  function sanitizePoint(p: Point): Point | null {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null
    return { x: p.x, y: p.y }
  }

  function writeRotatedQuad(
    posArr: Float32Array,
    localArr: Float32Array,
    quadIdx: number,
    cx: number,
    cy: number,
    cz: number,
    halfW: number,
    halfH: number,
    angle: number,
  ): void {
    const cs = Math.cos(angle)
    const sn = Math.sin(angle)
    const rxX = cs * halfW
    const rxY = sn * halfW
    const ryX = -sn * halfH
    const ryY = cs * halfH

    const pBase = quadIdx * 12
    // v0 (-1, -1)
    posArr[pBase] = cx - rxX - ryX
    posArr[pBase + 1] = cy - rxY - ryY
    posArr[pBase + 2] = cz
    // v1 (+1, -1)
    posArr[pBase + 3] = cx + rxX - ryX
    posArr[pBase + 4] = cy + rxY - ryY
    posArr[pBase + 5] = cz
    // v2 (+1, +1)
    posArr[pBase + 6] = cx + rxX + ryX
    posArr[pBase + 7] = cy + rxY + ryY
    posArr[pBase + 8] = cz
    // v3 (-1, +1)
    posArr[pBase + 9] = cx - rxX + ryX
    posArr[pBase + 10] = cy - rxY + ryY
    posArr[pBase + 11] = cz

    const lBase = quadIdx * 8
    localArr[lBase] = -1
    localArr[lBase + 1] = -1
    localArr[lBase + 2] = 1
    localArr[lBase + 3] = -1
    localArr[lBase + 4] = 1
    localArr[lBase + 5] = 1
    localArr[lBase + 6] = -1
    localArr[lBase + 7] = 1
  }

  // Sparse anchor star extraction for Constellation brush (allocation-free)
  function extractConstellationAnchors(samples: StrokeSample[]): number {
    const count = samples.length
    if (count === 0) return 0

    let aCount = 0
    let lastX = toWorldX(samples[0].x)
    let lastY = toWorldY(samples[0].y)
    let arc = 0
    anchorX[aCount] = lastX
    anchorY[aCount] = lastY
    anchorS[aCount] = 0
    aCount++

    if (count === 1) return aCount

    const baseStep = 74 * pxScale
    const cornerStep = 44 * pxScale
    let prevDx = 0
    let prevDy = 0
    let hasDir = false

    for (let i = 1; i < count && aCount < MAX_CONSTELLATION_ANCHORS - 1; i++) {
      const wx = toWorldX(samples[i].x)
      const wy = toWorldY(samples[i].y)
      const dx = wx - lastX
      const dy = wy - lastY
      const dist = Math.hypot(dx, dy)
      if (dist < cornerStep) continue

      let sharpCorner = false
      if (hasDir && dist >= cornerStep) {
        const dot = (dx * prevDx + dy * prevDy) / dist
        if (dot < 0.78) sharpCorner = true
      }

      if (dist >= baseStep || sharpCorner) {
        arc += dist
        anchorX[aCount] = wx
        anchorY[aCount] = wy
        anchorS[aCount] = arc
        prevDx = dx / dist
        prevDy = dy / dist
        hasDir = true
        lastX = wx
        lastY = wy
        aCount++
      }
    }

    // Always anchor the endpoint if distinct enough from the previous star
    const endX = toWorldX(samples[count - 1].x)
    const endY = toWorldY(samples[count - 1].y)
    const endDist = Math.hypot(endX - lastX, endY - lastY)
    if (endDist >= 16 * pxScale && aCount < MAX_CONSTELLATION_ANCHORS) {
      arc += endDist
      anchorX[aCount] = endX
      anchorY[aCount] = endY
      anchorS[aCount] = arc
      aCount++
    }

    return aCount
  }

  // Catmull-Rom smooth tessellation of one stroke into reusable scratch arrays
  function tessellateStroke(samples: StrokeSample[], pinchRadiusPx: number): number {
    const count = samples.length
    if (count < 2) return 0

    // Compute approximate pixel length first to budget subdivision steps cleanly
    let approxLen = 0
    for (let i = 1; i < count; i++) {
      const dx = (samples[i].x - samples[i - 1].x) * width
      const dy = (samples[i].y - samples[i - 1].y) * height
      approxLen += Math.hypot(dx, dy)
    }

    const segCount = count - 1
    const maxStepsPerSeg = Math.max(1, Math.floor((MAX_NODES_PER_STROKE - 1) / segCount))
    const targetStepPx = Math.max(6.5 * pxScale, approxLen / (MAX_NODES_PER_STROKE - 2))

    let n = 0
    let arc = 0

    for (let i = 0; i < segCount; i++) {
      const p0 = samples[i > 0 ? i - 1 : 0]
      const p1 = samples[i]
      const p2 = samples[i + 1]
      const p3 = samples[i + 2 < count ? i + 2 : count - 1]

      const x0 = toWorldX(p0.x)
      const y0 = toWorldY(p0.y)
      const x1 = toWorldX(p1.x)
      const y1 = toWorldY(p1.y)
      const x2 = toWorldX(p2.x)
      const y2 = toWorldY(p2.y)
      const x3 = toWorldX(p3.x)
      const y3 = toWorldY(p3.y)

      const segDist = Math.hypot(x2 - x1, y2 - y1)
      const steps = clamp(Math.ceil(segDist / targetStepPx), 1, maxStepsPerSeg)
      const startStep = i === 0 ? 0 : 1

      for (let st = startStep; st <= steps; st++) {
        if (n >= MAX_NODES_PER_STROKE) break
        const t = st / steps
        const t2 = t * t
        const t3 = t2 * t

        // Uniform Catmull-Rom spline with gentle tension (0.5)
        const wx =
          0.5 *
          (2 * x1 +
            (-x0 + x2) * t +
            (2 * x0 - 5 * x1 + 4 * x2 - x3) * t2 +
            (-x0 + 3 * x1 - 3 * x2 + x3) * t3)
        const wy =
          0.5 *
          (2 * y1 +
            (-y0 + y2) * t +
            (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 +
            (-y0 + 3 * y1 - 3 * y2 + y3) * t3)

        if (n > 0) {
          arc += Math.hypot(wx - nodeX[n - 1], wy - nodeY[n - 1])
        }
        nodeX[n] = wx
        nodeY[n] = wy
        nodeS[n] = arc
        nodeSpeed[n] = p1.speed + (p2.speed - p1.speed) * t
        n++
      }
      if (n >= MAX_NODES_PER_STROKE) break
    }

    if (n < 2) return 0

    // Compute smooth unit normals and signed curvature proxy along nodes
    let prevTx = 1
    let prevTy = 0
    for (let i = 0; i < n; i++) {
      const iPrev = i > 0 ? i - 1 : 0
      const iNext = i < n - 1 ? i + 1 : n - 1
      let tx = nodeX[iNext] - nodeX[iPrev]
      let ty = nodeY[iNext] - nodeY[iPrev]
      const len = Math.hypot(tx, ty)
      if (len > 1e-4) {
        tx /= len
        ty /= len
      } else {
        tx = prevTx
        ty = prevTy
      }
      nodeNx[i] = -ty
      nodeNy[i] = tx
      nodeCurv[i] = i > 0 ? clamp(prevTx * ty - prevTy * tx, -1, 1) : 0
      prevTx = tx
      prevTy = ty
    }

    // Wide ribbons fold through their own centre when a stroke turns more
    // tightly than its width. Track both symmetric and per-side inner bend
    // limits so tight bends never invert triangles on the concave side.
    bendScale.fill(1, 0, n)
    bendScaleNeg.fill(1, 0, n)
    bendScalePos.fill(1, 0, n)
    const pinchR = pinchRadiusPx * pxScale
    const spreadR = Math.max(38 * pxScale, pinchR * 0.95)
    for (let i = 1; i < n; i++) {
      const turn = Math.hypot(nodeNx[i] - nodeNx[i - 1], nodeNy[i] - nodeNy[i - 1])
      const radius = (nodeS[i] - nodeS[i - 1]) / Math.max(0.001, turn)
      if (radius >= pinchR) continue
      const limit = Math.max(0.045, radius / pinchR)
      const cross = nodeNx[i - 1] * nodeNy[i] - nodeNy[i - 1] * nodeNx[i]
      const pinchBoth = Math.abs(cross) < 1e-4 && turn > 0.5
      const innerSide = pinchBoth ? null : cross > 0 ? bendScalePos : bendScaleNeg
      for (let j = i - 1; j >= 0; j--) {
        const d = nodeS[i - 1] - nodeS[j]
        if (d >= spreadR) break
        const bound = limit + d / spreadR
        if (bound < bendScale[j]) bendScale[j] = bound
        if (pinchBoth) {
          if (bound < bendScaleNeg[j]) bendScaleNeg[j] = bound
          if (bound < bendScalePos[j]) bendScalePos[j] = bound
        } else if (innerSide && bound < innerSide[j]) {
          innerSide[j] = bound
        }
      }
      for (let j = i; j < n; j++) {
        const d = nodeS[j] - nodeS[i]
        if (d >= spreadR) break
        const bound = limit + d / spreadR
        if (bound < bendScale[j]) bendScale[j] = bound
        if (pinchBoth) {
          if (bound < bendScaleNeg[j]) bendScaleNeg[j] = bound
          if (bound < bendScalePos[j]) bendScalePos[j] = bound
        } else if (innerSide && bound < innerSide[j]) {
          innerSide[j] = bound
        }
      }
    }
    return n
  }

  // Vertices live in 32 reusable slots. Only the compact index lists move
  // when the oldest stroke leaves, preserving draw order and one draw per pass.
  const ribbonSlot = MAX_RIBBON_VERTS / MAX_STROKES // up to 190 node pairs
  const filamentSlot = MAX_FILAMENT_VERTS / MAX_STROKES // two strands of <=110 pairs
  const starSlot = MAX_STROKE_STARS / MAX_STROKES // up to 30 stars
  const offsets = [{ rIdx: 0, fIdx: 0, sIdx: 0 }]
  let head = 0
  let shifted = false
  let dirtyFrom = Infinity

  function invalidate(from = 0): void {
    dirtyFrom = Math.min(dirtyFrom, from)
  }

  function evictOldest(): void {
    strokes.shift()
    head = (head + 1) % MAX_STROKES
    const valid = Math.min(MAX_STROKES, dirtyFrom)
    if (!valid) return
    const removed = offsets[1]
    const end = offsets[valid]
    ribbonIndices.copyWithin(0, removed.rIdx, end.rIdx)
    filIndices.copyWithin(0, removed.fIdx, end.fIdx)
    starIndices.copyWithin(0, removed.sIdx, end.sIdx)
    for (let i = 1; i < valid; i++) {
      const src = offsets[i + 1]
      offsets[i] = { rIdx: src.rIdx - removed.rIdx, fIdx: src.fIdx - removed.fIdx, sIdx: src.sIdx - removed.sIdx }
    }
    shifted = true
    dirtyFrom = valid - 1
  }

  function upload(attr: BufferAttribute, start: number, end: number): void {
    if (end <= start) return
    attr.clearUpdateRanges()
    attr.addUpdateRange(start * attr.itemSize, (end - start) * attr.itemSize)
    attr.needsUpdate = true
  }

  function rebuildStrokes(): void {
    const totalStrokes = strokes.length
    const first = Math.min(dirtyFrom, totalStrokes)
    const base = offsets[first]
    let { rIdx, fIdx, sIdx } = base
    let rVert = 0, fVert = 0, sQuad = 0
    let rStart = Infinity, fStart = Infinity, sStart = Infinity
    let rEnd = 0, fEnd = 0, sEnd = 0
    dirtyFrom = Infinity

    // Record ranges after each pass, including early exits for dots.
    function finishSlot(slot: number) {
      const firstStar = slot * starSlot
      writeQuadIndices(starIndices, sQuad - firstStar, firstStar, sIdx)
      sIdx += (sQuad - firstStar) * 6
      if (rVert > slot * ribbonSlot) {
        rStart = Math.min(rStart, slot * ribbonSlot)
        rEnd = Math.max(rEnd, rVert)
      }
      if (fVert > slot * filamentSlot) {
        fStart = Math.min(fStart, slot * filamentSlot)
        fEnd = Math.max(fEnd, fVert)
      }
      if (sQuad > firstStar) {
        sStart = Math.min(sStart, firstStar)
        sEnd = Math.max(sEnd, sQuad)
      }
    }
    for (let si = first; si < totalStrokes; si++) {
      const slot = (head + si) % MAX_STROKES
      if (si > first) finishSlot((slot + MAX_STROKES - 1) % MAX_STROKES)
      offsets[si] = { rIdx, fIdx, sIdx }
      rVert = slot * ribbonSlot
      fVert = slot * filamentSlot
      sQuad = slot * starSlot
      const stroke = strokes[si]
      const samples = stroke.fitted ?? stroke.samples
      if (samples.length === 0) continue

      const brushId = stroke.brushId
      // Base depth per stroke kept strictly within [Z_STROKE_MIN, Z_STROKE_MAX]
      const zBase = Z_STROKE_MIN + 4 + (si / Math.max(MAX_STROKES - 1, 1)) * 56

      // =====================================================================
      // BRUSH 3: CONSTELLATION — Sparse bright stars + pulsing straight lines
      // =====================================================================
      if (brushId === 3) {
        const aCount = extractConstellationAnchors(samples)
        if (aCount <= 1) {
          // Single-point constellation star
          if (sQuad < MAX_STROKE_STARS) {
            const cx = anchorX[0]
            const cy = anchorY[0]
            const cz = clamp(zBase + 2.5, Z_STROKE_MIN, Z_STROKE_MAX)
            const radius = 32 * pxScale
            writeRotatedQuad(starPos, starLocal, sQuad, cx, cy, cz, radius, radius, 0)
            const iBase = sQuad * 16
            const phase = stroke.seed * 29.0
            for (let k = 0; k < 4; k++) {
              starInfo[iBase + k * 4] = stroke.inkId
              starInfo[iBase + k * 4 + 1] = 3 // constellation hero star
              starInfo[iBase + k * 4 + 2] = phase
              starInfo[iBase + k * 4 + 3] = 1.9
            }
            sQuad++
          }
          continue
        }

        // Straight pulsing thin connecting lines (Pass A)
        const lineHalfW = 10.5 * pxScale
        for (let a = 0; a < aCount - 1; a++) {
          if (rVert + 4 > MAX_RIBBON_VERTS || rIdx + 6 > MAX_RIBBON_INDICES) break
          const x0 = anchorX[a]
          const y0 = anchorY[a]
          const x1 = anchorX[a + 1]
          const y1 = anchorY[a + 1]
          const dx = x1 - x0
          const dy = y1 - y0
          const segLen = Math.hypot(dx, dy)
          if (segLen < 1) continue
          const nx = -dy / segLen
          const ny = dx / segLen
          const z = clamp(zBase, Z_STROKE_MIN, Z_STROKE_MAX)
          const s0 = anchorS[a]
          const s1 = anchorS[a + 1]

          const baseVert = rVert
          for (let end = 0; end < 2; end++) {
            const cx = end === 0 ? x0 : x1
            const cy = end === 0 ? y0 : y1
            const arcVal = end === 0 ? s0 : s1
            const uVal = end === 0 ? 0 : 1
            for (let side = -1; side <= 1; side += 2) {
              const pOff = rVert * 3
              ribbonPos[pOff] = cx + nx * lineHalfW * side
              ribbonPos[pOff + 1] = cy + ny * lineHalfW * side
              ribbonPos[pOff + 2] = z

              const uOff = rVert * 4
              ribbonUv[uOff] = uVal
              ribbonUv[uOff + 1] = side
              ribbonUv[uOff + 2] = arcVal
              ribbonUv[uOff + 3] = 1

              ribbonMeta[uOff] = stroke.inkId
              ribbonMeta[uOff + 1] = stroke.seed
              ribbonMeta[uOff + 2] = stroke.bornAt
              ribbonMeta[uOff + 3] = 0

              ribbonBrush[uOff] = 3 // constellation
              ribbonBrush[uOff + 1] = nx
              ribbonBrush[uOff + 2] = ny
              ribbonBrush[uOff + 3] = 0 // razor straight, zero wobble
              rVert++
            }
          }

          ribbonIndices[rIdx++] = baseVert
          ribbonIndices[rIdx++] = baseVert + 1
          ribbonIndices[rIdx++] = baseVert + 2
          ribbonIndices[rIdx++] = baseVert + 1
          ribbonIndices[rIdx++] = baseVert + 3
          ribbonIndices[rIdx++] = baseVert + 2
        }

        // Sparse bright anchor stars at each constellation node (Pass C)
        for (let a = 0; a < aCount && sQuad < MAX_STROKE_STARS; a++) {
          const h1 = hash01(stroke.id * 137 + a * 23.1)
          const h2 = hash01(stroke.id * 251 + a * 41.7)
          const isEndpoint = a === 0 || a === aCount - 1
          const radius = (isEndpoint ? 22 + h1 * 9 : 16 + h1 * 13) * pxScale
          const rot = (h2 - 0.5) * 0.25
          const cz = clamp(zBase + 2.8, Z_STROKE_MIN, Z_STROKE_MAX + 4)

          writeRotatedQuad(starPos, starLocal, sQuad, anchorX[a], anchorY[a], cz, radius, radius, rot)
          const iBase = sQuad * 16
          // Phase-locked to anchorS[a] * 0.0285 + stroke.seed * 29.0 so travelling line pulses flare each star on arrival
          const phase = anchorS[a] * 0.0285 + stroke.seed * 29.0
          const freq = 1.45 + h1 * 2.1
          for (let k = 0; k < 4; k++) {
            starInfo[iBase + k * 4] = stroke.inkId
            starInfo[iBase + k * 4 + 1] = 3 // constellation hero star
            starInfo[iBase + k * 4 + 2] = phase
            starInfo[iBase + k * 4 + 3] = freq
          }
          sQuad++
        }
        continue
      }

      // =====================================================================
      // BRUSHES 0 (STARDUST), 1 (AURORA), 2 (NEBULA)
      // =====================================================================
      let isDot = samples.length === 1
      let nodeCount = 0
      const pinchRadius = brushId === 0 ? 40 : brushId === 1 ? 58 : 92
      if (!isDot) {
        nodeCount = tessellateStroke(samples, pinchRadius)
        if (nodeCount < 2 || nodeS[nodeCount - 1] < 4 * pxScale) {
          isDot = true
        }
      }

      if (isDot) {
        if (sQuad < MAX_STROKE_STARS) {
          const cx = toWorldX(samples[0].x)
          const cy = toWorldY(samples[0].y)
          const cz = clamp(zBase + 2, Z_STROKE_MIN, Z_STROKE_MAX)
          const dotRadius = (brushId === 2 ? 56 : brushId === 1 ? 50 : 34) * pxScale
          const dotKind = brushId === 2 ? 5 : brushId === 1 ? 4 : 2
          writeRotatedQuad(starPos, starLocal, sQuad, cx, cy, cz, dotRadius, dotRadius, 0)
          const iBase = sQuad * 16
          const phase = stroke.seed * Math.PI * 2
          for (let k = 0; k < 4; k++) {
            starInfo[iBase + k * 4] = stroke.inkId
            starInfo[iBase + k * 4 + 1] = dotKind
            starInfo[iBase + k * 4 + 2] = phase
            starInfo[iBase + k * 4 + 3] = 1.8
          }
          sQuad++
        }
        continue
      }

      const totalArc = Math.max(nodeS[nodeCount - 1], 1)
      const invNodes = 1 / (nodeCount - 1)

      // Stroke-constant skyward curtain rise axis for Aurora: identical for L->R
      // and R->L strokes, parallel across every quad (zero twists or sudden flips),
      // with a gentle skyward slant so even pure vertical strokes remain luminous.
      let auroraEx = 0
      let auroraEy = 1
      if (brushId === 1) {
        let absDxSum = 0
        for (let i = 1; i < nodeCount; i++) {
          absDxSum += Math.abs(nodeX[i] - nodeX[i - 1])
        }
        const vertFall = smoothstep(0.30, 0.04, absDxSum / totalArc)
        const rawEx = 0.07 + 0.21 * vertFall
        const rawLen = Math.hypot(rawEx, 1)
        auroraEx = rawEx / rawLen
        auroraEy = 1 / rawLen
      }

      // ---------------------------------------------------------------------
      // Pass A: Main Luminous Ribbon (brush-tailored width & GPU animation)
      // ---------------------------------------------------------------------
      if (rVert + nodeCount * 2 <= MAX_RIBBON_VERTS && rIdx + (nodeCount - 1) * 6 <= MAX_RIBBON_INDICES) {
        const baseVert = rVert
        const baseWaveAmp = (brushId === 1 ? 11.5 : brushId === 2 ? 4.8 : 1.3) * pxScale

        for (let i = 0; i < nodeCount; i++) {
          const u = i * invNodes
          const s = nodeS[i]
          const speedNorm = clamp(nodeSpeed[i] / (1400 * pxScale), 0, 1)

          const startTaper = smoothstep(0, Math.min(34 * pxScale, totalArc * 0.35), s)
          const endDist = totalArc - s
          const endTaper = stroke.closed
            ? smoothstep(0, Math.min(48 * pxScale, totalArc * 0.4), endDist)
            : smoothstep(0, Math.min(20 * pxScale, totalArc * 0.25), endDist)
          const taper = clamp(0.18 + 0.82 * startTaper * endTaper, 0.14, 1)

          const organic = 0.88 + 0.16 * Math.sin(s * 0.024 + stroke.seed * 25.1)
          const auroraScale = 0.80 + 0.20 * bendScale[i]

          let halfWidthNeg: number
          let halfWidthPos: number
          let metaW = speedNorm
          if (brushId === 1) {
            const hw = (64 - 14 * speedNorm) * pxScale * organic * (0.42 + 0.58 * taper) * auroraScale
            halfWidthNeg = hw * 0.54
            halfWidthPos = hw * 1.32
          } else if (brushId === 2) {
            const baseW = (74 - 14 * speedNorm) * pxScale * organic * (0.50 + 0.50 * taper)
            const outerFactor = 0.56 + 0.44 * bendScale[i]
            halfWidthNeg = baseW * Math.min(outerFactor, bendScaleNeg[i])
            halfWidthPos = baseW * Math.min(outerFactor, bendScalePos[i])
            metaW = (halfWidthNeg - halfWidthPos) / Math.max(halfWidthNeg + halfWidthPos, 1e-4)
          } else {
            const hw = (36 - 11 * speedNorm) * pxScale * organic * (0.45 + 0.55 * taper) * bendScale[i]
            halfWidthNeg = hw
            halfWidthPos = hw
          }

          const nx = brushId === 1 ? auroraEx : nodeNx[i]
          const ny = brushId === 1 ? auroraEy : nodeNy[i]
          const zWave = Math.sin(s * 0.015 + stroke.seed * 6.283) * 4.5
          const z = clamp(zBase + zWave, Z_STROKE_MIN, Z_STROKE_MAX)

          const cx = nodeX[i]
          const cy = nodeY[i]
          const waveAmp = baseWaveAmp * (brushId === 1 ? auroraScale : bendScale[i])

          // Left (-1) and Right (+1) vertices (Aurora rises skyward; Nebula clamps concave inner edge)
          for (let side = -1; side <= 1; side += 2) {
            const sideOffset = side < 0 ? -halfWidthNeg : halfWidthPos
            const pOff = rVert * 3
            ribbonPos[pOff] = cx + nx * sideOffset
            ribbonPos[pOff + 1] = cy + ny * sideOffset
            ribbonPos[pOff + 2] = z

            const uOff = rVert * 4
            ribbonUv[uOff] = u
            ribbonUv[uOff + 1] = side
            ribbonUv[uOff + 2] = s
            ribbonUv[uOff + 3] = taper

            ribbonMeta[uOff] = stroke.inkId
            ribbonMeta[uOff + 1] = stroke.seed
            ribbonMeta[uOff + 2] = stroke.bornAt
            ribbonMeta[uOff + 3] = metaW

            ribbonBrush[uOff] = brushId
            ribbonBrush[uOff + 1] = nx
            ribbonBrush[uOff + 2] = ny
            ribbonBrush[uOff + 3] = waveAmp
            rVert++
          }

          if (i > 0) {
            const v0 = baseVert + (i - 1) * 2
            const v1 = v0 + 1
            const v2 = v0 + 2
            const v3 = v0 + 3
            ribbonIndices[rIdx++] = v0
            ribbonIndices[rIdx++] = v1
            ribbonIndices[rIdx++] = v2
            ribbonIndices[rIdx++] = v1
            ribbonIndices[rIdx++] = v3
            ribbonIndices[rIdx++] = v2
          }
        }
      }

      // ---------------------------------------------------------------------
      // Pass B: Gossamer Drifting Edge Filaments
      // ---------------------------------------------------------------------
      const filStep = nodeCount > 110 ? 2 : 1
      const filNodes = Math.floor((nodeCount - 1) / filStep) + 1
      const strandCount = brushId === 0 ? (reduced ? 1 : 2) : 1

      if (filNodes >= 3 && totalArc > 18 * pxScale) {
        for (let strand = 0; strand < strandCount; strand++) {
          if (fVert + filNodes * 2 > MAX_FILAMENT_VERTS || fIdx + (filNodes - 1) * 6 > MAX_FILAMENT_INDICES) {
            break
          }
          const strandSign = brushId === 1 ? 1 : strand === 0 ? 1 : -1
          const strandSeed = fractSeed(stroke.seed + strand * 0.371)
          const baseVert = fVert
          let written = 0

          for (let k = 0; k < filNodes; k++) {
            const i = Math.min(k * filStep, nodeCount - 1)
            const u = i * invNodes
            const s = nodeS[i]
            const nx = brushId === 1 ? auroraEx : nodeNx[i]
            const ny = brushId === 1 ? auroraEy : nodeNy[i]
            const filScale = brushId === 1 ? 0.80 + 0.20 * bendScale[i] : bendScale[i]

            const env = smoothstep(0.02, 0.22, u) * smoothstep(0.02, 0.22, 1 - u)
            const bendBoost = 1 + Math.abs(nodeCurv[i]) * 0.3
            const wave =
              0.68 +
              0.42 * Math.sin(s * 0.019 + strandSeed * 31.4) +
              0.24 * Math.cos(s * 0.037 - strandSeed * 17.2)

            const baseOff = brushId === 1 ? 26 : brushId === 2 ? 16 : 5
            const waveOff = brushId === 1 ? 22 : brushId === 2 ? 18 : 12
            const lateralOffset = strandSign * (baseOff + waveOff * wave * bendBoost) * pxScale * env * filScale
            const filHalfW =
              (brushId === 2 ? 22 + 9 * wave : brushId === 1 ? 18 + 8 * wave : 8.5 + 3.5 * wave) *
              pxScale *
              (0.45 + 0.55 * env) *
              filScale

            const cx = nodeX[i] + nx * lateralOffset
            const cy = nodeY[i] + ny * lateralOffset
            const z = clamp(zBase - 2.0 + Math.sin(s * 0.015 + strandSeed * 6.283) * 3.5, Z_STROKE_MIN, Z_STROKE_MAX)

            for (let side = -1; side <= 1; side += 2) {
              const pOff = fVert * 3
              filPos[pOff] = cx + nx * filHalfW * side
              filPos[pOff + 1] = cy + ny * filHalfW * side
              filPos[pOff + 2] = z

              const uOff = fVert * 4
              filUv[uOff] = u
              filUv[uOff + 1] = side
              filUv[uOff + 2] = s
              filUv[uOff + 3] = env

              filMeta[uOff] = stroke.inkId
              filMeta[uOff + 1] = strandSeed
              filMeta[uOff + 2] = strandSign
              filMeta[uOff + 3] = (brushId === 1 ? 9.0 : brushId === 2 ? 6.5 : 5.2) * pxScale * filScale

              const nOff = fVert * 2
              filNormal[nOff] = nx
              filNormal[nOff + 1] = ny
              fVert++
            }

            if (written > 0) {
              const v0 = baseVert + (written - 1) * 2
              const v1 = v0 + 1
              const v2 = v0 + 2
              const v3 = v0 + 3
              filIndices[fIdx++] = v0
              filIndices[fIdx++] = v1
              filIndices[fIdx++] = v2
              filIndices[fIdx++] = v1
              filIndices[fIdx++] = v3
              filIndices[fIdx++] = v2
            }
            written++
          }
        }
      }

      // ---------------------------------------------------------------------
      // Pass C: Deterministically Placed Glinting Stars Along the Trail
      // ---------------------------------------------------------------------
      const starSpacing =
        (brushId === 0 ? (reduced ? 38 : 24) : brushId === 2 ? (reduced ? 64 : 44) : reduced ? 88 : 64) * pxScale
      const maxStarsForStroke = Math.min(brushId === 0 ? 30 : 14, Math.floor(totalArc / starSpacing) + 1)
      let nextStarArc = starSpacing * 0.45
      let placed = 0

      for (let i = 1; i < nodeCount && placed < maxStarsForStroke && sQuad < MAX_STROKE_STARS; i++) {
        if (nodeS[i] < nextStarArc) continue
        nextStarArc = nodeS[i] + starSpacing * (0.72 + hash01(stroke.id * 97 + placed * 13.7) * 0.65)

        const h1 = hash01(stroke.id * 131 + placed * 19.3)
        const h2 = hash01(stroke.id * 211 + placed * 37.1)
        const h3 = hash01(stroke.id * 307 + placed * 53.9)
        const h4 = hash01(stroke.id * 419 + placed * 71.3)

        const spreadScale = brushId === 2 ? 1.85 : brushId === 1 ? 1.45 : 1.0
        const sideSpread =
          brushId === 1
            ? (-0.2 + h1 * 1.4) * (12 + h2 * 22) * pxScale * spreadScale
            : (h1 * 2 - 1) * (10 + h2 * 24) * pxScale * spreadScale
        const sx = nodeX[i] + (brushId === 1 ? auroraEx : nodeNx[i]) * sideSpread
        const sy = nodeY[i] + (brushId === 1 ? auroraEy : nodeNy[i]) * sideSpread
        const sz = clamp(zBase + 2.5 + (h3 - 0.5) * 4, Z_STROKE_MIN, Z_STROKE_MAX + 4)

        const isFourPoint = brushId === 0 ? h2 > 0.64 : h2 > 0.78
        const radius = (isFourPoint ? 8.5 + h3 * 11 : 4.2 + h3 * 5.2) * pxScale
        const rot = isFourPoint ? (h4 - 0.5) * 0.35 : 0

        writeRotatedQuad(starPos, starLocal, sQuad, sx, sy, sz, radius, radius, rot)
        const iBase = sQuad * 16
        const phase = h4 * Math.PI * 2
        const freq = isFourPoint ? 1.05 + h1 * 3.1 : 1.35 + h3 * 3.6
        const kind = isFourPoint ? 1 : 0
        for (let k = 0; k < 4; k++) {
          starInfo[iBase + k * 4] = stroke.inkId
          starInfo[iBase + k * 4 + 1] = kind
          starInfo[iBase + k * 4 + 2] = phase
          starInfo[iBase + k * 4 + 3] = freq
        }
        sQuad++
        placed++
      }
    }

    if (first < totalStrokes) finishSlot((head + totalStrokes - 1) % MAX_STROKES)
    offsets[totalStrokes] = { rIdx, fIdx, sIdx }
    upload(ribbonPosAttr, rStart, rEnd)
    upload(ribbonUvAttr, rStart, rEnd)
    upload(ribbonMetaAttr, rStart, rEnd)
    upload(ribbonBrushAttr, rStart, rEnd)
    upload(ribbonIndexAttr, shifted ? 0 : base.rIdx, rIdx)
    ribbonGeo.setDrawRange(0, rIdx)
    ribbonMesh.visible = rIdx > 0

    // Commit Pass B
    upload(filPosAttr, fStart, fEnd)
    upload(filUvAttr, fStart, fEnd)
    upload(filMetaAttr, fStart, fEnd)
    upload(filNormalAttr, fStart, fEnd)
    upload(filIndexAttr, shifted ? 0 : base.fIdx, fIdx)
    filGeo.setDrawRange(0, fIdx)
    filMesh.visible = fIdx > 0

    // Commit Pass C
    upload(starPosAttr, sStart * 4, sEnd * 4)
    upload(starLocalAttr, sStart * 4, sEnd * 4)
    upload(starInfoAttr, sStart * 4, sEnd * 4)
    upload(starIndexAttr, shifted ? 0 : base.sIdx, sIdx)
    starGeo.setDrawRange(0, sIdx)
    starMesh.visible = sIdx > 0
    shifted = false
  }

  function fractSeed(v: number): number {
    return v - Math.floor(v)
  }

  // =========================================================================
  // Dynamic Spark, Enhanced Fast-Motion Comet & Firework Spawners
  // =========================================================================
  function allocSpark(): SparkParticle {
    for (let i = 0; i < maxSparks; i++) {
      const idx = (sparkCursor + i) % maxSparks
      if (!sparks[idx].active) {
        sparkCursor = (idx + 1) % maxSparks
        return sparks[idx]
      }
    }
    const slot = sparks[sparkCursor]
    sparkCursor = (sparkCursor + 1) % maxSparks
    return slot
  }

  function spawnSpark(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    stretch: number,
    drag: number,
    gravity: number,
    inkId: number,
    hueMix: number,
    kind: number,
  ): void {
    const sp = allocSpark()
    sp.active = true
    sp.x = x
    sp.y = y
    sp.z = Z_SPARK_MIN + rng() * (Z_SPARK_MAX - Z_SPARK_MIN)
    sp.vx = vx
    sp.vy = vy
    sp.age = 0
    sp.life = life
    sp.size = size
    sp.stretch = stretch
    sp.drag = drag
    sp.gravity = gravity
    sp.inkId = inkId
    sp.hueMix = hueMix
    sp.kind = kind
    sp.seed = rng()
    sp.angle = kind === 2 ? Math.atan2(vy, vx) : rng() * Math.PI * 2
    sp.spin = kind === 1 ? (rng() - 0.5) * 2.2 : 0
  }

  function emitPeelingSparks(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    speedPx: number,
    inkId: number,
    brushId: number,
  ): void {
    const dx = x1 - x0
    const dy = y1 - y0
    const dist = Math.hypot(dx, dy)
    if (dist < 0.5) return

    const tx = dx / dist
    const ty = dy / dist
    const nx = -ty
    const ny = tx

    // Speed directly increases spark production & triggers sleek fast-motion comet trails
    const speedFactor = clamp(speedPx / (820 * pxScale), 0, 2.5)
    const fastBoost = smoothstep(0.45, 1.35, speedFactor)
    const brushDensity = brushId === 3 ? 0.65 : brushId === 1 ? 0.85 : 1.0
    const density = (reduced ? 0.036 : 0.082) * brushDensity * (0.62 + speedFactor * 1.65)
    const maxPerMove = reduced ? 5 : 14
    sparkCarry = Math.min(sparkCarry + dist * density, maxPerMove)
    const count = Math.floor(sparkCarry)
    sparkCarry -= count

    const motionScale = reduced ? 0.45 : 1
    const cometChance = reduced ? fastBoost * 0.25 : fastBoost * 0.68

    for (let i = 0; i < count; i++) {
      const t = rng()
      const side = rng() < 0.5 ? -1 : 1
      const spreadMax = brushId === 2 ? 26 : brushId === 1 ? 22 : 14
      const offset = (3 + rng() * spreadMax) * pxScale * side
      const sx = x0 + dx * t + nx * offset
      const sy = y0 + dy * t + ny * offset

      const isComet = rng() < cometChance
      const isStar = !isComet && (brushId === 3 ? rng() > 0.28 : rng() > 0.52)
      const kind = isComet ? 2 : isStar ? 1 : 0

      if (isComet) {
        // Fast-motion comet spark: sweeps energetically along & slightly off the stroke tangent
        const cometTang = (120 + rng() * 190 + speedFactor * 145) * pxScale * motionScale
        const cometPeel = (28 + rng() * 68 + speedFactor * 42) * pxScale * motionScale
        const vx = tx * cometTang + nx * side * cometPeel
        const vy = ty * cometTang + ny * side * cometPeel + (6 - rng() * 18) * pxScale * motionScale
        spawnSpark(
          sx,
          sy,
          vx,
          vy,
          0.36 + rng() * 0.36,
          (5.4 + rng() * 5.2) * pxScale,
          3.2 + rng() * 2.2,
          2.6 + rng() * 1.1,
          -18 * pxScale * motionScale,
          inkId,
          rng() * 0.85,
          2,
        )
      } else {
        const peelSpeed = (18 + rng() * 54 + speedFactor * 52) * pxScale * motionScale
        const driftTang = (12 + rng() * 44 + speedFactor * 48) * pxScale * motionScale
        const vx = tx * driftTang + nx * side * peelSpeed + (rng() - 0.5) * 22 * pxScale
        const vy = ty * driftTang + ny * side * peelSpeed + (10 + rng() * 24) * pxScale * motionScale
        const life = 0.58 + rng() * 0.85
        const baseSz =
          brushId === 2 && !isStar
            ? 5.5 + rng() * 7.5
            : isStar
              ? 6.5 + rng() * 8.5
              : 3.5 + rng() * 5.0
        spawnSpark(
          sx,
          sy,
          vx,
          vy,
          life,
          baseSz * pxScale,
          1,
          1.8 + rng() * 1.4,
          (8 - rng() * 22) * pxScale * motionScale,
          inkId,
          rng(),
          kind,
        )
      }
    }
  }

  function spawnBurst(cx: number, cy: number, inkId: number): void {
    // 1. Expanding luminous shockwave ring + central ignition 4-pt flash
    const ring = burstRings[burstRingCursor]
    burstRingCursor = (burstRingCursor + 1) % MAX_BURST_RINGS
    ring.active = true
    ring.x = cx
    ring.y = cy
    ring.age = 0
    ring.life = reduced ? 0.45 : 0.58
    ring.maxRadius = (reduced ? 125 : 178) * pxScale
    ring.inkId = inkId
    ring.seed = rng()

    const speedScale = reduced ? 0.55 : 1

    // 2. Wave 1: Fast elongated firework comet streaks radiating outward
    const streakCount = reduced ? 16 : 38
    for (let i = 0; i < streakCount; i++) {
      const frac = i / streakCount
      const baseAngle = frac * Math.PI * 2 + (rng() - 0.5) * 0.22
      const spd = (195 + rng() * 320) * pxScale * speedScale
      const vx = Math.cos(baseAngle) * spd
      const vy = Math.sin(baseAngle) * spd
      spawnSpark(
        cx + Math.cos(baseAngle) * 4 * pxScale,
        cy + Math.sin(baseAngle) * 4 * pxScale,
        vx,
        vy,
        0.55 + rng() * 0.48,
        (6.0 + rng() * 5.5) * pxScale,
        3.0 + rng() * 2.1,
        3.0 + rng() * 1.1,
        -48 * pxScale * speedScale,
        inkId,
        inkId === 6 ? frac : rng() * 0.72,
        2,
      )
    }

    // 3. Wave 2: Glittering 4-point firework star sparks lingering & twinkling
    const starCount = reduced ? 14 : 32
    for (let i = 0; i < starCount; i++) {
      const frac = i / starCount
      const angle = rng() * Math.PI * 2
      const spd = (85 + rng() * 235) * pxScale * speedScale
      spawnSpark(
        cx,
        cy,
        Math.cos(angle) * spd,
        Math.sin(angle) * spd,
        0.80 + rng() * 0.72,
        (7.5 + rng() * 9.5) * pxScale,
        1,
        2.3 + rng() * 1.1,
        -62 * pxScale * speedScale,
        inkId,
        inkId === 6 ? frac : rng(),
        1,
      )
    }

    // 4. Wave 3: Soft inner stardust embers blooming around ignition point
    const emberCount = reduced ? 10 : 24
    for (let i = 0; i < emberCount; i++) {
      const angle = rng() * Math.PI * 2
      const spd = (32 + rng() * 125) * pxScale * speedScale
      spawnSpark(
        cx + (rng() - 0.5) * 8 * pxScale,
        cy + (rng() - 0.5) * 8 * pxScale,
        Math.cos(angle) * spd,
        Math.sin(angle) * spd,
        0.65 + rng() * 0.65,
        (4.5 + rng() * 6.5) * pxScale,
        1,
        2.6 + rng() * 1.0,
        -24 * pxScale * speedScale,
        inkId,
        rng(),
        0,
      )
    }
  }

  // =========================================================================
  // Per-Frame Simulation Updates (Allocation-Free)
  // =========================================================================
  function updateSparks(dt: number): void {
    let quadCount = 0

    for (let i = 0; i < maxSparks; i++) {
      const sp = sparks[i]
      if (!sp.active) continue

      sp.age += dt
      if (sp.age >= sp.life) {
        sp.active = false
        continue
      }

      const damp = Math.exp(-sp.drag * dt)
      sp.vx *= damp
      sp.vy = sp.vy * damp + sp.gravity * dt
      sp.x += sp.vx * dt
      sp.y += sp.vy * dt

      const t = sp.age / sp.life
      const fadeIn = smoothstep(0, 0.08, t)
      const fadeOut = Math.pow(1 - t, sp.kind === 2 ? 1.55 : 1.35)
      const alpha = fadeIn * fadeOut

      if (sp.kind === 2) {
        const spd = Math.hypot(sp.vx, sp.vy)
        if (spd > 4) {
          sp.angle = Math.atan2(sp.vy, sp.vx)
        }
        const dynamicStretch = clamp(sp.stretch * (0.48 + spd / (240 * pxScale)), 1.25, 5.6)
        const halfH = sp.size * (0.84 - 0.26 * t)
        const halfW = halfH * dynamicStretch
        writeRotatedQuad(sparkPos, sparkLocal, quadCount, sp.x, sp.y, sp.z, halfW, halfH, sp.angle)
      } else {
        sp.angle += sp.spin * dt
        const r = sp.size * (0.85 + 0.25 * Math.sin(t * Math.PI))
        writeRotatedQuad(sparkPos, sparkLocal, quadCount, sp.x, sp.y, sp.z, r, r, sp.angle)
      }

      const dBase = quadCount * 16
      const eBase = quadCount * 8
      for (let k = 0; k < 4; k++) {
        sparkData[dBase + k * 4] = sp.inkId
        sparkData[dBase + k * 4 + 1] = sp.kind
        sparkData[dBase + k * 4 + 2] = alpha
        sparkData[dBase + k * 4 + 3] = sp.hueMix

        sparkExtra[eBase + k * 2] = sp.seed
        sparkExtra[eBase + k * 2 + 1] = t
      }
      quadCount++
    }

    if (quadCount > 0) {
      upload(sparkPosAttr, 0, quadCount * 4)
      upload(sparkLocalAttr, 0, quadCount * 4)
      upload(sparkDataAttr, 0, quadCount * 4)
      upload(sparkExtraAttr, 0, quadCount * 4)
    }
    sparkGeo.setDrawRange(0, quadCount * 6)
    sparkMesh.visible = quadCount > 0
  }

  function updateChargeMotes(dt: number, inkId: number): void {
    const activeIntensity = smoothedCharge * cursorOpacity
    if (activeIntensity <= 0.01) {
      cmGeo.setDrawRange(0, 0)
      cmMesh.visible = false
      return
    }

    const visibleCount = Math.max(
      4,
      Math.min(maxChargeMotes, Math.ceil(maxChargeMotes * (0.25 + 0.75 * smoothedCharge))),
    )
    const speedBoost = (reduced ? 0.5 : 1) * (0.95 + smoothedCharge * 1.95)
    let quadCount = 0

    for (let i = 0; i < visibleCount; i++) {
      const m = chargeMotes[i]
      m.phase += dt * m.speed * speedBoost
      if (m.phase >= 1) {
        m.phase -= Math.floor(m.phase)
        m.angle = rng() * Math.PI * 2
      }

      const p = m.phase
      const radiusFactor = Math.pow(1 - p, 1.55)
      const radius = m.outerRadius * pxScale * (0.72 + 0.42 * smoothedCharge) * radiusFactor
      const theta = m.angle + m.swirl * p * (reduced ? 0.45 : 1.15)

      const mx = cursorWorldX + Math.cos(theta) * radius
      const my = cursorWorldY + Math.sin(theta) * radius
      const inwardAngle = Math.atan2(cursorWorldY - my, cursorWorldX - mx)

      const fade =
        smoothstep(0, 0.18, p) *
        (1 - smoothstep(0.78, 1.0, p)) *
        (0.42 + 0.88 * smoothedCharge) *
        cursorOpacity
      const halfH = m.size * pxScale * (0.45 + 0.55 * smoothedCharge) * (1 - 0.35 * p)
      const halfW = halfH * (1.8 + 1.9 * smoothedCharge * (0.4 + 0.6 * p))

      writeRotatedQuad(cmPos, cmLocal, quadCount, mx, my, Z_CHARGE_MOTE, halfW, halfH, inwardAngle)

      const dBase = quadCount * 16
      const eBase = quadCount * 8
      const hueMix = (1 - p) * 0.75
      for (let k = 0; k < 4; k++) {
        cmData[dBase + k * 4] = inkId
        cmData[dBase + k * 4 + 1] = 3 // charge inflow streak
        cmData[dBase + k * 4 + 2] = fade
        cmData[dBase + k * 4 + 3] = hueMix

        cmExtra[eBase + k * 2] = m.seed
        cmExtra[eBase + k * 2 + 1] = p
      }
      quadCount++
    }

    if (quadCount > 0) {
      upload(cmPosAttr, 0, quadCount * 4)
      upload(cmLocalAttr, 0, quadCount * 4)
      upload(cmDataAttr, 0, quadCount * 4)
      upload(cmExtraAttr, 0, quadCount * 4)
    }
    cmGeo.setDrawRange(0, quadCount * 6)
    cmMesh.visible = quadCount > 0
  }

  function updateRings(dt: number, inkId: number): void {
    let quadCount = 0

    // 1. Two staggered contracting energy rings while charging
    const chargeVis = smoothedCharge * cursorOpacity
    if (chargeVis > 0.015) {
      const cycleSpeed = (reduced ? 0.45 : 1.05) * (0.7 + 0.85 * smoothedCharge)
      const ringSize = (64 + 66 * smoothedCharge) * pxScale

      for (let i = 0; i < 2; i++) {
        const progress = (elapsed * cycleSpeed + i * 0.5) % 1
        writeRotatedQuad(ringPos, ringLocal, quadCount, cursorWorldX, cursorWorldY, Z_RING, ringSize, ringSize, 0)
        const rBase = quadCount * 16
        const intensity = (0.35 + 0.85 * smoothedCharge) * cursorOpacity
        for (let k = 0; k < 4; k++) {
          ringInfo[rBase + k * 4] = inkId
          ringInfo[rBase + k * 4 + 1] = progress
          ringInfo[rBase + k * 4 + 2] = intensity
          ringInfo[rBase + k * 4 + 3] = 0 // contracting charge ring
        }
        quadCount++
      }
    }

    // 2. Brief expanding firework burst rings & central flash
    for (let i = 0; i < MAX_BURST_RINGS; i++) {
      const br = burstRings[i]
      if (!br.active) continue
      br.age += dt
      if (br.age >= br.life) {
        br.active = false
        continue
      }
      const progress = br.age / br.life
      const sz = br.maxRadius
      writeRotatedQuad(ringPos, ringLocal, quadCount, br.x, br.y, Z_RING + 1, sz, sz, br.seed * 0.6)
      const rBase = quadCount * 16
      for (let k = 0; k < 4; k++) {
        ringInfo[rBase + k * 4] = br.inkId
        ringInfo[rBase + k * 4 + 1] = progress
        ringInfo[rBase + k * 4 + 2] = 1.0
        ringInfo[rBase + k * 4 + 3] = 1 // expanding burst ring + flash
      }
      quadCount++
    }

    if (quadCount > 0) {
      upload(ringPosAttr, 0, quadCount * 4)
      upload(ringLocalAttr, 0, quadCount * 4)
      upload(ringInfoAttr, 0, quadCount * 4)
    }
    ringGeo.setDrawRange(0, quadCount * 6)
    ringMesh.visible = quadCount > 0
  }

  function updateCursor(dt: number, cursor: Point | null, charge: number, inkId: number): void {
    const validCursor = cursor ? sanitizePoint(cursor) : null
    const targetCharge = validCursor ? clamp(charge, 0, 1) : 0
    const chargeLerp = 1 - Math.exp(-dt * (targetCharge > smoothedCharge ? 12 : 16))
    smoothedCharge += (targetCharge - smoothedCharge) * chargeLerp

    if (validCursor) {
      const tx = toWorldX(validCursor.x)
      const ty = toWorldY(validCursor.y)
      // Use the same filtered position for both the brush and the star.
      cursorWorldX = tx
      cursorWorldY = ty
      cursorHasPos = true
      cursorOpacity = Math.min(1, cursorOpacity + dt * 11)
    } else {
      cursorOpacity = Math.max(0, cursorOpacity - dt * 9)
      if (cursorOpacity <= 0.002) {
        cursorHasPos = false
      }
    }

    if (cursorOpacity <= 0.002) {
      cursorMesh.visible = false
      return
    }

    const halfSize = (46 + 44 * smoothedCharge) * pxScale
    // Position quad at fingertip (Z_CURSOR = 112)
    cursorPos[0] = cursorWorldX - halfSize
    cursorPos[1] = cursorWorldY - halfSize
    cursorPos[2] = Z_CURSOR
    cursorPos[3] = cursorWorldX + halfSize
    cursorPos[4] = cursorWorldY - halfSize
    cursorPos[5] = Z_CURSOR
    cursorPos[6] = cursorWorldX + halfSize
    cursorPos[7] = cursorWorldY + halfSize
    cursorPos[8] = Z_CURSOR
    cursorPos[9] = cursorWorldX - halfSize
    cursorPos[10] = cursorWorldY + halfSize
    cursorPos[11] = Z_CURSOR
    cursorPosAttr.needsUpdate = true

    uCursorInk.value = inkId
    uCursorCharge.value = smoothedCharge
    uCursorOpacity.value = cursorOpacity
    cursorMesh.visible = true
  }

  // =========================================================================
  // Public Paint API
  // =========================================================================
  const paint: Paint = {
    group,
    strokes,

    resize(nextWidth: number, nextHeight: number): void {
      if (disposed) return
      const w = Number.isFinite(nextWidth) ? Math.max(1, nextWidth) : width
      const h = Number.isFinite(nextHeight) ? Math.max(1, nextHeight) : height
      const scaleX = w / width
      const scaleY = h / height

      width = w
      height = h
      updateScale()

      // Fit each original canvas around the sky's focal point on rotation.
      // Always project from the original to avoid cumulative resizing losses.
      for (const stroke of strokes) {
        const sx = w / stroke.originalWidth
        const sy = h / stroke.originalHeight
        const fit = Math.min(sx, sy)
        stroke.fitted =
          sx === sy
            ? undefined
            : stroke.samples.map((p) => ({
                x: 0.5 + ((p.x - 0.5) * fit) / sx,
                y: 0.34 + ((p.y - 0.34) * fit) / sy,
                speed: p.speed,
              }))
      }

      // Keep active transient particles and cursor aligned proportionally on resize
      if (cursorHasPos) {
        cursorWorldX *= scaleX
        cursorWorldY *= scaleY
      }
      for (let i = 0; i < maxSparks; i++) {
        const sp = sparks[i]
        if (sp.active) {
          sp.x *= scaleX
          sp.y *= scaleY
        }
      }
      for (let i = 0; i < MAX_BURST_RINGS; i++) {
        const br = burstRings[i]
        if (br.active) {
          br.x *= scaleX
          br.y *= scaleY
          br.maxRadius = (reduced ? 125 : 178) * pxScale
        }
      }

      invalidate()
    },

    begin(p: Point, ink: Ink, brush: Brush = 'stardust'): void {
      if (disposed) return
      const pt = sanitizePoint(p)
      if (!pt) return

      if (activeStroke) {
        invalidate(strokes.length - 1)
        activeStroke.closed = true
        activeStroke = null
      }

      while (strokes.length >= MAX_STROKES) {
        evictOldest()
      }

      const id = nextStrokeId++
      const inkId = inkToId(ink)
      const brushId = brushToId(brush)
      const stroke: StrokeRecord = {
        originalWidth: width,
        originalHeight: height,
        id,
        ink,
        inkId,
        brush,
        brushId,
        seed: hash01(id * 17.31 + 0.42),
        bornAt: elapsed,
        closed: false,
        samples: [{ x: pt.x, y: pt.y, speed: 0 }],
      }
      strokes.push(stroke)
      activeStroke = stroke
      lastMoveTime = elapsed
      sparkCarry = 0

      // Delicate initial stardust twinkle puff at stroke start
      const wx = toWorldX(pt.x)
      const wy = toWorldY(pt.y)
      const puffCount = reduced ? 2 : 5
      for (let i = 0; i < puffCount; i++) {
        const ang = rng() * Math.PI * 2
        const spd = (18 + rng() * 44) * pxScale * (reduced ? 0.5 : 1)
        spawnSpark(
          wx,
          wy,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd,
          0.45 + rng() * 0.45,
          (4.5 + rng() * 5.0) * pxScale,
          1,
          2.4,
          6 * pxScale,
          inkId,
          rng(),
          brushId === 3 ? 1 : i % 2,
        )
      }

      invalidate(strokes.length - 1)
    },

    move(p: Point): void {
      if (disposed || !activeStroke) return
      const pt = sanitizePoint(p)
      if (!pt) return

      const samples = activeStroke.samples
      const last = samples[samples.length - 1]
      const x0 = toWorldX(last.x)
      const y0 = toWorldY(last.y)
      const x1 = toWorldX(pt.x)
      const y1 = toWorldY(pt.y)
      const distPx = Math.hypot(x1 - x0, y1 - y0)

      // Filter micro-jitter so tangents remain silky and points aren't wasted
      if (distPx < 2.4 * pxScale) return

      const dtMove = Math.max(elapsed - lastMoveTime, 0.012)
      lastMoveTime = elapsed
      const rawSpeed = distPx / dtMove
      const smoothSpeed = samples.length === 1 ? rawSpeed : last.speed * 0.55 + rawSpeed * 0.45

      if (samples.length >= MAX_SAMPLES_PER_STROKE) {
        // Decimate evenly in-place to keep buffer bounded for arbitrarily long strokes
        let write = 1
        for (let read = 2; read < samples.length; read += 2) {
          samples[write++] = samples[read]
        }
        samples.length = write
      }

      const nextSample: StrokeSample = { x: pt.x, y: pt.y, speed: smoothSpeed }
      samples.push(nextSample)
      if (activeStroke.fitted) {
        activeStroke.fitted.push(nextSample)
      }

      emitPeelingSparks(x0, y0, x1, y1, smoothSpeed, activeStroke.inkId, activeStroke.brushId)
      invalidate(strokes.length - 1)
    },

    end(): void {
      if (disposed || !activeStroke) return
      activeStroke.closed = true
      activeStroke = null
      invalidate(strokes.length - 1)
    },

    undo(): void {
      if (disposed) return
      if (strokes.length === 0) return
      const removed = strokes.pop()
      if (removed === activeStroke) {
        activeStroke = null
      }
      invalidate(strokes.length)
    },

    clear(): void {
      if (disposed) return
      strokes.length = 0
      head = 0
      activeStroke = null
      for (const spark of sparks) spark.active = false
      for (const ring of burstRings) ring.active = false
      sparkCarry = 0
      invalidate()
    },

    burst(p: Point, ink: Ink): void {
      if (disposed) return
      const pt = sanitizePoint(p)
      if (!pt) return
      spawnBurst(toWorldX(pt.x), toWorldY(pt.y), inkToId(ink))
    },

    frame(dt: number, cursor: Point | null, charge: number, ink: Ink): void {
      if (disposed) return
      const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0
      const safeCharge = Number.isFinite(charge) ? clamp(charge, 0, 1) : 0
      const inkId = inkToId(ink)

      elapsed += safeDt
      uTime.value = elapsed
      if (dirtyFrom !== Infinity) rebuildStrokes()

      updateCursor(safeDt, cursor, safeCharge, inkId)
      updateChargeMotes(safeDt, inkId)
      updateRings(safeDt, inkId)
      updateSparks(safeDt)
    },

    dispose(): void {
      if (disposed) return
      disposed = true

      strokes.length = 0
      activeStroke = null

      ribbonGeo.dispose()
      ribbonMat.dispose()
      filGeo.dispose()
      filMat.dispose()
      starGeo.dispose()
      starMat.dispose()
      sparkGeo.dispose()
      sparkMat.dispose()
      cmGeo.dispose()
      ringGeo.dispose()
      ringMat.dispose()
      cursorGeo.dispose()
      cursorMat.dispose()

      group.clear()
    },
  }

  updateScale()
  return paint
}
