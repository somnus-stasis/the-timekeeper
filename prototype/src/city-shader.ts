export const cityFragment = /* glsl */ `
varying vec2 vPlate;
varying vec2 vScreen;

uniform sampler2D uSurface;
uniform sampler2D uLight;
uniform sampler2D uStreet;
uniform float uTime;
uniform float uLite;
uniform float uRain;

const float STREET_TOP = 316.0 / 941.0;
const float STREET_INV_H = 941.0 / 625.0;

vec3 jewel(vec3 c) {
  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  return max(mix(vec3(luma), c, 1.30), vec3(0.0));
}

void main() {
  if (vPlate.x < 0.0 || vPlate.x > 1.0 || vPlate.y < 0.0 || vPlate.y > 1.0) discard;

  vec4 mask = texture2D(uSurface, vPlate);
  float maskSum = mask.r + mask.g + mask.b + mask.a;
  if (maskSum < 0.004) discard;

  float lite = step(0.5, uLite);
  float rain = clamp(uRain, 0.0, 1.0);
  float sx = clamp(vScreen.x, 0.0, 1.0);

  // Tap 1 & 2: narrow overhead irradiance (y=0.25) and wide sky spill (y=0.75)
  vec3 lightNarrow = texture2D(uLight, vec2(sx, 0.25)).rgb;
  vec3 lightWide = texture2D(uLight, vec2(sx, 0.75)).rgb;

  vec3 col = vec3(0.0);

  // Green: wet road and rails — saturated vertical broken reflections enhanced locally in rain
  if (mask.g > 0.004) {
    float tRoad = uTime * (1.0 - lite);
    float roadZone = smoothstep(0.47, 0.52, vPlate.x) * smoothstep(0.66, 0.72, vPlate.y);
    float rainRoad = rain * roadZone;
    float rainSurface = rain * mix(0.15, 1.0, roadZone);

    float w1 = sin(vPlate.y * 990.0 + sin(vPlate.x * 133.0) * 2.4 - tRoad * 2.5);
    vec3 lightRipple = lightNarrow;
    float broken = smoothstep(0.08, 0.86, 0.52 + 0.44 * w1);
    float rainGlint = 0.0;

    // Optional Tap 3: horizontally rippled narrow reflection on full quality
    if (lite < 0.5) {
      float w2 = sin(vPlate.y * 1575.0 - cos(vPlate.x * 91.0) * 1.8 + tRoad * 3.6);
      float w3 = cos(vPlate.y * 84.0 + vPlate.x * 28.0 - tRoad * 1.2);
      float shift = (w1 * 0.0085 + w2 * 0.0045) * (0.45 + 0.55 * vPlate.y) * (1.0 + 0.35 * rainRoad);
      lightRipple = texture2D(uLight, vec2(clamp(sx + shift, 0.0, 1.0), 0.25)).rgb;
      broken = smoothstep(0.04, 0.88, 0.50 + 0.34 * w1 + 0.22 * w2 + 0.16 * w3);
      if (rainRoad > 0.01) {
        float patter = 0.5 + 0.5 * sin(vPlate.y * 620.0 - vPlate.x * 240.0 + tRoad * 9.5);
        rainGlint = rainRoad * broken * patter * 0.22;
      }
    }

    vec3 roadLight = mix(lightNarrow, lightRipple, 0.65 * (1.0 - lite)) * (0.86 + 0.14 * rainRoad) + lightWide * 0.22;
    vec3 roadJewel = jewel(roadLight);

    float depthGain = 0.78 + (0.34 + 0.12 * rainRoad) * smoothstep(0.55, 0.96, vPlate.y);
    float sheen =
      (0.67 + 0.12 * rainSurface) +
      (0.48 + 0.20 * rainSurface) * broken +
      (0.27 + 0.30 * rainRoad) * broken * broken +
      rainGlint;
    float wetMask = mask.g * (1.0 + 0.32 * rainRoad * (1.0 - mask.g));
    col += roadJewel * (sheen * depthGain * wetMask);
  }

  // Red: skyline facades — subtle glass and roof-edge reflections preserving window texture
  if (mask.r > 0.004) {
    vec3 winLight = jewel(mix(lightNarrow, lightWide, 0.35));
    vec3 glassLight = lite < 0.5 ? jewel(mix(lightWide, lightNarrow, 0.32)) : winLight;
    float skyFace = mix(1.18, 0.84, smoothstep(0.14, 0.62, vPlate.y));
    float glassBand = smoothstep(0.05, 0.24, mask.r) * (1.0 - 0.65 * smoothstep(0.32, 0.78, mask.r));
    col += glassLight * (0.14 * glassBand * skyFace) + (lightWide * 0.14 + winLight * 0.52) * mask.r;
  }

  // Blue: cloud contours — soft luminous silver-lining rims without sky washout
  if (mask.b > 0.004) {
    float rimWave = mix(
      0.86 + 0.14 * sin(vPlate.x * 26.0 + vPlate.y * 19.0 - uTime * 0.35),
      1.0,
      lite
    );
    float rimShape = mask.b * (0.95 + 0.25 * mask.b);
    vec3 cloudLight = jewel(mix(lightWide, lightNarrow, 0.42));
    col += cloudLight * (0.70 * rimShape * rimWave);
  }

  // Alpha: Monas obelisk — restrained marble catch-light preserving golden flame
  if (mask.a > 0.004) {
    float flameGuard = 0.22 + 0.78 * smoothstep(0.505, 0.530, vPlate.y);
    float flute = mix(0.84 + 0.16 * cos((vPlate.x - 0.5) * 320.0), 1.0, lite);
    vec3 monasLight = mix(lightWide, lightNarrow, 0.50);
    col += monasLight * (0.48 * flameGuard * flute * mask.a);
  }

  float peak = max(col.r, max(col.g, col.b));
  if (peak < 0.002) discard;

  // Soft highlight knee keeps jewel color saturated on bright drawing/firework peaks
  if (peak > 1.0) {
    col /= 0.68 + 0.32 * peak;
  }
  col = clamp(col, 0.0, 1.0);

  // Mask final light against transparent street canvas below native y=316 to stop spill through cars/trains
  if (vPlate.y > STREET_TOP) {
    float streetY = (vPlate.y - STREET_TOP) * STREET_INV_H;
    float streetAlpha = texture2D(uStreet, vec2(vPlate.x, streetY)).a;
    float streetMask = 1.0 - smoothstep(0.06, 0.90, streetAlpha) * 0.97;
    col *= streetMask;
  }

  float maxCh = max(col.r, max(col.g, col.b));
  if (maxCh < 0.002) discard;
  gl_FragColor = vec4(col, clamp(maxCh * 0.28, 0.0, 1.0));
}
`
