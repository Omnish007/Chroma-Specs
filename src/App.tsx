import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bookmark, Check, Copy, Moon, RefreshCw, ShieldCheck, Sun } from 'lucide-react';
import type {
  ContrastAuditItem,
  ContrastOptimizationReport,
  DesignSystemSpec,
  ModePalette,
  NeutralTemperature,
  PreviewThemeMode,
  QaPolishReport,
  SemanticTokenKey,
  TypographySystem,
} from './types/designSystem';
import { buildDynamicShowcaseSystems, DOMAIN_BRIEF_TEMPLATES } from './data/presets';
import {
  applyNeutralTemperatureToSystem,
  applySelectedGradientPreset,
  auditDesignSystem,
  buildAlphaScales,
  buildDataVizPalette,
  buildDesignSystemFromSeeds,
  buildGradientsAndShadows,
  fixSingleAuditPair,
  generateTonalScale,
  normalizeHex,
  optimizeSystemContrastWithReport,
  synthesizeDynamicSeedsFromBrief,
} from './utils/colorEngine';
import { polishSystemWithQaEngine, runColorTheoryQa } from './utils/colorQaEngine';
import { generateCssVariables } from './utils/codeGenerators';
import { ensureGoogleFontsLoaded } from './utils/fontLoader';
import { parseChromaSpecLockfile } from './utils/tokenWorkflow';
import {
  DesignWizard,
  type WizardDraftState,
  type WizardStep,
} from './components/DesignWizard';
import { LivePreviewCanvas } from './components/LivePreviewCanvas';
import { ColorSystemView } from './components/ColorSystemView';
import { TypographyView } from './components/TypographyView';
import { WcagAuditView } from './components/WcagAuditView';
import { SpecExportView } from './components/SpecExportView';
import { McpHubView } from './components/McpHubView';

type AppView = 'wizard' | 'studio' | 'mcp';
type StudioTab = 'preview' | 'colors' | 'typography' | 'wcag' | 'spec';

const STORAGE_KEY = 'chromaspec_saved_systems_v2';

function loadSavedSystems(): DesignSystemSpec[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const hydrated: DesignSystemSpec[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      try {
        const res = parseChromaSpecLockfile(entry as Record<string, unknown>);
        hydrated.push(res.system);
      } catch {
        // Skip corrupt saved entries
      }
    }
    return hydrated;
  } catch {
    return [];
  }
}

