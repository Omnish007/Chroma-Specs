import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyNeutralTemperatureToSystem,
  applySelectedGradientPreset,
  auditDesignSystem,
  autoFixSystemContrast,
  buildDataVizPalette,
  buildDesignSystemFromSeeds,
  buildFontStackCss,
  buildFoundationTokens,
  buildPaletteGradientPresets,
  calibrateDarkBackgroundLadder,
  computeTypeScale,
  deriveNeutralTint,
  derivePaletteSeedsFromColors,
  ensureContrast,
  evaluateContrast,
  fixSingleAuditPair,
  formatOklchString,
  generateTonalScale,
  getApcaContrast,
  getContrastRatio,
  hexToOklch,
  inferFontGenericFallback,
  interpolateOklchStops,
  normalizeHex,
  oklchToHex,
  optimizeSystemContrastWithReport,
  synthesizeDynamicSeedsFromBrief,
} from './colorEngine';

test('normalizeHex handles 3-digit, 6-digit, and invalid strings', () => {
  assert.equal(normalizeHex('#abc'), '#AABBCC');
  assert.equal(normalizeHex('1d4ed8'), '#1D4ED8');
  assert.equal(normalizeHex('not-a-color', '#112233'), '#112233');
});

test('OKLCH <-> Hex round-trip preserves perceptual color accurately', () => {
  const samples = ['#1D4ED8', '#0F766E', '#9A3412', '#4338CA', '#15803D', '#0F172A'];
  for (const hex of samples) {
    const oklch = hexToOklch(hex);
    const back = oklchToHex(oklch);
    // Contrast ratio between original and round-tripped hex should be ~1.00
    assert.ok(getContrastRatio(hex, back) <= 1.02, `Expected ${hex} ~= ${back}`);
    assert.ok(formatOklchString(hex).startsWith('oklch('));
  }
});

test('WCAG contrast math matches reference values', () => {
  assert.equal(getContrastRatio('#000000', '#FFFFFF'), 21);
  assert.equal(getContrastRatio('#FFFFFF', '#FFFFFF'), 1);

  const high = evaluateContrast('#0F172A', '#FFFFFF');
  assert.equal(high.aaNormal, true);
  assert.equal(high.aaaNormal, true);
  assert.equal(high.grade, 'AAA');

  const low = evaluateContrast('#CBD5E1', '#FFFFFF');
  assert.equal(low.aaNormal, false);
  assert.equal(low.grade, 'Fail');
});

test('ensureContrast fixes failing foregrounds to pass target WCAG ratio in OKLCH', () => {
  const fixedLight = ensureContrast('#FACC15', '#FFFFFF', 4.5, 'darker');
  assert.ok(getContrastRatio(fixedLight, '#FFFFFF') >= 4.5);

  const fixedDark = ensureContrast('#1E3A8A', '#111318', 4.5, 'lighter');
  assert.ok(getContrastRatio(fixedDark, '#111318') >= 4.5);
});

test('generateTonalScale creates 11 stops ordered from light to dark', () => {
  const scale = generateTonalScale('#2563EB');
  assert.equal(Object.keys(scale).length, 11);
  assert.ok(getContrastRatio(scale[50], scale[950]) > 14);
});

