interface GlyphLayout {
  readonly char: string;
  readonly x: number;
}

interface SparkleAnchor {
  readonly dx: number;
  readonly dy: number;
  readonly u: number;
  readonly size: number;
  readonly freq: number;
  readonly phase: number;
  readonly warm: boolean;
}

interface YearCache {
  readonly key: string;
  readonly art: HTMLCanvasElement;
  readonly mask: HTMLCanvasElement;
  readonly glint: HTMLCanvasElement;
  readonly artCssW: number;
  readonly artCssH: number;
  readonly maskCssW: number;
  readonly maskCssH: number;
  readonly inkW: number;
  readonly inkH: number;
  readonly flecks: readonly SparkleAnchor[];
  readonly stars: readonly SparkleAnchor[];
}

const DIGITS = ['2', '0', '2', '7'] as const;
const OPTICAL_KERN = [0.044, 0.046, 0.022, 0] as const;
const SCALE_Y = 1.05;
const FONT_FAMILY = "Midnight, 'Times New Roman', serif";
const REVEAL_START = 0.45;
const REVEAL_END = 1.55;

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function createPrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(pw: number, ph: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(pw));
  canvas.height = Math.max(1, Math.round(ph));
  return canvas;
}

function measureGlyphs(
  ctx: CanvasRenderingContext2D,
  fontSize: number,
): {
  glyphs: GlyphLayout[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  ctx.font = `500 ${fontSize}px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const glyphs: GlyphLayout[] = [];
  let cursor = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < DIGITS.length; i++) {
    const ch = DIGITS[i];
    const m = ctx.measureText(ch);
    const left = Number.isFinite(m.actualBoundingBoxLeft) ? m.actualBoundingBoxLeft : 0;
    const right = Number.isFinite(m.actualBoundingBoxRight) ? m.actualBoundingBoxRight : m.width;
    const ascent = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : fontSize * 0.72;
    const descent = Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : fontSize * 0.03;

    glyphs.push({ char: ch, x: cursor });
    if (cursor - left < minX) minX = cursor - left;
    if (cursor + right > maxX) maxX = cursor + right;
    if (-ascent < minY) minY = -ascent;
    if (descent > maxY) maxY = descent;

    cursor += m.width + fontSize * OPTICAL_KERN[i];
  }

  return { glyphs, minX, maxX, minY, maxY };
}

function drawGlyphs(
  ctx: CanvasRenderingContext2D,
  glyphs: readonly GlyphLayout[],
  fontSize: number,
  originX: number,
  originY: number,
  mode: 'fill' | 'stroke',
): void {
  ctx.save();
  ctx.translate(originX, originY);
  ctx.scale(1, SCALE_Y);
  ctx.font = `500 ${fontSize}px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i];
    if (mode === 'fill') ctx.fillText(g.char, g.x, 0);
    else ctx.strokeText(g.char, g.x, 0);
  }
  ctx.restore();
}

