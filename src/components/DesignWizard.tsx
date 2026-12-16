import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  Loader2,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import type {
  BrandMood,
  ColorHarmonyMode,
  DesignSystemSpec,
  DomainBriefTemplate,
  PlatformTarget,
  PreviewThemeMode,
  SeedColorConfig,
  TypographySystem,
} from '../types/designSystem';
import {
  buildDynamicShowcaseSystems,
  CURATED_FONT_PAIRINGS,
  DOMAIN_BRIEF_TEMPLATES,
  SCALE_RATIO_OPTIONS,
} from '../data/presets';
import {
  auditDesignSystem,
  buildDesignSystemFromSeeds,
  buildFontStackCss,
  formatOklchString,
  isValidHex,
  normalizeHex,
  pickReadableOnColor,
  synthesizeDynamicSeedsFromBrief,
} from '../utils/colorEngine';
import { polishSystemWithQaEngine, runColorTheoryQa } from '../utils/colorQaEngine';

export type WizardStep = 1 | 2 | 3;

export interface WizardDraftState {
  projectBrief: string;
  platform: PlatformTarget;
  mood: BrandMood;
  autoColors: boolean;
  seeds: SeedColorConfig;
  autoTypography: boolean;
  typography: TypographySystem;
}

interface DesignWizardProps {
  step: WizardStep;
  draft: WizardDraftState;
  savedSystems: DesignSystemSpec[];
  isGenerating: boolean;
  generationError: string | null;
  onStepChange: (step: WizardStep) => void;
  onUpdateDraft: (updater: (prev: WizardDraftState) => WizardDraftState) => void;
  onGenerateInstant: () => void;
  onGenerateWithAI: () => void;
  onLoadPresetOrSaved: (spec: DesignSystemSpec) => void;
  onDeleteSavedSystem: (id: string) => void;
}

const MOOD_OPTIONS: Array<{ value: BrandMood; label: string }> = [
  { value: 'auto', label: 'Auto (Match Brief)' },
  { value: 'institutional', label: 'Calm & Institutional' },
  { value: 'editorial', label: 'Editorial & Warm' },
  { value: 'technical', label: 'Technical & Crisp' },
  { value: 'vibrant', label: 'Vibrant & Modern' },
];

const HARMONY_OPTIONS: Array<{ value: ColorHarmonyMode; label: string; hint: string }> = [
  { value: 'auto', label: 'Auto', hint: 'Mood-adaptive' },
  { value: 'analogous', label: 'Analogous', hint: 'Calm adjacent' },
  { value: 'monochrome-accent', label: 'Mono + Accent', hint: 'Editorial restraint' },
  { value: 'split-complementary', label: 'Split-Comp', hint: 'Balanced contrast' },
  { value: 'complementary', label: 'Complementary', hint: 'High contrast' },
];