test('buildDesignSystemFromSeeds produces 100% AA-compliant Light & Dark systems across extreme seeds', () => {
  const extremeSeeds = ['#FACC15', '#DB2777', '#0F172A', '#15803D', '#9A3412', '#06B6D4'];

  for (const primary of extremeSeeds) {
    const sys = buildDesignSystemFromSeeds({
      name: `System ${primary}`,
      projectBrief: 'Production web & mobile SaaS workspace.',
      platform: 'web-mobile',
      mood: 'institutional',
      seeds: {
        primary,
        usePrimary: true,
        secondary: '#475569',
        useSecondary: false,
        accent: '#D97706',
        useAccent: false,
        harmony: 'auto',
      },
    });

    const audit = auditDesignSystem(sys);
    assert.equal(
      audit.overallPassAA,
      audit.overallTotal,
      `Expected 100% AA pass for seed ${primary}, got ${audit.overallPassAA}/${audit.overallTotal}`,
    );
    // Dark mode primary CTA should keep crisp readable text and decoupled primaryText for dark surfaces
    assert.ok(getContrastRatio(sys.dark.onPrimary, sys.dark.primary) >= 4.5);
    assert.ok(getContrastRatio(sys.dark.primaryText, sys.dark.bgSurface) >= 4.5);
    assert.ok(sys.reasoning.length >= 11);
  }
});

test('autoFixSystemContrast repairs intentionally broken contrast tokens', () => {
  const sys = buildDesignSystemFromSeeds({
    name: 'Broken Contrast Test',
    projectBrief: 'Test app',
    platform: 'web-saas',
    seeds: {
      primary: '#1D4ED8',
      usePrimary: true,
      secondary: '#0F766E',
      useSecondary: false,
      accent: '#D97706',
      useAccent: false,
      harmony: 'analogous',
    },
  });

  sys.light.textMuted = '#D1D5DB';
  sys.dark.errorText = '#450A0A';
  sys.dark.primaryText = '#1E293B';

  const brokenAudit = auditDesignSystem(sys);
  assert.ok(brokenAudit.overallPassAA < brokenAudit.overallTotal);

  const repaired = autoFixSystemContrast(sys, 'AA');
  const repairedAudit = auditDesignSystem(repaired);
  assert.equal(repairedAudit.overallPassAA, repairedAudit.overallTotal);
});

test('computeTypeScale generates strictly descending heading sizes', () => {
  const steps = computeTypeScale({
    displayFont: 'Plus Jakarta Sans',
    bodyFont: 'DM Sans',
    monoFont: 'JetBrains Mono',
    baseSizePx: 16,
    scaleRatio: 1.25,
    scaleName: 'Major Third',
    pairingReasoning: 'Clean contrast.',
    mobileGuidance: '16px body floor.',
  });

  assert.equal(steps.length, 10);
  assert.ok(steps[0].sizePx > steps[1].sizePx);
  assert.ok(steps[1].sizePx > steps[2].sizePx);
  assert.equal(steps.find((s) => s.token === 'body')?.sizePx, 16);
});

test('optimizeSystemContrastWithReport achieves 100% WCAG AAA across extreme seeds & adversarial mid-tone breaks', () => {
  const sys = buildDesignSystemFromSeeds({
    name: 'Adversarial AAA Test',
    projectBrief: 'High-contrast fintech app',
    platform: 'web-mobile',
    mood: 'vibrant',
    seeds: {
      primary: '#FACC15', // luminous yellow brand
      usePrimary: true,
      secondary: '#06B6D4',
      useSecondary: true,
      accent: '#F97316',
      useAccent: true,
      harmony: 'split-complementary',
    },
  });

  // Deliberately break multiple light & dark tokens including mid-luminance subtle surfaces
  sys.light.textMuted = '#D1D5DB';
  sys.light.errorSubtle = '#F29999'; // mid-luminance dead zone for AAA
  sys.light.errorText = '#E11D48';
  sys.dark.primary = '#7C3AED';
  sys.dark.onPrimary = '#1E1B4B'; // terrible dark-on-dark
  sys.dark.warningSubtle = '#785A28'; // mid-luminance dead zone in dark mode
  sys.dark.focusRing = '#242938';

  const { system: aaaSystem, report } = optimizeSystemContrastWithReport(sys, 'AAA');
  const afterAudit = auditDesignSystem(aaaSystem);

  assert.equal(afterAudit.overallPassAA, afterAudit.overallTotal, 'All pairs must pass AA');
  assert.equal(
    afterAudit.lightPassAAA + afterAudit.darkPassAAA,
    afterAudit.overallTotal,
    `Expected 100% AAA pass (${afterAudit.overallTotal}/${afterAudit.overallTotal}), got ${afterAudit.lightPassAAA + afterAudit.darkPassAAA}`,
  );
  assert.equal(report.alreadyCompliant, false);
  assert.ok(report.changes.length >= 5, 'Should report itemized token changes');
  assert.equal(report.afterPassAAA, report.totalPairs);

  // Calling AAA optimize a second time should report alreadyCompliant = true with 0 diffs
  const secondPass = optimizeSystemContrastWithReport(aaaSystem, 'AAA');
  assert.equal(secondPass.report.alreadyCompliant, true);
  assert.equal(secondPass.report.changes.length, 0);
});

