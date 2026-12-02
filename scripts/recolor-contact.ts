// ============================================================================
// contact-vector recolor — aligns the contact support illustration
// (public/vector2-bg.png) onto the RMIS institutional blue family
// (2026-11-28 color-theme audit: one blue voice across every surface).
//
//   light sky blues (#60a8f8 bubbles/sweater/headset) → brand band
//     (hue 202, lightness centered so the art reads with #1591dc)
//   pale cyan circle backdrop → institutional pale sky (#e9f3fb family)
//   navy ink + whites + outlines → preserved verbatim
//
// Run: bun scripts/recolor-contact.ts  (original recoverable via git).
// ============================================================================
import { readFileSync, writeFileSync } from "node:fs";
import { PNG } from "pngjs";

const FILE = "public/vector2-bg.png";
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

for (let i = 0; i < data.length; i += 4) {
  const r = data[i], g = data[i + 1], b = data[i + 2];
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

  // Whites / near-whites stay.
  if (lum > 0.955 && sat < 0.08) continue;

  // Deep navy ink (hair, outlines, laptop, desk) stays institutional navy.
  if (lum < 0.32) continue;

  const [h, s, l] = rgbToHsl(r, g, b);

  // Pale cyan circle backdrop → institutional pale sky (hue 208).
  if (h >= 150 && h < 205 && l > 0.8 && sat < 0.25) {
    const [nr, ng, nb] = hslToRgb(208, 0.24, l);
    data[i] = nr; data[i + 1] = ng; data[i + 2] = nb;
    continue;
  }

  // Blue family (bubbles, sweater, headset, laptop rim) → brand band
  // (centered on RMIS Electric Blue #1591dc, L 0.47 — airy, on-hue).
  if (b > r && b - r > 30 && h >= 195 && h <= 260) {
    const lNew = Math.min(0.56, Math.max(0.42, 0.47 + (l - 0.65) * 0.4));
    const [nr, ng, nb] = hslToRgb(202, Math.min(0.78, Math.max(0.58, s)), lNew);
    data[i] = nr; data[i + 1] = ng; data[i + 2] = nb;
    continue;
  }
}

writeFileSync(FILE, PNG.sync.write(png));
console.log(`recolored ${FILE} (${width}x${height})`);
