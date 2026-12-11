import type {
  BrandMood,
  ChromaSpecLockfile,
  ContrastAuditSummary,
  DesignSystemQaReport,
  DesignSystemSpec,
  ModePalette,
  NeutralTemperature,
  PlatformTarget,
  PreviewThemeMode,
  SemanticTokenKey,
} from '../types/designSystem';
import {
  auditDesignSystem,
  buildAlphaScales,
  buildDataVizPalette,
  buildDefaultReasoning,
  buildDesignSystemFromSeeds,
  buildFoundationTokens,
  buildGradientsAndShadows,
  buildPaletteGradientPresets,
  deriveNeutralTint,
  formatCssVarName,
  generateTonalScale,
  hexToOklch,
  isValidHex,
  normalizeHex,
  oklchToHex,
  pickReadableOnColor,
} from './colorEngine';
import { ORDERED_SEMANTIC_KEYS } from './codeGenerators';
import { polishSystemWithQaEngine, runColorTheoryQa } from './colorQaEngine';
import { sanitizeFontFamilyName, sanitizeScriptFallbacks } from './fontLoader';

export const CHROMASPEC_LOCKFILE_SCHEMA =
  'https://chromaspec.dev/schemas/lockfile-v1.3.json';
export const CHROMASPEC_LOCKFILE_VERSION = '1.3.0' as const;

export interface ParsedLockfileResult {
  system: DesignSystemSpec;
  migratedFromVersion: string;
  backfilledTokens: string[];
}

export type BrownfieldSourceFormat = 'auto' | 'css' | 'tailwind' | 'dtcg';

export interface BrownfieldAuditInput {
  source: string;
  format?: BrownfieldSourceFormat;
  name?: string;
  projectBrief?: string;
  platform?: PlatformTarget;
  mood?: BrandMood;
  neutralTemperature?: NeutralTemperature;
}

export interface BrownfieldPatchSuggestion {
  mode: PreviewThemeMode;
  token: SemanticTokenKey;
  cssVar: string;
  beforeHex: string;
  afterHex: string;
  reason: string;
}

export interface BrownfieldAuditResult {
  system: DesignSystemSpec;
  fixedSystem: DesignSystemSpec;
  detectedFormat: 'css' | 'tailwind' | 'dtcg';
  extractedCount: number;
  recognizedTokens: {
    light: Partial<Record<SemanticTokenKey, string>>;
    dark: Partial<Record<SemanticTokenKey, string>>;
  };
  inferredTokens: SemanticTokenKey[];
  wcagAudit: ContrastAuditSummary;
  qaReport: DesignSystemQaReport;
  fixedWcagAudit: ContrastAuditSummary;
  fixedQaReport: DesignSystemQaReport;
  suggestedPatches: BrownfieldPatchSuggestion[];
}

/**
 * Sanitizes a user/agent-supplied inline CSS value against stylesheet injection.
 */