test('fixSingleAuditPair repairs only the targeted pair without disturbing unrelated tokens', () => {
  const sys = buildDesignSystemFromSeeds({
    name: 'Single Pair Test',
    projectBrief: 'SaaS app',
    platform: 'web-saas',
    seeds: {
      primary: '#1D4ED8',
      usePrimary: true,
      secondary: '#0F766E',
      useSecondary: false,
      accent: '#D97706',
      useAccent: false,
      harmony: 'analogous',
    },
  });

  sys.light.textMuted = '#CBD5E1'; // fails AA
  const originalPrimary = sys.light.primary;
  const audit = auditDesignSystem(sys);
  const failingItem = audit.items.find((i) => i.mode === 'light' && i.fgToken === 'textMuted');
  assert.ok(failingItem);
  assert.equal(failingItem.contrast.aaNormal, false);

  const { system: fixed, report } = fixSingleAuditPair(sys, failingItem, 'AAA');
  assert.equal(fixed.light.primary, originalPrimary, 'Unrelated primary token must remain unchanged');
  assert.ok(getContrastRatio(fixed.light.textMuted, fixed.light.bgCanvas) >= 7.0);
  assert.equal(report.changes.length, 1);
});

test('buildDesignSystemFromSeeds produces strictly ascending low-chroma dark elevation ladders across all 5 hue families', () => {
  const familySeeds = [
    { hex: '#FFFFFF', expectedFamily: 'Pure Graphite' },
    { hex: '#453435', expectedFamily: 'Pure Graphite' },
    { hex: '#9A3412', expectedFamily: 'Warm Obsidian Stone' },
    { hex: '#15803D', expectedFamily: 'Mineral Slate' },
    { hex: '#1D4ED8', expectedFamily: 'Midnight Slate' },
    { hex: '#7C3AED', expectedFamily: 'Cosmic Obsidian' },
  ];

  for (const { hex, expectedFamily } of familySeeds) {
    const tint = deriveNeutralTint(hexToOklch(hex));
    assert.equal(tint.familyName, expectedFamily, `Expected ${hex} -> ${expectedFamily}, got ${tint.familyName}`);

    const sys = buildDesignSystemFromSeeds({
      name: `Dark Ladder ${hex}`,
      projectBrief: 'EdTech & SaaS platform',
      platform: 'web-mobile',
      mood: 'institutional',
      seeds: {
        primary: hex,
        usePrimary: true,
        secondary: '#453435',
        useSecondary: false,
        accent: '#D97706',
        useAccent: false,
        harmony: 'auto',
      },
    });

    const c = hexToOklch(sys.dark.bgCanvas);
    const sub = hexToOklch(sys.dark.bgSubtle);
    const surf = hexToOklch(sys.dark.bgSurface);
    const elev = hexToOklch(sys.dark.bgElevated);
    const muted = hexToOklch(sys.dark.bgMuted);

    // Optical bounds: never crushed pure black (< 0.155), never washed-out gray (> 0.198)
    assert.ok(c.l >= 0.155 && c.l <= 0.198, `bgCanvas L out of range for ${hex}: ${c.l}`);
    // Strictly ascending elevation steps
    assert.ok(sub.l >= c.l + 0.02, `bgSubtle must step up cleanly from bgCanvas for ${hex}`);
    assert.ok(surf.l >= sub.l + 0.02, `bgSurface must step up cleanly from bgSubtle for ${hex}`);
    assert.ok(elev.l >= surf.l + 0.028, `bgElevated must step up cleanly from bgSurface for ${hex}`);
    assert.ok(muted.l >= elev.l + 0.028, `bgMuted must step up cleanly from bgElevated for ${hex}`);

    // Low neutral chroma prevents swampy/neon dark mode tints
    for (const step of [c, sub, surf, elev, muted]) {
      assert.ok(step.c <= 0.014, `Neutral dark surface chroma too high (${step.c}) for ${hex}`);
    }

    // Idempotence: calibrating an already healthy dark palette leaves surfaces untouched
    const recalibrated = calibrateDarkBackgroundLadder(sys.dark, hex);
    assert.equal(recalibrated.bgCanvas, sys.dark.bgCanvas);
    assert.equal(recalibrated.bgSurface, sys.dark.bgSurface);
    assert.equal(recalibrated.bgElevated, sys.dark.bgElevated);
  }
});

