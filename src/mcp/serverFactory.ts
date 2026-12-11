import fs from 'node:fs';
import path from 'node:path';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type {
  BrandMood,
  ColorHarmonyMode,
  ColorReasoningItem,
  CvdSimulationMode,
  DesignSystemSpec,
  FontFallbackCategory,
  ModePalette,
  NeutralTemperature,
  PlatformTarget,
  PreviewThemeMode,
  SemanticTokenKey,
  TypographySystem,
} from '../types/designSystem';
import {
  CURATED_FONT_PAIRINGS,
  DOMAIN_BRIEF_TEMPLATES,
  PRODUCTION_COLOR_TAXONOMY,
  SCALE_RATIO_OPTIONS,
} from '../data/presets';
import {
  applyNeutralTemperatureToSystem,
  applySelectedGradientPreset,
  auditDesignSystem,
  buildAlphaScales,
  buildDataVizPalette,
  buildDesignSystemFromSeeds,
  buildFoundationTokens,
  buildGradientsAndShadows,
  buildPaletteGradientPresets,
  calibrateDarkBackgroundLadder,
  computeTypeScale,
  derivePaletteSeedsFromColors,
  ensureContrast,
  evaluateContrast,
  fixSingleAuditPair,
  formatOklchString,
  generateTonalScale,
  isValidHex,
  normalizeHex,
  optimizeSystemContrastWithReport,
  synthesizeDynamicSeedsFromBrief,
} from '../utils/colorEngine';
import { polishSystemWithQaEngine, runColorTheoryQa } from '../utils/colorQaEngine';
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
} from '../utils/codeGenerators';
import { sanitizeScriptFallbacks } from '../utils/fontLoader';
import {
  generateStandaloneHtmlPreview,
  sanitizeFontName,
  slugifyFilename,
} from '../utils/htmlPreviewGenerator';
import {
  buildArchitectPromptForCallerLlm,
  DESIGN_SYSTEM_ARCHITECT_BRAIN,
} from '../utils/architectBrain';
import {
  parseChromaSpecLockfile,
  parseExistingTokensToDesignSystem,
  serializeChromaSpecLockfile,
} from '../utils/tokenWorkflow';
import { scanWorkspaceForColorDrift } from './driftScanner';
import {
  createSafeSystemId,
  sharedDesignSystemStore,
  type DesignSystemStore,
} from './systemStore';

export const ALL_SEMANTIC_TOKEN_KEYS = [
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
] as const satisfies readonly SemanticTokenKey[];

export interface ChromaSpecMcpOptions {
  store?: DesignSystemStore;
  baseUrl?: string;
}

const semanticTokenKeyEnum = z.enum(ALL_SEMANTIC_TOKEN_KEYS);
const platformEnum = z.enum(['web-mobile', 'web-saas', 'mobile-app']);
const moodEnum = z.enum(['auto', 'institutional', 'editorial', 'technical', 'vibrant']);
const harmonyEnum = z.enum([
  'auto',
  'analogous',
  'split-complementary',
  'complementary',
  'monochrome-accent',
]);
const neutralTempEnum = z.enum(['auto', 'warm', 'cool', 'neutral']);
const fallbackCategoryEnum = z.enum(['auto', 'serif', 'sans-serif']);
const gradientPresetEnum = z.enum([
  'silk-brand',
  'velvet-depth',
  'harmonic-horizon',
  'aurora-mesh',
  'spotlight-hero',
  'prism-edge',
  'glass-surface',
  'executive-canvas',
]);

/**
 * Confines optional disk writes strictly inside the active workspace root,
 * rejecting null bytes, path traversal (`..`), and symlink escapes.
 */
function resolveSafeWorkspacePath(rawTarget: string): string {
  const trimmed = rawTarget.trim();
  if (!trimmed || trimmed.includes('\0')) {
    throw new Error('Invalid file path: path must be non-empty and contain no null bytes.');
  }
  const workspaceRoot = fs.realpathSync(process.cwd());
  const resolved = path.resolve(workspaceRoot, trimmed);
  const rel = path.relative(workspaceRoot, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(
      `Unsafe path "${rawTarget}": output files must stay inside the active workspace directory.`,
    );
  }
  // Walk up to the nearest existing ancestor and verify its realpath stays inside workspaceRoot
  let probe = resolved;
  while (!fs.existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  const realAncestor = fs.realpathSync(probe);
  const ancestorRel = path.relative(workspaceRoot, realAncestor);
  if (ancestorRel.startsWith('..') || path.isAbsolute(ancestorRel)) {
    throw new Error(
      `Unsafe symlinked path "${rawTarget}": resolved ancestor escapes the workspace directory.`,
    );
  }
  return resolved;
}

function writeSafeWorkspaceFile(
  absoluteFilePath: string,
  content: string,
): { path: string; relativePath: string; bytes: number } {
  const workspaceRoot = fs.realpathSync(process.cwd());
  const dir = path.dirname(absoluteFilePath);
  fs.mkdirSync(dir, { recursive: true });
  const realDir = fs.realpathSync(dir);
  const dirRel = path.relative(workspaceRoot, realDir);
  if (dirRel.startsWith('..') || path.isAbsolute(dirRel)) {
    throw new Error('Output directory escapes the active workspace.');
  }
  const safeTarget = path.join(realDir, path.basename(absoluteFilePath));
  try {
    const existingStat = fs.lstatSync(safeTarget);
    if (existingStat.isSymbolicLink()) {
      throw new Error('Refusing to overwrite a symbolic link target inside the workspace.');
    }
    if (existingStat.isDirectory()) {
      throw new Error('Output file path points to an existing directory.');
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
      throw err;
    }
  }
  fs.writeFileSync(safeTarget, content, 'utf8');
  return {
    path: safeTarget,
    relativePath: path.relative(workspaceRoot, safeTarget),
    bytes: Buffer.byteLength(content, 'utf8'),
  };
}

function readSafeWorkspaceFile(rawFilePath: string, maxBytes = 512_000): string {
  const safePath = resolveSafeWorkspacePath(rawFilePath);
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(safePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      throw new Error(`File not found at "${rawFilePath}".`);
    }
    throw err;
  }
  if (stat.isSymbolicLink()) {
    throw new Error(`Symlink traversal blocked: refusing to read symbolic link "${rawFilePath}".`);
  }
  if (!stat.isFile()) {
    throw new Error(`Target "${rawFilePath}" is not a regular file.`);
  }
  if (stat.size > maxBytes) {
    throw new Error(
      `File "${rawFilePath}" exceeds the ${Math.round(maxBytes / 1024)} KB safety limit.`,
    );
  }
  return fs.readFileSync(safePath, 'utf8');
}

function safeDecodeUriComponent(raw: unknown): string {
  const str = String(raw ?? '');
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

function inferNameFromBrief(brief: string): string {
  const clean = brief.trim();
  if (!clean) return 'Custom OKLCH System';
  const words = clean
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        w.length > 1 &&
        !['the', 'and', 'for', 'with', 'that', 'from', 'into', 'a', 'an', 'our', 'my'].includes(
          w.toLowerCase(),
        ),
    );
  if (words.length >= 2) {
    const formatWord = (w: string) =>
      w
        .split('-')
        .map((part) =>
          /^[A-Z0-9]{2,5}$/.test(part)
            ? part
            : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase(),
        )
        .join('-');
    return `${words.slice(0, 2).map(formatWord).join(' ')} System`;
  }
  return 'Custom OKLCH System';
}

function normalizeBaseUrl(raw?: string): string {
  if (!raw || typeof raw !== 'string') return 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

function buildLinks(baseUrl: string, systemId: string) {
  const encodedId = encodeURIComponent(systemId);
  return {
    studioUrl: `${baseUrl}/?systemId=${encodedId}`,
    previewUrl: `${baseUrl}/api/preview/${encodedId}`,
    downloadHtmlUrl: `${baseUrl}/api/preview/${encodedId}/download`,
    specResourceUri: `chromaspec://system/${encodedId}/spec.md`,
    cssResourceUri: `chromaspec://system/${encodedId}/tokens.css`,
    tailwindResourceUri: `chromaspec://system/${encodedId}/tailwind.config.ts`,
    dtcgResourceUri: `chromaspec://system/${encodedId}/tokens.dtcg.json`,
    htmlResourceUri: `chromaspec://system/${encodedId}/preview.html`,
  };
}

function formatSystemOverview(system: DesignSystemSpec, baseUrl: string) {
  const audit = auditDesignSystem(system);
  const qa = runColorTheoryQa(system);
  return {
    systemId: system.id,
    name: system.name,
    platform: system.platform,
    mood: system.mood,
    neutralTemperature: system.neutralTemperature ?? 'auto',
    projectBrief: system.projectBrief,
    strategySummary: system.strategySummary,
    keySwatches: {
      light: {
        primary: system.light.primary,
        secondary: system.light.secondary,
        accent: system.light.accent,
        bgCanvas: system.light.bgCanvas,
        bgSurface: system.light.bgSurface,
        textPrimary: system.light.textPrimary,
      },
      dark: {
        primary: system.dark.primary,
        primaryText: system.dark.primaryText,
        secondary: system.dark.secondary,
        accent: system.dark.accent,
        bgCanvas: system.dark.bgCanvas,
        bgSurface: system.dark.bgSurface,
        textPrimary: system.dark.textPrimary,
      },
    },
    typography: {
      displayFont: system.typography.displayFont,
      bodyFont: system.typography.bodyFont,
      monoFont: system.typography.monoFont,
      displayFallback: system.typography.displayFallback ?? 'auto',
      bodyFallback: system.typography.bodyFallback ?? 'auto',
      scriptFallbacks: system.typography.scriptFallbacks ?? [],
      baseSizePx: system.typography.baseSizePx,
      scaleRatio: system.typography.scaleRatio,
      scaleName: system.typography.scaleName,
    },
    qaSummary: {
      passCount: qa.passCount,
      totalChecks: qa.totalChecks,
      allPassed: qa.allPassed,
      harmonyType: qa.harmonyType,
      neutralFamily: qa.neutralFamily,
      cvdSafePairs: qa.cvdPairs.filter((p) => p.safe).length,
      cvdTotalPairs: qa.cvdPairs.length,
    },
    wcagSummary: {
      overallPassAA: audit.overallPassAA,
      overallTotal: audit.overallTotal,
      lightPassAA: audit.lightPassAA,
      lightPassAAA: audit.lightPassAAA,
      darkPassAA: audit.darkPassAA,
      darkPassAAA: audit.darkPassAAA,
    },
    gradientSummary: {
      selectedBrandGradientId:
        system.selectedBrandGradientId || system.selectedGradientId || 'silk-brand',
      selectedHeroGradientId: system.selectedHeroGradientId || 'aurora-mesh',
      selectedGradientId:
        system.selectedBrandGradientId || system.selectedGradientId || 'silk-brand',
      availablePresetIds: (
        system.gradientPresets?.light ?? buildPaletteGradientPresets(system.light, 'light')
      ).map((g) => g.id),
    },
    links: buildLinks(baseUrl, system.id),
  };
}

function toolJsonResult(payload: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

export type McpErrorCode =
  | 'SYSTEM_NOT_FOUND'
  | 'INVALID_HEX'
  | 'PATH_TRAVERSAL_BLOCKED'
  | 'INVALID_LOCKFILE'
  | 'PARSE_FAILED'
  | 'VALIDATION_ERROR'
  | 'IO_ERROR';

function inferErrorCode(message: string): McpErrorCode {
  const lower = message.toLowerCase();
  if (lower.includes('not found')) return 'SYSTEM_NOT_FOUND';
  if (lower.includes('traversal') || lower.includes('unsafe path') || lower.includes('escapes')) {
    return 'PATH_TRAVERSAL_BLOCKED';
  }
  if (lower.includes('hex')) return 'INVALID_HEX';
  if (lower.includes('lockfile')) return 'INVALID_LOCKFILE';
  if (lower.includes('parse') || lower.includes('json')) return 'PARSE_FAILED';
  return 'VALIDATION_ERROR';
}

function toolErrorResult(
  message: string,
  errorCode?: McpErrorCode,
  details?: Record<string, unknown>,
) {
  const code = errorCode ?? inferErrorCode(message);
  return {
    isError: true as const,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(
          {
            ok: false,
            errorCode: code,
            error: message,
            ...(details ? { details } : {}),
          },
          null,
          2,
        ),
      },
    ],
  };
}

