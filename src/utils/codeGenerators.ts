import type {
  AlphaModeTokens,
  DesignSystemSpec,
  ModePalette,
  SemanticTokenKey,
  TonalScale,
} from '../types/designSystem';
import {
  auditDesignSystem,
  buildAlphaScales,
  buildDataVizPalette,
  buildFontStackCss,
  buildFoundationTokens,
  buildPaletteGradientPresets,
  computeTypeScale,
  deriveNeutralTint,
  formatCssVarName,
  formatOklchString,
  hexToOklch,
  hexToRgb,
  inferFontGenericFallback,
  normalizeHex,
  oklchToHex,
  optimizeSystemContrastWithReport,
} from './colorEngine';
import { buildGoogleFontsHref, sanitizeFontFamilyName, sanitizeScriptFallbacks } from './fontLoader';
import { PRODUCTION_COLOR_TAXONOMY } from '../data/presets';

export const ORDERED_SEMANTIC_KEYS: SemanticTokenKey[] = [
  'primary',
  'primaryHover',
  'primaryActive',
  'onPrimary',
  'primaryText',
  'primarySubtle',
  'primaryBorder',
  'secondary',
  'secondaryHover',
  'secondaryActive',
  'onSecondary',
  'secondaryText',
  'secondarySubtle',
  'secondaryBorder',
  'accent',
  'accentHover',
  'accentActive',
  'onAccent',
  'accentText',
  'accentSubtle',
  'accentBorder',
  'bgCanvas',
  'bgSubtle',
  'bgSurface',
  'bgElevated',
  'bgMuted',
  'textPrimary',
  'textSecondary',
  'textMuted',
  'textDisabled',
  'textInverse',
  'borderSubtle',
  'borderDefault',
  'borderStrong',
  'focusRing',
  'success',
  'successSubtle',
  'successBorder',
  'successText',
  'onSuccess',
  'warning',
  'warningSubtle',
  'warningBorder',
  'warningText',
  'onWarning',
  'error',
  'errorSubtle',
  'errorBorder',
  'errorText',
  'onError',
  'info',
  'infoSubtle',
  'infoBorder',
  'infoText',
  'onInfo',
];

function renderPaletteBlock(palette: ModePalette, indent = '  ', useOklch = false): string {
  return ORDERED_SEMANTIC_KEYS.map(
    (key) =>
      `${indent}${formatCssVarName(key)}: ${useOklch ? formatOklchString(palette[key]) : palette[key]};`,
  ).join('\n');
}

function renderAlphaCssVars(alpha: AlphaModeTokens, indent = '  '): string {
  const lines: string[] = [];
  for (const [step, val] of Object.entries(alpha.primaryAlpha)) {
    lines.push(`${indent}--scale-primary-${step}: ${val};`);
  }
  for (const [step, val] of Object.entries(alpha.neutralAlpha)) {
    lines.push(`${indent}--scale-neutral-${step}: ${val};`);
  }
  lines.push(`${indent}--surface-overlay: ${alpha.surfaceOverlay};`);
  lines.push(`${indent}--glass-surface: ${alpha.glassSurface};`);
  lines.push(`${indent}--border-alpha: ${alpha.borderAlpha};`);
  lines.push(`${indent}--state-hover-alpha: ${alpha.stateHoverAlpha};`);
  lines.push(`${indent}--state-pressed-alpha: ${alpha.statePressedAlpha};`);
  return lines.join('\n');
}

function buildFluidClampSize(sizeRem: number, token: string, platform: DesignSystemSpec['platform']): string {
  // Only scale heading/display tokens fluidly; body & captions stay stable at accessible floors
  const isFluidStep = token.startsWith('display') || token === 'h1' || token === 'h2' || token === 'h3';
  if (!isFluidStep) return `${sizeRem}rem`;
  const minRatio = platform === 'mobile-app' ? 0.84 : platform === 'web-saas' ? 0.82 : 0.76;
  const minRem = Number(Math.max(1.125, sizeRem * minRatio).toFixed(3));
  const preferredVw = Number(Math.max(1.2, (sizeRem - minRem) * 2.4).toFixed(2));
  const interceptRem = Number(Math.max(0.85, minRem - preferredVw * 0.16).toFixed(3));
  return `clamp(${minRem}rem, ${interceptRem}rem + ${preferredVw}vw, ${sizeRem}rem)`;
}

function renderScaleCssVars(system: DesignSystemSpec, indent = '  '): string {
  const groups = ['primary', 'secondary', 'accent', 'neutral'] as const;
  const lines: string[] = [];
  for (const group of groups) {
    const scale = system.scales[group];
    for (const [step, hex] of Object.entries(scale)) {
      lines.push(`${indent}--scale-${group}-${step}: ${hex};`);
    }
  }
  return lines.join('\n');
}

function renderDataVizCssVars(
  viz: { categorical: string[]; sequential: string[]; diverging: string[] },
  indent = '  ',
): string {
  const lines: string[] = [];
  viz.categorical.forEach((hex, idx) => {
    lines.push(`${indent}--viz-${idx + 1}: ${hex};`);
  });
  viz.sequential.forEach((hex, idx) => {
    lines.push(`${indent}--viz-seq-${idx + 1}: ${hex};`);
  });
  viz.diverging.forEach((hex, idx) => {
    lines.push(`${indent}--viz-div-${idx + 1}: ${hex};`);
  });
  return lines.join('\n');
}