test('calibrateDarkBackgroundLadder repairs crushed pure black, inverted stacks, and over-saturated swamp dark backgrounds', () => {
  const base = buildDesignSystemFromSeeds({
    name: 'Repair Test',
    projectBrief: 'SaaS analytics',
    platform: 'web-saas',
    seeds: {
      primary: '#15803D',
      usePrimary: true,
      secondary: '#0F766E',
      useSecondary: false,
      accent: '#D97706',
      useAccent: false,
      harmony: 'auto',
    },
  });

  // Case 1: Pure #000000 crushed OLED black + identical surfaces
  const crushed = calibrateDarkBackgroundLadder(
    { ...base.dark, bgCanvas: '#000000', bgSubtle: '#050505', bgSurface: '#0A0A0A' },
    '#15803D',
  );
  assert.ok(hexToOklch(crushed.bgCanvas).l >= 0.165);
  assert.ok(hexToOklch(crushed.bgSurface).l > hexToOklch(crushed.bgCanvas).l + 0.04);

  // Case 2: Inverted dark ladder (bgCanvas lighter than bgSurface)
  const inverted = calibrateDarkBackgroundLadder(
    { ...base.dark, bgCanvas: '#1E293B', bgSurface: '#0F172A' },
    '#1D4ED8',
  );
  assert.ok(hexToOklch(inverted.bgSurface).l > hexToOklch(inverted.bgCanvas).l + 0.04);

  // Case 3: Over-saturated swamp green dark canvas + neon alert well
  const swampy = calibrateDarkBackgroundLadder(
    { ...base.dark, bgCanvas: '#063B24', bgSurface: '#0B4F32', successSubtle: '#00AA44' },
    '#15803D',
  );
  assert.ok(hexToOklch(swampy.bgCanvas).c <= 0.012);
  assert.ok(hexToOklch(swampy.bgSurface).c <= 0.012);
  assert.ok(hexToOklch(swampy.successSubtle).c <= 0.048);
  assert.ok(hexToOklch(swampy.successSubtle).l <= 0.28);
});