export const DesignWizard: React.FC<DesignWizardProps> = ({
  step,
  draft,
  savedSystems,
  isGenerating,
  generationError,
  onStepChange,
  onUpdateDraft,
  onGenerateInstant,
  onGenerateWithAI,
  onLoadPresetOrSaved,
  onDeleteSavedSystem,
}) => {
  const [briefError, setBriefError] = useState<string | null>(null);
  const [showcaseVariation, setShowcaseVariation] = useState(0);
  const [specimenVariation, setSpecimenVariation] = useState(0);
  const [specimenMode, setSpecimenMode] = useState<PreviewThemeMode>('light');
  const [hexDrafts, setHexDrafts] = useState({
    primary: draft.seeds.primary,
    secondary: draft.seeds.secondary,
    accent: draft.seeds.accent,
  });

  const dynamicShowcase = useMemo(
    () => buildDynamicShowcaseSystems(showcaseVariation).map((s) => polishSystemWithQaEngine(s).system),
    [showcaseVariation],
  );

  // Real-time live specimen computed directly from the wizard draft
  const liveSpecimen = useMemo(() => {
    const built = buildDesignSystemFromSeeds({
      id: 'wizard-live-specimen',
      name: 'Live Draft',
      projectBrief: draft.projectBrief.trim() || DOMAIN_BRIEF_TEMPLATES[0].brief,
      platform: draft.platform,
      mood: draft.mood,
      seeds: draft.autoColors
        ? { ...draft.seeds, usePrimary: false, useSecondary: false, useAccent: false }
        : draft.seeds,
      typography: draft.autoTypography ? undefined : draft.typography,
      variation: specimenVariation,
    });
    return polishSystemWithQaEngine(built).system;
  }, [
    draft.projectBrief,
    draft.platform,
    draft.mood,
    draft.autoColors,
    draft.seeds,
    draft.autoTypography,
    draft.typography,
    specimenVariation,
  ]);

  const liveQa = useMemo(() => runColorTheoryQa(liveSpecimen), [liveSpecimen]);
  const liveAudit = useMemo(() => auditDesignSystem(liveSpecimen), [liveSpecimen]);

  useEffect(() => {
    setHexDrafts({
      primary: draft.seeds.primary,
      secondary: draft.seeds.secondary,
      accent: draft.seeds.accent,
    });
  }, [draft.seeds.primary, draft.seeds.secondary, draft.seeds.accent]);

  const applyTemplate = (tpl: DomainBriefTemplate) => {
    setBriefError(null);
    const dynamicSeeds = synthesizeDynamicSeedsFromBrief(
      tpl.brief,
      tpl.mood,
      draft.seeds.harmony,
      specimenVariation,
    );
    onUpdateDraft((prev) => ({
      ...prev,
      projectBrief: tpl.brief,
      platform: tpl.platform,
      mood: tpl.mood,
      seeds: {
        ...prev.seeds,
        primary: dynamicSeeds.primary,
        secondary: dynamicSeeds.secondary,
        accent: dynamicSeeds.accent,
      },
    }));
  };

  const handleSeedHexChange = (key: 'primary' | 'secondary' | 'accent', raw: string) => {
    setHexDrafts((prev) => ({ ...prev, [key]: raw }));
    if (isValidHex(raw)) {
      const normalized = normalizeHex(raw);
      const useKey =
        key === 'primary' ? 'usePrimary' : key === 'secondary' ? 'useSecondary' : 'useAccent';
      onUpdateDraft((prev) => ({
        ...prev,
        autoColors: false,
        seeds: {
          ...prev.seeds,
          [key]: normalized,
          [useKey]: true,
        },
      }));
    }
  };

  const handleNextFromStep1 = () => {
    if (draft.projectBrief.trim().length < 8) {
      setBriefError('Enter a short product description or pick a domain template.');
      return;
    }
    setBriefError(null);
    onStepChange(2);
  };

  const handleTriggerAI = () => {
    if (draft.projectBrief.trim().length < 8) {
      setBriefError('Enter a short product description before generating.');
      onStepChange(1);
      return;
    }
    setBriefError(null);
    onGenerateWithAI();
  };

  const sp = liveSpecimen[specimenMode];
  const spDisplayFont = buildFontStackCss(
    liveSpecimen.typography.displayFont,
    'display',
    liveSpecimen.typography.displayFallback,
    liveSpecimen.typography.scriptFallbacks,
  );
  const spBodyFont = buildFontStackCss(
    liveSpecimen.typography.bodyFont,
    'body',
    liveSpecimen.typography.bodyFallback,
    liveSpecimen.typography.scriptFallbacks,
  );

  const steps: Array<{ num: WizardStep; label: string }> = [
    { num: 1, label: '01 Brief' },
    { num: 2, label: '02 Colors' },
    { num: 3, label: '03 Typography' },
  ];

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-10">
      {/* Editorial Intro Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E6E5E0]">
        <div className="space-y-1.5 max-w-2xl">
          <h1
            className="font-studio-display text-2xl sm:text-[32px] font-bold tracking-[-0.03em] text-[#141413] leading-[1.12]"
            style={{ textWrap: 'balance' }}
          >
            Design a complete Light &amp; Dark color system
          </h1>
          <p className="text-sm text-[#5C5B55]">
            Describe your product, optionally lock brand seeds or fonts, and preview across 20 live UI patterns.
          </p>
        </div>

        {/* Minimal Hairline Step Switcher */}
        <nav
          aria-label="Wizard steps"
          className="flex items-center gap-1 bg-[#EFEEE9] p-1 rounded-lg self-start md:self-auto max-w-full overflow-x-auto"
        >
          {steps.map((s) => {
            const active = step === s.num;
            const complete = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => onStepChange(s.num)}
                aria-current={active ? 'step' : undefined}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#141413] shadow-2xs'
                    : complete
                      ? 'text-[#141413] hover:bg-white/60'
                      : 'text-[#6F6E69] hover:text-[#141413]'
                }`}
              >
                {complete && <Check className="w-3 h-3 text-emerald-700" />}
                <span>{s.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Main Split Workbench: 60% Step Canvas + 40% Live Real-Time Specimen */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_410px] gap-8 items-start">
        {/* LEFT: Focused Step Surface */}
        <section className="rounded-2xl border border-[#E6E5E0] bg-white p-6 sm:p-8">
          {/* STEP 1: BRIEF */}
          {step === 1 && (
            <div className="space-y-7">
              <div className="space-y-2.5">
                <label
                  htmlFor="wizard-brief"
                  className="block text-sm font-semibold text-[#141413]"
                >
                  Product description
                </label>
                <textarea
                  id="wizard-brief"
                  rows={5}
                  value={draft.projectBrief}
                  onChange={(e) => {
                    if (briefError) setBriefError(null);
                    onUpdateDraft((prev) => ({ ...prev, projectBrief: e.target.value }));
                  }}
                  placeholder="Describe your website or app, target audience, and visual tone..."
                  className="w-full rounded-xl border border-[#DCDAD3] bg-[#FAF9F6] px-4 py-3 text-sm text-[#141413] placeholder:text-[#8E8C84] focus:bg-white focus:border-[#141413] focus:outline-none leading-relaxed resize-none transition-colors"
                />
                {briefError && (
                  <p role="alert" className="text-xs text-red-700 flex items-center gap-1.5 font-medium">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{briefError}</span>
                  </p>
                )}
              </div>

              {/* Domain Brief Starters */}
              <div className="space-y-2.5">
                <div className="text-xs font-medium text-[#6F6E69]">Quick domain briefs</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {DOMAIN_BRIEF_TEMPLATES.map((tpl) => {
                    const selected = draft.projectBrief.trim() === tpl.brief.trim();
                    const dyn = synthesizeDynamicSeedsFromBrief(
                      tpl.brief,
                      tpl.mood,
                      'auto',
                      specimenVariation,
                    );
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyTemplate(tpl)}
                        className={`group rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#141413] bg-[#FAF9F6]'
                            : 'border-[#E6E5E0] bg-white hover:border-[#BDBAB0]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#141413] truncate">
                            {tpl.label}
                          </span>
                          <span
                            className="h-3 w-3 rounded-[3px] border border-black/10 shrink-0"
                            style={{ backgroundColor: dyn.primary }}
                            aria-hidden="true"
                          />
                        </div>
                        <div className="text-[11px] text-[#787771] mt-0.5 truncate">{tpl.domain}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Platform & Personality */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-5 border-t border-[#ECEBE6]">
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-[#5C5B55]">Platform</span>
                  <div
                    role="group"
                    aria-label="Target Platform"
                    className="grid grid-cols-3 gap-1 p-1 bg-[#F0EFEA] rounded-lg"
                  >
                    {(
                      [
                        { value: 'web-mobile', label: 'Web + iOS' },
                        { value: 'web-saas', label: 'Web SaaS' },
                        { value: 'mobile-app', label: 'Mobile' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => onUpdateDraft((prev) => ({ ...prev, platform: p.value }))}
                        className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          draft.platform === p.value
                            ? 'bg-white text-[#141413] shadow-2xs'
                            : 'text-[#6F6E69] hover:text-[#141413]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label htmlFor="wizard-mood" className="block text-xs font-medium text-[#5C5B55]">
                    Visual tone
                  </label>
                  <select
                    id="wizard-mood"
                    value={draft.mood}
                    onChange={(e) =>
                      onUpdateDraft((prev) => ({ ...prev, mood: e.target.value as BrandMood }))
                    }
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs font-medium text-[#141413] focus:border-[#141413] focus:outline-none"
                  >
                    {MOOD_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-5 border-t border-[#ECEBE6]">
                <button
                  type="button"
                  onClick={onGenerateInstant}
                  className="text-xs font-medium text-[#5C5B55] hover:text-[#141413] underline underline-offset-4 decoration-[#D4D2CA] hover:decoration-[#141413] cursor-pointer"
                >
                  Skip straight to live preview
                </button>
                <button
                  type="button"
                  onClick={handleNextFromStep1}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#141413] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#2A2A27] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Next: Colors</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: COLORS */}
          {step === 2 && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#141413]">Brand color seeds</h2>
                  <p className="text-xs text-[#6F6E69] mt-0.5">
                    Auto-synthesize every role in OKLCH, or lock 1–3 existing brand hexes.
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Color selection mode"
                  className="inline-flex items-center p-1 bg-[#F0EFEA] rounded-lg"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDraft((prev) => ({
                        ...prev,
                        autoColors: true,
                        seeds: {
                          ...prev.seeds,
                          usePrimary: false,
                          useSecondary: false,
                          useAccent: false,
                        },
                      }))
                    }
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      draft.autoColors
                        ? 'bg-white text-[#141413] shadow-2xs'
                        : 'text-[#6F6E69] hover:text-[#141413]'
                    }`}
                  >
                    Auto OKLCH
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDraft((prev) => ({
                        ...prev,
                        autoColors: false,
                        seeds: { ...prev.seeds, usePrimary: true },
                      }))
                    }
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      !draft.autoColors
                        ? 'bg-white text-[#141413] shadow-2xs'
                        : 'text-[#6F6E69] hover:text-[#141413]'
                    }`}
                  >
                    Lock Brand Seeds
                  </button>
                </div>
              </div>

              {draft.autoColors ? (
                <div className="rounded-xl border border-[#ECEBE6] bg-[#FAF9F6] p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1 max-w-md">
                    <div className="text-xs font-semibold text-[#141413]">
                      Automatic domain synthesis active
                    </div>
                    <p className="text-xs text-[#6F6E69] leading-relaxed">
                      Primary, secondary, accent, tinted neutrals, and Light/Dark semantic states are derived dynamically from your brief and verified by the 10-point QA engine.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSpecimenVariation((v) => v + 1)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs font-semibold text-[#141413] hover:bg-[#F5F4F0] cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Shuffle Preview</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {(
                      [
                        { key: 'primary', useKey: 'usePrimary', label: 'Primary' },
                        { key: 'secondary', useKey: 'useSecondary', label: 'Secondary' },
                        { key: 'accent', useKey: 'useAccent', label: 'Accent' },
                      ] as const
                    ).map((item) => {
                      const locked = draft.seeds[item.useKey];
                      const hexVal = draft.seeds[item.key];
                      const ink = pickReadableOnColor(hexVal, '#141413', '#FFFFFF');
                      return (
                        <div
                          key={item.key}
                          className={`rounded-xl border overflow-hidden transition-colors ${
                            locked ? 'border-[#141413]' : 'border-[#E6E5E0] opacity-75'
                          }`}
                        >
                          <label
                            htmlFor={`wizard-picker-${item.key}`}
                            className="relative flex flex-col justify-between aspect-square w-full p-3 cursor-pointer"
                            style={{ backgroundColor: hexVal, color: ink }}
                          >
                            <input
                              id={`wizard-picker-${item.key}`}
                              type="color"
                              value={normalizeHex(hexVal)}
                              onChange={(e) => handleSeedHexChange(item.key, e.target.value)}
                              aria-label={`Choose ${item.label} color`}
                              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                            />
                            <span className="text-[11px] font-semibold opacity-90">{item.label}</span>
                            <span className="font-mono text-xs font-bold tabular-nums">{hexVal}</span>
                          </label>

                          <div className="p-3 bg-white space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <input
                                type="text"
                                value={hexDrafts[item.key]}
                                onChange={(e) => handleSeedHexChange(item.key, e.target.value)}
                                aria-label={`${item.label} hex code`}
                                className="w-full font-mono text-xs tabular-nums text-[#141413] bg-[#FAF9F6] border border-[#E6E5E0] rounded-md px-2 py-1 focus:border-[#141413] focus:outline-none"
                              />
                              <input
                                type="checkbox"
                                checked={locked}
                                onChange={(e) =>
                                  onUpdateDraft((prev) => ({
                                    ...prev,
                                    seeds: { ...prev.seeds, [item.useKey]: e.target.checked },
                                  }))
                                }
                                aria-label={`Lock ${item.label}`}
                                className="h-4 w-4 accent-[#141413] cursor-pointer shrink-0"
                              />
                            </div>
                            <div className="font-mono text-[10px] text-[#787771] tabular-nums truncate">
                              {formatOklchString(hexVal)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Harmony Strategy */}
                  <div className="space-y-2 pt-3 border-t border-[#ECEBE6]">
                    <span className="block text-xs font-medium text-[#5C5B55]">Harmony geometry</span>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {HARMONY_OPTIONS.map((opt) => {
                        const active = draft.seeds.harmony === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              onUpdateDraft((prev) => ({
                                ...prev,
                                seeds: { ...prev.seeds, harmony: opt.value },
                              }))
                            }
                            className={`rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              active
                                ? 'border-[#141413] bg-[#141413] text-white'
                                : 'border-[#E6E5E0] bg-white text-[#141413] hover:border-[#BDBAB0]'
                            }`}
                          >
                            <div className="text-xs font-semibold truncate">{opt.label}</div>
                            <div
                              className={`text-[10px] mt-0.5 truncate ${
                                active ? 'text-white/70' : 'text-[#787771]'
                              }`}
                            >
                              {opt.hint}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-5 border-t border-[#ECEBE6]">
                <button
                  type="button"
                  onClick={() => onStepChange(1)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2 text-xs font-medium text-[#141413] hover:bg-[#F5F4F0] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  onClick={() => onStepChange(3)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#141413] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#2A2A27] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Next: Typography</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: TYPOGRAPHY & GENERATE */}
          {step === 3 && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#141413]">Typography pairing</h2>
                  <p className="text-xs text-[#6F6E69] mt-0.5">
                    Auto-pair Google Fonts for your domain or lock a curated pairing below.
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Typography mode"
                  className="inline-flex items-center p-1 bg-[#F0EFEA] rounded-lg"
                >
                  <button
                    type="button"
                    onClick={() => onUpdateDraft((prev) => ({ ...prev, autoTypography: true }))}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      draft.autoTypography
                        ? 'bg-white text-[#141413] shadow-2xs'
                        : 'text-[#6F6E69] hover:text-[#141413]'
                    }`}
                  >
                    Auto Pairing
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateDraft((prev) => ({ ...prev, autoTypography: false }))}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      !draft.autoTypography
                        ? 'bg-white text-[#141413] shadow-2xs'
                        : 'text-[#6F6E69] hover:text-[#141413]'
                    }`}
                  >
                    Custom Pairing
                  </button>
                </div>
              </div>

              {!draft.autoTypography && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {CURATED_FONT_PAIRINGS.map((pair) => {
                      const active =
                        draft.typography.displayFont === pair.displayFont &&
                        draft.typography.bodyFont === pair.bodyFont;
                      return (
                        <button
                          key={pair.id}
                          type="button"
                          onClick={() =>
                            onUpdateDraft((prev) => ({
                              ...prev,
                              typography: {
                                ...prev.typography,
                                displayFont: pair.displayFont,
                                bodyFont: pair.bodyFont,
                                monoFont: pair.monoFont,
                                pairingReasoning: pair.reasoning,
                              },
                            }))
                          }
                          className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-[#141413] bg-[#FAF9F6]'
                              : 'border-[#E6E5E0] bg-white hover:border-[#BDBAB0]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="text-sm font-bold text-[#141413]"
                              style={{ fontFamily: buildFontStackCss(pair.displayFont, 'display') }}
                            >
                              {pair.label}
                            </span>
                            {active && <Check className="w-3.5 h-3.5 text-[#141413] shrink-0" />}
                          </div>
                          <div className="text-[11px] text-[#6F6E69] mt-0.5">{pair.character}</div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Unrestricted Custom Google Font Inputs */}
                  <div className="rounded-xl border border-[#ECEBE6] bg-[#FAF9F6] p-4 space-y-3">
                    <div>
                      <div className="text-xs font-semibold text-[#141413]">
                        Custom font families (any Google Font)
                      </div>
                      <p className="text-[11px] text-[#6F6E69] mt-0.5">
                        Type any Google Font name or pick a suggestion — fonts load live in the specimen.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label
                          htmlFor="wizard-custom-display"
                          className="block text-[11px] font-medium text-[#5C5B55] mb-1"
                        >
                          Display font
                        </label>
                        <input
                          id="wizard-custom-display"
                          type="text"
                          list="wizard-display-font-suggestions"
                          value={draft.typography.displayFont}
                          onChange={(e) =>
                            onUpdateDraft((prev) => ({
                              ...prev,
                              typography: { ...prev.typography, displayFont: e.target.value },
                            }))
                          }
                          placeholder="e.g. Space Grotesk"
                          className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
                        />
                        <datalist id="wizard-display-font-suggestions">
                          {[
                            'Plus Jakarta Sans',
                            'Space Grotesk',
                            'Fraunces',
                            'Instrument Serif',
                            'Bricolage Grotesque',
                            'Syne',
                            'Outfit',
                            'Playfair Display',
                            'Sora',
                            'Epilogue',
                            'Archivo',
                            'DM Serif Display',
                            'Cormorant Garamond',
                            'Manrope',
                            'Urbanist',
                            'Newsreader',
                            'Poppins',
                            'Montserrat',
                            'Raleway',
                            'Cabinet Grotesk',
                          ].map((f) => (
                            <option key={f} value={f} />
                          ))}
                        </datalist>
                      </div>

                      <div>
                        <label
                          htmlFor="wizard-custom-body"
                          className="block text-[11px] font-medium text-[#5C5B55] mb-1"
                        >
                          Body font
                        </label>
                        <input
                          id="wizard-custom-body"
                          type="text"
                          list="wizard-body-font-suggestions"
                          value={draft.typography.bodyFont}
                          onChange={(e) =>
                            onUpdateDraft((prev) => ({
                              ...prev,
                              typography: { ...prev.typography, bodyFont: e.target.value },
                            }))
                          }
                          placeholder="e.g. Work Sans"
                          className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
                        />
                        <datalist id="wizard-body-font-suggestions">
                          {[
                            'DM Sans',
                            'Work Sans',
                            'Plus Jakarta Sans',
                            'Public Sans',
                            'Manrope',
                            'Inter',
                            'IBM Plex Sans',
                            'Source Sans 3',
                            'Source Serif 4',
                            'Nunito Sans',
                            'Rubik',
                            'Lora',
                            'Karla',
                            'Outfit',
                            'Figtree',
                            'Geist',
                            'Open Sans',
                            'Lato',
                          ].map((f) => (
                            <option key={f} value={f} />
                          ))}
                        </datalist>
                      </div>

                      <div>
                        <label
                          htmlFor="wizard-custom-mono"
                          className="block text-[11px] font-medium text-[#5C5B55] mb-1"
                        >
                          Mono font
                        </label>
                        <input
                          id="wizard-custom-mono"
                          type="text"
                          list="wizard-mono-font-suggestions"
                          value={draft.typography.monoFont}
                          onChange={(e) =>
                            onUpdateDraft((prev) => ({
                              ...prev,
                              typography: { ...prev.typography, monoFont: e.target.value },
                            }))
                          }
                          placeholder="e.g. Fira Code"
                          className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
                        />
                        <datalist id="wizard-mono-font-suggestions">
                          {[
                            'JetBrains Mono',
                            'Fira Code',
                            'IBM Plex Mono',
                            'Space Mono',
                            'Source Code Pro',
                            'Inconsolata',
                            'Roboto Mono',
                            'Geist Mono',
                            'Azeret Mono',
                          ].map((f) => (
                            <option key={f} value={f} />
                          ))}
                        </datalist>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div>
                      <label htmlFor="wizard-scale" className="block text-xs font-medium text-[#5C5B55] mb-1">
                        Scale preset
                      </label>
                      <select
                        id="wizard-scale"
                        value={
                          SCALE_RATIO_OPTIONS.some((o) => o.value === draft.typography.scaleRatio)
                            ? draft.typography.scaleRatio
                            : 'custom'
                        }
                        onChange={(e) => {
                          if (e.target.value === 'custom') return;
                          const ratio = Number(e.target.value);
                          const opt = SCALE_RATIO_OPTIONS.find((o) => o.value === ratio);
                          onUpdateDraft((prev) => ({
                            ...prev,
                            typography: {
                              ...prev.typography,
                              scaleRatio: ratio,
                              scaleName: opt ? opt.label.split(' — ')[0] : `Custom (${ratio})`,
                            },
                          }));
                        }}
                        className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-[#141413]"
                      >
                        {!SCALE_RATIO_OPTIONS.some((o) => o.value === draft.typography.scaleRatio) && (
                          <option value="custom">Custom ({draft.typography.scaleRatio.toFixed(3)})</option>
                        )}
                        {SCALE_RATIO_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label.split(' — ')[0]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="wizard-custom-ratio"
                        className="block text-xs font-medium text-[#5C5B55] mb-1"
                      >
                        Exact ratio (1.1–1.414)
                      </label>
                      <input
                        id="wizard-custom-ratio"
                        type="number"
                        step="0.005"
                        min="1.1"
                        max="1.414"
                        value={draft.typography.scaleRatio}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (!Number.isFinite(val) || val < 1.1 || val > 1.414) return;
                          const opt = SCALE_RATIO_OPTIONS.find((o) => Math.abs(o.value - val) < 0.002);
                          onUpdateDraft((prev) => ({
                            ...prev,
                            typography: {
                              ...prev.typography,
                              scaleRatio: Number(val.toFixed(3)),
                              scaleName: opt ? opt.label.split(' — ')[0] : `Custom (${val.toFixed(3)})`,
                            },
                          }));
                        }}
                        className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-[#141413] tabular-nums focus:border-[#141413] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="wizard-base-px" className="block text-xs font-medium text-[#5C5B55] mb-1">
                        Base body size
                      </label>
                      <select
                        id="wizard-base-px"
                        value={draft.typography.baseSizePx}
                        onChange={(e) =>
                          onUpdateDraft((prev) => ({
                            ...prev,
                            typography: { ...prev.typography, baseSizePx: Number(e.target.value) },
                          }))
                        }
                        className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-[#141413] tabular-nums"
                      >
                        {[14, 15, 16, 17, 18].map((px) => (
                          <option key={px} value={px}>
                            {px}px ({(px / 16).toFixed(3)}rem)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {generationError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 space-y-2"
                >
                  <div className="flex items-start gap-2 font-medium">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{generationError}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 pl-6">
                    <button
                      type="button"
                      onClick={handleTriggerAI}
                      disabled={isGenerating}
                      className="font-semibold text-red-900 underline underline-offset-4 cursor-pointer"
                    >
                      Retry AI
                    </button>
                    <button
                      type="button"
                      onClick={onGenerateInstant}
                      disabled={isGenerating}
                      className="font-semibold text-[#141413] underline underline-offset-4 cursor-pointer"
                    >
                      Use Instant OKLCH Engine
                    </button>
                  </div>
                </div>
              )}

              {/* Final Build Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-5 border-t border-[#ECEBE6]">
                <button
                  type="button"
                  onClick={() => onStepChange(2)}
                  disabled={isGenerating}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2 text-xs font-medium text-[#141413] hover:bg-[#F5F4F0] disabled:opacity-50 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onGenerateInstant}
                    disabled={isGenerating}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-4 py-2.5 text-xs font-semibold text-[#141413] hover:bg-[#F5F4F0] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Instant OKLCH</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTriggerAI}
                    disabled={isGenerating}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#2A2A27] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Generating...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Generate with AI</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT: Live Real-Time Specimen Instrument */}
        <aside
          aria-label="Live draft specimen"
          className="rounded-2xl border border-[#E6E5E0] bg-white overflow-hidden lg:sticky lg:top-[76px]"
        >
          <div className="px-4 py-3 border-b border-[#ECEBE6] flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#141413]">Live Draft Specimen</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSpecimenVariation((v) => v + 1)}
                title="Synthesize fresh variation"
                className="p-1.5 rounded-md text-[#5C5B55] hover:text-[#141413] hover:bg-[#F0EFEA] transition-colors cursor-pointer"
                aria-label="Shuffle live specimen palette"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <div className="inline-flex items-center p-0.5 bg-[#F0EFEA] rounded-md">
                <button
                  type="button"
                  onClick={() => setSpecimenMode('light')}
                  aria-label="Light specimen"
                  className={`p-1 rounded-[4px] cursor-pointer ${
                    specimenMode === 'light' ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#6F6E69]'
                  }`}
                >
                  <Sun className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setSpecimenMode('dark')}
                  aria-label="Dark specimen"
                  className={`p-1 rounded-[4px] cursor-pointer ${
                    specimenMode === 'dark' ? 'bg-white text-[#141413] shadow-2xs' : 'text-[#6F6E69]'
                  }`}
                >
                  <Moon className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Live Rendered Mini Application Card */}
          <div
            className="p-5 transition-colors duration-200 space-y-4"
            style={{ backgroundColor: sp.bgCanvas, color: sp.textPrimary, fontFamily: spBodyFont }}
          >
            <div
              className="rounded-xl p-4 space-y-3.5"
              style={{
                backgroundColor: sp.bgSurface,
                border: `1px solid ${sp.borderDefault}`,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-xs font-semibold"
                  style={{ color: sp.primaryText }}
                >
                  {liveSpecimen.typography.displayFont}
                </span>
                <span
                  className="font-mono text-[11px] font-semibold tabular-nums"
                  style={{ color: sp.successText }}
                >
                  +18.4%
                </span>
              </div>

              <div>
                <div
                  className="text-lg font-bold tracking-tight leading-snug"
                  style={{ fontFamily: spDisplayFont }}
                >
                  Calm precision in {specimenMode} mode
                </div>
                <p className="text-xs mt-1 leading-relaxed" style={{ color: sp.textSecondary }}>
                  Harmonized OKLCH surfaces, decoupled CTA depth, and verified legibility.
                </p>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <span
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                  style={{ backgroundColor: sp.primary, color: sp.onPrimary }}
                >
                  Primary Action
                </span>
                <span
                  className="rounded-lg px-3 py-1.5 text-xs font-medium"
                  style={{
                    backgroundColor: sp.secondarySubtle,
                    color: sp.secondaryText,
                  }}
                >
                  Secondary
                </span>
                <span
                  className="ml-auto font-mono text-xs font-bold tabular-nums"
                  style={{ color: sp.accentText }}
                >
                  $42.8K
                </span>
              </div>
            </div>

            {/* Live Swatch Strip */}
            <div className="grid grid-cols-6 gap-1.5">
              {[
                { label: 'Pri', hex: sp.primary },
                { label: 'Sec', hex: sp.secondary },
                { label: 'Acc', hex: sp.accent },
                { label: 'Bg', hex: sp.bgCanvas },
                { label: 'Card', hex: sp.bgSurface },
                { label: 'Ink', hex: sp.textPrimary },
              ].map((sw) => (
                <div key={sw.label} className="space-y-1 text-center">
                  <div
                    className="aspect-square rounded-md border border-black/10"
                    style={{ backgroundColor: sw.hex }}
                  />
                  <div className="text-[10px] font-medium" style={{ color: sp.textMuted }}>
                    {sw.label}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Real Computed QA Telemetry Footer */}
          <div className="px-4 py-3 border-t border-[#ECEBE6] bg-[#FAF9F6] flex items-center justify-between gap-2 text-[11px] text-[#5C5B55] tabular-nums">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#141413]">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              <span>
                {liveQa.passCount}/{liveQa.totalChecks} QA · {liveAudit.overallPassAA}/{liveAudit.overallTotal} AA
              </span>
            </span>
            <span className="truncate">{liveQa.neutralFamily}</span>
          </div>
        </aside>
      </div>

      {/* Bottom Gallery Strip: Live Dynamic Showcase & Saved Workspace */}
      <section className="pt-4 border-t border-[#E6E5E0] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-xs font-semibold text-[#141413]">Live Dynamic Showcase Systems</h2>
            <span className="text-xs text-[#787771]">Click any system to open in Studio</span>
          </div>
          <button
            type="button"
            onClick={() => setShowcaseVariation((v) => v + 1)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141413] hover:text-[#5C5B55] transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Synthesize Fresh</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {dynamicShowcase.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onLoadPresetOrSaved(preset)}
              className="group rounded-xl border border-[#E6E5E0] bg-white p-3.5 text-left hover:border-[#141413] transition-colors cursor-pointer space-y-3"
            >
              {/* Clean 5-Color Architectural Ribbon */}
              <div className="h-9 rounded-lg overflow-hidden grid grid-cols-5 border border-black/10">
                <span style={{ backgroundColor: preset.light.primary }} />
                <span style={{ backgroundColor: preset.light.secondary }} />
                <span style={{ backgroundColor: preset.light.accent }} />
                <span style={{ backgroundColor: preset.light.bgCanvas }} />
                <span style={{ backgroundColor: preset.dark.bgCanvas }} />
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-xs font-semibold text-[#141413] truncate">{preset.name}</div>
                <div className="text-[11px] text-[#787771] truncate">{preset.typography.displayFont}</div>
              </div>
            </button>
          ))}
        </div>

        {/* Saved Systems (Compact Inline Row) */}
        {savedSystems.length > 0 && (
          <div className="pt-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#141413]">
              <Bookmark className="w-3.5 h-3.5 text-[#6F6E69]" />
              <span>Saved Workspace Systems ({savedSystems.length})</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {savedSystems.slice(0, 4).map((saved) => (
                <div
                  key={saved.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#E6E5E0] bg-white px-3 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => onLoadPresetOrSaved(saved)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span
                      className="h-5 w-5 rounded-[4px] border border-black/10 shrink-0"
                      style={{ backgroundColor: saved.light.primary }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#141413] truncate">{saved.name}</div>
                      <div className="text-[11px] text-[#787771] truncate">
                        {saved.typography.displayFont}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSavedSystem(saved.id)}
                    aria-label={`Delete saved system ${saved.name}`}
                    className="p-1 text-[#8E8C84] hover:text-red-600 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