function sanitizeCssAxes(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw.replace(/[^a-zA-Z0-9\s,"'.\-]/g, '').trim();
  return cleaned.slice(0, 120);
}

function safeCommentText(raw: string | undefined, fallback = 'ChromaSpec Design System'): string {
  const cleaned = String(raw ?? '')
    .replace(/\/\*|\*\/|<!--|-->/g, ' ')
    .replace(/[<>/*\r\n]/g, ' ')
    .replace(/--+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  return cleaned || fallback;
}

function buildTailwindFontArray(
  fontName: string,
  role: 'display' | 'body' | 'mono',
  explicitFallback: 'auto' | 'serif' | 'sans-serif' = 'auto',
  scriptFallbacks?: string[],
): string {
  const safePrimary = sanitizeFontFamilyName(fontName) || (role === 'mono' ? 'JetBrains Mono' : 'DM Sans');
  const scripts = sanitizeScriptFallbacks(scriptFallbacks).filter(
    (s) => s.toLowerCase() !== safePrimary.toLowerCase(),
  );
  const entries = [`"'${safePrimary}'"`, ...scripts.map((s) => `"'${s}'"`)];
  if (role === 'mono') {
    entries.push("'ui-monospace'", "'SFMono-Regular'", "'monospace'");
  } else if (inferFontGenericFallback(safePrimary, explicitFallback) === 'serif') {
    entries.push("'Georgia'", "'Times New Roman'", "'serif'");
  } else {
    entries.push("'system-ui'", "'-apple-system'", "'sans-serif'");
  }
  return `[${entries.join(', ')}]`;
}

export interface CssExportOptions {
  modernCss?: boolean;
}

export function generateCssVariables(
  system: DesignSystemSpec,
  options: CssExportOptions = {},
): string {
  const modernCss = options.modernCss ?? true;
  const scaleSteps = computeTypeScale(system.typography);
  const foundation = system.foundation ?? buildFoundationTokens(system.mood);
  const dataViz = system.dataViz ?? buildDataVizPalette(system.light, system.dark);
  const alphaScales = system.alphaScales ?? buildAlphaScales(system.light, system.dark);
  const aaaSystem = optimizeSystemContrastWithReport(system, 'AAA').system;

  const displayStack = buildFontStackCss(
    system.typography.displayFont,
    'display',
    system.typography.displayFallback || 'auto',
    system.typography.scriptFallbacks,
  );
  const bodyStack = buildFontStackCss(
    system.typography.bodyFont,
    'body',
    system.typography.bodyFallback || 'auto',
    system.typography.scriptFallbacks,
  );
  const monoStack = buildFontStackCss(system.typography.monoFont, 'mono');
  const safeAxes = sanitizeCssAxes(system.typography.variableAxes);

  const typeVars = scaleSteps
    .map((s) => {
      const fluidVal = buildFluidClampSize(s.sizeRem, s.token, system.platform);
      return (
        `  --text-${s.token}: ${fluidVal}; /* desktop ${s.sizePx}px (${s.sizeRem}rem) */\n` +
        `  --text-${s.token}-lh: ${s.lineHeight};\n` +
        `  --text-${s.token}-ls: ${s.letterSpacing};\n` +
        `  --text-${s.token}-weight: ${s.fontWeight};`
      );
    })
    .join('\n');

  const spacingVars = Object.entries(foundation.spacing)
    .map(([k, v]) => `  --space-${k}: ${v};`)
    .join('\n');
  const radiiVars = Object.entries(foundation.radii)
    .map(([k, v]) => `  --radius-${k}: ${v};`)
    .join('\n');
  const containerVars = Object.entries(foundation.containerWidths)
    .map(([k, v]) => `  --container-${k}: ${v};`)
    .join('\n');
  const zIndexVars = Object.entries(foundation.zIndex)
    .map(([k, v]) => `  --z-${k}: ${v};`)
    .join('\n');

  const lightPresets =
    system.gradientPresets?.light ?? buildPaletteGradientPresets(system.light, 'light');
  const darkPresets =
    system.gradientPresets?.dark ?? buildPaletteGradientPresets(system.dark, 'dark');

  const lightPresetVars = lightPresets
    .map((g) => `  --gradient-${g.id}: ${g.css};`)
    .join('\n');
  const darkPresetVars = darkPresets
    .map((g) => `  --gradient-${g.id}: ${g.css};`)
    .join('\n');
  const presetUtilities = lightPresets
    .map(
      (g) => `.bg-gradient-${g.id} {\n  background: var(--gradient-${g.id});\n}`,
    )
    .join('\n\n');

  // Dim Dark Mode elevation ladder (softer charcoal for low-glare reading)
  const darkTint = deriveNeutralTint(hexToOklch(system.light.primary), system.neutralTemperature || 'auto');
  const dimCanvas = oklchToHex({ l: 0.215, c: darkTint.darkChroma, h: darkTint.hue });
  const dimSubtle = oklchToHex({ l: 0.245, c: darkTint.darkChroma, h: darkTint.hue });
  const dimSurface = oklchToHex({ l: 0.278, c: darkTint.darkChroma, h: darkTint.hue });
  const dimElevated = oklchToHex({ l: 0.318, c: darkTint.darkChroma * 0.96, h: darkTint.hue });
  const dimMuted = oklchToHex({ l: 0.362, c: darkTint.darkChroma * 0.92, h: darkTint.hue });

  const lightDarkHelperVars = ORDERED_SEMANTIC_KEYS.map(
    (key) =>
      `    ${formatCssVarName(key)}: light-dark(${formatOklchString(system.light[key])}, ${formatOklchString(system.dark[key])});`,
  ).join('\n');

  const modernCssBlock = modernCss
    ? `
/* Progressive Wide-Gamut CSS Color 4: Native OKLCH + Dynamic color-mix() */
@supports (color: oklch(0 0 0)) {
  :root {
${renderPaletteBlock(system.light, '    ', true)}
  }

  .dark {
${renderPaletteBlock(system.dark, '    ', true)}
  }
}

@supports (color: color-mix(in oklch, white, black)) {
  :root,
  .dark {
    --color-primary-hover-mix: color-mix(in oklch, var(--color-primary) 88%, var(--color-on-primary));
    --color-primary-tint-mix: color-mix(in oklch, var(--color-primary) 12%, var(--color-bg-surface));
    --color-surface-hover-mix: color-mix(in oklch, var(--color-text-primary) 6%, var(--color-bg-surface));
  }
}

/* Optional Zero-Boilerplate Automatic OS Theme (.auto-theme) via CSS light-dark() */
@supports (color: light-dark(white, black)) {
  .auto-theme {
    color-scheme: light dark;
${lightDarkHelperVars}
  }
}
`
    : '';

  const safeSystemName = safeCommentText(system.name);
  const safeScaleName = safeCommentText(system.typography.scaleName, 'Modular Scale');

  return `/* ==========================================================================
   ${safeSystemName} — Production Design System Tokens (OKLCH Calibrated v1.3)
   55 Semantic Tokens, Alpha/Overlay Scales, Fluid clamp() Typography,
   Data-Viz, Foundations, Native OKLCH/color-mix/light-dark, Dim Dark,
   OS High-Contrast (prefers-contrast + forced-colors) & Print Theme Layer
   ========================================================================== */

:root {
  color-scheme: light;

  /* Typography Families (Serif/Sans & Multilingual Script Fallbacks) */
  --font-display: ${displayStack};
  --font-body: ${bodyStack};
  --font-mono: ${monoStack};${safeAxes ? `\n  --font-display-axes: ${safeAxes};` : ''}

  /* Fluid Modular Type Scale (${safeScaleName}, base ${system.typography.baseSizePx}px, ${system.platform}) */
${typeVars}

  /* Core Layout & Spacing Scale (4px / 8px Rhythm) */
${spacingVars}

  /* Border Radii (${system.mood === 'auto' ? 'balanced' : system.mood} mood) */
${radiiVars}

  /* Container Widths */
${containerVars}

  /* Elevation Z-Index Layers */
${zIndexVars}

  /* Motion & Easing Tokens */
  --duration-fast: ${foundation.motion.durationFast};
  --duration-normal: ${foundation.motion.durationNormal};
  --duration-slow: ${foundation.motion.durationSlow};
  --ease-standard: ${foundation.motion.easeStandard};
  --ease-emphasized: ${foundation.motion.easeEmphasized};
  --ease-exit: ${foundation.motion.easeExit};

  /* Semantic Color Tokens — Light Mode (sRGB Hex Baseline) */
${renderPaletteBlock(system.light)}

  /* Radix / Material 3 Alpha, Scrim & State-Layer Tokens — Light Mode */
${renderAlphaCssVars(alphaScales.light)}

  /* CVD-Safe Data Visualization Palette (8 Series + Sequential + Diverging) — Light Mode */
${renderDataVizCssVars(dataViz.light)}

  /* Core Active Gradients — Light Mode (Brand Fill Decoupled from Hero Canvas Wash) */
  --gradient-brand: ${system.gradients.light.brand};
  --gradient-surface: ${system.gradients.light.surface};
  --gradient-hero: ${system.gradients.light.hero};
  --gradient-accent-border: ${system.gradients.light.accentBorder};

  /* 8 Perceptual OKLCH Gradient Presets — Light Mode */
${lightPresetVars}

  /* Theme Elevation & Focus Shadows — Light Mode */
  --shadow-surface-sm: ${system.shadows.light.surfaceSm};
  --shadow-surface-md: ${system.shadows.light.surfaceMd};
  --shadow-surface-lg: ${system.shadows.light.surfaceLg};
  --shadow-brand-glow: ${system.shadows.light.brandGlow};
  --shadow-focus-ring: ${system.shadows.light.focusRing};

  /* Primitive 50-950 Tonal Scales */
${renderScaleCssVars(system)}
}

.dark {
  color-scheme: dark;

  /* Semantic Color Tokens — Dark Mode (sRGB Hex Baseline) */
${renderPaletteBlock(system.dark)}

  /* Radix / Material 3 Alpha, Scrim & State-Layer Tokens — Dark Mode */
${renderAlphaCssVars(alphaScales.dark)}

  /* CVD-Safe Data Visualization Palette — Dark Mode */
${renderDataVizCssVars(dataViz.dark)}

  /* Core Active Gradients — Dark Mode */
  --gradient-brand: ${system.gradients.dark.brand};
  --gradient-surface: ${system.gradients.dark.surface};
  --gradient-hero: ${system.gradients.dark.hero};
  --gradient-accent-border: ${system.gradients.dark.accentBorder};

  /* 8 Perceptual OKLCH Gradient Presets — Dark Mode */
${darkPresetVars}

  /* Theme Elevation & Focus Shadows — Dark Mode */
  --shadow-surface-sm: ${system.shadows.dark.surfaceSm};
  --shadow-surface-md: ${system.shadows.dark.surfaceMd};
  --shadow-surface-lg: ${system.shadows.dark.surfaceLg};
  --shadow-brand-glow: ${system.shadows.dark.brandGlow};
  --shadow-focus-ring: ${system.shadows.dark.focusRing};
}

/* Softer Dim Dark Theme Variant (.dark.dark-dim) */
.dark.dark-dim,
.dark-dim {
  --color-bg-canvas: ${dimCanvas};
  --color-bg-subtle: ${dimSubtle};
  --color-bg-surface: ${dimSurface};
  --color-bg-elevated: ${dimElevated};
  --color-bg-muted: ${dimMuted};
}
${modernCssBlock}` + `
/* Automatic AAA High-Contrast Mode (OS prefers-contrast: more) */
@media (prefers-contrast: more) {
  :root {
    --color-primary: ${aaaSystem.light.primary};
    --color-primary-text: ${aaaSystem.light.primaryText};
    --color-secondary: ${aaaSystem.light.secondary};
    --color-secondary-text: ${aaaSystem.light.secondaryText};
    --color-text-primary: ${aaaSystem.light.textPrimary};
    --color-text-secondary: ${aaaSystem.light.textSecondary};
    --color-text-muted: ${aaaSystem.light.textMuted};
    --color-border-default: ${aaaSystem.light.borderStrong};
    --color-focus-ring: ${aaaSystem.light.focusRing};
  }
  .dark {
    --color-primary: ${aaaSystem.dark.primary};
    --color-primary-text: ${aaaSystem.dark.primaryText};
    --color-secondary: ${aaaSystem.dark.secondary};
    --color-secondary-text: ${aaaSystem.dark.secondaryText};
    --color-text-primary: ${aaaSystem.dark.textPrimary};
    --color-text-secondary: ${aaaSystem.dark.textSecondary};
    --color-text-muted: ${aaaSystem.dark.textMuted};
    --color-border-default: ${aaaSystem.dark.borderStrong};
    --color-focus-ring: ${aaaSystem.dark.focusRing};
  }
}

/* Windows High Contrast / Forced Colors Accessibility Layer */
@media (forced-colors: active) {
  :root,
  .dark {
    --color-bg-canvas: Canvas;
    --color-bg-surface: Canvas;
    --color-text-primary: CanvasText;
    --color-border-default: CanvasText;
    --color-focus-ring: Highlight;
  }
  .cs-btn-primary,
  .cs-btn-secondary,
  .cs-card,
  .cs-input,
  .cs-badge {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
  }
  .cs-btn-primary:focus-visible,
  .cs-btn-secondary:focus-visible,
  .cs-input:focus {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}

/* Custom Theme-Matched Gradient Utility Classes */
.bg-gradient-brand {
  background: var(--gradient-brand);
}

.bg-gradient-surface {
  background: var(--gradient-surface);
}

.bg-gradient-hero {
  background: var(--gradient-hero);
}

.bg-gradient-accent-border {
  background: var(--gradient-accent-border);
}

${presetUtilities}

/* Custom Theme-Matched Shadow Utility Classes */
.shadow-surface-sm {
  box-shadow: var(--shadow-surface-sm);
}

.shadow-surface-md {
  box-shadow: var(--shadow-surface-md);
}

.shadow-surface-lg {
  box-shadow: var(--shadow-surface-lg);
}

.shadow-brand-glow {
  box-shadow: var(--shadow-brand-glow);
}

.shadow-focus-ring {
  box-shadow: var(--shadow-focus-ring);
}

/* Production Component Token Presets */
.cs-btn-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: 0.625rem var(--space-4);
  border-radius: var(--radius-md);
  background: var(--color-primary);
  color: var(--color-on-primary);
  font-family: var(--font-body);
  font-size: var(--text-body-sm);
  font-weight: 600;
  border: 1px solid transparent;
  transition: background var(--duration-fast) var(--ease-standard), box-shadow var(--duration-fast) var(--ease-standard);
}
.cs-btn-primary:hover {
  background: var(--color-primary-hover);
}
.cs-btn-primary:focus-visible {
  outline: none;
  box-shadow: var(--shadow-focus-ring);
}

.cs-btn-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: 0.625rem var(--space-4);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  border: 1px solid var(--color-border-default);
  font-family: var(--font-body);
  font-size: var(--text-body-sm);
  font-weight: 600;
  transition: background var(--duration-fast) var(--ease-standard), border-color var(--duration-fast) var(--ease-standard);
}
.cs-btn-secondary:hover {
  background: var(--color-bg-subtle);
  border-color: var(--color-border-strong);
}

.cs-card {
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-surface-sm);
  padding: var(--space-6);
}

.cs-input {
  width: 100%;
  padding: 0.5625rem var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  border: 1px solid var(--color-border-default);
  font-family: var(--font-body);
  font-size: var(--text-body-sm);
  transition: border-color var(--duration-fast) var(--ease-standard), box-shadow var(--duration-fast) var(--ease-standard);
}
.cs-input:focus {
  outline: none;
  border-color: var(--color-focus-ring);
  box-shadow: var(--shadow-focus-ring);
}

.cs-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.2rem 0.6rem;
  border-radius: var(--radius-sm);
  background: var(--color-primary-subtle);
  color: var(--color-primary-text);
  font-size: var(--text-caption);
  font-weight: 600;
}

.cs-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-body-sm);
}
.cs-table th {
  text-align: left;
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--color-border-default);
  color: var(--color-text-muted);
  font-size: var(--text-caption);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.cs-table td {
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--color-border-subtle);
  color: var(--color-text-primary);
}