test('synthesizeDynamicSeedsFromBrief generates distinct domain palettes and fresh variations dynamically', () => {
  const fintech0 = synthesizeDynamicSeedsFromBrief(
    'B2B enterprise treasury banking and multi-currency payments ledger',
    'institutional',
    'auto',
    0,
  );
  const climate0 = synthesizeDynamicSeedsFromBrief(
    'Sustainable solar energy climate carbon impact dashboard',
    'vibrant',
    'auto',
    0,
  );
  const luxury0 = synthesizeDynamicSeedsFromBrief(
    'Editorial architectural fashion atelier and bespoke skincare boutique',
    'editorial',
    'auto',
    0,
  );

  // Distinct domains produce distinct primary seeds
  assert.notEqual(fintech0.primary, climate0.primary);
  assert.notEqual(fintech0.primary, luxury0.primary);
  assert.notEqual(climate0.primary, luxury0.primary);

  // Incrementing variation synthesizes genuinely fresh non-static palettes
  const fintech1 = synthesizeDynamicSeedsFromBrief(
    'B2B enterprise treasury banking and multi-currency payments ledger',
    'institutional',
    'auto',
    1,
  );
  const fintech2 = synthesizeDynamicSeedsFromBrief(
    'B2B enterprise treasury banking and multi-currency payments ledger',
    'institutional',
    'auto',
    2,
  );
  assert.notEqual(fintech0.primary, fintech1.primary);
  assert.notEqual(fintech1.primary, fintech2.primary);
});

test('interpolateOklchStops preserves midpoint chroma across complementary pairs without gray dead zone', () => {
  const stops = interpolateOklchStops('#2563EB', '#D97706', 5, 0.015);
  assert.equal(stops.length, 5);
  const mid = hexToOklch(stops[2]);
  assert.ok(mid.c >= 0.12, `Expected vivid OKLCH midpoint chroma >= 0.12, got ${mid.c}`);
});

test('buildPaletteGradientPresets creates 8 matched Light & Dark presets and applySelectedGradientPreset updates active tokens', () => {
  const sys = buildDesignSystemFromSeeds({
    name: 'Gradient Suite Test',
    projectBrief: 'Modern EdTech platform',
    platform: 'web-mobile',
    mood: 'vibrant',
    seeds: {
      primary: '#2563EB',
      usePrimary: true,
      secondary: '#0D9488',
      useSecondary: true,
      accent: '#D97706',
      useAccent: true,
      harmony: 'auto',
    },
  });

  const lightPresets = buildPaletteGradientPresets(sys.light, 'light');
  const darkPresets = buildPaletteGradientPresets(sys.dark, 'dark');
  assert.equal(lightPresets.length, 8);
  assert.equal(darkPresets.length, 8);
  assert.equal(sys.gradientPresets?.light.length, 8);
  assert.equal(sys.gradientPresets?.dark.length, 8);
  assert.equal(sys.selectedGradientId, 'silk-brand');

  const velvetLight = lightPresets.find((g) => g.id === 'velvet-depth');
  assert.ok(velvetLight);
  assert.ok(velvetLight.stops.length >= 4);

  const switched = applySelectedGradientPreset(sys, 'velvet-depth');
  assert.equal(switched.selectedGradientId, 'velvet-depth');
  assert.equal(switched.selectedBrandGradientId, 'velvet-depth');
  assert.equal(switched.gradients.light.brand, velvetLight.css);
  assert.notEqual(switched.gradients.light.brand, sys.gradients.light.brand);

  // Decoupled hero preset: selecting spotlight-hero must update --gradient-hero WITHOUT overwriting --gradient-brand
  const heroSwitched = applySelectedGradientPreset(switched, 'spotlight-hero');
  assert.equal(heroSwitched.selectedHeroGradientId, 'spotlight-hero');
  assert.equal(heroSwitched.selectedBrandGradientId, 'velvet-depth');
  assert.equal(heroSwitched.gradients.light.brand, velvetLight.css);
  assert.notEqual(heroSwitched.gradients.light.hero, heroSwitched.gradients.light.brand);
});

