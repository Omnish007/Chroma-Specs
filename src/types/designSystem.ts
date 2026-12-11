export type PlatformTarget = 'web-mobile' | 'web-saas' | 'mobile-app';

export type PreviewThemeMode = 'light' | 'dark';

export type BrandMood = 'auto' | 'institutional' | 'editorial' | 'technical' | 'vibrant';

export type NeutralTemperature = 'auto' | 'warm' | 'cool' | 'neutral';

export type FontFallbackCategory = 'auto' | 'serif' | 'sans-serif';

export type CvdSimulationMode =
  | 'none'
  | 'deuteranopia'
  | 'protanopia'
  | 'tritanopia'
  | 'grayscale';

export type ColorHarmonyMode =
  | 'auto'
  | 'analogous'
  | 'split-complementary'
  | 'complementary'
  | 'monochrome-accent';

export interface OklchColor {
  l: number; // 0..1 perceptual lightness
  c: number; // 0..0.37 chroma
  h: number; // 0..360 hue angle
}

export interface TonalScale {
  50: string;
  100: string;
  200: string;
  300: string;
  400: string;
  500: string;
  600: string;
  700: string;
  800: string;
  900: string;
  950: string;
}

export interface ModePalette {
  // Brand & Interactive (Fill vs Text/Link cleanly separated for Dark Mode excellence)
  primary: string;
  primaryHover: string;
  primaryActive: string;
  onPrimary: string;
  primaryText: string;
  primarySubtle: string;
  primaryBorder: string;
  secondary: string;
  secondaryHover: string;
  secondaryActive: string;
  onSecondary: string;
  secondaryText: string;
  secondarySubtle: string;
  secondaryBorder: string;
  accent: string;
  accentHover: string;
  accentActive: string;
  onAccent: string;
  accentText: string;
  accentSubtle: string;
  accentBorder: string;

  // Neutral Surface Ladder (60% Canvas / 30% Structure)
  bgCanvas: string;
  bgSubtle: string;
  bgSurface: string;
  bgElevated: string;
  bgMuted: string;

  // Typography Ink Ladder
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textDisabled: string;
  textInverse: string;

  // Structural Borders & Focus
  borderSubtle: string;
  borderDefault: string;
  borderStrong: string;
  focusRing: string;

  // Semantic Feedback States (Dynamic Light/Dark)
  success: string;
  successSubtle: string;
  successBorder: string;
  successText: string;
  onSuccess: string;

  warning: string;
  warningSubtle: string;
  warningBorder: string;
  warningText: string;
  onWarning: string;

  error: string;
  errorSubtle: string;
  errorBorder: string;
  errorText: string;
  onError: string;

  info: string;
  infoSubtle: string;
  infoBorder: string;
  infoText: string;
  onInfo: string;
}

export type SemanticTokenKey = keyof ModePalette;

export interface ModeGradients {
  brand: string;
  surface: string;
  hero: string;
  accentBorder: string;
}

export interface GradientPreset {
  id: string;
  name: string;
  category: 'Brand' | 'Atmospheric' | 'Surface' | 'Border' | 'Expressive';
  usage: string;
  css: string;
  stops: string[];
  recommendedText: string;
}

export interface ModeShadows {
  surfaceSm: string;
  surfaceMd: string;
  surfaceLg: string;
  brandGlow: string;
  focusRing: string;
}

export interface FoundationTokens {
  spacing: {
    '1': string;
    '2': string;
    '3': string;
    '4': string;
    '5': string;
    '6': string;
    '8': string;
    '10': string;
    '12': string;
    '16': string;
    '20': string;
    '24': string;
  };
  radii: {
    none: string;
    sm: string;
    md: string;
    lg: string;
    xl: string;
    full: string;
  };
  breakpoints: {
    sm: string;
    md: string;
    lg: string;
    xl: string;
    '2xl': string;
  };
  containerWidths: {
    prose: string;
    compact: string;
    default: string;
    wide: string;
  };
  zIndex: {
    base: number;
    sticky: number;
    dropdown: number;
    modal: number;
    popover: number;
    toast: number;
  };
  motion: {
    durationFast: string;
    durationNormal: string;
    durationSlow: string;
    easeStandard: string;
    easeEmphasized: string;
    easeExit: string;
  };
}