/* Dedicated Print / PDF Export Theme Layer (Paper-Safe High Contrast) */
@media print {
  :root,
  .dark {
    --color-bg-canvas: #FFFFFF;
    --color-bg-subtle: #F7F7F5;
    --color-bg-surface: #FFFFFF;
    --color-bg-elevated: #FFFFFF;
    --color-bg-muted: #EFEFED;
    --color-text-primary: #111111;
    --color-text-secondary: #333333;
    --color-text-muted: #555555;
    --color-border-subtle: #D8D8D4;
    --color-border-default: #B8B8B2;
    --color-border-strong: #666666;
    --shadow-surface-sm: none;
    --shadow-surface-md: none;
    --shadow-surface-lg: none;
    --shadow-brand-glow: none;
  }

  body {
    background: #FFFFFF !important;
    color: #111111 !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
}
`;
}

export function generateTailwindConfig(system: DesignSystemSpec): string {
  const scaleSteps = computeTypeScale(system.typography);
  const foundation = system.foundation ?? buildFoundationTokens(system.mood);

  const fontSizeEntries = scaleSteps
    .map(
      (s) =>
        `        '${s.token}': ['${s.sizeRem}rem', { lineHeight: '${s.lineHeight}', letterSpacing: '${s.letterSpacing}', fontWeight: '${s.fontWeight}' }],`,
    )
    .join('\n');

  const formatScaleObj = (scale: TonalScale) =>
    Object.entries(scale)
      .map(([k, v]) => `          ${k}: '${v}',`)
      .join('\n');

  const displayArray = buildTailwindFontArray(
    system.typography.displayFont,
    'display',
    system.typography.displayFallback || 'auto',
    system.typography.scriptFallbacks,
  );
  const bodyArray = buildTailwindFontArray(
    system.typography.bodyFont,
    'body',
    system.typography.bodyFallback || 'auto',
    system.typography.scriptFallbacks,
  );
  const monoArray = buildTailwindFontArray(system.typography.monoFont, 'mono');

  const radiiEntries = Object.entries(foundation.radii)
    .map(([k, v]) => `        '${k}': 'var(--radius-${k}, ${v})',`)
    .join('\n');

  const zIndexEntries = Object.entries(foundation.zIndex)
    .map(([k, v]) => `        '${k}': '${v}',`)
    .join('\n');

  const safeSystemName = safeCommentText(system.name);

  return `import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';

/**
 * ${safeSystemName} — Production Tailwind CSS Configuration (OKLCH Calibrated)
 * Supports dynamic Light/Dark mode via CSS variables (.dark class strategy),
 * decoupled solid button fills vs luminous link inks, 50-950 tonal scales,
 * CVD-safe data-viz tokens, modular typography with serif/script fallbacks,
 * foundation radii/z-index/motion tokens, and custom gradient & shadow utilities.
 */
const config: Config = {
  darkMode: 'class',
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
    './app/**/*.{js,ts,jsx,tsx}',
    './components/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Dynamic Semantic Tokens (automatically switch between Light & Dark)
        brand: {
          primary: 'var(--color-primary)',
          'primary-hover': 'var(--color-primary-hover)',
          'primary-active': 'var(--color-primary-active)',
          'on-primary': 'var(--color-on-primary)',
          'primary-text': 'var(--color-primary-text)',
          'primary-subtle': 'var(--color-primary-subtle)',
          'primary-border': 'var(--color-primary-border)',
          secondary: 'var(--color-secondary)',
          'secondary-hover': 'var(--color-secondary-hover)',
          'secondary-active': 'var(--color-secondary-active)',
          'on-secondary': 'var(--color-on-secondary)',
          'secondary-text': 'var(--color-secondary-text)',
          'secondary-subtle': 'var(--color-secondary-subtle)',
          'secondary-border': 'var(--color-secondary-border)',
          accent: 'var(--color-accent)',
          'accent-hover': 'var(--color-accent-hover)',
          'accent-active': 'var(--color-accent-active)',
          'on-accent': 'var(--color-on-accent)',
          'accent-text': 'var(--color-accent-text)',
          'accent-subtle': 'var(--color-accent-subtle)',
          'accent-border': 'var(--color-accent-border)',
        },
        overlay: {
          scrim: 'var(--surface-overlay)',
          glass: 'var(--glass-surface)',
          border: 'var(--border-alpha)',
          'hover-layer': 'var(--state-hover-alpha)',
          'pressed-layer': 'var(--state-pressed-alpha)',
        },
        surface: {
          canvas: 'var(--color-bg-canvas)',
          subtle: 'var(--color-bg-subtle)',
          DEFAULT: 'var(--color-bg-surface)',
          elevated: 'var(--color-bg-elevated)',
          muted: 'var(--color-bg-muted)',
        },
        ink: {
          primary: 'var(--color-text-primary)',
          secondary: 'var(--color-text-secondary)',
          muted: 'var(--color-text-muted)',
          disabled: 'var(--color-text-disabled)',
          inverse: 'var(--color-text-inverse)',
        },
        line: {
          subtle: 'var(--color-border-subtle)',
          DEFAULT: 'var(--color-border-default)',
          strong: 'var(--color-border-strong)',
          focus: 'var(--color-focus-ring)',
        },
        status: {
          success: 'var(--color-success)',
          'success-subtle': 'var(--color-success-subtle)',
          'success-border': 'var(--color-success-border)',
          'success-text': 'var(--color-success-text)',
          'on-success': 'var(--color-on-success)',
          warning: 'var(--color-warning)',
          'warning-subtle': 'var(--color-warning-subtle)',
          'warning-border': 'var(--color-warning-border)',
          'warning-text': 'var(--color-warning-text)',
          'on-warning': 'var(--color-on-warning)',
          error: 'var(--color-error)',
          'error-subtle': 'var(--color-error-subtle)',
          'error-border': 'var(--color-error-border)',
          'error-text': 'var(--color-error-text)',
          'on-error': 'var(--color-on-error)',
          info: 'var(--color-info)',
          'info-subtle': 'var(--color-info-subtle)',
          'info-border': 'var(--color-info-border)',
          'info-text': 'var(--color-info-text)',
          'on-info': 'var(--color-on-info)',
        },
        viz: {
          1: 'var(--viz-1)',
          2: 'var(--viz-2)',
          3: 'var(--viz-3)',
          4: 'var(--viz-4)',
          5: 'var(--viz-5)',
          6: 'var(--viz-6)',
          7: 'var(--viz-7)',
          8: 'var(--viz-8)',
        },
        // Full 50-950 OKLCH Primitive Ramps
        primaryScale: {
${formatScaleObj(system.scales.primary)}
        },
        secondaryScale: {
${formatScaleObj(system.scales.secondary)}
        },
        accentScale: {
${formatScaleObj(system.scales.accent)}
        },
        neutralScale: {
${formatScaleObj(system.scales.neutral)}
        },
      },
      fontFamily: {
        display: ${displayArray},
        sans: ${bodyArray},
        mono: ${monoArray},
      },
      fontSize: {
${fontSizeEntries}
      },
      borderRadius: {
${radiiEntries}
      },
      zIndex: {
${zIndexEntries}
      },
      transitionDuration: {
        fast: 'var(--duration-fast, ${foundation.motion.durationFast})',
        normal: 'var(--duration-normal, ${foundation.motion.durationNormal})',
        slow: 'var(--duration-slow, ${foundation.motion.durationSlow})',
      },
      transitionTimingFunction: {
        standard: 'var(--ease-standard, ${foundation.motion.easeStandard})',
        emphasized: 'var(--ease-emphasized, ${foundation.motion.easeEmphasized})',
        exit: 'var(--ease-exit, ${foundation.motion.easeExit})',
      },
      backgroundImage: {
        'theme-brand': 'var(--gradient-brand)',
        'theme-surface': 'var(--gradient-surface)',
        'theme-hero': 'var(--gradient-hero)',
        'theme-accent-border': 'var(--gradient-accent-border)',
        'theme-silk-brand': 'var(--gradient-silk-brand)',
        'theme-velvet-depth': 'var(--gradient-velvet-depth)',
        'theme-harmonic-horizon': 'var(--gradient-harmonic-horizon)',
        'theme-aurora-mesh': 'var(--gradient-aurora-mesh)',
        'theme-spotlight-hero': 'var(--gradient-spotlight-hero)',
        'theme-prism-edge': 'var(--gradient-prism-edge)',
        'theme-glass-surface': 'var(--gradient-glass-surface)',
        'theme-executive-canvas': 'var(--gradient-executive-canvas)',
      },
      boxShadow: {
        'surface-sm': 'var(--shadow-surface-sm)',
        'surface-md': 'var(--shadow-surface-md)',
        'surface-lg': 'var(--shadow-surface-lg)',
        'brand-glow': 'var(--shadow-brand-glow)',
        'focus-ring': 'var(--shadow-focus-ring)',
      },
    },
  },
  plugins: [
    plugin(({ addUtilities }) => {
      addUtilities({
        '.bg-gradient-brand': {
          background: 'var(--gradient-brand)',
        },
        '.bg-gradient-surface': {
          background: 'var(--gradient-surface)',
        },
        '.bg-gradient-hero': {
          background: 'var(--gradient-hero)',
        },
        '.bg-gradient-accent-border': {
          background: 'var(--gradient-accent-border)',
        },
        '.bg-gradient-silk-brand': {
          background: 'var(--gradient-silk-brand)',
        },
        '.bg-gradient-velvet-depth': {
          background: 'var(--gradient-velvet-depth)',
        },
        '.bg-gradient-harmonic-horizon': {
          background: 'var(--gradient-harmonic-horizon)',
        },
        '.bg-gradient-aurora-mesh': {
          background: 'var(--gradient-aurora-mesh)',
        },
        '.bg-gradient-spotlight-hero': {
          background: 'var(--gradient-spotlight-hero)',
        },
        '.bg-gradient-prism-edge': {
          background: 'var(--gradient-prism-edge)',
        },
        '.bg-gradient-glass-surface': {
          background: 'var(--gradient-glass-surface)',
        },
        '.bg-gradient-executive-canvas': {
          background: 'var(--gradient-executive-canvas)',
        },
        '.shadow-elevation-sm': {
          boxShadow: 'var(--shadow-surface-sm)',
        },
        '.shadow-elevation-md': {
          boxShadow: 'var(--shadow-surface-md)',
        },
        '.shadow-elevation-lg': {
          boxShadow: 'var(--shadow-surface-lg)',
        },
        '.shadow-elevation-brand': {
          boxShadow: 'var(--shadow-brand-glow)',
        },
        '.ring-theme-focus': {
          boxShadow: 'var(--shadow-focus-ring)',
        },
      });
    }),
  ],
};

