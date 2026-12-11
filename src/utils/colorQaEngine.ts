import type {
  AdjustedInputDiff,
  CvdPairResult,
  DesignSystemQaReport,
  DesignSystemSpec,
  ModePalette,
  OklchColor,
  PreviewThemeMode,
  QaCheckItem,
  QaPolishChange,
  QaPolishReport,
} from '../types/designSystem';
import {
  auditDesignSystem,
  buildAlphaScales,
  buildDataVizPalette,
  buildGradientsAndShadows,
  calibrateDarkBackgroundLadder,
  deriveNeutralTint,
  generateTonalScale,
  getContrastRatio,
  hexToOklch,
  hexToRgb,
  normalizeHex,
  oklchToHex,
  optimizeSystemContrastWithReport,
  pickReadableOnColor,
} from './colorEngine';

/**
 * Shortest angular hue distance between two OKLCH hues in [0, 180].
 */
export function circularHueDiff(h1: number, h2: number): number {
  const diff = Math.abs((((h1 - h2) % 360) + 360) % 360);
  return diff > 180 ? 360 - diff : diff;
}

/**
 * Perceptual OKLab Euclidean distance (ΔE_OK).
 * Reference scale:
 *  < 0.04  virtually indistinguishable
 *  0.08+   clearly distinguishable UI elements
 *  0.15+   strong visual separation
 */
export function oklchDistance(hexA: string, hexB: string): number {
  const a = hexToOklch(normalizeHex(hexA));
  const b = hexToOklch(normalizeHex(hexB));
  const aRad = (a.h * Math.PI) / 180;
  const bRad = (b.h * Math.PI) / 180;
  const dL = a.l - b.l;
  const da = a.c * Math.cos(aRad) - b.c * Math.cos(bRad);
  const db = a.c * Math.sin(aRad) - b.c * Math.sin(bRad);
  return Math.sqrt(dL * dL + da * da + db * db);
}