function extractAnchors(
  mask: HTMLCanvasElement,
  maskCssW: number,
  maskCssH: number,
  inkW: number,
  inkH: number,
): { flecks: SparkleAnchor[]; stars: SparkleAnchor[] } {
  const rand = createPrng(202701);
  const flecks: SparkleAnchor[] = [];
  const stars: SparkleAnchor[] = [];

  const pw = 128;
  const ph = Math.max(24, Math.round((pw * maskCssH) / Math.max(1, maskCssW)));
  let pixels: Uint8ClampedArray | null = null;

  try {
    const probe = makeCanvas(pw, ph);
    const pctx = probe.getContext('2d');
    if (pctx) {
      pctx.drawImage(mask, 0, 0, pw, ph);
      pixels = pctx.getImageData(0, 0, pw, ph).data;
    }
  } catch {
    pixels = null;
  }

  const alphaAt = (ix: number, iy: number): number => {
    if (!pixels || ix < 0 || iy < 0 || ix >= pw || iy >= ph) return 0;
    return pixels[(iy * pw + ix) * 4 + 3];
  };

  const tooClose = (list: readonly SparkleAnchor[], dx: number, dy: number, minDist: number): boolean => {
    const minD2 = minDist * minDist;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const ox = a.dx - dx;
      const oy = a.dy - dy;
      if (ox * ox + oy * oy < minD2) return true;
    }
    return false;
  };

  if (pixels) {
    // 1) Interior fine golden twinkle flecks (guaranteed inside glyph ink)
    const minFleckDist = Math.max(7, inkW * 0.032);
    for (let tries = 0; tries < 700 && flecks.length < 34; tries++) {
      const ix = Math.floor(rand() * pw);
      const iy = Math.floor(rand() * ph);
      if (alphaAt(ix, iy) < 200) continue;
      const dx = ((ix + 0.5) / pw - 0.5) * maskCssW;
      const dy = ((iy + 0.5) / ph - 0.5) * maskCssH;
      if (tooClose(flecks, dx, dy, minFleckDist)) continue;
      flecks.push({
        dx,
        dy,
        u: clamp01(dx / Math.max(1, inkW) + 0.5),
        size: 0.95 + rand() * 1.35,
        freq: 0.24 + rand() * 0.28,
        phase: rand() * Math.PI * 2,
        warm: rand() < 0.45,
      });
    }

    // 2) Edge/crest 4-point star sparkle anchors distributed across the 4 numerals
    const minStarDist = Math.max(18, inkW * 0.088);
    for (let tries = 0; tries < 900 && stars.length < 12; tries++) {
      const ix = Math.floor(rand() * pw);
      const iy = Math.floor(rand() * ph);
      const a = alphaAt(ix, iy);
      if (a < 150) continue;
      const nearEdge =
        alphaAt(ix - 2, iy) < 90 ||
        alphaAt(ix + 2, iy) < 90 ||
        alphaAt(ix, iy - 2) < 90 ||
        alphaAt(ix, iy + 2) < 90;
      if (!nearEdge) continue;
      const dx = ((ix + 0.5) / pw - 0.5) * maskCssW;
      const dy = ((iy + 0.5) / ph - 0.5) * maskCssH;
      if (tooClose(stars, dx, dy, minStarDist)) continue;
      stars.push({
        dx,
        dy,
        u: clamp01(dx / Math.max(1, inkW) + 0.5),
        size: 4.5 + rand() * 5.0,
        freq: 0.14 + rand() * 0.12,
        phase: rand() * Math.PI * 2,
        warm: rand() < 0.55,
      });
    }
  }

  // Fallback anchors if getImageData was unavailable in a headless test harness
  if (stars.length === 0) {
    for (let i = 0; i < 8; i++) {
      const u = 0.08 + (i / 7) * 0.84;
      stars.push({
        dx: (u - 0.5) * inkW,
        dy: ((i % 2 === 0 ? -0.34 : 0.28) + (rand() - 0.5) * 0.14) * inkH,
        u,
        size: 5 + rand() * 4,
        freq: 0.15 + rand() * 0.1,
        phase: rand() * Math.PI * 2,
        warm: i % 2 === 0,
      });
    }
  }

  return { flecks, stars };
}