export default config;
`;
}

/**
 * Generates a standards-compliant W3C Design Tokens Community Group (DTCG 2025.10) JSON file
 * with native OKLCH metadata, semantic-to-primitive `{alias}` references, and alpha scales
 * compatible with Figma Variables, Tokens Studio, Style Dictionary v4+, Terrazzo, iOS & Android.
 */
export function generateDtcgTokensJson(system: DesignSystemSpec): string {
  const scaleSteps = computeTypeScale(system.typography);
  const foundation = system.foundation ?? buildFoundationTokens(system.mood);
  const dataViz = system.dataViz ?? buildDataVizPalette(system.light, system.dark);
  const alphaScales = system.alphaScales ?? buildAlphaScales(system.light, system.dark);

  const mapModeColors = (palette: ModePalette) => {
    const out: Record<
      string,
      {
        $value: string;
        $type: 'color';
        $description: string;
        $extensions: { 'com.chromaspec': { oklch: string; colorSpace: 'oklch' } };
      }
    > = {};
    for (const key of ORDERED_SEMANTIC_KEYS) {
      const okStr = formatOklchString(palette[key]);
      out[key] = {
        $value: palette[key],
        $type: 'color',
        $description: `${formatCssVarName(key)} (${okStr})`,
        $extensions: {
          'com.chromaspec': {
            oklch: okStr,
            colorSpace: 'oklch',
          },
        },
      };
    }
    return out;
  };

  const mapScale = (scale: TonalScale) => {
    const out: Record<
      string,
      { $value: string; $type: 'color'; $extensions: { 'com.chromaspec': { oklch: string } } }
    > = {};
    for (const [step, hex] of Object.entries(scale)) {
      out[step] = {
        $value: hex,
        $type: 'color',
        $extensions: { 'com.chromaspec': { oklch: formatOklchString(hex) } },
      };
    }
    return out;
  };

  const mapAlphaMode = (alpha: AlphaModeTokens) => ({
    primary: Object.fromEntries(
      Object.entries(alpha.primaryAlpha).map(([k, v]) => [k, { $value: v, $type: 'color' }]),
    ),
    neutral: Object.fromEntries(
      Object.entries(alpha.neutralAlpha).map(([k, v]) => [k, { $value: v, $type: 'color' }]),
    ),
    surfaceOverlay: { $value: alpha.surfaceOverlay, $type: 'color' },
    glassSurface: { $value: alpha.glassSurface, $type: 'color' },
    borderAlpha: { $value: alpha.borderAlpha, $type: 'color' },
    stateHoverAlpha: { $value: alpha.stateHoverAlpha, $type: 'color' },
    statePressedAlpha: { $value: alpha.statePressedAlpha, $type: 'color' },
  });

  const mapVizMode = (modeViz: { categorical: string[]; sequential: string[]; diverging: string[] }) => ({
    categorical: Object.fromEntries(
      modeViz.categorical.map((hex, i) => [`series-${i + 1}`, { $value: hex, $type: 'color' }]),
    ),
    sequential: Object.fromEntries(
      modeViz.sequential.map((hex, i) => [`step-${i + 1}`, { $value: hex, $type: 'color' }]),
    ),
    diverging: Object.fromEntries(
      modeViz.diverging.map((hex, i) => [`step-${i + 1}`, { $value: hex, $type: 'color' }]),
    ),
  });

  const dtcg = {
    $schema: 'https://www.designtokens.org/tr/2025.10/format/',
    $description: `${system.name} — W3C DTCG 2025.10 Design Tokens (ChromaSpec OKLCH Engine v1.3)`,
    color: {
      light: mapModeColors(system.light),
      dark: mapModeColors(system.dark),
      alias: {
        actionPrimary: { $value: '{color.light.primary}', $type: 'color', $description: 'Primary CTA alias' },
        actionPrimaryHover: { $value: '{color.light.primaryHover}', $type: 'color' },
        actionPrimaryText: { $value: '{color.light.onPrimary}', $type: 'color' },
        surfaceCanvas: { $value: '{color.light.bgCanvas}', $type: 'color' },
        surfaceCard: { $value: '{color.light.bgSurface}', $type: 'color' },
        inkPrimary: { $value: '{color.light.textPrimary}', $type: 'color' },
        inkMuted: { $value: '{color.light.textMuted}', $type: 'color' },
        borderInput: { $value: '{color.light.borderDefault}', $type: 'color' },
        focusRing: { $value: '{color.light.focusRing}', $type: 'color' },
      },
      scale: {
        primary: mapScale(system.scales.primary),
        secondary: mapScale(system.scales.secondary),
        accent: mapScale(system.scales.accent),
        neutral: mapScale(system.scales.neutral),
      },
      alpha: {
        light: mapAlphaMode(alphaScales.light),
        dark: mapAlphaMode(alphaScales.dark),
      },
      dataViz: {
        light: mapVizMode(dataViz.light),
        dark: mapVizMode(dataViz.dark),
      },
    },
    typography: {
      fontFamily: {
        display: {
          $value: buildFontStackCss(
            system.typography.displayFont,
            'display',
            system.typography.displayFallback || 'auto',
            system.typography.scriptFallbacks,
          ),
          $type: 'fontFamily',
        },
        body: {
          $value: buildFontStackCss(
            system.typography.bodyFont,
            'body',
            system.typography.bodyFallback || 'auto',
            system.typography.scriptFallbacks,
          ),
          $type: 'fontFamily',
        },
        mono: {
          $value: buildFontStackCss(system.typography.monoFont, 'mono'),
          $type: 'fontFamily',
        },
      },
      scale: Object.fromEntries(
        scaleSteps.map((s) => [
          s.token,
          {
            $type: 'typography',
            $value: {
              fontFamily: `{typography.fontFamily.${s.fontRole}}`,
              fontSize: `${s.sizeRem}rem`,
              fontWeight: s.fontWeight,
              lineHeight: s.lineHeight,
              letterSpacing: s.letterSpacing,
            },
            $description: s.usage,
          },
        ]),
      ),
    },
    spacing: Object.fromEntries(
      Object.entries(foundation.spacing).map(([k, v]) => [k, { $value: v, $type: 'dimension' }]),
    ),
    borderRadius: Object.fromEntries(
      Object.entries(foundation.radii).map(([k, v]) => [k, { $value: v, $type: 'dimension' }]),
    ),
    containerWidth: Object.fromEntries(
      Object.entries(foundation.containerWidths).map(([k, v]) => [k, { $value: v, $type: 'dimension' }]),
    ),
    zIndex: Object.fromEntries(
      Object.entries(foundation.zIndex).map(([k, v]) => [k, { $value: v, $type: 'number' }]),
    ),
    motion: {
      duration: {
        fast: { $value: foundation.motion.durationFast, $type: 'duration' },
        normal: { $value: foundation.motion.durationNormal, $type: 'duration' },
        slow: { $value: foundation.motion.durationSlow, $type: 'duration' },
      },
      easing: {
        standard: { $value: foundation.motion.easeStandard, $type: 'cubicBezier' },
        emphasized: { $value: foundation.motion.easeEmphasized, $type: 'cubicBezier' },
        exit: { $value: foundation.motion.easeExit, $type: 'cubicBezier' },
      },
    },
    shadow: {
      light: Object.fromEntries(
        Object.entries(system.shadows.light).map(([k, v]) => [k, { $value: v, $type: 'shadow' }]),
      ),
      dark: Object.fromEntries(
        Object.entries(system.shadows.dark).map(([k, v]) => [k, { $value: v, $type: 'shadow' }]),
      ),
    },
  };

  return JSON.stringify(dtcg, null, 2);
}

/**
 * Generates a Tailwind CSS v4 CSS-first `@theme` stylesheet (`theme-v4.css`).
 */
export function generateTailwindV4ThemeCss(system: DesignSystemSpec): string {
  const scaleSteps = computeTypeScale(system.typography);
  const foundation = system.foundation ?? buildFoundationTokens(system.mood);
  const displayStack = buildFontStackCss(
    system.typography.displayFont,
    'display',
    system.typography.displayFallback || 'auto',
    system.typography.scriptFallbacks,
  );
  const bodyStack = buildFontStackCss(
    system.typography.bodyFont,
    'body',
    system.typography.bodyFallback || 'auto',
    system.typography.scriptFallbacks,
  );
  const monoStack = buildFontStackCss(system.typography.monoFont, 'mono');

  const semanticMappings = ORDERED_SEMANTIC_KEYS.map((key) => {
    const cssVar = formatCssVarName(key);
    const shortName = cssVar.replace(/^--color-/, '');
    return `  --color-${shortName}: var(${cssVar});`;
  }).join('\n');

  const textMappings = scaleSteps
    .map(
      (s) =>
        `  --text-${s.token}: var(--text-${s.token}, ${s.sizeRem}rem);\n` +
        `  --text-${s.token}--line-height: ${s.lineHeight};`,
    )
    .join('\n');

  const radiiMappings = Object.entries(foundation.radii)
    .map(([k, v]) => `  --radius-${k}: var(--radius-${k}, ${v});`)
    .join('\n');

  const vizMappings = Array.from({ length: 8 }, (_, i) => `  --color-viz-${i + 1}: var(--viz-${i + 1});`).join('\n');

  const safeSystemName = safeCommentText(system.name);

  return `/* ==========================================================================
   ${safeSystemName} — Tailwind CSS v4 CSS-First @theme Configuration
   Import alongside tokens.css in your main stylesheet (globals.css / index.css)
   ========================================================================== */