export interface DataVizModePalette {
  categorical: string[]; // 8 CVD-safe distinct series colors
  sequential: string[];  // 5-step monochromatic magnitude ramp
  diverging: string[];   // 5-step negative -> neutral -> positive ramp
}

export interface DataVizPalette {
  light: DataVizModePalette;
  dark: DataVizModePalette;
}

export interface AlphaScale12 {
  a1: string;
  a2: string;
  a3: string;
  a4: string;
  a5: string;
  a6: string;
  a7: string;
  a8: string;
  a9: string;
  a10: string;
  a11: string;
  a12: string;
}

export interface AlphaModeTokens {
  primaryAlpha: AlphaScale12;
  neutralAlpha: AlphaScale12;
  surfaceOverlay: string;
  glassSurface: string;
  borderAlpha: string;
  stateHoverAlpha: string;
  statePressedAlpha: string;
}

export interface AlphaScales {
  light: AlphaModeTokens;
  dark: AlphaModeTokens;
}

export interface ColorReasoningItem {
  role: string;
  category: 'Brand' | 'Neutral Surface' | 'Typography' | 'Borders & Focus' | 'Semantic Feedback';
  tokenKey: SemanticTokenKey;
  summary: string;
  lightModeLogic: string;
  darkModeLogic: string;
  uxGuidance: string;
}

export interface TypographySystem {
  displayFont: string;
  bodyFont: string;
  monoFont: string;
  displayFallback?: FontFallbackCategory;
  bodyFallback?: FontFallbackCategory;
  scriptFallbacks?: string[];
  weights?: {
    display?: number[];
    body?: number[];
    mono?: number[];
  };
  variableAxes?: string;
  baseSizePx: number;
  scaleRatio: number;
  scaleName: string;
  pairingReasoning: string;
  mobileGuidance: string;
}

export interface TypeScaleStep {
  token: string;
  label: string;
  usage: string;
  fontRole: 'display' | 'body' | 'mono';
  sizeRem: number;
  sizePx: number;
  lineHeight: number;
  letterSpacing: string;
  fontWeight: number;
  maxMeasure: string;
}

export interface SeedColorConfig {
  primary: string;
  usePrimary: boolean;
  secondary: string;
  useSecondary: boolean;
  accent: string;
  useAccent: boolean;
  harmony: ColorHarmonyMode;
}

export interface DesignSystemSpec {
  id: string;
  name: string;
  projectBrief: string;
  platform: PlatformTarget;
  mood: BrandMood;
  neutralTemperature?: NeutralTemperature;
  strategySummary: string;
  source: 'preset' | 'algorithmic' | 'ai';
  seeds: SeedColorConfig;
  light: ModePalette;
  dark: ModePalette;
  scales: {
    primary: TonalScale;
    secondary: TonalScale;
    accent: TonalScale;
    neutral: TonalScale;
  };
  gradients: {
    light: ModeGradients;
    dark: ModeGradients;
  };
  gradientPresets?: {
    light: GradientPreset[];
    dark: GradientPreset[];
  };
  selectedGradientId?: string;
  selectedBrandGradientId?: string;
  selectedHeroGradientId?: string;
  shadows: {
    light: ModeShadows;
    dark: ModeShadows;
  };
  foundation?: FoundationTokens;
  dataViz?: DataVizPalette;
  alphaScales?: AlphaScales;
  reasoning: ColorReasoningItem[];
  typography: TypographySystem;
  createdAt: string;
}

export interface ContrastResult {
  ratio: number;
  apcaLc: number;
  aaNormal: boolean; // >= 4.5
  aaLarge: boolean;  // >= 3.0
  aaaNormal: boolean; // >= 7.0
  aaaLarge: boolean; // >= 4.5
  grade: 'AAA' | 'AA' | 'AA Large' | 'Fail';
}