function buildCache(w: number, h: number, density: number, fontReady: boolean, key: string): YearCache | null {
  if (typeof document === 'undefined') return null;

  const measureCanvas = makeCanvas(4, 4);
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return null;

  // Measure at reference size 100 to match target ink width accurately
  const ref = measureGlyphs(mctx, 100);
  const refInkW = Math.max(1, ref.maxX - ref.minX);
  const refInkH = Math.max(1, (ref.maxY - ref.minY) * SCALE_Y);

  const landscape = w >= h;
  const targetW = landscape ? Math.min(0.36 * w, 0.58 * h) : 0.49 * w;
  const maxH = h * (landscape ? 0.22 : 0.16);
  const fontSize = Math.max(24, 100 * Math.min(targetW / refInkW, maxH / refInkH));

  // Re-measure at exact final font size for crisp ink centering
  const fin = measureGlyphs(mctx, fontSize);
  const inkW = Math.max(1, fin.maxX - fin.minX);
  const inkH = Math.max(1, (fin.maxY - fin.minY) * SCALE_Y);
  const inkCenterX = (fin.minX + fin.maxX) * 0.5;
  const inkCenterY = (fin.minY + fin.maxY) * 0.5 * SCALE_Y;

  const bloomPad = Math.ceil(Math.max(28, fontSize * 0.28));
  const artCssW = Math.ceil(inkW + bloomPad * 2);
  const artCssH = Math.ceil(inkH + bloomPad * 2);

  const maskPad = 8;
  const maskCssW = Math.ceil(inkW + maskPad * 2);
  const maskCssH = Math.ceil(inkH + maskPad * 2);

  const art = makeCanvas(artCssW * density, artCssH * density);
  const mask = makeCanvas(maskCssW, maskCssH);
  const glint = makeCanvas(maskCssW, maskCssH);

  const actx = art.getContext('2d');
  const kctx = mask.getContext('2d');
  if (!actx || !kctx) return null;

  // 1) Clean solid white silhouette mask at 1x for glint sweep clipping & anchor extraction
  const maskOriginX = maskCssW * 0.5 - inkCenterX;
  const maskOriginY = maskCssH * 0.5 - inkCenterY;
  kctx.fillStyle = '#ffffff';
  drawGlyphs(kctx, fin.glyphs, fontSize, maskOriginX, maskOriginY, 'fill');

  // 2) Bake rich golden serif numerals with internal gold flecks & soft bloom at up to 2x density
  const artOriginX = artCssW * 0.5 - inkCenterX;
  const artOriginY = artCssH * 0.5 - inkCenterY;
  // drawGlyphs translates to the alphabetic baseline before applying gradients.
  const topY = fin.minY;
  const botY = fin.maxY;

  // Build crisp gold-filled + flecked glyph layer on a matching high-res scratch canvas first
  const body = makeCanvas(art.width, art.height);
  const bctx = body.getContext('2d');
  if (!bctx) return null;
  bctx.scale(density, density);

  const goldGrad = bctx.createLinearGradient(0, topY, 0, botY);
  goldGrad.addColorStop(0.0, '#fff5cf');
  goldGrad.addColorStop(0.18, '#ffd978');
  goldGrad.addColorStop(0.46, '#f4b53f');
  goldGrad.addColorStop(0.72, '#df9322');
  goldGrad.addColorStop(0.88, '#f7c85a');
  goldGrad.addColorStop(1.0, '#c77c18');

  bctx.fillStyle = goldGrad;
  drawGlyphs(bctx, fin.glyphs, fontSize, artOriginX, artOriginY, 'fill');

  // Fine golden flecks clipped strictly inside the glyph strokes (source-atop preserves sharp edges)
  bctx.save();
  bctx.globalCompositeOperation = 'source-atop';
  const rand = createPrng(fontReady ? 202799 : 202711);
  const fleckCount = Math.min(6000, Math.round(inkW * inkH / 14));
  const xStart = artCssW * 0.5 - inkW * 0.52;
  const yStart = artCssH * 0.5 - inkH * 0.52;
  const spanW = inkW * 1.04;
  const spanH = inkH * 1.04;
  const baseDot = Math.min(0.75, Math.max(0.42, fontSize * 0.0025));

  for (let i = 0; i < fleckCount; i++) {
    const fx = xStart + rand() * spanW;
    const fy = yStart + rand() * spanH;
    const kind = rand();
    const r = baseDot * (0.55 + rand() * 1.35);

    if (kind < 0.42) {
      bctx.fillStyle = `rgba(255, 250, 224, ${(0.36 + rand() * 0.54).toFixed(3)})`;
    } else if (kind < 0.78) {
      bctx.fillStyle = `rgba(255, 214, 102, ${(0.32 + rand() * 0.48).toFixed(3)})`;
    } else {
      bctx.fillStyle = `rgba(154, 84, 10, ${(0.24 + rand() * 0.34).toFixed(3)})`;
    }

    bctx.beginPath();
    bctx.arc(fx, fy, r, 0, Math.PI * 2);
    bctx.fill();
  }

  // Subtle metallic highlight sheen along upper/inner serif bevels
  const bevelGrad = bctx.createLinearGradient(0, topY, 0, botY);
  bevelGrad.addColorStop(0, 'rgba(255, 251, 232, 0.72)');
  bevelGrad.addColorStop(0.5, 'rgba(255, 222, 130, 0.28)');
  bevelGrad.addColorStop(1, 'rgba(255, 240, 185, 0.58)');
  bctx.strokeStyle = bevelGrad;
  bctx.lineWidth = Math.max(1.0, fontSize * 0.015);
  bctx.lineJoin = 'round';
  drawGlyphs(bctx, fin.glyphs, fontSize, artOriginX, artOriginY, 'stroke');
  bctx.restore();

  // 3) Composite baked bloom + subtle contrast backing + crisp flecked gold body onto art canvas
  actx.scale(density, density);

  // Restrained dark warm backing keeps numerals crisp over bright bursts
  actx.save();
  actx.shadowColor = 'rgba(18, 9, 4, 0.55)';
  actx.shadowBlur = Math.max(8, fontSize * 0.08) * density;
  actx.shadowOffsetY = Math.max(1.5, fontSize * 0.012) * density;
  actx.fillStyle = 'rgba(30, 16, 6, 0.38)';
  drawGlyphs(actx, fin.glyphs, fontSize, artOriginX, artOriginY, 'fill');
  actx.restore();

  // Wide subtle golden-amber outer bloom (baked once -> zero per-frame blur cost)
  actx.save();
  actx.globalCompositeOperation = 'screen';
  actx.shadowColor = 'rgba(255, 174, 52, 0.55)';
  actx.shadowBlur = Math.max(16, fontSize * 0.19) * density;
  actx.fillStyle = 'rgba(255, 184, 68, 0.36)';
  drawGlyphs(actx, fin.glyphs, fontSize, artOriginX, artOriginY, 'fill');

  // Tight luminous champagne-gold inner halo
  actx.shadowColor = 'rgba(255, 228, 138, 0.65)';
  actx.shadowBlur = Math.max(7, fontSize * 0.075) * density;
  actx.fillStyle = 'rgba(255, 224, 128, 0.28)';
  drawGlyphs(actx, fin.glyphs, fontSize, artOriginX, artOriginY, 'fill');
  actx.restore();

  // Crisp golden flecked numerals on top
  actx.drawImage(body, 0, 0, artCssW, artCssH);

  // Hairline champagne-gold edge rim for razor readability
  actx.save();
  actx.strokeStyle = 'rgba(255, 244, 198, 0.56)';
  actx.lineWidth = Math.max(0.65, fontSize * 0.0055);
  actx.lineJoin = 'round';
  drawGlyphs(actx, fin.glyphs, fontSize, artOriginX, artOriginY, 'stroke');
  actx.restore();

  const { flecks, stars } = extractAnchors(mask, maskCssW, maskCssH, inkW, inkH);

  return {
    key,
    art,
    mask,
    glint,
    artCssW,
    artCssH,
    maskCssW,
    maskCssH,
    inkW,
    inkH,
    flecks,
    stars,
  };
}

