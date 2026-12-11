import type {
  AlphaModeTokens,
  AlphaScale12,
  AlphaScales,
  BrandMood,
  ColorHarmonyMode,
  ColorReasoningItem,
  ContrastAuditItem,
  ContrastAuditSummary,
  ContrastChangeRecord,
  ContrastOptimizationReport,
  ContrastResult,
  DataVizPalette,
  DesignSystemSpec,
  FontFallbackCategory,
  FoundationTokens,
  GradientPreset,
  ModeGradients,
  ModePalette,
  ModeShadows,
  NeutralTemperature,
  OklchColor,
  PlatformTarget,
  PreviewThemeMode,
  SeedColorConfig,
  SemanticTokenKey,
  TonalScale,
  TypeScaleStep,
  TypographySystem,
} from '../types/designSystem';
import { sanitizeFontFamilyName, sanitizeScriptFallbacks } from './fontLoader';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export function normalizeHex(input: string, fallback = '#2563EB'): string {
  const cleaned = (input || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  return fallback.toUpperCase();
}

export function isValidHex(input: string): boolean {
  const cleaned = (input || '').trim().replace(/^#/, '');
  return /^[0-9a-fA-F]{3}$/.test(cleaned) || /^[0-9a-fA-F]{6}$/.test(cleaned);
}

export function hexToRgb(hex: string): RGB {
  const norm = normalizeHex(hex);
  const intVal = parseInt(norm.slice(1), 16);
  return {
    r: (intVal >> 16) & 255,
    g: (intVal >> 8) & 255,
    b: intVal & 255,
  };
}

export function rgbToHex({ r, g, b }: RGB): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hexToRgbaString(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${Number(clamped.toFixed(2))})`;
}

// ============================================================================
// Perceptual OKLCH Color Space (Bjorn Ottosson OKLab / OKLCH with sRGB Gamut Mapping)
// ============================================================================

function srgbChannelToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function linearToSrgbChannel(v: number): number {
  const clamped = Math.max(0, Math.min(1, v));
  const s = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.round(s * 255);
}

export function rgbToOklch({ r, g, b }: RGB): OklchColor {
  const lr = srgbChannelToLinear(r);
  const lg = srgbChannelToLinear(g);
  const lb = srgbChannelToLinear(b);

  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const b_ = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const C = Math.sqrt(a * a + b_ * b_);
  let H = (Math.atan2(b_, a) * 180) / Math.PI;
  if (H < 0) H += 360;

  return {
    l: Math.max(0, Math.min(1, L)),
    c: C < 0.0001 ? 0 : C,
    h: C < 0.0001 ? 0 : H,
  };
}

function oklchToLinearRgbRaw({ l, c, h }: OklchColor): { r: number; g: number; b: number } {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;

  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  return {
    r: +4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    g: -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    b: -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  };
}

function isInSrgbGamut(rgb: { r: number; g: number; b: number }): boolean {
  const eps = 0.0005;
  return (
    rgb.r >= -eps &&
    rgb.r <= 1 + eps &&
    rgb.g >= -eps &&
    rgb.g <= 1 + eps &&
    rgb.b >= -eps &&
    rgb.b <= 1 + eps
  );
}

/**
 * Converts OKLCH to sRGB hex with chroma-preserving gamut mapping (binary search on chroma
 * while keeping perceptual lightness L and hue H locked so colors never shift hue unexpectedly).
 */
export function oklchToHex(color: OklchColor): string {
  const l = Math.max(0, Math.min(1, color.l));
  const h = ((color.h % 360) + 360) % 360;
  let c = Math.max(0, color.c);

  if (l <= 0.001) return '#000000';
  if (l >= 0.999) return '#FFFFFF';

  const raw = oklchToLinearRgbRaw({ l, c, h });
  if (isInSrgbGamut(raw)) {
    return rgbToHex({
      r: linearToSrgbChannel(raw.r),
      g: linearToSrgbChannel(raw.g),
      b: linearToSrgbChannel(raw.b),
    });
  }

  let lo = 0;
  let hi = c;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    const test = oklchToLinearRgbRaw({ l, c: mid, h });
    if (isInSrgbGamut(test)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const mapped = oklchToLinearRgbRaw({ l, c: lo, h });
  return rgbToHex({
    r: linearToSrgbChannel(mapped.r),
    g: linearToSrgbChannel(mapped.g),
    b: linearToSrgbChannel(mapped.b),
  });
}

export function hexToOklch(hex: string): OklchColor {
  return rgbToOklch(hexToRgb(hex));
}

export function formatOklchString(hex: string): string {
  const { l, c, h } = hexToOklch(hex);
  return `oklch(${(l * 100).toFixed(1)}% ${c.toFixed(3)} ${Math.round(h)}°)`;
}

// ============================================================================
// WCAG 2.1 Relative Luminance & Perceptual Contrast Solver
// ============================================================================

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (channel: number) => {
    const sRGB = channel / 255;
    return sRGB <= 0.03928 ? sRGB / 12.92 : Math.pow((sRGB + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/**
 * APCA-W3 (0.0.98G-4g) perceptual lightness contrast (Lc).
 * Positive Lc indicates dark text on light background; negative Lc indicates light text on dark background.
 * Typical targets: |Lc| >= 60 for body prose, >= 75 for small/fluent text, >= 45 for large display/UI.
 */
export function getApcaContrast(fgHex: string, bgHex: string): number {
  const srgbToY = (hex: string): number => {
    const { r, g, b } = hexToRgb(hex);
    const y =
      0.2126729 * Math.pow(r / 255, 2.4) +
      0.7151522 * Math.pow(g / 255, 2.4) +
      0.072175 * Math.pow(b / 255, 2.4);
    // Soft black clamp (blkThrs = 0.022, blkClmp = 1.414)
    return y > 0.022 ? y : y + Math.pow(0.022 - y, 1.414);
  };

  const txtY = srgbToY(fgHex);
  const bgY = srgbToY(bgHex);
  if (Math.abs(bgY - txtY) < 0.0005) return 0;

  let sapc = 0;
  let output = 0;
  if (bgY > txtY) {
    // Dark text on light background (BoW -> positive Lc)
    sapc = (Math.pow(bgY, 0.56) - Math.pow(txtY, 0.57)) * 1.14;
    output = sapc < 0.1 ? 0 : (sapc - 0.027) * 100;
  } else {
    // Light text on dark background (WoB -> negative Lc)
    sapc = (Math.pow(bgY, 0.65) - Math.pow(txtY, 0.62)) * 1.14;
    output = sapc > -0.1 ? 0 : (sapc + 0.027) * 100;
  }

  return Number(output.toFixed(1));
}

export function evaluateContrast(fgHex: string, bgHex: string): ContrastResult {
  const ratio = getContrastRatio(fgHex, bgHex);
  const apcaLc = getApcaContrast(fgHex, bgHex);
  const aaNormal = ratio >= 4.5;
  const aaLarge = ratio >= 3.0;
  const aaaNormal = ratio >= 7.0;
  const aaaLarge = ratio >= 4.5;
  let grade: ContrastResult['grade'] = 'Fail';
  if (aaaNormal) grade = 'AAA';
  else if (aaNormal) grade = 'AA';
  else if (aaLarge) grade = 'AA Large';

  return { ratio, apcaLc, aaNormal, aaLarge, aaaNormal, aaaLarge, grade };
}

export function pickReadableOnColor(bgHex: string, darkInk = '#0C111D', lightInk = '#FFFFFF'): string {
  const lightRatio = getContrastRatio(lightInk, bgHex);
  const darkRatio = getContrastRatio(darkInk, bgHex);
  // Prefer crisp white on jewel-toned brand buttons whenever white achieves >= 4.55:1 AA
  if (lightRatio >= 4.55) return lightInk;
  return lightRatio >= darkRatio ? lightInk : darkInk;
}

/**
 * Perceptual OKLCH contrast solver: adjusts perceptual lightness L (while locking hue H
 * and preserving chroma character) to meet minRatio against bgHex.
 */
export function ensureContrast(
  fgHex: string,
  bgHex: string,
  minRatio = 4.5,
  preferDirection?: 'lighter' | 'darker',
): string {
  const normalizedFg = normalizeHex(fgHex);
  const normalizedBg = normalizeHex(bgHex);
  if (getContrastRatio(normalizedFg, normalizedBg) >= minRatio) {
    return normalizedFg;
  }

  const fg = hexToOklch(normalizedFg);
  const bgLum = getRelativeLuminance(normalizedBg);
  const direction = preferDirection ?? (bgLum > 0.3 ? 'darker' : 'lighter');

  const searchDir = (dir: 'lighter' | 'darker'): { hex: string; ratio: number } => {
    let low = dir === 'lighter' ? fg.l : Math.min(0.02, fg.l);
    let high = dir === 'lighter' ? Math.max(0.992, fg.l) : fg.l;
    let bestHex = oklchToHex({ l: dir === 'lighter' ? 0.992 : 0.02, c: fg.c * 0.4, h: fg.h });
    let bestRatio = getContrastRatio(bestHex, normalizedBg);

    for (let i = 0; i < 22; i++) {
      const mid = (low + high) / 2;
      // Gently taper chroma near extreme lightness bounds for clean natural tones
      const chromaFactor = mid > 0.9 ? 0.55 : mid < 0.2 ? 0.72 : 1;
      const candidate = oklchToHex({ l: mid, c: fg.c * chromaFactor, h: fg.h });
      const ratio = getContrastRatio(candidate, normalizedBg);
      if (ratio >= minRatio) {
        bestHex = candidate;
        bestRatio = ratio;
        if (dir === 'lighter') {
          high = mid;
        } else {
          low = mid;
        }
      } else {
        if (dir === 'lighter') {
          low = mid;
        } else {
          high = mid;
        }
      }
    }
    return { hex: bestHex, ratio: bestRatio };
  };

  const primaryTry = searchDir(direction);
  if (primaryTry.ratio >= minRatio) {
    return primaryTry.hex;
  }

  const fallbackTry = searchDir(direction === 'lighter' ? 'darker' : 'lighter');
  return fallbackTry.ratio > primaryTry.ratio ? fallbackTry.hex : primaryTry.hex;
}

/**
 * Generates an 11-step perceptual OKLCH tonal ramp (50..950) following Tailwind v4 / Radix curve:
 * peak chroma sits in the 500–600 midband and tapers gracefully toward 50 and 950.
 */
export function generateTonalScale(baseHex: string, isNeutral = false): TonalScale {
  const base = hexToOklch(normalizeHex(baseHex));
  const peakChroma = isNeutral
    ? Math.min(base.c, 0.014)
    : Math.max(0.06, Math.min(base.c, 0.22));

  const stops: Array<[keyof TonalScale, number, number]> = [
    [50, 0.975, isNeutral ? peakChroma * 0.45 : peakChroma * 0.14],
    [100, 0.942, isNeutral ? peakChroma * 0.55 : peakChroma * 0.26],
    [200, 0.875, isNeutral ? peakChroma * 0.65 : peakChroma * 0.48],
    [300, 0.785, isNeutral ? peakChroma * 0.78 : peakChroma * 0.72],
    [400, 0.675, isNeutral ? peakChroma * 0.88 : peakChroma * 0.92],
    [500, 0.565, peakChroma],
    [600, 0.475, isNeutral ? peakChroma * 0.95 : peakChroma * 0.98],
    [700, 0.395, isNeutral ? peakChroma * 0.92 : peakChroma * 0.88],
    [800, 0.315, isNeutral ? peakChroma * 0.86 : peakChroma * 0.72],
    [900, 0.235, isNeutral ? peakChroma * 0.8 : peakChroma * 0.54],
    [950, 0.165, isNeutral ? peakChroma * 0.75 : peakChroma * 0.4],
  ];

  const scale = {} as TonalScale;
  for (const [step, l, c] of stops) {
    scale[step] = oklchToHex({ l, c, h: base.h });
  }
  return scale;
}

function shiftHue(hue: number, delta: number): number {
  return (((hue + delta) % 360) + 360) % 360;
}

function harmonizeSemanticHue(targetHue: number, brandHue: number, maxShift = 6): number {
  const diff = ((((brandHue - targetHue) % 360) + 540) % 360) - 180;
  const bounded = Math.max(-maxShift, Math.min(maxShift, diff * 0.06));
  return shiftHue(targetHue, bounded);
}

export interface NeutralTintProfile {
  hue: number;
  lightChroma: number;
  darkChroma: number;
  temp: 'warm' | 'cool' | 'neutral';
  familyName: string;
}

/**
 * Maps any brand primary OKLCH color into one of 5 architectural neutral families,
 * or honors an explicit neutralTemperature override ('warm' | 'cool' | 'neutral')
 * so editorial pairings like cool teal/indigo primary + warm ivory paper work natively.
 */
export function deriveNeutralTint(
  primary: OklchColor,
  neutralTemperature: NeutralTemperature = 'auto',
): NeutralTintProfile {
  if (neutralTemperature === 'warm') {
    return {
      hue: 66,
      lightChroma: 0.007,
      darkChroma: 0.0055,
      temp: 'warm',
      familyName: 'Warm Obsidian Stone',
    };
  }
  if (neutralTemperature === 'cool') {
    const h = ((primary.h % 360) + 360) % 360;
    const coolHue = h > 195 && h <= 275 ? Math.max(235, Math.min(265, h)) : 248;
    return {
      hue: coolHue,
      lightChroma: 0.0085,
      darkChroma: 0.009,
      temp: 'cool',
      familyName: 'Midnight Slate',
    };
  }
  if (neutralTemperature === 'neutral') {
    return {
      hue: 250,
      lightChroma: 0.002,
      darkChroma: 0.002,
      temp: 'neutral',
      familyName: 'Pure Graphite',
    };
  }

  // 1. Achromatic / monochrome brands (#FFFFFF, #000000, #111827, grays) -> pure graphite
  if (primary.c < 0.025) {
    return {
      hue: 250,
      lightChroma: 0.002,
      darkChroma: 0.002,
      temp: 'neutral',
      familyName: 'Pure Graphite',
    };
  }

  const h = ((primary.h % 360) + 360) % 360;

  // 2. Warm crimson / terracotta / amber / gold -> architectural warm stone & espresso obsidian
  if ((h >= 12 && h <= 105) || h >= 348) {
    return {
      hue: 66,
      lightChroma: 0.007,
      darkChroma: 0.0055,
      temp: 'warm',
      familyName: 'Warm Obsidian Stone',
    };
  }

  // 3. Botanical emerald / forest / mineral teal -> deep mineral sage-slate
  if (h > 105 && h <= 195) {
    return {
      hue: 176,
      lightChroma: 0.006,
      darkChroma: 0.006,
      temp: 'cool',
      familyName: 'Mineral Slate',
    };
  }

  // 4. Cobalt / sapphire / azure / indigo -> executive midnight slate (clamped to avoid neon cast)
  if (h > 195 && h <= 275) {
    return {
      hue: Math.max(235, Math.min(265, h)),
      lightChroma: 0.009,
      darkChroma: 0.0095,
      temp: 'cool',
      familyName: 'Midnight Slate',
    };
  }

  // 5. Violet / plum / magenta -> refined cosmic charcoal
  return {
    hue: 288,
    lightChroma: 0.007,
    darkChroma: 0.007,
    temp: 'cool',
    familyName: 'Cosmic Obsidian',
  };
}

/**
 * Validates and calibrates a dark-mode surface & subtle-well elevation ladder in OKLCH.
 * Guards against pure #000000 crushed blacks, washed-out gray canvases, inverted surface stacks
 * (e.g., bgCanvas lighter than bgSurface), flat elevation steps, and over-saturated muddy/neon dark tints.
 * Idempotent: already well-calibrated dark ladders pass through untouched.
 */
export function calibrateDarkBackgroundLadder(
  dark: ModePalette,
  primaryHex: string,
  neutralTemperature: NeutralTemperature = 'auto',
): ModePalette {
  const next: ModePalette = { ...dark };

  const cOk = hexToOklch(normalizeHex(next.bgCanvas, '#101217'));
  const subOk = hexToOklch(normalizeHex(next.bgSubtle, '#161920'));
  const surfOk = hexToOklch(normalizeHex(next.bgSurface, '#1C2029'));
  const elevOk = hexToOklch(normalizeHex(next.bgElevated, '#252A36'));
  const mutedOk = hexToOklch(normalizeHex(next.bgMuted, '#2F3645'));

  const ladderValid =
    cOk.l >= 0.155 &&
    cOk.l <= 0.198 &&
    surfOk.l >= 0.212 &&
    surfOk.l <= 0.265 &&
    elevOk.l >= 0.248 &&
    elevOk.l <= 0.315 &&
    subOk.l >= cOk.l + 0.02 &&
    surfOk.l >= subOk.l + 0.02 &&
    elevOk.l >= surfOk.l + 0.028 &&
    mutedOk.l >= elevOk.l + 0.028 &&
    cOk.c <= 0.014 &&
    subOk.c <= 0.014 &&
    surfOk.c <= 0.014 &&
    elevOk.c <= 0.014 &&
    mutedOk.c <= 0.014;

  const tint = deriveNeutralTint(
    hexToOklch(normalizeHex(primaryHex, '#1D4ED8')),
    neutralTemperature,
  );

  if (!ladderValid) {
    next.bgCanvas = oklchToHex({ l: 0.172, c: tint.darkChroma, h: tint.hue });
    next.bgSubtle = oklchToHex({ l: 0.202, c: tint.darkChroma, h: tint.hue });
    next.bgSurface = oklchToHex({ l: 0.232, c: tint.darkChroma, h: tint.hue });
    next.bgElevated = oklchToHex({ l: 0.272, c: tint.darkChroma * 0.96, h: tint.hue });
    next.bgMuted = oklchToHex({ l: 0.315, c: tint.darkChroma * 0.92, h: tint.hue });

    // Re-harmonize structural borders (borderSubtle stays hairline, borderDefault/Strong satisfy WCAG 1.4.11 3:1 UI contrast)
    next.borderSubtle = oklchToHex({ l: 0.285, c: tint.darkChroma * 0.9, h: tint.hue });
    next.borderDefault = ensureContrast(
      oklchToHex({ l: 0.515, c: tint.darkChroma * 1.0, h: tint.hue }),
      next.bgSurface,
      3.08,
      'lighter',
    );
    next.borderStrong = ensureContrast(
      oklchToHex({ l: 0.615, c: tint.darkChroma * 1.05, h: tint.hue }),
      next.bgCanvas,
      4.6,
      'lighter',
    );
  } else {
    const bSubOk = hexToOklch(normalizeHex(next.borderSubtle, '#272C37'));
    const bDefOk = hexToOklch(normalizeHex(next.borderDefault, '#6B7280'));
    if (bSubOk.l < surfOk.l + 0.025 || bSubOk.l > 0.42 || bSubOk.c > 0.02) {
      next.borderSubtle = oklchToHex({ l: Math.min(0.32, surfOk.l + 0.053), c: tint.darkChroma * 0.9, h: tint.hue });
    }
    if (getContrastRatio(next.borderDefault, next.bgSurface) < 3.05 || bDefOk.c > 0.028) {
      next.borderDefault = ensureContrast(
        oklchToHex({ l: Math.max(0.515, surfOk.l + 0.28), c: tint.darkChroma * 1.0, h: tint.hue }),
        next.bgSurface,
        3.08,
        'lighter',
      );
    }
  }

  // Clamp subtle tinted alert/brand wells so dark pills and banners stay calm and never neon/muddy
  const subtleKeys: Array<keyof ModePalette> = [
    'primarySubtle',
    'secondarySubtle',
    'accentSubtle',
    'successSubtle',
    'warningSubtle',
    'errorSubtle',
    'infoSubtle',
  ];
  for (const key of subtleKeys) {
    const val = next[key];
    const ok = hexToOklch(normalizeHex(val, '#1E2430'));
    if (ok.l < 0.21 || ok.l > 0.30 || ok.c > 0.06) {
      next[key] = oklchToHex({
        l: 0.258,
        c: Math.min(ok.c, 0.044),
        h: ok.h,
      });
    }
  }

  return next;
}

/**
 * Selects refined secondary & accent OKLCH seeds based on perceptual color theory harmony rules.
 */
function deriveHarmonicPartner(
  primary: OklchColor,
  role: 'secondary' | 'accent',
  harmony: ColorHarmonyMode,
  mood: BrandMood,
  avoidHue?: number,
): OklchColor {
  const effectiveHarmony: ColorHarmonyMode =
    harmony === 'auto'
      ? mood === 'editorial'
        ? 'monochrome-accent'
        : mood === 'vibrant'
          ? 'split-complementary'
          : 'analogous'
      : harmony;

  const baseChroma = Math.max(0.08, Math.min(0.18, primary.c));

  if (role === 'secondary') {
    switch (effectiveHarmony) {
      case 'monochrome-accent':
        // Sophisticated low-chroma neutral-slate counterpart
        return { l: 0.44, c: Math.min(0.035, baseChroma * 0.25), h: primary.h };
      case 'complementary':
        return { l: 0.47, c: baseChroma * 0.72, h: shiftHue(primary.h, 175) };
      case 'split-complementary':
        return { l: 0.48, c: baseChroma * 0.78, h: shiftHue(primary.h, 150) };
      case 'analogous':
      default: {
        // Move gently toward cooler or deeper adjacent hue for executive cohesion
        const delta = primary.h >= 210 && primary.h <= 290 ? -36 : 34;
        return { l: 0.47, c: baseChroma * 0.78, h: shiftHue(primary.h, delta) };
      }
    }
  }

  // Accent partner: disciplined contrast point separated from BOTH primary and secondary (>= 42°) and Error crimson
  const pickClearedAccent = (preferred: OklchColor): OklchColor => {
    const isClear = (h: number) => {
      const dP = primary.c >= 0.03 ? Math.abs(shortestHueDelta(primary.h, h)) : 180;
      const dS = avoidHue !== undefined ? Math.abs(shortestHueDelta(avoidHue, h)) : 180;
      const inErrorCorridor = h >= 12 && h <= 36;
      return dP >= 42 && dS >= 42 && !inErrorCorridor;
    };
    if (isClear(preferred.h)) return preferred;
    const isWarm = primary.h >= 15 && primary.h <= 105;
    const fallbacks: OklchColor[] = isWarm
      ? [
          { l: 0.48, c: 0.135, h: 196 },
          { l: 0.47, c: 0.145, h: 252 },
          { l: 0.46, c: 0.145, h: 318 },
          { l: 0.46, c: 0.145, h: 288 },
          { l: 0.72, c: 0.145, h: 72 },
        ]
      : [
          { l: 0.72, c: 0.145, h: 72 },
          { l: 0.47, c: 0.145, h: 318 },
          { l: 0.46, c: 0.145, h: 288 },
          { l: 0.7, c: 0.15, h: 58 },
          { l: 0.47, c: 0.145, h: 252 },
          { l: 0.48, c: 0.13, h: 196 },
        ];
    return fallbacks.find((cand) => isClear(cand.h)) || preferred;
  };

  switch (effectiveHarmony) {
    case 'monochrome-accent':
      return pickClearedAccent({ l: 0.52, c: Math.max(0.12, Math.min(0.16, baseChroma)), h: shiftHue(primary.h, 145) });
    case 'complementary':
      return pickClearedAccent({ l: 0.52, c: Math.min(0.16, baseChroma * 0.9), h: shiftHue(primary.h, 180) });
    case 'split-complementary':
      return pickClearedAccent({ l: 0.52, c: Math.min(0.16, baseChroma * 0.9), h: shiftHue(primary.h, -150) });
    case 'analogous':
    default: {
      // Choose luminous warm ochre if brand is cool, or mineral teal if brand is warm
      const isWarm = primary.h >= 15 && primary.h <= 105;
      return pickClearedAccent(
        isWarm
          ? { l: 0.48, c: 0.135, h: 196 }
          : { l: 0.72, c: 0.145, h: 72 },
      );
    }
  }
}

function shortestHueDelta(fromHue: number, toHue: number): number {
  return ((((toHue - fromHue) % 360) + 540) % 360) - 180;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeHue(h: number): number {
  return ((h % 360) + 360) % 360;
}

/**
 * Perceptually interpolates between two hex colors in OKLCH space across `stopCount` stops.
 * Eliminates the sRGB "gray dead zone" by traversing the shortest hue arc with sinusoidal
 * easing and gentle midpoint chroma preservation.
 */
export function interpolateOklchStops(
  hexA: string,
  hexB: string,
  stopCount = 5,
  midChromaLift = 0.014,
): string[] {
  const count = Math.max(2, Math.min(9, Math.round(stopCount)));
  const a = hexToOklch(normalizeHex(hexA));
  const b = hexToOklch(normalizeHex(hexB));
  const deltaH = shortestHueDelta(a.h, b.h);
  const stops: string[] = [];

  for (let i = 0; i < count; i++) {
    const rawT = i / (count - 1);
    const easedT = 0.5 - 0.5 * Math.cos(Math.PI * rawT);
    const arcLift = Math.sin(Math.PI * rawT);

    // If hue separation is wide (>110 deg), avoid over-lifting chroma into neon while still
    // preventing dull neutral gray collapse in the center.
    const wideSpanScale = Math.abs(deltaH) > 110 ? 0.65 : 1;
    const l = a.l + (b.l - a.l) * easedT + arcLift * 0.012;
    const cBase = a.c + (b.c - a.c) * easedT;
    const c = clamp(cBase + arcLift * midChromaLift * wideSpanScale, 0, 0.28);
    const h = normalizeHue(a.h + deltaH * easedT);
    stops.push(oklchToHex({ l: clamp(l, 0.08, 0.985), c, h }));
  }

  return stops;
}

function formatLinearGradient(angleDeg: number, stops: string[]): string {
  const stepParts = stops.map((hex, idx) => {
    const pct = Math.round((idx / Math.max(1, stops.length - 1)) * 100);
    return `${hex} ${pct}%`;
  });
  return `linear-gradient(${angleDeg}deg, ${stepParts.join(', ')})`;
}

/**
 * Generates 8 perceptually blended, theme-matched OKLCH gradient presets for a given mode palette.
 */
export function buildPaletteGradientPresets(
  palette: ModePalette,
  mode: PreviewThemeMode,
): GradientPreset[] {
  const isDark = mode === 'dark';
  const pri = hexToOklch(palette.primary);
  const sec = hexToOklch(palette.secondary);
  const acc = hexToOklch(palette.accent);
  const canvas = hexToOklch(palette.bgCanvas);

  // 1. Silk Brand Sweep: 5-stop OKLCH blend between primary & secondary (zero sRGB gray mud)
  const silkStart = oklchToHex({
    l: clamp(pri.l + (isDark ? 0.02 : -0.02), 0.34, 0.68),
    c: clamp(pri.c, 0.06, 0.22),
    h: pri.h,
  });
  const silkEnd = oklchToHex({
    l: clamp(sec.l + (isDark ? 0.01 : -0.01), 0.34, 0.68),
    c: clamp(sec.c, 0.06, 0.21),
    h: sec.h,
  });
  const silkStops = interpolateOklchStops(silkStart, silkEnd, 5, 0.016);

  // 2. Velvet Monochromatic Depth: executive Stripe/Apple tonal sweep within primary hue family
  const velvetDeep = oklchToHex({
    l: clamp(pri.l - 0.11, 0.24, 0.56),
    c: clamp(pri.c * 0.92, 0.05, 0.21),
    h: normalizeHue(pri.h - 10),
  });
  const velvetLift = oklchToHex({
    l: clamp(pri.l + 0.09, 0.44, 0.72),
    c: clamp(pri.c * 1.04, 0.06, 0.23),
    h: normalizeHue(pri.h + 16),
  });
  const velvetStops = interpolateOklchStops(velvetDeep, velvetLift, 5, 0.01);

  // 3. Harmonic Horizon: 5-stop OKLCH blend bridging primary -> accent
  const horizonEnd = oklchToHex({
    l: clamp(acc.l + (isDark ? -0.04 : -0.02), 0.38, 0.68),
    c: clamp(acc.c, 0.07, 0.22),
    h: acc.h,
  });
  const horizonStops = interpolateOklchStops(palette.primary, horizonEnd, 5, 0.015);

  // 4. Prism Edge Flow: 5-stop tri-color OKLCH ribbon (primary -> accent -> secondary)
  const prismStart = isDark ? palette.primaryText : palette.primary;
  const prismMid = isDark ? palette.accentText : palette.accent;
  const prismEnd = isDark ? palette.secondaryText : palette.secondary;
  const leg1 = interpolateOklchStops(prismStart, prismMid, 3, 0.014);
  const leg2 = interpolateOklchStops(prismMid, prismEnd, 3, 0.014);
  const prismStops = [leg1[0], leg1[1], leg1[2], leg2[1], leg2[2]];

  // 5. Aurora Atmospheric Mesh: multi-radial ambient canvas wash
  const auroraAlphaA = isDark ? 0.2 : 0.12;
  const auroraAlphaB = isDark ? 0.14 : 0.09;
  const auroraAlphaC = isDark ? 0.11 : 0.07;
  const auroraCss = [
    `radial-gradient(ellipse 68% 58% at 12% 10%, ${hexToRgbaString(palette.primary, auroraAlphaA)} 0%, transparent 62%)`,
    `radial-gradient(ellipse 56% 52% at 88% 18%, ${hexToRgbaString(palette.secondary, auroraAlphaB)} 0%, transparent 58%)`,
    `radial-gradient(ellipse 62% 54% at 72% 92%, ${hexToRgbaString(palette.accent, auroraAlphaC)} 0%, transparent 60%)`,
    palette.bgCanvas,
  ].join(', ');

  // 6. Studio Spotlight Hero: clean overhead radial radiance + subtle horizon depth
  const spotAlphaA = isDark ? 0.22 : 0.11;
  const spotAlphaB = isDark ? 0.12 : 0.07;
  const spotlightCss = [
    `radial-gradient(ellipse 82% 54% at 50% -6%, ${hexToRgbaString(palette.primary, spotAlphaA)} 0%, transparent 64%)`,
    `radial-gradient(circle at 92% 84%, ${hexToRgbaString(palette.secondary, spotAlphaB)} 0%, transparent 48%)`,
    `linear-gradient(180deg, ${palette.bgSurface} 0%, ${palette.bgCanvas} 100%)`,
  ].join(', ');

  // 7. Frosted Surface Sheen: tactile elevation sheen matching card & panel surfaces
  const sheenTop = oklchToHex({
    l: clamp(hexToOklch(isDark ? palette.bgElevated : palette.bgSurface).l + (isDark ? 0.02 : 0.008), 0.18, 0.998),
    c: clamp(pri.c * 0.08, 0.003, 0.014),
    h: pri.h,
  });
  const sheenMid = isDark ? palette.bgSurface : palette.bgSurface;
  const sheenBottom = isDark ? palette.bgSubtle : palette.bgSubtle;
  const surfaceStops = [sheenTop, sheenMid, sheenBottom];

  // 8. Executive Atmospheric Canvas: deep obsidian silk (dark) or alabaster mineral wash (light)
  const canvasStopA = isDark
    ? oklchToHex({ l: clamp(canvas.l + 0.085, 0.22, 0.34), c: clamp(pri.c * 0.24, 0.012, 0.045), h: pri.h })
    : oklchToHex({ l: 0.972, c: clamp(pri.c * 0.12, 0.008, 0.022), h: pri.h });
  const canvasStopB = isDark
    ? oklchToHex({ l: clamp(canvas.l + 0.03, 0.18, 0.28), c: clamp(sec.c * 0.16, 0.008, 0.032), h: sec.h })
    : oklchToHex({ l: 0.978, c: clamp(sec.c * 0.1, 0.006, 0.018), h: sec.h });
  const canvasStops = interpolateOklchStops(canvasStopA, canvasStopB, 4, 0.004);
  const canvasCss = formatLinearGradient(150, [...canvasStops, palette.bgCanvas]);

  return [
    {
      id: 'silk-brand',
      name: 'Silk Brand Sweep',
      category: 'Brand',
      usage: 'Primary banners, promo cards, and high-intent CTAs',
      css: formatLinearGradient(135, silkStops),
      stops: silkStops,
      recommendedText: pickReadableOnColor(silkStops[2], '#0B0F19', '#FFFFFF'),
    },
    {
      id: 'velvet-depth',
      name: 'Velvet Tonal Depth',
      category: 'Brand',
      usage: 'Executive cards, premium membership badges, and app headers',
      css: formatLinearGradient(145, velvetStops),
      stops: velvetStops,
      recommendedText: pickReadableOnColor(velvetStops[2], '#0B0F19', '#FFFFFF'),
    },
    {
      id: 'harmonic-horizon',
      name: 'Harmonic Horizon',
      category: 'Expressive',
      usage: 'Launch announcements, onboarding covers, and feature spotlights',
      css: formatLinearGradient(125, horizonStops),
      stops: horizonStops,
      recommendedText: pickReadableOnColor(horizonStops[2], '#0B0F19', '#FFFFFF'),
    },
    {
      id: 'aurora-mesh',
      name: 'Aurora Mesh Canvas',
      category: 'Atmospheric',
      usage: 'Landing hero sections and full-bleed marketing headers',
      css: auroraCss,
      stops: [palette.primary, palette.secondary, palette.accent, palette.bgCanvas],
      recommendedText: palette.textPrimary,
    },
    {
      id: 'spotlight-hero',
      name: 'Studio Spotlight',
      category: 'Atmospheric',
      usage: 'SaaS hero headers, pricing stages, and documentation covers',
      css: spotlightCss,
      stops: [palette.primary, palette.secondary, palette.bgSurface, palette.bgCanvas],
      recommendedText: palette.textPrimary,
    },
    {
      id: 'prism-edge',
      name: 'Prism Accent Ribbon',
      category: 'Border',
      usage: 'Top-edge hairline strokes, progress fills, and active indicators',
      css: formatLinearGradient(90, prismStops),
      stops: prismStops,
      recommendedText: pickReadableOnColor(prismStops[2], '#0B0F19', '#FFFFFF'),
    },
    {
      id: 'glass-surface',
      name: 'Frosted Surface Sheen',
      category: 'Surface',
      usage: 'Elevated dashboard cards, drawers, and tactile panels',
      css: formatLinearGradient(180, surfaceStops),
      stops: surfaceStops,
      recommendedText: palette.textPrimary,
    },
    {
      id: 'executive-canvas',
      name: isDark ? 'Obsidian Silk Wash' : 'Mineral Mist Wash',
      category: 'Surface',
      usage: 'Subtle section dividers, testimonial bands, and sidebar wells',
      css: canvasCss,
      stops: [...canvasStops, palette.bgCanvas],
      recommendedText: palette.textPrimary,
    },
  ];
}

const HERO_ATMOSPHERIC_GRADIENT_IDS = new Set<string>([
  'aurora-mesh',
  'spotlight-hero',
  'glass-surface',
  'executive-canvas',
]);

export function isHeroGradientPreset(presetId: string): boolean {
  return HERO_ATMOSPHERIC_GRADIENT_IDS.has(presetId);
}

export function buildGradientsAndShadows(
  light: ModePalette,
  dark: ModePalette,
  selectedBrandGradientId = 'silk-brand',
  selectedHeroGradientId = 'aurora-mesh',
): {
  gradients: { light: ModeGradients; dark: ModeGradients };
  gradientPresets: { light: GradientPreset[]; dark: GradientPreset[] };
  selectedGradientId: string;
  selectedBrandGradientId: string;
  selectedHeroGradientId: string;
  shadows: { light: ModeShadows; dark: ModeShadows };
} {
  const lightPresets = buildPaletteGradientPresets(light, 'light');
  const darkPresets = buildPaletteGradientPresets(dark, 'dark');

  const pickPreset = (list: GradientPreset[], id: string, fallbackId: string) =>
    list.find((g) => g.id === id) ?? list.find((g) => g.id === fallbackId) ?? list[0];

  // Decouple high-contrast Brand fills from Atmospheric/Surface Hero canvas washes!
  // If a legacy 3-arg caller passes an atmospheric preset ID into slot 3, route it to hero
  // while keeping brand on a genuine high-contrast Brand preset ('silk-brand').
  const resolvedBrandId = isHeroGradientPreset(selectedBrandGradientId)
    ? 'silk-brand'
    : selectedBrandGradientId || 'silk-brand';
  const resolvedHeroId =
    selectedHeroGradientId && selectedHeroGradientId !== 'aurora-mesh'
      ? selectedHeroGradientId
      : isHeroGradientPreset(selectedBrandGradientId)
        ? selectedBrandGradientId
        : 'aurora-mesh';

  const activeLightBrand = pickPreset(lightPresets, resolvedBrandId, 'silk-brand');
  const activeDarkBrand = pickPreset(darkPresets, resolvedBrandId, 'silk-brand');
  const activeLightHero = pickPreset(lightPresets, resolvedHeroId, 'aurora-mesh');
  const activeDarkHero = pickPreset(darkPresets, resolvedHeroId, 'aurora-mesh');

  return {
    selectedGradientId: activeLightBrand.id,
    selectedBrandGradientId: activeLightBrand.id,
    selectedHeroGradientId: activeLightHero.id,
    gradientPresets: {
      light: lightPresets,
      dark: darkPresets,
    },
    gradients: {
      light: {
        brand: activeLightBrand.css,
        surface: pickPreset(lightPresets, 'glass-surface', 'glass-surface').css,
        hero: activeLightHero.css,
        accentBorder: pickPreset(lightPresets, 'prism-edge', 'prism-edge').css,
      },
      dark: {
        brand: activeDarkBrand.css,
        surface: pickPreset(darkPresets, 'glass-surface', 'glass-surface').css,
        hero: activeDarkHero.css,
        accentBorder: pickPreset(darkPresets, 'prism-edge', 'prism-edge').css,
      },
    },
    shadows: {
      light: {
        surfaceSm: `0 1px 2px 0 ${hexToRgbaString(light.textPrimary, 0.05)}`,
        surfaceMd: `0 4px 12px -2px ${hexToRgbaString(light.textPrimary, 0.07)}, 0 2px 4px -2px ${hexToRgbaString(light.textPrimary, 0.04)}`,
        surfaceLg: `0 18px 34px -10px ${hexToRgbaString(light.textPrimary, 0.12)}, 0 4px 10px -4px ${hexToRgbaString(light.textPrimary, 0.05)}`,
        brandGlow: `0 8px 22px -6px ${hexToRgbaString(light.primary, 0.36)}`,
        focusRing: `0 0 0 3px ${hexToRgbaString(light.focusRing, 0.28)}`,
      },
      dark: {
        surfaceSm: `0 1px 2px 0 rgba(0, 0, 0, 0.5)`,
        surfaceMd: `0 8px 20px -4px rgba(0, 0, 0, 0.62), inset 0 1px 0 0 ${hexToRgbaString(dark.textPrimary, 0.06)}`,
        surfaceLg: `0 22px 44px -12px rgba(0, 0, 0, 0.76), inset 0 1px 0 0 ${hexToRgbaString(dark.textPrimary, 0.08)}`,
        brandGlow: `0 10px 28px -6px ${hexToRgbaString(dark.primary, 0.45)}`,
        focusRing: `0 0 0 3px ${hexToRgbaString(dark.focusRing, 0.38)}`,
      },
    },
  };
}

export function applySelectedGradientPreset(
  system: DesignSystemSpec,
  presetIdOrOptions:
    | string
    | {
        brandGradientPresetId?: string;
        heroGradientPresetId?: string;
        gradientPresetId?: string;
      },
): DesignSystemSpec {
  const currentBrandId =
    system.selectedBrandGradientId ||
    (system.selectedGradientId && !isHeroGradientPreset(system.selectedGradientId)
      ? system.selectedGradientId
      : 'silk-brand');
  const currentHeroId =
    system.selectedHeroGradientId ||
    (system.selectedGradientId && isHeroGradientPreset(system.selectedGradientId)
      ? system.selectedGradientId
      : 'aurora-mesh');

  let nextBrandId = currentBrandId;
  let nextHeroId = currentHeroId;

  if (typeof presetIdOrOptions === 'string') {
    if (isHeroGradientPreset(presetIdOrOptions)) {
      nextHeroId = presetIdOrOptions;
    } else {
      nextBrandId = presetIdOrOptions;
    }
  } else {
    if (presetIdOrOptions.gradientPresetId) {
      if (isHeroGradientPreset(presetIdOrOptions.gradientPresetId)) {
        nextHeroId = presetIdOrOptions.gradientPresetId;
      } else {
        nextBrandId = presetIdOrOptions.gradientPresetId;
      }
    }
    if (presetIdOrOptions.brandGradientPresetId) {
      nextBrandId = presetIdOrOptions.brandGradientPresetId;
    }
    if (presetIdOrOptions.heroGradientPresetId) {
      nextHeroId = presetIdOrOptions.heroGradientPresetId;
    }
  }

  const {
    gradients,
    gradientPresets,
    selectedGradientId,
    selectedBrandGradientId,
    selectedHeroGradientId,
    shadows,
  } = buildGradientsAndShadows(system.light, system.dark, nextBrandId, nextHeroId);

  return {
    ...system,
    gradients,
    gradientPresets,
    selectedGradientId,
    selectedBrandGradientId,
    selectedHeroGradientId,
    shadows,
  };
}

/**
 * Recalibrates Light & Dark neutral canvases, inks, borders, neutral tonal scale,
 * gradients, and shadows when the user or agent changes `neutralTemperature`
 * (e.g. pairing a cool indigo/teal primary with 'warm' ivory paper & espresso obsidian).
 */
export function applyNeutralTemperatureToSystem(
  system: DesignSystemSpec,
  neutralTemperature: NeutralTemperature,
): DesignSystemSpec {
  const primaryOklch = hexToOklch(system.light.primary);
  const neutralProfile = deriveNeutralTint(primaryOklch, neutralTemperature);
  const neutralHue = neutralProfile.hue;
  const neutralChroma = neutralProfile.lightChroma;
  const darkNeutralChroma = neutralProfile.darkChroma;

  const lightCanvas = oklchToHex({ l: 0.986, c: neutralChroma * 0.45, h: neutralHue });
  const lightSubtle = oklchToHex({ l: 0.962, c: neutralChroma * 0.65, h: neutralHue });
  const lightSurface = '#FFFFFF';
  const lightElevated = '#FFFFFF';
  const lightMuted = oklchToHex({ l: 0.928, c: neutralChroma * 0.75, h: neutralHue });

  const lightTextPrimary = ensureContrast(
    oklchToHex({ l: 0.2, c: neutralChroma * 1.4, h: neutralHue }),
    lightSurface,
    13,
    'darker',
  );
  const lightTextSecondary = ensureContrast(
    oklchToHex({ l: 0.42, c: neutralChroma * 1.2, h: neutralHue }),
    lightCanvas,
    7.2,
    'darker',
  );
  const lightTextMuted = ensureContrast(
    oklchToHex({ l: 0.53, c: neutralChroma * 1.0, h: neutralHue }),
    lightCanvas,
    4.65,
    'darker',
  );
  const lightTextDisabled = oklchToHex({ l: 0.68, c: neutralChroma * 0.8, h: neutralHue });

  const nextLight: ModePalette = {
    ...system.light,
    bgCanvas: lightCanvas,
    bgSubtle: lightSubtle,
    bgSurface: lightSurface,
    bgElevated: lightElevated,
    bgMuted: lightMuted,
    textPrimary: lightTextPrimary,
    textSecondary: lightTextSecondary,
    textMuted: lightTextMuted,
    textDisabled: lightTextDisabled,
    borderSubtle: oklchToHex({ l: 0.922, c: neutralChroma * 0.75, h: neutralHue }),
    borderDefault: ensureContrast(
      oklchToHex({ l: 0.648, c: neutralChroma * 0.95, h: neutralHue }),
      lightSurface,
      3.08,
      'darker',
    ),
    borderStrong: ensureContrast(
      oklchToHex({ l: 0.535, c: neutralChroma * 1.05, h: neutralHue }),
      lightCanvas,
      4.6,
      'darker',
    ),
  };

  const darkCanvas = oklchToHex({ l: 0.172, c: darkNeutralChroma, h: neutralHue });
  const darkSubtle = oklchToHex({ l: 0.202, c: darkNeutralChroma, h: neutralHue });
  const darkSurface = oklchToHex({ l: 0.232, c: darkNeutralChroma, h: neutralHue });
  const darkElevated = oklchToHex({ l: 0.272, c: darkNeutralChroma * 0.96, h: neutralHue });
  const darkMuted = oklchToHex({ l: 0.315, c: darkNeutralChroma * 0.92, h: neutralHue });

  const darkTextPrimary = ensureContrast(
    oklchToHex({ l: 0.955, c: darkNeutralChroma * 0.5, h: neutralHue }),
    darkSurface,
    12.0,
    'lighter',
  );
  const darkTextSecondary = ensureContrast(
    oklchToHex({ l: 0.79, c: darkNeutralChroma * 0.7, h: neutralHue }),
    darkSurface,
    7.1,
    'lighter',
  );
  const darkTextMuted = ensureContrast(
    oklchToHex({ l: 0.67, c: darkNeutralChroma * 0.75, h: neutralHue }),
    darkSurface,
    4.75,
    'lighter',
  );
  const darkTextDisabled = oklchToHex({ l: 0.48, c: darkNeutralChroma * 0.6, h: neutralHue });

  const rawDark: ModePalette = {
    ...system.dark,
    bgCanvas: darkCanvas,
    bgSubtle: darkSubtle,
    bgSurface: darkSurface,
    bgElevated: darkElevated,
    bgMuted: darkMuted,
    textPrimary: darkTextPrimary,
    textSecondary: darkTextSecondary,
    textMuted: darkTextMuted,
    textDisabled: darkTextDisabled,
    textInverse: darkCanvas,
    borderSubtle: oklchToHex({ l: 0.292, c: darkNeutralChroma * 0.95, h: neutralHue }),
    borderDefault: ensureContrast(
      oklchToHex({ l: 0.515, c: darkNeutralChroma * 1.0, h: neutralHue }),
      darkSurface,
      3.08,
      'lighter',
    ),
    borderStrong: ensureContrast(
      oklchToHex({ l: 0.615, c: darkNeutralChroma * 1.05, h: neutralHue }),
      darkCanvas,
      4.6,
      'lighter',
    ),
  };

  const nextDark = calibrateDarkBackgroundLadder(rawDark, nextLight.primary, neutralTemperature);
  const gradBundle = buildGradientsAndShadows(
    nextLight,
    nextDark,
    system.selectedBrandGradientId || system.selectedGradientId || 'silk-brand',
    system.selectedHeroGradientId || 'aurora-mesh',
  );

  const syncedStrategySummary = system.strategySummary
    ? system.strategySummary.replace(
        /\b(Warm Obsidian Stone|Mineral Obsidian|Midnight Slate|Velvet Obsidian|Deep Graphite|Pure Achromatic Graphite|Warm Ivory Paper|Cool Slate)(\s*\((warm|cool|neutral)\))?/gi,
        `${neutralProfile.familyName} (${neutralProfile.temp})`,
      )
    : system.strategySummary;

  return {
    ...system,
    neutralTemperature,
    strategySummary: syncedStrategySummary,
    light: nextLight,
    dark: nextDark,
    scales: {
      ...system.scales,
      neutral: generateTonalScale(nextLight.textMuted, true),
    },
    ...gradBundle,
    dataViz: buildDataVizPalette(nextLight, nextDark),
    alphaScales: buildAlphaScales(nextLight, nextDark),
  };
}

// ============================================================================
// Core Non-Color Foundation Tokens (Spacing, Radii, Breakpoints, Z-Index, Motion)
// ============================================================================

export function buildFoundationTokens(mood: BrandMood = 'institutional'): FoundationTokens {
  const radiiByMood: Record<Exclude<BrandMood, 'auto'>, FoundationTokens['radii']> = {
    editorial: {
      none: '0px',
      sm: '2px',
      md: '4px',
      lg: '8px',
      xl: '12px',
      full: '9999px',
    },
    technical: {
      none: '0px',
      sm: '4px',
      md: '6px',
      lg: '10px',
      xl: '14px',
      full: '9999px',
    },
    institutional: {
      none: '0px',
      sm: '6px',
      md: '8px',
      lg: '12px',
      xl: '16px',
      full: '9999px',
    },
    vibrant: {
      none: '0px',
      sm: '8px',
      md: '12px',
      lg: '18px',
      xl: '24px',
      full: '9999px',
    },
  };

  const resolvedMood: Exclude<BrandMood, 'auto'> =
    mood && mood !== 'auto' && mood in radiiByMood ? mood : 'institutional';

  return {
    spacing: {
      '1': '0.25rem',  // 4px
      '2': '0.5rem',   // 8px
      '3': '0.75rem',  // 12px
      '4': '1rem',     // 16px
      '5': '1.25rem',  // 20px
      '6': '1.5rem',   // 24px
      '8': '2rem',     // 32px
      '10': '2.5rem',  // 40px
      '12': '3rem',    // 48px
      '16': '4rem',    // 64px
      '20': '5rem',    // 80px
      '24': '6rem',    // 96px
    },
    radii: radiiByMood[resolvedMood],
    breakpoints: {
      sm: '640px',
      md: '768px',
      lg: '1024px',
      xl: '1280px',
      '2xl': '1536px',
    },
    containerWidths: {
      prose: '68ch',
      compact: '960px',
      default: '1200px',
      wide: '1440px',
    },
    zIndex: {
      base: 0,
      sticky: 20,
      dropdown: 40,
      modal: 60,
      popover: 70,
      toast: 90,
    },
    motion: {
      durationFast: '120ms',
      durationNormal: '200ms',
      durationSlow: '340ms',
      easeStandard: 'cubic-bezier(0.2, 0, 0, 1)',
      easeEmphasized: 'cubic-bezier(0.16, 1, 0.3, 1)',
      easeExit: 'cubic-bezier(0.4, 0, 1, 1)',
    },
  };
}

// ============================================================================
// CVD-Safe Data Visualization Palette (8 Categorical + Sequential + Diverging)
// ============================================================================

/**
 * Generates an 8-series categorical chart palette plus 5-step sequential and diverging ramps
 * calibrated in OKLCH for Deuteranopia, Protanopia, and Tritanopia legibility in Light & Dark modes.
 */
export function buildDataVizPalette(light: ModePalette, dark: ModePalette): DataVizPalette {
  const pOk = hexToOklch(light.primary);
  const sOk = hexToOklch(light.secondary);
  const aOk = hexToOklch(light.accent);

  // Okabe-Ito / IBM / Tol inspired perceptual anchor hues (alternating lightness & warm/cool bands
  // so red-green AND blue-yellow CVD users still distinguish adjacent series cleanly).
  const anchorCorridors: Array<{ h: number; lightL: number; darkL: number; c: number }> = [
    { h: pOk.c >= 0.03 ? pOk.h : 252, lightL: 0.48, darkL: 0.72, c: 0.16 }, // 1. Brand Anchor
    { h: 58, lightL: 0.58, darkL: 0.78, c: 0.145 },                         // 2. Ochre Gold
    { h: 186, lightL: 0.50, darkL: 0.74, c: 0.125 },                        // 3. Mineral Cyan-Teal
    { h: 332, lightL: 0.52, darkL: 0.75, c: 0.165 },                        // 4. Orchid Berry
    { h: 256, lightL: 0.55, darkL: 0.76, c: 0.155 },                        // 5. Cobalt Blue
    { h: 34, lightL: 0.54, darkL: 0.73, c: 0.165 },                         // 6. Terracotta Vermilion
    { h: 148, lightL: 0.47, darkL: 0.71, c: 0.135 },                        // 7. Botanical Pine
    { h: 294, lightL: 0.49, darkL: 0.73, c: 0.145 },                        // 8. Royal Plum
  ];

  // Blend secondary & accent into slots 2 or 3 if they are well-separated from slot 1
  const minHueDist = (h: number, list: number[]) =>
    list.reduce((m, other) => Math.min(m, Math.abs(shortestHueDelta(h, other))), 180);

  const chosenLight: string[] = [];
  const chosenDark: string[] = [];
  const usedHues: number[] = [];

  const pushColor = (h: number, lightL: number, darkL: number, c: number) => {
    const normH = normalizeHue(h);
    usedHues.push(normH);
    chosenLight.push(
      ensureContrast(oklchToHex({ l: lightL, c, h: normH }), light.bgSurface, 3.2, 'darker'),
    );
    chosenDark.push(
      ensureContrast(oklchToHex({ l: darkL, c: Math.min(0.155, c * 0.94), h: normH }), dark.bgSurface, 3.6, 'lighter'),
    );
  };

  // Slot 1 = Primary brand anchor
  pushColor(anchorCorridors[0].h, anchorCorridors[0].lightL, anchorCorridors[0].darkL, Math.max(0.12, Math.min(0.18, pOk.c || 0.15)));

  // Optionally adopt secondary / accent if chromatic and separated by >= 28 deg
  if (sOk.c >= 0.05 && minHueDist(sOk.h, usedHues) >= 28) {
    pushColor(sOk.h, clamp(sOk.l, 0.44, 0.56), 0.74, clamp(sOk.c, 0.1, 0.16));
  }
  if (aOk.c >= 0.06 && minHueDist(aOk.h, usedHues) >= 28) {
    pushColor(aOk.h, clamp(aOk.l, 0.48, 0.6), 0.77, clamp(aOk.c, 0.11, 0.165));
  }

  for (const corridor of anchorCorridors.slice(1)) {
    if (chosenLight.length >= 8) break;
    if (minHueDist(corridor.h, usedHues) >= 26) {
      pushColor(corridor.h, corridor.lightL, corridor.darkL, corridor.c);
    }
  }

  // Fill any remaining slots up to 8 with evenly distributed fallback corridors
  for (let offset = 20; chosenLight.length < 8 && offset < 360; offset += 43) {
    const candidateH = normalizeHue(pOk.h + offset);
    if (minHueDist(candidateH, usedHues) >= 22) {
      const idx = chosenLight.length;
      pushColor(candidateH, idx % 2 === 0 ? 0.48 : 0.57, idx % 2 === 0 ? 0.71 : 0.78, 0.145);
    }
  }

  const seqHue = pOk.c >= 0.02 ? pOk.h : 250;
  const seqChroma = Math.max(0.05, Math.min(0.17, pOk.c || 0.14));

  const lightSeq = [0.91, 0.78, 0.64, 0.50, 0.36].map((l, idx) =>
    oklchToHex({ l, c: seqChroma * (0.28 + idx * 0.18), h: seqHue }),
  );
  const darkSeq = [0.30, 0.43, 0.57, 0.71, 0.84].map((l, idx) =>
    oklchToHex({ l, c: seqChroma * (0.42 + idx * 0.12), h: seqHue }),
  );

  // Diverging ramp (Warm Terracotta Negative <-> Neutral Midpoint <-> Cool Teal/Cobalt Positive)
  const lightDiv = [
    oklchToHex({ l: 0.48, c: 0.165, h: 28 }),
    oklchToHex({ l: 0.72, c: 0.095, h: 42 }),
    oklchToHex({ l: 0.90, c: 0.006, h: seqHue }),
    oklchToHex({ l: 0.70, c: 0.095, h: 208 }),
    oklchToHex({ l: 0.46, c: 0.155, h: 226 }),
  ];
  const darkDiv = [
    oklchToHex({ l: 0.66, c: 0.155, h: 28 }),
    oklchToHex({ l: 0.50, c: 0.095, h: 40 }),
    oklchToHex({ l: 0.32, c: 0.008, h: seqHue }),
    oklchToHex({ l: 0.52, c: 0.095, h: 208 }),
    oklchToHex({ l: 0.72, c: 0.145, h: 222 }),
  ];

  return {
    light: { categorical: chosenLight, sequential: lightSeq, diverging: lightDiv },
    dark: { categorical: chosenDark, sequential: darkSeq, diverging: darkDiv },
  };
}

// ============================================================================
// Radix / Material 3 Alpha & Translucent Overlay Scales (12-Step + State Layers)
// ============================================================================

const ALPHA_CURVE_LIGHT = [0.02, 0.04, 0.07, 0.11, 0.16, 0.22, 0.30, 0.42, 0.58, 0.72, 0.85, 0.94] as const;
const ALPHA_CURVE_DARK = [0.03, 0.06, 0.10, 0.15, 0.21, 0.28, 0.37, 0.49, 0.64, 0.76, 0.88, 0.96] as const;

function buildAlpha12(hex: string, mode: PreviewThemeMode): AlphaScale12 {
  const { r, g, b } = hexToRgb(normalizeHex(hex));
  const curve = mode === 'light' ? ALPHA_CURVE_LIGHT : ALPHA_CURVE_DARK;
  return {
    a1: `rgba(${r}, ${g}, ${b}, ${curve[0]})`,
    a2: `rgba(${r}, ${g}, ${b}, ${curve[1]})`,
    a3: `rgba(${r}, ${g}, ${b}, ${curve[2]})`,
    a4: `rgba(${r}, ${g}, ${b}, ${curve[3]})`,
    a5: `rgba(${r}, ${g}, ${b}, ${curve[4]})`,
    a6: `rgba(${r}, ${g}, ${b}, ${curve[5]})`,
    a7: `rgba(${r}, ${g}, ${b}, ${curve[6]})`,
    a8: `rgba(${r}, ${g}, ${b}, ${curve[7]})`,
    a9: `rgba(${r}, ${g}, ${b}, ${curve[8]})`,
    a10: `rgba(${r}, ${g}, ${b}, ${curve[9]})`,
    a11: `rgba(${r}, ${g}, ${b}, ${curve[10]})`,
    a12: `rgba(${r}, ${g}, ${b}, ${curve[11]})`,
  };
}

/**
 * Generates Radix Colors / Material 3 style translucent alpha ramps (a1..a12),
 * modal backdrop scrims, sticky glass surfaces, translucent dividers, and
 * M3 hover/pressed state layers for both Light and Dark modes.
 */
export function buildAlphaScales(light: ModePalette, dark: ModePalette): AlphaScales {
  const buildMode = (p: ModePalette, mode: PreviewThemeMode): AlphaModeTokens => {
    const priRgb = hexToRgb(normalizeHex(mode === 'light' ? p.primary : p.primaryText));
    const inkRgb = hexToRgb(normalizeHex(p.textPrimary));
    const surfRgb = hexToRgb(normalizeHex(p.bgSurface));
    const canvasRgb = hexToRgb(normalizeHex(mode === 'light' ? p.textPrimary : p.bgCanvas));

    return {
      primaryAlpha: buildAlpha12(mode === 'light' ? p.primary : p.primaryText, mode),
      neutralAlpha: buildAlpha12(p.textPrimary, mode),
      surfaceOverlay:
        mode === 'light'
          ? `rgba(${canvasRgb.r}, ${canvasRgb.g}, ${canvasRgb.b}, 0.48)`
          : `rgba(${Math.max(0, canvasRgb.r - 12)}, ${Math.max(0, canvasRgb.g - 12)}, ${Math.max(0, canvasRgb.b - 10)}, 0.72)`,
      glassSurface:
        mode === 'light'
          ? `rgba(${surfRgb.r}, ${surfRgb.g}, ${surfRgb.b}, 0.80)`
          : `rgba(${surfRgb.r}, ${surfRgb.g}, ${surfRgb.b}, 0.76)`,
      borderAlpha:
        mode === 'light'
          ? `rgba(${inkRgb.r}, ${inkRgb.g}, ${inkRgb.b}, 0.13)`
          : `rgba(${inkRgb.r}, ${inkRgb.g}, ${inkRgb.b}, 0.16)`,
      stateHoverAlpha: `rgba(${priRgb.r}, ${priRgb.g}, ${priRgb.b}, ${mode === 'light' ? 0.08 : 0.12})`,
      statePressedAlpha: `rgba(${priRgb.r}, ${priRgb.g}, ${priRgb.b}, ${mode === 'light' ? 0.14 : 0.18})`,
    };
  };

  return {
    light: buildMode(light, 'light'),
    dark: buildMode(dark, 'dark'),
  };
}

// ============================================================================
// Typography Fallback Stack Inference (Serif vs Sans + Multilingual Script Fallbacks)
// ============================================================================

const SERIF_FONT_PATTERNS =
  /\b(fraunces|serif|garamond|playfair|newsreader|cormorant|lora|merriweather|baskerville|crimson|bitter|spectral|vollkorn|bodoni|caslon|didot|georgia|times|palatino|cambria|charter|minion|sabon|eb garamond|libre baskerville|source serif|dm serif|instrument serif|pt serif|noto serif|ibm plex serif|young serif|brygada|alegreya|cardo|gelasio|literata|petrona|piazzolla|prata|recoleta|sentient|zodiak)\b/i;

export function inferFontGenericFallback(
  fontName: string,
  explicit: FontFallbackCategory = 'auto',
): 'serif' | 'sans-serif' {
  if (explicit === 'serif' || explicit === 'sans-serif') return explicit;
  const cleaned = (fontName || '').trim();
  if (/\bsans\b/i.test(cleaned)) return 'sans-serif';
  if (SERIF_FONT_PATTERNS.test(cleaned)) return 'serif';
  return 'sans-serif';
}

export function buildFontStackCss(
  fontName: string,
  role: 'display' | 'body' | 'mono',
  explicitFallback: FontFallbackCategory = 'auto',
  scriptFallbacks?: string[],
): string {
  const safePrimary = sanitizeFontFamilyName(fontName) || (role === 'mono' ? 'JetBrains Mono' : 'DM Sans');
  const safeScripts = sanitizeScriptFallbacks(scriptFallbacks).filter(
    (s) => s.toLowerCase() !== safePrimary.toLowerCase(),
  );
  const scriptPart = safeScripts.map((s) => `'${s}'`).join(', ');
  const prefix = scriptPart ? `'${safePrimary}', ${scriptPart}` : `'${safePrimary}'`;

  if (role === 'mono') {
    return `${prefix}, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  }

  const generic = inferFontGenericFallback(safePrimary, explicitFallback);
  if (generic === 'serif') {
    return `${prefix}, Georgia, 'Times New Roman', serif`;
  }
  return `${prefix}, system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
}

// ============================================================================
// Brand Seed Derivation from Extracted Palette / Image / Logo Colors
// ============================================================================

export interface DerivedFromColorsResult {
  primary: string;
  secondary: string;
  accent: string;
  neutralTemperature: NeutralTemperature;
  extractedRoles: {
    primarySource: string;
    secondarySource?: string;
    accentSource?: string;
    neutralSignal: string;
  };
}

/**
 * Analyzes an arbitrary array of extracted hex colors (e.g. from a logo, hero photo, or moodboard)
 * in perceptual OKLCH space to assign Primary, Secondary, Accent, and Neutral Temperature intelligently.
 */
export function derivePaletteSeedsFromColors(
  hexColors: string[],
  mood: BrandMood = 'auto',
  harmony: ColorHarmonyMode = 'auto',
): DerivedFromColorsResult {
  const validHexes = Array.from(
    new Set(
      (hexColors || [])
        .filter((h) => isValidHex(h))
        .map((h) => normalizeHex(h)),
    ),
  );

  if (validHexes.length === 0) {
    return {
      primary: '#1D4ED8',
      secondary: '#0F766E',
      accent: '#C27803',
      neutralTemperature: 'auto',
      extractedRoles: {
        primarySource: '#1D4ED8',
        neutralSignal: 'No valid hexes supplied; defaulted to architectural cobalt.',
      },
    };
  }

  const analyzed = validHexes.map((hex) => ({
    hex,
    ok: hexToOklch(hex),
  }));

  // Detect any neutral/paper/background colors in the input set to infer neutralTemperature!
  const neutrals = analyzed.filter((item) => item.ok.c < 0.045);
  let neutralTemperature: NeutralTemperature = 'auto';
  let neutralSignal = 'Derived automatically from brand primary hue.';
  if (neutrals.length > 0) {
    const warmNeutrals = neutrals.filter((n) => n.ok.c >= 0.004 && ((n.ok.h >= 20 && n.ok.h <= 105) || n.ok.h >= 340));
    const coolNeutrals = neutrals.filter((n) => n.ok.c >= 0.004 && n.ok.h >= 180 && n.ok.h <= 290);
    if (warmNeutrals.length > coolNeutrals.length) {
      neutralTemperature = 'warm';
      neutralSignal = `Detected warm paper/stone neutral (${warmNeutrals[0].hex}) in source colors -> locked Warm Obsidian Stone neutrals.`;
    } else if (coolNeutrals.length > warmNeutrals.length) {
      neutralTemperature = 'cool';
      neutralSignal = `Detected cool slate neutral (${coolNeutrals[0].hex}) in source colors -> locked Midnight Slate neutrals.`;
    } else if (neutrals.every((n) => n.ok.c < 0.006)) {
      neutralTemperature = 'neutral';
      neutralSignal = `Detected pure achromatic neutral (${neutrals[0].hex}) -> locked Pure Graphite neutrals.`;
    }
  }

  // Score chromatic candidates for Primary (prefer rich chroma + usable mid-dark L 0.34..0.60)
  const chromatics = analyzed.filter((item) => item.ok.c >= 0.035);
  const scoredPrimary = (chromatics.length > 0 ? chromatics : analyzed)
    .map((item) => {
      const lScore = 1 - Math.abs(item.ok.l - 0.46) * 1.4;
      const cScore = Math.min(item.ok.c / 0.18, 1.15);
      return { item, score: cScore * 0.65 + lScore * 0.35 };
    })
    .sort((a, b) => b.score - a.score);

  const primaryPick = scoredPrimary[0].item;
  const remaining = chromatics.filter((c) => c.hex !== primaryPick.hex);

  // Pick Secondary: well-separated from primary (ideally 25°..165°) with refined chroma
  const secondaryCandidates = remaining
    .map((item) => {
      const hueDist = Math.abs(shortestHueDelta(primaryPick.ok.h, item.ok.h));
      const inSweetSpot = hueDist >= 24 && hueDist <= 165 ? 1 : 0.2;
      return { item, hueDist, score: inSweetSpot + (item.ok.c >= 0.04 ? 0.3 : 0) };
    })
    .filter((c) => c.hueDist >= 22)
    .sort((a, b) => b.score - a.score);

  const secondaryPick = secondaryCandidates[0]?.item;
  const secondaryHex = secondaryPick
    ? secondaryPick.hex
    : oklchToHex(deriveHarmonicPartner(primaryPick.ok, 'secondary', harmony, mood));
  const secOk = hexToOklch(secondaryHex);

  // Pick Accent: separated from BOTH primary and secondary (>= 28°)
  const accentCandidates = remaining
    .filter((item) => item.hex !== secondaryPick?.hex)
    .map((item) => {
      const dP = Math.abs(shortestHueDelta(primaryPick.ok.h, item.ok.h));
      const dS = Math.abs(shortestHueDelta(secOk.h, item.ok.h));
      const minDist = Math.min(dP, dS);
      return { item, minDist, score: (minDist >= 28 ? 1 : 0) + item.ok.c * 3 };
    })
    .filter((c) => c.minDist >= 26)
    .sort((a, b) => b.score - a.score);

  const accentPick = accentCandidates[0]?.item;
  const accentHex = accentPick
    ? accentPick.hex
    : oklchToHex(deriveHarmonicPartner(primaryPick.ok, 'accent', harmony, mood, secOk.c >= 0.03 ? secOk.h : undefined));

  return {
    primary: primaryPick.hex,
    secondary: secondaryHex,
    accent: accentHex,
    neutralTemperature,
    extractedRoles: {
      primarySource: primaryPick.hex,
      secondarySource: secondaryPick?.hex,
      accentSource: accentPick?.hex,
      neutralSignal,
    },
  };
}

export function buildDefaultReasoning(
  name: string,
  primaryHex: string,
  secondaryHex: string,
  accentHex: string,
  neutralTemp: 'cool' | 'warm',
  light: ModePalette,
  dark: ModePalette,
): ColorReasoningItem[] {
  return [
    {
      role: 'Brand Primary (Solid CTA Fill)',
      category: 'Brand',
      tokenKey: 'primary',
      summary: `Perceptually calibrated in OKLCH (${formatOklchString(light.primary)}) so primary actions command immediate visual attention within the 10% accent budget without overpowering content.`,
      lightModeLogic: `Anchored at ${light.primary} with crisp ${light.onPrimary} button ink, clearing WCAG AA comfortably on white cards and subtle surfaces.`,
      darkModeLogic: `Retains rich jewel-toned depth (${dark.primary}) for solid buttons with crisp ${dark.onPrimary} labels—avoiding the washed-out pastel button look—while ${dark.primaryText} handles luminous links and icons on dark glass.`,
      uxGuidance: `Reserve exclusively for the single highest-priority action per screen, active navigation state, and primary form submissions.`,
    },
    {
      role: 'Brand Primary Link & Icon Ink',
      category: 'Brand',
      tokenKey: 'primaryText',
      summary: `Dedicated foreground token (${light.primaryText} light / ${dark.primaryText} dark) decoupled from solid button fills so inline links, active tabs, and icons remain razor-sharp in both themes.`,
      lightModeLogic: `Matches deep primary luminance (${light.primaryText}) for high-contrast inline hyperlinks and icon accents.`,
      darkModeLogic: `Lifted to OKLCH ~74% lightness (${dark.primaryText}) with moderated chroma so small text links glow gently off ${dark.bgSurface} surfaces without eye strain.`,
      uxGuidance: `Always use --color-primary-text (not --color-primary fill) for text links, breadcrumb links, and icon highlights on dark surfaces.`,
    },
    {
      role: 'Brand Secondary',
      category: 'Brand',
      tokenKey: 'secondary',
      summary: `Harmonized mathematically in OKLCH from ${secondaryHex} to support secondary controls, comparative chart series, and tonal washes (${light.secondarySubtle} / ${dark.secondarySubtle}) without rivaling the primary CTA.`,
      lightModeLogic: `Balanced at ${light.secondary} so secondary controls feel cohesive and subordinate to the primary focal anchor.`,
      darkModeLogic: `Calibrated to ${dark.secondary} for solid fills and ${dark.secondaryText} for dark-mode text/chart highlights.`,
      uxGuidance: `Use for secondary chart bars, supporting badges, and secondary workflow actions where users should notice the primary CTA first.`,
    },
    {
      role: 'Highlight Accent',
      category: 'Brand',
      tokenKey: 'accent',
      summary: `Derived from ${accentHex} to punctuate key KPI callouts, active trend markers, and subtle gradient stops while capping total viewport coverage below 3%.`,
      lightModeLogic: `Grounded at ${light.accent} (text token ${light.accentText}) so warm or bright accents never fail contrast on crisp white cards.`,
      darkModeLogic: `Elevated to ${dark.accentText} for small metric highlights and ${dark.accentSubtle} for restrained tinted highlights.`,
      uxGuidance: `Use sparingly for focal KPI numbers, new-feature callouts, and subtle brand gradient end-stops.`,
    },
    {
      role: 'Canvas & Elevated Surfaces',
      category: 'Neutral Surface',
      tokenKey: 'bgCanvas',
      summary: `Uses ultra-refined ${neutralTemp}-tinted OKLCH neutrals (chroma <= 0.014) so surfaces share the brand’s subtle atmospheric temperature instead of sterile dead gray.`,
      lightModeLogic: `Alabaster canvas (${light.bgCanvas}) beneath pure white cards (${light.bgSurface}) creates an effortless <4% perceptual lightness step that defines modules cleanly.`,
      darkModeLogic: `Deep architectural obsidian (${dark.bgCanvas}, OKLCH L~15%) steps systematically up to ${dark.bgSurface} (cards) and ${dark.bgElevated} (modals/popovers)—eliminating harsh #000000 OLED smearing.`,
      uxGuidance: `Dedicate 60% of the viewport to canvas and 30% to cards/navigation. Separate nested regions with whitespace and hairline dividers instead of stacking cards inside cards.`,
    },
    {
      role: 'Typography Ink Ladder',
      category: 'Typography',
      tokenKey: 'textPrimary',
      summary: `Deep ${neutralTemp}-tinted ink (${light.textPrimary} / ${dark.textPrimary}) eliminates stark pure-black-on-white contrast fatigue while clearing WCAG AAA (12:1+) for effortless long-form scanning.`,
      lightModeLogic: `Primary ink (${light.textPrimary}) anchors headlines and body copy; secondary (${light.textSecondary}) and muted metadata (${light.textMuted}) maintain clean AA readability.`,
      darkModeLogic: `Soft optical off-white (${dark.textPrimary}) prevents bright-text halation on dark screens; muted labels (${dark.textMuted}) still clear 4.5:1 AA cleanly.`,
      uxGuidance: `Keep body prose at 15px–16px with 65–72ch measure; apply tabular-nums to every metric, price, and table column.`,
    },
    {
      role: 'Structural Borders & Focus Rings',
      category: 'Borders & Focus',
      tokenKey: 'borderDefault',
      summary: `Precision 1px hairline strokes (${light.borderDefault} light / ${dark.borderDefault} dark) delineate cards, inputs, and table rows cleanly, paired with a high-visibility keyboard focus ring (${light.focusRing} / ${dark.focusRing}).`,
      lightModeLogic: `Subtle tinted hairlines (${light.borderSubtle} -> ${light.borderDefault} -> ${light.borderStrong}) create crisp visual architecture without heavy box shadows.`,
      darkModeLogic: `Calibrated mid-dark hairlines (${dark.borderDefault}) paired with 1px top inner-edge highlights keep elevated dark cards clearly defined.`,
      uxGuidance: `Render focus rings consistently on :focus-visible with >= 3:1 UI component contrast for full keyboard navigation compliance.`,
    },
    {
      role: 'Error / Destructive Feedback',
      category: 'Semantic Feedback',
      tokenKey: 'error',
      summary: `Refined OKLCH crimson-ruby ramp (${light.error} / ${dark.error}) engineered for destructive actions, form validation errors, and critical incidents without vibrating pure #FF0000 glare.`,
      lightModeLogic: `Deep crimson fill (${light.error}) with delicate rose wash (${light.errorSubtle}) and AAA-grade dark ruby copy (${light.errorText}).`,
      darkModeLogic: `Composed ruby fill (${dark.error}) for destructive buttons, paired with deep burgundy alert wells (${dark.errorSubtle}) and crisp rose ink (${dark.errorText}).`,
      uxGuidance: `Always pair error colors with an explicit icon and plain-language remediation text so color-blind users never rely on hue alone.`,
    },
    {
      role: 'Warning / Caution Feedback',
      category: 'Semantic Feedback',
      tokenKey: 'warning',
      summary: `Perceptual ochre-amber scale engineered in OKLCH to solve yellow’s classic contrast failure on light surfaces while looking luminous and dignified in dark mode.`,
      lightModeLogic: `Rich amber base (${light.warning}) with deep bronze-ochre text (${light.warningText}) over pale honey tint (${light.warningSubtle}) clears WCAG AAA cleanly.`,
      darkModeLogic: `Warm gold text (${dark.warningText}) over deep umber surface (${dark.warningSubtle}) and amber border (${dark.warningBorder}) signals caution calmly.`,
      uxGuidance: `Reserve for quota limits, pending approvals, and non-blocking risk alerts.`,
    },
    {
      role: 'Success / Positive Feedback',
      category: 'Semantic Feedback',
      tokenKey: 'success',
      summary: `Balanced OKLCH emerald-jade scale (${light.success} / ${dark.success}) conveying verified transactions, healthy uptime, and passing accessibility checks.`,
      lightModeLogic: `Forest emerald (${light.success}) paired with soft mint background (${light.successSubtle}) and dark pine ink (${light.successText}).`,
      darkModeLogic: `Composed jade fill (${dark.success}) with deep evergreen tint (${dark.successSubtle}) and luminous mint text (${dark.successText}).`,
      uxGuidance: `Combine with checkmark icons and explicit status labels ("Verified", "Settled", "Active").`,
    },
    {
      role: 'Informational Feedback',
      category: 'Semantic Feedback',
      tokenKey: 'info',
      summary: `Clear cerulean-sapphire system ramp (${light.info} / ${dark.info}) that communicates neutral guidance, maintenance windows, and contextual tips distinctly from brand accents.`,
      lightModeLogic: `Measured cobalt-cerulean (${light.info}) over ice-blue surface (${light.infoSubtle}) with deep sapphire text (${light.infoText}).`,
      darkModeLogic: `Sky-azure text (${dark.infoText}) over deep midnight surface (${dark.infoSubtle}) keeps inline documentation banners effortless to read.`,
      uxGuidance: `Use for passive contextual guidance and announcements where no urgent intervention is required.`,
    },
  ];
}

