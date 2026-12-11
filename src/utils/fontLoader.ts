import type { TypographySystem } from '../types/designSystem';

const loadedFonts = new Set<string>(['Plus Jakarta Sans', 'DM Sans', 'JetBrains Mono']);

const SYSTEM_GENERIC_FONTS = new Set<string>([
  'system-ui',
  'sans-serif',
  'serif',
  'monospace',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'cursive',
  'fantasy',
  'arial',
  'helvetica',
  'helvetica neue',
  'georgia',
  'times new roman',
  'courier new',
  'verdana',
  'tahoma',
  'trebuchet ms',
  'consolas',
  'menlo',
  'monaco',
  'sf mono',
  'sf pro',
  'sf pro display',
  'sf pro text',
  'segoe ui',
  'cambria',
  'calibri',
  'palatino',
  'inherit',
]);

const SAFE_FONT_NAME_RE = /^[a-zA-Z0-9\s-]{2,60}$/;

export function sanitizeFontFamilyName(raw: string): string {
  const cleaned = (raw || '').replace(/\s+/g, ' ').trim();
  if (!SAFE_FONT_NAME_RE.test(cleaned)) return '';
  return cleaned;
}

export function sanitizeScriptFallbacks(fallbacks?: string[]): string[] {
  if (!Array.isArray(fallbacks)) return [];
  const unique = new Set<string>();
  for (const item of fallbacks) {
    const clean = sanitizeFontFamilyName(item);
    if (clean) unique.add(clean);
  }
  return Array.from(unique);
}

export function buildGoogleFontsHref(
  typography: Pick<TypographySystem, 'displayFont' | 'bodyFont' | 'monoFont' | 'scriptFallbacks' | 'weights'>,
): string {
  const roleWeights: Array<{ font: string; weights: number[] }> = [
    {
      font: typography.displayFont,
      weights: typography.weights?.display?.length ? typography.weights.display : [400, 500, 600, 700],
    },
    {
      font: typography.bodyFont,
      weights: typography.weights?.body?.length ? typography.weights.body : [400, 500, 600, 700],
    },
    {
      font: typography.monoFont,
      weights: typography.weights?.mono?.length ? typography.weights.mono : [400, 500, 600],
    },
  ];

  for (const scriptFont of sanitizeScriptFallbacks(typography.scriptFallbacks)) {
    roleWeights.push({ font: scriptFont, weights: [400, 500, 600, 700] });
  }

  const familyWeightMap = new Map<string, Set<number>>();
  for (const entry of roleWeights) {
    const clean = sanitizeFontFamilyName(entry.font);
    if (!clean || SYSTEM_GENERIC_FONTS.has(clean.toLowerCase())) continue;
    const set = familyWeightMap.get(clean) ?? new Set<number>();
    for (const w of entry.weights) {
      const clamped = Math.max(100, Math.min(900, Math.round(w / 100) * 100));
      set.add(clamped);
    }
    familyWeightMap.set(clean, set);
  }

  if (familyWeightMap.size === 0) return '';

  const families = Array.from(familyWeightMap.entries())
    .map(([name, wSet]) => {
      const weights = Array.from(wSet)
        .sort((a, b) => a - b)
        .join(';');
      return `family=${encodeURIComponent(name).replace(/%20/g, '+')}:wght@${weights}`;
    })
    .join('&');

  return `https://fonts.googleapis.com/css2?${families}&display=swap`;
}

export function ensureGoogleFontsLoaded(fonts: string[]): void {
  if (typeof document === 'undefined') return;

  const missing = fonts
    .map((f) => sanitizeFontFamilyName(f))
    .filter(
      (f) =>
        f.length >= 2 &&
        !SYSTEM_GENERIC_FONTS.has(f.toLowerCase()) &&
        !loadedFonts.has(f),
    );

  if (missing.length === 0) return;

  const uniqueMissing = Array.from(new Set(missing));
  for (const font of uniqueMissing) {
    loadedFonts.add(font);
  }

  const families = uniqueMissing
    .map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;500;600;700`)
    .join('&');

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?${families}&display=swap`;
  document.head.appendChild(link);
}