function activeSweepProgress(age: number): { progress: number; strength: number } | null {
  // Celebratory opening glint sweep as 2027 finishes its reveal
  const openStart = 0.85;
  const openDur = 1.3;
  if (age >= openStart && age <= openStart + openDur) {
    return { progress: (age - openStart) / openDur, strength: 1.0 };
  }
  // Quiet periodic ambient glint sweep thereafter
  if (age > 4.0) {
    const period = 9.5;
    const dur = 1.35;
    const local = (age - 4.0) % period;
    if (local >= 5.2 && local <= 5.2 + dur) {
      return { progress: (local - 5.2) / dur, strength: 0.62 };
    }
  }
  return null;
}

function drawFourPointStar(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  alpha: number,
  warm: boolean,
): void {
  if (alpha <= 0.015 || radius <= 0.8) return;

  // Soft warm core aura
  c.fillStyle = warm
    ? `rgba(255, 214, 118, ${(alpha * 0.28).toFixed(3)})`
    : `rgba(255, 244, 200, ${(alpha * 0.26).toFixed(3)})`;
  c.beginPath();
  c.arc(x, y, radius * 0.42, 0, Math.PI * 2);
  c.fill();

  // Tapered 4-point diamond star rays
  const arm = radius;
  const waist = Math.max(0.55, radius * 0.12);
  c.fillStyle = `rgba(255, 251, 232, ${(alpha * 0.92).toFixed(3)})`;
  c.beginPath();
  c.moveTo(x, y - arm);
  c.quadraticCurveTo(x + waist, y - waist, x + arm, y);
  c.quadraticCurveTo(x + waist, y + waist, x, y + arm);
  c.quadraticCurveTo(x - waist, y + waist, x - arm, y);
  c.quadraticCurveTo(x - waist, y - waist, x, y - arm);
  c.closePath();
  c.fill();

  // Crisp bright pinpoint center
  c.fillStyle = `rgba(255, 255, 246, ${alpha.toFixed(3)})`;
  c.beginPath();
  c.arc(x, y, Math.max(0.6, radius * 0.13), 0, Math.PI * 2);
  c.fill();
}

