export const CITY_MASK_WIDTH = 836;
export const CITY_MASK_HEIGHT = 471;

const PLATE_W = 1672;
const PLATE_H = 941;
const SX = PLATE_W / CITY_MASK_WIDTH;
const SY = PLATE_H / CITY_MASK_HEIGHT;

interface BuildingSpec {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  cols: number;
  rows: number;
  body: number;
  rim: number;
  winPeak: number;
  seed: number;
  rimSide: -1 | 0 | 1;
}

interface EllipseSpec {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  soft: number;
}

interface CloudPuff {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  strength: number;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function hash2(ix: number, iy: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2(x: number, y: number): number {
  return valueNoise(x, y) * 0.65 + valueNoise(x * 2.03 + 17.3, y * 2.07 + 31.7) * 0.35;
}

function writeMax(out: Uint8Array, mx: number, my: number, ch: number, value01: number): void {
  if (value01 <= 0) return;
  const b = Math.round(clamp01(value01) * 255);
  const idx = (my * CITY_MASK_WIDTH + mx) * 4 + ch;
  if (b > out[idx]) out[idx] = b;
}

function attenuateEllipse(out: Uint8Array, ch: number, e: EllipseSpec): void {
  const pad = e.soft;
  const mx0 = Math.max(0, Math.floor((e.cx - e.rx - pad) / SX));
  const mx1 = Math.min(CITY_MASK_WIDTH - 1, Math.ceil((e.cx + e.rx + pad) / SX));
  const my0 = Math.max(0, Math.floor((e.cy - e.ry - pad) / SY));
  const my1 = Math.min(CITY_MASK_HEIGHT - 1, Math.ceil((e.cy + e.ry + pad) / SY));
  const invRx = 1 / e.rx;
  const invRy = 1 / e.ry;
  const softFrac = e.soft / Math.min(e.rx, e.ry);

  for (let my = my0; my <= my1; my++) {
    const py = (my + 0.5) * SY;
    const dy = (py - e.cy) * invRy;
    const rowOff = my * CITY_MASK_WIDTH;
    for (let mx = mx0; mx <= mx1; mx++) {
      const idx = (rowOff + mx) * 4 + ch;
      const cur = out[idx];
      if (cur === 0) continue;
      const px = (mx + 0.5) * SX;
      const dx = (px - e.cx) * invRx;
      const r = Math.hypot(dx, dy);
      if (r < 1 + softFrac) {
        const keep = smoothstep(1 - softFrac * 0.35, 1 + softFrac, r);
        out[idx] = Math.round(cur * keep);
      }
    }
  }
}

const BUILDINGS: readonly BuildingSpec[] = [
  // Left skyline (hero foreground to distant valley)
  { x0: 0, y0: 214, x1: 112, y1: 318, cols: 4, rows: 3, body: 0.52, rim: 1.0, winPeak: 0.88, seed: 1, rimSide: 1 },
  { x0: 0, y0: 258, x1: 158, y1: 424, cols: 6, rows: 4, body: 0.54, rim: 0.98, winPeak: 0.92, seed: 2, rimSide: 1 },
  { x0: 0, y0: 360, x1: 232, y1: 608, cols: 8, rows: 6, body: 0.52, rim: 0.96, winPeak: 0.96, seed: 3, rimSide: 1 },
  { x0: 48, y0: 162, x1: 108, y1: 258, cols: 4, rows: 5, body: 0.44, rim: 0.84, winPeak: 0.82, seed: 4, rimSide: 1 },
  { x0: 104, y0: 112, x1: 224, y1: 428, cols: 8, rows: 16, body: 0.50, rim: 1.0, winPeak: 0.98, seed: 5, rimSide: 1 },
  { x0: 220, y0: 298, x1: 268, y1: 478, cols: 4, rows: 9, body: 0.43, rim: 0.82, winPeak: 0.86, seed: 6, rimSide: 1 },
  { x0: 264, y0: 242, x1: 328, y1: 494, cols: 5, rows: 13, body: 0.46, rim: 0.92, winPeak: 0.92, seed: 7, rimSide: 1 },
  { x0: 368, y0: 356, x1: 422, y1: 534, cols: 5, rows: 10, body: 0.44, rim: 0.88, winPeak: 0.90, seed: 8, rimSide: 1 },
  { x0: 424, y0: 392, x1: 462, y1: 562, cols: 4, rows: 9, body: 0.42, rim: 0.84, winPeak: 0.86, seed: 9, rimSide: 1 },
  { x0: 490, y0: 446, x1: 526, y1: 590, cols: 4, rows: 8, body: 0.40, rim: 0.80, winPeak: 0.82, seed: 10, rimSide: 1 },
  { x0: 532, y0: 516, x1: 560, y1: 588, cols: 3, rows: 4, body: 0.36, rim: 0.72, winPeak: 0.74, seed: 11, rimSide: 1 },
  { x0: 562, y0: 540, x1: 594, y1: 592, cols: 3, rows: 3, body: 0.35, rim: 0.68, winPeak: 0.70, seed: 12, rimSide: 1 },
  { x0: 610, y0: 540, x1: 638, y1: 596, cols: 3, rows: 3, body: 0.35, rim: 0.66, winPeak: 0.68, seed: 13, rimSide: 1 },
  { x0: 644, y0: 552, x1: 676, y1: 604, cols: 3, rows: 3, body: 0.33, rim: 0.62, winPeak: 0.65, seed: 14, rimSide: 1 },
  { x0: 680, y0: 566, x1: 718, y1: 612, cols: 4, rows: 2, body: 0.30, rim: 0.58, winPeak: 0.60, seed: 15, rimSide: 1 },
  { x0: 722, y0: 582, x1: 758, y1: 616, cols: 3, rows: 2, body: 0.28, rim: 0.52, winPeak: 0.56, seed: 16, rimSide: 1 },

  // Right skyline (distant valley to hero foreground)
  { x0: 916, y0: 580, x1: 984, y1: 616, cols: 5, rows: 2, body: 0.30, rim: 0.56, winPeak: 0.58, seed: 21, rimSide: -1 },
  { x0: 994, y0: 552, x1: 1028, y1: 616, cols: 3, rows: 4, body: 0.34, rim: 0.66, winPeak: 0.70, seed: 22, rimSide: -1 },
  { x0: 1068, y0: 508, x1: 1108, y1: 618, cols: 4, rows: 6, body: 0.38, rim: 0.76, winPeak: 0.78, seed: 23, rimSide: -1 },
  { x0: 1084, y0: 568, x1: 1234, y1: 634, cols: 10, rows: 4, body: 0.41, rim: 0.80, winPeak: 0.78, seed: 24, rimSide: -1 },
  { x0: 1148, y0: 456, x1: 1186, y1: 594, cols: 4, rows: 8, body: 0.41, rim: 0.82, winPeak: 0.84, seed: 25, rimSide: -1 },
  { x0: 1196, y0: 492, x1: 1236, y1: 604, cols: 4, rows: 6, body: 0.40, rim: 0.78, winPeak: 0.80, seed: 26, rimSide: -1 },
  { x0: 1238, y0: 370, x1: 1316, y1: 616, cols: 7, rows: 14, body: 0.48, rim: 0.96, winPeak: 0.94, seed: 27, rimSide: -1 },
  { x0: 1330, y0: 426, x1: 1410, y1: 618, cols: 7, rows: 11, body: 0.45, rim: 0.90, winPeak: 0.88, seed: 28, rimSide: -1 },
  { x0: 1326, y0: 506, x1: 1432, y1: 638, cols: 8, rows: 6, body: 0.47, rim: 0.88, winPeak: 0.86, seed: 29, rimSide: -1 },
  { x0: 1428, y0: 288, x1: 1524, y1: 618, cols: 8, rows: 18, body: 0.50, rim: 1.0, winPeak: 0.98, seed: 30, rimSide: -1 },
  { x0: 1528, y0: 328, x1: 1646, y1: 534, cols: 7, rows: 8, body: 0.53, rim: 0.98, winPeak: 0.95, seed: 31, rimSide: -1 },
  { x0: 1408, y0: 520, x1: 1672, y1: 664, cols: 12, rows: 5, body: 0.52, rim: 0.95, winPeak: 0.92, seed: 32, rimSide: -1 },
  { x0: 1636, y0: 104, x1: 1672, y1: 522, cols: 3, rows: 16, body: 0.54, rim: 1.0, winPeak: 0.96, seed: 33, rimSide: -1 },
];

const FACADE_TREE_CUTOUTS: readonly EllipseSpec[] = [
  // Left foreground palms & foliage canopy overlapping facades
  { cx: 30, cy: 582, rx: 86, ry: 82, soft: 14 },
  { cx: 78, cy: 626, rx: 66, ry: 56, soft: 14 },
  { cx: 196, cy: 590, rx: 102, ry: 92, soft: 18 },
  { cx: 268, cy: 500, rx: 70, ry: 62, soft: 16 },
  { cx: 354, cy: 524, rx: 78, ry: 60, soft: 16 },
  { cx: 438, cy: 560, rx: 72, ry: 54, soft: 14 },
  // Right boulevard tree tops overlapping lower building podiums
  { cx: 1128, cy: 632, rx: 68, ry: 34, soft: 12 },
  { cx: 1265, cy: 626, rx: 74, ry: 38, soft: 12 },
  { cx: 1368, cy: 634, rx: 76, ry: 38, soft: 12 },
  { cx: 1482, cy: 644, rx: 82, ry: 40, soft: 14 },
  { cx: 1608, cy: 654, rx: 88, ry: 42, soft: 14 },
];

function paintFacades(out: Uint8Array): void {
  for (let i = 0; i < BUILDINGS.length; i++) {
    const b = BUILDINGS[i];
    const w = b.x1 - b.x0;
    const h = b.y1 - b.y0;
    const mx0 = Math.max(0, Math.floor((b.x0 - 3) / SX));
    const mx1 = Math.min(CITY_MASK_WIDTH - 1, Math.ceil((b.x1 + 3) / SX));
    const my0 = Math.max(0, Math.floor((b.y0 - 3) / SY));
    const my1 = Math.min(CITY_MASK_HEIGHT - 1, Math.ceil((b.y1 + 3) / SY));

    for (let my = my0; my <= my1; my++) {
      const py = (my + 0.5) * SY;
      const topDist = py - b.y0;
      const botDist = b.y1 - py;
      const alphaY = smoothstep(-1.5, 1.5, Math.min(topDist, botDist));
      if (alphaY <= 0) continue;

      const vNorm = clamp01(topDist / h);
      const rowPos = vNorm * b.rows;
      const rowIdx = Math.floor(rowPos);
      const rowFrac = rowPos - rowIdx;
      const inWinY = smoothstep(0.14, 0.28, rowFrac) * (1 - smoothstep(0.72, 0.86, rowFrac));
      const roofRim = (1 - smoothstep(2.2, 6.8, topDist)) * smoothstep(-1.5, 0.8, topDist);

      for (let mx = mx0; mx <= mx1; mx++) {
        const px = (mx + 0.5) * SX;
        const leftDist = px - b.x0;
        const rightDist = b.x1 - px;
        const alphaX = smoothstep(-1.5, 1.5, Math.min(leftDist, rightDist));
        const alpha = alphaX * alphaY;
        if (alpha <= 0) continue;

        const uNorm = clamp01(leftDist / w);
        const colPos = uNorm * b.cols;
        const colIdx = Math.floor(colPos);
        const colFrac = colPos - colIdx;
        const inWinX = smoothstep(0.16, 0.30, colFrac) * (1 - smoothstep(0.70, 0.84, colFrac));

        const tex = (fbm2(px * 0.045 + b.seed * 7, py * 0.045) - 0.5) * 0.09;
        let val = b.body * (0.94 + 0.14 * (1 - vNorm)) + tex;

        // Window grid accents with deterministic lit variation
        const cellMask = inWinX * inWinY;
        if (cellMask > 0.01 && topDist > 6 && leftDist > 3 && rightDist > 3) {
          const litHash = hash2(colIdx + b.seed * 37, rowIdx + b.seed * 19);
          const lit = litHash > 0.26 ? 0.45 + 0.55 * litHash : 0.12;
          val = Math.max(val, b.body + (b.winPeak - b.body) * cellMask * lit);
        }

        // Roof rim and city-facing side rim accents
        if (roofRim > 0) {
          val = Math.max(val, b.rim * roofRim);
        }
        if (b.rimSide !== 0) {
          const edgeDist = b.rimSide > 0 ? rightDist : leftDist;
          const sideRim = (1 - smoothstep(1.0, 5.5, edgeDist)) * smoothstep(-1.5, 1.0, edgeDist);
          val = Math.max(val, b.rim * 0.86 * sideRim);
        }

        writeMax(out, mx, my, 0, val * alpha);
      }
    }
  }

  // Left Art-Deco hero arch highlight (L1)
  const archCx = 148;
  const archCy = 468;
  for (let my = Math.floor(398 / SY); my <= Math.ceil(545 / SY); my++) {
    const py = (my + 0.5) * SY;
    for (let mx = Math.floor(120 / SX); mx <= Math.ceil(176 / SX); mx++) {
      const px = (mx + 0.5) * SX;
      const dx = (px - archCx) / 21;
      const dy = py < archCy ? (py - archCy) / 56 : Math.max(0, (py - 538) / 10);
      const r = Math.hypot(dx, dy);
      if (r < 1.15 && py <= 542) {
        const rim = Math.exp(-Math.pow((r - 0.88) / 0.18, 2));
        const body = (1 - smoothstep(0.85, 1.08, r)) * 0.68;
        writeMax(out, mx, my, 0, Math.max(body, rim * 0.98));
      }
    }
  }

  // Right neoclassical dome + spire rim (R6)
  const domeCx = 1588;
  const domeBaseY = 330;
  for (let my = Math.floor(256 / SY); my <= Math.ceil(334 / SY); my++) {
    const py = (my + 0.5) * SY;
    for (let mx = Math.floor(1544 / SX); mx <= Math.ceil(1632 / SX); mx++) {
      const px = (mx + 0.5) * SX;
      // Dome hemisphere
      const dx = (px - domeCx) / 38;
      const dy = (py - domeBaseY) / 48;
      if (py <= domeBaseY + 2) {
        const r = Math.hypot(dx, dy);
        if (r < 1.08) {
          const fill = (1 - smoothstep(0.92, 1.06, r)) * 0.52;
          const rim = Math.exp(-Math.pow((r - 0.92) / 0.12, 2)) * 1.0;
          const rib = (0.5 + 0.5 * Math.cos(dx * Math.PI * 5)) * 0.16 * (1 - smoothstep(0.85, 1.0, r));
          writeMax(out, mx, my, 0, Math.max(fill + rib, rim));
        }
      }
      // Cupola finial
      const spDist = Math.abs(px - domeCx);
      if (py >= 258 && py <= 284 && spDist < 5.5) {
        const sp = (1 - smoothstep(1.2, 5.2, spDist)) * 0.92;
        writeMax(out, mx, my, 0, sp);
      }
    }
  }

  // Exclude trees and foliage canopies from building facades
  for (let i = 0; i < FACADE_TREE_CUTOUTS.length; i++) {
    attenuateEllipse(out, 0, FACADE_TREE_CUTOUTS[i]);
  }

  // Cleanly clip right skyline bottom along undulating boulevard treeline
  for (let mx = Math.floor(900 / SX); mx < CITY_MASK_WIDTH; mx++) {
    const px = (mx + 0.5) * SX;
    const t = clamp01((px - 900) / (PLATE_W - 900));
    const canopyY = 616 + t * 44 + Math.sin(px * 0.042) * 6 + (valueNoise(px * 0.03, 9.1) - 0.5) * 10;
    const myStart = Math.max(0, Math.floor((canopyY - 12) / SY));
    for (let my = myStart; my < CITY_MASK_HEIGHT; my++) {
      const idx = (my * CITY_MASK_WIDTH + mx) * 4;
      const cur = out[idx];
      if (cur === 0) continue;
      const py = (my + 0.5) * SY;
      const keep = 1 - smoothstep(canopyY - 10, canopyY + 6, py);
      out[idx] = Math.round(cur * keep);
    }
  }
}

interface RoadEdge {
  x0: number;
  y0: number;
  nx: number;
  ny: number;
  feather: number;
}

function makeRoadEdge(x0: number, y0: number, x1: number, y1: number, feather: number): RoadEdge {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  // Inward normal for clockwise polygon in screen space (y down) is (-dy, dx) / len
  return { x0, y0, nx: -dy / len, ny: dx / len, feather };
}

const ROAD_EDGES: readonly RoadEdge[] = [
  makeRoadEdge(818, 634, 1672, 853, 12), // Upper-right curb along boulevard trees
  makeRoadEdge(1672, 853, 1672, 941, 0), // Right viewport border
  makeRoadEdge(1672, 941, 1210, 941, 0), // Bottom viewport border
  makeRoadEdge(1210, 941, 992, 781, 14), // Lower-left curb along flowering bushes
  makeRoadEdge(992, 781, 818, 634, 12),  // Upper-left curb along median palms
];

const ROAD_TREE_CUTOUTS: readonly EllipseSpec[] = [
  // Overhanging median palm fronds and bottom-left flowering bush lobes
  { cx: 862, cy: 696, rx: 46, ry: 28, soft: 10 },
  { cx: 922, cy: 742, rx: 46, ry: 30, soft: 10 },
  { cx: 1010, cy: 826, rx: 52, ry: 34, soft: 12 },
  { cx: 1106, cy: 904, rx: 56, ry: 38, soft: 12 },
  // Subtle right-curb overhanging palm tips
  { cx: 1030, cy: 682, rx: 52, ry: 18, soft: 10 },
  { cx: 1280, cy: 746, rx: 64, ry: 20, soft: 10 },
  { cx: 1540, cy: 814, rx: 68, ry: 20, soft: 10 },
];

const RAIL_CONTROL_PTS: readonly [number, number][] = [
  [495, 595],
  [602, 606],
  [722, 625],
  [780, 650],
  [736, 682],
  [596, 728],
  [380, 782],
  [175, 826],
  [-10, 862],
];

function sampleCatmullRom(pts: readonly [number, number][], steps: number): Array<{ x: number; y: number; t: number }> {
  const out: Array<{ x: number; y: number; t: number }> = [];
  const last = pts.length - 1;
  for (let i = 0; i <= steps; i++) {
    const u = (i / steps) * last;
    const seg = Math.min(last - 1, Math.floor(u));
    const f = u - seg;
    const p0 = pts[Math.max(0, seg - 1)];
    const p1 = pts[seg];
    const p2 = pts[seg + 1];
    const p3 = pts[Math.min(last, seg + 2)];
    const f2 = f * f;
    const f3 = f2 * f;
    const x =
      0.5 *
      (2 * p1[0] +
        (-p0[0] + p2[0]) * f +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * f2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * f3);
    const y =
      0.5 *
      (2 * p1[1] +
        (-p0[1] + p2[1]) * f +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * f2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * f3);
    out.push({ x, y, t: i / steps });
  }
  return out;
}

function paintWetBoulevardAndRail(out: Uint8Array): void {
  // 1) Wet boulevard (primary G channel)
  const rx0 = Math.max(0, Math.floor(810 / SX));
  const ry0 = Math.max(0, Math.floor(628 / SY));

  for (let my = ry0; my < CITY_MASK_HEIGHT; my++) {
    const py = (my + 0.5) * SY;
    const depth = clamp01((py - 634) / (941 - 634));
    for (let mx = rx0; mx < CITY_MASK_WIDTH; mx++) {
      const px = (mx + 0.5) * SX;

      let mask = 1;
      for (let e = 0; e < ROAD_EDGES.length; e++) {
        const edge = ROAD_EDGES[e];
        const d = (px - edge.x0) * edge.nx + (py - edge.y0) * edge.ny;
        if (edge.feather <= 0) {
          if (d < 0) {
            mask = 0;
            break;
          }
        } else {
          if (d <= -edge.feather * 0.25) {
            mask = 0;
            break;
          }
          const f = smoothstep(-edge.feather * 0.25, edge.feather, d);
          if (f < mask) mask = f;
        }
      }
      if (mask <= 0.004) continue;

      // Perspective coordinates radiating from vanishing point (818, 634)
      const vx = px - 818;
      const vy = Math.max(1, py - 634);
      const slope = vx / vy; // ~1.18 (left curb) to ~3.90 (right curb)
      const laneU = clamp01((slope - 1.15) / 2.72);
      const rayDist = Math.hypot(vx, vy);

      // Wet asphalt base body (moderate 100-145) + perspective puddle streaks + specular peaks (255)
      const puddleNoise = fbm2(laneU * 11.5, rayDist * 0.009 + 4.2);
      const fineRipple = valueNoise(px * 0.055, py * 0.14);
      const laneTracks = 0.5 + 0.5 * Math.sin(laneU * Math.PI * 6.0 - 0.6);
      const curbGlow = smoothstep(0.05, 0.22, laneU) * (1 - smoothstep(0.84, 0.98, laneU));

      const baseBody = (0.39 + 0.15 * depth) * (0.88 + 0.22 * curbGlow);
      const puddleLift = smoothstep(0.42, 0.82, puddleNoise) * 0.34 * (0.55 + 0.45 * depth);
      const specularGlint =
        smoothstep(0.56, 0.86, puddleNoise * 0.72 + laneTracks * 0.28) *
        (0.7 + 0.3 * fineRipple) *
        (0.32 + 0.26 * depth);

      // Subtle dashed center lane catch-lights
      const laneDash =
        Math.exp(-Math.pow((laneU - 0.46) / 0.032, 2)) *
        smoothstep(0.25, 0.75, Math.sin(rayDist * 0.065)) *
        0.22;

      const wetVal = clamp01(baseBody + puddleLift + specularGlint + laneDash) * mask;
      writeMax(out, mx, my, 1, wetVal);
    }
  }

  for (let i = 0; i < ROAD_TREE_CUTOUTS.length; i++) {
    attenuateEllipse(out, 1, ROAD_TREE_CUTOUTS[i]);
  }

  // 2) Secondary rail glints along curved elevated viaduct (495,595 -> 785,650 -> lower left y920)
  const samples = sampleCatmullRom(RAIL_CONTROL_PTS, 96);
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 0.001) continue;
    const tx = dx / segLen;
    const ty = dy / segLen;
    // Inward normal of the clockwise U-curve
    const nx = -ty;
    const ny = tx;

    const tMid = 0.5 * (a.t + b.t);
    const scale = 0.18 + 0.82 * Math.pow(tMid, 1.45);
    const padX = 56 * scale + 8;
    const padTop = 160 * scale + 12;
    const padBot = 68 * scale + 8;

    const minX = Math.min(a.x, b.x) - padX;
    const maxX = Math.max(a.x, b.x) + padX;
    const minY = Math.min(a.y, b.y) - padTop;
    const maxY = Math.max(a.y, b.y) + padBot;

    const mx0 = Math.max(0, Math.floor(minX / SX));
    const mx1 = Math.min(CITY_MASK_WIDTH - 1, Math.ceil(maxX / SX));
    const my0 = Math.max(0, Math.floor(minY / SY));
    const my1 = Math.min(CITY_MASK_HEIGHT - 1, Math.ceil(maxY / SY));

    for (let my = my0; my <= my1; my++) {
      const py = (my + 0.5) * SY;
      for (let mx = mx0; mx <= mx1; mx++) {
        const px = (mx + 0.5) * SX;
        const rx = px - a.x;
        const ry = py - a.y;
        const proj = rx * tx + ry * ty;
        if (proj < -4 || proj > segLen + 4) continue;
        const projClamped = Math.max(0, Math.min(segLen, proj));
        const cx = a.x + tx * projClamped;
        const cy = a.y + ty * projClamped;
        const ox = px - cx;
        const oy = py - cy;
        const alongEnd = Math.abs(proj - projClamped);
        const endFade = 1 - smoothstep(0, 4, alongEnd);

        const s = 0.18 + 0.82 * Math.pow(a.t + (b.t - a.t) * (projClamped / segLen), 1.45);
        const dPerp = ox * nx + oy * ny; // Positive toward inside of curve

        // Longitudinal specular shimmer along steel rails
        const shimmer = 0.74 + 0.26 * valueNoise(px * 0.032 + 3.1, py * 0.032);
        const railW = 2.4 + 3.8 * s;

        // Twin primary steel rail ribbons + outer deck edge gleam
        const rInner = Math.exp(-Math.pow((dPerp - 26 * s) / railW, 2));
        const rOuter = Math.exp(-Math.pow((dPerp + 14 * s) / railW, 2));
        const deckLip = Math.exp(-Math.pow((dPerp + 54 * s) / (railW * 0.85), 2)) * 0.44;
        const trackBed =
          smoothstep(-26 * s, -12 * s, dPerp) * (1 - smoothstep(24 * s, 36 * s, dPerp)) * 0.18;

        // Upper metallic handrail glint (prominent along foreground sweep, above inner edge)
        let handrail = 0;
        if (tMid > 0.34) {
          const hrX = cx + nx * (38 * s);
          const hrY = cy + ny * (38 * s) - 108 * s;
          const hrDist = Math.hypot(px - hrX, py - hrY);
          const hrVis = smoothstep(0.34, 0.52, tMid);
          handrail = Math.exp(-Math.pow(hrDist / (2.2 + 2.4 * s), 2)) * 0.54 * hrVis;
        }

        const railVal =
          Math.max(
            (rInner * 0.78 + rOuter * 0.84 + deckLip + trackBed) * shimmer,
            handrail * shimmer,
          ) *
          endFade *
          (0.62 + 0.38 * s);

        if (railVal > 0.03) {
          writeMax(out, mx, my, 1, railVal);
        }
      }
    }
  }
}