@import "tailwindcss";
@import "./tokens.css";

@custom-variant dark (&:where(.dark, .dark *));

@theme inline {
  /* Typography Families */
  --font-display: ${displayStack};
  --font-sans: ${bodyStack};
  --font-mono: ${monoStack};

  /* Semantic Color Tokens (Light / Dark Reactive via tokens.css) */
${semanticMappings}

  /* Alpha & Overlay Utilities */
  --color-overlay-scrim: var(--surface-overlay);
  --color-overlay-glass: var(--glass-surface);
  --color-border-alpha: var(--border-alpha);

  /* CVD-Safe Data Visualization Series */
${vizMappings}

  /* Fluid Type Scale */
${textMappings}

  /* Border Radii */
${radiiMappings}

  /* Elevation Shadows */
  --shadow-surface-sm: var(--shadow-surface-sm);
  --shadow-surface-md: var(--shadow-surface-md);
  --shadow-surface-lg: var(--shadow-surface-lg);
  --shadow-brand-glow: var(--shadow-brand-glow);
}
`;
}

/**
 * Generates a 1-click shadcn/ui CSS variable adapter (`shadcn-theme.css`)
 * mapping ChromaSpec OKLCH tokens directly onto shadcn/ui semantic roles.
 */
export function generateShadcnCssVariables(system: DesignSystemSpec): string {
  const foundation = system.foundation ?? buildFoundationTokens(system.mood);
  const dataViz = system.dataViz ?? buildDataVizPalette(system.light, system.dark);

  const mapMode = (p: ModePalette, viz: string[]) => `  --background: ${p.bgCanvas};
  --foreground: ${p.textPrimary};
  --card: ${p.bgSurface};
  --card-foreground: ${p.textPrimary};
  --popover: ${p.bgElevated};
  --popover-foreground: ${p.textPrimary};
  --primary: ${p.primary};
  --primary-foreground: ${p.onPrimary};
  --secondary: ${p.secondarySubtle};
  --secondary-foreground: ${p.secondaryText};
  --muted: ${p.bgSubtle};
  --muted-foreground: ${p.textMuted};
  --accent: ${p.accentSubtle};
  --accent-foreground: ${p.accentText};
  --destructive: ${p.error};
  --destructive-foreground: ${p.onError};
  --border: ${p.borderDefault};
  --input: ${p.borderDefault};
  --ring: ${p.focusRing};
  --chart-1: ${viz[0]};
  --chart-2: ${viz[1]};
  --chart-3: ${viz[2]};
  --chart-4: ${viz[3]};
  --chart-5: ${viz[4]};
  --sidebar: ${p.bgSubtle};
  --sidebar-foreground: ${p.textPrimary};
  --sidebar-primary: ${p.primary};
  --sidebar-primary-foreground: ${p.onPrimary};
  --sidebar-accent: ${p.primarySubtle};
  --sidebar-accent-foreground: ${p.primaryText};
  --sidebar-border: ${p.borderSubtle};
  --sidebar-ring: ${p.focusRing};`;

  const safeSystemName = safeCommentText(system.name);

  return `/* ==========================================================================
   ${safeSystemName} — shadcn/ui & Radix UI Semantic Variable Adapter
   Drop into app/globals.css (compatible with shadcn/ui Tailwind v3 & v4)
   ========================================================================== */

