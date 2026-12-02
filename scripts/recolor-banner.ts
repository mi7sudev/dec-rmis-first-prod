// ============================================================================
// home-banner recolor — maps the applicant-home hero illustration from its
// periwinkle/zinc art palette onto the RMIS institutional blue family
// (user directive 2026-11-28: "add color to it, match our blue theme").
//
//   near-black strokes / hair  → deep institutional navy (#0d2f4e ramp)
//   periwinkle #7b8cf5 family  → RMIS Electric Blue #1591dc family (hue 202,
//                                lightness compressed to the brand band)
//   neutral greys (shirt/tiles)→ sky-tinted cool greys (hue 208)
//   skin + true white + alpha  → preserved verbatim
//
// Anti-aliasing survives because every pixel is mapped individually in HSL.
// Run: bun scripts/recolor-banner.ts   (overwrites public/home-banner-vector.png;
// the original stays recoverable via git).
// ============================================================================
import { readFileSync, writeFileSync } from "node:fs";
import { PNG } from "pngjs";

const FILE = "public/home-banner-vector.png";
const png = PNG.sync.read(readFileSync(FILE));
const { width, height, data } = png;

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h * 360, s, l];
}

function hue2rgb(p: number, q: number, t: number): number {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

const BRAND_HUE = 202;     // RMIS Electric Blue #1591dc hue
const NAVY = [13, 47, 78]; // #0d2f4e deep institutional ink

for (let i = 0; i < data.length; i += 4) {
  const a = data[i + 3];
  if (a < 8) continue; // transparent — untouched
  const r = data[i], g = data[i + 1], b = data[i + 2];
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

  // True white paper stays white.
  if (lum > 0.965 && sat < 0.06) continue;

  // Skin (warm, r>g>b) stays.
  if (r > g && g > b && r - b > 30 && r > 160 && sat > 0.15) continue;

  // Near-black art strokes / hair / browser chrome → deep navy ramp.
  if (max < 84) {
    const t = Math.min(1, max / 84); // 0 at black, 1 at the stroke edge
    data[i] = Math.round(NAVY[0] * (0.55 + 0.45 * t) - 4 * (1 - t));
    data[i + 1] = Math.round(NAVY[1] * (0.55 + 0.45 * t));
    data[i + 2] = Math.round(NAVY[2] * (0.55 + 0.45 * t) + 4 * (1 - t));
    continue;
  }

  const [h, s, l] = rgbToHsl(r, g, b);

  // Periwinkle blue-violet family → RMIS Electric Blue band.
  if (b > r && b - r > 40 && h >= 200 && h <= 260) {
    // Compress the lightness into the brand band (center ≈ #1591dc, L 0.47)
    // so the tiles read brand-500, not pastel; keep relative shading for AA.
    const lNew = 0.24 + Math.max(0, Math.min(1, (l - 0.5) / 0.32)) * 0.3;
    const [nr, ng, nb] = hslToRgb(BRAND_HUE, Math.min(0.82, Math.max(0.6, s)), lNew);
    data[i] = nr; data[i + 1] = ng; data[i + 2] = nb;
    continue;
  }

  // Neutral grey family (shirt, tiles, shadows) → sky-tinted cool greys.
  if (sat < 0.12 && l > 0.3) {
    const sNew = 0.14 + (1 - l) * 0.18;
    const [nr, ng, nb] = hslToRgb(208, sNew, l);
    data[i] = nr; data[i + 1] = ng; data[i + 2] = nb;
    continue;
  }
  // Everything else (skin shadows etc.) passes through untouched.
}

writeFileSync(FILE, PNG.sync.write(png));
console.log(`recolored ${FILE} (${width}x${height})`);