export function createYear(reduced: boolean): {
  draw(c: CanvasRenderingContext2D, w: number, h: number, age: number): void;
} {
  let cache: YearCache | null = null;

  return {
    draw(c: CanvasRenderingContext2D, w: number, h: number, age: number): void {
      if (!Number.isFinite(age) || age < REVEAL_START || w <= 0 || h <= 0) return;

      const dpr = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
      const density = Math.min(2, Math.max(1, Math.round(dpr * 2) / 2));
      let fontReady = true;
      if (typeof document !== 'undefined' && document.fonts) {
        try {
          fontReady = document.fonts.check("500 48px Midnight", '2027');
        } catch {
          fontReady = true;
        }
      }

      const rw = Math.round(w);
      const rh = Math.round(h);
      const key = `${rw}x${rh}@${density}:${fontReady ? 1 : 0}`;
      if (!cache || cache.key !== key) {
        cache = buildCache(w, h, density, fontReady, key);
      }
      if (!cache) return;

      const reveal = smoothstep(REVEAL_START, REVEAL_END, age);
      const alpha = Math.pow(reveal, 0.85);
      if (alpha <= 0.004) return;

      const settle = reduced ? 1 : easeOutCubic(reveal);
      const scale = reduced ? 1 : 0.962 + 0.038 * settle;
      const yLift = reduced ? 0 : (1 - settle) * Math.min(9, cache.inkH * 0.042);

      const cx = w * 0.5;
      const cy = h * 0.355 + yLift;

      c.save();
      const baseAlpha = c.globalAlpha;
      c.translate(cx, cy);
      if (scale !== 1) c.scale(scale, scale);

      // 1) Main cached golden serif numerals with baked flecks & subtle bloom
      c.globalAlpha = baseAlpha * alpha;
      c.drawImage(cache.art, -cache.artCssW * 0.5, -cache.artCssH * 0.5, cache.artCssW, cache.artCssH);

      // Soft warm arrival swell that settles cleanly as reveal completes
      if (!reduced && age < 2.1) {
        const swell = smoothstep(REVEAL_START, 1.08, age) * (1 - smoothstep(1.15, 2.05, age));
        if (swell > 0.01) {
          c.save();
          c.globalCompositeOperation = 'screen';
          c.globalAlpha = baseAlpha * swell * 0.28;
          c.drawImage(cache.art, -cache.artCssW * 0.5, -cache.artCssH * 0.5, cache.artCssW, cache.artCssH);
          c.restore();
        }
      }

      // 2) Clipped diagonal glint sweep across the golden serif strokes
      const sweep = reduced ? null : activeSweepProgress(age);
      if (sweep) {
        const gctx = cache.glint.getContext('2d');
        if (gctx) {
          const gw = cache.maskCssW;
          const gh = cache.maskCssH;
          const bandX = (-0.28 + sweep.progress * 1.56) * gw;
          const slant = gh * 0.34;
          const bandHalf = Math.max(22, gw * 0.11);

          gctx.clearRect(0, 0, gw, gh);
          gctx.globalCompositeOperation = 'source-over';
          gctx.drawImage(cache.mask, 0, 0);
          gctx.globalCompositeOperation = 'source-in';

          const grad = gctx.createLinearGradient(bandX - bandHalf, 0, bandX + bandHalf, slant);
          grad.addColorStop(0.0, 'rgba(255, 232, 160, 0)');
          grad.addColorStop(0.32, 'rgba(255, 236, 174, 0.36)');
          grad.addColorStop(0.5, 'rgba(255, 253, 238, 0.88)');
          grad.addColorStop(0.68, 'rgba(255, 230, 148, 0.34)');
          grad.addColorStop(1.0, 'rgba(255, 218, 120, 0)');
          gctx.fillStyle = grad;
          gctx.fillRect(0, 0, gw, gh);

          const sweepEnv = smoothstep(0, 0.14, sweep.progress) * (1 - smoothstep(0.84, 1, sweep.progress));
          c.save();
          c.globalCompositeOperation = 'screen';
          c.globalAlpha = baseAlpha * alpha * sweep.strength * sweepEnv * 0.82;
          c.drawImage(cache.glint, -gw * 0.5, -gh * 0.5, gw, gh);
          c.restore();
        }
      }

      // 3) Quiet golden fleck twinkles & 4-point star sparkle highlights
      c.save();
      c.globalAlpha = baseAlpha;
      c.globalCompositeOperation = 'screen';
      const sizeScale = clamp01(cache.inkH / 220) * 0.55 + 0.55;

      for (let i = 0; i < cache.flecks.length; i++) {
        const f = cache.flecks[i];
        let tw: number;
        if (reduced) {
          if (i % 3 !== 0) continue;
          tw = 0.32;
        } else {
          const wave = 0.5 + 0.5 * Math.sin(age * f.freq * Math.PI * 2 + f.phase);
          tw = wave * wave * wave * 0.72;
          if (sweep) {
            const dist = Math.abs(f.u - (-0.1 + sweep.progress * 1.2));
            tw = Math.min(1, tw + Math.exp(-(dist * dist) / 0.012) * 0.7 * sweep.strength);
          }
        }
        const a = alpha * tw;
        if (a <= 0.04) continue;
        c.fillStyle = f.warm
          ? `rgba(255, 224, 134, ${a.toFixed(3)})`
          : `rgba(255, 252, 234, ${a.toFixed(3)})`;
        c.beginPath();
        c.arc(f.dx, f.dy, f.size * sizeScale, 0, Math.PI * 2);
        c.fill();
      }

      for (let i = 0; i < cache.stars.length; i++) {
        const s = cache.stars[i];
        let pulse: number;
        if (reduced) {
          if (i % 2 !== 0) continue;
          pulse = 0.42;
        } else {
          const wv = 0.5 + 0.5 * Math.sin(age * s.freq * Math.PI * 2 + s.phase);
          pulse = Math.pow(wv, 5) * 0.88 + 0.08 * wv;
          if (sweep) {
            const dist = Math.abs(s.u - (-0.1 + sweep.progress * 1.2));
            pulse = Math.min(1, pulse + Math.exp(-(dist * dist) / 0.01) * 0.95 * sweep.strength);
          }
        }
        const a = alpha * pulse;
        if (a <= 0.05) continue;
        const r = s.size * sizeScale * (0.65 + 0.5 * pulse);
        drawFourPointStar(c, s.dx, s.dy, r, a, s.warm);
      }

      c.restore();
      c.restore();
    },
  };
}