export interface ContrastAuditItem {
  id: string;
  mode: PreviewThemeMode;
  label: string;
  category: 'Typography' | 'Interactive' | 'Semantic Status' | 'Borders';
  fgToken: SemanticTokenKey;
  bgToken: SemanticTokenKey;
  fgHex: string;
  bgHex: string;
  isLargeOrUi: boolean;
  contrast: ContrastResult;
  apcaMinLc?: number;
  apcaPass?: boolean;
  apcaFontContext?: string;
}

export interface ContrastAuditSummary {
  items: ContrastAuditItem[];
  lightPassAA: number;
  lightTotal: number;
  lightPassAAA: number;
  darkPassAA: number;
  darkTotal: number;
  darkPassAAA: number;
  overallPassAA: number;
  overallTotal: number;
  apcaPassCount?: number;
  apcaWarnings?: number;
}

export interface ContrastChangeRecord {
  mode: PreviewThemeMode;
  token: SemanticTokenKey;
  roleLabel: string;
  beforeHex: string;
  afterHex: string;
  beforeRatio: number;
  afterRatio: number;
  targetRatio: number;
  reasoning: string;
}

export interface ContrastOptimizationReport {
  targetLevel: 'AA' | 'AAA';
  beforePassAA: number;
  afterPassAA: number;
  beforePassAAA: number;
  afterPassAAA: number;
  totalPairs: number;
  alreadyCompliant: boolean;
  changes: ContrastChangeRecord[];
}

export interface ColorTaxonomyGroup {
  id: string;
  title: string;
  tokenCount: string;
  purpose: string;
  roles: string[];
  lightDarkBehavior: string;
}

export interface FontPairingOption {
  id: string;
  label: string;
  displayFont: string;
  bodyFont: string;
  monoFont: string;
  character: string;
  reasoning: string;
}

export interface DomainBriefTemplate {
  id: string;
  label: string;
  domain: string;
  platform: PlatformTarget;
  mood: BrandMood;
  brief: string;
}

export type QaCheckStatus = 'pass' | 'warn' | 'fail';

export interface QaCheckItem {
  id: string;
  title: string;
  principle: string;
  referenceSystem: string;
  status: QaCheckStatus;
  metric: string;
  detail: string;
  recommendation?: string;
}

export interface CvdPairResult {
  id: string;
  mode: PreviewThemeMode;
  label: string;
  colorA: string;
  colorB: string;
  simDeutanA: string;
  simDeutanB: string;
  simProtanA: string;
  simProtanB: string;
  simTritanA: string;
  simTritanB: string;
  deutanDeltaE: number;
  protanDeltaE: number;
  tritanDeltaE: number;
  safe: boolean;
}

export interface DesignSystemQaReport {
  checks: QaCheckItem[];
  passCount: number;
  warnCount: number;
  failCount: number;
  totalChecks: number;
  harmonyType: string;
  primarySecondaryHueDelta: number;
  neutralFamily: string;
  cvdPairs: CvdPairResult[];
  allPassed: boolean;
}

export interface QaPolishChange {
  mode: PreviewThemeMode | 'both';
  token: string;
  beforeHex: string;
  afterHex: string;
  reason: string;
}

export interface AdjustedInputDiff {
  field: 'primaryHex' | 'secondaryHex' | 'accentHex';
  beforeHex: string;
  afterHex: string;
  reason: string;
}

export interface QaPolishReport {
  beforePass: number;
  afterPass: number;
  totalChecks: number;
  alreadyOptimal: boolean;
  changes: QaPolishChange[];
  adjustedInputs?: AdjustedInputDiff[];
  reasoningSyncWarning?: string;
}

export interface ChromaSpecLockfile {
  $schema: string;
  lockfileVersion: '1.3.0';
  exportedAt: string;
  generator: 'ChromaSpec';
  system: DesignSystemSpec;
}

export interface ColorDriftFinding {
  file: string;
  line: number;
  column: number;
  rawHex: string;
  suggestedToken: SemanticTokenKey;
  suggestedCssVar: string;
  suggestedHex: string;
  deltaE: number;
  lineSnippet: string;
}