export function sanitizeCssTokenValue(raw: string, maxLength = 240): string {
  const cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[;{}<>\\"'`]/g, '')
    .replace(/expression\s*\(/gi, '')
    .replace(/url\s*\(/gi, '')
    .replace(/@import/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/vbscript\s*:/gi, '')
    .replace(/data\s*:/gi, '')
    .replace(/behavior\s*:/gi, '')
    .replace(/-moz-binding\s*:/gi, '')
    .trim();
  return cleaned.slice(0, maxLength);
}

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'rect',
  'line',
  'polyline',
  'polygon',
  'ellipse',
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
  'title',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'viewbox',
  'width',
  'height',
  'fill',
  'fill-opacity',
  'fill-rule',
  'clip-rule',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-opacity',
  'stroke-dasharray',
  'opacity',
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'points',
  'transform',
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientunits',
  'gradienttransform',
  'id',
  'clip-path',
  'xmlns',
  'role',
  'aria-label',
  'aria-hidden',
]);

function isSafeSvgAttrValue(attrName: string, rawVal: string): boolean {
  const val = rawVal.trim();
  if (!val || val.length > 2000) return false;
  if (/javascript:|vbscript:|data:|expression\s*\(|@import/i.test(val)) return false;
  if (/url\s*\(/i.test(val)) {
    // Only allow internal fragment references like url(#grad-1)
    return /^url\(\s*#[a-zA-Z0-9_-]+\s*\)$/.test(val);
  }
  if (attrName === 'xmlns') {
    return val === 'http://www.w3.org/2000/svg';
  }
  if (attrName === 'id') {
    return /^[a-zA-Z][a-zA-Z0-9_-]{0,48}$/.test(val);
  }
  return true;
}

/**
 * Strictly sanitizes an inline brand logo `<svg>` string using a tag and attribute allowlist.
 * Returns an empty string if the input is not a valid `<svg>...</svg>` element or contains
 * only stripped/unsafe markup.
 */
export function sanitizeBrandSvg(rawSvg?: string | null): string {
  if (!rawSvg || typeof rawSvg !== 'string') return '';
  const trimmed = rawSvg.trim();
  if (!trimmed || trimmed.length > 16_000) return '';

  // Remove XML declarations, DOCTYPE, comments, CDATA, and explicitly dangerous container/self-closing tags
  let cleaned = trimmed
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
    .replace(
      /<(script|style|foreignobject|iframe|object|embed|image|audio|video|animate|set|animatetransform|animatemotion)\b[\s\S]*?<\/\1>/gi,
      '',
    )
    .replace(
      /<(script|style|foreignobject|iframe|object|embed|image|use|a|animate|set|animatetransform|animatemotion)\b[^>]*\/?>/gi,
      '',
    );

  // Locate the outermost <svg ...> ... </svg> using first open and last close so attributes containing "</svg>" cannot truncate early
  const startMatch = cleaned.match(/<svg\b/i);
  if (!startMatch || startMatch.index === undefined) return '';
  const lowerCleaned = cleaned.toLowerCase();
  const lastCloseIdx = lowerCleaned.lastIndexOf('</svg>');
  if (lastCloseIdx === -1 || lastCloseIdx < startMatch.index) return '';
  cleaned = cleaned.slice(startMatch.index, lastCloseIdx + 6);

  const outputParts: string[] = [];
  const openTagStack: Array<{ lower: string; raw: string }> = [];
  const tokenRegex = /(<\/?[a-zA-Z][a-zA-Z0-9:-]*\b[^>]*\/?>)|([^<]+)/g;
  let match: RegExpExecArray | null;
  let hasRootSvg = false;
  let hasGeometry = false;
  let rootClosed = false;

  while ((match = tokenRegex.exec(cleaned)) !== null) {
    if (rootClosed) break;
    const [, tagToken, textToken] = match;
    if (textToken !== undefined) {
      const top = openTagStack[openTagStack.length - 1];
      if (top && top.lower === 'title') {
        const safeText = textToken.replace(/[<>]/g, '').trim();
        if (safeText) outputParts.push(safeText.slice(0, 80));
      }
      continue;
    }

    const isClosing = tagToken.startsWith('</');
    const selfClosing = tagToken.endsWith('/>');
    const nameMatch = tagToken.match(/^<\/?([a-zA-Z][a-zA-Z0-9:-]*)/);
    if (!nameMatch) continue;
    const rawTagName = nameMatch[1];
    const tagLower = rawTagName.toLowerCase();

    if (!ALLOWED_SVG_TAGS.has(tagLower)) {
      continue;
    }

    if (isClosing) {
      // Only emit closing tags that match an open element on the stack
      let matchIdx = -1;
      for (let i = openTagStack.length - 1; i >= 0; i--) {
        if (openTagStack[i].lower === tagLower) {
          matchIdx = i;
          break;
        }
      }
      if (matchIdx === -1) continue;
      while (openTagStack.length > matchIdx) {
        const popped = openTagStack.pop()!;
        outputParts.push(`</${popped.raw}>`);
        if (popped.lower === 'svg') {
          rootClosed = true;
        }
      }
      continue;
    }

    if (tagLower === 'svg') {
      if (hasRootSvg) continue; // disallow nested <svg>
      hasRootSvg = true;
    } else {
      if (!hasRootSvg) continue; // ignore any tags before root <svg>
      if (
        ['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse'].includes(tagLower)
      ) {
        hasGeometry = true;
      }
    }

    // Parse attributes safely
    const attrSource = tagToken
      .slice(nameMatch[0].length, selfClosing ? -2 : -1)
      .trim();
    const safeAttrs: string[] = [];
    const seenAttrs = new Set<string>();
    const attrRegex = /([a-zA-Z][a-zA-Z0-9:_-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let attrMatch: RegExpExecArray | null;

    while ((attrMatch = attrRegex.exec(attrSource)) !== null) {
      const attrRawName = attrMatch[1];
      const attrLower = attrRawName.toLowerCase();
      const attrVal = attrMatch[2] ?? attrMatch[3] ?? '';
      if (attrLower.startsWith('on') || attrLower.includes('href')) continue;
      if (!ALLOWED_SVG_ATTRS.has(attrLower)) continue;
      if (seenAttrs.has(attrLower)) continue;
      if (!isSafeSvgAttrValue(attrLower, attrVal)) continue;

      seenAttrs.add(attrLower);
      const escapedVal = attrVal.replace(/"/g, '&quot;').replace(/[<>]/g, '');
      safeAttrs.push(`${attrRawName}="${escapedVal}"`);
    }

    if (tagLower === 'svg') {
      if (!seenAttrs.has('xmlns')) {
        safeAttrs.unshift('xmlns="http://www.w3.org/2000/svg"');
      }
      if (!seenAttrs.has('viewbox')) {
        safeAttrs.push('viewBox="0 0 32 32"');
      }
    }

    const attrString = safeAttrs.length > 0 ? ` ${safeAttrs.join(' ')}` : '';
    outputParts.push(`<${rawTagName}${attrString}${selfClosing ? ' />' : '>'}`);
    if (!selfClosing) {
      openTagStack.push({ lower: tagLower, raw: rawTagName });
    } else if (tagLower === 'svg') {
      rootClosed = true;
    }
  }

  // Close any unclosed elements cleanly
  while (openTagStack.length > 0) {
    const popped = openTagStack.pop()!;
    outputParts.push(`</${popped.raw}>`);
  }

  if (!hasRootSvg || !hasGeometry) return '';
  return outputParts.join('');
}

/**
 * Serializes a DesignSystemSpec into a versioned, Git-friendly `.chromaspec.json` lockfile.
 */
export function serializeChromaSpecLockfile(system: DesignSystemSpec): string {
  const lockfile: ChromaSpecLockfile = {
    $schema: CHROMASPEC_LOCKFILE_SCHEMA,
    lockfileVersion: CHROMASPEC_LOCKFILE_VERSION,
    exportedAt: new Date().toISOString(),
    generator: 'ChromaSpec',
    system: {
      ...system,
      foundation: system.foundation ?? buildFoundationTokens(system.mood),
      dataViz: system.dataViz ?? buildDataVizPalette(system.light, system.dark),
      alphaScales: system.alphaScales ?? buildAlphaScales(system.light, system.dark),
    },
  };
  return JSON.stringify(lockfile, null, 2);
}

function deriveMissingBrandDerivedHex(
  baseHex: string,
  mode: PreviewThemeMode,
  variant: 'hover' | 'active' | 'border',
): string {
  const o = hexToOklch(baseHex);
  if (variant === 'hover') {
    const l = mode === 'light' ? Math.max(0.18, o.l - 0.06) : Math.min(0.92, o.l + 0.05);
    return oklchToHex({ l, c: o.c, h: o.h });
  }
  if (variant === 'active') {
    const l = mode === 'light' ? Math.max(0.14, o.l - 0.11) : Math.min(0.95, o.l + 0.09);
    return oklchToHex({ l, c: o.c, h: o.h });
  }
  // border
  const l = mode === 'light' ? Math.min(0.84, Math.max(0.68, o.l + 0.24)) : Math.max(0.32, Math.min(0.5, o.l - 0.24));
  return oklchToHex({ l, c: Math.min(o.c * 0.72, 0.12), h: o.h });
}

function hydrateModePalette(
  rawPalette: Record<string, unknown> | undefined,
  fallbackPalette: ModePalette,
  mode: PreviewThemeMode,
  backfilledTokens: string[],
): ModePalette {
  const result = { ...fallbackPalette };
  if (!rawPalette || typeof rawPalette !== 'object') {
    for (const key of ORDERED_SEMANTIC_KEYS) {
      backfilledTokens.push(`${mode}.${key}`);
    }
    return result;
  }

  for (const key of ORDERED_SEMANTIC_KEYS) {
    const candidate = rawPalette[key];
    if (typeof candidate === 'string' && isValidHex(candidate)) {
      result[key] = normalizeHex(candidate, fallbackPalette[key]);
    } else {
      backfilledTokens.push(`${mode}.${key}`);
    }
  }

  // Re-derive the 6 v1.3 symmetric brand tokens from imported primary/secondary/accent when backfilled
  if (!rawPalette.primaryBorder && typeof rawPalette.primary === 'string' && isValidHex(rawPalette.primary)) {
    result.primaryBorder = deriveMissingBrandDerivedHex(result.primary, mode, 'border');
  }
  if (!rawPalette.secondaryActive && typeof rawPalette.secondary === 'string' && isValidHex(rawPalette.secondary)) {
    result.secondaryActive = deriveMissingBrandDerivedHex(result.secondary, mode, 'active');
  }
  if (!rawPalette.secondaryBorder && typeof rawPalette.secondary === 'string' && isValidHex(rawPalette.secondary)) {
    result.secondaryBorder = deriveMissingBrandDerivedHex(result.secondary, mode, 'border');
  }
  if (!rawPalette.accentHover && typeof rawPalette.accent === 'string' && isValidHex(rawPalette.accent)) {
    result.accentHover = deriveMissingBrandDerivedHex(result.accent, mode, 'hover');
  }
  if (!rawPalette.accentActive && typeof rawPalette.accent === 'string' && isValidHex(rawPalette.accent)) {
    result.accentActive = deriveMissingBrandDerivedHex(result.accent, mode, 'active');
  }
  if (!rawPalette.accentBorder && typeof rawPalette.accent === 'string' && isValidHex(rawPalette.accent)) {
    result.accentBorder = deriveMissingBrandDerivedHex(result.accent, mode, 'border');
  }

  return result;
}

/**
 * Parses and validates a `.chromaspec.json` lockfile (or raw DesignSystemSpec JSON),
 * backfilling any missing v1.3 semantic tokens, alpha scales, foundations, or dataViz
 * so systems exported from v1.0–v1.2 import cleanly without errors.
 */
export function parseChromaSpecLockfile(
  rawInput: string | Record<string, unknown>,
): ParsedLockfileResult {
  let parsed: unknown;
  if (typeof rawInput === 'string') {
    try {
      parsed = JSON.parse(rawInput);
    } catch (err) {
      throw new Error(
        `Invalid JSON lockfile: ${err instanceof Error ? err.message : 'Unable to parse JSON.'}`,
      );
    }
  } else {
    parsed = rawInput;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid lockfile: expected a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  const isEnvelope = Boolean(obj.system && typeof obj.system === 'object');
  const migratedFromVersion =
    typeof obj.lockfileVersion === 'string' ? obj.lockfileVersion : isEnvelope ? '1.0.0' : 'raw-spec';

  const rawSystem = (isEnvelope ? obj.system : obj) as Record<string, unknown>;
  if (!rawSystem || typeof rawSystem !== 'object') {
    throw new Error('Invalid lockfile: missing "system" object.');
  }

  const rawLight = rawSystem.light as Record<string, unknown> | undefined;
  const rawDark = rawSystem.dark as Record<string, unknown> | undefined;
  if (!rawLight || typeof rawLight !== 'object' || !rawDark || typeof rawDark !== 'object') {
    throw new Error('Invalid lockfile: system must include both "light" and "dark" palettes.');
  }

  const primarySeed =
    (typeof rawLight.primary === 'string' && isValidHex(rawLight.primary)
      ? normalizeHex(rawLight.primary)
      : null) ??
    (typeof (rawSystem.seeds as Record<string, unknown> | undefined)?.primary === 'string' &&
    isValidHex((rawSystem.seeds as Record<string, unknown>).primary as string)
      ? normalizeHex((rawSystem.seeds as Record<string, unknown>).primary as string)
      : null);

  if (!primarySeed) {
    throw new Error('Invalid lockfile: missing a valid hex value for light.primary or seeds.primary.');
  }

  const secondarySeed =
    typeof rawLight.secondary === 'string' && isValidHex(rawLight.secondary)
      ? normalizeHex(rawLight.secondary)
      : undefined;
  const accentSeed =
    typeof rawLight.accent === 'string' && isValidHex(rawLight.accent)
      ? normalizeHex(rawLight.accent)
      : undefined;

  const platform: PlatformTarget =
    rawSystem.platform === 'web-saas' ||
    rawSystem.platform === 'mobile-app' ||
    rawSystem.platform === 'web-mobile'
      ? rawSystem.platform
      : 'web-mobile';

  const mood: BrandMood =
    rawSystem.mood === 'institutional' ||
    rawSystem.mood === 'editorial' ||
    rawSystem.mood === 'technical' ||
    rawSystem.mood === 'vibrant' ||
    rawSystem.mood === 'auto'
      ? rawSystem.mood
      : 'auto';

  const neutralTemperature: NeutralTemperature =
    rawSystem.neutralTemperature === 'warm' ||
    rawSystem.neutralTemperature === 'cool' ||
    rawSystem.neutralTemperature === 'neutral' ||
    rawSystem.neutralTemperature === 'auto'
      ? rawSystem.neutralTemperature
      : 'auto';

  const name =
    typeof rawSystem.name === 'string' && rawSystem.name.trim().length > 0
      ? rawSystem.name.trim().slice(0, 120)
      : 'Imported ChromaSpec System';
  const projectBrief =
    typeof rawSystem.projectBrief === 'string' && rawSystem.projectBrief.trim().length > 0
      ? rawSystem.projectBrief.trim().slice(0, 2000)
      : `Imported design system (${name})`;

  // Build a complete v1.3 baseline to backfill any missing fields cleanly
  const baseline = buildDesignSystemFromSeeds({
    id:
      typeof rawSystem.id === 'string' && rawSystem.id.trim().length > 0
        ? rawSystem.id.trim().slice(0, 96)
        : undefined,
    name,
    projectBrief,
    platform,
    mood,
    neutralTemperature,
    seeds: {
      primary: primarySeed,
      usePrimary: true,
      secondary: secondarySeed ?? '#475569',
      useSecondary: Boolean(secondarySeed),
      accent: accentSeed ?? '#D97706',
      useAccent: Boolean(accentSeed),
      harmony: 'auto',
    },
  });

  const backfilledTokens: string[] = [];
  const light = hydrateModePalette(rawLight, baseline.light, 'light', backfilledTokens);
  const dark = hydrateModePalette(rawDark, baseline.dark, 'dark', backfilledTokens);

  const scales = {
    primary: generateTonalScale(light.primary, false),
    secondary: generateTonalScale(light.secondary, false),
    accent: generateTonalScale(light.accent, false),
    neutral: generateTonalScale(light.textSecondary, true),
  };

  const selectedBrandGradientId =
    typeof rawSystem.selectedBrandGradientId === 'string' && rawSystem.selectedBrandGradientId.trim()
      ? sanitizeCssTokenValue(rawSystem.selectedBrandGradientId, 60) || baseline.selectedBrandGradientId
      : baseline.selectedBrandGradientId;
  const selectedHeroGradientId =
    typeof rawSystem.selectedHeroGradientId === 'string' && rawSystem.selectedHeroGradientId.trim()
      ? sanitizeCssTokenValue(rawSystem.selectedHeroGradientId, 60) || baseline.selectedHeroGradientId
      : baseline.selectedHeroGradientId;
  const selectedGradientId =
    typeof rawSystem.selectedGradientId === 'string' && rawSystem.selectedGradientId.trim()
      ? sanitizeCssTokenValue(rawSystem.selectedGradientId, 60) || selectedBrandGradientId
      : selectedBrandGradientId;

  const gsBundle = buildGradientsAndShadows(
    light,
    dark,
    selectedBrandGradientId,
    selectedHeroGradientId,
  );
  const gradientPresets = {
    light: buildPaletteGradientPresets(light, 'light'),
    dark: buildPaletteGradientPresets(dark, 'dark'),
  };

  const sanitizeModeGradients = (
    rawMode: unknown,
    fallbackMode: DesignSystemSpec['gradients']['light'],
  ): DesignSystemSpec['gradients']['light'] => {
    if (!rawMode || typeof rawMode !== 'object') return fallbackMode;
    const rec = rawMode as Record<string, unknown>;
    const pick = (k: keyof DesignSystemSpec['gradients']['light']) => {
      if (typeof rec[k] !== 'string') return fallbackMode[k];
      const safe = sanitizeCssTokenValue(rec[k] as string, 600);
      return safe || fallbackMode[k];
    };
    return {
      brand: pick('brand'),
      surface: pick('surface'),
      hero: pick('hero'),
      accentBorder: pick('accentBorder'),
    };
  };

  const sanitizeModeShadows = (
    rawMode: unknown,
    fallbackMode: DesignSystemSpec['shadows']['light'],
  ): DesignSystemSpec['shadows']['light'] => {
    if (!rawMode || typeof rawMode !== 'object') return fallbackMode;
    const rec = rawMode as Record<string, unknown>;
    const pick = (k: keyof DesignSystemSpec['shadows']['light']) => {
      if (typeof rec[k] !== 'string') return fallbackMode[k];
      const safe = sanitizeCssTokenValue(rec[k] as string, 320);
      return safe || fallbackMode[k];
    };
    return {
      surfaceSm: pick('surfaceSm'),
      surfaceMd: pick('surfaceMd'),
      surfaceLg: pick('surfaceLg'),
      brandGlow: pick('brandGlow'),
      focusRing: pick('focusRing'),
    };
  };

  const rawTypo = rawSystem.typography as Partial<DesignSystemSpec['typography']> | undefined;
  const cleanDisplayFont =
    typeof rawTypo?.displayFont === 'string'
      ? sanitizeFontFamilyName(rawTypo.displayFont)
      : '';
  const cleanBodyFont =
    typeof rawTypo?.bodyFont === 'string' ? sanitizeFontFamilyName(rawTypo.bodyFont) : '';
  const cleanMonoFont =
    typeof rawTypo?.monoFont === 'string' ? sanitizeFontFamilyName(rawTypo.monoFont) : '';
  const cleanScriptFallbacks = Array.isArray(rawTypo?.scriptFallbacks)
    ? sanitizeScriptFallbacks(rawTypo.scriptFallbacks)
    : baseline.typography.scriptFallbacks;
  const cleanVariableAxes =
    typeof rawTypo?.variableAxes === 'string'
      ? rawTypo.variableAxes.replace(/[^a-zA-Z0-9\s,"'.\-]/g, '').trim().slice(0, 120) || undefined
      : undefined;

  const sanitizeWeightList = (arr: unknown, fallback?: number[]): number[] | undefined => {
    if (!Array.isArray(arr)) return fallback;
    const valid = arr.filter((w): w is number => typeof w === 'number' && w >= 100 && w <= 900);
    return valid.length > 0 ? valid.slice(0, 6) : fallback;
  };
  const rawWeights = rawTypo?.weights;
  const sanitizedWeights =
    rawWeights && typeof rawWeights === 'object'
      ? {
          display: sanitizeWeightList(rawWeights.display, baseline.typography.weights?.display),
          body: sanitizeWeightList(rawWeights.body, baseline.typography.weights?.body),
          mono: sanitizeWeightList(rawWeights.mono, baseline.typography.weights?.mono),
        }
      : baseline.typography.weights;

  const typography: DesignSystemSpec['typography'] = {
    ...baseline.typography,
    displayFont: cleanDisplayFont || baseline.typography.displayFont,
    bodyFont: cleanBodyFont || baseline.typography.bodyFont,
    monoFont: cleanMonoFont || baseline.typography.monoFont,
    displayFallback:
      rawTypo?.displayFallback === 'serif' ||
      rawTypo?.displayFallback === 'sans-serif' ||
      rawTypo?.displayFallback === 'auto'
        ? rawTypo.displayFallback
        : baseline.typography.displayFallback,
    bodyFallback:
      rawTypo?.bodyFallback === 'serif' ||
      rawTypo?.bodyFallback === 'sans-serif' ||
      rawTypo?.bodyFallback === 'auto'
        ? rawTypo.bodyFallback
        : baseline.typography.bodyFallback,
    weights: sanitizedWeights,
    variableAxes: cleanVariableAxes,
    scriptFallbacks: cleanScriptFallbacks,
    scaleName:
      typeof rawTypo?.scaleName === 'string' && rawTypo.scaleName.trim()
        ? rawTypo.scaleName.replace(/[<>/*\r\n]/g, ' ').trim().slice(0, 80)
        : baseline.typography.scaleName,
    pairingReasoning:
      typeof rawTypo?.pairingReasoning === 'string' && rawTypo.pairingReasoning.trim()
        ? rawTypo.pairingReasoning.trim().slice(0, 600)
        : baseline.typography.pairingReasoning,
    mobileGuidance:
      typeof rawTypo?.mobileGuidance === 'string' && rawTypo.mobileGuidance.trim()
        ? rawTypo.mobileGuidance.trim().slice(0, 600)
        : baseline.typography.mobileGuidance,
    baseSizePx:
      typeof rawTypo?.baseSizePx === 'number' && rawTypo.baseSizePx >= 12 && rawTypo.baseSizePx <= 24
        ? rawTypo.baseSizePx
        : baseline.typography.baseSizePx,
    scaleRatio:
      typeof rawTypo?.scaleRatio === 'number' && rawTypo.scaleRatio >= 1.05 && rawTypo.scaleRatio <= 1.6
        ? rawTypo.scaleRatio
        : baseline.typography.scaleRatio,
  };

  const derivedNeutralTemp =
    deriveNeutralTint(hexToOklch(primarySeed), neutralTemperature).temp === 'warm'
      ? 'warm'
      : 'cool';

  const rawReasoning = Array.isArray(rawSystem.reasoning) ? rawSystem.reasoning : null;
  const reasoning =
    rawReasoning && rawReasoning.length > 0
      ? (rawReasoning as DesignSystemSpec['reasoning'])
      : buildDefaultReasoning(
          name,
          primarySeed,
          light.secondary,
          light.accent,
          derivedNeutralTemp,
          light,
          dark,
        );

  const rawGradients = rawSystem.gradients as
    | Partial<DesignSystemSpec['gradients']>
    | undefined;
  const rawShadows = rawSystem.shadows as
    | Partial<DesignSystemSpec['shadows']>
    | undefined;

  const baseFoundation = buildFoundationTokens(mood);
  const sanitizeTypedStringMap = <T extends Record<string, string>>(
    rawMap: unknown,
    fallbackMap: T,
  ): T => {
    if (!rawMap || typeof rawMap !== 'object') return fallbackMap;
    const out = { ...fallbackMap } as Record<string, string>;
    for (const [k, defVal] of Object.entries(fallbackMap)) {
      const candidate = (rawMap as Record<string, unknown>)[k];
      if (typeof candidate === 'string') {
        const safe = sanitizeCssTokenValue(candidate, 60);
        out[k] = safe || defVal;
      } else {
        out[k] = defVal;
      }
    }
    return out as T;
  };

  const rawFoundation = rawSystem.foundation as
    | Partial<NonNullable<DesignSystemSpec['foundation']>>
    | undefined;
  const foundation: NonNullable<DesignSystemSpec['foundation']> = rawFoundation
    ? {
        spacing: sanitizeTypedStringMap(rawFoundation.spacing, baseFoundation.spacing),
        radii: sanitizeTypedStringMap(rawFoundation.radii, baseFoundation.radii),
        containerWidths: sanitizeTypedStringMap(
          rawFoundation.containerWidths,
          baseFoundation.containerWidths,
        ),
        breakpoints: sanitizeTypedStringMap(rawFoundation.breakpoints, baseFoundation.breakpoints),
        zIndex: {
          base:
            typeof rawFoundation.zIndex?.base === 'number' && Number.isFinite(rawFoundation.zIndex.base)
              ? Math.max(0, Math.min(99999, Math.round(rawFoundation.zIndex.base)))
              : baseFoundation.zIndex.base,
          sticky:
            typeof rawFoundation.zIndex?.sticky === 'number' && Number.isFinite(rawFoundation.zIndex.sticky)
              ? Math.max(0, Math.min(99999, Math.round(rawFoundation.zIndex.sticky)))
              : baseFoundation.zIndex.sticky,
          dropdown:
            typeof rawFoundation.zIndex?.dropdown === 'number' && Number.isFinite(rawFoundation.zIndex.dropdown)
              ? Math.max(0, Math.min(99999, Math.round(rawFoundation.zIndex.dropdown)))
              : baseFoundation.zIndex.dropdown,
          modal:
            typeof rawFoundation.zIndex?.modal === 'number' && Number.isFinite(rawFoundation.zIndex.modal)
              ? Math.max(0, Math.min(99999, Math.round(rawFoundation.zIndex.modal)))
              : baseFoundation.zIndex.modal,
          popover:
            typeof rawFoundation.zIndex?.popover === 'number' && Number.isFinite(rawFoundation.zIndex.popover)
              ? Math.max(0, Math.min(99999, Math.round(rawFoundation.zIndex.popover)))
              : baseFoundation.zIndex.popover,
          toast:
            typeof rawFoundation.zIndex?.toast === 'number' && Number.isFinite(rawFoundation.zIndex.toast)
              ? Math.max(0, Math.min(99999, Math.round(rawFoundation.zIndex.toast)))
              : baseFoundation.zIndex.toast,
        },
        motion: sanitizeTypedStringMap(rawFoundation.motion, baseFoundation.motion),
      }
    : baseFoundation;

  const hydrated: DesignSystemSpec = {
    ...baseline,
    id: baseline.id,
    name,
    projectBrief,
    platform,
    mood,
    neutralTemperature,
    strategySummary:
      typeof rawSystem.strategySummary === 'string' && rawSystem.strategySummary.trim()
        ? rawSystem.strategySummary.trim()
        : baseline.strategySummary,
    source:
      rawSystem.source === 'ai' || rawSystem.source === 'preset' || rawSystem.source === 'algorithmic'
        ? rawSystem.source
        : 'algorithmic',
    seeds: {
      ...baseline.seeds,
      primary: light.primary,
      secondary: light.secondary,
      accent: light.accent,
    },
    light,
    dark,
    scales,
    gradients: {
      light: sanitizeModeGradients(rawGradients?.light, gsBundle.gradients.light),
      dark: sanitizeModeGradients(rawGradients?.dark, gsBundle.gradients.dark),
    },
    gradientPresets,
    selectedGradientId,
    selectedBrandGradientId,
    selectedHeroGradientId,
    shadows: {
      light: sanitizeModeShadows(rawShadows?.light, gsBundle.shadows.light),
      dark: sanitizeModeShadows(rawShadows?.dark, gsBundle.shadows.dark),
    },
    foundation,
    dataViz: buildDataVizPalette(light, dark),
    alphaScales: buildAlphaScales(light, dark),
    reasoning,
    typography,
    createdAt:
      typeof rawSystem.createdAt === 'string' && rawSystem.createdAt.trim()
        ? rawSystem.createdAt
        : new Date().toISOString(),
  };

  return {
    system: hydrated,
    migratedFromVersion,
    backfilledTokens,
  };
}

// ============================================================================
// BROWNFIELD REVERSE-AUDIT PARSER (CSS / TAILWIND v3 & v4 / W3C DTCG JSON)
// ============================================================================

const TOKEN_ALIAS_MAP: Record<string, SemanticTokenKey> = {
  // Exact kebab-case ChromaSpec keys
  ...Object.fromEntries(
    ORDERED_SEMANTIC_KEYS.map((key) => [
      key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase(),
      key,
    ]),
  ),
  // Exact camelCase keys (lowercased)
  ...Object.fromEntries(ORDERED_SEMANTIC_KEYS.map((key) => [key.toLowerCase(), key])),
  // Common shadcn / Tailwind / industry aliases
  brand: 'primary',
  'brand-primary': 'primary',
  'primary-foreground': 'onPrimary',
  'secondary-foreground': 'onSecondary',
  'accent-foreground': 'onAccent',
  background: 'bgCanvas',
  canvas: 'bgCanvas',
  bg: 'bgCanvas',
  surface: 'bgSurface',
  card: 'bgSurface',
  popover: 'bgElevated',
  elevated: 'bgElevated',
  muted: 'bgMuted',
  foreground: 'textPrimary',
  ink: 'textPrimary',
  'card-foreground': 'textPrimary',
  'muted-foreground': 'textMuted',
  'ink-secondary': 'textSecondary',
  border: 'borderDefault',
  input: 'borderDefault',
  ring: 'focusRing',
  focus: 'focusRing',
  destructive: 'error',
  danger: 'error',
  'destructive-foreground': 'onError',
  'danger-foreground': 'onError',
  'success-foreground': 'onSuccess',
  'warning-foreground': 'onWarning',
  'info-foreground': 'onInfo',
};

function mapRawTokenNameToSemanticKey(rawName: string): SemanticTokenKey | null {
  const normalized = rawName
    .trim()
    .replace(/^--/, '')
    .replace(/^color[-_.]/i, '')
    .replace(/^colors?[-_.]/i, '')
    .replace(/^theme[-_.]/i, '')
    .replace(/[_.\s]+/g, '-')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();

  if (TOKEN_ALIAS_MAP[normalized]) return TOKEN_ALIAS_MAP[normalized];
  const compact = normalized.replace(/-/g, '');
  if (TOKEN_ALIAS_MAP[compact]) return TOKEN_ALIAS_MAP[compact];

  // Fallback patterns for Tailwind scales like primary-600 or neutral-50
  if (normalized === 'primary-600' || normalized === 'primary-500') return 'primary';
  if (normalized === 'primary-700') return 'primaryHover';
  if (normalized === 'primary-800') return 'primaryActive';
  if (normalized === 'primary-50' || normalized === 'primary-100') return 'primarySubtle';
  if (normalized === 'secondary-600' || normalized === 'secondary-500') return 'secondary';
  if (normalized === 'accent-500' || normalized === 'accent-600') return 'accent';
  if (normalized === 'neutral-50' || normalized === 'gray-50' || normalized === 'slate-50') return 'bgCanvas';
  if (normalized === 'neutral-900' || normalized === 'gray-900' || normalized === 'slate-900') return 'textPrimary';

  return null;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbNumbersToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hslToHex(hDeg: number, sPct: number, lPct: number): string {
  const h = ((hDeg % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, sPct)) / 100;
  const l = Math.max(0, Math.min(100, lPct)) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const sector = h / 60;
  const x = c * (1 - Math.abs((sector % 2) - 1));
  const m = l - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (sector < 1) {
    r1 = c; g1 = x;
  } else if (sector < 2) {
    r1 = x; g1 = c;
  } else if (sector < 3) {
    g1 = c; b1 = x;
  } else if (sector < 4) {
    g1 = x; b1 = c;
  } else if (sector < 5) {
    r1 = x; b1 = c;
  } else {
    r1 = c; b1 = x;
  }
  return rgbNumbersToHex((r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255);
}

/**
 * Parses CSS hex (#RGB, #RRGGBB, #RRGGBBAA), rgb()/rgba(), hsl()/hsla(), or oklch() color strings
 * into a normalized 6-digit uppercase sRGB hex string.
 */
export function parseCssColorToHex(raw: string): string | null {
  const value = String(raw ?? '').trim();
  if (!value) return null;

  // 1. Hex (#RRGGBBAA, #RRGGBB, #RGB)
  const hexMatch = value.match(/(?<![a-zA-Z0-9_-])#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/);
  if (hexMatch) {
    const digits = hexMatch[1];
    if (digits.length === 8) {
      return normalizeHex(`#${digits.slice(0, 6)}`);
    }
    return normalizeHex(`#${digits}`);
  }

  // 2. oklch(L C H [/ alpha])
  const oklchMatch = value.match(
    /oklch\(\s*([0-9.]+)(%?)\s+([0-9.]+)\s+([0-9.]+)(?:deg|rad|turn)?(?:\s*\/\s*[0-9.%]+)?\s*\)/i,
  );
  if (oklchMatch) {
    let l = parseFloat(oklchMatch[1]);
    if (oklchMatch[2] === '%' || l > 1) l = l / 100;
    const c = parseFloat(oklchMatch[3]);
    const h = parseFloat(oklchMatch[4]);
    if (Number.isFinite(l) && Number.isFinite(c) && Number.isFinite(h)) {
      return oklchToHex({
        l: Math.max(0, Math.min(1, l)),
        c: Math.max(0, Math.min(0.4, c)),
        h: ((h % 360) + 360) % 360,
      });
    }
  }

  // 3. rgb() / rgba() (comma or space separated, numbers or %)
  const rgbMatch = value.match(
    /rgba?\(\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)(?:\s*[,/]\s*[0-9.%]+)?\s*\)/i,
  );
  if (rgbMatch) {
    const parseChannel = (tok: string) =>
      tok.endsWith('%') ? (parseFloat(tok) / 100) * 255 : parseFloat(tok);
    const r = parseChannel(rgbMatch[1]);
    const g = parseChannel(rgbMatch[2]);
    const b = parseChannel(rgbMatch[3]);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return rgbNumbersToHex(r, g, b);
    }
  }

  // 4. hsl() / hsla() (comma or space separated)
  const hslMatch = value.match(
    /hsla?\(\s*([0-9.]+)(deg|rad|turn)?\s*[,\s]\s*([0-9.]+)%\s*[,\s]\s*([0-9.]+)%(?:\s*[,/]\s*[0-9.%]+)?\s*\)/i,
  );
  if (hslMatch) {
    let h = parseFloat(hslMatch[1]);
    const unit = (hslMatch[2] || 'deg').toLowerCase();
    if (unit === 'rad') h = (h * 180) / Math.PI;
    else if (unit === 'turn') h = h * 360;
    const s = parseFloat(hslMatch[3]);
    const l = parseFloat(hslMatch[4]);
    if (Number.isFinite(h) && Number.isFinite(s) && Number.isFinite(l)) {
      return hslToHex(h, s, l);
    }
  }

  return null;
}

function extractCssCustomProperties(
  cssBlock: string,
  target: Partial<Record<SemanticTokenKey, string>>,
) {
  const declRegex = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;}\n]+)/g;
  let match: RegExpExecArray | null;
  while ((match = declRegex.exec(cssBlock)) !== null) {
    const varName = match[1];
    const value = match[2].trim();
    const hex = parseCssColorToHex(value);
    if (!hex) continue;
    const semanticKey = mapRawTokenNameToSemanticKey(varName);
    if (semanticKey && !target[semanticKey]) {
      target[semanticKey] = hex;
    }
  }
}

interface ParsedCssBlock {
  header: string;
  body: string;
}

function extractTopLevelCssBlocks(css: string): ParsedCssBlock[] {
  const blocks: ParsedCssBlock[] = [];
  let i = 0;
  const n = css.length;
  while (i < n) {
    // Skip whitespace
    while (i < n && /\s/.test(css[i])) i++;
    if (i >= n) break;

    // Scan header until '{' or ';' (top-level @import / @custom-variant statements end with ';')
    const headerStart = i;
    while (i < n && css[i] !== '{' && css[i] !== ';' && css[i] !== '}') i++;
    if (i >= n) break;
    if (css[i] === ';' || css[i] === '}') {
      i++;
      continue;
    }

    const header = css.slice(headerStart, i).trim();
    i++; // consume '{'
    const bodyStart = i;
    let depth = 1;
    while (i < n && depth > 0) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') depth--;
      i++;
    }
    const body = css.slice(bodyStart, Math.max(bodyStart, i - 1));
    blocks.push({ header, body });
  }
  return blocks;
}

function parseCssTokens(source: string): {
  light: Partial<Record<SemanticTokenKey, string>>;
  dark: Partial<Record<SemanticTokenKey, string>>;
} {
  const light: Partial<Record<SemanticTokenKey, string>> = {};
  const dark: Partial<Record<SemanticTokenKey, string>> = {};

  // Strip CSS block comments
  const cleaned = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const topBlocks = extractTopLevelCssBlocks(cleaned);

  const processBlock = (block: ParsedCssBlock, forcedMode?: 'light' | 'dark') => {
    const selector = block.header.toLowerCase();

    // Skip print, high-contrast, forced-colors, and non-primary theme variants
    if (
      /@media\b/.test(selector) &&
      (/\bprint\b/.test(selector) ||
        /forced-colors/.test(selector) ||
        /prefers-contrast/.test(selector))
    ) {
      return;
    }

    if (selector.includes('.dark-dim') || selector.includes('.auto-theme')) {
      return;
    }

    if (/@media\b/.test(selector)) {
      if (/prefers-color-scheme\s*:\s*dark/.test(selector)) {
        const innerBlocks = extractTopLevelCssBlocks(block.body);
        if (innerBlocks.length > 0) {
          for (const inner of innerBlocks) {
            processBlock(inner, 'dark');
          }
        } else {
          extractCssCustomProperties(block.body, dark);
        }
        return;
      }
      if (/prefers-color-scheme\s*:\s*light/.test(selector)) {
        const innerBlocks = extractTopLevelCssBlocks(block.body);
        if (innerBlocks.length > 0) {
          for (const inner of innerBlocks) {
            processBlock(inner, 'light');
          }
        } else {
          extractCssCustomProperties(block.body, light);
        }
        return;
      }
      return;
    }

    if (/@supports\b/.test(selector)) {
      const innerBlocks = extractTopLevelCssBlocks(block.body);
      for (const inner of innerBlocks) {
        processBlock(inner, forcedMode);
      }
      return;
    }

    if (forcedMode === 'dark') {
      extractCssCustomProperties(block.body, dark);
      return;
    }
    if (forcedMode === 'light') {
      extractCssCustomProperties(block.body, light);
      return;
    }

    if (
      selector.includes('.dark') ||
      selector.includes('data-theme="dark"') ||
      selector.includes("data-theme='dark'")
    ) {
      extractCssCustomProperties(block.body, dark);
    } else if (
      selector.includes(':root') ||
      selector.includes('@theme') ||
      selector.includes('.light') ||
      selector.includes('data-theme="light"') ||
      selector.includes("data-theme='light'")
    ) {
      extractCssCustomProperties(block.body, light);
    }
  };

  for (const block of topBlocks) {
    processBlock(block);
  }

  // Fallback if user pasted bare `--color-primary: #...;` lines without a selector wrapper
  if (topBlocks.length === 0 || (Object.keys(light).length === 0 && Object.keys(dark).length === 0)) {
    extractCssCustomProperties(cleaned, light);
  }

  return { light, dark };
}

function parseTailwindTokens(source: string): {
  light: Partial<Record<SemanticTokenKey, string>>;
  dark: Partial<Record<SemanticTokenKey, string>>;
} {
  const light: Partial<Record<SemanticTokenKey, string>> = {};
  const dark: Partial<Record<SemanticTokenKey, string>> = {};

  // First catch Tailwind v4 `@theme` CSS custom properties if present
  if (source.includes('--color-') || source.includes('@theme') || source.includes(':root')) {
    const cssParsed = parseCssTokens(source);
    Object.assign(light, cssParsed.light);
    Object.assign(dark, cssParsed.dark);
  }

  // Catch JS/TS object key-value color assignments (`primary: '#1E40AF'`, `'bg-canvas': 'oklch(...)'`, `rgb(...)`, `hsl(...)`)
  const kvRegex = /['"]?([a-zA-Z0-9_-]+)['"]?\s*:\s*['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = kvRegex.exec(source)) !== null) {
    const rawKey = match[1];
    const hex = parseCssColorToHex(match[2]);
    if (!hex) continue;
    const isDarkKey = /^dark[-_]/i.test(rawKey);
    const cleanedKey = rawKey.replace(/^(light|dark)[-_]/i, '');
    const semanticKey = mapRawTokenNameToSemanticKey(cleanedKey);
    if (!semanticKey) continue;
    if (isDarkKey) {
      if (!dark[semanticKey]) dark[semanticKey] = hex;
    } else if (!light[semanticKey]) {
      light[semanticKey] = hex;
    }
  }

  return { light, dark };
}

function parseDtcgTokens(source: string): {
  light: Partial<Record<SemanticTokenKey, string>>;
  dark: Partial<Record<SemanticTokenKey, string>>;
} {
  const light: Partial<Record<SemanticTokenKey, string>> = {};
  const dark: Partial<Record<SemanticTokenKey, string>> = {};
  const parsed = JSON.parse(source) as Record<string, unknown>;

  const walk = (node: unknown, pathParts: string[]) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return;
    const record = node as Record<string, unknown>;
    if (typeof record.$value === 'string') {
      const hex = parseCssColorToHex(record.$value);
      if (hex) {
        const joined = pathParts.join('-').toLowerCase();
        const leaf = pathParts[pathParts.length - 1] ?? '';
        const semanticKey =
          mapRawTokenNameToSemanticKey(leaf) ?? mapRawTokenNameToSemanticKey(joined);
        if (semanticKey) {
          if (pathParts.some((p) => p.toLowerCase() === 'dark')) {
            if (!dark[semanticKey]) dark[semanticKey] = hex;
          } else if (!light[semanticKey]) {
            light[semanticKey] = hex;
          }
        }
      }
      return;
    }
    for (const [k, v] of Object.entries(record)) {
      if (k.startsWith('$')) continue;
      walk(v, [...pathParts, k]);
    }
  };

  walk(parsed, []);
  return { light, dark };
}

function detectBrownfieldFormat(
  source: string,
  requested: BrownfieldSourceFormat = 'auto',
): 'css' | 'tailwind' | 'dtcg' {
  if (requested !== 'auto') return requested;
  const trimmed = source.trim();
  if (trimmed.startsWith('{')) {
    try {
      JSON.parse(trimmed);
      return 'dtcg';
    } catch {
      // fall through
    }
  }
  if (
    /@theme\b/.test(trimmed) ||
    /:root\b/.test(trimmed) ||
    /--[a-zA-Z0-9_-]+\s*:/.test(trimmed)
  ) {
    return trimmed.includes('theme:') || trimmed.includes('module.exports') ? 'tailwind' : 'css';
  }
  if (/colors\s*:\s*\{|extend\s*:\s*\{|export\s+default/.test(trimmed)) {
    return 'tailwind';
  }
  return 'css';
}

/**
 * Parses an existing brownfield CSS, Tailwind config, or W3C DTCG JSON token file,
 * maps all recognized tokens onto ChromaSpec's 55-token semantic matrix, runs the full
 * 40-pair WCAG 2.1 + APCA + 10-check Color Theory & CVD QA engine, and computes
 * surgical fix patches without overwriting the audited input.
 */
export function parseExistingTokensToDesignSystem(
  input: BrownfieldAuditInput,
): BrownfieldAuditResult {
  const rawSource = input.source?.trim() ?? '';
  if (!rawSource) {
    throw new Error('Source tokens string is empty. Provide tokens.css, tailwind.config, or DTCG JSON.');
  }

  const detectedFormat = detectBrownfieldFormat(rawSource, input.format ?? 'auto');
  let extracted: {
    light: Partial<Record<SemanticTokenKey, string>>;
    dark: Partial<Record<SemanticTokenKey, string>>;
  };

  if (detectedFormat === 'dtcg') {
    extracted = parseDtcgTokens(rawSource);
  } else if (detectedFormat === 'tailwind') {
    extracted = parseTailwindTokens(rawSource);
  } else {
    extracted = parseCssTokens(rawSource);
  }

  // Fallback: if no named tokens matched, scan raw hexes in order as primary/secondary/accent
  const extractedLightCount = Object.keys(extracted.light).length;
  const extractedDarkCount = Object.keys(extracted.dark).length;
  if (extractedLightCount === 0 && extractedDarkCount === 0) {
    const rawHexes = Array.from(
      new Set(
        (rawSource.match(/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g) ?? []).map((h) =>
          normalizeHex(h),
        ),
      ),
    );
    if (rawHexes.length === 0) {
      throw new Error(
        `No hex colors or CSS/Tailwind/DTCG color tokens were found in the supplied ${detectedFormat} input.`,
      );
    }
    extracted.light.primary = rawHexes[0];
    if (rawHexes[1]) extracted.light.secondary = rawHexes[1];
    if (rawHexes[2]) extracted.light.accent = rawHexes[2];
  }

  const primarySeed = extracted.light.primary ?? extracted.dark.primary ?? '#2563EB';
  const secondarySeed = extracted.light.secondary ?? extracted.dark.secondary;
  const accentSeed = extracted.light.accent ?? extracted.dark.accent;

  const baseName = input.name?.trim() || 'Audited Existing Token System';
  const baseline = buildDesignSystemFromSeeds({
    name: baseName,
    projectBrief:
      input.projectBrief?.trim() ||
      `Brownfield reverse-audit imported from existing ${detectedFormat.toUpperCase()} design tokens.`,
    platform: input.platform ?? 'web-saas',
    mood: input.mood ?? 'auto',
    neutralTemperature: input.neutralTemperature ?? 'auto',
    seeds: {
      primary: primarySeed,
      usePrimary: true,
      secondary: secondarySeed ?? '#475569',
      useSecondary: Boolean(secondarySeed),
      accent: accentSeed ?? '#D97706',
      useAccent: Boolean(accentSeed),
      harmony: 'auto',
    },
  });

  const light: ModePalette = { ...baseline.light, ...extracted.light };
  const dark: ModePalette = { ...baseline.dark, ...extracted.dark };

  // Ensure derived onPrimary/onSecondary/onAccent are coherent if caller only supplied fills
  if (extracted.light.primary && !extracted.light.onPrimary) {
    light.onPrimary = pickReadableOnColor(light.primary, light.textPrimary, '#FFFFFF');
  }
  if (extracted.dark.primary && !extracted.dark.onPrimary) {
    dark.onPrimary = pickReadableOnColor(dark.primary, '#0B111E', '#FFFFFF');
  }
  if (extracted.light.secondary && !extracted.light.onSecondary) {
    light.onSecondary = pickReadableOnColor(light.secondary, light.textPrimary, '#FFFFFF');
  }
  if (extracted.dark.secondary && !extracted.dark.onSecondary) {
    dark.onSecondary = pickReadableOnColor(dark.secondary, '#0B111E', '#FFFFFF');
  }
  if (extracted.light.accent && !extracted.light.onAccent) {
    light.onAccent = pickReadableOnColor(light.accent, light.textPrimary, '#FFFFFF');
  }
  if (extracted.dark.accent && !extracted.dark.onAccent) {
    dark.onAccent = pickReadableOnColor(dark.accent, '#0B111E', '#FFFFFF');
  }

  const gsBundle = buildGradientsAndShadows(light, dark);

  const auditedSystem: DesignSystemSpec = {
    ...baseline,
    light,
    dark,
    scales: {
      primary: generateTonalScale(light.primary, false),
      secondary: generateTonalScale(light.secondary, false),
      accent: generateTonalScale(light.accent, false),
      neutral: generateTonalScale(light.textSecondary, true),
    },
    gradients: gsBundle.gradients,
    gradientPresets: {
      light: buildPaletteGradientPresets(light, 'light'),
      dark: buildPaletteGradientPresets(dark, 'dark'),
    },
    shadows: gsBundle.shadows,
    dataViz: buildDataVizPalette(light, dark),
    alphaScales: buildAlphaScales(light, dark),
    strategySummary: `Brownfield reverse-audit (${detectedFormat.toUpperCase()}): extracted ${Object.keys(extracted.light).length} Light and ${Object.keys(extracted.dark).length} Dark tokens and filled remaining semantic roles via OKLCH derivation.`,
  };

  const wcagAudit = auditDesignSystem(auditedSystem);
  const qaReport = runColorTheoryQa(auditedSystem);

  // Compute non-destructive fixed candidate for surgical patch suggestions.
  // polishSystemWithQaEngine runs WCAG AA calibration AND post-WCAG CVD/accent-synergy guards.
  const { system: fixedSystem } = polishSystemWithQaEngine(auditedSystem);
  const fixedWcagAudit = auditDesignSystem(fixedSystem);
  const fixedQaReport = runColorTheoryQa(fixedSystem);

  const suggestedPatches: BrownfieldPatchSuggestion[] = [];
  for (const mode of ['light', 'dark'] as const) {
    for (const key of ORDERED_SEMANTIC_KEYS) {
      const beforeHex = auditedSystem[mode][key];
      const afterHex = fixedSystem[mode][key];
      if (beforeHex.toUpperCase() !== afterHex.toUpperCase()) {
        suggestedPatches.push({
          mode,
          token: key,
          cssVar: formatCssVarName(key),
          beforeHex,
          afterHex,
          reason:
            'Calibrated by ChromaSpec QA + WCAG 2.1 AA / SC 1.4.11 engine to resolve contrast, elevation, or harmony drift.',
        });
      }
    }
  }

  const inferredTokens = ORDERED_SEMANTIC_KEYS.filter(
    (key) => !extracted.light[key] && !extracted.dark[key],
  );

  return {
    system: auditedSystem,
    fixedSystem,
    detectedFormat,
    extractedCount: Object.keys(extracted.light).length + Object.keys(extracted.dark).length,
    recognizedTokens: extracted,
    inferredTokens,
    wcagAudit,
    qaReport,
    fixedWcagAudit,
    fixedQaReport,
    suggestedPatches,
  };
}