export interface DynamicSeedSynthesisResult {
  primary: string;
  secondary: string;
  accent: string;
  archetypeLabel: string;
  resolvedMood: Exclude<BrandMood, 'auto'>;
  resolvedHarmony: Exclude<ColorHarmonyMode, 'auto'>;
}

function hashStringToUnit(input: string, salt = 0): number {
  let h = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Final avalanche mix
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/**
 * Dynamically synthesizes a harmonious OKLCH seed triplet (primary, secondary, accent)
 * directly from the product brief's domain psychology, brand mood, harmony strategy,
 * and optional variation index—zero static hardcoded palette hexes.
 */
export function synthesizeDynamicSeedsFromBrief(
  projectBrief: string,
  mood: BrandMood = 'auto',
  harmony: ColorHarmonyMode = 'auto',
  variation = 0,
): DynamicSeedSynthesisResult {
  const text = (projectBrief || 'modern digital product workspace').toLowerCase();

  interface DomainCorridor {
    id: string;
    label: string;
    keywords: RegExp;
    hueRange: [number, number];
    defaultMood: Exclude<BrandMood, 'auto'>;
    defaultHarmony: Exclude<ColorHarmonyMode, 'auto'>;
  }

  const corridors: DomainCorridor[] = [
    {
      id: 'fintech',
      label: 'Finance & Institutional Trust',
      keywords: /\b(fintech|treasury|bank|banking|finance|payment|ledger|accounting|invest|wealth|crypto|trading|insurance|credit)\b/,
      hueRange: [236, 268],
      defaultMood: 'institutional',
      defaultHarmony: 'analogous',
    },
    {
      id: 'healthcare',
      label: 'Clinical & Life Sciences',
      keywords: /\b(health|clinical|medical|hospital|patient|biolab|biotech|pharma|diagnostic|therapy|clinic|care|wellness)\b/,
      hueRange: [170, 206],
      defaultMood: 'institutional',
      defaultHarmony: 'analogous',
    },
    {
      id: 'edtech',
      label: 'Education & Learning Platforms',
      keywords: /\b(edtech|education|learning|course|student|school|university|academy|tutor|curriculum|classroom|exam|study)\b/,
      hueRange: [242, 282],
      defaultMood: 'vibrant',
      defaultHarmony: 'split-complementary',
    },
    {
      id: 'editorial-commerce',
      label: 'Editorial Commerce & Tactile Craft',
      keywords: /\b(commerce|store|shop|luxury|atelier|ceramic|fashion|furniture|homeware|interior|publishing|magazine|architecture|boutique|jewelry|coffee|culinary|food|restaurant)\b/,
      hueRange: [26, 62],
      defaultMood: 'editorial',
      defaultHarmony: 'monochrome-accent',
    },
    {
      id: 'devtools',
      label: 'Developer Infrastructure & AI Cloud',
      keywords: /\b(developer|devtools|cloud|observability|tracing|database|api|devops|engineer|deploy|pipeline|saas|analytics|terminal|code|ai|llm|agent|infra)\b/,
      hueRange: [252, 294],
      defaultMood: 'technical',
      defaultHarmony: 'analogous',
    },
    {
      id: 'climate',
      label: 'Climate, Energy & Sustainability',
      keywords: /\b(climate|solar|energy|grid|carbon|sustainab|green|eco|agri|forest|environment|clean|renewable|battery)\b/,
      hueRange: [144, 174],
      defaultMood: 'technical',
      defaultHarmony: 'analogous',
    },
    {
      id: 'creative',
      label: 'Creative Studio & Media',
      keywords: /\b(creative|design|music|video|podcast|creator|art|gallery|portfolio|social|community|media|gaming|sport|entertainment)\b/,
      hueRange: [292, 338],
      defaultMood: 'vibrant',
      defaultHarmony: 'split-complementary',
    },
    {
      id: 'travel',
      label: 'Hospitality & Mobility',
      keywords: /\b(travel|hotel|booking|flight|mobility|logistics|freight|supply|fleet|real estate|property)\b/,
      hueRange: [195, 232],
      defaultMood: 'institutional',
      defaultHarmony: 'analogous',
    },
  ];

  const matched = corridors.find((c) => c.keywords.test(text));
  const resolvedMood: Exclude<BrandMood, 'auto'> =
    mood === 'auto' ? (matched?.defaultMood ?? 'institutional') : mood;
  const resolvedHarmony: Exclude<ColorHarmonyMode, 'auto'> =
    harmony === 'auto'
      ? matched?.defaultHarmony ??
        (resolvedMood === 'editorial'
          ? 'monochrome-accent'
          : resolvedMood === 'vibrant'
            ? 'split-complementary'
            : 'analogous')
      : harmony;

  const uHue = hashStringToUnit(text, 101 + variation * 7919);
  const uChroma = hashStringToUnit(text, 313 + variation * 3571);
  const uLight = hashStringToUnit(text, 617 + variation * 2111);

  let primaryHue: number;
  if (matched) {
    const [hMin, hMax] = matched.hueRange;
    const span = hMax - hMin;
    // Golden-ratio stepping ensures every variation explores a fresh distinct hue inside the domain corridor
    const frac = (uHue + variation * 0.61803398875) % 1;
    primaryHue = hMin + frac * span;
  } else {
    // Broad tasteful architectural wheel (avoiding raw muddy yellow-greens 95..130)
    const raw = ((uHue + variation * 0.61803398875) % 1) * 320;
    primaryHue = raw >= 92 ? raw + 40 : raw;
  }

  const chromaBand: [number, number] =
    resolvedMood === 'editorial'
      ? [0.115, 0.155]
      : resolvedMood === 'institutional'
        ? [0.135, 0.175]
        : resolvedMood === 'technical'
          ? [0.145, 0.188]
          : [0.16, 0.205];

  const lightBand: [number, number] =
    resolvedMood === 'editorial'
      ? [0.43, 0.49]
      : resolvedMood === 'institutional'
        ? [0.43, 0.5]
        : resolvedMood === 'technical'
          ? [0.45, 0.52]
          : [0.46, 0.53];

  const primaryOklch: OklchColor = {
    l: lightBand[0] + uLight * (lightBand[1] - lightBand[0]),
    c: chromaBand[0] + uChroma * (chromaBand[1] - chromaBand[0]),
    h: ((primaryHue % 360) + 360) % 360,
  };

  const secondaryOklch = deriveHarmonicPartner(primaryOklch, 'secondary', resolvedHarmony, resolvedMood);
  const accentOklch = deriveHarmonicPartner(primaryOklch, 'accent', resolvedHarmony, resolvedMood);

  return {
    primary: oklchToHex(primaryOklch),
    secondary: oklchToHex(secondaryOklch),
    accent: oklchToHex(accentOklch),
    archetypeLabel: matched?.label ?? 'Custom Perceptual Spectrum',
    resolvedMood,
    resolvedHarmony,
  };
}

export interface BuildSystemInput {
  id?: string;
  name: string;
  projectBrief: string;
  platform: PlatformTarget;
  mood?: BrandMood;
  neutralTemperature?: NeutralTemperature;
  selectedBrandGradientId?: string;
  selectedHeroGradientId?: string;
  seeds: SeedColorConfig;
  typography?: Partial<TypographySystem>;
  strategySummary?: string;
  source?: 'preset' | 'algorithmic' | 'ai';
  variation?: number;
}

export function buildDesignSystemFromSeeds(input: BuildSystemInput): DesignSystemSpec {
  const mood: BrandMood = input.mood || 'auto';
  const neutralTemperature: NeutralTemperature = input.neutralTemperature || 'auto';
  const harmony: ColorHarmonyMode = input.seeds.harmony || 'auto';

  // Dynamically synthesize OKLCH seeds from the brief whenever a role is not explicitly locked
  const synthesized = synthesizeDynamicSeedsFromBrief(
    input.projectBrief,
    mood,
    harmony,
    input.variation ?? 0,
  );
  const effectiveMood: BrandMood = mood === 'auto' ? synthesized.resolvedMood : mood;
  const effectiveHarmony: ColorHarmonyMode = harmony === 'auto' ? synthesized.resolvedHarmony : harmony;

  const primarySeedHex = normalizeHex(
    input.seeds.usePrimary ? input.seeds.primary : synthesized.primary,
    synthesized.primary,
  );
  const pOklch = hexToOklch(primarySeedHex);

  const secondaryOklch = input.seeds.useSecondary
    ? hexToOklch(normalizeHex(input.seeds.secondary, synthesized.secondary))
    : deriveHarmonicPartner(pOklch, 'secondary', effectiveHarmony, effectiveMood);

  const accentOklch = input.seeds.useAccent
    ? hexToOklch(normalizeHex(input.seeds.accent, synthesized.accent))
    : deriveHarmonicPartner(
        pOklch,
        'accent',
        effectiveHarmony,
        effectiveMood,
        secondaryOklch.c >= 0.03 ? secondaryOklch.h : undefined,
      );

  const secondarySeedHex = oklchToHex(secondaryOklch);
  const accentSeedHex = oklchToHex(accentOklch);

  // 5-family perceptual neutral tint (honors explicit warm/cool/neutral override for editorial combinations)
  const neutralTint = deriveNeutralTint(pOklch, neutralTemperature);
  const neutralHue = neutralTint.hue;
  const neutralTemp: 'cool' | 'warm' = neutralTint.temp === 'warm' ? 'warm' : 'cool';
  const neutralChroma = neutralTint.lightChroma;
  const darkNeutralChroma = neutralTint.darkChroma;
  const neutralBaseHex = oklchToHex({ l: 0.54, c: neutralChroma, h: neutralHue });

  // Perceptually harmonized semantic hues in OKLCH (159° teal-emerald improves red-green CVD separation from 24° crimson)
  const successHue = harmonizeSemanticHue(159, pOklch.h, 5);
  const warningHue = harmonizeSemanticHue(70, pOklch.h, 5);
  const errorHue = harmonizeSemanticHue(24, pOklch.h, 4);
  const infoHue = harmonizeSemanticHue(252, pOklch.h, 5);

  // ==========================================================================
  // LIGHT MODE PALETTE (OKLCH calibrated)
  // ==========================================================================
  const lightCanvas = oklchToHex({ l: 0.986, c: neutralChroma * 0.45, h: neutralHue });
  const lightSubtle = oklchToHex({ l: 0.962, c: neutralChroma * 0.65, h: neutralHue });
  const lightSurface = '#FFFFFF';
  const lightElevated = '#FFFFFF';
  const lightMuted = oklchToHex({ l: 0.928, c: neutralChroma * 0.75, h: neutralHue });

  const lightTextPrimary = ensureContrast(
    oklchToHex({ l: 0.2, c: neutralChroma * 1.4, h: neutralHue }),
    lightSurface,
    13,
    'darker',
  );
  const lightTextSecondary = ensureContrast(
    oklchToHex({ l: 0.42, c: neutralChroma * 1.2, h: neutralHue }),
    lightCanvas,
    7.2,
    'darker',
  );
  const lightTextMuted = ensureContrast(
    oklchToHex({ l: 0.53, c: neutralChroma * 1.0, h: neutralHue }),
    lightCanvas,
    4.65,
    'darker',
  );
  const lightTextDisabled = oklchToHex({ l: 0.68, c: neutralChroma * 0.8, h: neutralHue });

  // Light Mode Brand (Crisp, authoritative mid-dark OKLCH L ~ 0.43-0.52)
  const isMonoPrimary = pOklch.c < 0.025;
  const lightPrimaryBase = oklchToHex({
    l: Math.max(0.38, Math.min(0.54, pOklch.l)),
    c: isMonoPrimary ? 0.008 : Math.max(0.06, Math.min(0.21, pOklch.c)),
    h: isMonoPrimary ? neutralHue : pOklch.h,
  });
  const lightPrimary = ensureContrast(lightPrimaryBase, lightSurface, 4.6, 'darker');
  const lp = hexToOklch(lightPrimary);
  const lightPrimaryHover = oklchToHex({ l: Math.max(0.24, lp.l - 0.065), c: Math.min(0.22, lp.c * 1.04), h: lp.h });
  const lightPrimaryActive = oklchToHex({ l: Math.max(0.2, lp.l - 0.11), c: lp.c, h: lp.h });
  const lightOnPrimary = pickReadableOnColor(lightPrimary, lightTextPrimary, '#FFFFFF');
  const lightPrimarySubtle = oklchToHex({ l: 0.955, c: Math.min(0.032, lp.c * 0.2), h: lp.h });
  const lightPrimaryText = ensureContrastAgainstBoth(lightPrimary, lightSurface, lightPrimarySubtle, 4.7, 'darker');
  const lightPrimaryBorder = oklchToHex({ l: 0.84, c: Math.min(0.08, lp.c * 0.45), h: lp.h });

  const lightSecondaryBase = oklchToHex({
    l: Math.max(0.38, Math.min(0.52, secondaryOklch.l)),
    c: Math.min(0.18, secondaryOklch.c),
    h: secondaryOklch.h,
  });
  const lightSecondary = ensureContrast(lightSecondaryBase, lightSurface, 4.6, 'darker');
  const ls = hexToOklch(lightSecondary);
  const lightSecondaryHover = oklchToHex({ l: Math.max(0.24, ls.l - 0.065), c: ls.c, h: ls.h });
  const lightSecondaryActive = oklchToHex({ l: Math.max(0.2, ls.l - 0.11), c: ls.c, h: ls.h });
  const lightOnSecondary = pickReadableOnColor(lightSecondary, lightTextPrimary, '#FFFFFF');
  const lightSecondarySubtle = oklchToHex({ l: 0.956, c: Math.min(0.026, ls.c * 0.18), h: ls.h });
  const lightSecondaryText = ensureContrastAgainstBoth(lightSecondary, lightSurface, lightSecondarySubtle, 4.7, 'darker');
  const lightSecondaryBorder = oklchToHex({ l: 0.845, c: Math.min(0.072, ls.c * 0.42), h: ls.h });

  const lightAccentBase = oklchToHex({
    l: Math.max(0.4, Math.min(0.52, accentOklch.l)),
    c: Math.max(0.08, Math.min(0.19, accentOklch.c)),
    h: accentOklch.h,
  });
  const lightAccent = ensureContrast(lightAccentBase, lightSurface, 4.6, 'darker');
  const la = hexToOklch(lightAccent);
  const lightAccentHover = oklchToHex({ l: Math.max(0.24, la.l - 0.065), c: Math.min(0.21, la.c * 1.04), h: la.h });
  const lightAccentActive = oklchToHex({ l: Math.max(0.2, la.l - 0.11), c: la.c, h: la.h });
  const lightOnAccent = pickReadableOnColor(lightAccent, lightTextPrimary, '#FFFFFF');
  const lightAccentSubtle = oklchToHex({ l: 0.958, c: Math.min(0.03, la.c * 0.2), h: la.h });
  const lightAccentText = ensureContrastAgainstBoth(lightAccent, lightSurface, lightAccentSubtle, 4.7, 'darker');
  const lightAccentBorder = oklchToHex({ l: 0.845, c: Math.min(0.078, la.c * 0.44), h: la.h });

  // Light Mode Semantic Statuses (Radix / Linear Grade + CVD-safe luminance polarity)
  const lightSuccessSubtle = oklchToHex({ l: 0.962, c: 0.026, h: successHue });
  const lightSuccess = ensureContrast(oklchToHex({ l: 0.52, c: 0.14, h: successHue }), lightSurface, 4.6, 'darker');
  const lightSuccessText = ensureContrast(oklchToHex({ l: 0.38, c: 0.115, h: successHue }), lightSuccessSubtle, 7.2, 'darker');

  const lightWarningSubtle = oklchToHex({ l: 0.968, c: 0.032, h: warningHue });
  const lightWarning = oklchToHex({ l: 0.76, c: 0.16, h: Math.max(74, warningHue) });
  const lightWarningText = ensureContrast(oklchToHex({ l: 0.4, c: 0.115, h: warningHue }), lightWarningSubtle, 7.2, 'darker');

  const lightErrorSubtle = oklchToHex({ l: 0.962, c: 0.024, h: errorHue });
  const lightError = ensureContrast(oklchToHex({ l: 0.45, c: 0.185, h: errorHue }), lightSurface, 4.6, 'darker');
  const lightErrorText = ensureContrast(oklchToHex({ l: 0.4, c: 0.155, h: errorHue }), lightErrorSubtle, 7.2, 'darker');

  const lightInfoSubtle = oklchToHex({ l: 0.962, c: 0.025, h: infoHue });
  const lightInfo = ensureContrast(oklchToHex({ l: 0.5, c: 0.165, h: infoHue }), lightSurface, 4.6, 'darker');
  const lightInfoText = ensureContrast(oklchToHex({ l: 0.39, c: 0.135, h: infoHue }), lightInfoSubtle, 7.2, 'darker');

  const lightBorderDefault = ensureContrast(
    oklchToHex({ l: 0.648, c: neutralChroma * 0.95, h: neutralHue }),
    lightSurface,
    3.08,
    'darker',
  );
  const lightBorderStrong = ensureContrast(
    oklchToHex({ l: 0.535, c: neutralChroma * 1.05, h: neutralHue }),
    lightCanvas,
    4.6,
    'darker',
  );

  const light: ModePalette = {
    primary: lightPrimary,
    primaryHover: lightPrimaryHover,
    primaryActive: lightPrimaryActive,
    onPrimary: lightOnPrimary,
    primaryText: lightPrimaryText,
    primarySubtle: lightPrimarySubtle,
    primaryBorder: lightPrimaryBorder,
    secondary: lightSecondary,
    secondaryHover: lightSecondaryHover,
    secondaryActive: lightSecondaryActive,
    onSecondary: lightOnSecondary,
    secondaryText: lightSecondaryText,
    secondarySubtle: lightSecondarySubtle,
    secondaryBorder: lightSecondaryBorder,
    accent: lightAccent,
    accentHover: lightAccentHover,
    accentActive: lightAccentActive,
    onAccent: lightOnAccent,
    accentText: lightAccentText,
    accentSubtle: lightAccentSubtle,
    accentBorder: lightAccentBorder,

    bgCanvas: lightCanvas,
    bgSubtle: lightSubtle,
    bgSurface: lightSurface,
    bgElevated: lightElevated,
    bgMuted: lightMuted,

    textPrimary: lightTextPrimary,
    textSecondary: lightTextSecondary,
    textMuted: lightTextMuted,
    textDisabled: lightTextDisabled,
    textInverse: '#FFFFFF',

    borderSubtle: oklchToHex({ l: 0.922, c: neutralChroma * 0.75, h: neutralHue }),
    borderDefault: lightBorderDefault,
    borderStrong: lightBorderStrong,
    focusRing: lightPrimary,

    success: lightSuccess,
    successSubtle: lightSuccessSubtle,
    successBorder: oklchToHex({ l: 0.855, c: 0.068, h: successHue }),
    successText: lightSuccessText,
    onSuccess: pickReadableOnColor(lightSuccess, lightTextPrimary, '#FFFFFF'),

    warning: lightWarning,
    warningSubtle: lightWarningSubtle,
    warningBorder: oklchToHex({ l: 0.855, c: 0.085, h: warningHue }),
    warningText: lightWarningText,
    onWarning: pickReadableOnColor(lightWarning, lightTextPrimary, '#FFFFFF'),

    error: lightError,
    errorSubtle: lightErrorSubtle,
    errorBorder: oklchToHex({ l: 0.862, c: 0.068, h: errorHue }),
    errorText: lightErrorText,
    onError: pickReadableOnColor(lightError, lightTextPrimary, '#FFFFFF'),

    info: lightInfo,
    infoSubtle: lightInfoSubtle,
    infoBorder: oklchToHex({ l: 0.86, c: 0.065, h: infoHue }),
    infoText: lightInfoText,
    onInfo: pickReadableOnColor(lightInfo, lightTextPrimary, '#FFFFFF'),
  };

  // ==========================================================================
  // DARK MODE PALETTE (Executive Linear / GitHub Primer / Radix Elevation Physics)
  // ==========================================================================
  // Optical charcoal-obsidian elevation ladder — never crushed #000000 black, never muddy,
  // with crisp >= 0.03 OKLCH steps so canvas, wells, cards, and modals separate effortlessly:
  // Canvas 0.172 -> Subtle 0.202 -> Surface 0.232 -> Elevated 0.272 -> Muted 0.315
  const darkCanvas = oklchToHex({ l: 0.172, c: darkNeutralChroma, h: neutralHue });
  const darkSubtle = oklchToHex({ l: 0.202, c: darkNeutralChroma, h: neutralHue });
  const darkSurface = oklchToHex({ l: 0.232, c: darkNeutralChroma, h: neutralHue });
  const darkElevated = oklchToHex({ l: 0.272, c: darkNeutralChroma * 0.96, h: neutralHue });
  const darkMuted = oklchToHex({ l: 0.315, c: darkNeutralChroma * 0.92, h: neutralHue });

  // Soft off-white optical ink (prevents harsh pure-white halation while clearing AAA)
  const darkTextPrimary = ensureContrast(
    oklchToHex({ l: 0.955, c: darkNeutralChroma * 0.5, h: neutralHue }),
    darkSurface,
    12.0,
    'lighter',
  );
  const darkTextSecondary = ensureContrast(
    oklchToHex({ l: 0.79, c: darkNeutralChroma * 0.7, h: neutralHue }),
    darkSurface,
    7.1,
    'lighter',
  );
  const darkTextMuted = ensureContrast(
    oklchToHex({ l: 0.67, c: darkNeutralChroma * 0.75, h: neutralHue }),
    darkSurface,
    4.75,
    'lighter',
  );
  const darkTextDisabled = oklchToHex({ l: 0.48, c: darkNeutralChroma * 0.6, h: neutralHue });

  // CRITICAL DARK MODE ARCHITECTURE:
  // Solid CTA fills stay jewel-toned (L ~ 0.52–0.56) with crisp #FFFFFF text (like Stripe/Linear/GitHub)
  // while primaryText/links lift to luminous L ~ 0.76–0.80 for effortless legibility on dark cards!
  const darkPrimaryFillCandidate = oklchToHex({
    l: 0.535,
    c: isMonoPrimary ? 0.008 : Math.max(0.08, Math.min(0.195, pOklch.c * 0.94)),
    h: isMonoPrimary ? neutralHue : pOklch.h,
  });
  const darkPrimary = ensureContrast(darkPrimaryFillCandidate, '#FFFFFF', 4.6, 'darker');
  const dpFill = hexToOklch(darkPrimary);
  const darkPrimaryHover = oklchToHex({
    l: Math.min(0.63, dpFill.l + 0.055),
    c: Math.min(0.205, dpFill.c * 1.04),
    h: dpFill.h,
  });
  const darkPrimaryActive = oklchToHex({
    l: Math.max(0.42, dpFill.l - 0.05),
    c: dpFill.c,
    h: dpFill.h,
  });
  const darkOnPrimary = pickReadableOnColor(darkPrimary, darkCanvas, '#FFFFFF');
  const darkPrimarySubtle = oklchToHex({
    l: 0.268,
    c: Math.min(0.044, pOklch.c * 0.28),
    h: pOklch.h,
  });
  const darkPrimaryText = ensureContrastAgainstBoth(
    oklchToHex({
      l: 0.77,
      c: isMonoPrimary ? 0.008 : Math.max(0.06, Math.min(0.145, pOklch.c * 0.78)),
      h: isMonoPrimary ? neutralHue : pOklch.h,
    }),
    darkSurface,
    darkPrimarySubtle,
    5.4,
    'lighter',
  );
  const darkPrimaryBorder = oklchToHex({
    l: 0.39,
    c: Math.min(0.085, pOklch.c * 0.45),
    h: isMonoPrimary ? neutralHue : pOklch.h,
  });

  const darkSecondaryCandidate = oklchToHex({
    l: 0.505,
    c: Math.min(0.15, secondaryOklch.c * 0.88),
    h: secondaryOklch.h,
  });
  const darkSecondary = ensureContrast(darkSecondaryCandidate, '#FFFFFF', 4.6, 'darker');
  const dsFill = hexToOklch(darkSecondary);
  const darkSecondaryHover = oklchToHex({ l: Math.min(0.6, dsFill.l + 0.055), c: dsFill.c, h: dsFill.h });
  const darkSecondaryActive = oklchToHex({ l: Math.max(0.4, dsFill.l - 0.05), c: dsFill.c, h: dsFill.h });
  const darkOnSecondary = pickReadableOnColor(darkSecondary, darkCanvas, '#FFFFFF');
  const darkSecondarySubtle = oklchToHex({
    l: 0.265,
    c: Math.min(0.038, secondaryOklch.c * 0.26),
    h: secondaryOklch.h,
  });
  const darkSecondaryText = ensureContrastAgainstBoth(
    oklchToHex({
      l: 0.78,
      c: Math.min(0.13, secondaryOklch.c * 0.76),
      h: secondaryOklch.h,
    }),
    darkSurface,
    darkSecondarySubtle,
    5.2,
    'lighter',
  );
  const darkSecondaryBorder = oklchToHex({
    l: 0.385,
    c: Math.min(0.075, secondaryOklch.c * 0.42),
    h: secondaryOklch.h,
  });

  const darkAccentCandidate = oklchToHex({
    l: 0.545,
    c: Math.max(0.09, Math.min(0.16, accentOklch.c * 0.9)),
    h: accentOklch.h,
  });
  const darkAccent = ensureContrast(darkAccentCandidate, '#FFFFFF', 4.6, 'darker');
  const daFill = hexToOklch(darkAccent);
  const darkAccentHover = oklchToHex({ l: Math.min(0.64, daFill.l + 0.055), c: Math.min(0.18, daFill.c * 1.04), h: daFill.h });
  const darkAccentActive = oklchToHex({ l: Math.max(0.42, daFill.l - 0.05), c: daFill.c, h: daFill.h });
  const darkOnAccent = pickReadableOnColor(darkAccent, darkCanvas, '#FFFFFF');
  const darkAccentSubtle = oklchToHex({
    l: 0.268,
    c: Math.min(0.038, accentOklch.c * 0.24),
    h: accentOklch.h,
  });
  const darkAccentText = ensureContrastAgainstBoth(
    oklchToHex({
      l: 0.79,
      c: Math.max(0.08, Math.min(0.14, accentOklch.c * 0.8)),
      h: accentOklch.h,
    }),
    darkSurface,
    darkAccentSubtle,
    5.4,
    'lighter',
  );
  const darkAccentBorder = oklchToHex({
    l: 0.39,
    c: Math.min(0.08, accentOklch.c * 0.44),
    h: accentOklch.h,
  });

  // Dark Mode Semantic Statuses (Calm deep washes sitting cleanly above darkSurface + luminous pastel inks)
  const darkSuccessSubtle = oklchToHex({ l: 0.255, c: 0.038, h: successHue });
  const darkSuccess = ensureContrast(oklchToHex({ l: 0.52, c: 0.13, h: successHue }), '#FFFFFF', 4.6, 'darker');
  const darkSuccessText = ensureContrast(oklchToHex({ l: 0.82, c: 0.12, h: successHue }), darkSuccessSubtle, 7.2, 'lighter');

  const darkWarningSubtle = oklchToHex({ l: 0.258, c: 0.038, h: warningHue });
  const darkWarning = ensureContrast(oklchToHex({ l: 0.78, c: 0.155, h: Math.max(74, warningHue) }), darkCanvas, 7.5, 'lighter');
  const darkWarningText = ensureContrast(oklchToHex({ l: 0.85, c: 0.12, h: warningHue }), darkWarningSubtle, 7.4, 'lighter');

  const darkErrorSubtle = oklchToHex({ l: 0.255, c: 0.044, h: errorHue });
  const darkError = ensureContrast(oklchToHex({ l: 0.52, c: 0.175, h: errorHue }), '#FFFFFF', 4.6, 'darker');
  const darkErrorText = ensureContrast(oklchToHex({ l: 0.83, c: 0.12, h: errorHue }), darkErrorSubtle, 7.2, 'lighter');

  const darkInfoSubtle = oklchToHex({ l: 0.255, c: 0.042, h: infoHue });
  const darkInfo = ensureContrast(oklchToHex({ l: 0.52, c: 0.155, h: infoHue }), '#FFFFFF', 4.6, 'darker');
  const darkInfoText = ensureContrast(oklchToHex({ l: 0.83, c: 0.115, h: infoHue }), darkInfoSubtle, 7.2, 'lighter');

  const darkBorderDefault = ensureContrast(
    oklchToHex({ l: 0.515, c: darkNeutralChroma * 1.0, h: neutralHue }),
    darkSurface,
    3.08,
    'lighter',
  );
  const darkBorderStrong = ensureContrast(
    oklchToHex({ l: 0.615, c: darkNeutralChroma * 1.05, h: neutralHue }),
    darkCanvas,
    4.6,
    'lighter',
  );

  const dark: ModePalette = {
    primary: darkPrimary,
    primaryHover: darkPrimaryHover,
    primaryActive: darkPrimaryActive,
    onPrimary: darkOnPrimary,
    primaryText: darkPrimaryText,
    primarySubtle: darkPrimarySubtle,
    primaryBorder: darkPrimaryBorder,
    secondary: darkSecondary,
    secondaryHover: darkSecondaryHover,
    secondaryActive: darkSecondaryActive,
    onSecondary: darkOnSecondary,
    secondaryText: darkSecondaryText,
    secondarySubtle: darkSecondarySubtle,
    secondaryBorder: darkSecondaryBorder,
    accent: darkAccent,
    accentHover: darkAccentHover,
    accentActive: darkAccentActive,
    onAccent: darkOnAccent,
    accentText: darkAccentText,
    accentSubtle: darkAccentSubtle,
    accentBorder: darkAccentBorder,

    bgCanvas: darkCanvas,
    bgSubtle: darkSubtle,
    bgSurface: darkSurface,
    bgElevated: darkElevated,
    bgMuted: darkMuted,

    textPrimary: darkTextPrimary,
    textSecondary: darkTextSecondary,
    textMuted: darkTextMuted,
    textDisabled: darkTextDisabled,
    textInverse: darkCanvas,

    borderSubtle: oklchToHex({ l: 0.285, c: darkNeutralChroma * 1.05, h: neutralHue }),
    borderDefault: darkBorderDefault,
    borderStrong: darkBorderStrong,
    focusRing: darkPrimaryText,

    success: darkSuccess,
    successSubtle: darkSuccessSubtle,
    successBorder: oklchToHex({ l: 0.375, c: 0.068, h: successHue }),
    successText: darkSuccessText,
    onSuccess: pickReadableOnColor(darkSuccess, darkCanvas, '#FFFFFF'),

    warning: darkWarning,
    warningSubtle: darkWarningSubtle,
    warningBorder: oklchToHex({ l: 0.39, c: 0.072, h: warningHue }),
    warningText: darkWarningText,
    onWarning: pickReadableOnColor(darkWarning, darkCanvas, '#FFFFFF'),

    error: darkError,
    errorSubtle: darkErrorSubtle,
    errorBorder: oklchToHex({ l: 0.38, c: 0.085, h: errorHue }),
    errorText: darkErrorText,
    onError: pickReadableOnColor(darkError, darkCanvas, '#FFFFFF'),

    info: darkInfo,
    infoSubtle: darkInfoSubtle,
    infoBorder: oklchToHex({ l: 0.38, c: 0.08, h: infoHue }),
    infoText: darkInfoText,
    onInfo: pickReadableOnColor(darkInfo, darkCanvas, '#FFFFFF'),
  };

  const {
    gradients,
    gradientPresets,
    selectedGradientId,
    selectedBrandGradientId,
    selectedHeroGradientId,
    shadows,
  } = buildGradientsAndShadows(
    light,
    dark,
    input.selectedBrandGradientId || 'silk-brand',
    input.selectedHeroGradientId || 'aurora-mesh',
  );

  const foundation = buildFoundationTokens(effectiveMood);
  const dataViz = buildDataVizPalette(light, dark);
  const alphaScales = buildAlphaScales(light, dark);

  const typography: TypographySystem = {
    displayFont: input.typography?.displayFont || 'Plus Jakarta Sans',
    bodyFont: input.typography?.bodyFont || 'DM Sans',
    monoFont: input.typography?.monoFont || 'JetBrains Mono',
    displayFallback: input.typography?.displayFallback || 'auto',
    bodyFallback: input.typography?.bodyFallback || 'auto',
    scriptFallbacks: sanitizeScriptFallbacks(input.typography?.scriptFallbacks),
    weights: input.typography?.weights,
    variableAxes: input.typography?.variableAxes,
    baseSizePx: input.typography?.baseSizePx || 16,
    scaleRatio: input.typography?.scaleRatio || 1.25,
    scaleName: input.typography?.scaleName || 'Major Third (1.250)',
    pairingReasoning:
      input.typography?.pairingReasoning ||
      'Geometric display proportions give headlines confident rhythm and editorial authority, while an open-aperture humanist sans keeps dense forms, navigation, and body prose effortless to scan.',
    mobileGuidance:
      input.typography?.mobileGuidance ||
      'Maintain a 16px input/body floor on iOS and Android to prevent auto-zoom, scale display headings with CSS clamp(), and keep primary touch targets >= 44px.',
  };

  return {
    id: input.id || `sys-${Date.now()}`,
    name: input.name,
    projectBrief: input.projectBrief,
    platform: input.platform,
    mood,
    neutralTemperature,
    strategySummary:
      input.strategySummary ||
      `Engineered in perceptual OKLCH space with ${neutralTint.familyName} (${neutralTint.temp}) neutrals, jewel-toned dark-mode CTA fills decoupled from luminous link inks, and verified WCAG 2.1 AA/AAA + APCA contrast across every Light and Dark surface.`,
    source: input.source || 'algorithmic',
    seeds: {
      ...input.seeds,
      primary: primarySeedHex,
      secondary: secondarySeedHex,
      accent: accentSeedHex,
      harmony,
    },
    light,
    dark,
    scales: {
      primary: generateTonalScale(primarySeedHex, false),
      secondary: generateTonalScale(secondarySeedHex, false),
      accent: generateTonalScale(accentSeedHex, false),
      neutral: generateTonalScale(neutralBaseHex, true),
    },
    gradients,
    gradientPresets,
    selectedGradientId,
    selectedBrandGradientId,
    selectedHeroGradientId,
    shadows,
    foundation,
    dataViz,
    alphaScales,
    reasoning: buildDefaultReasoning(
      input.name,
      primarySeedHex,
      secondarySeedHex,
      accentSeedHex,
      neutralTemp,
      light,
      dark,
    ),
    typography,
    createdAt: new Date().toISOString(),
  };
}

interface AuditPairSpec {
  id: string;
  label: string;
  category: ContrastAuditItem['category'];
  fgToken: SemanticTokenKey;
  bgToken: SemanticTokenKey;
  isLargeOrUi: boolean;
  apcaRole: 'body' | 'muted' | 'ui-bold' | 'ui-non-text';
}

const AUDIT_PAIRS: AuditPairSpec[] = [
  { id: 'text-primary-canvas', label: 'Primary Text on Canvas', category: 'Typography', fgToken: 'textPrimary', bgToken: 'bgCanvas', isLargeOrUi: false, apcaRole: 'body' },
  { id: 'text-primary-surface', label: 'Primary Text on Card Surface', category: 'Typography', fgToken: 'textPrimary', bgToken: 'bgSurface', isLargeOrUi: false, apcaRole: 'body' },
  { id: 'text-secondary-surface', label: 'Secondary Text on Card Surface', category: 'Typography', fgToken: 'textSecondary', bgToken: 'bgSurface', isLargeOrUi: false, apcaRole: 'body' },
  { id: 'text-muted-canvas', label: 'Muted Metadata on Canvas', category: 'Typography', fgToken: 'textMuted', bgToken: 'bgCanvas', isLargeOrUi: false, apcaRole: 'muted' },
  { id: 'btn-primary-label', label: 'Primary Button Label on Primary Fill', category: 'Interactive', fgToken: 'onPrimary', bgToken: 'primary', isLargeOrUi: false, apcaRole: 'ui-bold' },
  { id: 'primary-link-surface', label: 'Primary Link / Icon on Card Surface', category: 'Interactive', fgToken: 'primaryText', bgToken: 'bgSurface', isLargeOrUi: false, apcaRole: 'ui-bold' },
  { id: 'primary-text-subtle', label: 'Primary Ink on Primary Subtle Chip', category: 'Interactive', fgToken: 'primaryText', bgToken: 'primarySubtle', isLargeOrUi: false, apcaRole: 'ui-bold' },
  { id: 'btn-secondary-label', label: 'Secondary Button Label on Secondary Fill', category: 'Interactive', fgToken: 'onSecondary', bgToken: 'secondary', isLargeOrUi: false, apcaRole: 'ui-bold' },
  { id: 'secondary-link-surface', label: 'Secondary Text on Card Surface', category: 'Interactive', fgToken: 'secondaryText', bgToken: 'bgSurface', isLargeOrUi: false, apcaRole: 'ui-bold' },
  { id: 'secondary-text-subtle', label: 'Secondary Ink on Secondary Subtle Chip', category: 'Interactive', fgToken: 'secondaryText', bgToken: 'secondarySubtle', isLargeOrUi: false, apcaRole: 'ui-bold' },
  { id: 'accent-on-surface', label: 'Accent Highlight Ink on Card Surface', category: 'Interactive', fgToken: 'accentText', bgToken: 'bgSurface', isLargeOrUi: false, apcaRole: 'ui-bold' },
  { id: 'accent-text-subtle', label: 'Accent Ink on Accent Subtle Chip', category: 'Interactive', fgToken: 'accentText', bgToken: 'accentSubtle', isLargeOrUi: false, apcaRole: 'ui-bold' },
  { id: 'error-text-subtle', label: 'Error Copy on Error Surface', category: 'Semantic Status', fgToken: 'errorText', bgToken: 'errorSubtle', isLargeOrUi: false, apcaRole: 'body' },
  { id: 'error-btn-label', label: 'Destructive Button Label on Error Fill', category: 'Semantic Status', fgToken: 'onError', bgToken: 'error', isLargeOrUi: false, apcaRole: 'ui-bold' },
  { id: 'warning-text-subtle', label: 'Warning Copy on Warning Surface', category: 'Semantic Status', fgToken: 'warningText', bgToken: 'warningSubtle', isLargeOrUi: false, apcaRole: 'body' },
  { id: 'success-text-subtle', label: 'Success Copy on Success Surface', category: 'Semantic Status', fgToken: 'successText', bgToken: 'successSubtle', isLargeOrUi: false, apcaRole: 'body' },
  { id: 'info-text-subtle', label: 'Info Copy on Info Surface', category: 'Semantic Status', fgToken: 'infoText', bgToken: 'infoSubtle', isLargeOrUi: false, apcaRole: 'body' },
  { id: 'focus-ring-surface', label: 'Focus Ring on Card Surface (SC 1.4.11 3:1)', category: 'Borders', fgToken: 'focusRing', bgToken: 'bgSurface', isLargeOrUi: true, apcaRole: 'ui-non-text' },
  { id: 'border-default-surface', label: 'Input Border Default on Surface (SC 1.4.11 3:1)', category: 'Borders', fgToken: 'borderDefault', bgToken: 'bgSurface', isLargeOrUi: true, apcaRole: 'ui-non-text' },
  { id: 'border-strong-canvas', label: 'Strong UI Boundary on Canvas (SC 1.4.11 3:1)', category: 'Borders', fgToken: 'borderStrong', bgToken: 'bgCanvas', isLargeOrUi: true, apcaRole: 'ui-non-text' },
];

const HIGH_CONTRAST_SERIF_RE = /\b(cormorant|fraunces|playfair|bodoni|didot|cinzel|prata|dm serif)\b/i;

function computeApcaRequirement(
  pair: AuditPairSpec,
  typography: TypographySystem,
  mode: PreviewThemeMode,
): { minLc: number; context: string } {
  const basePx = typography.baseSizePx || 16;
  const bodyWeights = typography.weights?.body || [400, 500, 600];
  const minBodyWeight = Math.min(...bodyWeights);
  const isThinBody = minBodyWeight <= 300;
  const isHighContrastSerif = HIGH_CONTRAST_SERIF_RE.test(typography.bodyFont || '');
  const darkHalationBonus = mode === 'dark' && (isThinBody || isHighContrastSerif) ? 5 : 0;

  if (pair.apcaRole === 'ui-non-text') {
    return { minLc: 35, context: 'Non-text UI boundary (Lc ≥ 35)' };
  }
  if (pair.apcaRole === 'body') {
    const base = basePx < 15 ? 78 : 70;
    const minLc = base + (isThinBody ? 10 : 0) + (isHighContrastSerif ? 5 : 0) + darkHalationBonus;
    return {
      minLc,
      context: `${typography.bodyFont} ${basePx}px/W${minBodyWeight} (Lc ≥ ${minLc})`,
    };
  }
  if (pair.apcaRole === 'muted') {
    const minLc = 55 + (isThinBody ? 10 : 0) + (isHighContrastSerif ? 5 : 0) + darkHalationBonus;
    return {
      minLc,
      context: `${typography.bodyFont} 13px/W${minBodyWeight} (Lc ≥ ${minLc})`,
    };
  }
  // ui-bold (buttons, links, chips at W600)
  const minLc = 55 + (isHighContrastSerif ? 5 : 0);
  return {
    minLc,
    context: `UI Control 14px/W600 (Lc ≥ ${minLc})`,
  };
}

export function auditDesignSystem(system: DesignSystemSpec): ContrastAuditSummary {
  const items: ContrastAuditItem[] = [];

  for (const mode of ['light', 'dark'] as PreviewThemeMode[]) {
    const palette = system[mode];
    for (const pair of AUDIT_PAIRS) {
      const fgHex = palette[pair.fgToken];
      const bgHex = palette[pair.bgToken];
      const contrast = evaluateContrast(fgHex, bgHex);
      const req = computeApcaRequirement(pair, system.typography, mode);
      const apcaPass = Math.abs(contrast.apcaLc) >= req.minLc;
      items.push({
        id: `${mode}-${pair.id}`,
        mode,
        label: pair.label,
        category: pair.category,
        fgToken: pair.fgToken,
        bgToken: pair.bgToken,
        fgHex,
        bgHex,
        isLargeOrUi: pair.isLargeOrUi,
        contrast,
        apcaMinLc: req.minLc,
        apcaPass,
        apcaFontContext: req.context,
      });
    }
  }

  const lightItems = items.filter((i) => i.mode === 'light');
  const darkItems = items.filter((i) => i.mode === 'dark');

  const passesAA = (i: ContrastAuditItem) => (i.isLargeOrUi ? i.contrast.aaLarge : i.contrast.aaNormal);
  const passesAAA = (i: ContrastAuditItem) => (i.isLargeOrUi ? i.contrast.aaaLarge : i.contrast.aaaNormal);

  const lightPassAA = lightItems.filter(passesAA).length;
  const darkPassAA = darkItems.filter(passesAA).length;
  const apcaPassCount = items.filter((i) => i.apcaPass).length;

  return {
    items,
    lightPassAA,
    lightTotal: lightItems.length,
    lightPassAAA: lightItems.filter(passesAAA).length,
    darkPassAA,
    darkTotal: darkItems.length,
    darkPassAAA: darkItems.filter(passesAAA).length,
    overallPassAA: lightPassAA + darkPassAA,
    overallTotal: items.length,
    apcaPassCount,
    apcaWarnings: items.length - apcaPassCount,
  };
}

interface SolvedButtonFill {
  fill: string;
  ink: string;
  reasoning: string;
}

/**
 * Perceptual OKLCH button solver: evaluates BOTH crisp white (#FFFFFF) and deep obsidian (#090D16)
 * button ink polarities so warm luminous hues (amber, gold, lime, cyan) don't get muddied into
 * dark brown at 7:1 AAA, while jewel tones (blue, indigo, crimson, emerald) stay rich with white text.
 */
function solveButtonFillAndInk(
  origFillHex: string,
  origInkHex: string,
  surfaceHex: string,
  targetRatio: number,
  mode: PreviewThemeMode,
): SolvedButtonFill {
  const normFill = normalizeHex(origFillHex);
  const normInk = normalizeHex(origInkHex);
  const darkInk = '#090D16';
  const lightInk = '#FFFFFF';
  const origOklch = hexToOklch(normFill);
  const hueDeg = Math.round(origOklch.h);

  // If the existing fill + ink ALREADY passes targetRatio cleanly, keep untouched!
  if (getContrastRatio(normInk, normFill) >= targetRatio) {
    return { fill: normFill, ink: normInk, reasoning: 'Already meets target contrast.' };
  }

  // First check if switching ONLY ink polarity solves it without altering brand fill at all
  const whiteOnOrig = getContrastRatio(lightInk, normFill);
  const darkOnOrig = getContrastRatio(darkInk, normFill);
  if (whiteOnOrig >= targetRatio && darkOnOrig >= targetRatio) {
    const chosenInk = origOklch.l > 0.68 ? darkInk : lightInk;
    return {
      fill: normFill,
      ink: chosenInk,
      reasoning: `Preserved exact brand fill ${normFill} and switched button label ink to ${chosenInk} (${getContrastRatio(chosenInk, normFill).toFixed(2)}:1).`,
    };
  }
  if (whiteOnOrig >= targetRatio) {
    return {
      fill: normFill,
      ink: lightInk,
      reasoning: `Preserved exact brand fill ${normFill} and switched label ink to crisp white ${lightInk} (${whiteOnOrig.toFixed(2)}:1).`,
    };
  }
  if (darkOnOrig >= targetRatio) {
    return {
      fill: normFill,
      ink: darkInk,
      reasoning: `Preserved luminous brand fill ${normFill} and switched label ink to deep obsidian ${darkInk} (${darkOnOrig.toFixed(2)}:1).`,
    };
  }

  // Otherwise solve BOTH polarity candidates in OKLCH and score perceptual fidelity + surface visibility
  const candWhiteFill = ensureContrast(normFill, lightInk, targetRatio, 'darker');
  const candDarkFill = ensureContrast(normFill, darkInk, targetRatio, 'lighter');

  const whiteOklch = hexToOklch(candWhiteFill);
  const darkOklch = hexToOklch(candDarkFill);

  const isLuminousHue = origOklch.h >= 52 && origOklch.h <= 188;
  const whiteSep = getContrastRatio(candWhiteFill, surfaceHex);
  const darkSep = getContrastRatio(candDarkFill, surfaceHex);

  // Perceptual cost: lightness drift + penalty for muddying yellow/amber/lime hues + penalty for blending into card
  let whiteCost = Math.abs(whiteOklch.l - origOklch.l);
  if (isLuminousHue && whiteOklch.l < 0.48) whiteCost += 0.35;
  if (mode === 'dark' && whiteSep < 1.55) whiteCost += 0.25;
  if (getContrastRatio(lightInk, candWhiteFill) < targetRatio) whiteCost += 10;

  let darkCost = Math.abs(darkOklch.l - origOklch.l) + 0.06; // Slight preference for crisp white CTA on deep jewel hues
  if (mode === 'light' && darkSep < 1.45) darkCost += 0.25;
  if (getContrastRatio(darkInk, candDarkFill) < targetRatio) darkCost += 10;

  if (darkCost < whiteCost) {
    return {
      fill: candDarkFill,
      ink: darkInk,
      reasoning: `Shifted OKLCH lightness upward (locking hue ${hueDeg}°) and paired with deep obsidian ink ${darkInk} to prevent muddying the brand color at ${targetRatio >= 7 ? 'AAA' : 'AA'}.`,
    };
  }

  return {
    fill: candWhiteFill,
    ink: lightInk,
    reasoning: `Deepened fill in OKLCH (locking hue ${hueDeg}° at L=${(whiteOklch.l * 100).toFixed(0)}%) to keep crisp white ${lightInk} button copy above ${targetRatio.toFixed(1)}:1.`,
  };
}

/**
 * Ensures text clears targetRatio against a subtle surface. If the subtle surface itself sits in
 * a mid-luminance dead zone where AAA is mathematically impossible, gently recalibrates the subtle
 * surface toward the theme's proper lightness floor/ceiling while preserving hue.
 */
function solveTextOnSubtlePair(
  textHex: string,
  subtleHex: string,
  targetRatio: number,
  mode: PreviewThemeMode,
): { text: string; subtle: string; subtleAdjusted: boolean } {
  const prefer = mode === 'light' ? 'darker' : 'lighter';
  let nextSubtle = normalizeHex(subtleHex);
  let nextText = ensureContrast(textHex, nextSubtle, targetRatio, prefer);

  if (getContrastRatio(nextText, nextSubtle) >= targetRatio) {
    return { text: nextText, subtle: nextSubtle, subtleAdjusted: false };
  }

  // Subtle background is too mid-luminance for targetRatio -> gently move it toward clean tint/deep well
  const sOklch = hexToOklch(nextSubtle);
  nextSubtle = oklchToHex({
    l: mode === 'light' ? 0.968 : 0.205,
    c: Math.min(sOklch.c, mode === 'light' ? 0.028 : 0.048),
    h: sOklch.h,
  });
  nextText = ensureContrast(textHex, nextSubtle, targetRatio, prefer);
  return { text: nextText, subtle: nextSubtle, subtleAdjusted: true };
}

/**
 * Ensures foreground clears targetRatio against BOTH primary backgrounds (e.g. bgSurface AND bgCanvas).
 */
function ensureContrastAgainstBoth(
  fgHex: string,
  bgA: string,
  bgB: string,
  targetRatio: number,
  prefer: 'lighter' | 'darker',
): string {
  const stepA = ensureContrast(fgHex, bgA, targetRatio, prefer);
  if (getContrastRatio(stepA, bgB) >= targetRatio) {
    return stepA;
  }
  const stepB = ensureContrast(stepA, bgB, targetRatio, prefer);
  if (getContrastRatio(stepB, bgA) >= targetRatio) {
    return stepB;
  }
  // Pick the direction that satisfies the harder background
  const alt = ensureContrast(fgHex, bgB, targetRatio, prefer);
  return Math.min(getContrastRatio(stepB, bgA), getContrastRatio(stepB, bgB)) >=
    Math.min(getContrastRatio(alt, bgA), getContrastRatio(alt, bgB))
    ? stepB
    : alt;
}

export function optimizeSystemContrastWithReport(
  system: DesignSystemSpec,
  targetLevel: 'AA' | 'AAA' = 'AA',
): { system: DesignSystemSpec; report: ContrastOptimizationReport } {
  const beforeAudit = auditDesignSystem(system);
  const minNormal = targetLevel === 'AAA' ? 7.05 : 4.55;
  const minUi = targetLevel === 'AAA' ? 4.55 : 3.05;
  const changes: ContrastChangeRecord[] = [];

  const recordChange = (
    mode: PreviewThemeMode,
    token: SemanticTokenKey,
    roleLabel: string,
    beforeHex: string,
    afterHex: string,
    bgForRatio: string,
    targetRatio: number,
    reasoning: string,
  ) => {
    const normBefore = normalizeHex(beforeHex);
    const normAfter = normalizeHex(afterHex);
    if (normBefore === normAfter) return;
    changes.push({
      mode,
      token,
      roleLabel,
      beforeHex: normBefore,
      afterHex: normAfter,
      beforeRatio: getContrastRatio(normBefore, bgForRatio),
      afterRatio: getContrastRatio(normAfter, bgForRatio),
      targetRatio,
      reasoning,
    });
  };

  const fixMode = (palette: ModePalette, mode: PreviewThemeMode): ModePalette => {
    const next: ModePalette = { ...palette };
    const prefer = mode === 'light' ? 'darker' : 'lighter';
    const modeLabel = mode === 'light' ? 'Light' : 'Dark';

    // Guard against adversarial mid-gray canvas/surface edits where AAA text is mathematically impossible
    const surfaceLum = getRelativeLuminance(next.bgSurface);
    const canvasLum = getRelativeLuminance(next.bgCanvas);
    if (mode === 'light') {
      if (surfaceLum < 0.72) {
        const s = hexToOklch(next.bgSurface);
        const rescued = oklchToHex({ l: 0.995, c: Math.min(s.c, 0.004), h: s.h });
        recordChange(mode, 'bgSurface', 'Card Surface', next.bgSurface, rescued, next.textPrimary, minNormal,
          'Light-mode card surface was too dark to support accessible foreground typography; restored crisp alabaster luminance.');
        next.bgSurface = rescued;
      }
      if (canvasLum < 0.68) {
        const c = hexToOklch(next.bgCanvas);
        const rescued = oklchToHex({ l: 0.978, c: Math.min(c.c, 0.008), h: c.h });
        recordChange(mode, 'bgCanvas', 'Canvas Background', next.bgCanvas, rescued, next.textPrimary, minNormal,
          'Light-mode canvas was too mid-tone for clean text hierarchy; restored airy neutral lightness.');
        next.bgCanvas = rescued;
      }
    } else {
      const cOk = hexToOklch(next.bgCanvas);
      const sOk = hexToOklch(next.bgSurface);
      const darkNeedsLadderFix =
        surfaceLum > 0.1 ||
        canvasLum > 0.08 ||
        cOk.l < 0.155 ||
        cOk.c > 0.015 ||
        sOk.c > 0.015 ||
        sOk.l <= cOk.l + 0.025;

      if (darkNeedsLadderFix) {
        const calibrated = calibrateDarkBackgroundLadder(
          next,
          next.primary,
          system.neutralTemperature || 'auto',
        );
        if (calibrated.bgCanvas !== next.bgCanvas) {
          recordChange(mode, 'bgCanvas', 'Canvas Background', next.bgCanvas, calibrated.bgCanvas, next.textPrimary, minNormal,
            'Dark canvas was crushed near pure black, inverted, or over-saturated; calibrated to architectural obsidian (OKLCH L=17.2%, low chroma).');
        }
        if (calibrated.bgSurface !== next.bgSurface) {
          recordChange(mode, 'bgSurface', 'Card Surface', next.bgSurface, calibrated.bgSurface, next.textPrimary, minNormal,
            'Recalibrated dark card surface to sit +6% OKLCH lightness above canvas so cards elevate cleanly without glare.');
        }
        next.bgCanvas = calibrated.bgCanvas;
        next.bgSubtle = calibrated.bgSubtle;
        next.bgSurface = calibrated.bgSurface;
        next.bgElevated = calibrated.bgElevated;
        next.bgMuted = calibrated.bgMuted;
        next.borderSubtle = calibrated.borderSubtle;
        next.borderDefault = calibrated.borderDefault;
        next.borderStrong = calibrated.borderStrong;
      }
    }

    // 1. Typography Ink Ladder (guaranteed against BOTH bgSurface and bgCanvas)
    const nextTextPrimary = ensureContrastAgainstBoth(
      next.textPrimary,
      next.bgSurface,
      next.bgCanvas,
      Math.max(minNormal, 10.5),
      prefer,
    );
    recordChange(mode, 'textPrimary', 'Primary Text Ink', next.textPrimary, nextTextPrimary, next.bgSurface, Math.max(minNormal, 10.5),
      `Calibrated ${modeLabel} headline/body ink in OKLCH to clear >= 10.5:1 across both canvas and card surfaces.`);
    next.textPrimary = nextTextPrimary;

    const nextTextSecondary = ensureContrastAgainstBoth(
      next.textSecondary,
      next.bgSurface,
      next.bgCanvas,
      minNormal,
      prefer,
    );
    recordChange(mode, 'textSecondary', 'Secondary Text Ink', next.textSecondary, nextTextSecondary, next.bgSurface, minNormal,
      `Adjusted secondary ink lightness in OKLCH while preserving neutral hue to exceed ${minNormal.toFixed(1)}:1.`);
    next.textSecondary = nextTextSecondary;

    const nextTextMuted = ensureContrastAgainstBoth(
      next.textMuted,
      next.bgCanvas,
      next.bgSurface,
      minNormal,
      prefer,
    );
    recordChange(mode, 'textMuted', 'Muted Metadata Ink', next.textMuted, nextTextMuted, next.bgCanvas, minNormal,
      `Elevated muted metadata legibility in OKLCH so captions and helper text pass ${targetLevel} on both canvas and cards.`);
    next.textMuted = nextTextMuted;

    // 2. Solid Brand Buttons & Decoupled Link/Icon Inks
    const solvedPrimary = solveButtonFillAndInk(next.primary, next.onPrimary, next.bgSurface, minNormal, mode);
    if (solvedPrimary.fill !== normalizeHex(next.primary)) {
      recordChange(mode, 'primary', 'Primary Button Fill', next.primary, solvedPrimary.fill, solvedPrimary.ink, minNormal, solvedPrimary.reasoning);
      next.primary = solvedPrimary.fill;
      const po = hexToOklch(next.primary);
      next.primaryHover = oklchToHex({
        l: mode === 'light' ? Math.max(0.18, po.l - 0.06) : Math.min(0.84, po.l + 0.055),
        c: po.c,
        h: po.h,
      });
      next.primaryActive = oklchToHex({
        l: mode === 'light' ? Math.max(0.14, po.l - 0.1) : Math.max(0.28, po.l - 0.05),
        c: po.c,
        h: po.h,
      });
    }
    if (solvedPrimary.ink !== normalizeHex(next.onPrimary)) {
      recordChange(mode, 'onPrimary', 'On Primary Label', next.onPrimary, solvedPrimary.ink, next.primary, minNormal, solvedPrimary.reasoning);
      next.onPrimary = solvedPrimary.ink;
    }

    const solvedPrimarySubtle = solveTextOnSubtlePair(next.primaryText, next.primarySubtle, minNormal, mode);
    if (solvedPrimarySubtle.subtleAdjusted) {
      recordChange(mode, 'primarySubtle', 'Primary Subtle Surface', next.primarySubtle, solvedPrimarySubtle.subtle, solvedPrimarySubtle.text, minNormal,
        `Refined primary subtle surface lightness so primary chips pass ${targetLevel}.`);
      next.primarySubtle = solvedPrimarySubtle.subtle;
    }
    const nextPrimaryText = ensureContrastAgainstBoth(
      solvedPrimarySubtle.text,
      next.bgSurface,
      next.primarySubtle,
      minNormal,
      prefer,
    );
    recordChange(mode, 'primaryText', 'Primary Link / Icon Ink', next.primaryText, nextPrimaryText, next.bgSurface, minNormal,
      `Tuned decoupled link/icon token in OKLCH (hue ${Math.round(hexToOklch(next.primaryText).h)}°) to clear ${minNormal.toFixed(1)}:1 on ${modeLabel} cards and chips.`);
    next.primaryText = nextPrimaryText;

    const solvedSecondary = solveButtonFillAndInk(next.secondary, next.onSecondary, next.bgSurface, minNormal, mode);
    if (solvedSecondary.fill !== normalizeHex(next.secondary)) {
      recordChange(mode, 'secondary', 'Secondary Button Fill', next.secondary, solvedSecondary.fill, solvedSecondary.ink, minNormal, solvedSecondary.reasoning);
      next.secondary = solvedSecondary.fill;
      const so = hexToOklch(next.secondary);
      next.secondaryHover = oklchToHex({
        l: mode === 'light' ? Math.max(0.18, so.l - 0.06) : Math.min(0.84, so.l + 0.055),
        c: so.c,
        h: so.h,
      });
      next.secondaryActive = oklchToHex({
        l: mode === 'light' ? Math.max(0.14, so.l - 0.1) : Math.max(0.28, so.l - 0.05),
        c: so.c,
        h: so.h,
      });
    }
    if (solvedSecondary.ink !== normalizeHex(next.onSecondary)) {
      recordChange(mode, 'onSecondary', 'On Secondary Label', next.onSecondary, solvedSecondary.ink, next.secondary, minNormal, solvedSecondary.reasoning);
      next.onSecondary = solvedSecondary.ink;
    }

    const solvedSecondarySubtle = solveTextOnSubtlePair(next.secondaryText, next.secondarySubtle, minNormal, mode);
    if (solvedSecondarySubtle.subtleAdjusted) {
      recordChange(mode, 'secondarySubtle', 'Secondary Subtle Surface', next.secondarySubtle, solvedSecondarySubtle.subtle, solvedSecondarySubtle.text, minNormal,
        `Refined secondary subtle surface lightness so secondary chips pass ${targetLevel}.`);
      next.secondarySubtle = solvedSecondarySubtle.subtle;
    }
    const nextSecondaryText = ensureContrastAgainstBoth(
      solvedSecondarySubtle.text,
      next.bgSurface,
      next.secondarySubtle,
      minNormal,
      prefer,
    );
    recordChange(mode, 'secondaryText', 'Secondary Link Ink', next.secondaryText, nextSecondaryText, next.bgSurface, minNormal,
      `Tuned secondary text token in OKLCH to meet ${targetLevel} (${minNormal.toFixed(1)}:1) across cards and subtle chips.`);
    next.secondaryText = nextSecondaryText;

    const solvedAccent = solveButtonFillAndInk(next.accent, next.onAccent, next.bgSurface, minNormal, mode);
    if (solvedAccent.fill !== normalizeHex(next.accent)) {
      recordChange(mode, 'accent', 'Accent Highlight Fill', next.accent, solvedAccent.fill, solvedAccent.ink, minNormal, solvedAccent.reasoning);
      next.accent = solvedAccent.fill;
      const ao = hexToOklch(next.accent);
      next.accentHover = oklchToHex({
        l: mode === 'light' ? Math.max(0.18, ao.l - 0.06) : Math.min(0.84, ao.l + 0.055),
        c: ao.c,
        h: ao.h,
      });
      next.accentActive = oklchToHex({
        l: mode === 'light' ? Math.max(0.14, ao.l - 0.1) : Math.max(0.28, ao.l - 0.05),
        c: ao.c,
        h: ao.h,
      });
    }
    if (solvedAccent.ink !== normalizeHex(next.onAccent)) {
      recordChange(mode, 'onAccent', 'On Accent Label', next.onAccent, solvedAccent.ink, next.accent, minNormal, solvedAccent.reasoning);
      next.onAccent = solvedAccent.ink;
    }

    const solvedAccentSubtle = solveTextOnSubtlePair(next.accentText, next.accentSubtle, minNormal, mode);
    if (solvedAccentSubtle.subtleAdjusted) {
      recordChange(mode, 'accentSubtle', 'Accent Subtle Surface', next.accentSubtle, solvedAccentSubtle.subtle, solvedAccentSubtle.text, minNormal,
        `Refined accent subtle surface lightness so accent badges pass ${targetLevel}.`);
      next.accentSubtle = solvedAccentSubtle.subtle;
    }
    const nextAccentText = ensureContrastAgainstBoth(
      solvedAccentSubtle.text,
      next.bgSurface,
      next.accentSubtle,
      minNormal,
      prefer,
    );
    recordChange(mode, 'accentText', 'Accent Highlight Ink', next.accentText, nextAccentText, next.bgSurface, minNormal,
      `Adjusted accent ink lightness in OKLCH so metric highlights clear ${targetLevel} across cards and accent chips.`);
    next.accentText = nextAccentText;

    // 3. Semantic Status Buttons & Alert Pairs (with mid-luminance subtle surface rescue!)
    const solvedError = solveButtonFillAndInk(next.error, next.onError, next.bgSurface, minNormal, mode);
    if (solvedError.fill !== normalizeHex(next.error)) {
      recordChange(mode, 'error', 'Destructive Error Fill', next.error, solvedError.fill, solvedError.ink, minNormal, solvedError.reasoning);
      next.error = solvedError.fill;
    }
    if (solvedError.ink !== normalizeHex(next.onError)) {
      recordChange(mode, 'onError', 'On Error Label', next.onError, solvedError.ink, next.error, minNormal, solvedError.reasoning);
      next.onError = solvedError.ink;
    }

    const solvedSuccess = solveButtonFillAndInk(next.success, next.onSuccess, next.bgSurface, minNormal, mode);
    next.success = solvedSuccess.fill;
    next.onSuccess = solvedSuccess.ink;

    const solvedWarning = solveButtonFillAndInk(next.warning, next.onWarning, next.bgSurface, minNormal, mode);
    next.warning = solvedWarning.fill;
    next.onWarning = solvedWarning.ink;

    const solvedInfo = solveButtonFillAndInk(next.info, next.onInfo, next.bgSurface, minNormal, mode);
    next.info = solvedInfo.fill;
    next.onInfo = solvedInfo.ink;

    const semanticPairs: Array<{
      label: string;
      textKey: 'errorText' | 'warningText' | 'successText' | 'infoText';
      subtleKey: 'errorSubtle' | 'warningSubtle' | 'successSubtle' | 'infoSubtle';
    }> = [
      { label: 'Error Alert', textKey: 'errorText', subtleKey: 'errorSubtle' },
      { label: 'Warning Alert', textKey: 'warningText', subtleKey: 'warningSubtle' },
      { label: 'Success Alert', textKey: 'successText', subtleKey: 'successSubtle' },
      { label: 'Info Alert', textKey: 'infoText', subtleKey: 'infoSubtle' },
    ];

    for (const sp of semanticPairs) {
      const solved = solveTextOnSubtlePair(next[sp.textKey], next[sp.subtleKey], minNormal, mode);
      if (solved.subtleAdjusted) {
        recordChange(mode, sp.subtleKey, `${sp.label} Surface`, next[sp.subtleKey], solved.subtle, solved.text, minNormal,
          `Subtle surface sat in a mid-luminance zone where ${targetLevel} was unreachable; gently refined background lightness while locking hue.`);
        next[sp.subtleKey] = solved.subtle;
      }
      recordChange(mode, sp.textKey, `${sp.label} Text`, next[sp.textKey], solved.text, next[sp.subtleKey], minNormal,
        `Refined ${sp.label.toLowerCase()} ink in OKLCH to clear ${minNormal.toFixed(1)}:1 against its subtle container.`);
      next[sp.textKey] = solved.text;
    }

    // 4. Focus Ring & Interactive UI Boundaries (WCAG 2.1 SC 1.4.11: 3:1 AA UI / 4.5:1 AAA UI)
    const nextFocusRing = ensureContrast(next.focusRing, next.bgSurface, minUi, prefer);
    recordChange(mode, 'focusRing', 'Keyboard Focus Ring', next.focusRing, nextFocusRing, next.bgSurface, minUi,
      `Calibrated focus ring outline in OKLCH to exceed ${minUi.toFixed(1)}:1 non-text UI contrast on ${modeLabel} cards.`);
    next.focusRing = nextFocusRing;

    const nextBorderDefault = ensureContrast(next.borderDefault, next.bgSurface, minUi, prefer);
    recordChange(mode, 'borderDefault', 'Input Border Default (SC 1.4.11)', next.borderDefault, nextBorderDefault, next.bgSurface, minUi,
      `Calibrated form input border in OKLCH to exceed ${minUi.toFixed(1)}:1 WCAG 1.4.11 non-text UI contrast on ${modeLabel} cards.`);
    next.borderDefault = nextBorderDefault;

    const nextBorderStrong = ensureContrast(next.borderStrong, next.bgCanvas, minUi, prefer);
    recordChange(mode, 'borderStrong', 'Strong UI Border (SC 1.4.11)', next.borderStrong, nextBorderStrong, next.bgCanvas, minUi,
      `Calibrated strong UI boundary in OKLCH to exceed ${minUi.toFixed(1)}:1 non-text contrast against ${modeLabel} canvas.`);
    next.borderStrong = nextBorderStrong;

    return next;
  };

  const light = fixMode(system.light, 'light');
  const dark = fixMode(system.dark, 'dark');
  const {
    gradients,
    gradientPresets,
    selectedGradientId,
    selectedBrandGradientId,
    selectedHeroGradientId,
    shadows,
  } = buildGradientsAndShadows(
    light,
    dark,
    system.selectedBrandGradientId || system.selectedGradientId || 'silk-brand',
    system.selectedHeroGradientId || 'aurora-mesh',
  );

  const nextSystem: DesignSystemSpec = {
    ...system,
    light,
    dark,
    scales: {
      ...system.scales,
      primary:
        light.primary !== system.light.primary
          ? generateTonalScale(light.primary, false)
          : system.scales.primary,
      secondary:
        light.secondary !== system.light.secondary
          ? generateTonalScale(light.secondary, false)
          : system.scales.secondary,
      accent:
        light.accent !== system.light.accent
          ? generateTonalScale(light.accent, false)
          : system.scales.accent,
    },
    gradients,
    gradientPresets,
    selectedGradientId,
    selectedBrandGradientId,
    selectedHeroGradientId,
    shadows,
    dataViz: buildDataVizPalette(light, dark),
    alphaScales: buildAlphaScales(light, dark),
  };

  const afterAudit = auditDesignSystem(nextSystem);

  return {
    system: nextSystem,
    report: {
      targetLevel,
      beforePassAA: beforeAudit.overallPassAA,
      afterPassAA: afterAudit.overallPassAA,
      beforePassAAA: beforeAudit.lightPassAAA + beforeAudit.darkPassAAA,
      afterPassAAA: afterAudit.lightPassAAA + afterAudit.darkPassAAA,
      totalPairs: afterAudit.overallTotal,
      alreadyCompliant: changes.length === 0,
      changes,
    },
  };
}

export function autoFixSystemContrast(
  system: DesignSystemSpec,
  targetLevel: 'AA' | 'AAA' = 'AA',
): DesignSystemSpec {
  return optimizeSystemContrastWithReport(system, targetLevel).system;
}

/**
 * Surgically fixes a single audited contrast pair to either AA or AAA without altering unrelated tokens.
 */
export function fixSingleAuditPair(
  system: DesignSystemSpec,
  item: ContrastAuditItem,
  targetLevel: 'AA' | 'AAA' = 'AA',
): { system: DesignSystemSpec; report: ContrastOptimizationReport } {
  const beforeAudit = auditDesignSystem(system);
  const targetRatio = item.isLargeOrUi
    ? targetLevel === 'AAA'
      ? 4.55
      : 3.05
    : targetLevel === 'AAA'
      ? 7.05
      : 4.55;

  const mode = item.mode;
  const prefer = mode === 'light' ? 'darker' : 'lighter';
  const nextPalette: ModePalette = { ...system[mode] };
  const changes: ContrastChangeRecord[] = [];

  const isButtonPair =
    (item.fgToken === 'onPrimary' && item.bgToken === 'primary') ||
    (item.fgToken === 'onSecondary' && item.bgToken === 'secondary') ||
    (item.fgToken === 'onAccent' && item.bgToken === 'accent') ||
    (item.fgToken === 'onError' && item.bgToken === 'error');

  if (isButtonPair) {
    const solved = solveButtonFillAndInk(
      nextPalette[item.bgToken],
      nextPalette[item.fgToken],
      nextPalette.bgSurface,
      targetRatio,
      mode,
    );
    if (solved.fill !== normalizeHex(nextPalette[item.bgToken])) {
      changes.push({
        mode,
        token: item.bgToken,
        roleLabel: item.label,
        beforeHex: normalizeHex(nextPalette[item.bgToken]),
        afterHex: solved.fill,
        beforeRatio: item.contrast.ratio,
        afterRatio: getContrastRatio(solved.ink, solved.fill),
        targetRatio,
        reasoning: solved.reasoning,
      });
      nextPalette[item.bgToken] = solved.fill;
      const fo = hexToOklch(solved.fill);
      const hoverHex = oklchToHex({
        l: mode === 'light' ? Math.max(0.18, fo.l - 0.06) : Math.min(0.84, fo.l + 0.055),
        c: fo.c,
        h: fo.h,
      });
      const activeHex = oklchToHex({
        l: mode === 'light' ? Math.max(0.14, fo.l - 0.1) : Math.max(0.28, fo.l - 0.05),
        c: fo.c,
        h: fo.h,
      });
      if (item.bgToken === 'primary') {
        nextPalette.primaryHover = hoverHex;
        nextPalette.primaryActive = activeHex;
      } else if (item.bgToken === 'secondary') {
        nextPalette.secondaryHover = hoverHex;
        nextPalette.secondaryActive = activeHex;
      } else if (item.bgToken === 'accent') {
        nextPalette.accentHover = hoverHex;
        nextPalette.accentActive = activeHex;
      }
    }
    if (solved.ink !== normalizeHex(nextPalette[item.fgToken])) {
      changes.push({
        mode,
        token: item.fgToken,
        roleLabel: `${item.label} Ink`,
        beforeHex: normalizeHex(nextPalette[item.fgToken]),
        afterHex: solved.ink,
        beforeRatio: item.contrast.ratio,
        afterRatio: getContrastRatio(solved.ink, nextPalette[item.bgToken]),
        targetRatio,
        reasoning: solved.reasoning,
      });
      nextPalette[item.fgToken] = solved.ink;
    }
  } else if (
    item.bgToken === 'primarySubtle' ||
    item.bgToken === 'secondarySubtle' ||
    item.bgToken === 'accentSubtle' ||
    item.bgToken === 'errorSubtle' ||
    item.bgToken === 'warningSubtle' ||
    item.bgToken === 'successSubtle' ||
    item.bgToken === 'infoSubtle'
  ) {
    const solved = solveTextOnSubtlePair(
      nextPalette[item.fgToken],
      nextPalette[item.bgToken],
      targetRatio,
      mode,
    );
    if (solved.subtleAdjusted) {
      changes.push({
        mode,
        token: item.bgToken,
        roleLabel: `${item.label} Surface`,
        beforeHex: normalizeHex(nextPalette[item.bgToken]),
        afterHex: solved.subtle,
        beforeRatio: item.contrast.ratio,
        afterRatio: getContrastRatio(solved.text, solved.subtle),
        targetRatio,
        reasoning: 'Gently moved subtle container background out of mid-luminance zone so text clears target contrast.',
      });
      nextPalette[item.bgToken] = solved.subtle;
    }
    if (solved.text !== normalizeHex(nextPalette[item.fgToken])) {
      changes.push({
        mode,
        token: item.fgToken,
        roleLabel: item.label,
        beforeHex: normalizeHex(nextPalette[item.fgToken]),
        afterHex: solved.text,
        beforeRatio: item.contrast.ratio,
        afterRatio: getContrastRatio(solved.text, nextPalette[item.bgToken]),
        targetRatio,
        reasoning: `Adjusted foreground in OKLCH (hue locked) to reach ${getContrastRatio(solved.text, nextPalette[item.bgToken]).toFixed(2)}:1.`,
      });
      nextPalette[item.fgToken] = solved.text;
    }
  } else {
    const fixedFg = ensureContrast(nextPalette[item.fgToken], nextPalette[item.bgToken], targetRatio, prefer);
    if (fixedFg !== normalizeHex(nextPalette[item.fgToken])) {
      changes.push({
        mode,
        token: item.fgToken,
        roleLabel: item.label,
        beforeHex: normalizeHex(nextPalette[item.fgToken]),
        afterHex: fixedFg,
        beforeRatio: item.contrast.ratio,
        afterRatio: getContrastRatio(fixedFg, nextPalette[item.bgToken]),
        targetRatio,
        reasoning: `Adjusted OKLCH lightness while locking hue to clear ${targetRatio.toFixed(1)}:1.`,
      });
      nextPalette[item.fgToken] = fixedFg;
    }
  }

  const light = mode === 'light' ? nextPalette : system.light;
  const dark = mode === 'dark' ? nextPalette : system.dark;
  const {
    gradients,
    gradientPresets,
    selectedGradientId,
    selectedBrandGradientId,
    selectedHeroGradientId,
    shadows,
  } = buildGradientsAndShadows(
    light,
    dark,
    system.selectedBrandGradientId || system.selectedGradientId || 'silk-brand',
    system.selectedHeroGradientId || 'aurora-mesh',
  );
  const nextSystem: DesignSystemSpec = {
    ...system,
    light,
    dark,
    scales: {
      ...system.scales,
      primary:
        light.primary !== system.light.primary
          ? generateTonalScale(light.primary, false)
          : system.scales.primary,
      secondary:
        light.secondary !== system.light.secondary
          ? generateTonalScale(light.secondary, false)
          : system.scales.secondary,
      accent:
        light.accent !== system.light.accent
          ? generateTonalScale(light.accent, false)
          : system.scales.accent,
    },
    gradients,
    gradientPresets,
    selectedGradientId,
    selectedBrandGradientId,
    selectedHeroGradientId,
    shadows,
    dataViz: buildDataVizPalette(light, dark),
    alphaScales: buildAlphaScales(light, dark),
  };
  const afterAudit = auditDesignSystem(nextSystem);

  return {
    system: nextSystem,
    report: {
      targetLevel,
      beforePassAA: beforeAudit.overallPassAA,
      afterPassAA: afterAudit.overallPassAA,
      beforePassAAA: beforeAudit.lightPassAAA + beforeAudit.darkPassAAA,
      afterPassAAA: afterAudit.lightPassAAA + afterAudit.darkPassAAA,
      totalPairs: afterAudit.overallTotal,
      alreadyCompliant: changes.length === 0,
      changes,
    },
  };
}

export function computeTypeScale(typography: TypographySystem): TypeScaleStep[] {
  const base = typography.baseSizePx || 16;
  const r = typography.scaleRatio || 1.25;

  const roundRem = (px: number) => Number((px / 16).toFixed(3));
  const roundPx = (px: number) => Math.round(px * 10) / 10;

  const defs: Array<{
    token: string;
    label: string;
    usage: string;
    fontRole: 'display' | 'body' | 'mono';
    power: number;
    lineHeight: number;
    letterSpacing: string;
    fontWeight: number;
    maxMeasure: string;
  }> = [
    { token: 'display-xl', label: 'Display XL', usage: 'Hero headlines & splash screens', fontRole: 'display', power: 4, lineHeight: 1.08, letterSpacing: '-0.03em', fontWeight: 700, maxMeasure: '18ch' },
    { token: 'display-lg', label: 'Display LG', usage: 'Page titles & primary banners', fontRole: 'display', power: 3, lineHeight: 1.14, letterSpacing: '-0.025em', fontWeight: 700, maxMeasure: '24ch' },
    { token: 'h1', label: 'Heading 1', usage: 'Major section headings', fontRole: 'display', power: 2.25, lineHeight: 1.2, letterSpacing: '-0.02em', fontWeight: 700, maxMeasure: '32ch' },
    { token: 'h2', label: 'Heading 2', usage: 'Card & module titles', fontRole: 'display', power: 1.5, lineHeight: 1.28, letterSpacing: '-0.015em', fontWeight: 600, maxMeasure: '40ch' },
    { token: 'h3', label: 'Heading 3', usage: 'Subsection headers & modals', fontRole: 'display', power: 1, lineHeight: 1.35, letterSpacing: '-0.01em', fontWeight: 600, maxMeasure: '48ch' },
    { token: 'body-lg', label: 'Body Large', usage: 'Lead paragraphs & key summaries', fontRole: 'body', power: 0.5, lineHeight: 1.55, letterSpacing: '0em', fontWeight: 400, maxMeasure: '65ch' },
    { token: 'body', label: 'Body Default', usage: 'Primary prose, forms, and UI copy', fontRole: 'body', power: 0, lineHeight: 1.6, letterSpacing: '0em', fontWeight: 400, maxMeasure: '70ch' },
    { token: 'body-sm', label: 'Body Small', usage: 'Secondary descriptions & table cells', fontRole: 'body', power: -0.6, lineHeight: 1.5, letterSpacing: '0.005em', fontWeight: 400, maxMeasure: '60ch' },
    { token: 'caption', label: 'Caption / Meta', usage: 'Timestamps, helper text, and footnotes', fontRole: 'body', power: -1.1, lineHeight: 1.4, letterSpacing: '0.01em', fontWeight: 500, maxMeasure: '50ch' },
    { token: 'code', label: 'Mono / Tabular', usage: 'Hex tokens, metrics, financial figures', fontRole: 'mono', power: -0.5, lineHeight: 1.45, letterSpacing: '0em', fontWeight: 500, maxMeasure: '60ch' },
  ];

  return defs.map((d) => {
    const rawPx = base * Math.pow(r, d.power);
    const clampedPx = Math.max(12, Math.min(68, rawPx));
    return {
      token: d.token,
      label: d.label,
      usage: d.usage,
      fontRole: d.fontRole,
      sizePx: roundPx(clampedPx),
      sizeRem: roundRem(clampedPx),
      lineHeight: d.lineHeight,
      letterSpacing: d.letterSpacing,
      fontWeight: d.fontWeight,
      maxMeasure: d.maxMeasure,
    };
  });
}

export function formatCssVarName(token: SemanticTokenKey): string {
  return `--color-${token.replace(/([A-Z])/g, '-$1').toLowerCase()}`;
}
