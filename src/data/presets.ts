import type {
  ColorTaxonomyGroup,
  DesignSystemSpec,
  DomainBriefTemplate,
  FontPairingOption,
} from '../types/designSystem';
import { buildDesignSystemFromSeeds } from '../utils/colorEngine';

export const PRODUCTION_COLOR_TAXONOMY: ColorTaxonomyGroup[] = [
  {
    id: 'brand',
    title: 'Brand & Interactive Accents (10% Budget)',
    tokenCount: '21 tokens + 50–950 ramps + alpha scales',
    purpose:
      'Directs visual attention to primary CTAs, active navigation states, interactive links, brand container borders, and brand expression without flooding the canvas.',
    roles: [
      'primary / primaryHover / primaryActive / onPrimary / primaryText / primarySubtle / primaryBorder',
      'secondary / secondaryHover / secondaryActive / onSecondary / secondaryText / secondarySubtle / secondaryBorder',
      'accent / accentHover / accentActive / onAccent / accentText / accentSubtle / accentBorder',
    ],
    lightDarkBehavior:
      'Light mode uses rich mid-dark OKLCH tones (L 0.42–0.52). Dark mode keeps solid button fills jewel-toned (L 0.51–0.57 with crisp #FFFFFF labels) while decoupling luminous link/icon tokens (L 0.74–0.78) so text glows cleanly without neon vibration.',
  },
  {
    id: 'surfaces',
    title: 'Neutral Surface Elevation Ladder (60% Canvas + 30% Structure)',
    tokenCount: '5 semantic layers + 50–950 scale',
    purpose:
      'Creates spatial hierarchy between the page canvas, sidebars, cards, elevated popovers, and sunken inputs using ultra-low-chroma OKLCH neutrals.',
    roles: ['bgCanvas', 'bgSubtle', 'bgSurface', 'bgElevated', 'bgMuted'],
    lightDarkBehavior:
      'Light mode steps cleanly from alabaster canvas (L 0.986) to crisp white cards. Dark mode avoids pure #000000, stepping upward in perceptual lightness (0.172 -> 0.202 -> 0.232 -> 0.272 -> 0.315) across 5 matched neutral families.',
  },
  {
    id: 'typography',
    title: 'Typography Ink Hierarchy',
    tokenCount: '5 semantic ink levels',
    purpose:
      'Establishes instant reading order across headlines, body prose, secondary metadata, disabled hints, and inverted button labels.',
    roles: ['textPrimary', 'textSecondary', 'textMuted', 'textDisabled', 'textInverse'],
    lightDarkBehavior:
      'Light mode uses deeply tinted ink (L 0.20) instead of harsh #000000. Dark mode uses soft optical off-white (L 0.955) to prevent halation while keeping muted text above 4.5:1 AA.',
  },
  {
    id: 'borders',
    title: 'Structural Borders, Dividers & Focus Rings',
    tokenCount: '4 precision stroke tokens',
    purpose:
      'Defines 1px container edges, table row separators, input outlines, and accessible keyboard focus indicators.',
    roles: ['borderSubtle', 'borderDefault', 'borderStrong', 'focusRing'],
    lightDarkBehavior:
      'Light mode relies on delicate cool/warm hairlines; dark mode pairs calibrated mid-dark borders with subtle 1px inner top highlights so elevated cards stay crisp.',
  },
  {
    id: 'semantic',
    title: 'Semantic Feedback States (Error, Warning, Success, Info)',
    tokenCount: '20 state tokens (4 intents × 5 roles)',
    purpose:
      'Communicates system outcomes, validation errors, caution banners, and inline info clearly—always paired with icons and explicit copy.',
    roles: [
      'error / errorSubtle / errorBorder / errorText / onError',
      'warning / warningSubtle / warningBorder / warningText / onWarning',
      'success / successSubtle / successBorder / successText / onSuccess',
      'info / infoSubtle / infoBorder / infoText / onInfo',
    ],
    lightDarkBehavior:
      'Calibrated in OKLCH so light-mode amber warning copy clears 7:1+ AAA on pale honey surfaces, while dark-mode alert wells use deep tinted washes with luminous pastel ink.',
  },
  {
    id: 'atmosphere',
    title: 'Theme-Matched Gradients & Elevation Shadows',
    tokenCount: '9 custom utility tokens per mode',
    purpose:
      'Adds tactile depth and cohesive brand atmosphere without generic drop shadows or clashing rainbow gradients.',
    roles: [
      '.bg-gradient-brand',
      '.bg-gradient-surface',
      '.bg-gradient-hero',
      '.shadow-surface-sm / md / lg',
      '.shadow-brand-glow',
      '.shadow-focus-ring',
    ],
    lightDarkBehavior:
      'Light mode shadows are tinted with primary ink at 5–12% opacity. Dark mode pairs deeper shadow opacity with subtle 1px inner top luminance.',
  },
];