export const MCP_TOOL_CATALOG = [
  'get_architect_brain',
  'commit_ai_designed_system',
  'derive_palette_from_colors',
  'list_catalog_options',
  'generate_design_system',
  'regenerate_variation',
  'list_design_systems',
  'get_design_system',
  'edit_color_tokens',
  'update_metadata_and_reasoning',
  'update_typography',
  'select_gradient_preset',
  'audit_wcag_contrast',
  'check_color_contrast',
  'optimize_wcag_contrast',
  'fix_single_contrast_pair',
  'run_color_theory_qa',
  'auto_polish_qa',
  'export_design_artifacts',
  'generate_html_preview',
  'import_design_system',
  'audit_existing_tokens',
  'scan_color_drift',
  'delete_design_system',
] as const;

const VALID_REASONING_CATEGORIES = new Set<ColorReasoningItem['category']>([
  'Brand',
  'Neutral Surface',
  'Typography',
  'Borders & Focus',
  'Semantic Feedback',
]);

function sanitizePartialPalette(
  raw: Record<string, string> | undefined,
  fallback: ModePalette,
): ModePalette {
  const out = { ...fallback };
  if (!raw) return out;
  for (const key of ALL_SEMANTIC_TOKEN_KEYS) {
    const val = raw[key];
    if (typeof val === 'string' && isValidHex(val)) {
      out[key] = normalizeHex(val, fallback[key]);
    }
  }
  return out;
}

