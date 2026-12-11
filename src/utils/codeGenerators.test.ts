import test from 'node:test';
import assert from 'node:assert/strict';
import { STARTER_PRESETS } from '../data/presets';
import { buildDesignSystemFromSeeds } from './colorEngine';
import {
  generateComposeTokens,
  generateCssVariables,
  generateDtcgTokensJson,
  generateInlineStyleSnippet,
  generateMarkdownSpec,
  generateShadcnCssVariables,
  generateSwiftUiTokens,
  generateTailwindConfig,
  generateTailwindV4ThemeCss,
} from './codeGenerators';

test('generateCssVariables outputs light :root, .dark, primary-text, gradients, shadows, foundation, data-viz, presets, and @media print', () => {
  const sys = buildDesignSystemFromSeeds({
    name: 'Multilingual Studio',
    projectBrief: 'Gujarati and Hindi audio transcription workbench',
    platform: 'web-saas',
    mood: 'editorial',
    neutralTemperature: 'warm',
    seeds: {
      primary: '#0F766E',
      usePrimary: true,
      secondary: '#1D4ED8',
      useSecondary: false,
      accent: '#D97706',
      useAccent: false,
      harmony: 'auto',
    },
    typography: {
      displayFont: 'Fraunces',
      bodyFont: 'Work Sans',
      monoFont: 'JetBrains Mono',
      scriptFallbacks: ['Noto Sans Gujarati', 'Noto Sans Devanagari'],
      variableAxes: '"opsz" 72, "SOFT" 50',
    },
  });

  const css = generateCssVariables(sys);
  assert.ok(css.includes(':root {'));
  assert.ok(css.includes('.dark {'));
  assert.ok(css.includes('--color-primary:'));
  assert.ok(css.includes('--color-primary-text:'));
  assert.ok(css.includes('--color-error:'));
  assert.ok(css.includes('--color-warning:'));
  assert.ok(css.includes('.bg-gradient-brand'));
  assert.ok(css.includes('.shadow-brand-glow'));
  // Serif fallback + multilingual scripts + variable axes + per-step tokens
  assert.ok(css.includes("Georgia, 'Times New Roman', serif"));
  assert.ok(css.includes("'Noto Sans Gujarati'"));
  assert.ok(css.includes('--font-display-axes:'));
  assert.ok(css.includes('--text-display-xl-lh:'));
  // Foundation, 8-series Data-Viz, component presets & @media print
  assert.ok(css.includes('--space-4:'));
  assert.ok(css.includes('--radius-md:'));
  assert.ok(css.includes('--z-modal:'));
  assert.ok(css.includes('--viz-1:') && css.includes('--viz-8:'));
  assert.ok(css.includes('.cs-btn-primary'));
  assert.ok(css.includes('@media print'));
});

test('generateTailwindConfig outputs complete Tailwind config with serif fallbacks, viz, foundation, and utility plugin', () => {
  const tw = generateTailwindConfig(STARTER_PRESETS[0]);
  assert.ok(tw.includes("darkMode: 'class'"));
  assert.ok(tw.includes('brand: {'));
  assert.ok(tw.includes("'primary-text': 'var(--color-primary-text)'"));
  assert.ok(tw.includes('status: {'));
  assert.ok(tw.includes('viz: {'));
  assert.ok(tw.includes('borderRadius: {'));
  assert.ok(tw.includes('zIndex: {'));
  assert.ok(tw.includes('backgroundImage: {'));
  assert.ok(tw.includes('boxShadow: {'));
  assert.ok(tw.includes('addUtilities({'));
  assert.ok(tw.includes("'.bg-gradient-brand'"));
  assert.ok(tw.includes("'.shadow-elevation-lg'"));
});