export const CURATED_FONT_PAIRINGS: FontPairingOption[] = [
  {
    id: 'jakarta-dm',
    label: 'Plus Jakarta Sans + DM Sans',
    displayFont: 'Plus Jakarta Sans',
    bodyFont: 'DM Sans',
    monoFont: 'JetBrains Mono',
    character: 'Modern SaaS & Product Precision',
    reasoning:
      'Plus Jakarta Sans brings confident geometric structure to headings and KPI figures, while DM Sans offers generous counters and crisp legibility at 13px–16px UI sizes.',
  },
  {
    id: 'fraunces-jakarta',
    label: 'Fraunces + Plus Jakarta Sans',
    displayFont: 'Fraunces',
    bodyFont: 'Plus Jakarta Sans',
    monoFont: 'IBM Plex Mono',
    character: 'Editorial Luxury & Warm Authority',
    reasoning:
      'Soft optical-size serifs in Fraunces lend editorial distinction to hero copy and brand moments, grounded by clean neo-grotesque interface controls in Plus Jakarta Sans.',
  },
  {
    id: 'bricolage-manrope',
    label: 'Bricolage Grotesque + Manrope',
    displayFont: 'Bricolage Grotesque',
    bodyFont: 'Manrope',
    monoFont: 'JetBrains Mono',
    character: 'Expressive Fintech & Creative Tech',
    reasoning:
      'Bricolage Grotesque adds unmistakable typographic personality to display headlines without sacrificing clarity, balanced by Manrope’s calm semi-geometric body rhythm.',
  },
  {
    id: 'outfit-public',
    label: 'Outfit + Public Sans',
    displayFont: 'Outfit',
    bodyFont: 'Public Sans',
    monoFont: 'IBM Plex Mono',
    character: 'Clinical, Civic & High-Trust Data',
    reasoning:
      'Outfit delivers clean geometric uniformity for modular cards and dashboards, paired with Public Sans—purpose-built for maximum institutional accessibility and rapid scanning.',
  },
  {
    id: 'playfair-dm',
    label: 'Playfair Display + DM Sans',
    displayFont: 'Playfair Display',
    bodyFont: 'DM Sans',
    monoFont: 'Space Mono',
    character: 'Boutique Commerce & Architecture',
    reasoning:
      'High-contrast transitional serifs elevate storefront titles and editorial stories while DM Sans keeps checkout forms, pricing tables, and mobile navigation effortless.',
  },
];

export const SCALE_RATIO_OPTIONS = [
  { value: 1.125, label: 'Major Second (1.125) — Dense Dashboards' },
  { value: 1.2, label: 'Minor Third (1.200) — Mobile & Compact UI' },
  { value: 1.25, label: 'Major Third (1.250) — Balanced Web & Mobile' },
  { value: 1.333, label: 'Perfect Fourth (1.333) — Editorial & Marketing' },
];