:root {
  --radius: ${foundation.radii.md};
${mapMode(system.light, dataViz.light.categorical)}
}

.dark {
${mapMode(system.dark, dataViz.dark.categorical)}
}
`;
}

function hexToSwiftRgbTuple(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  return `(${(r / 255).toFixed(4)}, ${(g / 255).toFixed(4)}, ${(b / 255).toFixed(4)})`;
}

/**
 * Generates native Apple SwiftUI adaptive Light/Dark Color & Radius tokens (`ChromaTokens.swift`)
 * compatible with iOS, iPadOS, tvOS, visionOS (UIKit) and macOS (AppKit).
 */
export function generateSwiftUiTokens(system: DesignSystemSpec): string {
  const foundation = system.foundation ?? buildFoundationTokens(system.mood);
  const safeName = safeCommentText(system.name, 'ChromaSpec');

  const colorProps = ORDERED_SEMANTIC_KEYS.map((key) => {
    const lightHex = normalizeHex(system.light[key]);
    const darkHex = normalizeHex(system.dark[key]);
    return `    public static let ${key} = adaptive(
        light: ${hexToSwiftRgbTuple(lightHex)}, // ${lightHex}
        dark: ${hexToSwiftRgbTuple(darkHex)}    // ${darkHex}
    )`;
  }).join('\n');

  const parsePx = (v: string) => {
    const n = parseFloat(v);
    if (!Number.isFinite(n)) return 8;
    if (v.endsWith('rem')) return Math.round(n * 16);
    if (v.endsWith('px')) return Math.round(n);
    return Math.round(n);
  };

  return `// ==========================================================================
// ${safeName} — SwiftUI Adaptive Design System Tokens (OKLCH Calibrated)
// ==========================================================================

import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

public enum ChromaColor {
    private static func adaptive(
        light: (Double, Double, Double),
        dark: (Double, Double, Double)
    ) -> Color {
        #if canImport(UIKit)
        return Color(UIColor { traits in
            let c = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: c.0, green: c.1, blue: c.2, alpha: 1.0)
        })
        #elseif canImport(AppKit)
        return Color(NSColor(name: nil) { appearance in
            let isDark = appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
            let c = isDark ? dark : light
            return NSColor(srgbRed: c.0, green: c.1, blue: c.2, alpha: 1.0)
        })
        #else
        return Color(red: light.0, green: light.1, blue: light.2)
        #endif
    }

${colorProps}
}

public enum ChromaRadius {
    public static let sm: CGFloat = ${parsePx(foundation.radii.sm)}
    public static let md: CGFloat = ${parsePx(foundation.radii.md)}
    public static let lg: CGFloat = ${parsePx(foundation.radii.lg)}
    public static let xl: CGFloat = ${parsePx(foundation.radii.xl)}
    public static let full: CGFloat = 9999
}

public enum ChromaFont {
    public static let displayFamily = "${sanitizeFontFamilyName(system.typography.displayFont)}"
    public static let bodyFamily = "${sanitizeFontFamilyName(system.typography.bodyFont)}"
    public static let monoFamily = "${sanitizeFontFamilyName(system.typography.monoFont)}"
}
`;
}

function hexToKotlinColor(hex: string): string {
  const clean = normalizeHex(hex).slice(1);
  return `Color(0xFF${clean})`;
}

/**
 * Generates native Android Jetpack Compose Material 3 ColorScheme & extended tokens (`ChromaTheme.kt`).
 */
export function generateComposeTokens(system: DesignSystemSpec): string {
  const safeName = system.name.replace(/[^a-zA-Z0-9\s-]/g, '').trim() || 'ChromaSpec';
  const l = system.light;
  const d = system.dark;

  return `// ==========================================================================
// ${safeName} — Jetpack Compose Material 3 ColorScheme (OKLCH Calibrated)
// ==========================================================================

package com.designsystem.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