const CLOUD_PUFFS: readonly CloudPuff[] = [
  // Upper-left high wispy bank
  { cx: 195, cy: 112, rx: 110, ry: 48, strength: 0.72 },
  { cx: 325, cy: 128, rx: 105, ry: 52, strength: 0.76 },
  { cx: 430, cy: 170, rx: 95, ry: 46, strength: 0.70 },
  // Mid-left billowing ridge behind towers
  { cx: 365, cy: 360, rx: 86, ry: 58, strength: 0.82 },
  { cx: 465, cy: 372, rx: 92, ry: 66, strength: 0.88 },
  { cx: 540, cy: 432, rx: 82, ry: 54, strength: 0.84 },
  // Low valley cloud bank flanking Monas (avoiding Monas + flame at x785..885)
  { cx: 612, cy: 488, rx: 92, ry: 44, strength: 0.78 },
  { cx: 706, cy: 520, rx: 78, ry: 38, strength: 0.72 },
  { cx: 960, cy: 518, rx: 84, ry: 40, strength: 0.74 },
  { cx: 1058, cy: 482, rx: 94, ry: 48, strength: 0.82 },
  // Iconic billowing right cumulus tower
  { cx: 1148, cy: 420, rx: 96, ry: 64, strength: 0.90 },
  { cx: 1228, cy: 342, rx: 112, ry: 74, strength: 0.96 },
  { cx: 1326, cy: 266, rx: 122, ry: 86, strength: 1.0 },
  { cx: 1354, cy: 140, rx: 116, ry: 84, strength: 1.0 },
  { cx: 1456, cy: 172, rx: 118, ry: 84, strength: 0.96 },
  { cx: 1554, cy: 186, rx: 104, ry: 78, strength: 0.92 },
  { cx: 1624, cy: 126, rx: 94, ry: 68, strength: 0.86 },
];