test('APCA Lc, neutralTemperature override, serif/script fallbacks, Foundation, Data-Viz, and derivePaletteSeedsFromColors', () => {
  // 1. APCA Lc contrast polarity & magnitude
  const darkOnLight = getApcaContrast('#141413', '#FFFFFF');
  const lightOnDark = getApcaContrast('#F8FAFC', '#11141B');
  assert.ok(darkOnLight > 90, `Expected dark-on-light APCA Lc > 90, got ${darkOnLight}`);
  assert.ok(lightOnDark < -90, `Expected light-on-dark APCA Lc < -90, got ${lightOnDark}`);
  const ev = evaluateContrast('#141413', '#FFFFFF');
  assert.ok(typeof ev.apcaLc === 'number' && ev.apcaLc > 90);

  // 2. Neutral temperature override: cool teal primary + warm ivory paper
  const warmTint = deriveNeutralTint(hexToOklch('#0F766E'), 'warm');
  assert.equal(warmTint.familyName, 'Warm Obsidian Stone');
  assert.equal(warmTint.temp, 'warm');

  const coolSys = buildDesignSystemFromSeeds({
    name: 'Editorial Teal Paper',
    projectBrief: 'Editorial portrait photography studio',
    platform: 'web-mobile',
    mood: 'editorial',
    neutralTemperature: 'warm',
    seeds: {
      primary: '#0F766E',
      usePrimary: true,
      secondary: '#7C2D12',
      useSecondary: false,
      accent: '#D97706',
      useAccent: false,
      harmony: 'auto',
    },
  });
  assert.equal(coolSys.neutralTemperature, 'warm');
  assert.ok(hexToOklch(coolSys.dark.bgCanvas).h >= 40 && hexToOklch(coolSys.dark.bgCanvas).h <= 95);

  const switchedToCool = applyNeutralTemperatureToSystem(coolSys, 'cool');
  assert.equal(switchedToCool.neutralTemperature, 'cool');
  assert.notEqual(switchedToCool.dark.bgCanvas, coolSys.dark.bgCanvas);

  // 3. Serif fallback auto-detection & multilingual script fallbacks
  assert.equal(inferFontGenericFallback('Fraunces'), 'serif');
  assert.equal(inferFontGenericFallback('Space Grotesk'), 'sans-serif');
  const frauncesStack = buildFontStackCss('Fraunces', 'display', 'auto', ['Noto Sans Gujarati']);
  assert.ok(frauncesStack.includes('Georgia'));
  assert.ok(frauncesStack.includes('serif'));
  assert.ok(frauncesStack.includes("'Noto Sans Gujarati'"));

  // 4. Foundation tokens & 8-series Data-Viz
  const foundation = buildFoundationTokens('editorial');
  assert.equal(foundation.spacing['4'], '1rem');
  assert.ok(foundation.radii.md && foundation.motion.durationNormal && foundation.zIndex.modal);
  const viz = buildDataVizPalette(coolSys.light, coolSys.dark);
  assert.equal(viz.light.categorical.length, 8);
  assert.equal(viz.dark.categorical.length, 8);
  assert.equal(viz.light.sequential.length, 5);
  assert.equal(viz.light.diverging.length, 5);

  // 5. Derive seeds from extracted colors
  const derived = derivePaletteSeedsFromColors(['#0F766E', '#D97706', '#1E3A8A', '#F7F4EE']);
  assert.ok(derived.primary.startsWith('#'));
  assert.equal(derived.neutralTemperature, 'warm');
});