function createInitialDraft(initialSystem: DesignSystemSpec): WizardDraftState {
  const starterTpl = DOMAIN_BRIEF_TEMPLATES[0];
  const dynamicSeeds = synthesizeDynamicSeedsFromBrief(starterTpl.brief, starterTpl.mood, 'auto', 0);
  return {
    projectBrief: starterTpl.brief,
    platform: starterTpl.platform,
    mood: starterTpl.mood,
    autoColors: true,
    seeds: {
      primary: dynamicSeeds.primary,
      usePrimary: false,
      secondary: dynamicSeeds.secondary,
      useSecondary: false,
      accent: dynamicSeeds.accent,
      useAccent: false,
      harmony: 'auto',
    },
    autoTypography: true,
    typography: { ...initialSystem.typography },
  };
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
        !['the', 'and', 'for', 'with', 'that', 'from', 'into', 'a', 'an'].includes(w.toLowerCase()),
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

export default function App() {
  const initialParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const initialAutostart = initialParams?.get('autostart') === '1';
  const initialSystemIdParam = initialParams?.get('systemId') || null;
  const initialViewParam = initialParams?.get('view');

  const [initialSystem] = useState<DesignSystemSpec>(() => {
    const first = buildDynamicShowcaseSystems(0)[0];
    return polishSystemWithQaEngine(first).system;
  });
  const [view, setView] = useState<AppView>(
    initialViewParam === 'mcp'
      ? 'mcp'
      : initialAutostart || initialSystemIdParam
        ? 'studio'
        : 'wizard',
  );
  const [wizardStep, setWizardStep] = useState<WizardStep>(1);
  const [draft, setDraft] = useState<WizardDraftState>(() => createInitialDraft(initialSystem));
  const [variationCounter, setVariationCounter] = useState(1);

  const [activeTab, setActiveTab] = useState<StudioTab>('preview');
  const [previewMode, setPreviewMode] = useState<PreviewThemeMode>('light');
  const [system, setSystem] = useState<DesignSystemSpec>(initialSystem);
  const [savedSystems, setSavedSystems] = useState<DesignSystemSpec[]>(() => loadSavedSystems());
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [copiedCssHeader, setCopiedCssHeader] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  const [lastOptimizationReport, setLastOptimizationReport] =
    useState<ContrastOptimizationReport | null>(null);
  const [lastQaPolishReport, setLastQaPolishReport] = useState<QaPolishReport | null>(null);
  const [previousSystemBeforeFix, setPreviousSystemBeforeFix] =
    useState<DesignSystemSpec | null>(null);

  const scriptFallbacksKey = (system.typography.scriptFallbacks ?? []).join(',');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      ensureGoogleFontsLoaded([
        system.typography.displayFont,
        system.typography.bodyFont,
        system.typography.monoFont,
        ...(system.typography.scriptFallbacks ?? []),
        draft.typography.displayFont,
        draft.typography.bodyFont,
        draft.typography.monoFont,
      ]);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    system.typography.displayFont,
    system.typography.bodyFont,
    system.typography.monoFont,
    scriptFallbacksKey,
    draft.typography.displayFont,
    draft.typography.bodyFont,
    draft.typography.monoFont,
  ]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view, activeTab]);

  useEffect(() => {
    if (!initialSystemIdParam || !/^[a-zA-Z0-9_-]{3,80}$/.test(initialSystemIdParam)) {
      return;
    }
    let cancelled = false;
    fetch(`/api/mcp/systems/${encodeURIComponent(initialSystemIdParam)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { system?: DesignSystemSpec } | null) => {
        if (!cancelled && payload?.system) {
          setSystem(payload.system);
          setView('studio');
          setActiveTab('preview');
        }
      })
      .catch(() => {
        // Keep default studio system if remote MCP system expired
      });
    return () => {
      cancelled = true;
    };
  }, [initialSystemIdParam]);

  const audit = useMemo(() => auditDesignSystem(system), [system]);
  const qaReport = useMemo(() => runColorTheoryQa(system), [system]);

  const syncDraftFromSystem = (spec: DesignSystemSpec) => {
    setDraft({
      projectBrief: spec.projectBrief,
      platform: spec.platform,
      mood: spec.mood || 'auto',
      autoColors: !(spec.seeds.usePrimary || spec.seeds.useSecondary || spec.seeds.useAccent),
      seeds: { ...spec.seeds },
      autoTypography: false,
      typography: { ...spec.typography },
    });
  };

  const handleLoadPresetOrSaved = (spec: DesignSystemSpec) => {
    setGenerationError(null);
    setLastOptimizationReport(null);
    setLastQaPolishReport(null);
    setPreviousSystemBeforeFix(null);
    const verified = polishSystemWithQaEngine(spec).system;
    setSystem(verified);
    syncDraftFromSystem(verified);
    setView('studio');
    setActiveTab('preview');
  };

  const handleGenerateInstant = () => {
    setGenerationError(null);
    setLastOptimizationReport(null);
    setLastQaPolishReport(null);
    setPreviousSystemBeforeFix(null);

    const nextVar = variationCounter;
    setVariationCounter((v) => v + 1);

    const effectiveSeeds = draft.autoColors
      ? {
          ...draft.seeds,
          usePrimary: false,
          useSecondary: false,
          useAccent: false,
        }
      : draft.seeds;

    const rawBuilt = buildDesignSystemFromSeeds({
      id: `oklch-${Date.now()}`,
      name: inferNameFromBrief(draft.projectBrief),
      projectBrief: draft.projectBrief.trim() || DOMAIN_BRIEF_TEMPLATES[0].brief,
      platform: draft.platform,
      mood: draft.mood,
      seeds: effectiveSeeds,
      typography: draft.autoTypography ? undefined : draft.typography,
      source: 'algorithmic',
      variation: nextVar,
    });

    const { system: qaVerified } = polishSystemWithQaEngine(rawBuilt);
    setSystem(qaVerified);
    setView('studio');
    setActiveTab('preview');
  };

  const handleRegenerateDynamicVariation = () => {
    setLastOptimizationReport(null);
    setLastQaPolishReport(null);
    setPreviousSystemBeforeFix(system);
    const nextVar = variationCounter;
    setVariationCounter((v) => v + 1);

    const built = buildDesignSystemFromSeeds({
      id: `oklch-${Date.now()}`,
      name: system.name,
      projectBrief: system.projectBrief,
      platform: system.platform,
      mood: system.mood,
      neutralTemperature: system.neutralTemperature ?? 'auto',
      seeds: {
        ...system.seeds,
        usePrimary: false,
        useSecondary: false,
        useAccent: false,
      },
      typography: system.typography,
      source: 'algorithmic',
      variation: nextVar,
    });
    const { system: qaVerified } = polishSystemWithQaEngine(built);
    setSystem(qaVerified);
  };

  const handleGenerateWithAI = async () => {
    setIsGenerating(true);
    setGenerationError(null);
    setLastOptimizationReport(null);
    setLastQaPolishReport(null);
    setPreviousSystemBeforeFix(null);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 45_000);

    try {
      const response = await fetch('/api/generate-system', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          projectBrief: draft.projectBrief,
          platform: draft.platform,
          mood: draft.mood,
          seeds: draft.autoColors
            ? {
                ...draft.seeds,
                usePrimary: false,
                useSecondary: false,
                useAccent: false,
              }
            : draft.seeds,
          lockedTypography: draft.autoTypography
            ? undefined
            : { ...draft.typography, lockFonts: true },
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.system) {
        throw new Error(
          payload.error || `Request failed (${response.status}). Please try again.`,
        );
      }

      const aiData = payload.system;
      const { system: parsedSystem } = parseChromaSpecLockfile({ system: aiData });

      const mergedSystem: DesignSystemSpec = {
        ...parsedSystem,
        id: `ai-${Date.now()}`,
        source: 'ai',
        typography: draft.autoTypography
          ? parsedSystem.typography
          : {
              ...draft.typography,
              pairingReasoning:
                parsedSystem.typography.pairingReasoning || draft.typography.pairingReasoning,
              mobileGuidance:
                parsedSystem.typography.mobileGuidance || draft.typography.mobileGuidance,
            },
      };

      const { system: verifiedSystem } = polishSystemWithQaEngine(mergedSystem);
      setSystem(verifiedSystem);
      setView('studio');
      setActiveTab('preview');
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      const msg = isAbort
        ? 'AI generation timed out waiting for the model. Retry AI or click Instant OKLCH for instant generation.'
        : err instanceof Error
          ? err.message
          : 'Unable to reach AI design system service.';
      setGenerationError(msg);
    } finally {
      window.clearTimeout(timeoutId);
      setIsGenerating(false);
    }
  };

  const handleUpdateTokenColor = (
    mode: PreviewThemeMode,
    token: SemanticTokenKey,
    hex: string,
  ) => {
    const normalized = normalizeHex(hex);
    setLastOptimizationReport(null);
    setLastQaPolishReport(null);
    setSystem((prev) => {
      const updatedMode: ModePalette = {
        ...prev[mode],
        [token]: normalized,
      };
      const light = mode === 'light' ? updatedMode : prev.light;
      const dark = mode === 'dark' ? updatedMode : prev.dark;
      const gradBundle = buildGradientsAndShadows(
        light,
        dark,
        prev.selectedBrandGradientId || prev.selectedGradientId || 'silk-brand',
        prev.selectedHeroGradientId || 'aurora-mesh',
      );
      return {
        ...prev,
        light,
        dark,
        scales:
          mode === 'light' && (token === 'primary' || token === 'secondary' || token === 'accent')
            ? {
                ...prev.scales,
                [token]: generateTonalScale(normalized, false),
              }
            : mode === 'light' && (token === 'textMuted' || token === 'bgCanvas')
              ? {
                  ...prev.scales,
                  neutral: generateTonalScale(light.textMuted, true),
                }
              : prev.scales,
        ...gradBundle,
        dataViz: buildDataVizPalette(light, dark),
        alphaScales: buildAlphaScales(light, dark),
      };
    });
  };

  const handleSelectGradientPreset = (presetId: string, slot?: 'brand' | 'hero') => {
    setSystem((prev) =>
      applySelectedGradientPreset(
        prev,
        slot === 'brand'
          ? { brandGradientPresetId: presetId }
          : slot === 'hero'
            ? { heroGradientPresetId: presetId }
            : presetId,
      ),
    );
  };

  const handleChangeNeutralTemperature = (temp: NeutralTemperature) => {
    setLastOptimizationReport(null);
    setLastQaPolishReport(null);
    setSystem((prev) => applyNeutralTemperatureToSystem(prev, temp));
  };

  const handleUpdateTypography = (next: TypographySystem) => {
    setSystem((prev) => ({
      ...prev,
      typography: next,
    }));
  };

  const handleAutoPolishQa = () => {
    const result = polishSystemWithQaEngine(system);
    if (!result.report.alreadyOptimal) {
      setPreviousSystemBeforeFix(system);
      setSystem(result.system);
    }
    setLastOptimizationReport(null);
    setLastQaPolishReport(result.report);
  };

  const handleAutoFixContrast = (targetLevel: 'AA' | 'AAA') => {
    const result = optimizeSystemContrastWithReport(system, targetLevel);
    if (!result.report.alreadyCompliant) {
      setPreviousSystemBeforeFix(system);
      setSystem(result.system);
    }
    setLastQaPolishReport(null);
    setLastOptimizationReport(result.report);
  };

  const handleFixSinglePair = (item: ContrastAuditItem, targetLevel: 'AA' | 'AAA') => {
    const result = fixSingleAuditPair(system, item, targetLevel);
    if (!result.report.alreadyCompliant) {
      setPreviousSystemBeforeFix(system);
      setSystem(result.system);
    }
    setLastQaPolishReport(null);
    setLastOptimizationReport(result.report);
  };

  const handleUndoOptimization = () => {
    if (!previousSystemBeforeFix) return;
    setSystem(previousSystemBeforeFix);
    setPreviousSystemBeforeFix(null);
    setLastOptimizationReport(null);
    setLastQaPolishReport(null);
  };

  const handleSaveSystem = () => {
    const entry: DesignSystemSpec = {
      ...system,
      id: `saved-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    const next = [entry, ...savedSystems].slice(0, 12);
    setSavedSystems(next);
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1800);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleDeleteSavedSystem = (id: string) => {
    const next = savedSystems.filter((s) => s.id !== id);
    setSavedSystems(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const handleCopyCssQuick = () => {
    const css = generateCssVariables(system);
    navigator.clipboard?.writeText(css).catch(() => {});
    setCopiedCssHeader(true);
    window.setTimeout(() => setCopiedCssHeader(false), 1800);
  };

  const studioNavItems: Array<{ id: StudioTab; label: string }> = [
    { id: 'preview', label: 'Preview' },
    { id: 'colors', label: 'Palette' },
    { id: 'typography', label: 'Typography' },
    { id: 'wcag', label: 'QA & WCAG' },
    { id: 'spec', label: 'Export' },
  ];

  const wizardNavItems: Array<{ step: WizardStep; label: string }> = [
    { step: 1, label: 'Brief' },
    { step: 2, label: 'Colors' },
    { step: 3, label: 'Typography' },
  ];

  const activeModePassAA = previewMode === 'light' ? audit.lightPassAA : audit.darkPassAA;
  const activeModeTotal = previewMode === 'light' ? audit.lightTotal : audit.darkTotal;

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7F5] text-[#141413]">
      {/* Strict 3-Zone Top Bar Contract (52px, Gallery White, Hairline Rule) */}
      <header className="sticky top-0 z-30 h-13 bg-white/95 backdrop-blur-xs border-b border-[#E6E5E0] px-4 sm:px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setView('wizard');
            setWizardStep(1);
          }}
          className="font-studio-display text-[17px] font-bold tracking-[-0.03em] text-[#141413] whitespace-nowrap shrink-0"
        >
          ChromaSpec
        </a>

        {/* Zone 2: 4–6 Clean Single-Line Nav Links */}
        {view === 'wizard' || view === 'mcp' ? (
          <nav
            aria-label="Design wizard navigation"
            className="hidden md:flex items-center gap-7 h-full"
          >
            {wizardNavItems.map((item) => {
              const active = view === 'wizard' && wizardStep === item.step;
              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => {
                    setView('wizard');
                    setWizardStep(item.step);
                  }}
                  className={`relative h-full inline-flex items-center text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'text-[#141413]' : 'text-[#6F6E69] hover:text-[#141413]'
                  }`}
                >
                  <span>
                    0{item.step} {item.label}
                  </span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#141413]"
                    />
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setView('studio')}
              className="relative h-full inline-flex items-center text-[13px] font-medium text-[#6F6E69] hover:text-[#141413] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Studio</span>
            </button>
            <button
              type="button"
              onClick={() => setView('mcp')}
              className={`relative h-full inline-flex items-center text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'mcp' ? 'text-[#141413]' : 'text-[#6F6E69] hover:text-[#141413]'
              }`}
            >
              <span>MCP</span>
              {view === 'mcp' && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#141413]"
                />
              )}
            </button>
          </nav>
        ) : (
          <nav
            aria-label="Studio workspace views"
            role="tablist"
            className="hidden md:flex items-center gap-7 h-full"
          >
            {studioNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative h-full inline-flex items-center text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'text-[#141413]' : 'text-[#6F6E69] hover:text-[#141413]'
                  }`}
                >
                  <span>{item.label}</span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#141413]"
                    />
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setView('mcp')}
              className="relative h-full inline-flex items-center text-[13px] font-medium text-[#6F6E69] hover:text-[#141413] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>MCP</span>
            </button>
          </nav>
        )}

        {/* Zone 3: 1 Primary Action */}
        <div className="flex items-center gap-2 shrink-0">
          {view !== 'mcp' && (
            <button
              type="button"
              onClick={() => setView('mcp')}
              className="md:hidden inline-flex items-center rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#141413] hover:bg-[#F5F4F0] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              MCP
            </button>
          )}
          {view === 'wizard' ? (
            <button
              type="button"
              onClick={handleGenerateInstant}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#2A2A27] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Open Studio</span>
            </button>
          ) : view === 'mcp' ? (
            <button
              type="button"
              onClick={() => setView('studio')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#2A2A27] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Open Studio</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCopyCssQuick}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#2A2A27] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedCssHeader ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copied CSS</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy CSS</span>
                </>
              )}
            </button>
          )}
        </div>
      </header>

      {/* Mobile Non-Sticky Tab Strip */}
      {view === 'studio' && (
        <div className="md:hidden bg-white border-b border-[#E6E5E0] px-4 py-2 flex items-center gap-1 max-w-full overflow-x-auto">
          {studioNavItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'bg-[#141413] text-white' : 'text-[#5C5B55] hover:bg-[#F0EFEA]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setView('mcp')}
            className="px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer text-[#5C5B55] hover:bg-[#F0EFEA]"
          >
            MCP
          </button>
        </div>
      )}

      {/* Unified Studio Command Strip (Single Hairline Row — Replaces 3 Stacked Bars) */}
      {view === 'studio' && (
        <div className="bg-white border-b border-[#E6E5E0]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-auto py-2.5 sm:py-0 sm:h-12 flex flex-wrap items-center justify-between gap-3">
            {/* Left: Brief Backlink + Live Swatch Triplet + System Identity */}
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  syncDraftFromSystem(system);
                  setView('wizard');
                  setWizardStep(1);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C5B55] hover:text-[#141413] transition-colors cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Brief</span>
              </button>

              <span className="h-3.5 w-px bg-[#E6E5E0]" aria-hidden="true" />

              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center rounded-[4px] overflow-hidden border border-black/10 shrink-0" aria-hidden="true">
                  <span className="h-3.5 w-3.5" style={{ backgroundColor: system[previewMode].primary }} />
                  <span className="h-3.5 w-3.5" style={{ backgroundColor: system[previewMode].secondary }} />
                  <span className="h-3.5 w-3.5" style={{ backgroundColor: system[previewMode].accent }} />
                </span>
                <span className="text-[13px] font-semibold text-[#141413] truncate">
                  {system.name}
                </span>
                <span className="hidden lg:inline text-xs text-[#787771] truncate">
                  · {system.typography.displayFont} / {system.typography.bodyFont}
                </span>
              </div>
            </div>

            {/* Right: QA Signal + Fresh Palette + Light/Dark Switch + Save */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('wcag')}
                className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[#5C5B55] hover:text-[#141413] transition-colors cursor-pointer tabular-nums whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                <span>
                  {qaReport.passCount}/{qaReport.totalChecks} QA · {activeModePassAA}/{activeModeTotal} AA
                </span>
              </button>

              <span className="hidden sm:inline-block h-3.5 w-px bg-[#E6E5E0]" aria-hidden="true" />

              <button
                type="button"
                onClick={handleRegenerateDynamicVariation}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-xs font-medium text-[#141413] hover:bg-[#F5F4F0] transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Fresh Palette</span>
              </button>

              {/* Global Light / Dark Theme Mode Segmented Control */}
              <div
                role="group"
                aria-label="Theme Mode"
                className="inline-flex items-center p-0.5 bg-[#F0EFEA] rounded-md"
              >
                <button
                  type="button"
                  onClick={() => setPreviewMode('light')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-[5px] transition-colors cursor-pointer whitespace-nowrap ${
                    previewMode === 'light'
                      ? 'bg-white text-[#141413] shadow-2xs'
                      : 'text-[#6F6E69] hover:text-[#141413]'
                  }`}
                >
                  <Sun className="w-3 h-3" />
                  <span>Light</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('dark')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-[5px] transition-colors cursor-pointer whitespace-nowrap ${
                    previewMode === 'dark'
                      ? 'bg-white text-[#141413] shadow-2xs'
                      : 'text-[#6F6E69] hover:text-[#141413]'
                  }`}
                >
                  <Moon className="w-3 h-3" />
                  <span>Dark</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleSaveSystem}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-xs font-medium text-[#141413] hover:bg-[#F5F4F0] transition-colors cursor-pointer whitespace-nowrap"
              >
                {savedFlash ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-700" />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="w-3 h-3" />
                    <span>Save</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <main className="flex-1 w-full">
        {view === 'wizard' ? (
          <DesignWizard
            step={wizardStep}
            draft={draft}
            savedSystems={savedSystems}
            isGenerating={isGenerating}
            generationError={generationError}
            onStepChange={setWizardStep}
            onUpdateDraft={setDraft}
            onGenerateInstant={handleGenerateInstant}
            onGenerateWithAI={handleGenerateWithAI}
            onLoadPresetOrSaved={handleLoadPresetOrSaved}
            onDeleteSavedSystem={handleDeleteSavedSystem}
          />
        ) : view === 'mcp' ? (
          <McpHubView
            currentSystem={system}
            onOpenSystemInStudio={handleLoadPresetOrSaved}
          />
        ) : (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
            {activeTab === 'preview' && (
              <LivePreviewCanvas
                system={system}
                previewMode={previewMode}
                audit={audit}
                qaReport={qaReport}
                onChangePreviewMode={setPreviewMode}
                onRegenerateDynamicVariation={handleRegenerateDynamicVariation}
                onJumpToAudit={() => setActiveTab('wcag')}
                onJumpToCode={() => setActiveTab('spec')}
              />
            )}

            {activeTab === 'colors' && (
              <ColorSystemView
                system={system}
                previewMode={previewMode}
                onChangePreviewMode={setPreviewMode}
                onUpdateTokenColor={handleUpdateTokenColor}
                onSelectGradientPreset={handleSelectGradientPreset}
                onChangeNeutralTemperature={handleChangeNeutralTemperature}
              />
            )}

            {activeTab === 'typography' && (
              <TypographyView
                system={system}
                previewMode={previewMode}
                onChangePreviewMode={setPreviewMode}
                onUpdateTypography={handleUpdateTypography}
              />
            )}

            {activeTab === 'wcag' && (
              <WcagAuditView
                system={system}
                audit={audit}
                qaReport={qaReport}
                lastReport={lastOptimizationReport}
                lastQaPolishReport={lastQaPolishReport}
                canUndoOptimization={previousSystemBeforeFix !== null}
                onAutoPolishQa={handleAutoPolishQa}
                onAutoFixContrast={handleAutoFixContrast}
                onFixSinglePair={handleFixSinglePair}
                onUndoOptimization={handleUndoOptimization}
                onDismissReport={() => {
                  setLastOptimizationReport(null);
                  setLastQaPolishReport(null);
                }}
              />
            )}

            {activeTab === 'spec' && (
              <SpecExportView
                system={system}
                onImportSystem={(imported, openTab) => {
                  setLastOptimizationReport(null);
                  setLastQaPolishReport(null);
                  setPreviousSystemBeforeFix(null);
                  setSystem(imported);
                  syncDraftFromSystem(imported);
                  setView('studio');
                  setActiveTab(openTab ?? 'preview');
                }}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