function srgbToLinearChannel(c255: number): number {
  const c = c255 / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb255(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  const s = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.round(Math.max(0, Math.min(255, s * 255)));
}

function rgbToHexDirect(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

/**
 * Simulates Color Vision Deficiency (Viénot 1999 / Machado 2009 linear-RGB projection matrices)
 * for Deuteranopia (green-blind), Protanopia (red-blind), and Tritanopia (blue-yellow).
 */
export function simulateCvdHex(
  hex: string,
  type: 'deuteranopia' | 'protanopia' | 'tritanopia',
): string {
  const { r, g, b } = hexToRgb(normalizeHex(hex));
  const lr = srgbToLinearChannel(r);
  const lg = srgbToLinearChannel(g);
  const lb = srgbToLinearChannel(b);

  let sr: number;
  let sg: number;
  let sb: number;

  if (type === 'deuteranopia') {
    sr = 0.367322 * lr + 0.860646 * lg - 0.227968 * lb;
    sg = 0.280085 * lr + 0.672501 * lg + 0.047413 * lb;
    sb = -0.01182 * lr + 0.04294 * lg + 0.968881 * lb;
  } else if (type === 'protanopia') {
    sr = 0.152286 * lr + 1.052583 * lg - 0.204868 * lb;
    sg = 0.114503 * lr + 0.786281 * lg + 0.099216 * lb;
    sb = -0.003882 * lr - 0.048116 * lg + 1.051998 * lb;
  } else {
    // Tritanopia (blue-cone deficiency) linear-RGB matrix
    sr = 1.255528 * lr - 0.076749 * lg - 0.178779 * lb;
    sg = -0.078411 * lr + 0.930809 * lg + 0.147602 * lb;
    sb = 0.004733 * lr + 0.691367 * lg + 0.3039 * lb;
  }

  return rgbToHexDirect(linearToSrgb255(sr), linearToSrgb255(sg), linearToSrgb255(sb));
}

function classifyHarmonyGeometry(p: OklchColor, s: OklchColor): {
  label: string;
  hueDelta: number;
  harmonious: boolean;
  issue?: string;
} {
  const delta = circularHueDiff(p.h, s.h);
  const eitherNeutral = p.c < 0.032 || s.c < 0.032;

  if (eitherNeutral) {
    const dist = Math.abs(p.l - s.l) + Math.abs(p.c - s.c) * 2;
    return {
      label: 'Achromatic / Slate Counterpart',
      hueDelta: Math.round(delta),
      harmonious: dist >= 0.08,
      issue: dist < 0.08 ? 'Primary and neutral secondary have nearly identical luminance and chroma.' : undefined,
    };
  }

  if (delta <= 14) {
    const dist = Math.abs(p.l - s.l) + Math.abs(p.c - s.c);
    return {
      label: 'Monochromatic Tonal Pair',
      hueDelta: Math.round(delta),
      harmonious: dist >= 0.09,
      issue: dist < 0.09 ? 'Primary and Secondary are too visually similar to differentiate buttons or chart series.' : undefined,
    };
  }

  // The "uncanny valley" zone (15°–25°): close enough to look like a mistake, not close enough to be monochrome
  if (delta > 14 && delta < 26) {
    return {
      label: 'Near-Collision Zone',
      hueDelta: Math.round(delta),
      harmonious: false,
      issue: `Hue gap (${Math.round(delta)}°) falls in the 15°–25° muddy uncanny valley where two hues look accidentally mismatched.`,
    };
  }

  if (delta <= 75) {
    return { label: 'Analogous Harmony', hueDelta: Math.round(delta), harmonious: true };
  }

  if (delta <= 105) {
    // 76°–105° requires secondary chroma restraint so it feels architectural, not discordant
    const balanced = s.c <= Math.max(0.145, p.c * 0.95);
    return {
      label: 'Refined Contrast Pair',
      hueDelta: Math.round(delta),
      harmonious: balanced,
      issue: balanced
        ? undefined
        : `High chroma on both hues at ${Math.round(delta)}° creates competing visual weight; attenuate Secondary chroma.`,
    };
  }

  if (delta <= 138) {
    return { label: 'Triadic Balance', hueDelta: Math.round(delta), harmonious: true };
  }

  if (delta <= 164) {
    return { label: 'Split-Complementary', hueDelta: Math.round(delta), harmonious: true };
  }

  // Direct complementary (165°–180°): guard against simultaneous-contrast chromostereopsis!
  const vibrates = p.c > 0.165 && s.c > 0.155;
  return {
    label: 'Complementary Pair',
    hueDelta: Math.round(delta),
    harmonious: !vibrates,
    issue: vibrates
      ? 'Both opposite hues exceed 0.16 OKLCH chroma, causing harsh simultaneous-contrast vibration (chromostereopsis).'
      : undefined,
  };
}

function hueInCorridor(h: number, min: number, max: number): boolean {
  const norm = ((h % 360) + 360) % 360;
  if (min <= max) return norm >= min && norm <= max;
  return norm >= min || norm <= max;
}

/**
 * Runs 10 research-backed perceptual color-theory & visual craft QA checks modeled after
 * Stripe, Linear, Radix Colors, Apple HIG, Material 3, and GitHub Primer.
 */
export function runColorTheoryQa(system: DesignSystemSpec): DesignSystemQaReport {
  const checks: QaCheckItem[] = [];
  const light = system.light;
  const dark = system.dark;

  const lp = hexToOklch(light.primary);
  const ls = hexToOklch(light.secondary);
  const la = hexToOklch(light.accent);
  const dp = hexToOklch(dark.primary);
  const dpText = hexToOklch(dark.primaryText);
  const tint = deriveNeutralTint(lp, system.neutralTemperature || 'auto');

  // 1. Primary ↔ Secondary Perceptual Harmony & Distinctness
  const harmony = classifyHarmonyGeometry(lp, ls);
  const psDist = oklchDistance(light.primary, light.secondary);
  const darkPsDist = oklchDistance(dark.primary, dark.secondary);
  const minPsDist = Math.min(psDist, darkPsDist);
  const harmonyPass = harmony.harmonious && minPsDist >= 0.085;
  checks.push({
    id: 'primary-secondary-harmony',
    title: 'Primary & Secondary Hue Harmony',
    principle: 'OKLCH Geometric Relationship & Anti-Vibration',
    referenceSystem: 'Stripe & Material 3 HCT',
    status: harmonyPass ? 'pass' : harmony.harmonious ? 'warn' : 'fail',
    metric: `${harmony.label} · ΔH ${harmony.hueDelta}° · ΔE ${minPsDist.toFixed(2)}`,
    detail: harmonyPass
      ? `Primary and Secondary form a crisp ${harmony.label.toLowerCase()} relationship with clean separation for side-by-side buttons and multi-series charts.`
      : harmony.issue ||
        `Primary and Secondary perceptual distance (ΔE ${minPsDist.toFixed(2)}) is too narrow for effortless chart/button distinction.`,
    recommendation: harmonyPass
      ? undefined
      : 'Shift Secondary into an intentional OKLCH harmony corridor (analogous 30°–55° or moderated complementary) and attenuate competing chroma.',
  });

  // 2. 60-30-10 Chroma Hierarchy & Neutral Restraint
  const lightNeutralChroma = Math.max(
    hexToOklch(light.bgCanvas).c,
    hexToOklch(light.bgSubtle).c,
    hexToOklch(light.bgSurface).c,
  );
  const darkNeutralChroma = Math.max(
    hexToOklch(dark.bgCanvas).c,
    hexToOklch(dark.bgSubtle).c,
    hexToOklch(dark.bgSurface).c,
    hexToOklch(dark.bgElevated).c,
  );
  const maxNeutralChroma = Math.max(lightNeutralChroma, darkNeutralChroma);
  const secondaryOverpowersPrimary = lp.c >= 0.032 && ls.c > lp.c + 0.045;
  const neutralsClean = maxNeutralChroma <= 0.015;
  const hierarchyOk = neutralsClean && !secondaryOverpowersPrimary;
  checks.push({
    id: 'chroma-hierarchy-60-30-10',
    title: '60-30-10 Chroma Restraint & Dominance',
    principle: 'Surface Neutrality (C ≤ 0.014) & Primary Visual Priority',
    referenceSystem: 'Apple HIG & GitHub Primer',
    status: hierarchyOk ? 'pass' : !neutralsClean ? 'fail' : 'warn',
    metric: `Neutral C ${maxNeutralChroma.toFixed(3)} · Brand C ${lp.c.toFixed(2)} / ${ls.c.toFixed(2)}`,
    detail: hierarchyOk
      ? `Structural neutrals stay strictly quiet (${tint.familyName}, C ≤ 0.014) while Primary commands clear visual priority over Secondary.`
      : !neutralsClean
        ? `Neutral surface chroma (${maxNeutralChroma.toFixed(3)}) exceeds the 0.015 ceiling, creating muddy/tinted backgrounds that fight foreground content.`
        : `Secondary chroma (${ls.c.toFixed(2)}) overpowers Primary (${lp.c.toFixed(2)}), weakening the primary CTA focal point.`,
    recommendation: hierarchyOk
      ? undefined
      : 'Clamp neutral canvas/card chroma to ≤ 0.011 in the matched temperature family and moderate Secondary chroma below Primary.',
  });

  // 3. Accent Synergy & Non-Collision with Error / Primary
  const paDist = oklchDistance(light.primary, light.accent);
  const saDist = oklchDistance(light.secondary, light.accent);
  const accentErrorDist = oklchDistance(light.accent, light.error);
  const accentLooksLikeError =
    hueInCorridor(la.h, 14, 34) && la.c > 0.14 && !hueInCorridor(lp.h, 14, 38) && accentErrorDist < 0.09;
  const accentDistinct = paDist >= 0.075 && saDist >= 0.065;
  const accentOk = accentDistinct && !accentLooksLikeError;
  checks.push({
    id: 'accent-synergy',
    title: 'Accent Distinction & Semantic Clearance',
    principle: 'Accent Separation from Primary, Secondary & Error Red',
    referenceSystem: 'Radix Colors & Stripe',
    status: accentOk ? 'pass' : accentLooksLikeError ? 'fail' : 'warn',
    metric: `ΔE Pri ${paDist.toFixed(2)} · ΔE Sec ${saDist.toFixed(2)} · ΔE Err ${accentErrorDist.toFixed(2)}`,
    detail: accentOk
      ? 'Highlight Accent stands cleanly apart from Primary, Secondary, and destructive Error red so KPI highlights never read as alerts.'
      : accentLooksLikeError
        ? 'Highlight Accent sits too close to destructive Error crimson—users may mistake accent highlights for validation errors.'
        : 'Accent is too close to Primary or Secondary to provide meaningful third-series contrast.',
    recommendation: accentOk
      ? undefined
      : 'Rotate Accent to a clean warm-ochre or mineral-teal complement distinct from both Primary and Error crimson.',
  });

  // 4. Dark Mode Optical Surface Elevation Physics
  const dc = hexToOklch(dark.bgCanvas);
  const dsub = hexToOklch(dark.bgSubtle);
  const dsurf = hexToOklch(dark.bgSurface);
  const delev = hexToOklch(dark.bgElevated);
  const dmuted = hexToOklch(dark.bgMuted);
  const dText = hexToOklch(dark.textPrimary);
  const darkStepsAscending =
    dc.l >= 0.155 &&
    dc.l <= 0.198 &&
    dsub.l >= dc.l + 0.02 &&
    dsurf.l >= dsub.l + 0.02 &&
    delev.l >= dsurf.l + 0.028 &&
    dmuted.l >= delev.l + 0.028;
  const darkNoHalation = dText.l <= 0.985 && getContrastRatio(dark.textPrimary, dark.bgSurface) >= 11.5;
  const darkLadderOk = darkStepsAscending && darkNoHalation && darkNeutralChroma <= 0.014;
  checks.push({
    id: 'dark-elevation-physics',
    title: 'Dark Mode Elevation Ladder & Anti-Halation',
    principle: 'Strictly Ascending OKLCH Charcoal Surfaces (L 17% → 31%)',
    referenceSystem: 'Linear & Radix Dark',
    status: darkLadderOk ? 'pass' : !darkStepsAscending ? 'fail' : 'warn',
    metric: `L ${(dc.l * 100).toFixed(0)}% → ${(dsub.l * 100).toFixed(0)}% → ${(dsurf.l * 100).toFixed(0)}% → ${(delev.l * 100).toFixed(0)}% → ${(dmuted.l * 100).toFixed(0)}%`,
    detail: darkLadderOk
      ? `Dark mode avoids crushed pure black and steps upward evenly across all 5 elevation planes in ${tint.familyName} with glare-free off-white ink.`
      : 'Dark surfaces are either crushed near #000000, inverted, flat between canvas and cards, or over-tinted.',
    recommendation: darkLadderOk
      ? undefined
      : 'Recalibrate dark elevation ladder to OKLCH L = 17.2% → 20.2% → 23.2% → 27.2% → 31.5% with matched low-chroma tinting.',
  });

  // 5. Light Mode Surface Depth & Crispness
  const lc = hexToOklch(light.bgCanvas);
  const lsub = hexToOklch(light.bgSubtle);
  const lsurf = hexToOklch(light.bgSurface);
  const lightCanvasOk = lc.l >= 0.962 && lc.l <= 0.994 && lsurf.l >= lc.l && lsub.l <= lc.l - 0.01;
  checks.push({
    id: 'light-surface-architecture',
    title: 'Light Mode Surface Depth & Alabaster Contrast',
    principle: 'Tinted Alabaster Canvas Separating Crisp White Cards',
    referenceSystem: 'Stripe & GitHub Primer Light',
    status: lightCanvasOk ? 'pass' : 'warn',
    metric: `Canvas L ${(lc.l * 100).toFixed(1)}% · Subtle ${(lsub.l * 100).toFixed(1)}% · Card ${(lsurf.l * 100).toFixed(1)}%`,
    detail: lightCanvasOk
      ? 'Light mode separates subtle alabaster canvas from crisp elevated cards and recessed input wells cleanly.'
      : 'Light mode canvas, subtle wells, and cards lack clear optical separation.',
    recommendation: lightCanvasOk
      ? undefined
      : 'Anchor Light bgCanvas at OKLCH L ≈ 98.5%, bgSubtle at ~96.2%, and bgSurface at crisp white (#FFFFFF).',
  });

  // 6. Dark Mode CTA Fill vs Link Ink Decoupling
  const darkFillRich = dp.l >= 0.36 && dp.l <= 0.64;
  const darkLinkLuminous = dpText.l >= 0.68 && dpText.l <= 0.88;
  const darkCtaContrast = getContrastRatio(dark.onPrimary, dark.primary);
  const darkLinkContrast = getContrastRatio(dark.primaryText, dark.bgSurface);
  const decouplingOk = darkFillRich && darkLinkLuminous && darkCtaContrast >= 4.5 && darkLinkContrast >= 4.5;
  checks.push({
    id: 'dark-fill-link-decoupling',
    title: 'Dark Mode CTA Fill vs Luminous Link Decoupling',
    principle: 'Jewel-Toned Solid Buttons + Luminous Foreground Links',
    referenceSystem: 'Linear, Stripe & GitHub Dark',
    status: decouplingOk ? 'pass' : darkCtaContrast < 4.5 || darkLinkContrast < 4.5 ? 'fail' : 'warn',
    metric: `Fill L ${(dp.l * 100).toFixed(0)}% (${darkCtaContrast.toFixed(1)}:1) · Link L ${(dpText.l * 100).toFixed(0)}% (${darkLinkContrast.toFixed(1)}:1)`,
    detail: decouplingOk
      ? 'Solid dark-mode buttons retain rich jewel depth with crisp labels while inline links/icons lift cleanly to luminous foreground ink.'
      : 'Dark-mode primary button fill is overly pastel/dark or shares the same token lightness as inline link text.',
    recommendation: decouplingOk
      ? undefined
      : 'Keep dark.primary around OKLCH L 48%–56% with crisp onPrimary ink, and lift dark.primaryText to L 74%–82%.',
  });

  // 7. Interactive Hover & Active Tactile Progression
  const lph = hexToOklch(light.primaryHover);
  const dph = hexToOklch(dark.primaryHover);
  const lightHoverDelta = lp.l - lph.l; // should be positive (darker on hover in light mode)
  const darkHoverDelta = dph.l - dp.l; // should be positive (lighter on hover in dark mode)
  const hoverHueStable =
    (lp.c < 0.025 || circularHueDiff(lp.h, lph.h) <= 8) &&
    (dp.c < 0.025 || circularHueDiff(dp.h, dph.h) <= 8);
  const hoverOk =
    lightHoverDelta >= 0.03 &&
    lightHoverDelta <= 0.14 &&
    darkHoverDelta >= 0.025 &&
    darkHoverDelta <= 0.14 &&
    hoverHueStable;
  checks.push({
    id: 'interactive-state-physics',
    title: 'Hover & Active Tactile Progression',
    principle: 'Directional OKLCH Lightness Shift with Locked Brand Hue',
    referenceSystem: 'Apple HIG & Radix',
    status: hoverOk ? 'pass' : 'warn',
    metric: `Light ΔL -${(lightHoverDelta * 100).toFixed(1)}% · Dark ΔL +${(darkHoverDelta * 100).toFixed(1)}%`,
    detail: hoverOk
      ? 'Hover states step unmistakably darker in Light mode and brighter in Dark mode with zero hue drift.'
      : 'Hover states lack sufficient tactile shift or drift in hue relative to the resting primary fill.',
    recommendation: hoverOk
      ? undefined
      : 'Derive primaryHover at -6% OKLCH lightness in Light mode and +5.5% lightness in Dark mode while locking hue.',
  });

  // 8. Semantic Feedback Corridor & Cross-Mode Parity
  const lSuc = hexToOklch(light.success);
  const lWar = hexToOklch(light.warning);
  const lErr = hexToOklch(light.error);
  const lInf = hexToOklch(light.info);
  const semanticCorridorsOk =
    hueInCorridor(lSuc.h, 132, 178) &&
    hueInCorridor(lWar.h, 48, 92) &&
    hueInCorridor(lErr.h, 10, 38) &&
    hueInCorridor(lInf.h, 215, 272);
  const minAlertContrast = Math.min(
    getContrastRatio(light.successText, light.successSubtle),
    getContrastRatio(light.warningText, light.warningSubtle),
    getContrastRatio(light.errorText, light.errorSubtle),
    getContrastRatio(light.infoText, light.infoSubtle),
    getContrastRatio(dark.successText, dark.successSubtle),
    getContrastRatio(dark.warningText, dark.warningSubtle),
    getContrastRatio(dark.errorText, dark.errorSubtle),
    getContrastRatio(dark.infoText, dark.infoSubtle),
  );
  const semanticOk = semanticCorridorsOk && minAlertContrast >= 6.8;
  checks.push({
    id: 'semantic-feedback-cohesion',
    title: 'Semantic Status Recognition & Alert Contrast',
    principle: 'Universal Hue Corridors (Emerald/Amber/Crimson/Cerulean) + AAA Banners',
    referenceSystem: 'Apple HIG & GitHub Primer',
    status: semanticOk ? 'pass' : minAlertContrast < 4.5 ? 'fail' : 'warn',
    metric: `Min Alert Ratio ${minAlertContrast.toFixed(1)}:1 · Corridors ${semanticCorridorsOk ? 'Aligned' : 'Drifted'}`,
    detail: semanticOk
      ? 'All 4 semantic states sit inside universally intuitive hue bands with crisp AAA-grade banner legibility across Light & Dark modes.'
      : 'One or more semantic statuses drifted outside expected recognition hues or dropped below high-legibility alert contrast.',
    recommendation: semanticOk
      ? undefined
      : 'Re-anchor semantic hues to harmonized emerald/amber/crimson/cerulean and keep subtle alert pairs ≥ 7.0:1.',
  });

  // 9. Color-Vision Deficiency (Deuteranopia, Protanopia & Tritanopia) Safety — 10-Pair Semantic & Brand Matrix
  const cvdSpecs: Array<{
    id: string;
    mode: PreviewThemeMode;
    label: string;
    colorA: string;
    colorB: string;
    strictTritan?: boolean;
    allowSameCorridorInfo?: boolean;
  }> = [
    { id: 'light-suc-err', mode: 'light', label: 'Light Success vs Error', colorA: light.success, colorB: light.error },
    { id: 'dark-suc-err', mode: 'dark', label: 'Dark Success vs Error', colorA: dark.success, colorB: dark.error },
    { id: 'light-pri-sec', mode: 'light', label: 'Light Primary vs Secondary', colorA: light.primary, colorB: light.secondary },
    { id: 'dark-pri-sec', mode: 'dark', label: 'Dark Primary vs Secondary', colorA: dark.primary, colorB: dark.secondary },
    { id: 'light-warn-err', mode: 'light', label: 'Light Warning vs Error', colorA: light.warning, colorB: light.error, strictTritan: true },
    { id: 'dark-warn-err', mode: 'dark', label: 'Dark Warning vs Error', colorA: dark.warning, colorB: dark.error, strictTritan: true },
    { id: 'light-info-pri', mode: 'light', label: 'Light Info vs Primary', colorA: light.info, colorB: light.primary, allowSameCorridorInfo: true },
    { id: 'dark-info-pri', mode: 'dark', label: 'Dark Info vs Primary', colorA: dark.info, colorB: dark.primary, allowSameCorridorInfo: true },
    { id: 'light-acc-err', mode: 'light', label: 'Light Accent vs Error', colorA: light.accent, colorB: light.error },
    { id: 'dark-acc-err', mode: 'dark', label: 'Dark Accent vs Error', colorA: dark.accent, colorB: dark.error },
  ];

  const primaryIsInfoBlue = hueInCorridor(lp.h, 218, 272);
  const cvdPairs: CvdPairResult[] = cvdSpecs.map((spec) => {
    const simDeutanA = simulateCvdHex(spec.colorA, 'deuteranopia');
    const simDeutanB = simulateCvdHex(spec.colorB, 'deuteranopia');
    const simProtanA = simulateCvdHex(spec.colorA, 'protanopia');
    const simProtanB = simulateCvdHex(spec.colorB, 'protanopia');
    const simTritanA = simulateCvdHex(spec.colorA, 'tritanopia');
    const simTritanB = simulateCvdHex(spec.colorB, 'tritanopia');
    const deutanDeltaE = oklchDistance(simDeutanA, simDeutanB);
    const protanDeltaE = oklchDistance(simProtanA, simProtanB);
    const tritanDeltaE = oklchDistance(simTritanA, simTritanB);
    let safe = Math.min(deutanDeltaE, protanDeltaE) >= 0.065;
    if (spec.strictTritan) {
      safe = safe && tritanDeltaE >= 0.055;
    }
    if (spec.allowSameCorridorInfo && primaryIsInfoBlue) {
      safe = true; // Intentional blue primary shares hue corridor with cerulean Info
    }
    return {
      id: spec.id,
      mode: spec.mode,
      label: spec.label,
      colorA: spec.colorA,
      colorB: spec.colorB,
      simDeutanA,
      simDeutanB,
      simProtanA,
      simProtanB,
      simTritanA,
      simTritanB,
      deutanDeltaE,
      protanDeltaE,
      tritanDeltaE,
      safe,
    };
  });

  const cvdSafeCount = cvdPairs.filter((p) => p.safe).length;
  const cvdAllSafe = cvdSafeCount === cvdPairs.length;
  const minTritanDelta = Math.min(...cvdPairs.map((p) => p.tritanDeltaE));
  checks.push({
    id: 'cvd-distinguishability',
    title: 'Color-Blind (Deuteranopia, Protanopia & Tritanopia) Separation',
    principle: '10-Pair Perceptual Separation Under Red-Green & Blue-Yellow CVD Simulation',
    referenceSystem: 'Brettel 1997 / Viénot & Okabe-Ito',
    status: cvdAllSafe ? 'pass' : cvdSafeCount >= 7 ? 'warn' : 'fail',
    metric: `${cvdSafeCount}/${cvdPairs.length} Critical Pairs Distinct · Min Tritan ΔE ${minTritanDelta.toFixed(2)}`,
    detail: cvdAllSafe
      ? `All ${cvdPairs.length} semantic and brand pairs remain clearly distinguishable under simulated Deuteranopia, Protanopia, and Tritanopia.`
      : 'At least one critical semantic or brand pair converges visually under color vision deficiency simulation.',
    recommendation: cvdAllSafe
      ? undefined
      : 'Increase luminance or blue-yellow axis separation across failing pairs, and always combine status color with icons/labels.',
  });

  // 10. Cross-Mode Brand Identity Continuity & 40-Pair WCAG Gate (including SC 1.4.11 Non-Text Borders)
  const crossModeHueDrift = lp.c < 0.025 || dp.c < 0.025 ? 0 : circularHueDiff(lp.h, dp.h);
  const audit = auditDesignSystem(system);
  const continuityOk = crossModeHueDrift <= 12 && audit.overallPassAA === audit.overallTotal;
  checks.push({
    id: 'cross-mode-continuity-wcag',
    title: `Cross-Mode Brand Continuity & ${audit.overallTotal}-Pair WCAG Gate`,
    principle: 'Same Brand DNA Across Light/Dark + 100% WCAG 2.1 AA & SC 1.4.11 Floor',
    referenceSystem: 'WCAG 2.1 + APCA & Stripe Dual-Theme',
    status: continuityOk ? 'pass' : audit.overallPassAA < audit.overallTotal ? 'fail' : 'warn',
    metric: `Hue Drift ${Math.round(crossModeHueDrift)}° · WCAG ${audit.overallPassAA}/${audit.overallTotal} AA`,
    detail: continuityOk
      ? `Light and Dark themes preserve unified brand identity (ΔH ${Math.round(crossModeHueDrift)}°) with 100% WCAG AA + SC 1.4.11 compliance across all ${audit.overallTotal} pairs.`
      : audit.overallPassAA < audit.overallTotal
        ? `${audit.overallTotal - audit.overallPassAA} foreground/border pairs currently fall below WCAG AA.`
        : `Dark mode Primary hue drifted ${Math.round(crossModeHueDrift)}° from Light mode Primary, breaking brand continuity.`,
    recommendation: continuityOk
      ? undefined
      : 'Re-lock Dark Primary hue to Light Primary and run the OKLCH WCAG contrast optimizer.',
  });

  const passCount = checks.filter((c) => c.status === 'pass').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;
  const failCount = checks.filter((c) => c.status === 'fail').length;

  return {
    checks,
    passCount,
    warnCount,
    failCount,
    totalChecks: checks.length,
    harmonyType: harmony.label,
    primarySecondaryHueDelta: harmony.hueDelta,
    neutralFamily: tint.familyName,
    cvdPairs,
    allPassed: passCount === checks.length,
  };
}

function shiftHue360(hue: number, delta: number): number {
  return (((hue + delta) % 360) + 360) % 360;
}

function cvdPairMin(a: string, b: string): number {
  return Math.min(
    oklchDistance(simulateCvdHex(a, 'deuteranopia'), simulateCvdHex(b, 'deuteranopia')),
    oklchDistance(simulateCvdHex(a, 'protanopia'), simulateCvdHex(b, 'protanopia')),
  );
}

interface AccentCandidateSpec {
  h: number;
  name: string;
  lightLs: number[];
  darkL: number;
  c: number;
  textL: number;
  temp: 'warm' | 'cool' | 'plum';
}

const ACCENT_SEARCH_CANDIDATES: AccentCandidateSpec[] = [
  { h: 72, name: 'burnished ochre', lightLs: [0.74, 0.7], darkL: 0.76, c: 0.145, textL: 0.39, temp: 'warm' },
  { h: 58, name: 'warm amber', lightLs: [0.72, 0.68], darkL: 0.75, c: 0.15, textL: 0.39, temp: 'warm' },
  { h: 318, name: 'orchid plum', lightLs: [0.47, 0.43], darkL: 0.54, c: 0.145, textL: 0.44, temp: 'plum' },
  { h: 288, name: 'royal violet', lightLs: [0.46, 0.42], darkL: 0.54, c: 0.145, textL: 0.44, temp: 'plum' },
  { h: 342, name: 'mulberry rose', lightLs: [0.46, 0.42], darkL: 0.54, c: 0.145, textL: 0.43, temp: 'plum' },
  { h: 196, name: 'mineral teal', lightLs: [0.48, 0.44], darkL: 0.56, c: 0.125, textL: 0.45, temp: 'cool' },
  { h: 252, name: 'sapphire blue', lightLs: [0.47, 0.43], darkL: 0.55, c: 0.145, textL: 0.45, temp: 'cool' },
  { h: 224, name: 'cerulean slate', lightLs: [0.48, 0.44], darkL: 0.56, c: 0.135, textL: 0.45, temp: 'cool' },
  { h: 158, name: 'botanical emerald', lightLs: [0.49, 0.44], darkL: 0.58, c: 0.135, textL: 0.42, temp: 'cool' },
];

interface ChosenAccentResult {
  hue: number;
  name: string;
  lightHex: string;
  darkHex: string;
  lightOnAccent: string;
  darkOnAccent: string;
  lightAccentText: string;
  darkAccentText: string;
  score: number;
  minBrandHueDiff: number;
}

/**
 * Evaluates candidates around the full OKLCH hue circle and strictly penalizes/skips any
 * angle within ±42° of BOTH primary and secondary so cool teal/green systems never get
 * biased back into #006F70 (196° teal).
 */
function selectOptimalAccentCandidate(
  light: ModePalette,
  dark: ModePalette,
  currentAccentNorm: string,
): ChosenAccentResult | null {
  const lp = hexToOklch(light.primary);
  const ls = hexToOklch(light.secondary);
  const isCoolBrand =
    (lp.h >= 125 && lp.h <= 285 && lp.c >= 0.03) ||
    (ls.h >= 125 && ls.h <= 285 && ls.c >= 0.03);
  const isWarmBrand =
    (lp.h >= 15 && lp.h <= 105 && lp.c >= 0.03) &&
    (ls.c < 0.03 || (ls.h >= 15 && ls.h <= 115));

  let bestStrict: ChosenAccentResult | null = null;
  let bestFallback: ChosenAccentResult | null = null;

  for (const cand of ACCENT_SEARCH_CANDIDATES) {
    const hueDiffP = lp.c >= 0.03 ? circularHueDiff(cand.h, lp.h) : 180;
    const hueDiffS = ls.c >= 0.03 ? circularHueDiff(cand.h, ls.h) : 180;
    const minBrandHueDiff = Math.min(hueDiffP, hueDiffS);
    const inErrorCorridor = hueInCorridor(cand.h, 12, 36);
    if (inErrorCorridor) continue;

    for (const lightL of cand.lightLs) {
      const candLight = oklchToHex({ l: lightL, c: cand.c, h: cand.h });
      if (candLight === currentAccentNorm) continue;

      const candDark = oklchToHex({ l: cand.darkL, c: Math.min(0.155, cand.c), h: cand.h });
      const lightOnAccent = pickReadableOnColor(candLight, light.textPrimary, '#FFFFFF');
      const darkOnAccent = pickReadableOnColor(candDark, dark.bgCanvas, '#FFFFFF');
      const lightAccentText =
        lightL > 0.56
          ? oklchToHex({ l: cand.textL, c: Math.min(0.13, cand.c * 0.85), h: cand.h })
          : candLight;
      const darkAccentText = oklchToHex({ l: 0.79, c: Math.min(0.13, cand.c * 0.88), h: cand.h });
      const lightAccentSubtle = oklchToHex({ l: 0.958, c: 0.026, h: cand.h });

      const aaOk =
        getContrastRatio(lightOnAccent, candLight) >= 4.5 &&
        getContrastRatio(darkOnAccent, candDark) >= 4.5 &&
        getContrastRatio(lightAccentText, light.bgSurface) >= 4.5 &&
        getContrastRatio(lightAccentText, lightAccentSubtle) >= 4.5;
      if (!aaOk) continue;

      const dP = oklchDistance(light.primary, candLight);
      const dS = oklchDistance(light.secondary, candLight);
      const dE = oklchDistance(candLight, light.error);
      const dECvd = Math.min(
        cvdPairMin(candLight, light.error),
        cvdPairMin(candDark, dark.error),
      );
      const minSep = Math.min(dP, dS, dE, dECvd);

      // Prefer complementary temperature contrast (warm ochre/plum for cool brands, cool teal/sapphire for warm brands)
      const tempBonus =
        isCoolBrand && (cand.temp === 'warm' || cand.temp === 'plum')
          ? 0.08
          : isWarmBrand && cand.temp === 'cool'
            ? 0.08
            : 0;
      const angleBonus = (Math.min(minBrandHueDiff, 135) / 135) * 0.06;
      const anglePenalty = minBrandHueDiff < 42 ? -0.5 : 0;
      const score = minSep + tempBonus + angleBonus + anglePenalty;

      const result: ChosenAccentResult = {
        hue: cand.h,
        name: cand.name,
        lightHex: candLight,
        darkHex: candDark,
        lightOnAccent,
        darkOnAccent,
        lightAccentText,
        darkAccentText,
        score,
        minBrandHueDiff,
      };

      const passesStrict =
        minBrandHueDiff >= 42 &&
        dP >= 0.095 &&
        dS >= 0.09 &&
        dE >= 0.1 &&
        dECvd >= 0.072;

      if (passesStrict && (!bestStrict || result.score > bestStrict.score)) {
        bestStrict = result;
      }
      if (!bestFallback || result.score > bestFallback.score) {
        bestFallback = result;
      }
    }
  }

  return bestStrict || bestFallback;
}

function applyChosenAccent(
  light: ModePalette,
  dark: ModePalette,
  chosen: ChosenAccentResult,
): void {
  const alOk = hexToOklch(chosen.lightHex);
  const adOk = hexToOklch(chosen.darkHex);
  light.accent = chosen.lightHex;
  light.onAccent = chosen.lightOnAccent;
  light.accentHover = oklchToHex({ l: Math.max(0.24, alOk.l - 0.065), c: Math.min(0.21, alOk.c * 1.04), h: chosen.hue });
  light.accentActive = oklchToHex({ l: Math.max(0.2, alOk.l - 0.11), c: alOk.c, h: chosen.hue });
  light.accentText = chosen.lightAccentText;
  light.accentSubtle = oklchToHex({ l: 0.958, c: 0.026, h: chosen.hue });
  light.accentBorder = oklchToHex({ l: 0.845, c: 0.072, h: chosen.hue });

  dark.accent = chosen.darkHex;
  dark.onAccent = chosen.darkOnAccent;
  dark.accentHover = oklchToHex({ l: Math.min(0.84, adOk.l + 0.055), c: Math.min(0.18, adOk.c * 1.04), h: chosen.hue });
  dark.accentActive = oklchToHex({ l: Math.max(0.38, adOk.l - 0.05), c: adOk.c, h: chosen.hue });
  dark.accentText = chosen.darkAccentText;
  dark.accentSubtle = oklchToHex({ l: 0.262, c: 0.04, h: chosen.hue });
  dark.accentBorder = oklchToHex({ l: 0.39, c: 0.08, h: chosen.hue });
}

/**
 * Automatically resolves detected visual disharmonies, muddy secondary collisions,
 * over-saturated neutrals, washed-out dark CTAs, CVD collisions, and WCAG contrast
 * failures in OKLCH space while preserving the user's primary brand identity.
 */
export function polishSystemWithQaEngine(system: DesignSystemSpec): {
  system: DesignSystemSpec;
  report: QaPolishReport;
} {
  const beforeQa = runColorTheoryQa(system);
  if (beforeQa.allPassed) {
    return {
      system,
      report: {
        beforePass: beforeQa.passCount,
        afterPass: beforeQa.passCount,
        totalChecks: beforeQa.totalChecks,
        alreadyOptimal: true,
        changes: [],
      },
    };
  }

  const changes: QaPolishChange[] = [];
  const pushChange = (change: QaPolishChange) => {
    if (normalizeHex(change.beforeHex) === normalizeHex(change.afterHex)) return;
    changes.push(change);
  };

  const origPrimary = normalizeHex(system.light.primary);
  const origSecondary = normalizeHex(system.light.secondary);
  const origAccent = normalizeHex(system.light.accent);
  const neutralTemp = system.neutralTemperature || 'auto';

  const nextLight: ModePalette = { ...system.light };
  let nextDark: ModePalette = { ...system.dark };

  const lp = hexToOklch(nextLight.primary);
  const tint = deriveNeutralTint(lp, neutralTemp);

  // 1. Neutral 60-30-10 surface cleanup (Light + Dark)
  const lightCanvasOk = hexToOklch(nextLight.bgCanvas);
  const lightSurfaceOk = hexToOklch(nextLight.bgSurface);
  const lightSubtleOk = hexToOklch(nextLight.bgSubtle);
  if (
    lightCanvasOk.c > 0.014 ||
    lightSurfaceOk.c > 0.014 ||
    lightCanvasOk.l < 0.962 ||
    lightCanvasOk.l > 0.994 ||
    lightSubtleOk.l > lightCanvasOk.l - 0.01
  ) {
    const newCanvas = oklchToHex({ l: 0.986, c: tint.lightChroma * 0.45, h: tint.hue });
    pushChange({
      mode: 'light',
      token: 'bgCanvas',
      beforeHex: nextLight.bgCanvas,
      afterHex: newCanvas,
      reason: `Calibrated light canvas to low-chroma ${tint.familyName} alabaster (60% neutral restraint).`,
    });
    nextLight.bgCanvas = newCanvas;
    nextLight.bgSubtle = oklchToHex({ l: 0.962, c: tint.lightChroma * 0.65, h: tint.hue });
    nextLight.bgSurface = '#FFFFFF';
    nextLight.bgElevated = '#FFFFFF';
    nextLight.bgMuted = oklchToHex({ l: 0.928, c: tint.lightChroma * 0.75, h: tint.hue });
    nextLight.borderSubtle = oklchToHex({ l: 0.922, c: tint.lightChroma * 0.75, h: tint.hue });
    nextLight.borderDefault = oklchToHex({ l: 0.868, c: tint.lightChroma * 0.85, h: tint.hue });
    nextLight.borderStrong = oklchToHex({ l: 0.745, c: tint.lightChroma * 1.0, h: tint.hue });
  }

  const prevDarkCanvas = nextDark.bgCanvas;
  const prevDarkSurface = nextDark.bgSurface;
  nextDark = calibrateDarkBackgroundLadder(nextDark, nextLight.primary, neutralTemp);
  pushChange({
    mode: 'dark',
    token: 'bgCanvas',
    beforeHex: prevDarkCanvas,
    afterHex: nextDark.bgCanvas,
    reason: `Calibrated dark elevation ladder to ${tint.familyName} obsidian (L 17.2% → 31.5%).`,
  });
  pushChange({
    mode: 'dark',
    token: 'bgSurface',
    beforeHex: prevDarkSurface,
    afterHex: nextDark.bgSurface,
    reason: 'Elevated dark card surface cleanly above canvas for single-elevation depth.',
  });

  // 2. Primary ↔ Secondary harmony, chroma hierarchy & Light/Dark CVD repair
  const ls = hexToOklch(nextLight.secondary);
  const harmony = classifyHarmonyGeometry(lp, ls);
  const psDist = Math.min(
    oklchDistance(nextLight.primary, nextLight.secondary),
    oklchDistance(nextDark.primary, nextDark.secondary),
  );
  const secondaryOverpowers = lp.c >= 0.032 && ls.c > lp.c + 0.04;
  const cvdPriSecMin = Math.min(
    cvdPairMin(nextLight.primary, nextLight.secondary),
    cvdPairMin(nextDark.primary, nextDark.secondary),
  );

  let secondaryReason = '';
  if (!harmony.harmonious || psDist < 0.088 || secondaryOverpowers || cvdPriSecMin < 0.068) {
    const targetChroma =
      lp.c < 0.032 ? 0.095 : Math.max(0.068, Math.min(0.14, lp.c * 0.8));

    const candidateSpecs: Array<{ hue: number; lightL: number; darkL: number }> =
      lp.c < 0.032
        ? [
            { hue: 215, lightL: 0.46, darkL: 0.56 },
            { hue: 175, lightL: 0.44, darkL: 0.58 },
          ]
        : [
            { hue: shiftHue360(lp.h, lp.h >= 200 && lp.h <= 290 ? -48 : 48), lightL: lp.l > 0.45 ? 0.37 : 0.52, darkL: 0.56 },
            { hue: shiftHue360(lp.h, lp.h >= 200 && lp.h <= 290 ? -62 : 62), lightL: lp.l > 0.45 ? 0.37 : 0.52, darkL: 0.58 },
            { hue: shiftHue360(lp.h, 148), lightL: 0.45, darkL: 0.56 },
            { hue: shiftHue360(lp.h, -148), lightL: 0.45, darkL: 0.56 },
            { hue: shiftHue360(lp.h, 122), lightL: 0.44, darkL: 0.58 },
          ];

    let bestCandidate = candidateSpecs[0];
    let bestScore = -1;

    for (const cand of candidateSpecs) {
      const secL = oklchToHex({ l: cand.lightL, c: targetChroma, h: cand.hue });
      const secD = oklchToHex({ l: cand.darkL, c: Math.min(0.145, targetChroma * 0.92), h: cand.hue });
      const geom = classifyHarmonyGeometry(lp, hexToOklch(secL));
      if (!geom.harmonious) continue;
      const cvdScore = Math.min(cvdPairMin(nextLight.primary, secL), cvdPairMin(nextDark.primary, secD));
      const normalDist = Math.min(oklchDistance(nextLight.primary, secL), oklchDistance(nextDark.primary, secD));
      if (cvdScore >= 0.072 && normalDist >= 0.09) {
        bestCandidate = cand;
        bestScore = cvdScore;
        break;
      }
      if (cvdScore > bestScore) {
        bestScore = cvdScore;
        bestCandidate = cand;
      }
    }

    const targetHue = bestCandidate.hue;
    const polishedSecLight = oklchToHex({ l: bestCandidate.lightL, c: targetChroma, h: targetHue });
    const polishedSecDark = oklchToHex({ l: bestCandidate.darkL, c: Math.min(0.145, targetChroma * 0.92), h: targetHue });
    const polishedSecDarkText = oklchToHex({ l: 0.78, c: Math.min(0.125, targetChroma * 0.78), h: targetHue });
    const newGeom = classifyHarmonyGeometry(lp, hexToOklch(polishedSecLight));
    secondaryReason = `Harmonized Secondary into ${newGeom.label} (${Math.round(circularHueDiff(lp.h, targetHue))}° separation) with restrained chroma and CVD separation.`;

    pushChange({
      mode: 'light',
      token: 'secondary',
      beforeHex: nextLight.secondary,
      afterHex: polishedSecLight,
      reason: secondaryReason,
    });
    nextLight.secondary = polishedSecLight;
    nextLight.secondaryHover = oklchToHex({ l: Math.max(0.28, bestCandidate.lightL - 0.06), c: targetChroma, h: targetHue });
    nextLight.secondaryActive = oklchToHex({ l: Math.max(0.22, bestCandidate.lightL - 0.105), c: targetChroma, h: targetHue });
    nextLight.secondaryText = polishedSecLight;
    nextLight.secondarySubtle = oklchToHex({ l: 0.956, c: Math.min(0.026, targetChroma * 0.2), h: targetHue });
    nextLight.secondaryBorder = oklchToHex({ l: 0.845, c: Math.min(0.072, targetChroma * 0.42), h: targetHue });

    nextDark.secondary = polishedSecDark;
    nextDark.secondaryHover = oklchToHex({ l: Math.min(0.68, bestCandidate.darkL + 0.06), c: Math.min(0.15, targetChroma * 0.95), h: targetHue });
    nextDark.secondaryActive = oklchToHex({ l: Math.max(0.4, bestCandidate.darkL - 0.05), c: Math.min(0.15, targetChroma * 0.95), h: targetHue });
    nextDark.secondaryText = polishedSecDarkText;
    nextDark.secondarySubtle = oklchToHex({ l: 0.262, c: Math.min(0.038, targetChroma * 0.28), h: targetHue });
    nextDark.secondaryBorder = oklchToHex({ l: 0.385, c: Math.min(0.075, targetChroma * 0.42), h: targetHue });
  }

  // 3. Accent synergy & semantic non-collision repair (Full-Circle Hue-Cleared Search — no #006F70 bias!)
  const la = hexToOklch(nextLight.accent);
  const lsNow = hexToOklch(nextLight.secondary);
  const paDist = oklchDistance(nextLight.primary, nextLight.accent);
  const saDist = oklchDistance(nextLight.secondary, nextLight.accent);
  const accentErrDist = oklchDistance(nextLight.accent, nextLight.error);
  const accentErrCvdBad =
    Math.min(
      cvdPairMin(nextLight.accent, nextLight.error),
      cvdPairMin(nextDark.accent, nextDark.error),
    ) < 0.068;
  const accentLooksLikeError =
    hueInCorridor(la.h, 14, 34) && la.c > 0.14 && !hueInCorridor(lp.h, 14, 38) && accentErrDist < 0.09;
  const accentCrowdsPrimaryHue =
    lp.c >= 0.03 && la.c >= 0.03 && circularHueDiff(la.h, lp.h) < 35 && paDist < 0.12;
  const accentCrowdsSecondaryHue =
    lsNow.c >= 0.03 && la.c >= 0.03 && circularHueDiff(la.h, lsNow.h) < 35 && saDist < 0.12;

  let accentReason = '';
  if (
    paDist < 0.08 ||
    saDist < 0.07 ||
    accentLooksLikeError ||
    accentErrCvdBad ||
    accentCrowdsPrimaryHue ||
    accentCrowdsSecondaryHue
  ) {
    const currentAccentNorm = normalizeHex(nextLight.accent);
    const chosenAccent = selectOptimalAccentCandidate(nextLight, nextDark, currentAccentNorm);

    if (chosenAccent) {
      accentReason = `Rotated Accent to ${chosenAccent.name} (${Math.round(chosenAccent.hue)}°, ΔH ${Math.round(chosenAccent.minBrandHueDiff)}° from Primary/Secondary) via full-circle OKLCH search so it clears Primary, Secondary, and Error crimson.`;
      pushChange({
        mode: 'both',
        token: 'accent',
        beforeHex: nextLight.accent,
        afterHex: chosenAccent.lightHex,
        reason: accentReason,
      });
      applyChosenAccent(nextLight, nextDark, chosenAccent);
    }
  }

  // 4. Cross-mode primary continuity & dark CTA/link decoupling repair
  const dp = hexToOklch(nextDark.primary);
  const dpText = hexToOklch(nextDark.primaryText);
  const isMono = lp.c < 0.025;
  const hueDrifted = !isMono && circularHueDiff(lp.h, dp.h) > 12;
  if (hueDrifted || dp.l > 0.64 || dp.l < 0.36) {
    const targetC = isMono ? 0.008 : Math.max(0.08, Math.min(0.19, lp.c * 0.94));
    const targetH = isMono ? tint.hue : lp.h;
    const repairedDarkPrimary = oklchToHex({ l: 0.52, c: targetC, h: targetH });
    pushChange({
      mode: 'dark',
      token: 'primary',
      beforeHex: nextDark.primary,
      afterHex: repairedDarkPrimary,
      reason: 'Locked Dark Primary CTA fill to Light brand hue at jewel-toned depth (OKLCH L=52%) to prevent washed-out pastel buttons.',
    });
    nextDark.primary = repairedDarkPrimary;
    nextDark.onPrimary = '#FFFFFF';
  }
  if (dpText.l < 0.68 || dpText.l > 0.88 || (!isMono && circularHueDiff(lp.h, dpText.h) > 14)) {
    const targetC = isMono ? 0.008 : Math.max(0.06, Math.min(0.14, lp.c * 0.76));
    const targetH = isMono ? tint.hue : lp.h;
    const repairedLink = oklchToHex({ l: 0.78, c: targetC, h: targetH });
    pushChange({
      mode: 'dark',
      token: 'primaryText',
      beforeHex: nextDark.primaryText,
      afterHex: repairedLink,
      reason: 'Decoupled Dark Primary link/icon ink to luminous OKLCH L=78% for effortless dark-card legibility.',
    });
    nextDark.primaryText = repairedLink;
  }

  // Re-verify Dark Primary ↔ Secondary CVD after dark primary lock
  if (cvdPairMin(nextDark.primary, nextDark.secondary) < 0.068) {
    const ds = hexToOklch(nextDark.secondary);
    const dpRef = hexToOklch(nextDark.primary);
    const shiftedL = dpRef.l > 0.5 ? 0.42 : 0.62;
    nextDark.secondary = oklchToHex({ l: shiftedL, c: ds.c, h: ds.h });
    nextDark.secondaryHover = oklchToHex({ l: Math.min(0.7, shiftedL + 0.06), c: ds.c, h: ds.h });
  }

  // 5. Hover / Active progression sync
  const lpNow = hexToOklch(nextLight.primary);
  const dpNow = hexToOklch(nextDark.primary);
  nextLight.primaryHover = oklchToHex({ l: Math.max(0.2, lpNow.l - 0.065), c: lpNow.c, h: lpNow.h });
  nextLight.primaryActive = oklchToHex({ l: Math.max(0.16, lpNow.l - 0.11), c: lpNow.c, h: lpNow.h });
  nextDark.primaryHover = oklchToHex({ l: Math.min(0.7, dpNow.l + 0.058), c: dpNow.c, h: dpNow.h });
  nextDark.primaryActive = oklchToHex({ l: Math.max(0.32, dpNow.l - 0.05), c: dpNow.c, h: dpNow.h });

  // 6. Semantic corridor & 10-pair CVD separation (Deutan + Protan + Tritan, Light + Dark)
  const lSuc = hexToOklch(nextLight.success);
  const lWar = hexToOklch(nextLight.warning);
  const lErr = hexToOklch(nextLight.error);
  const lInf = hexToOklch(nextLight.info);
  const tritanDist = (a: string, b: string) =>
    oklchDistance(simulateCvdHex(a, 'tritanopia'), simulateCvdHex(b, 'tritanopia'));
  const sucErrCvdBad =
    Math.min(
      cvdPairMin(nextLight.success, nextLight.error),
      cvdPairMin(nextDark.success, nextDark.error),
    ) < 0.068;
  const warnErrCvdBad =
    Math.min(
      cvdPairMin(nextLight.warning, nextLight.error),
      cvdPairMin(nextDark.warning, nextDark.error),
      tritanDist(nextLight.warning, nextLight.error),
      tritanDist(nextDark.warning, nextDark.error),
    ) < 0.06;
  const primaryInInfoCorridor = hueInCorridor(lpNow.h, 218, 272);
  const infoPriCvdBad =
    !primaryInInfoCorridor &&
    Math.min(
      cvdPairMin(nextLight.info, nextLight.primary),
      cvdPairMin(nextDark.info, nextDark.primary),
    ) < 0.068;

  if (
    !hueInCorridor(lSuc.h, 132, 178) ||
    !hueInCorridor(lWar.h, 48, 92) ||
    !hueInCorridor(lErr.h, 10, 38) ||
    !hueInCorridor(lInf.h, 215, 272) ||
    sucErrCvdBad ||
    warnErrCvdBad ||
    infoPriCvdBad
  ) {
    const sucH = 168;
    const warH = 78;
    const errH = 22;
    const infH = lpNow.h > 200 && lpNow.h < 290 ? 236 : 250;

    nextLight.success = oklchToHex({ l: 0.51, c: 0.14, h: sucH });
    nextLight.successSubtle = oklchToHex({ l: 0.962, c: 0.024, h: sucH });
    nextLight.successText = oklchToHex({ l: 0.34, c: 0.105, h: sucH });
    nextLight.onSuccess = pickReadableOnColor(nextLight.success, nextLight.textPrimary, '#FFFFFF');
    nextLight.warning = oklchToHex({ l: 0.76, c: 0.16, h: warH });
    nextLight.warningSubtle = oklchToHex({ l: 0.968, c: 0.03, h: warH });
    nextLight.warningText = oklchToHex({ l: 0.38, c: 0.11, h: warH });
    nextLight.onWarning = pickReadableOnColor(nextLight.warning, nextLight.textPrimary, '#FFFFFF');
    nextLight.error = oklchToHex({ l: 0.44, c: 0.185, h: errH });
    nextLight.errorSubtle = oklchToHex({ l: 0.962, c: 0.024, h: errH });
    nextLight.errorText = oklchToHex({ l: 0.38, c: 0.155, h: errH });
    nextLight.onError = pickReadableOnColor(nextLight.error, nextLight.textPrimary, '#FFFFFF');
    nextLight.info = oklchToHex({ l: 0.5, c: 0.165, h: infH });
    nextLight.infoSubtle = oklchToHex({ l: 0.962, c: 0.025, h: infH });
    nextLight.infoText = oklchToHex({ l: 0.38, c: 0.135, h: infH });
    nextLight.onInfo = pickReadableOnColor(nextLight.info, nextLight.textPrimary, '#FFFFFF');

    nextDark.success = oklchToHex({ l: 0.62, c: 0.135, h: sucH });
    nextDark.successSubtle = oklchToHex({ l: 0.258, c: 0.04, h: sucH });
    nextDark.successText = oklchToHex({ l: 0.83, c: 0.11, h: sucH });
    nextDark.onSuccess = pickReadableOnColor(nextDark.success, nextDark.bgCanvas, '#FFFFFF');
    nextDark.warning = oklchToHex({ l: 0.78, c: 0.155, h: warH });
    nextDark.warningSubtle = oklchToHex({ l: 0.262, c: 0.042, h: warH });
    nextDark.warningText = oklchToHex({ l: 0.86, c: 0.12, h: warH });
    nextDark.onWarning = pickReadableOnColor(nextDark.warning, nextDark.bgCanvas, '#FFFFFF');
    nextDark.error = oklchToHex({ l: 0.50, c: 0.205, h: errH });
    nextDark.errorSubtle = oklchToHex({ l: 0.255, c: 0.042, h: errH });
    nextDark.errorText = oklchToHex({ l: 0.82, c: 0.115, h: errH });
    nextDark.onError = pickReadableOnColor(nextDark.error, nextDark.bgCanvas, '#FFFFFF');
    nextDark.info = oklchToHex({ l: 0.58, c: 0.155, h: infH });
    nextDark.infoSubtle = oklchToHex({ l: 0.258, c: 0.04, h: infH });
    nextDark.infoText = oklchToHex({ l: 0.82, c: 0.11, h: infH });
    nextDark.onInfo = pickReadableOnColor(nextDark.info, nextDark.bgCanvas, '#FFFFFF');

    // If non-blue primary still collides with info under CVD, separate info luminance cleanly
    if (!primaryInInfoCorridor && cvdPairMin(nextLight.info, nextLight.primary) < 0.072) {
      nextLight.info = oklchToHex({ l: lpNow.l > 0.5 ? 0.39 : 0.6, c: 0.16, h: 256 });
      nextLight.onInfo = pickReadableOnColor(nextLight.info, nextLight.textPrimary, '#FFFFFF');
    }
    if (!primaryInInfoCorridor && cvdPairMin(nextDark.info, nextDark.primary) < 0.072) {
      nextDark.info = oklchToHex({ l: dpNow.l > 0.5 ? 0.41 : 0.68, c: 0.15, h: 256 });
      nextDark.onInfo = pickReadableOnColor(nextDark.info, nextDark.bgCanvas, '#FFFFFF');
    }

    pushChange({
      mode: 'both',
      token: 'success / warning / error',
      beforeHex: system.light.warning,
      afterHex: nextLight.warning,
      reason: 'Re-aligned semantic status corridors with luminous amber Warning + deep crimson Error for Deuteranopia, Protanopia, and Tritanopia CVD safety.',
    });
  }

  // 7. Re-sync scales, gradients, shadows, and enforce 100% WCAG AA floor
  const brandGradId = system.selectedBrandGradientId || system.selectedGradientId || 'silk-brand';
  const heroGradId = system.selectedHeroGradientId || 'aurora-mesh';
  const gradBundle = buildGradientsAndShadows(nextLight, nextDark, brandGradId, heroGradId);
  const candidate: DesignSystemSpec = {
    ...system,
    light: nextLight,
    dark: nextDark,
    scales: {
      primary: generateTonalScale(nextLight.primary, lpNow.c < 0.025),
      secondary: generateTonalScale(nextLight.secondary, false),
      accent: generateTonalScale(nextLight.accent, false),
      neutral: generateTonalScale(nextLight.textMuted, true),
    },
    ...gradBundle,
  };

  const { system: contrastVerified, report: wcagReport } = optimizeSystemContrastWithReport(candidate, 'AA');
  for (const c of wcagReport.changes) {
    pushChange({
      mode: c.mode,
      token: c.token,
      beforeHex: c.beforeHex,
      afterHex: c.afterHex,
      reason: c.reasoning,
    });
  }

  // Post-WCAG CVD luminance guard: if WCAG contrast darkening caused Primary & Secondary to
  // converge in Protanopia/Deuteranopia lightness, preserve the exact Secondary hue and separate L cleanly.
  const finalLight: ModePalette = { ...contrastVerified.light };
  const finalDp = hexToOklch(contrastVerified.dark.primary);
  const finalDark: ModePalette = {
    ...contrastVerified.dark,
    primaryHover: oklchToHex({ l: Math.min(0.72, finalDp.l + 0.058), c: finalDp.c, h: finalDp.h }),
  };

  if (cvdPairMin(finalLight.primary, finalLight.secondary) < 0.068) {
    const ls = hexToOklch(finalLight.secondary);
    const lCandidates = [0.28, 0.24, 0.33, 0.78, 0.82];
    for (const candL of lCandidates) {
      const hex = oklchToHex({ l: candL, c: ls.c, h: ls.h });
      const onSec = pickReadableOnColor(hex, finalLight.textPrimary, '#FFFFFF');
      const secText = candL > 0.6 ? oklchToHex({ l: 0.36, c: ls.c, h: ls.h }) : hex;
      if (
        cvdPairMin(finalLight.primary, hex) >= 0.07 &&
        getContrastRatio(onSec, hex) >= 4.5 &&
        getContrastRatio(secText, finalLight.bgSurface) >= 4.5 &&
        getContrastRatio(secText, finalLight.secondarySubtle) >= 4.5
      ) {
        pushChange({
          mode: 'light',
          token: 'secondary',
          beforeHex: finalLight.secondary,
          afterHex: hex,
          reason: 'Separated Light Secondary OKLCH lightness from Primary after WCAG contrast lock to preserve Protanopia/Deuteranopia CVD clarity without shifting brand hue.',
        });
        finalLight.secondary = hex;
        finalLight.onSecondary = onSec;
        finalLight.secondaryHover = oklchToHex({ l: Math.max(0.18, candL - 0.06), c: ls.c, h: ls.h });
        finalLight.secondaryActive = oklchToHex({ l: Math.max(0.14, candL - 0.1), c: ls.c, h: ls.h });
        finalLight.secondaryText = secText;
        break;
      }
    }
  }

  if (cvdPairMin(finalDark.primary, finalDark.secondary) < 0.068) {
    const ds = hexToOklch(finalDark.secondary);
    const dCandidates = [0.76, 0.8, 0.38, 0.34];
    for (const candL of dCandidates) {
      const hex = oklchToHex({ l: candL, c: ds.c, h: ds.h });
      const onSec = pickReadableOnColor(hex, finalDark.bgCanvas, '#FFFFFF');
      if (cvdPairMin(finalDark.primary, hex) >= 0.07 && getContrastRatio(onSec, hex) >= 4.5) {
        pushChange({
          mode: 'dark',
          token: 'secondary',
          beforeHex: finalDark.secondary,
          afterHex: hex,
          reason: 'Separated Dark Secondary OKLCH lightness from Primary after WCAG contrast lock to preserve Protanopia/Deuteranopia CVD clarity.',
        });
        finalDark.secondary = hex;
        finalDark.onSecondary = onSec;
        finalDark.secondaryHover = oklchToHex({ l: Math.min(0.86, candL + 0.055), c: ds.c, h: ds.h });
        finalDark.secondaryActive = oklchToHex({ l: Math.max(0.28, candL - 0.05), c: ds.c, h: ds.h });
        break;
      }
    }
  }

  // Post-WCAG accent synergy guard: if WCAG contrast darkening nudged Secondary or Accent too close
  // (or left Accent crowding Primary/Secondary hue), re-select an angle-cleared Accent immediately.
  const finalPaDist = oklchDistance(finalLight.primary, finalLight.accent);
  const finalSaDist = oklchDistance(finalLight.secondary, finalLight.accent);
  const finalAccentErrCvd = Math.min(
    cvdPairMin(finalLight.accent, finalLight.error),
    cvdPairMin(finalDark.accent, finalDark.error),
  );
  if (finalPaDist < 0.08 || finalSaDist < 0.07 || finalAccentErrCvd < 0.068) {
    const repairedAccent = selectOptimalAccentCandidate(
      finalLight,
      finalDark,
      normalizeHex(finalLight.accent),
    );
    if (repairedAccent) {
      accentReason = `Rotated Accent to ${repairedAccent.name} (${Math.round(repairedAccent.hue)}°, ΔH ${Math.round(repairedAccent.minBrandHueDiff)}° from Primary/Secondary) after WCAG contrast lock so all 10 QA checks pass.`;
      pushChange({
        mode: 'both',
        token: 'accent',
        beforeHex: finalLight.accent,
        afterHex: repairedAccent.lightHex,
        reason: accentReason,
      });
      applyChosenAccent(finalLight, finalDark, repairedAccent);
    }
  }

  const finalSpec: DesignSystemSpec = {
    ...contrastVerified,
    light: finalLight,
    dark: finalDark,
    ...buildGradientsAndShadows(finalLight, finalDark, brandGradId, heroGradId),
    dataViz: buildDataVizPalette(finalLight, finalDark),
    alphaScales: buildAlphaScales(finalLight, finalDark),
  };

  const afterQa = runColorTheoryQa(finalSpec);

  // Build explicit adjustedInputs diff whenever core brand seeds shifted so caller copy stays in sync!
  const adjustedInputs: AdjustedInputDiff[] = [];
  if (normalizeHex(finalSpec.light.primary) !== origPrimary) {
    adjustedInputs.push({
      field: 'primaryHex',
      beforeHex: origPrimary,
      afterHex: normalizeHex(finalSpec.light.primary),
      reason: 'Adjusted Primary lightness/chroma in OKLCH to satisfy WCAG AA contrast.',
    });
  }
  if (normalizeHex(finalSpec.light.secondary) !== origSecondary) {
    adjustedInputs.push({
      field: 'secondaryHex',
      beforeHex: origSecondary,
      afterHex: normalizeHex(finalSpec.light.secondary),
      reason: secondaryReason || 'Adjusted Secondary in OKLCH to satisfy harmony and WCAG AA contrast.',
    });
  }
  if (normalizeHex(finalSpec.light.accent) !== origAccent) {
    adjustedInputs.push({
      field: 'accentHex',
      beforeHex: origAccent,
      afterHex: normalizeHex(finalSpec.light.accent),
      reason: accentReason || 'Rotated Accent in OKLCH to satisfy accent separation and WCAG AA contrast.',
    });
  }

  const reasoningSyncWarning =
    adjustedInputs.length > 0
      ? `autoPolish adjusted ${adjustedInputs
          .map((d) => `${d.field} (${d.beforeHex} -> ${d.afterHex})`)
          .join(', ')}. Review strategySummary and per-color reasoning, or call update_metadata_and_reasoning to keep narrative descriptions synchronized with the final hex values.`
      : undefined;

  return {
    system: finalSpec,
    report: {
      beforePass: beforeQa.passCount,
      afterPass: afterQa.passCount,
      totalChecks: afterQa.totalChecks,
      alreadyOptimal: changes.length === 0,
      changes,
      adjustedInputs: adjustedInputs.length > 0 ? adjustedInputs : undefined,
      reasoningSyncWarning,
    },
  };
}