val ChromaLightColorScheme = lightColorScheme(
    primary = ${hexToKotlinColor(l.primary)},
    onPrimary = ${hexToKotlinColor(l.onPrimary)},
    primaryContainer = ${hexToKotlinColor(l.primarySubtle)},
    onPrimaryContainer = ${hexToKotlinColor(l.primaryText)},
    secondary = ${hexToKotlinColor(l.secondary)},
    onSecondary = ${hexToKotlinColor(l.onSecondary)},
    secondaryContainer = ${hexToKotlinColor(l.secondarySubtle)},
    onSecondaryContainer = ${hexToKotlinColor(l.secondaryText)},
    tertiary = ${hexToKotlinColor(l.accent)},
    onTertiary = ${hexToKotlinColor(l.onAccent)},
    tertiaryContainer = ${hexToKotlinColor(l.accentSubtle)},
    onTertiaryContainer = ${hexToKotlinColor(l.accentText)},
    background = ${hexToKotlinColor(l.bgCanvas)},
    onBackground = ${hexToKotlinColor(l.textPrimary)},
    surface = ${hexToKotlinColor(l.bgSurface)},
    onSurface = ${hexToKotlinColor(l.textPrimary)},
    surfaceVariant = ${hexToKotlinColor(l.bgSubtle)},
    onSurfaceVariant = ${hexToKotlinColor(l.textSecondary)},
    outline = ${hexToKotlinColor(l.borderDefault)},
    outlineVariant = ${hexToKotlinColor(l.borderSubtle)},
    error = ${hexToKotlinColor(l.error)},
    onError = ${hexToKotlinColor(l.onError)},
    errorContainer = ${hexToKotlinColor(l.errorSubtle)},
    onErrorContainer = ${hexToKotlinColor(l.errorText)},
)

val ChromaDarkColorScheme = darkColorScheme(
    primary = ${hexToKotlinColor(d.primary)},
    onPrimary = ${hexToKotlinColor(d.onPrimary)},
    primaryContainer = ${hexToKotlinColor(d.primarySubtle)},
    onPrimaryContainer = ${hexToKotlinColor(d.primaryText)},
    secondary = ${hexToKotlinColor(d.secondary)},
    onSecondary = ${hexToKotlinColor(d.onSecondary)},
    secondaryContainer = ${hexToKotlinColor(d.secondarySubtle)},
    onSecondaryContainer = ${hexToKotlinColor(d.secondaryText)},
    tertiary = ${hexToKotlinColor(d.accent)},
    onTertiary = ${hexToKotlinColor(d.onAccent)},
    tertiaryContainer = ${hexToKotlinColor(d.accentSubtle)},
    onTertiaryContainer = ${hexToKotlinColor(d.accentText)},
    background = ${hexToKotlinColor(d.bgCanvas)},
    onBackground = ${hexToKotlinColor(d.textPrimary)},
    surface = ${hexToKotlinColor(d.bgSurface)},
    onSurface = ${hexToKotlinColor(d.textPrimary)},
    surfaceVariant = ${hexToKotlinColor(d.bgSubtle)},
    onSurfaceVariant = ${hexToKotlinColor(d.textSecondary)},
    outline = ${hexToKotlinColor(d.borderDefault)},
    outlineVariant = ${hexToKotlinColor(d.borderSubtle)},
    error = ${hexToKotlinColor(d.error)},
    onError = ${hexToKotlinColor(d.onError)},
    errorContainer = ${hexToKotlinColor(d.errorSubtle)},
    onErrorContainer = ${hexToKotlinColor(d.errorText)},
)

@Immutable
data class ChromaExtendedColors(
    val primaryText: Color,
    val primaryBorder: Color,
    val success: Color,
    val successSubtle: Color,
    val successText: Color,
    val warning: Color,
    val warningSubtle: Color,
    val warningText: Color,
    val info: Color,
    val infoSubtle: Color,
    val infoText: Color,
)

val LightExtendedColors = ChromaExtendedColors(
    primaryText = ${hexToKotlinColor(l.primaryText)},
    primaryBorder = ${hexToKotlinColor(l.primaryBorder)},
    success = ${hexToKotlinColor(l.success)},
    successSubtle = ${hexToKotlinColor(l.successSubtle)},
    successText = ${hexToKotlinColor(l.successText)},
    warning = ${hexToKotlinColor(l.warning)},
    warningSubtle = ${hexToKotlinColor(l.warningSubtle)},
    warningText = ${hexToKotlinColor(l.warningText)},
    info = ${hexToKotlinColor(l.info)},
    infoSubtle = ${hexToKotlinColor(l.infoSubtle)},
    infoText = ${hexToKotlinColor(l.infoText)},
)

val DarkExtendedColors = ChromaExtendedColors(
    primaryText = ${hexToKotlinColor(d.primaryText)},
    primaryBorder = ${hexToKotlinColor(d.primaryBorder)},
    success = ${hexToKotlinColor(d.success)},
    successSubtle = ${hexToKotlinColor(d.successSubtle)},
    successText = ${hexToKotlinColor(d.successText)},
    warning = ${hexToKotlinColor(d.warning)},
    warningSubtle = ${hexToKotlinColor(d.warningSubtle)},
    warningText = ${hexToKotlinColor(d.warningText)},
    info = ${hexToKotlinColor(d.info)},
    infoSubtle = ${hexToKotlinColor(d.infoSubtle)},
    infoText = ${hexToKotlinColor(d.infoText)},
)

val LocalChromaExtendedColors = staticCompositionLocalOf { LightExtendedColors }

@Composable
fun ChromaTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val colorScheme = if (darkTheme) ChromaDarkColorScheme else ChromaLightColorScheme
    val extended = if (darkTheme) DarkExtendedColors else LightExtendedColors
    CompositionLocalProvider(LocalChromaExtendedColors provides extended) {
        MaterialTheme(colorScheme = colorScheme, content = content)
    }
}
`;
}

/**
 * Generates a single-file / zero-build drop-in HTML <head> snippet containing
 * Google Fonts <link> tags + minified <style id="chromaspec-tokens"> block.
 */
export function generateInlineStyleSnippet(system: DesignSystemSpec): string {
  const fontsHref = buildGoogleFontsHref(system.typography);
  const fullCss = generateCssVariables(system, { modernCss: true });
  // Safe CSS minification: strip block comments, neutralize tag-closing characters, & collapse excess whitespace
  const minifiedCss = fullCss
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/[<>]/g, '')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s*([{:;,}])\s*/g, '$1')
    .trim();

  const escapedFontsHref = fontsHref.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const fontTags = fontsHref
    ? `<link rel="preconnect" href="https://fonts.googleapis.com" />\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n<link rel="stylesheet" href="${escapedFontsHref}" />\n`
    : '';

  const safeSystemName = safeCommentText(system.name);
  return `<!-- ${safeSystemName} - Zero-Build Inline Design Tokens (Paste inside <head>) -->\n${fontTags}<style id="chromaspec-tokens">${minifiedCss}</style>\n`;
}

export function generateMarkdownSpec(system: DesignSystemSpec): string {
  const audit = auditDesignSystem(system);
  const typeSteps = computeTypeScale(system.typography);
  const foundation = system.foundation ?? buildFoundationTokens(system.mood);
  const dataViz = system.dataViz ?? buildDataVizPalette(system.light, system.dark);
  const neutralTint = deriveNeutralTint(hexToOklch(system.light.primary), system.neutralTemperature || 'auto');
  const tailwindCode = generateTailwindConfig(system);
  const cssVarsCode = generateCssVariables(system);

  const taxonomyMd = PRODUCTION_COLOR_TAXONOMY.map(
    (g, idx) =>
      `### ${idx + 1}. ${g.title} (${g.tokenCount})\n` +
      `- **Purpose:** ${g.purpose}\n` +
      `- **Required Roles:** ${g.roles.join(', ')}\n` +
      `- **Light / Dark Adaptation:** ${g.lightDarkBehavior}`,
  ).join('\n\n');

  const reasoningMd = system.reasoning
    .map((r) => {
      const lightVal = system.light[r.tokenKey];
      const darkVal = system.dark[r.tokenKey];
      return (
        `### ${r.role} (\`${formatCssVarName(r.tokenKey)}\`)\n` +
        `- **Category:** ${r.category} | **Light:** \`${lightVal}\` (${formatOklchString(lightVal)}) | **Dark:** \`${darkVal}\` (${formatOklchString(darkVal)})\n` +
        `- **Why this color:** ${r.summary}\n` +
        `- **Light Mode Logic:** ${r.lightModeLogic}\n` +
        `- **Dark Mode Logic:** ${r.darkModeLogic}\n` +
        `- **UI/UX Application Rule:** ${r.uxGuidance}`
      );
    })
    .join('\n\n');

  const tokenTableRows = ORDERED_SEMANTIC_KEYS.map(
    (key) =>
      `| \`${formatCssVarName(key)}\` | \`${system.light[key]}\` | \`${system.dark[key]}\` |`,
  ).join('\n');

  const typeRows = typeSteps
    .map(
      (s) =>
        `| \`${s.token}\` | ${s.fontRole} | ${s.sizeRem}rem (${s.sizePx}px) | ${s.lineHeight} | ${s.letterSpacing} | ${s.fontWeight} | ${s.usage} |`,
    )
    .join('\n');

  const auditRows = audit.items
    .map(
      (item) =>
        `| ${item.mode === 'light' ? 'Light' : 'Dark'} | ${item.label} | \`${item.fgHex}\` on \`${item.bgHex}\` | **${item.contrast.ratio}:1** | **Lc ${item.contrast.apcaLc}** | ${item.contrast.grade} |`,
    )
    .join('\n');

  const vizRows = dataViz.light.categorical
    .map((lightHex, idx) => `| Series ${idx + 1} (\`--viz-${idx + 1}\`) | \`${lightHex}\` | \`${dataViz.dark.categorical[idx]}\` |`)
    .join('\n');

  const platformLabel =
    system.platform === 'web-mobile'
      ? 'Web + Mobile (Cross-Platform)'
      : system.platform === 'web-saas'
        ? 'Web Application / SaaS'
        : 'Mobile Application (iOS & Android)';

  const scriptFallbackLine =
    system.typography.scriptFallbacks && system.typography.scriptFallbacks.length > 0
      ? `\n- **Multilingual Script Fallbacks:** ${system.typography.scriptFallbacks.map((f) => `\`${f}\``).join(', ')}`
      : '';

  return `# ${system.name} — Production Design System Specification