export const DOMAIN_BRIEF_TEMPLATES: DomainBriefTemplate[] = [
  {
    id: 'fintech',
    label: 'Fintech Treasury',
    domain: 'B2B Finance',
    platform: 'web-mobile',
    mood: 'institutional',
    brief:
      'B2B multi-currency treasury and automated cash-flow analytics platform for finance teams on web and iOS, needing calm executive authority and dense table readability.',
  },
  {
    id: 'clinical',
    label: 'Clinical BioLab',
    domain: 'Healthcare',
    platform: 'web-saas',
    mood: 'institutional',
    brief:
      'Clinical trial telemetry and patient diagnostics portal for hospital coordinators reviewing lab anomalies, dosage schedules, and high-trust compliance reports.',
  },
  {
    id: 'atelier',
    label: 'Luxury Atelier',
    domain: 'E-Commerce',
    platform: 'web-mobile',
    mood: 'editorial',
    brief:
      'Architectural ceramic lighting and Japanese minimalist homeware e-commerce storefront with an editorial lookbook, tactile warm minimalism, and seamless mobile checkout.',
  },
  {
    id: 'devcloud',
    label: 'Developer Cloud',
    domain: 'DevTools',
    platform: 'web-saas',
    mood: 'technical',
    brief:
      'Distributed tracing, database observability, and deployment pipeline console for platform engineers analyzing latency charts, logs, and live incident alerts in dark and light mode.',
  },
  {
    id: 'edtech',
    label: 'Cohort Academy',
    domain: 'EdTech',
    platform: 'web-mobile',
    mood: 'vibrant',
    brief:
      'Interactive university cohort learning platform and coding academy for students and instructors tracking lessons, live workshops, assignments, and career certifications.',
  },
  {
    id: 'climate',
    label: 'Smart Energy Grid',
    domain: 'Climate Tech',
    platform: 'web-saas',
    mood: 'technical',
    brief:
      'Real-time solar microgrid monitoring and commercial energy optimization dashboard for sustainability directors tracking carbon offsets, battery reserves, and grid warnings.',
  },
];

/**
 * Dynamically generates showcase design systems using brief-driven OKLCH synthesis
 * (zero hardcoded static palette hexes). Changing `variation` produces fresh color directions.
 */
export function buildDynamicShowcaseSystems(variation = 0): DesignSystemSpec[] {
  const showcaseConfigs: Array<{
    id: string;
    name: string;
    tplIndex: number;
    pairingIndex: number;
    scaleRatio: number;
    scaleName: string;
  }> = [
    {
      id: 'dyn-fintech-ledger',
      name: 'Meridian Treasury',
      tplIndex: 0,
      pairingIndex: 0,
      scaleRatio: 1.25,
      scaleName: 'Major Third (1.250)',
    },
    {
      id: 'dyn-clinical-biolab',
      name: 'Veridian Clinical',
      tplIndex: 1,
      pairingIndex: 3,
      scaleRatio: 1.2,
      scaleName: 'Minor Third (1.200)',
    },
    {
      id: 'dyn-atelier-commerce',
      name: 'Kanso Atelier',
      tplIndex: 2,
      pairingIndex: 1,
      scaleRatio: 1.333,
      scaleName: 'Perfect Fourth (1.333)',
    },
    {
      id: 'dyn-dev-cloud',
      name: 'Strata Observability',
      tplIndex: 3,
      pairingIndex: 2,
      scaleRatio: 1.2,
      scaleName: 'Minor Third (1.200)',
    },
  ];

  return showcaseConfigs.map((cfg) => {
    const tpl = DOMAIN_BRIEF_TEMPLATES[cfg.tplIndex];
    const pair = CURATED_FONT_PAIRINGS[cfg.pairingIndex];
    return buildDesignSystemFromSeeds({
      id: `${cfg.id}-v${variation}`,
      name: cfg.name,
      projectBrief: tpl.brief,
      platform: tpl.platform,
      mood: tpl.mood,
      variation,
      seeds: {
        primary: '',
        usePrimary: false,
        secondary: '',
        useSecondary: false,
        accent: '',
        useAccent: false,
        harmony: 'auto',
      },
      typography: {
        displayFont: pair.displayFont,
        bodyFont: pair.bodyFont,
        monoFont: pair.monoFont,
        baseSizePx: 16,
        scaleRatio: cfg.scaleRatio,
        scaleName: cfg.scaleName,
        pairingReasoning: pair.reasoning,
      },
      source: 'algorithmic',
    });
  });
}

export const STARTER_PRESETS: DesignSystemSpec[] = buildDynamicShowcaseSystems(0);