function paintCloudEdges(out: Uint8Array): void {
  const maxMy = Math.min(CITY_MASK_HEIGHT - 1, Math.ceil(585 / SY));

  for (let my = 0; my <= maxMy; my++) {
    const py = (my + 0.5) * SY;
    const rowOff = my * CITY_MASK_WIDTH;

    for (let mx = 0; mx < CITY_MASK_WIDTH; mx++) {
      const px = (mx + 0.5) * SX;

      // Skip open midnight sky center above valley and keep Monas + flame strictly clear
      const gap = smoothstep(515, 650, px) * (1 - smoothstep(1015, 1150, px));
      const openSky = gap * (1 - smoothstep(345, 435, py));
      if (openSky >= 1) continue;
      if (px > 780 && px < 890 && py > 425 && py < 626) continue;

      let density = 0;
      let lowerBias = 0;
      for (let i = 0; i < CLOUD_PUFFS.length; i++) {
        const p = CLOUD_PUFFS[i];
        const dx = (px - p.cx) / p.rx;
        if (dx < -1.45 || dx > 1.45) continue;
        const dy = (py - p.cy) / p.ry;
        if (dy < -1.45 || dy > 1.45) continue;
        const r2 = dx * dx + dy * dy;
        if (r2 >= 2.0) continue;
        const falloff = Math.exp(-r2 * 1.45) * p.strength * (1 - smoothstep(1.5, 2, r2));
        density += falloff;
        // Favor illuminated undersides and sunlit upper puff crowns
        lowerBias += falloff * (0.68 + 0.32 * clamp01(dy * 0.7 + 0.5));
      }

      if (density < 0.14) continue;

      // Sculpt cauliflower cumulus edges with two-octave noise
      const n = fbm2(px * 0.017 + 5.3, py * 0.017 + 11.7);
      const sculpted = density + (n - 0.5) * 0.38;

      // Extract illuminated edge band: 0 in open sky, peaking along cloud rims, fading in dark interiors
      const outerEdge = smoothstep(0.28, 0.56, sculpted);
      const innerHollow = 1 - 0.28 * smoothstep(0.62, 1.25, sculpted);
      const crestDetail = smoothstep(0.45, 0.85, valueNoise(px * 0.038 + 2.1, py * 0.038)) * 0.28;
      const lightDir = lowerBias / Math.max(density, 0.001);

      let cloudVal = outerEdge * innerHollow * (0.78 + crestDetail) * (0.72 + 0.42 * lightDir);

      // Keep subtle in low valley, brighter on hero right cumulus rims
      const sideBoost = 0.96 - 0.1 * smoothstep(475, 565, px) + 0.26 * smoothstep(1060, 1180, px);
      cloudVal *= sideBoost * (1 - openSky);

      // Attenuate cleanly where buildings occlude the clouds
      const rOcc = out[(rowOff + mx) * 4] / 255;
      if (rOcc > 0.05) {
        cloudVal *= 1 - smoothstep(0.05, 0.38, rOcc);
      }

      // Soft horizon cutoff above distant trees
      cloudVal *= 1 - smoothstep(545, 582, py);

      if (cloudVal > 0.03) {
        writeMax(out, mx, my, 2, cloudVal);
      }
    }
  }
}