test('generateDtcgTokensJson produces valid W3C DTCG / Figma Variables JSON', () => {
  const raw = generateDtcgTokensJson(STARTER_PRESETS[0]);
  const parsed = JSON.parse(raw);
  assert.ok(parsed.$schema || parsed.$extensions);
  assert.equal(parsed.color.light.primary.$type, 'color');
  assert.ok(parsed.color.light.primary.$value.startsWith('#'));
  assert.equal(parsed.color.dark.bgCanvas.$type, 'color');
  assert.ok(parsed.color.dataViz.light.categorical['series-1'].$value.startsWith('#'));
  assert.ok(parsed.spacing['4'].$value);
  assert.ok(parsed.borderRadius.md.$value);
});

test('generateMarkdownSpec includes taxonomy, OKLCH reasoning, APCA Lc WCAG table, Data-Viz, Foundation, and code blocks', () => {
  const md = generateMarkdownSpec(STARTER_PRESETS[0]);
  assert.ok(md.includes('## Part 1: Color Taxonomy for Production Web & Mobile Applications'));
  assert.ok(md.includes('## Part 2: Color-by-Color Design Reasoning'));
  assert.ok(md.includes('oklch('));
  assert.ok(md.includes('## Part 7: Automated WCAG 2.1 AA/AAA'));
  assert.ok(md.includes('APCA Lc'));
  assert.ok(md.includes('Data Visualization'));
  assert.ok(md.includes('Foundation'));
  assert.ok(md.includes('```ts'));
  assert.ok(md.includes('```css'));
  assert.ok(md.includes('Error / Destructive Feedback'));
  assert.ok(md.includes('Warning / Caution Feedback'));
});

test('code generators emit all 55 tokens in .auto-theme, neutralize comment breakouts, support SwiftUI macOS+iOS, expand 3-digit hex in Compose, and harden inline-style', () => {
  const sys = buildDesignSystemFromSeeds({
    name: 'Evil */ Name --> <script>',
    projectBrief: 'Cross-platform web + mobile product',
    platform: 'web-mobile',
    mood: 'technical',
    seeds: {
      primary: '#1D4ED8',
      usePrimary: true,
      secondary: '#0F766E',
      useSecondary: true,
      accent: '#D97706',
      useAccent: true,
      harmony: 'auto',
    },
  });

  // 1. All 55 semantic tokens must appear inside .auto-theme light-dark() block
  const css = generateCssVariables(sys);
  const autoBlockMatch = css.match(/\.auto-theme\s*\{([\s\S]*?)\}/);
  assert.ok(autoBlockMatch, 'Expected .auto-theme block');
  const autoLightDarkCount = (autoBlockMatch[1].match(/light-dark\(/g) || []).length;
  assert.equal(autoLightDarkCount, 55, `Expected 55 light-dark() rules in .auto-theme, got ${autoLightDarkCount}`);

  // 2. Comment breakouts neutralized across CSS, Tailwind v3/v4, shadcn, SwiftUI
  for (const artifact of [css, generateTailwindConfig(sys), generateTailwindV4ThemeCss(sys), generateShadcnCssVariables(sys), generateSwiftUiTokens(sys)]) {
    assert.equal(artifact.includes('Evil */'), false);
  }

  // 3. SwiftUI supports both UIKit (iOS) and AppKit (macOS) without unconditional UIColor helper
  const swift = generateSwiftUiTokens(sys);
  assert.ok(swift.includes('#if canImport(UIKit)'));
  assert.ok(swift.includes('#elseif canImport(AppKit)'));
  assert.equal(swift.includes('private static func dynamic(light: UIColor'), false);

  // 4. Compose expands 3-digit hex cleanly to 0xFFRRGGBB
  const shortHexSys = structuredClone(sys);
  shortHexSys.light.primary = '#0f8';
  const kotlin = generateComposeTokens(shortHexSys);
  assert.ok(kotlin.includes('Color(0xFF00FF88)'));

  // 5. Inline style escapes HTML comment & Google Fonts &amp; and strips </style>
  const inline = generateInlineStyleSnippet(sys);
  assert.equal(inline.includes('Evil */ Name -->'), false);
  assert.equal(inline.includes('</style><script>'), false);
  assert.ok(inline.includes('&amp;display=swap'));
});