test('fixSingleAuditPair handles onAccent/accent, brand subtle containers, Hover+Active states, and rebuilds scales/alphaScales', () => {
  const sys = buildDesignSystemFromSeeds({
    name: 'Single Pair Sync Test',
    projectBrief: 'SaaS workflow platform',
    platform: 'web-saas',
    mood: 'vibrant',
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

  // 1. Break light.onSecondary on mid-luminance light.secondary at AAA so fill must shift & Hover/Active sync
  const brokenSec = structuredClone(sys);
  brokenSec.light.secondary = '#0D9488';
  brokenSec.light.onSecondary = '#FFFFFF';
  const secAudit = auditDesignSystem(brokenSec);
  const secItem = secAudit.items.find((i) => i.mode === 'light' && i.fgToken === 'onSecondary' && i.bgToken === 'secondary');
  assert.ok(secItem);
  assert.equal(secItem.contrast.aaaNormal, false);

  const { system: fixedSec } = fixSingleAuditPair(brokenSec, secItem, 'AAA');
  assert.ok(getContrastRatio(fixedSec.light.onSecondary, fixedSec.light.secondary) >= 7.0);
  assert.notEqual(fixedSec.light.secondary, brokenSec.light.secondary);
  assert.notEqual(fixedSec.light.secondaryHover, brokenSec.light.secondaryHover);
  assert.notEqual(fixedSec.light.secondaryActive, brokenSec.light.secondaryActive);

  // 1b. Direct onAccent/accent item at AAA shifts fill and syncs accentHover + accentActive
  const brokenAccent = structuredClone(sys);
  brokenAccent.light.accent = '#C26A1B';
  brokenAccent.light.onAccent = '#FFFFFF';
  const { system: fixedAccent } = fixSingleAuditPair(
    brokenAccent,
    {
      ...secItem,
      id: 'light-btn-accent-label',
      fgToken: 'onAccent',
      bgToken: 'accent',
      fgHex: brokenAccent.light.onAccent,
      bgHex: brokenAccent.light.accent,
      contrast: evaluateContrast(brokenAccent.light.onAccent, brokenAccent.light.accent),
    },
    'AAA',
  );
  assert.ok(getContrastRatio(fixedAccent.light.onAccent, fixedAccent.light.accent) >= 7.0);
  assert.notEqual(fixedAccent.light.accent, brokenAccent.light.accent);
  assert.notEqual(fixedAccent.light.accentHover, brokenAccent.light.accentHover);
  assert.notEqual(fixedAccent.light.accentActive, brokenAccent.light.accentActive);

  // 2. Break light.primaryText on light.primarySubtle (mid-luminance subtle dead zone for AAA)
  const brokenSubtle = structuredClone(sys);
  brokenSubtle.light.primarySubtle = '#93C5FD';
  brokenSubtle.light.primaryText = '#2563EB';
  const subtleAudit = auditDesignSystem(brokenSubtle);
  const subtleItem = subtleAudit.items.find((i) => i.mode === 'light' && i.fgToken === 'primaryText' && i.bgToken === 'primarySubtle');
  assert.ok(subtleItem);
  assert.equal(subtleItem.contrast.aaaNormal, false);

  const { system: fixedSubtle } = fixSingleAuditPair(brokenSubtle, subtleItem, 'AAA');
  assert.ok(getContrastRatio(fixedSubtle.light.primaryText, fixedSubtle.light.primarySubtle) >= 7.0);

  // 3. Break light.onPrimary on mid-luminance light.primary at AAA and confirm primaryHover/primaryActive + scales + alphaScales sync
  const brokenPrimary = structuredClone(sys);
  brokenPrimary.light.primary = '#3B82F6';
  brokenPrimary.light.onPrimary = '#FFFFFF';
  const priAudit = auditDesignSystem(brokenPrimary);
  const priItem = priAudit.items.find((i) => i.mode === 'light' && i.fgToken === 'onPrimary' && i.bgToken === 'primary');
  assert.ok(priItem);
  const { system: fixedPrimary } = fixSingleAuditPair(brokenPrimary, priItem, 'AAA');
  assert.ok(getContrastRatio(fixedPrimary.light.onPrimary, fixedPrimary.light.primary) >= 7.0);
  assert.notEqual(fixedPrimary.light.primary, brokenPrimary.light.primary);
  assert.notEqual(fixedPrimary.light.primaryHover, brokenPrimary.light.primaryHover);
  assert.notEqual(fixedPrimary.light.primaryActive, brokenPrimary.light.primaryActive);
  assert.ok(fixedPrimary.alphaScales?.light.primaryAlpha.a9);
});