function paintMonasRim(out: Uint8Array): void {
  // Strictly below flame (flame occupies ~y446..482)
  const mx0 = Math.max(0, Math.floor(778 / SX));
  const mx1 = Math.min(CITY_MASK_WIDTH - 1, Math.ceil(890 / SX));
  const my0 = Math.max(0, Math.floor(483 / SY));
  const my1 = Math.min(CITY_MASK_HEIGHT - 1, Math.ceil(625 / SY));

  for (let my = my0; my <= my1; my++) {
    const py = (my + 0.5) * SY;
    if (py < 484.5 || py > 623.5) continue;

    for (let mx = mx0; mx <= mx1; mx++) {
      const px = (mx + 0.5) * SX;
      let val = 0;

      // 1) Top observation collar immediately below flame (y485..492)
      if (py >= 485 && py <= 493) {
        const halfW = py < 488 ? 10 : 14;
        const dx = halfW - Math.abs(px - 834);
        const topFade = smoothstep(484.8, 486.8, py);
        const botFade = 1 - smoothstep(491.5, 493.5, py);
        const inside = smoothstep(-1.5, 1.5, dx) * topFade * botFade;
        if (inside > 0) {
          const rim = 1 - smoothstep(0.5, 3.8, dx);
          const lip = Math.exp(-Math.pow((py - 490.2) / 1.8, 2));
          val = Math.max(val, (0.44 + 0.52 * Math.max(rim, lip * 0.85)) * inside);
        }
      }

      // 2) Tapered marble shaft: x828..839 at y490 to x822..846 at y598
      if (py >= 489.5 && py <= 599.5) {
        const t = clamp01((py - 490) / (598 - 490));
        const xL = 828 + (822 - 828) * t;
        const xR = 839 + (846 - 839) * t;
        const edgeDist = Math.min(px - xL, xR - px);
        const insideX = smoothstep(-1.5, 1.5, edgeDist);
        const insideY = smoothstep(489.5, 491.2, py) * (1 - smoothstep(597.8, 599.5, py));
        const inside = insideX * insideY;
        if (inside > 0) {
          const sideRim = 1 - smoothstep(1.2, 4.2, edgeDist);
          const marbleBody = 0.41 + 0.08 * t;
          val = Math.max(val, (marbleBody + (1.0 - marbleBody) * sideRim) * inside);
        }
      }

      // 3) Viewing deck / chalice cup: x792..877 at y598 tapering to x808..860 at y616
      if (py >= 596.5 && py <= 617.5) {
        const t = clamp01((py - 598) / (616 - 598));
        const xL = 792 + (808 - 792) * t;
        const xR = 877 + (860 - 877) * t;
        const edgeDist = Math.min(px - xL, xR - px);
        const insideX = smoothstep(-1.5, 1.5, edgeDist);
        const insideY = smoothstep(596.8, 598.4, py) * (1 - smoothstep(615.8, 617.5, py));
        const inside = insideX * insideY;
        if (inside > 0) {
          const topLip = Math.exp(-Math.pow((py - 598.8) / 2.1, 2));
          const sideRim = 1 - smoothstep(0.5, 4.4, edgeDist);
          const deckBody = 0.44 + 0.08 * (1 - t);
          val = Math.max(val, (deckBody + (1.0 - deckBody) * Math.max(topLip, sideRim * 0.96)) * inside);
        }
      }

      // 4) Stepped base plinth around y615..622 (centered x834, base y620)
      if (py >= 614.5 && py <= 623) {
        const edgeDist = Math.min(px - 786, 882 - px);
        const insideX = smoothstep(-1.5, 1.5, edgeDist);
        const insideY = smoothstep(614.8, 616.5, py) * (1 - smoothstep(620.5, 622.8, py));
        const inside = insideX * insideY;
        if (inside > 0) {
          const terraceRim = Math.exp(-Math.pow((py - 617.2) / 1.9, 2));
          const sideRim = 1 - smoothstep(0.5, 4.5, edgeDist);
          const baseBody = 0.40;
          val = Math.max(val, (baseBody + 0.52 * Math.max(terraceRim, sideRim)) * inside);
        }
      }

      if (val > 0.01) {
        writeMax(out, mx, my, 3, val);
      }
    }
  }
}

export function createCityMask(): Uint8Array {
  const out = new Uint8Array(CITY_MASK_WIDTH * CITY_MASK_HEIGHT * 4);
  paintFacades(out);
  paintWetBoulevardAndRail(out);
  paintCloudEdges(out);
  paintMonasRim(out);
  return out;
}