> **Platform Target:** ${platformLabel}  
> **Neutral Family:** ${neutralTint.familyName} (${system.neutralTemperature || 'auto'} mode)  
> **Active Gradients:** Brand \`${system.selectedBrandGradientId || 'silk-brand'}\` · Hero Canvas \`${system.selectedHeroGradientId || 'aurora-mesh'}\`  
> **Product Brief:** ${system.projectBrief || 'Modern production web and mobile application.'}  
> **Accessibility Verification:** ${audit.overallPassAA}/${audit.overallTotal} pairs pass WCAG AA (${audit.lightPassAAA}/${audit.lightTotal} Light AAA · ${audit.darkPassAAA}/${audit.darkTotal} Dark AAA · APCA Lc reported)

## Executive Design Strategy

${system.strategySummary}

---

## Part 1: Color Taxonomy for Production Web & Mobile Applications

Modern production applications (Stripe, Linear, Apple HIG, Material 3, GitHub Primer) never stop at 4–5 brand colors. A resilient system requires **6 distinct color layers** so every surface, border, typography weight, and feedback banner adapts smoothly across Light and Dark modes:

${taxonomyMd}

---

## Part 2: Color-by-Color Design Reasoning

Every token below was selected using perceptual OKLCH math, 60-30-10 color distribution, ${neutralTint.familyName} neutral harmony, dark-mode elevation physics (decoupling solid CTA fills from luminous link inks), and verified WCAG 2.1 + APCA luminance contrast:

${reasoningMd}

---

## Part 3: Complete Semantic Token Matrix (Light & Dark)

| CSS Variable | Light Mode | Dark Mode |
| :--- | :--- | :--- |
${tokenTableRows}

---

## Part 4: CVD-Safe Data Visualization Palette (8 Categorical + Sequential + Diverging)

| Series Token | Light Mode | Dark Mode |
| :--- | :--- | :--- |
${vizRows}

- **Sequential (Light):** ${dataViz.light.sequential.map((h) => `\`${h}\``).join(' → ')}
- **Sequential (Dark):** ${dataViz.dark.sequential.map((h) => `\`${h}\``).join(' → ')}
- **Diverging (Light):** ${dataViz.light.diverging.map((h) => `\`${h}\``).join(' → ')}

---

## Part 5: Typography Pairing, Fallbacks & Modular Scale

- **Display / Headings:** \`${buildFontStackCss(system.typography.displayFont, 'display', system.typography.displayFallback || 'auto', system.typography.scriptFallbacks)}\`
- **Body / UI Controls:** \`${buildFontStackCss(system.typography.bodyFont, 'body', system.typography.bodyFallback || 'auto', system.typography.scriptFallbacks)}\`
- **Data / Code / Tabular Figures:** \`${buildFontStackCss(system.typography.monoFont, 'mono')}\`${scriptFallbackLine}
- **Scale Ratio:** ${system.typography.scaleName} (Base \`${system.typography.baseSizePx}px\`)
- **Pairing Rationale:** ${system.typography.pairingReasoning}
- **Mobile & Responsive Guidance:** ${system.typography.mobileGuidance}

| Token | Family Role | Size | Line Height | Tracking | Weight | Intended Usage |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${typeRows}

---

## Part 6: Core Foundation Tokens (Spacing, Radii, Breakpoints, Z-Index & Motion)

- **Spacing Scale:** ${Object.entries(foundation.spacing).map(([k, v]) => `\`--space-${k}: ${v}\``).join(' · ')}
- **Border Radii:** ${Object.entries(foundation.radii).map(([k, v]) => `\`--radius-${k}: ${v}\``).join(' · ')}
- **Container Widths:** ${Object.entries(foundation.containerWidths).map(([k, v]) => `\`${k}: ${v}\``).join(' · ')}
- **Breakpoints:** ${Object.entries(foundation.breakpoints).map(([k, v]) => `\`${k}: ${v}\``).join(' · ')}
- **Z-Index Layers:** ${Object.entries(foundation.zIndex).map(([k, v]) => `\`${k}: ${v}\``).join(' · ')}
- **Motion:** Fast \`${foundation.motion.durationFast}\` · Normal \`${foundation.motion.durationNormal}\` · Slow \`${foundation.motion.durationSlow}\` · Standard \`${foundation.motion.easeStandard}\`

---

## Part 7: Automated WCAG 2.1 AA/AAA & APCA (WCAG 3) Contrast Audit

| Mode | Token Pair | Swatches | WCAG 2.1 | APCA Lc | Rating |
| :--- | :--- | :--- | :--- | :--- | :--- |
${auditRows}

---

## Part 8: Perceptual OKLCH Gradient Suite (8 Presets) & Elevation Shadows

Brand CTA fills (\`--gradient-brand\`) are cleanly decoupled from Atmospheric Hero canvas washes (\`--gradient-hero\`) so white-on-brand buttons and editorial page canvases never overwrite each other:

### Light Mode Gradient Presets
${(system.gradientPresets?.light ?? buildPaletteGradientPresets(system.light, 'light'))
  .map((g) => `- **${g.name}** (\`.bg-gradient-${g.id}\` · ${g.category} — ${g.usage}): \`${g.css}\``)
  .join('\n')}

### Dark Mode Gradient Presets
${(system.gradientPresets?.dark ?? buildPaletteGradientPresets(system.dark, 'dark'))
  .map((g) => `- **${g.name}** (\`.bg-gradient-${g.id}\` · ${g.category} — ${g.usage}): \`${g.css}\``)
  .join('\n')}

### Elevation Shadow Utilities
- Light \`.shadow-surface-sm / md / lg\`: \`${system.shadows.light.surfaceSm}\` · \`${system.shadows.light.surfaceMd}\`
- Dark \`.shadow-surface-sm / md / lg\`: \`${system.shadows.dark.surfaceSm}\` · \`${system.shadows.dark.surfaceMd}\`
- Brand Glow: Light \`${system.shadows.light.brandGlow}\` · Dark \`${system.shadows.dark.brandGlow}\`

---

## Part 9: Complete Tailwind Configuration (\`tailwind.config.ts\`)

\`\`\`ts
${tailwindCode.trim()}
\`\`\`

---

## Part 10: Ready-to-Use CSS Variables, Component Presets & Print Layer (\`tokens.css\`)

\`\`\`css
${cssVarsCode.trim()}
\`\`\`
`;
}