export function createChromaSpecMcpServer(options?: ChromaSpecMcpOptions): McpServer {
  const store = options?.store ?? sharedDesignSystemStore;
  const baseUrl = normalizeBaseUrl(options?.baseUrl ?? process.env.APP_URL);

  const server = new McpServer(
    {
      name: 'chroma-spec',
      version: '1.3.0',
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
      instructions:
        'ChromaSpec Design System Brain v1.3 (Zero Server LLM Tokens — uses YOUR OWN LLM reasoning & quota). Preferred AI-reasoned workflow: (1) call get_architect_brain with the user product brief and any locked colors/fonts/neutralTemperature -> (2) reason deeply using YOUR OWN tokens to pick brand colors, neutralTemperature (auto/warm/cool/neutral), ANY custom Google Fonts + scriptFallbacks, decoupled brand/hero gradient presets, and per-color reasoning -> (3) call commit_ai_designed_system (inspect adjustedInputs; if autoPolish shifted any hex, call update_metadata_and_reasoning to keep copy synced) -> (4) call export_design_artifacts (supports markdown, tailwind, tailwind-v4, shadcn, css, css-modern, inline-style, dtcg, swiftui, compose, lockfile, all + outputDir disk write) and generate_html_preview (supports CVD vision filter, custom sanitized logo SVG, custom headline/subhead, and outputDir/outputPath). Also supports Day-2 workflows: import_design_system (.chromaspec.json lockfile sync), audit_existing_tokens (brownfield CSS/Tailwind/DTCG reverse-audit), and scan_color_drift (workspace hardcoded hex linter).',
    },
  );

  // 0A. get_architect_brain (Our Brain, Caller's LLM Quota)
  server.registerTool(
    'get_architect_brain',
    {
      title: 'Get ChromaSpec Architect Brain',
      description:
        'Returns ChromaSpec’s complete Principal Design Systems Director ruleset (OKLCH 60-30-10 color science, neutralTemperature override, 5-step Dark Mode elevation physics, CVD safety, unrestricted custom Google Fonts + multilingual scriptFallbacks, and decoupled Brand vs Hero OKLCH gradient guidance) plus a tailored prompt for YOUR LLM to reason on using its OWN tokens & quota before calling commit_ai_designed_system.',
      inputSchema: {
        projectBrief: z.string().min(4).max(2500),
        platform: platformEnum.optional().default('web-mobile'),
        mood: moodEnum.optional().default('auto'),
        neutralTemperature: neutralTempEnum.optional().default('auto'),
        primaryHex: z.string().optional(),
        secondaryHex: z.string().optional(),
        accentHex: z.string().optional(),
        harmony: harmonyEnum.optional().default('auto'),
        displayFont: z.string().max(60).optional(),
        bodyFont: z.string().max(60).optional(),
        monoFont: z.string().max(60).optional(),
        scriptFallbacks: z.array(z.string().max(60)).max(6).optional(),
        baseSizePx: z.number().int().min(14).max(18).optional(),
        scaleRatio: z.number().min(1.1).max(1.414).optional(),
      },
    },
    async (args) => {
      const referenceSeeds = synthesizeDynamicSeedsFromBrief(
        args.projectBrief,
        args.mood as BrandMood,
        args.harmony as ColorHarmonyMode,
        0,
      );
      return toolJsonResult({
        mode: 'caller-llm-reasoning',
        zeroServerLlmTokens: true,
        architectSystemInstruction: DESIGN_SYSTEM_ARCHITECT_BRAIN,
        briefTaskPrompt: buildArchitectPromptForCallerLlm({
          projectBrief: args.projectBrief,
          platform: args.platform as PlatformTarget,
          mood: args.mood as BrandMood,
          neutralTemperature: args.neutralTemperature as NeutralTemperature,
          primaryHex: args.primaryHex,
          secondaryHex: args.secondaryHex,
          accentHex: args.accentHex,
          harmony: args.harmony as ColorHarmonyMode,
          customTypography: {
            displayFont: args.displayFont,
            bodyFont: args.bodyFont,
            monoFont: args.monoFont,
            scriptFallbacks: sanitizeScriptFallbacks(args.scriptFallbacks),
            baseSizePx: args.baseSizePx,
            scaleRatio: args.scaleRatio,
          },
        }),
        referenceOklchStartingPoint: referenceSeeds,
        availableBrandGradientPresetIds: [
          'silk-brand',
          'velvet-depth',
          'harmonic-horizon',
          'prism-edge',
        ],
        availableHeroGradientPresetIds: [
          'aurora-mesh',
          'spotlight-hero',
          'glass-surface',
          'executive-canvas',
        ],
        availableGradientPresetIds: [
          'silk-brand',
          'velvet-depth',
          'harmonic-horizon',
          'aurora-mesh',
          'spotlight-hero',
          'prism-edge',
          'glass-surface',
          'executive-canvas',
        ],
        nextToolToCall: 'commit_ai_designed_system',
      });
    },
  );

  // 0B. commit_ai_designed_system (Commits Caller LLM's Reasoned Colors, Custom Fonts & Reasoning through ChromaSpec's Calibration & QA Engine)
  server.registerTool(
    'commit_ai_designed_system',
    {
      title: 'Commit AI-Designed System (Caller LLM Output)',
      description:
        'Accepts a design system reasoned by YOUR OWN LLM (brand hexes, optional neutralTemperature override, custom Light/Dark token overrides, ANY custom Google Fonts + multilingual scriptFallbacks, decoupled brand/hero gradient presets, custom strategySummary & reasoning) and runs ChromaSpec’s deterministic OKLCH calibration, Dark Elevation ladder, 10-check Color Theory + CVD QA, WCAG + APCA audit, Foundation + 8-series Data-Viz builder, returning an explicit adjustedInputs diff if autoPolish shifted any hex.',
      inputSchema: {
        name: z.string().min(1).max(100),
        projectBrief: z.string().min(4).max(2500),
        strategySummary: z.string().min(10).max(1200).optional(),
        platform: platformEnum.optional().default('web-mobile'),
        mood: moodEnum.optional().default('auto'),
        neutralTemperature: neutralTempEnum
          .optional()
          .default('auto')
          .describe(
            'Optional neutral temperature lock ("warm" for ivory paper + warm obsidian with cool primaries, "cool" for Midnight Slate, "neutral" for Pure Graphite, or "auto").',
          ),
        harmony: harmonyEnum.optional().default('auto'),
        primaryHex: z.string().optional().describe('AI-chosen primary hex color (e.g. "#1D4ED8").'),
        secondaryHex: z.string().optional().describe('AI-chosen secondary hex color.'),
        accentHex: z.string().optional().describe('AI-chosen accent hex color.'),
        lightOverrides: z
          .record(z.string(), z.string())
          .optional()
          .describe('Optional partial or full map of Light mode semantic token hexes (any of the 55 keys).'),
        darkOverrides: z
          .record(z.string(), z.string())
          .optional()
          .describe('Optional partial or full map of Dark mode semantic token hexes (any of the 55 keys).'),
        typography: z
          .object({
            displayFont: z.string().min(1).max(60),
            bodyFont: z.string().min(1).max(60),
            monoFont: z.string().max(60).optional(),
            displayFallback: fallbackCategoryEnum.optional(),
            bodyFallback: fallbackCategoryEnum.optional(),
            scriptFallbacks: z
              .array(z.string().max(60))
              .max(6)
              .optional()
              .describe('Optional multilingual fallback fonts (e.g. ["Noto Sans Gujarati", "Noto Sans Devanagari"]).'),
            weights: z
              .object({
                display: z.array(z.number().int().min(100).max(900)).max(6).optional(),
                body: z.array(z.number().int().min(100).max(900)).max(6).optional(),
                mono: z.array(z.number().int().min(100).max(900)).max(6).optional(),
              })
              .optional(),
            variableAxes: z
              .string()
              .max(120)
              .optional()
              .describe('Optional CSS font-variation-settings string (e.g. \'"opsz" 72, "SOFT" 50\').'),
            baseSizePx: z.number().int().min(14).max(18).optional(),
            scaleRatio: z.number().min(1.1).max(1.414).optional(),
            scaleName: z.string().max(80).optional(),
            pairingReasoning: z.string().max(1000).optional(),
            mobileGuidance: z.string().max(1000).optional(),
          })
          .optional()
          .describe('Unrestricted custom Google Fonts, fallbacks, weights, and scale chosen by the calling LLM.'),
        reasoning: z
          .array(
            z.object({
              role: z.string().min(1).max(120),
              category: z.string().max(60).optional(),
              tokenKey: semanticTokenKeyEnum,
              summary: z.string().min(4).max(800),
              lightModeLogic: z.string().max(600).optional(),
              darkModeLogic: z.string().max(600).optional(),
              uxGuidance: z.string().max(600).optional(),
            }),
          )
          .max(24)
          .optional()
          .describe('Bespoke product-specific color reasoning written by the calling LLM.'),
        brandGradientPresetId: gradientPresetEnum
          .optional()
          .describe('High-contrast fill gradient for --gradient-brand (e.g. "silk-brand", "velvet-depth").'),
        heroGradientPresetId: gradientPresetEnum
          .optional()
          .describe('Atmospheric background wash for --gradient-hero (e.g. "aurora-mesh", "spotlight-hero").'),
        gradientPresetId: gradientPresetEnum
          .optional()
          .describe('Backward-compatible preset ID; automatically routes to brand or hero slot by category.'),
        autoPolish: z
          .boolean()
          .optional()
          .default(true)
          .describe('Run ChromaSpec’s 10-check Color Theory + CVD QA + WCAG AA calibration after committing.'),
      },
    },
    async (args) => {
      const effectivePrimary =
        args.primaryHex ||
        (typeof args.lightOverrides?.primary === 'string' ? args.lightOverrides.primary : undefined);
      const effectiveSecondary =
        args.secondaryHex ||
        (typeof args.lightOverrides?.secondary === 'string'
          ? args.lightOverrides.secondary
          : undefined);
      const effectiveAccent =
        args.accentHex ||
        (typeof args.lightOverrides?.accent === 'string' ? args.lightOverrides.accent : undefined);

      if (effectivePrimary && !isValidHex(effectivePrimary)) {
        return toolErrorResult(`Invalid primaryHex "${effectivePrimary}".`);
      }
      if (effectiveSecondary && !isValidHex(effectiveSecondary)) {
        return toolErrorResult(`Invalid secondaryHex "${effectiveSecondary}".`);
      }
      if (effectiveAccent && !isValidHex(effectiveAccent)) {
        return toolErrorResult(`Invalid accentHex "${effectiveAccent}".`);
      }

      const id = createSafeSystemId(args.name);
      const typographyOverride: Partial<TypographySystem> | undefined = args.typography
        ? {
            displayFont: sanitizeFontName(args.typography.displayFont, 'Plus Jakarta Sans'),
            bodyFont: sanitizeFontName(args.typography.bodyFont, 'DM Sans'),
            monoFont: sanitizeFontName(args.typography.monoFont || 'JetBrains Mono', 'JetBrains Mono'),
            displayFallback: args.typography.displayFallback as FontFallbackCategory | undefined,
            bodyFallback: args.typography.bodyFallback as FontFallbackCategory | undefined,
            scriptFallbacks: sanitizeScriptFallbacks(args.typography.scriptFallbacks),
            weights: args.typography.weights,
            variableAxes: args.typography.variableAxes?.trim(),
            baseSizePx: args.typography.baseSizePx ?? 16,
            scaleRatio: args.typography.scaleRatio ?? 1.25,
            scaleName:
              args.typography.scaleName ||
              `Modular (${(args.typography.scaleRatio ?? 1.25).toFixed(3)})`,
            pairingReasoning: args.typography.pairingReasoning,
            mobileGuidance: args.typography.mobileGuidance,
          }
        : undefined;

      const neutralTemp = (args.neutralTemperature ?? 'auto') as NeutralTemperature;

      const baseline = buildDesignSystemFromSeeds({
        id,
        name: args.name.trim(),
        projectBrief: args.projectBrief.trim(),
        platform: args.platform as PlatformTarget,
        mood: args.mood as BrandMood,
        neutralTemperature: neutralTemp,
        strategySummary: args.strategySummary?.trim(),
        seeds: {
          primary: effectivePrimary ? normalizeHex(effectivePrimary) : '',
          usePrimary: Boolean(effectivePrimary),
          secondary: effectiveSecondary ? normalizeHex(effectiveSecondary) : '',
          useSecondary: Boolean(effectiveSecondary),
          accent: effectiveAccent ? normalizeHex(effectiveAccent) : '',
          useAccent: Boolean(effectiveAccent),
          harmony: args.harmony as ColorHarmonyMode,
        },
        typography: typographyOverride,
        source: 'ai',
      });

      const light = sanitizePartialPalette(args.lightOverrides, baseline.light);
      const rawDark = sanitizePartialPalette(args.darkOverrides, baseline.dark);
      const dark = calibrateDarkBackgroundLadder(rawDark, light.primary, neutralTemp);

      const reasoning: ColorReasoningItem[] =
        args.reasoning && args.reasoning.length > 0
          ? args.reasoning.map((r) => ({
              role: r.role,
              category: VALID_REASONING_CATEGORIES.has(r.category as ColorReasoningItem['category'])
                ? (r.category as ColorReasoningItem['category'])
                : 'Brand',
              tokenKey: r.tokenKey,
              summary: r.summary,
              lightModeLogic:
                r.lightModeLogic || 'Calibrated in OKLCH for crisp light-mode clarity.',
              darkModeLogic:
                r.darkModeLogic || 'Calibrated for elevated dark surfaces without halation.',
              uxGuidance:
                r.uxGuidance || 'Apply consistently across interactive and structural roles.',
            }))
          : baseline.reasoning;

      let assembled: DesignSystemSpec = {
        ...baseline,
        source: 'ai',
        neutralTemperature: neutralTemp,
        light,
        dark,
        scales: {
          primary: generateTonalScale(light.primary, false),
          secondary: generateTonalScale(light.secondary, false),
          accent: generateTonalScale(light.accent, false),
          neutral: generateTonalScale(light.textMuted, true),
        },
        foundation: baseline.foundation ?? buildFoundationTokens(baseline.mood),
        dataViz: buildDataVizPalette(light, dark),
        alphaScales: buildAlphaScales(light, dark),
        reasoning,
      };

      assembled = applySelectedGradientPreset(assembled, {
        gradientPresetId: args.gradientPresetId,
        brandGradientPresetId: args.brandGradientPresetId,
        heroGradientPresetId: args.heroGradientPresetId,
      });

      const verified = args.autoPolish
        ? polishSystemWithQaEngine(assembled)
        : { system: assembled, report: null };
      const saved = store.save(verified.system);

      return toolJsonResult({
        source: 'caller-llm-verified-by-chromaspec',
        polishApplied: Boolean(args.autoPolish),
        polishChangesCount: verified.report?.changes.length ?? 0,
        adjustedInputs: verified.report?.adjustedInputs ?? [],
        reasoningSyncWarning: verified.report?.reasoningSyncWarning ?? null,
        ...formatSystemOverview(saved, baseUrl),
      });
    },
  );

  // 0C. derive_palette_from_colors (Extract & Calibrate a 10/10 System from Brand / Image Hexes)
  server.registerTool(
    'derive_palette_from_colors',
    {
      title: 'Derive System from Extracted Colors',
      description:
        'Accepts 1–12 hex colors (e.g. extracted from a logo, screenshot, or photograph), automatically classifies their brand/neutral roles in OKLCH (primary, secondary, accent, and warm/cool/neutral surface temperature), builds a complete 55-token Light & Dark design system with 8-series Data-Viz + Foundation tokens, and verifies 10/10 QA.',
      inputSchema: {
        colors: z
          .array(z.string())
          .min(1)
          .max(12)
          .describe('Array of 1–12 hex colors sampled from a brand asset, logo, or photograph.'),
        projectBrief: z.string().min(4).max(2500),
        name: z.string().min(1).max(100).optional(),
        platform: platformEnum.optional().default('web-mobile'),
        mood: moodEnum.optional().default('auto'),
        harmony: harmonyEnum.optional().default('auto'),
        neutralTemperature: neutralTempEnum
          .optional()
          .describe('Optional override; defaults to temperature inferred from sampled colors.'),
        autoPolish: z.boolean().optional().default(true),
      },
    },
    async (args) => {
      const validHexes = args.colors.filter((c) => isValidHex(c));
      if (validHexes.length === 0) {
        return toolErrorResult(
          'No valid 3- or 6-digit hex colors found in `colors`. Example: ["#0F766E", "#D97706", "#F8F6F1"].',
        );
      }

      const derived = derivePaletteSeedsFromColors(validHexes);
      const neutralTemp = (args.neutralTemperature ?? derived.neutralTemperature) as NeutralTemperature;
      const systemName = args.name?.trim() || inferNameFromBrief(args.projectBrief);
      const id = createSafeSystemId(systemName);

      const built = buildDesignSystemFromSeeds({
        id,
        name: systemName,
        projectBrief: args.projectBrief.trim(),
        platform: args.platform as PlatformTarget,
        mood: args.mood as BrandMood,
        neutralTemperature: neutralTemp,
        seeds: {
          primary: derived.primary,
          usePrimary: true,
          secondary: derived.secondary || '',
          useSecondary: Boolean(derived.secondary),
          accent: derived.accent || '',
          useAccent: Boolean(derived.accent),
          harmony: args.harmony as ColorHarmonyMode,
        },
        source: 'algorithmic',
      });

      const finalResult = args.autoPolish
        ? polishSystemWithQaEngine(built)
        : { system: built, report: null };
      const saved = store.save(finalResult.system);

      return toolJsonResult({
        extractedRoles: derived,
        polishApplied: Boolean(args.autoPolish),
        polishChangesCount: finalResult.report?.changes.length ?? 0,
        adjustedInputs: finalResult.report?.adjustedInputs ?? [],
        reasoningSyncWarning: finalResult.report?.reasoningSyncWarning ?? null,
        ...formatSystemOverview(saved, baseUrl),
      });
    },
  );

  // 1. list_catalog_options
  server.registerTool(
    'list_catalog_options',
    {
      title: 'List Catalog Options',
      description:
        'Returns ChromaSpec domain brief templates, curated Google Font pairings, modular type scale ratios, color harmony modes, the 6-layer production color taxonomy, and all 55 editable semantic token keys.',
      inputSchema: {},
    },
    async () => {
      return toolJsonResult({
        domains: DOMAIN_BRIEF_TEMPLATES,
        fontPairings: CURATED_FONT_PAIRINGS,
        scaleRatios: SCALE_RATIO_OPTIONS,
        harmonyModes: [
          'auto',
          'analogous',
          'split-complementary',
          'complementary',
          'monochrome-accent',
        ],
        moods: ['auto', 'institutional', 'editorial', 'technical', 'vibrant'],
        platforms: ['web-mobile', 'web-saas', 'mobile-app'],
        taxonomy: PRODUCTION_COLOR_TAXONOMY,
        semanticTokenKeys: ALL_SEMANTIC_TOKEN_KEYS,
      });
    },
  );

  // 2. generate_design_system
  server.registerTool(
    'generate_design_system',
    {
      title: 'Generate Design System',
      description:
        'Synthesizes a complete 55-token Light & Dark OKLCH design system (plus 50-950 tonal scales, gradients, shadows, modular typography, per-color reasoning, 10-check QA, and 40-pair WCAG 2.1 + APCA audit) from a product brief and optional pre-selected brand hex colors.',
      inputSchema: {
        projectBrief: z
          .string()
          .min(4)
          .max(2500)
          .describe('Description of the website or mobile app, target audience, and desired mood.'),
        name: z
          .string()
          .min(1)
          .max(100)
          .optional()
          .describe('Optional concise design system name (e.g., "Cohort Academy").'),
        platform: platformEnum.optional().default('web-mobile'),
        mood: moodEnum.optional().default('auto'),
        neutralTemperature: neutralTempEnum.optional().default('auto'),
        primaryHex: z
          .string()
          .optional()
          .describe('Optional pre-selected primary hex color (e.g. "#2563EB").'),
        secondaryHex: z
          .string()
          .optional()
          .describe('Optional pre-selected secondary hex color (e.g. "#0D9488").'),
        accentHex: z
          .string()
          .optional()
          .describe('Optional pre-selected accent hex color (e.g. "#D97706").'),
        harmony: harmonyEnum
          .optional()
          .default('auto')
          .describe('Color wheel harmony relationship when deriving unpinned brand colors.'),
        pairingId: z
          .string()
          .optional()
          .describe('Optional curated font pairing ID from list_catalog_options.'),
        displayFont: z.string().max(60).optional(),
        bodyFont: z.string().max(60).optional(),
        monoFont: z.string().max(60).optional(),
        displayFallback: fallbackCategoryEnum.optional(),
        bodyFallback: fallbackCategoryEnum.optional(),
        scriptFallbacks: z.array(z.string().max(60)).max(6).optional(),
        brandGradientPresetId: gradientPresetEnum.optional(),
        heroGradientPresetId: gradientPresetEnum.optional(),
        baseSizePx: z.number().int().min(14).max(18).optional(),
        scaleRatio: z.number().min(1.1).max(1.414).optional(),
        variation: z
          .number()
          .int()
          .min(0)
          .max(9999)
          .optional()
          .default(0)
          .describe('Numeric seed variation to explore fresh dynamic color directions.'),
        autoPolish: z
          .boolean()
          .optional()
          .default(true)
          .describe('Automatically run the 10-check Color Theory & CVD QA polish pass.'),
      },
    },
    async (args) => {
      if (args.primaryHex && !isValidHex(args.primaryHex)) {
        return toolErrorResult(`Invalid primaryHex "${args.primaryHex}". Provide a 3- or 6-digit hex color like "#1D4ED8".`);
      }
      if (args.secondaryHex && !isValidHex(args.secondaryHex)) {
        return toolErrorResult(`Invalid secondaryHex "${args.secondaryHex}". Provide a 3- or 6-digit hex color like "#0D9488".`);
      }
      if (args.accentHex && !isValidHex(args.accentHex)) {
        return toolErrorResult(`Invalid accentHex "${args.accentHex}". Provide a 3- or 6-digit hex color like "#D97706".`);
      }

      const curatedPairing = args.pairingId
        ? CURATED_FONT_PAIRINGS.find((p) => p.id === args.pairingId)
        : undefined;

      const typographyOverride: Partial<TypographySystem> | undefined =
        curatedPairing ||
        args.displayFont ||
        args.bodyFont ||
        args.monoFont ||
        args.displayFallback ||
        args.bodyFallback ||
        (args.scriptFallbacks && args.scriptFallbacks.length > 0) ||
        args.baseSizePx ||
        args.scaleRatio
          ? {
              ...(curatedPairing
                ? {
                    displayFont: curatedPairing.displayFont,
                    bodyFont: curatedPairing.bodyFont,
                    monoFont: curatedPairing.monoFont,
                    pairingReasoning: curatedPairing.reasoning,
                  }
                : {}),
              ...(args.displayFont ? { displayFont: sanitizeFontName(args.displayFont) } : {}),
              ...(args.bodyFont ? { bodyFont: sanitizeFontName(args.bodyFont, 'DM Sans') } : {}),
              ...(args.monoFont ? { monoFont: sanitizeFontName(args.monoFont, 'JetBrains Mono') } : {}),
              ...(args.displayFallback
                ? { displayFallback: args.displayFallback as FontFallbackCategory }
                : {}),
              ...(args.bodyFallback
                ? { bodyFallback: args.bodyFallback as FontFallbackCategory }
                : {}),
              ...(args.scriptFallbacks
                ? { scriptFallbacks: sanitizeScriptFallbacks(args.scriptFallbacks) }
                : {}),
              ...(args.baseSizePx ? { baseSizePx: args.baseSizePx } : {}),
              ...(args.scaleRatio ? { scaleRatio: args.scaleRatio } : {}),
            }
          : undefined;

      const systemName = args.name?.trim() || inferNameFromBrief(args.projectBrief);
      const id = createSafeSystemId(systemName);

      let built = buildDesignSystemFromSeeds({
        id,
        name: systemName,
        projectBrief: args.projectBrief.trim(),
        platform: args.platform as PlatformTarget,
        mood: args.mood as BrandMood,
        neutralTemperature: args.neutralTemperature as NeutralTemperature,
        seeds: {
          primary: args.primaryHex ? normalizeHex(args.primaryHex) : '',
          usePrimary: Boolean(args.primaryHex),
          secondary: args.secondaryHex ? normalizeHex(args.secondaryHex) : '',
          useSecondary: Boolean(args.secondaryHex),
          accent: args.accentHex ? normalizeHex(args.accentHex) : '',
          useAccent: Boolean(args.accentHex),
          harmony: args.harmony as ColorHarmonyMode,
        },
        typography: typographyOverride,
        source: 'algorithmic',
        variation: args.variation,
      });

      if (args.brandGradientPresetId || args.heroGradientPresetId) {
        built = applySelectedGradientPreset(built, {
          brandGradientPresetId: args.brandGradientPresetId,
          heroGradientPresetId: args.heroGradientPresetId,
        });
      }

      const finalResult = args.autoPolish ? polishSystemWithQaEngine(built) : { system: built, report: null };
      const saved = store.save(finalResult.system);

      return toolJsonResult({
        ...formatSystemOverview(saved, baseUrl),
        polishApplied: Boolean(args.autoPolish),
        polishChangesCount: finalResult.report?.changes.length ?? 0,
        adjustedInputs: finalResult.report?.adjustedInputs ?? [],
        reasoningSyncWarning: finalResult.report?.reasoningSyncWarning ?? null,
      });
    },
  );

  // 3. regenerate_variation
  server.registerTool(
    'regenerate_variation',
    {
      title: 'Regenerate Fresh Variation',
      description:
        'Generates a fresh dynamic OKLCH color direction for an existing systemId (same as clicking "Fresh Palette" in the Studio) while preserving its product brief, neutralTemperature, gradients, and typography.',
      inputSchema: {
        systemId: z.string().min(1).max(80),
        variation: z.number().int().min(1).max(9999).optional(),
        mood: moodEnum.optional(),
        harmony: harmonyEnum.optional(),
        neutralTemperature: neutralTempEnum.optional(),
        autoPolish: z.boolean().optional().default(true),
      },
    },
    async (args) => {
      const existing = store.get(args.systemId);
      if (!existing) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`);
      }

      const nextVariation = args.variation ?? Math.floor(Date.now() % 9000) + 1;
      let rebuilt = buildDesignSystemFromSeeds({
        id: existing.id,
        name: existing.name,
        projectBrief: existing.projectBrief,
        platform: existing.platform,
        mood: (args.mood ?? existing.mood) as BrandMood,
        neutralTemperature: (args.neutralTemperature ?? existing.neutralTemperature ?? 'auto') as NeutralTemperature,
        seeds: {
          primary: '',
          usePrimary: false,
          secondary: '',
          useSecondary: false,
          accent: '',
          useAccent: false,
          harmony: (args.harmony ?? existing.seeds.harmony) as ColorHarmonyMode,
        },
        typography: existing.typography,
        source: 'algorithmic',
        variation: nextVariation,
      });

      rebuilt = applySelectedGradientPreset(rebuilt, {
        brandGradientPresetId: existing.selectedBrandGradientId || existing.selectedGradientId,
        heroGradientPresetId: existing.selectedHeroGradientId,
      });

      const finalSpec = args.autoPolish ? polishSystemWithQaEngine(rebuilt).system : rebuilt;
      const saved = store.save(finalSpec);
      return toolJsonResult({
        variationUsed: nextVariation,
        ...formatSystemOverview(saved, baseUrl),
      });
    },
  );

  // 4. list_design_systems
  server.registerTool(
    'list_design_systems',
    {
      title: 'List Design Systems',
      description:
        'Lists all design systems stored in the live ChromaSpec MCP workspace with their IDs, brand swatches, typography, QA/WCAG scores, and preview links.',
      inputSchema: {},
    },
    async () => {
      const items = store.listSummaries().map((s) => ({
        ...s,
        links: buildLinks(baseUrl, s.id),
      }));
      return toolJsonResult({
        count: items.length,
        systems: items,
      });
    },
  );

  // 5. get_design_system
  server.registerTool(
    'get_design_system',
    {
      title: 'Get Design System',
      description:
        'Retrieves the complete structured DesignSystemSpec JSON (or a focused section: tokens, scales, typography, reasoning, gradients_shadows, foundation, dataViz) for a systemId. Accepts both "full" and "all".',
      inputSchema: {
        systemId: z.string().min(1).max(80),
        section: z
          .enum([
            'full',
            'all',
            'tokens',
            'scales',
            'typography',
            'reasoning',
            'gradients_shadows',
            'foundation',
            'dataViz',
          ])
          .optional()
          .default('full'),
      },
    },
    async (args) => {
      const spec = store.get(args.systemId);
      if (!spec) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`);
      }

      if (args.section === 'tokens') {
        return toolJsonResult({
          systemId: spec.id,
          name: spec.name,
          neutralTemperature: spec.neutralTemperature ?? 'auto',
          light: spec.light,
          dark: spec.dark,
        });
      }
      if (args.section === 'scales') {
        return toolJsonResult({
          systemId: spec.id,
          name: spec.name,
          scales: spec.scales,
        });
      }
      if (args.section === 'typography') {
        return toolJsonResult({
          systemId: spec.id,
          name: spec.name,
          typography: spec.typography,
          scaleSteps: computeTypeScale(spec.typography),
        });
      }
      if (args.section === 'reasoning') {
        return toolJsonResult({
          systemId: spec.id,
          name: spec.name,
          strategySummary: spec.strategySummary,
          reasoning: spec.reasoning,
        });
      }
      if (args.section === 'gradients_shadows') {
        return toolJsonResult({
          systemId: spec.id,
          name: spec.name,
          selectedBrandGradientId:
            spec.selectedBrandGradientId || spec.selectedGradientId || 'silk-brand',
          selectedHeroGradientId: spec.selectedHeroGradientId || 'aurora-mesh',
          gradients: spec.gradients,
          gradientPresets: spec.gradientPresets,
          shadows: spec.shadows,
        });
      }
      if (args.section === 'foundation') {
        return toolJsonResult({
          systemId: spec.id,
          name: spec.name,
          foundation: spec.foundation ?? buildFoundationTokens(spec.mood),
        });
      }
      if (args.section === 'dataViz') {
        return toolJsonResult({
          systemId: spec.id,
          name: spec.name,
          dataViz: spec.dataViz ?? buildDataVizPalette(spec.light, spec.dark),
        });
      }

      return toolJsonResult({
        system: spec,
        links: buildLinks(baseUrl, spec.id),
      });
    },
  );

  // 6. edit_color_tokens
  server.registerTool(
    'edit_color_tokens',
    {
      title: 'Edit Color Tokens',
      description:
        'Edits one or multiple semantic color tokens in Light and/or Dark mode on an existing systemId, automatically rebuilding affected 50-950 tonal scales, decoupled gradients, shadows, and 8-series Data-Viz.',
      inputSchema: {
        systemId: z.string().min(1).max(80),
        edits: z
          .array(
            z.object({
              mode: z.enum(['light', 'dark']),
              token: semanticTokenKeyEnum,
              hex: z.string().describe('3- or 6-digit hex color like "#1D4ED8".'),
            }),
          )
          .min(1)
          .max(110),
        recalibrateDarkLadder: z
          .boolean()
          .optional()
          .default(false)
          .describe('If true, re-calibrates the 5-step dark background elevation ladder after edits.'),
      },
    },
    async (args) => {
      const existing = store.get(args.systemId);
      if (!existing) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`);
      }

      for (const edit of args.edits) {
        if (!isValidHex(edit.hex)) {
          return toolErrorResult(
            `Invalid hex "${edit.hex}" for ${edit.mode}.${edit.token}. Provide a valid hex like "#2563EB".`,
          );
        }
      }

      const nextLight: ModePalette = { ...existing.light };
      let nextDark: ModePalette = { ...existing.dark };
      const appliedChanges: Array<{
        mode: PreviewThemeMode;
        token: SemanticTokenKey;
        beforeHex: string;
        afterHex: string;
      }> = [];

      let rebuildPrimaryScale = false;
      let rebuildSecondaryScale = false;
      let rebuildAccentScale = false;
      let rebuildNeutralScale = false;

      for (const edit of args.edits) {
        const normalized = normalizeHex(edit.hex);
        const targetPalette = edit.mode === 'light' ? nextLight : nextDark;
        const beforeHex = targetPalette[edit.token];
        targetPalette[edit.token] = normalized;
        appliedChanges.push({
          mode: edit.mode,
          token: edit.token,
          beforeHex,
          afterHex: normalized,
        });
        if (edit.mode === 'light') {
          if (edit.token === 'primary') rebuildPrimaryScale = true;
          if (edit.token === 'secondary') rebuildSecondaryScale = true;
          if (edit.token === 'accent') rebuildAccentScale = true;
          if (edit.token === 'textMuted' || edit.token === 'bgCanvas') rebuildNeutralScale = true;
        }
      }

      if (args.recalibrateDarkLadder) {
        nextDark = calibrateDarkBackgroundLadder(
          nextDark,
          nextLight.primary,
          existing.neutralTemperature ?? 'auto',
        );
      }

      const gradBundle = buildGradientsAndShadows(
        nextLight,
        nextDark,
        existing.selectedBrandGradientId || existing.selectedGradientId || 'silk-brand',
        existing.selectedHeroGradientId || 'aurora-mesh',
      );
      const updated: DesignSystemSpec = {
        ...existing,
        light: nextLight,
        dark: nextDark,
        scales: {
          primary: rebuildPrimaryScale
            ? generateTonalScale(nextLight.primary, false)
            : existing.scales.primary,
          secondary: rebuildSecondaryScale
            ? generateTonalScale(nextLight.secondary, false)
            : existing.scales.secondary,
          accent: rebuildAccentScale
            ? generateTonalScale(nextLight.accent, false)
            : existing.scales.accent,
          neutral: rebuildNeutralScale
            ? generateTonalScale(nextLight.textMuted, true)
            : existing.scales.neutral,
        },
        ...gradBundle,
        dataViz: buildDataVizPalette(nextLight, nextDark),
        alphaScales: buildAlphaScales(nextLight, nextDark),
      };

      const saved = store.save(updated);
      return toolJsonResult({
        appliedChanges,
        ...formatSystemOverview(saved, baseUrl),
      });
    },
  );

  // 6B. update_metadata_and_reasoning (Sync copy, neutralTemperature, or mood without recreating system)
  server.registerTool(
    'update_metadata_and_reasoning',
    {
      title: 'Update Metadata, Neutral Temp & Reasoning',
      description:
        'Updates name, projectBrief, strategySummary, mood (rebuilding foundation tokens), neutralTemperature (recalibrating Light/Dark neutral surfaces, inks, and borders), and/or per-color reasoning items on an existing systemId without recreating it — ideal for syncing written rationale after autoPolish adjusts a seed hex.',
      inputSchema: {
        systemId: z.string().min(1).max(80),
        name: z.string().min(1).max(100).optional(),
        projectBrief: z.string().min(4).max(2500).optional(),
        strategySummary: z.string().min(10).max(1400).optional(),
        mood: moodEnum.optional(),
        neutralTemperature: neutralTempEnum.optional(),
        replaceReasoning: z
          .boolean()
          .optional()
          .default(false)
          .describe('If false (default), updates/appends matching tokenKey entries; if true, replaces the full reasoning array.'),
        reasoning: z
          .array(
            z.object({
              role: z.string().min(1).max(120),
              category: z.string().max(60).optional(),
              tokenKey: semanticTokenKeyEnum,
              summary: z.string().min(4).max(800),
              lightModeLogic: z.string().max(600).optional(),
              darkModeLogic: z.string().max(600).optional(),
              uxGuidance: z.string().max(600).optional(),
            }),
          )
          .max(24)
          .optional(),
      },
    },
    async (args) => {
      const existing = store.get(args.systemId);
      if (!existing) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`);
      }

      let next: DesignSystemSpec = { ...existing };

      if (args.name) next.name = args.name.trim();
      if (args.projectBrief) next.projectBrief = args.projectBrief.trim();
      if (args.strategySummary) next.strategySummary = args.strategySummary.trim();

      if (args.mood) {
        next.mood = args.mood as BrandMood;
        next.foundation = buildFoundationTokens(next.mood);
      }

      if (args.neutralTemperature && args.neutralTemperature !== next.neutralTemperature) {
        next = applyNeutralTemperatureToSystem(next, args.neutralTemperature as NeutralTemperature);
      }

      if (args.reasoning && args.reasoning.length > 0) {
        const sanitizedItems: ColorReasoningItem[] = args.reasoning.map((r) => ({
          role: r.role,
          category: VALID_REASONING_CATEGORIES.has(r.category as ColorReasoningItem['category'])
            ? (r.category as ColorReasoningItem['category'])
            : 'Brand',
          tokenKey: r.tokenKey,
          summary: r.summary,
          lightModeLogic:
            r.lightModeLogic || 'Calibrated in OKLCH for crisp light-mode clarity.',
          darkModeLogic:
            r.darkModeLogic || 'Calibrated for elevated dark surfaces without halation.',
          uxGuidance: r.uxGuidance || 'Apply consistently across interactive and structural roles.',
        }));

        if (args.replaceReasoning) {
          next.reasoning = sanitizedItems;
        } else {
          const merged = [...next.reasoning];
          for (const item of sanitizedItems) {
            const idx = merged.findIndex((m) => m.tokenKey === item.tokenKey);
            if (idx >= 0) {
              merged[idx] = item;
            } else {
              merged.push(item);
            }
          }
          next.reasoning = merged;
        }
      }

      const saved = store.save(next);
      return toolJsonResult({
        updatedFields: [
          args.name ? 'name' : null,
          args.projectBrief ? 'projectBrief' : null,
          args.strategySummary ? 'strategySummary' : null,
          args.mood ? 'mood' : null,
          args.neutralTemperature ? 'neutralTemperature' : null,
          args.reasoning ? 'reasoning' : null,
        ].filter(Boolean),
        reasoningCount: saved.reasoning.length,
        ...formatSystemOverview(saved, baseUrl),
      });
    },
  );

  // 7. update_typography
  server.registerTool(
    'update_typography',
    {
      title: 'Update Typography',
      description:
        'Updates Display, Body, and Mono Google Fonts, serif/sans fallback stack, multilingual scriptFallbacks (e.g. Noto Sans Gujarati), font weights, variableAxes, base font size, and modular type scale ratio for a systemId.',
      inputSchema: {
        systemId: z.string().min(1).max(80),
        pairingId: z
          .string()
          .optional()
          .describe('Optional curated pairing ID from list_catalog_options.'),
        displayFont: z.string().max(60).optional(),
        bodyFont: z.string().max(60).optional(),
        monoFont: z.string().max(60).optional(),
        displayFallback: fallbackCategoryEnum.optional(),
        bodyFallback: fallbackCategoryEnum.optional(),
        scriptFallbacks: z.array(z.string().max(60)).max(6).optional(),
        weights: z
          .object({
            display: z.array(z.number().int().min(100).max(900)).max(6).optional(),
            body: z.array(z.number().int().min(100).max(900)).max(6).optional(),
            mono: z.array(z.number().int().min(100).max(900)).max(6).optional(),
          })
          .optional(),
        variableAxes: z.string().max(120).optional(),
        baseSizePx: z.number().int().min(14).max(18).optional(),
        scaleRatio: z.number().min(1.1).max(1.414).optional(),
        scaleName: z.string().max(80).optional(),
        pairingReasoning: z.string().max(800).optional(),
        mobileGuidance: z.string().max(800).optional(),
      },
    },
    async (args) => {
      const existing = store.get(args.systemId);
      if (!existing) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`);
      }

      const curated = args.pairingId
        ? CURATED_FONT_PAIRINGS.find((p) => p.id === args.pairingId)
        : undefined;
      if (args.pairingId && !curated) {
        return toolErrorResult(
          `Unknown pairingId "${args.pairingId}". Valid IDs: ${CURATED_FONT_PAIRINGS.map((p) => p.id).join(', ')}`,
        );
      }

      const matchedScale = args.scaleRatio
        ? SCALE_RATIO_OPTIONS.find((s) => Math.abs(s.value - args.scaleRatio!) < 0.005)
        : undefined;

      const nextTypography: TypographySystem = {
        ...existing.typography,
        ...(curated
          ? {
              displayFont: curated.displayFont,
              bodyFont: curated.bodyFont,
              monoFont: curated.monoFont,
              pairingReasoning: curated.reasoning,
            }
          : {}),
        ...(args.displayFont ? { displayFont: sanitizeFontName(args.displayFont) } : {}),
        ...(args.bodyFont ? { bodyFont: sanitizeFontName(args.bodyFont, 'DM Sans') } : {}),
        ...(args.monoFont ? { monoFont: sanitizeFontName(args.monoFont, 'JetBrains Mono') } : {}),
        ...(args.displayFallback
          ? { displayFallback: args.displayFallback as FontFallbackCategory }
          : {}),
        ...(args.bodyFallback
          ? { bodyFallback: args.bodyFallback as FontFallbackCategory }
          : {}),
        ...(args.scriptFallbacks !== undefined
          ? { scriptFallbacks: sanitizeScriptFallbacks(args.scriptFallbacks) }
          : {}),
        ...(args.weights ? { weights: args.weights } : {}),
        ...(args.variableAxes !== undefined ? { variableAxes: args.variableAxes.trim() } : {}),
        ...(args.baseSizePx !== undefined ? { baseSizePx: args.baseSizePx } : {}),
        ...(args.scaleRatio !== undefined
          ? {
              scaleRatio: args.scaleRatio,
              scaleName:
                args.scaleName?.trim() ||
                matchedScale?.label ||
                `Custom Modular (${args.scaleRatio.toFixed(3)})`,
            }
          : args.scaleName
            ? { scaleName: args.scaleName.trim() }
            : {}),
        ...(args.pairingReasoning ? { pairingReasoning: args.pairingReasoning.trim() } : {}),
        ...(args.mobileGuidance ? { mobileGuidance: args.mobileGuidance.trim() } : {}),
      };

      const saved = store.save({ ...existing, typography: nextTypography });
      return toolJsonResult({
        systemId: saved.id,
        typography: saved.typography,
        scaleSteps: computeTypeScale(saved.typography),
        links: buildLinks(baseUrl, saved.id),
      });
    },
  );

  // 7B. select_gradient_preset (Decoupled Brand Fill vs Atmospheric Hero Wash Selection)
  server.registerTool(
    'select_gradient_preset',
    {
      title: 'Inspect & Select OKLCH Gradient Preset',
      description:
        'Lists all 8 perceptually OKLCH-blended Light & Dark gradient presets generated for a systemId, and independently sets brandGradientPresetId (--gradient-brand high-contrast fills) and/or heroGradientPresetId (--gradient-hero atmospheric canvas washes). Also supports legacy gradientPresetId, which automatically routes Atmospheric/Surface presets to --gradient-hero without overwriting --gradient-brand.',
      inputSchema: {
        systemId: z.string().min(1).max(80),
        brandGradientPresetId: gradientPresetEnum
          .optional()
          .describe('High-contrast fill preset for --gradient-brand (e.g. "silk-brand", "velvet-depth", "harmonic-horizon", "prism-edge").'),
        heroGradientPresetId: gradientPresetEnum
          .optional()
          .describe('Atmospheric background wash preset for --gradient-hero (e.g. "aurora-mesh", "spotlight-hero", "glass-surface", "executive-canvas").'),
        gradientPresetId: gradientPresetEnum
          .optional()
          .describe('Backward-compatible preset ID routed automatically to brand or hero by category.'),
      },
    },
    async (args) => {
      const existing = store.get(args.systemId);
      if (!existing) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`);
      }

      const hasChange = Boolean(
        args.brandGradientPresetId || args.heroGradientPresetId || args.gradientPresetId,
      );
      const updated = hasChange
        ? store.save(
            applySelectedGradientPreset(existing, {
              gradientPresetId: args.gradientPresetId,
              brandGradientPresetId: args.brandGradientPresetId,
              heroGradientPresetId: args.heroGradientPresetId,
            }),
          )
        : existing;

      const lightPresets =
        updated.gradientPresets?.light ?? buildPaletteGradientPresets(updated.light, 'light');
      const darkPresets =
        updated.gradientPresets?.dark ?? buildPaletteGradientPresets(updated.dark, 'dark');

      return toolJsonResult({
        systemId: updated.id,
        selectedBrandGradientId:
          updated.selectedBrandGradientId || updated.selectedGradientId || 'silk-brand',
        selectedHeroGradientId: updated.selectedHeroGradientId || 'aurora-mesh',
        selectedGradientId:
          updated.selectedBrandGradientId || updated.selectedGradientId || 'silk-brand',
        activeGradients: updated.gradients,
        presets: {
          light: lightPresets,
          dark: darkPresets,
        },
        links: buildLinks(baseUrl, updated.id),
      });
    },
  );

  // 8. audit_wcag_contrast
  server.registerTool(
    'audit_wcag_contrast',
    {
      title: 'Audit WCAG 2.1 Contrast',
      description:
        'Runs ChromaSpec’s 40-pair WCAG 2.1 AA/AAA (incl. SC 1.4.11) + APCA contrast audit across Light and Dark modes for a systemId.',
      inputSchema: {
        systemId: z.string().min(1).max(80),
        mode: z.enum(['all', 'light', 'dark']).optional().default('all'),
        onlyFailingAA: z.boolean().optional().default(false),
      },
    },
    async (args) => {
      const existing = store.get(args.systemId);
      if (!existing) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`);
      }

      const audit = auditDesignSystem(existing);
      let items = audit.items;
      if (args.mode !== 'all') {
        items = items.filter((item) => item.mode === args.mode);
      }
      if (args.onlyFailingAA) {
        items = items.filter((item) =>
          item.isLargeOrUi ? !item.contrast.aaLarge : !item.contrast.aaNormal,
        );
      }

      return toolJsonResult({
        systemId: existing.id,
        summary: {
          overallPassAA: audit.overallPassAA,
          overallTotal: audit.overallTotal,
          lightPassAA: audit.lightPassAA,
          lightPassAAA: audit.lightPassAAA,
          lightTotal: audit.lightTotal,
          darkPassAA: audit.darkPassAA,
          darkPassAAA: audit.darkPassAAA,
          darkTotal: audit.darkTotal,
        },
        items,
      });
    },
  );

  // 9. check_color_contrast
  server.registerTool(
    'check_color_contrast',
    {
      title: 'Check Custom Color Contrast',
      description:
        'Calculates exact WCAG 2.1 contrast ratio, AA/AAA grades, OKLCH coordinates, and an OKLCH-calibrated accessible foreground suggestion for any foreground/background hex pair.',
      inputSchema: {
        foregroundHex: z.string().describe('Foreground hex color, e.g. "#1D4ED8".'),
        backgroundHex: z.string().describe('Background hex color, e.g. "#FFFFFF".'),
        targetRatio: z
          .number()
          .min(3.0)
          .max(15.0)
          .optional()
          .default(4.5)
          .describe('Optional target contrast ratio for suggested fix (default 4.5 for AA, 7.0 for AAA).'),
      },
    },
    async (args) => {
      if (!isValidHex(args.foregroundHex) || !isValidHex(args.backgroundHex)) {
        return toolErrorResult('Both foregroundHex and backgroundHex must be valid 3- or 6-digit hex colors.');
      }

      const fg = normalizeHex(args.foregroundHex);
      const bg = normalizeHex(args.backgroundHex);
      const contrast = evaluateContrast(fg, bg);
      const suggestedFg =
        contrast.ratio >= args.targetRatio ? fg : ensureContrast(fg, bg, args.targetRatio);
      const suggestedContrast = evaluateContrast(suggestedFg, bg);

      return toolJsonResult({
        foregroundHex: fg,
        backgroundHex: bg,
        foregroundOklch: formatOklchString(fg),
        backgroundOklch: formatOklchString(bg),
        contrast,
        targetRatio: args.targetRatio,
        meetsTarget: contrast.ratio >= args.targetRatio,
        suggestedForegroundHex: suggestedFg,
        suggestedContrast,
      });
    },
  );

  // 10. optimize_wcag_contrast
  server.registerTool(
    'optimize_wcag_contrast',
    {
      title: 'Optimize WCAG Contrast (AA / AAA)',
      description:
        'Automatically upgrades all failing contrast pairs on a systemId to WCAG 2.1 AA or AAA using perceptual OKLCH lightness adjustments while preserving brand hue identity.',
      inputSchema: {
        systemId: z.string().min(1).max(80),
        targetLevel: z.enum(['AA', 'AAA']).default('AA'),
      },
    },
    async (args) => {
      const existing = store.get(args.systemId);
      if (!existing) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`);
      }

      const result = optimizeSystemContrastWithReport(existing, args.targetLevel);
      const saved = store.save(result.system);

      return toolJsonResult({
        report: result.report,
        ...formatSystemOverview(saved, baseUrl),
      });
    },
  );

  // 11. fix_single_contrast_pair
  server.registerTool(
    'fix_single_contrast_pair',
    {
      title: 'Fix Single Contrast Pair',
      description:
        'Surgically fixes a single WCAG audit pair (identified by its pairId from audit_wcag_contrast, e.g. "dark-primary-link-surface" or "light-btn-primary-label") without changing unrelated tokens.',
      inputSchema: {
        systemId: z.string().min(1).max(80),
        pairId: z.string().min(1).max(80),
        targetLevel: z.enum(['AA', 'AAA']).optional().default('AA'),
      },
    },
    async (args) => {
      const existing = store.get(args.systemId);
      if (!existing) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`);
      }

      const audit = auditDesignSystem(existing);
      const targetItem = audit.items.find((i) => i.id === args.pairId);
      if (!targetItem) {
        return toolErrorResult(
          `Unknown pairId "${args.pairId}". Valid pair IDs include: ${audit.items
            .slice(0, 10)
            .map((i) => i.id)
            .join(', ')} ... (run audit_wcag_contrast to list all ${audit.overallTotal}).`,
        );
      }

      const result = fixSingleAuditPair(existing, targetItem, args.targetLevel);
      const saved = store.save(result.system);

      return toolJsonResult({
        report: result.report,
        ...formatSystemOverview(saved, baseUrl),
      });
    },
  );

  // 12. run_color_theory_qa
  server.registerTool(
    'run_color_theory_qa',
    {
      title: 'Run 10-Check Color Theory & CVD QA',
      description:
        'Audits a systemId against ChromaSpec’s 10 production color-theory & visual-craft invariants (60-30-10 budget, harmonic coherence, neutral temperature purity, dark elevation physics, decoupled CTA vs link inks, semantic separation, and Deuteranopia/Protanopia CVD simulation).',
      inputSchema: {
        systemId: z.string().min(1).max(80),
      },
    },
    async (args) => {
      const existing = store.get(args.systemId);
      if (!existing) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`);
      }

      const report = runColorTheoryQa(existing);
      return toolJsonResult({
        systemId: existing.id,
        name: existing.name,
        report,
      });
    },
  );

  // 13. auto_polish_qa
  server.registerTool(
    'auto_polish_qa',
    {
      title: 'Auto-Polish Color Harmony & QA',
      description:
        'Repairs harmony clashes, dark-mode elevation defects, CVD red/green collisions, and AA contrast failures on a systemId in one atomic pass, returning the full change log.',
      inputSchema: {
        systemId: z.string().min(1).max(80),
      },
    },
    async (args) => {
      const existing = store.get(args.systemId);
      if (!existing) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`);
      }

      const result = polishSystemWithQaEngine(existing);
      const saved = store.save(result.system);

      return toolJsonResult({
        polishReport: result.report,
        ...formatSystemOverview(saved, baseUrl),
      });
    },
  );

  // 14. export_design_artifacts
  server.registerTool(
    'export_design_artifacts',
    {
      title: 'Export Production Artifacts',
      description:
        'Generates production-ready artifacts across web, Tailwind v3/v4, shadcn/ui, native mobile, Figma/W3C DTCG, single-file inline <style>, and portable .chromaspec.json lockfiles. Formats: markdown, tailwind, tailwind-v4, shadcn, css, css-modern (native oklch(), color-mix(), light-dark(), fluid clamp(), .dark-dim, prefers-contrast, forced-colors), inline-style, dtcg, swiftui, compose, lockfile, json, or all. Pass optional outputDir (inside workspace) to write files directly to disk.',
      inputSchema: {
        systemId: z.string().min(1).max(80),
        format: z
          .enum([
            'markdown',
            'tailwind',
            'tailwind-v4',
            'shadcn',
            'css',
            'css-modern',
            'inline-style',
            'dtcg',
            'swiftui',
            'compose',
            'lockfile',
            'json',
            'all',
            'full',
          ])
          .default('markdown'),
        modernCss: z
          .boolean()
          .optional()
          .describe(
            'When format is "css" or "all", emit native OKLCH + light-dark() + color-mix() progressive enhancements (defaults to true).',
          ),
        outputDir: z
          .string()
          .max(240)
          .optional()
          .describe(
            'Optional workspace-relative directory (e.g. "./design-tokens") to write exported file(s) directly to disk instead of returning giant inline blobs.',
          ),
      },
    },
    async (args) => {
      const existing = store.get(args.systemId);
      if (!existing) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`, 'SYSTEM_NOT_FOUND');
      }

      const slug = slugifyFilename(existing.name);
      const isAll = args.format === 'all' || args.format === 'full';
      const useModernCss = args.format === 'css-modern' ? true : args.modernCss !== false;

      if (args.outputDir) {
        let resolvedDir: string;
        try {
          resolvedDir = resolveSafeWorkspacePath(args.outputDir);
        } catch (err) {
          return toolErrorResult(
            err instanceof Error ? err.message : 'Invalid outputDir path.',
            'PATH_TRAVERSAL_BLOCKED',
          );
        }

        const filesToWrite: Array<{ format: string; filename: string; content: string }> = [];
        if (args.format === 'markdown' || isAll) {
          filesToWrite.push({
            format: 'markdown',
            filename: `${slug}-design-spec.md`,
            content: generateMarkdownSpec(existing),
          });
        }
        if (args.format === 'tailwind' || isAll) {
          filesToWrite.push({
            format: 'tailwind',
            filename: 'tailwind.config.ts',
            content: generateTailwindConfig(existing),
          });
        }
        if (args.format === 'tailwind-v4' || isAll) {
          filesToWrite.push({
            format: 'tailwind-v4',
            filename: 'theme-v4.css',
            content: generateTailwindV4ThemeCss(existing),
          });
        }
        if (args.format === 'shadcn' || isAll) {
          filesToWrite.push({
            format: 'shadcn',
            filename: 'shadcn-theme.css',
            content: generateShadcnCssVariables(existing),
          });
        }
        if (args.format === 'css' || args.format === 'css-modern' || isAll) {
          filesToWrite.push({
            format: args.format === 'css-modern' ? 'css-modern' : 'css',
            filename: 'tokens.css',
            content: generateCssVariables(existing, { modernCss: useModernCss }),
          });
        }
        if (args.format === 'inline-style') {
          filesToWrite.push({
            format: 'inline-style',
            filename: `${slug}-inline-style.html`,
            content: generateInlineStyleSnippet(existing),
          });
        }
        if (args.format === 'dtcg' || isAll) {
          filesToWrite.push({
            format: 'dtcg',
            filename: 'tokens.dtcg.json',
            content: generateDtcgTokensJson(existing),
          });
        }
        if (args.format === 'swiftui' || isAll) {
          filesToWrite.push({
            format: 'swiftui',
            filename: 'ChromaSpecTokens.swift',
            content: generateSwiftUiTokens(existing),
          });
        }
        if (args.format === 'compose' || isAll) {
          filesToWrite.push({
            format: 'compose',
            filename: 'ChromaSpecTheme.kt',
            content: generateComposeTokens(existing),
          });
        }
        if (args.format === 'lockfile' || isAll) {
          filesToWrite.push({
            format: 'lockfile',
            filename: `${slug}.chromaspec.json`,
            content: serializeChromaSpecLockfile(existing),
          });
        }
        if (args.format === 'json') {
          filesToWrite.push({
            format: 'json',
            filename: `${slug}-design-system.json`,
            content: JSON.stringify(existing, null, 2),
          });
        }

        try {
          const writtenFiles = filesToWrite.map((item) => {
            const target = resolveSafeWorkspacePath(path.join(resolvedDir, item.filename));
            const res = writeSafeWorkspaceFile(target, item.content);
            return {
              format: item.format,
              filename: item.filename,
              path: res.path,
              relativePath: res.relativePath,
              bytes: res.bytes,
            };
          });
          return toolJsonResult({
            systemId: existing.id,
            name: existing.name,
            writtenToDisk: true,
            writtenFiles,
            links: buildLinks(baseUrl, existing.id),
          });
        } catch (err) {
          return toolErrorResult(
            err instanceof Error ? err.message : 'Failed to write exported files to disk.',
            'IO_ERROR',
          );
        }
      }

      if (args.format === 'markdown') {
        return {
          content: [{ type: 'text' as const, text: generateMarkdownSpec(existing) }],
        };
      }
      if (args.format === 'tailwind') {
        return {
          content: [{ type: 'text' as const, text: generateTailwindConfig(existing) }],
        };
      }
      if (args.format === 'tailwind-v4') {
        return {
          content: [{ type: 'text' as const, text: generateTailwindV4ThemeCss(existing) }],
        };
      }
      if (args.format === 'shadcn') {
        return {
          content: [{ type: 'text' as const, text: generateShadcnCssVariables(existing) }],
        };
      }
      if (args.format === 'css' || args.format === 'css-modern') {
        return {
          content: [
            {
              type: 'text' as const,
              text: generateCssVariables(existing, { modernCss: useModernCss }),
            },
          ],
        };
      }
      if (args.format === 'inline-style') {
        return {
          content: [{ type: 'text' as const, text: generateInlineStyleSnippet(existing) }],
        };
      }
      if (args.format === 'dtcg') {
        return {
          content: [{ type: 'text' as const, text: generateDtcgTokensJson(existing) }],
        };
      }
      if (args.format === 'swiftui') {
        return {
          content: [{ type: 'text' as const, text: generateSwiftUiTokens(existing) }],
        };
      }
      if (args.format === 'compose') {
        return {
          content: [{ type: 'text' as const, text: generateComposeTokens(existing) }],
        };
      }
      if (args.format === 'lockfile') {
        return {
          content: [{ type: 'text' as const, text: serializeChromaSpecLockfile(existing) }],
        };
      }
      if (args.format === 'json') {
        return toolJsonResult(existing);
      }

      return toolJsonResult({
        systemId: existing.id,
        name: existing.name,
        suggestedFilenames: {
          markdown: `${slug}-design-spec.md`,
          tailwind: 'tailwind.config.ts',
          tailwindV4: 'theme-v4.css',
          shadcn: 'shadcn-theme.css',
          css: 'tokens.css',
          inlineStyle: `${slug}-inline-style.html`,
          dtcg: 'tokens.dtcg.json',
          swiftui: 'ChromaSpecTokens.swift',
          compose: 'ChromaSpecTheme.kt',
          lockfile: `${slug}.chromaspec.json`,
          json: `${slug}-design-system.json`,
          htmlPreview: `${slug}-preview.html`,
        },
        links: buildLinks(baseUrl, existing.id),
        markdownSpec: generateMarkdownSpec(existing),
        tailwindConfig: generateTailwindConfig(existing),
        tailwindV4ThemeCss: generateTailwindV4ThemeCss(existing),
        shadcnCss: generateShadcnCssVariables(existing),
        cssVariables: generateCssVariables(existing, { modernCss: useModernCss }),
        inlineStyleSnippet: generateInlineStyleSnippet(existing),
        dtcgJson: generateDtcgTokensJson(existing),
        swiftUiTokens: generateSwiftUiTokens(existing),
        composeTokens: generateComposeTokens(existing),
        lockfileJson: serializeChromaSpecLockfile(existing),
        systemJson: existing,
      });
    },
  );

  // 15. generate_html_preview
  server.registerTool(
    'generate_html_preview',
    {
      title: 'Generate Interactive HTML Preview',
      description:
        'Generates a complete, self-contained, domain-aware interactive Light/Dark HTML preview page with live CVD/Grayscale vision switcher, optional strictly-sanitized custom brand SVG logo and custom headline/subhead, 55 semantic tokens, 8-series Data-Viz, Foundation tokens, 40-pair WCAG 1.4.11 + font-weight APCA table, and @media print. Pass optional outputDir or outputPath (inside workspace) to write preview.html straight to disk.',
      inputSchema: {
        systemId: z.string().min(1).max(80),
        initialMode: z.enum(['light', 'dark']).optional().default('light'),
        initialCvdMode: z
          .enum(['none', 'deuteranopia', 'protanopia', 'tritanopia', 'grayscale'])
          .optional()
          .default('none'),
        customLogoSvg: z
          .string()
          .max(16000)
          .optional()
          .describe('Optional brand logo <svg>...</svg> markup (strictly allowlist-sanitized against XSS).'),
        customHeadline: z
          .string()
          .max(140)
          .optional()
          .describe('Optional custom hero headline to inject into the preview.'),
        customSubhead: z
          .string()
          .max(320)
          .optional()
          .describe('Optional custom hero subheadline to inject into the preview.'),
        includeHtml: z
          .boolean()
          .optional()
          .describe(
            'Include the full HTML string inline (defaults to true when not writing to disk, and false when outputDir/outputPath is provided).',
          ),
        outputDir: z
          .string()
          .max(240)
          .optional()
          .describe('Optional workspace-relative directory to write <slug>-preview.html directly to disk.'),
        outputPath: z
          .string()
          .max(240)
          .optional()
          .describe('Optional workspace-relative file path (e.g. "./docs/preview.html") to write directly to disk.'),
      },
    },
    async (args) => {
      const existing = store.get(args.systemId);
      if (!existing) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`, 'SYSTEM_NOT_FOUND');
      }

      const html = generateStandaloneHtmlPreview(existing, {
        initialMode: args.initialMode,
        initialCvdMode: args.initialCvdMode as CvdSimulationMode,
        customLogoSvg: args.customLogoSvg,
        customHeadline: args.customHeadline,
        customSubhead: args.customSubhead,
      });
      const filename = `${slugifyFilename(existing.name)}-preview.html`;

      let writtenFile: { path: string; relativePath: string; bytes: number } | undefined;
      if (args.outputPath || args.outputDir) {
        try {
          const targetPath = args.outputPath
            ? resolveSafeWorkspacePath(args.outputPath)
            : resolveSafeWorkspacePath(path.join(args.outputDir!, filename));
          writtenFile = writeSafeWorkspaceFile(targetPath, html);
        } catch (err) {
          return toolErrorResult(
            err instanceof Error ? err.message : 'Failed to write preview HTML to disk.',
            'PATH_TRAVERSAL_BLOCKED',
          );
        }
      }

      const shouldIncludeHtml =
        args.includeHtml !== undefined ? args.includeHtml : !writtenFile;

      return toolJsonResult({
        systemId: existing.id,
        name: existing.name,
        filename,
        initialMode: args.initialMode,
        initialCvdMode: args.initialCvdMode,
        htmlByteLength: Buffer.byteLength(html, 'utf8'),
        ...(writtenFile ? { writtenToDisk: true, writtenFile } : {}),
        links: buildLinks(baseUrl, existing.id),
        ...(shouldIncludeHtml ? { html } : {}),
      });
    },
  );

  // 16. import_design_system (Day-2 Portable Lockfile Sync)
  server.registerTool(
    'import_design_system',
    {
      title: 'Import .chromaspec.json Lockfile',
      description:
        'Imports a portable `.chromaspec.json` lockfile (or raw DesignSystemSpec JSON) via inline `lockfileJson` or a workspace-relative `filePath` into the live ChromaSpec workspace store. Automatically validates hexes and backfills any missing v1.3 symmetric tokens or alpha scales from older v1.0–v1.2 exports.',
      inputSchema: {
        lockfileJson: z
          .string()
          .max(400_000)
          .optional()
          .describe('Inline JSON string of a `.chromaspec.json` lockfile or DesignSystemSpec.'),
        filePath: z
          .string()
          .max(240)
          .optional()
          .describe('Optional workspace-relative path to a `.chromaspec.json` file on disk.'),
        overrideId: z
          .string()
          .max(80)
          .optional()
          .describe('Optional custom systemId to assign when importing.'),
      },
    },
    async (args) => {
      if (!args.lockfileJson && !args.filePath) {
        return toolErrorResult(
          'Provide either lockfileJson or a workspace-relative filePath to import.',
          'VALIDATION_ERROR',
        );
      }

      let rawContent = args.lockfileJson ?? '';
      if (args.filePath) {
        try {
          rawContent = readSafeWorkspaceFile(args.filePath);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unable to read lockfile from disk.';
          const code: McpErrorCode = /not found|not a regular file|safety limit/i.test(msg)
            ? 'IO_ERROR'
            : 'PATH_TRAVERSAL_BLOCKED';
          return toolErrorResult(msg, code);
        }
      }

      try {
        const parsed = parseChromaSpecLockfile(rawContent);
        const trimmedOverride = args.overrideId?.trim();
        const nextId = trimmedOverride
          ? /^[a-zA-Z0-9_-]{3,80}$/.test(trimmedOverride)
            ? trimmedOverride
            : createSafeSystemId(trimmedOverride)
          : parsed.system.id;
        const systemToSave: DesignSystemSpec = { ...parsed.system, id: nextId };
        const saved = store.save(systemToSave);
        return toolJsonResult({
          imported: true,
          migratedFromVersion: parsed.migratedFromVersion,
          backfilledTokensCount: parsed.backfilledTokens.length,
          backfilledTokens: parsed.backfilledTokens,
          ...formatSystemOverview(saved, baseUrl),
        });
      } catch (err) {
        return toolErrorResult(
          err instanceof Error ? err.message : 'Failed to parse .chromaspec.json lockfile.',
          'INVALID_LOCKFILE',
        );
      }
    },
  );

  // 17. audit_existing_tokens (Brownfield Reverse-Audit)
  server.registerTool(
    'audit_existing_tokens',
    {
      title: 'Reverse-Audit Existing CSS / Tailwind / DTCG Tokens',
      description:
        'Parses an existing brownfield `tokens.css`, `tailwind.config.ts` / v4 `@theme`, or W3C DTCG JSON file (via inline `source` or workspace-relative `filePath`), runs ChromaSpec’s 10-check Color Theory & 10-pair CVD QA + 40-pair WCAG 2.1 (incl. SC 1.4.11) + font-weight APCA audit against it, and returns exact surgical fix patches (`suggestedPatches`). Optionally saves the audited or repaired system into the workspace store.',
      inputSchema: {
        source: z
          .string()
          .max(300_000)
          .optional()
          .describe('Inline CSS, Tailwind config, or W3C DTCG JSON token text.'),
        filePath: z
          .string()
          .max(240)
          .optional()
          .describe('Optional workspace-relative path to tokens.css, tailwind.config.ts, or tokens.dtcg.json.'),
        format: z.enum(['auto', 'css', 'tailwind', 'dtcg']).optional().default('auto'),
        name: z.string().max(120).optional(),
        platform: platformEnum.optional().default('web-saas'),
        mood: moodEnum.optional().default('auto'),
        neutralTemperature: neutralTempEnum.optional().default('auto'),
        saveToStore: z
          .boolean()
          .optional()
          .default(true)
          .describe('Save the audited system to the workspace store so it can be edited/previewed immediately.'),
        applyFixes: z
          .boolean()
          .optional()
          .default(false)
          .describe('When saveToStore is true, save the WCAG + QA repaired version instead of the raw audited input.'),
      },
    },
    async (args) => {
      if (!args.source && !args.filePath) {
        return toolErrorResult(
          'Provide either inline source tokens or a workspace-relative filePath to audit.',
          'VALIDATION_ERROR',
        );
      }

      let rawSource = args.source ?? '';
      if (args.filePath) {
        try {
          rawSource = readSafeWorkspaceFile(args.filePath);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unable to read token file.';
          const code: McpErrorCode = /not found|not a regular file|safety limit/i.test(msg)
            ? 'IO_ERROR'
            : 'PATH_TRAVERSAL_BLOCKED';
          return toolErrorResult(msg, code);
        }
      }

      try {
        const result = parseExistingTokensToDesignSystem({
          source: rawSource,
          format: args.format,
          name: args.name,
          platform: args.platform as PlatformTarget,
          mood: args.mood as BrandMood,
          neutralTemperature: args.neutralTemperature as NeutralTemperature,
        });

        let savedOverview: ReturnType<typeof formatSystemOverview> | null = null;
        if (args.saveToStore) {
          const saved = store.save(args.applyFixes ? result.fixedSystem : result.system);
          savedOverview = formatSystemOverview(saved, baseUrl);
        }

        return toolJsonResult({
          detectedFormat: result.detectedFormat,
          extractedCount: result.extractedCount,
          inferredTokenCount: result.inferredTokens.length,
          beforeAudit: {
            qaPassCount: result.qaReport.passCount,
            qaTotalChecks: result.qaReport.totalChecks,
            wcagPassAA: result.wcagAudit.overallPassAA,
            wcagTotal: result.wcagAudit.overallTotal,
            apcaPassCount: result.wcagAudit.apcaPassCount,
            apcaWarnings: result.wcagAudit.apcaWarnings,
            cvdSafePairs: result.qaReport.cvdPairs.filter((p) => p.safe).length,
            cvdTotalPairs: result.qaReport.cvdPairs.length,
            failingWcagPairs: result.wcagAudit.items
              .filter((item) => (item.isLargeOrUi ? !item.contrast.aaLarge : !item.contrast.aaNormal))
              .map((item) => ({
                mode: item.mode,
                label: item.label,
                fgToken: item.fgToken,
                bgToken: item.bgToken,
                ratio: item.contrast.ratio,
                apcaLc: item.contrast.apcaLc,
              })),
            qaWarningsOrFailures: result.qaReport.checks.filter((c) => c.status !== 'pass'),
          },
          afterFixesAudit: {
            qaPassCount: result.fixedQaReport.passCount,
            qaTotalChecks: result.fixedQaReport.totalChecks,
            wcagPassAA: result.fixedWcagAudit.overallPassAA,
            wcagTotal: result.fixedWcagAudit.overallTotal,
          },
          suggestedPatchCount: result.suggestedPatches.length,
          suggestedPatches: result.suggestedPatches.slice(0, 60),
          ...(savedOverview ? { savedSystem: savedOverview } : {}),
        });
      } catch (err) {
        return toolErrorResult(
          err instanceof Error ? err.message : 'Failed to parse and audit existing tokens.',
          'PARSE_FAILED',
        );
      }
    },
  );

  // 18. scan_color_drift (Day-2 Workspace Hardcoded-Hex Linter)
  server.registerTool(
    'scan_color_drift',
    {
      title: 'Scan Workspace for Hardcoded Color Drift',
      description:
        'Scans a workspace-confined directory (e.g. "src/components") for raw `#RGB`/`#RRGGBB` hex literals that bypass semantic design tokens, and maps every finding to the closest `var(--color-*)` semantic token from the specified `systemId` using perceptual OKLCH distance.',
      inputSchema: {
        systemId: z.string().min(1).max(80),
        directory: z
          .string()
          .max(240)
          .optional()
          .default('src')
          .describe('Workspace-relative directory to scan (strictly confined inside workspace root).'),
        mode: z.enum(['light', 'dark']).optional().default('light'),
        maxFiles: z.number().int().min(1).max(500).optional().default(200),
        maxFindings: z.number().int().min(1).max(500).optional().default(120),
        includeTests: z.boolean().optional().default(false),
      },
    },
    async (args) => {
      const existing = store.get(args.systemId);
      if (!existing) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`, 'SYSTEM_NOT_FOUND');
      }

      try {
        const report = scanWorkspaceForColorDrift(existing, args.directory, {
          mode: args.mode,
          maxFiles: args.maxFiles,
          maxFindings: args.maxFindings,
          includeTests: args.includeTests,
        });
        return toolJsonResult({
          systemId: existing.id,
          systemName: existing.name,
          mode: args.mode,
          ...report,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to scan directory for color drift.';
        const code: McpErrorCode = /traversal|escapes/i.test(msg)
          ? 'PATH_TRAVERSAL_BLOCKED'
          : 'IO_ERROR';
        return toolErrorResult(msg, code);
      }
    },
  );

  // 19. delete_design_system
  server.registerTool(
    'delete_design_system',
    {
      title: 'Delete Design System',
      description: 'Deletes a design system from the live ChromaSpec MCP workspace store.',
      inputSchema: {
        systemId: z.string().min(1).max(80),
      },
    },
    async (args) => {
      const deleted = store.delete(args.systemId);
      if (!deleted) {
        return toolErrorResult(`Design system "${args.systemId}" not found.`, 'SYSTEM_NOT_FOUND');
      }
      return toolJsonResult({
        deleted: true,
        systemId: args.systemId,
        remainingCount: store.count(),
      });
    },
  );

  // ========================
  // MCP RESOURCES
  // ========================

  server.registerResource(
    'catalog',
    'chromaspec://catalog',
    {
      title: 'ChromaSpec Design System Catalog',
      description: 'Domain templates, curated font pairings, scale ratios, 6-layer taxonomy, and 55 semantic token keys.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              domains: DOMAIN_BRIEF_TEMPLATES,
              fontPairings: CURATED_FONT_PAIRINGS,
              scaleRatios: SCALE_RATIO_OPTIONS,
              taxonomy: PRODUCTION_COLOR_TAXONOMY,
              semanticTokenKeys: ALL_SEMANTIC_TOKEN_KEYS,
            },
            null,
            2,
          ),
        },
      ],
    }),
  );

  server.registerResource(
    'systems-list',
    'chromaspec://systems',
    {
      title: 'Workspace Design Systems',
      description: 'All design systems currently stored in the live ChromaSpec MCP workspace.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(store.listSummaries(), null, 2),
        },
      ],
    }),
  );

  server.registerResource(
    'system-spec-markdown',
    new ResourceTemplate('chromaspec://system/{systemId}/spec.md', {
      list: async () => ({
        resources: store.listSummaries().map((s) => ({
          uri: `chromaspec://system/${encodeURIComponent(s.id)}/spec.md`,
          name: `${s.name} — Markdown Spec`,
          mimeType: 'text/markdown',
        })),
      }),
    }),
    {
      title: 'Design System Markdown Spec',
      description: 'Complete production Markdown specification including color reasoning, WCAG audit, Tailwind config, and CSS variables.',
      mimeType: 'text/markdown',
    },
    async (uri, variables) => {
      const id = safeDecodeUriComponent(variables.systemId);
      const spec = store.get(id);
      if (!spec) {
        throw new Error(`Design system "${id}" not found.`);
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'text/markdown',
            text: generateMarkdownSpec(spec),
          },
        ],
      };
    },
  );

  server.registerResource(
    'system-tokens-css',
    new ResourceTemplate('chromaspec://system/{systemId}/tokens.css', {
      list: async () => ({
        resources: store.listSummaries().map((s) => ({
          uri: `chromaspec://system/${encodeURIComponent(s.id)}/tokens.css`,
          name: `${s.name} — CSS Tokens`,
          mimeType: 'text/css',
        })),
      }),
    }),
    {
      title: 'Design System CSS Variables',
      description: 'Light :root and Dark .dark CSS variables, 50-950 scales, gradients, and elevation shadow utilities.',
      mimeType: 'text/css',
    },
    async (uri, variables) => {
      const id = safeDecodeUriComponent(variables.systemId);
      const spec = store.get(id);
      if (!spec) {
        throw new Error(`Design system "${id}" not found.`);
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'text/css',
            text: generateCssVariables(spec),
          },
        ],
      };
    },
  );

  server.registerResource(
    'system-tailwind-config',
    new ResourceTemplate('chromaspec://system/{systemId}/tailwind.config.ts', {
      list: async () => ({
        resources: store.listSummaries().map((s) => ({
          uri: `chromaspec://system/${encodeURIComponent(s.id)}/tailwind.config.ts`,
          name: `${s.name} — Tailwind Config`,
          mimeType: 'text/typescript',
        })),
      }),
    }),
    {
      title: 'Design System Tailwind Config',
      description: 'Complete production tailwind.config.ts with semantic tokens, tonal scales, typography, gradients, and shadows.',
      mimeType: 'text/typescript',
    },
    async (uri, variables) => {
      const id = safeDecodeUriComponent(variables.systemId);
      const spec = store.get(id);
      if (!spec) {
        throw new Error(`Design system "${id}" not found.`);
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'text/typescript',
            text: generateTailwindConfig(spec),
          },
        ],
      };
    },
  );

  server.registerResource(
    'system-dtcg-json',
    new ResourceTemplate('chromaspec://system/{systemId}/tokens.dtcg.json', {
      list: async () => ({
        resources: store.listSummaries().map((s) => ({
          uri: `chromaspec://system/${encodeURIComponent(s.id)}/tokens.dtcg.json`,
          name: `${s.name} — W3C DTCG / Figma Variables JSON`,
          mimeType: 'application/json',
        })),
      }),
    }),
    {
      title: 'Design System W3C DTCG JSON',
      description: 'W3C Design Tokens Community Group (DTCG) / Figma Variables JSON export.',
      mimeType: 'application/json',
    },
    async (uri, variables) => {
      const id = safeDecodeUriComponent(variables.systemId);
      const spec = store.get(id);
      if (!spec) {
        throw new Error(`Design system "${id}" not found.`);
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: generateDtcgTokensJson(spec),
          },
        ],
      };
    },
  );

  server.registerResource(
    'system-html-preview',
    new ResourceTemplate('chromaspec://system/{systemId}/preview.html', {
      list: async () => ({
        resources: store.listSummaries().map((s) => ({
          uri: `chromaspec://system/${encodeURIComponent(s.id)}/preview.html`,
          name: `${s.name} — Standalone HTML Preview`,
          mimeType: 'text/html',
        })),
      }),
    }),
    {
      title: 'Design System Interactive HTML Preview',
      description: 'Self-contained domain-aware interactive Light/Dark HTML preview page for the design system.',
      mimeType: 'text/html',
    },
    async (uri, variables) => {
      const id = safeDecodeUriComponent(variables.systemId);
      const spec = store.get(id);
      if (!spec) {
        throw new Error(`Design system "${id}" not found.`);
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'text/html',
            text: generateStandaloneHtmlPreview(spec),
          },
        ],
      };
    },
  );

  // ========================
  // MCP PROMPTS
  // ========================

  server.registerPrompt(
    'architect_design_system',
    {
      title: 'Architect Complete Design System',
      description:
        'Guides an agentic LLM to synthesize a full Light & Dark design system using ChromaSpec MCP tools, verify 10/10 QA & WCAG AA/AAA, and deliver both the Markdown specification and standalone interactive HTML preview.',
      argsSchema: {
        projectBrief: z.string().min(4).describe('Description of the website or mobile application.'),
        primaryHex: z.string().optional().describe('Optional pre-selected primary hex color.'),
        secondaryHex: z.string().optional().describe('Optional pre-selected secondary hex color.'),
        accentHex: z.string().optional().describe('Optional pre-selected accent hex color.'),
      },
    },
    async ({ projectBrief, primaryHex, secondaryHex, accentHex }) => {
      const seedHints = [
        primaryHex ? `primaryHex="${primaryHex}"` : null,
        secondaryHex ? `secondaryHex="${secondaryHex}"` : null,
        accentHex ? `accentHex="${accentHex}"` : null,
      ]
        .filter(Boolean)
        .join(', ');

      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Use the ChromaSpec MCP tools to design a production-ready Light & Dark color and typography system for this product:

Product Brief: ${projectBrief}
${seedHints ? `Pre-selected Brand Seeds: ${seedHints}` : 'No brand seeds locked — let ChromaSpec dynamically synthesize the ideal palette for this domain.'}

Follow this exact "ChromaSpec Brain + Your Own AI Reasoning" workflow:
1. Call \`get_architect_brain\` with the brief, platform, mood, optional \`neutralTemperature\` ("warm" / "cool" / "neutral" / "auto"), and any pre-selected hex colors or custom fonts / multilingual \`scriptFallbacks\`.
2. Using YOUR OWN LLM reasoning and tokens (never ChromaSpec server LLM tokens), think deeply about the domain and design authentic Light & Dark brand colors, choose ANY custom Google Font pairing (Display + Body + Mono + scriptFallbacks), choose decoupled \`brandGradientPresetId\` and \`heroGradientPresetId\`, and author specific per-color reasoning.
3. Call \`commit_ai_designed_system\` with your reasoned colors, \`neutralTemperature\`, custom typography, strategySummary, reasoning array, and decoupled gradient presets (\`autoPolish: true\`).
4. Check \`adjustedInputs\` in the response! If \`autoPolish\` adjusted any brand hex, call \`update_metadata_and_reasoning\` so \`strategySummary\` and \`reasoning\` cite the exact calibrated hexes.
5. Verify with \`run_color_theory_qa\` and \`audit_wcag_contrast\`.
6. Call \`export_design_artifacts\` (e.g. \`format: "all"\` with optional \`outputDir\` to write \`DESIGN_SYSTEM.md\`, \`tailwind.config.ts\`, \`tokens.css\`, \`tokens.dtcg.json\`) AND call \`generate_html_preview\` (with optional \`outputDir\`/\`outputPath\` to write the domain-aware interactive HTML preview cleanly to disk).
7. Present the concise specification summary and links (\`previewUrl\` and \`studioUrl\`) to the user.`,
            },
          },
        ],
      };
    },
  );

  server.registerPrompt(
    'audit_and_fix_palette',
    {
      title: 'Audit & Polish Existing System',
      description:
        'Guides an agent to run full WCAG 2.1 + 10-check Color Theory & CVD audits on a ChromaSpec systemId and upgrade it to AAA or 10/10 QA.',
      argsSchema: {
        systemId: z.string().min(1).describe('Existing ChromaSpec systemId to audit and polish.'),
        targetLevel: z.enum(['AA', 'AAA']).optional().describe('Desired WCAG target level.'),
      },
    },
    async ({ systemId, targetLevel }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Audit ChromaSpec design system "${systemId}" thoroughly:
1. Call \`run_color_theory_qa\` and \`audit_wcag_contrast\` for \`systemId: "${systemId}"\`.
2. Summarize any color harmony, dark-mode elevation, CVD red/green separation, or contrast issues.
3. Run \`auto_polish_qa\` and \`optimize_wcag_contrast\` (targetLevel: "${targetLevel || 'AA'}").
4. Report every before/after token adjustment and provide the refreshed preview link via \`generate_html_preview\`.`,
          },
        },
      ],
    }),
  );

  return server;
}
