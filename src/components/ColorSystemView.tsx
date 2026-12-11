import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Columns2,
  Copy,
  Layers,
} from 'lucide-react';
import type {
  ColorReasoningItem,
  DesignSystemSpec,
  NeutralTemperature,
  PreviewThemeMode,
  SemanticTokenKey,
} from '../types/designSystem';
import {
  buildAlphaScales,
  buildDataVizPalette,
  buildFoundationTokens,
  buildPaletteGradientPresets,
  formatCssVarName,
  formatOklchString,
  getContrastRatio,
  isHeroGradientPreset,
  normalizeHex,
  pickReadableOnColor,
} from '../utils/colorEngine';

interface ColorSystemViewProps {
  system: DesignSystemSpec;
  previewMode: PreviewThemeMode;
  onChangePreviewMode: (mode: PreviewThemeMode) => void;
  onUpdateTokenColor: (mode: PreviewThemeMode, token: SemanticTokenKey, hex: string) => void;
  onSelectGradientPreset?: (presetId: string, slot?: 'brand' | 'hero') => void;
  onChangeNeutralTemperature?: (temp: NeutralTemperature) => void;
}

interface SwatchSpec {
  key: SemanticTokenKey;
  label: string;
  roleHint: string;
  reasoningKey: SemanticTokenKey;
  category: ColorReasoningItem['category'];
}

interface ColorSectionSpec {
  id: string;
  number: string;
  title: string;
  swatches: SwatchSpec[];
}

const COLOR_SECTIONS: ColorSectionSpec[] = [
  {
    id: 'brand',
    number: '01',
    title: 'Brand & Interactive',
    swatches: [
      { key: 'primary', label: 'Primary Fill', roleHint: 'Primary CTA', reasoningKey: 'primary', category: 'Brand' },
      { key: 'primaryHover', label: 'Primary Hover', roleHint: 'Hover state', reasoningKey: 'primary', category: 'Brand' },
      { key: 'primaryActive', label: 'Primary Active', roleHint: 'Pressed state', reasoningKey: 'primary', category: 'Brand' },
      { key: 'onPrimary', label: 'On Primary', roleHint: 'CTA ink', reasoningKey: 'primary', category: 'Brand' },
      { key: 'primaryText', label: 'Primary Link', roleHint: 'Links & icons', reasoningKey: 'primaryText', category: 'Brand' },
      { key: 'primarySubtle', label: 'Primary Wash', roleHint: 'Active tint', reasoningKey: 'primary', category: 'Brand' },
      { key: 'primaryBorder', label: 'Primary Border', roleHint: 'Chip / card stroke', reasoningKey: 'primary', category: 'Brand' },
      { key: 'secondary', label: 'Secondary Fill', roleHint: 'Series & CTA', reasoningKey: 'secondary', category: 'Brand' },
      { key: 'secondaryHover', label: 'Secondary Hover', roleHint: 'Hover state', reasoningKey: 'secondary', category: 'Brand' },
      { key: 'secondaryActive', label: 'Secondary Active', roleHint: 'Pressed state', reasoningKey: 'secondary', category: 'Brand' },
      { key: 'onSecondary', label: 'On Secondary', roleHint: 'Secondary CTA ink', reasoningKey: 'secondary', category: 'Brand' },
      { key: 'secondaryText', label: 'Secondary Ink', roleHint: 'Text & charts', reasoningKey: 'secondary', category: 'Brand' },
      { key: 'secondarySubtle', label: 'Secondary Wash', roleHint: 'Soft tint', reasoningKey: 'secondary', category: 'Brand' },
      { key: 'secondaryBorder', label: 'Secondary Border', roleHint: 'Callout stroke', reasoningKey: 'secondary', category: 'Brand' },
      { key: 'accent', label: 'Accent Fill', roleHint: 'Highlight', reasoningKey: 'accent', category: 'Brand' },
      { key: 'accentHover', label: 'Accent Hover', roleHint: 'Hover state', reasoningKey: 'accent', category: 'Brand' },
      { key: 'accentActive', label: 'Accent Active', roleHint: 'Pressed state', reasoningKey: 'accent', category: 'Brand' },
      { key: 'onAccent', label: 'On Accent', roleHint: 'Accent CTA ink', reasoningKey: 'accent', category: 'Brand' },
      { key: 'accentText', label: 'Accent Ink', roleHint: 'KPI metric', reasoningKey: 'accent', category: 'Brand' },
      { key: 'accentSubtle', label: 'Accent Wash', roleHint: 'Subtle glow', reasoningKey: 'accent', category: 'Brand' },
      { key: 'accentBorder', label: 'Accent Border', roleHint: 'Badge stroke', reasoningKey: 'accent', category: 'Brand' },
    ],
  },
  {
    id: 'surfaces',
    number: '02',
    title: 'Surface Elevation (60 / 30)',
    swatches: [
      { key: 'bgCanvas', label: 'Canvas', roleHint: 'Page backdrop', reasoningKey: 'bgCanvas', category: 'Neutral Surface' },
      { key: 'bgSubtle', label: 'Subtle Well', roleHint: 'Sidebar / header', reasoningKey: 'bgCanvas', category: 'Neutral Surface' },
      { key: 'bgSurface', label: 'Card Surface', roleHint: 'Base container', reasoningKey: 'bgSurface', category: 'Neutral Surface' },
      { key: 'bgElevated', label: 'Elevated', roleHint: 'Modal / popover', reasoningKey: 'bgSurface', category: 'Neutral Surface' },
      { key: 'bgMuted', label: 'Muted Track', roleHint: 'Track / control', reasoningKey: 'bgSurface', category: 'Neutral Surface' },
    ],
  },
  {
    id: 'typography',
    number: '03',
    title: 'Typography Ink',
    swatches: [
      { key: 'textPrimary', label: 'Ink Primary', roleHint: 'Headings & body', reasoningKey: 'textPrimary', category: 'Typography' },
      { key: 'textSecondary', label: 'Ink Secondary', roleHint: 'Descriptions', reasoningKey: 'textPrimary', category: 'Typography' },
      { key: 'textMuted', label: 'Ink Muted', roleHint: 'Meta & labels', reasoningKey: 'textMuted', category: 'Typography' },
      { key: 'textDisabled', label: 'Ink Disabled', roleHint: 'Inactive UI', reasoningKey: 'textMuted', category: 'Typography' },
      { key: 'textInverse', label: 'Ink Inverse', roleHint: 'Dark tooltips', reasoningKey: 'textPrimary', category: 'Typography' },
    ],
  },
  {
    id: 'borders',
    number: '04',
    title: 'Borders & Focus',
    swatches: [
      { key: 'borderSubtle', label: 'Hairline', roleHint: 'Row dividers', reasoningKey: 'borderDefault', category: 'Borders & Focus' },
      { key: 'borderDefault', label: 'Border Default', roleHint: 'Card & inputs', reasoningKey: 'borderDefault', category: 'Borders & Focus' },
      { key: 'borderStrong', label: 'Border Strong', roleHint: 'Hover stroke', reasoningKey: 'borderDefault', category: 'Borders & Focus' },
      { key: 'focusRing', label: 'Focus Ring', roleHint: 'Keyboard ring', reasoningKey: 'borderDefault', category: 'Borders & Focus' },
    ],
  },
];

const SEMANTIC_SUBGROUPS: Array<{
  title: string;
  tokenKey: SemanticTokenKey;
  swatches: SwatchSpec[];
}> = [
  {
    title: 'Error',
    tokenKey: 'error',
    swatches: [
      { key: 'error', label: 'Error Fill', roleHint: 'Destructive', reasoningKey: 'error', category: 'Semantic Feedback' },
      { key: 'errorSubtle', label: 'Error Surface', roleHint: 'Alert fill', reasoningKey: 'error', category: 'Semantic Feedback' },
      { key: 'errorBorder', label: 'Error Border', roleHint: 'Input stroke', reasoningKey: 'error', category: 'Semantic Feedback' },
      { key: 'errorText', label: 'Error Ink', roleHint: 'Alert copy', reasoningKey: 'error', category: 'Semantic Feedback' },
      { key: 'onError', label: 'On Error', roleHint: 'Button ink', reasoningKey: 'error', category: 'Semantic Feedback' },
    ],
  },
  {
    title: 'Warning',
    tokenKey: 'warning',
    swatches: [
      { key: 'warning', label: 'Warning Fill', roleHint: 'Caution icon', reasoningKey: 'warning', category: 'Semantic Feedback' },
      { key: 'warningSubtle', label: 'Warning Surface', roleHint: 'Banner fill', reasoningKey: 'warning', category: 'Semantic Feedback' },
      { key: 'warningBorder', label: 'Warning Border', roleHint: 'Banner stroke', reasoningKey: 'warning', category: 'Semantic Feedback' },
      { key: 'warningText', label: 'Warning Ink', roleHint: 'Banner copy', reasoningKey: 'warning', category: 'Semantic Feedback' },
      { key: 'onWarning', label: 'On Warning', roleHint: 'Badge ink', reasoningKey: 'warning', category: 'Semantic Feedback' },
    ],
  },
  {
    title: 'Success',
    tokenKey: 'success',
    swatches: [
      { key: 'success', label: 'Success Fill', roleHint: 'Verified icon', reasoningKey: 'success', category: 'Semantic Feedback' },
      { key: 'successSubtle', label: 'Success Surface', roleHint: 'Banner fill', reasoningKey: 'success', category: 'Semantic Feedback' },
      { key: 'successBorder', label: 'Success Border', roleHint: 'Banner stroke', reasoningKey: 'success', category: 'Semantic Feedback' },
      { key: 'successText', label: 'Success Ink', roleHint: 'Verified copy', reasoningKey: 'success', category: 'Semantic Feedback' },
      { key: 'onSuccess', label: 'On Success', roleHint: 'Badge ink', reasoningKey: 'success', category: 'Semantic Feedback' },
    ],
  },
  {
    title: 'Info',
    tokenKey: 'info',
    swatches: [
      { key: 'info', label: 'Info Fill', roleHint: 'Info icon', reasoningKey: 'info', category: 'Semantic Feedback' },
      { key: 'infoSubtle', label: 'Info Surface', roleHint: 'Callout fill', reasoningKey: 'info', category: 'Semantic Feedback' },
      { key: 'infoBorder', label: 'Info Border', roleHint: 'Callout stroke', reasoningKey: 'info', category: 'Semantic Feedback' },
      { key: 'infoText', label: 'Info Ink', roleHint: 'Guidance copy', reasoningKey: 'info', category: 'Semantic Feedback' },
      { key: 'onInfo', label: 'On Info', roleHint: 'Badge ink', reasoningKey: 'info', category: 'Semantic Feedback' },
    ],
  },
];

const ALL_SWATCHES: SwatchSpec[] = [
  ...COLOR_SECTIONS.flatMap((s) => s.swatches),
  ...SEMANTIC_SUBGROUPS.flatMap((g) => g.swatches),
];

const ALL_ACCORDION_IDS = [
  'brand',
  'surfaces',
  'typography',
  'borders',
  'semantic',
  'scales',
  'utilities',
  'dataviz',
] as const;

export const ColorSystemView: React.FC<ColorSystemViewProps> = ({
  system,
  previewMode,
  onUpdateTokenColor,
  onSelectGradientPreset,
  onChangeNeutralTemperature,
}) => {
  const [compareDual, setCompareDual] = useState(false);
  const [showAllReasoning, setShowAllReasoning] = useState(false);
  const [selectedToken, setSelectedToken] = useState<SemanticTokenKey>('primary');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [openSections, setOpenSections] = useState<Set<string>>(() => new Set(['brand']));

  const toggleSection = (id: string) => {
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const collapseAllSections = () => setOpenSections(new Set());
  const expandAllSections = () => setOpenSections(new Set(ALL_ACCORDION_IDS));

  const copyValue = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(id);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  const activePalette = system[previewMode];
  const s = system.shadows[previewMode];
  const activeBrandGradientId =
    system.selectedBrandGradientId || system.selectedGradientId || 'silk-brand';
  const activeHeroGradientId = system.selectedHeroGradientId || 'aurora-mesh';
  const activeNeutralTemp: NeutralTemperature = system.neutralTemperature ?? 'auto';
  const gradientPresets = useMemo(
    () =>
      system.gradientPresets?.[previewMode] ??
      buildPaletteGradientPresets(activePalette, previewMode),
    [system.gradientPresets, activePalette, previewMode],
  );
  const dataViz = useMemo(
    () => system.dataViz ?? buildDataVizPalette(system.light, system.dark),
    [system.dataViz, system.light, system.dark],
  );
  const activeViz = dataViz[previewMode];
  const foundation = useMemo(
    () => system.foundation ?? buildFoundationTokens(system.mood),
    [system.foundation, system.mood],
  );

  const selectedSwatch = useMemo(
    () => ALL_SWATCHES.find((sw) => sw.key === selectedToken) ?? ALL_SWATCHES[0],
    [selectedToken],
  );

  const selectedReasoning = useMemo(() => {
    return (
      system.reasoning.find((r) => r.tokenKey === selectedSwatch.key) ||
      system.reasoning.find((r) => r.tokenKey === selectedSwatch.reasoningKey) ||
      system.reasoning.find((r) => r.category === selectedSwatch.category) ||
      system.reasoning[0]
    );
  }, [system.reasoning, selectedSwatch]);

  const renderSquareSwatch = (sw: SwatchSpec) => {
    const activeHex = activePalette[sw.key];
    const lightHex = system.light[sw.key];
    const darkHex = system.dark[sw.key];
    const overlayInk = pickReadableOnColor(activeHex, '#141413', '#FFFFFF');
    const isSelected = selectedToken === sw.key;
    const copyId = `${previewMode}-${sw.key}`;

    return (
      <div
        key={sw.key}
        onClick={() => setSelectedToken(sw.key)}
        className={`rounded-xl border bg-white overflow-hidden flex flex-col transition-all cursor-pointer ${
          isSelected
            ? 'border-[#141413] ring-1 ring-[#141413]'
            : 'border-[#E6E5E0] hover:border-[#BDBAB0]'
        }`}
      >
        {compareDual ? (
          <div className="aspect-square w-full grid grid-cols-2 border-b border-black/5">
            <div
              className="flex flex-col justify-between p-2"
              style={{
                backgroundColor: lightHex,
                color: pickReadableOnColor(lightHex, '#141413', '#FFFFFF'),
              }}
            >
              <span className="text-[10px] font-medium opacity-75">L</span>
              <span className="font-mono text-[10px] font-semibold tabular-nums">{lightHex}</span>
            </div>
            <div
              className="flex flex-col justify-between p-2 border-l border-black/10"
              style={{
                backgroundColor: darkHex,
                color: pickReadableOnColor(darkHex, '#141413', '#FFFFFF'),
              }}
            >
              <span className="text-[10px] font-medium opacity-75">D</span>
              <span className="font-mono text-[10px] font-semibold tabular-nums">{darkHex}</span>
            </div>
          </div>
        ) : (
          <div
            className="relative aspect-square w-full border-b border-black/5 flex flex-col justify-end p-2.5 group"
            style={{ backgroundColor: activeHex, color: overlayInk }}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                copyValue(copyId, activeHex);
              }}
              className="self-start inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums cursor-pointer hover:underline"
              style={{ color: overlayInk }}
            >
              <span>{copiedKey === copyId ? 'Copied' : activeHex}</span>
              {copiedKey === copyId ? (
                <Check className="w-3 h-3" />
              ) : (
                <Copy className="w-3 h-3 opacity-0 group-hover:opacity-80 transition-opacity" />
              )}
            </button>
          </div>
        )}

        <div className="px-2.5 py-2 space-y-0.5">
          <div className="text-xs font-semibold text-[#141413] truncate">{sw.label}</div>
          <div className="text-[11px] text-[#787771] truncate">{sw.roleHint}</div>
        </div>
      </div>
    );
  };

  const renderAccordionSection = ({
    id,
    number,
    title,
    countLabel,
    previewColors,
    previewGradient,
    children,
  }: {
    id: string;
    number: string;
    title: string;
    countLabel: string;
    previewColors?: string[];
    previewGradient?: string;
    children: React.ReactNode;
  }) => {
    const isOpen = openSections.has(id);
    return (
      <section
        key={id}
        aria-labelledby={`sec-${id}`}
        className="rounded-2xl border border-[#E6E5E0] bg-white overflow-hidden transition-colors"
      >
        <h2 id={`sec-${id}`} className="m-0">
          <button
            type="button"
            onClick={() => toggleSection(id)}
            aria-expanded={isOpen}
            aria-controls={`panel-${id}`}
            className={`w-full px-5 py-4 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer ${
              isOpen ? 'bg-white' : 'bg-white hover:bg-[#FAF9F6]'
            }`}
          >
            <div className="flex items-baseline gap-2.5 min-w-0">
              <span className="font-mono text-xs text-[#8E8C84] shrink-0">{number}</span>
              <span className="text-sm font-bold text-[#141413] truncate">{title}</span>
              <span className="text-xs font-mono text-[#787771] tabular-nums shrink-0">
                {countLabel}
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {previewGradient ? (
                <span
                  className="hidden sm:inline-block h-4 w-20 rounded-[4px] border border-black/10"
                  style={{ background: previewGradient }}
                  aria-hidden="true"
                />
              ) : previewColors && previewColors.length > 0 ? (
                <span
                  className="hidden sm:inline-flex items-center rounded-[4px] overflow-hidden border border-black/10"
                  aria-hidden="true"
                >
                  {previewColors.map((hex, idx) => (
                    <span
                      key={`${id}-chip-${idx}`}
                      className="h-4 w-4"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </span>
              ) : null}

              <ChevronDown
                className={`w-4 h-4 text-[#6F6E69] transition-transform duration-200 ${
                  isOpen ? 'rotate-180 text-[#141413]' : ''
                }`}
              />
            </div>
          </button>
        </h2>

        {isOpen && (
          <div id={`panel-${id}`} className="px-5 pb-5 pt-4 border-t border-[#ECEBE6]">
            {children}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-6">
      {/* Compact Gallery Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6E5E0]">
        <div className="flex items-center gap-2">
          <h1 className="font-studio-display text-lg font-bold tracking-tight text-[#141413]">
            Color Architecture
          </h1>
          <span className="text-xs text-[#787771] tabular-nums">
            · {ALL_SWATCHES.length} semantic tokens · {openSections.size}/{ALL_ACCORDION_IDS.length} open
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onChangeNeutralTemperature && (
            <div
              role="group"
              aria-label="Neutral surface temperature"
              className="inline-flex items-center p-0.5 bg-[#EFEEE9] rounded-lg"
            >
              {(
                [
                  { id: 'auto', label: 'Auto Neutral' },
                  { id: 'warm', label: 'Warm' },
                  { id: 'cool', label: 'Cool' },
                  { id: 'neutral', label: 'Pure' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeNeutralTemperature(opt.id)}
                  aria-pressed={activeNeutralTemp === opt.id}
                  className={`px-2 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    activeNeutralTemp === opt.id
                      ? 'bg-white text-[#141413] shadow-2xs font-semibold'
                      : 'text-[#5C5B55] hover:text-[#141413]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <div
            role="group"
            aria-label="Accordion controls"
            className="inline-flex items-center gap-1"
          >
            <button
              type="button"
              onClick={collapseAllSections}
              disabled={openSections.size === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F5F4F0] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <ChevronsDownUp className="w-3.5 h-3.5" />
              <span>Collapse All</span>
            </button>
            <button
              type="button"
              onClick={expandAllSections}
              disabled={openSections.size === ALL_ACCORDION_IDS.length}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F5F4F0] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
              <span>Expand All</span>
            </button>
          </div>

          <div
            role="group"
            aria-label="Swatch layout"
            className="inline-flex items-center p-0.5 bg-[#EFEEE9] rounded-lg"
          >
            <button
              type="button"
              onClick={() => setCompareDual(false)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                !compareDual ? 'bg-white text-[#141413] shadow-2xs font-semibold' : 'text-[#5C5B55]'
              }`}
            >
              <Layers className="w-3 h-3" />
              <span>Single ({previewMode === 'light' ? 'Light' : 'Dark'})</span>
            </button>
            <button
              type="button"
              onClick={() => setCompareDual(true)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                compareDual ? 'bg-white text-[#141413] shadow-2xs font-semibold' : 'text-[#5C5B55]'
              }`}
            >
              <Columns2 className="w-3 h-3" />
              <span>Dual Compare</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowAllReasoning((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showAllReasoning
                ? 'border-[#141413] bg-[#141413] text-white'
                : 'border-[#DCDAD3] bg-white text-[#141413] hover:bg-[#F5F4F0]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{showAllReasoning ? 'Hide Full Rationale' : 'Full Rationale'}</span>
          </button>
        </div>
      </div>

      {/* Master-Detail Workbench: Accordion Gallery (Left) + Sticky Token Inspector (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_350px] gap-8 items-start">
        {/* LEFT GALLERY ACCORDION STACK */}
        <div className="space-y-3.5 min-w-0">
          {COLOR_SECTIONS.map((sec) =>
            renderAccordionSection({
              id: sec.id,
              number: sec.number,
              title: sec.title,
              countLabel: `${sec.swatches.length}`,
              previewColors:
                sec.id === 'brand'
                  ? [
                      activePalette.primary,
                      activePalette.primarySubtle,
                      activePalette.secondary,
                      activePalette.accent,
                    ]
                  : sec.swatches.slice(0, 5).map((sw) => activePalette[sw.key]),
              children: (
                <div
                  className={`grid gap-3 ${
                    sec.swatches.length % 4 === 0
                      ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4'
                      : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'
                  }`}
                >
                  {sec.swatches.map(renderSquareSwatch)}
                </div>
              ),
            }),
          )}

          {/* Section 05: Semantic Feedback States */}
          {renderAccordionSection({
            id: 'semantic',
            number: '05',
            title: 'Semantic Feedback States',
            countLabel: '20',
            previewColors: [
              activePalette.error,
              activePalette.warning,
              activePalette.success,
              activePalette.info,
            ],
            children: (
              <div className="space-y-4">
                {SEMANTIC_SUBGROUPS.map((sub) => (
                  <div key={sub.title} className="space-y-2">
                    <div className="text-xs font-semibold text-[#5C5B55]">{sub.title}</div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                      {sub.swatches.map(renderSquareSwatch)}
                    </div>
                  </div>
                ))}
              </div>
            ),
          })}

          {/* Section 06: 50-950 OKLCH Tonal Ramps */}
          {renderAccordionSection({
            id: 'scales',
            number: '06',
            title: '50–950 OKLCH Tonal Ramps',
            countLabel: '44 stops',
            previewColors: [
              system.scales.primary[200],
              system.scales.primary[500],
              system.scales.secondary[500],
              system.scales.accent[500],
              system.scales.neutral[700],
            ],
            children: (
              <div className="space-y-5">
                {(['primary', 'secondary', 'accent', 'neutral'] as const).map((scaleName) => {
                  const ramp = system.scales[scaleName];
                  return (
                    <div key={scaleName} className="space-y-2">
                      <div className="text-xs font-semibold text-[#141413] capitalize">
                        {scaleName}
                      </div>
                      <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-11 gap-1.5">
                        {Object.entries(ramp).map(([step, hex]) => {
                          const id = `scale-${scaleName}-${step}`;
                          const ink = pickReadableOnColor(hex, '#141413', '#FFFFFF');
                          return (
                            <button
                              key={step}
                              type="button"
                              onClick={() => copyValue(id, hex)}
                              className="group text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141413] rounded-md"
                            >
                              <div
                                className="aspect-square w-full rounded-md border border-black/10 p-1.5 flex items-end transition-transform group-hover:scale-[1.04]"
                                style={{ backgroundColor: hex, color: ink }}
                              >
                                <span className="text-[10px] font-semibold tabular-nums">
                                  {step}
                                </span>
                              </div>
                              <div className="mt-1 text-[10px] font-mono text-[#6F6E69] tabular-nums text-center">
                                {copiedKey === id ? 'Copied' : hex}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ),
          })}

          {/* Section 07: Perceptual OKLCH Gradient Suite (8 Presets) & Elevation Shadows */}
          {renderAccordionSection({
            id: 'utilities',
            number: '07',
            title: `Perceptual OKLCH Gradients & Shadows (${previewMode === 'light' ? 'Light' : 'Dark'})`,
            countLabel: `${gradientPresets.length} + 5`,
            previewGradient:
              gradientPresets.find((g) => g.id === activeBrandGradientId)?.css ??
              gradientPresets[0]?.css,
            children: (
              <div className="space-y-4">
                <p className="text-xs text-[#787771]">
                  Decoupled OKLCH interpolation (zero sRGB mud) · Brand Fill (<span className="font-mono text-[#141413]">--gradient-brand</span>: <span className="font-mono">{activeBrandGradientId}</span>) and Hero Canvas (<span className="font-mono text-[#141413]">--gradient-hero</span>: <span className="font-mono">{activeHeroGradientId}</span>) stay independent.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {gradientPresets.map((preset) => {
                    const isHeroSlot = isHeroGradientPreset(preset.id);
                    const isActiveBrand = preset.id === activeBrandGradientId;
                    const isActiveHero = preset.id === activeHeroGradientId;
                    const isActive = isHeroSlot ? isActiveHero : isActiveBrand;
                    const copyId = `grad-${previewMode}-${preset.id}`;
                    return (
                      <div
                        key={preset.id}
                        className={`rounded-xl border bg-white overflow-hidden flex flex-col transition-all ${
                          isActive
                            ? 'border-[#141413] ring-1 ring-[#141413]'
                            : 'border-[#E6E5E0] hover:border-[#BDBAB0]'
                        }`}
                      >
                        <div
                          className="h-28 p-3.5 flex flex-col justify-between border-b border-black/5"
                          style={{
                            background: preset.css,
                            color: preset.recommendedText,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold tracking-tight">{preset.name}</span>
                            <span className="text-[10px] font-mono uppercase tracking-wider opacity-85">
                              {preset.category.toLowerCase() === (isHeroSlot ? 'hero' : 'brand')
                                ? `${preset.category} Fill`
                                : `${preset.category} · ${isHeroSlot ? 'Hero' : 'Brand'}`}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] opacity-85">
                              .bg-gradient-{preset.id}
                            </span>
                            <span className="inline-flex items-center gap-1" aria-hidden="true">
                              {preset.stops.slice(0, 5).map((stopHex, idx) => (
                                <span
                                  key={`${preset.id}-stop-${idx}`}
                                  className="h-3 w-3 rounded-[3px] border border-black/15"
                                  style={{ backgroundColor: stopHex }}
                                  title={stopHex}
                                />
                              ))}
                            </span>
                          </div>
                        </div>

                        <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                          <p
                            className="text-[11px] text-[#5C5B55] leading-snug truncate"
                            title={preset.usage}
                          >
                            {preset.usage}
                          </p>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {onSelectGradientPreset && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectGradientPreset(preset.id, isHeroSlot ? 'hero' : 'brand')
                                }
                                aria-pressed={isActive}
                                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                  isActive
                                    ? 'bg-[#141413] text-white'
                                    : 'border border-[#DCDAD3] bg-white text-[#141413] hover:bg-[#F5F4F0]'
                                }`}
                              >
                                {isActive
                                  ? isHeroSlot
                                    ? 'Active Hero'
                                    : 'Active Brand'
                                  : isHeroSlot
                                    ? 'Set Hero'
                                    : 'Set Brand'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => copyValue(copyId, preset.css)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-medium text-[#5C5B55] hover:text-[#141413] hover:bg-[#F5F4F0] transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {copiedKey === copyId ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-700" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>CSS</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div
                  className="rounded-xl border border-[#E6E5E0] p-4 transition-colors"
                  style={{ backgroundColor: activePalette.bgCanvas }}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {[
                      { cls: '.shadow-surface-sm', val: s.surfaceSm, label: 'Card' },
                      { cls: '.shadow-surface-md', val: s.surfaceMd, label: 'Popover' },
                      { cls: '.shadow-surface-lg', val: s.surfaceLg, label: 'Modal' },
                      { cls: '.shadow-brand-glow', val: s.brandGlow, label: 'CTA Glow' },
                      { cls: '.shadow-focus-ring', val: s.focusRing, label: 'Focus' },
                    ].map((sh) => (
                      <button
                        key={sh.cls}
                        type="button"
                        onClick={() => copyValue(sh.cls, sh.val)}
                        className="rounded-xl p-3 text-left flex flex-col justify-between gap-2.5 cursor-pointer"
                        style={{
                          backgroundColor: activePalette.bgSurface,
                          border: `1px solid ${activePalette.borderSubtle}`,
                          boxShadow: sh.val,
                          color: activePalette.textPrimary,
                        }}
                      >
                        <div>
                          <div className="text-xs font-semibold">{sh.label}</div>
                          <div
                            className="mt-0.5 text-[10px] font-mono"
                            style={{ color: activePalette.textMuted }}
                          >
                            {sh.cls}
                          </div>
                        </div>
                        <span
                          className="text-[11px] font-medium"
                          style={{ color: activePalette.primaryText }}
                        >
                          {copiedKey === sh.cls ? 'Copied' : 'Copy shadow'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ),
          })}

          {/* Section 08: Data-Viz CVD-Safe Series (8) & Core Foundation Tokens */}
          {renderAccordionSection({
            id: 'dataviz',
            number: '08',
            title: `Data-Viz Series & Core Foundations (${previewMode === 'light' ? 'Light' : 'Dark'})`,
            countLabel: '8 series + layout',
            previewColors: activeViz.categorical.slice(0, 5),
            children: (
              <div className="space-y-6">
                {/* 8-Series Categorical */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#141413]">
                      8-Series Categorical Palette (CVD-Distinguishable)
                    </span>
                    <span className="font-mono text-[10px] text-[#787771]">--viz-1 .. --viz-8</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                    {activeViz.categorical.map((hex, idx) => {
                      const copyId = `viz-${previewMode}-${idx + 1}`;
                      const ink = pickReadableOnColor(hex, '#141413', '#FFFFFF');
                      return (
                        <button
                          key={copyId}
                          type="button"
                          onClick={() => copyValue(copyId, hex)}
                          className="group text-left cursor-pointer rounded-lg border border-[#E6E5E0] bg-white overflow-hidden"
                        >
                          <div
                            className="aspect-square w-full p-2 flex flex-col justify-between"
                            style={{ backgroundColor: hex, color: ink }}
                          >
                            <span className="font-mono text-[10px] font-semibold opacity-85">
                              0{idx + 1}
                            </span>
                            <span className="font-mono text-[10px] font-bold tabular-nums">
                              {copiedKey === copyId ? 'Copied' : hex}
                            </span>
                          </div>
                          <div className="px-2 py-1 text-[10px] font-mono text-[#6F6E69] truncate">
                            viz-{idx + 1}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Sequential & Diverging Strips */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#141413]">
                      Sequential Scale (5 stops)
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {activeViz.sequential.map((hex, i) => (
                        <button
                          key={`seq-${i}`}
                          type="button"
                          onClick={() => copyValue(`seq-${previewMode}-${i}`, hex)}
                          className="text-left cursor-pointer"
                        >
                          <div
                            className="h-9 rounded-md border border-black/10"
                            style={{ backgroundColor: hex }}
                          />
                          <div className="mt-1 font-mono text-[10px] text-[#6F6E69] text-center">
                            {copiedKey === `seq-${previewMode}-${i}` ? 'Copied' : hex}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#141413]">
                      Diverging Scale (5 stops)
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {activeViz.diverging.map((hex, i) => (
                        <button
                          key={`div-${i}`}
                          type="button"
                          onClick={() => copyValue(`div-${previewMode}-${i}`, hex)}
                          className="text-left cursor-pointer"
                        >
                          <div
                            className="h-9 rounded-md border border-black/10"
                            style={{ backgroundColor: hex }}
                          />
                          <div className="mt-1 font-mono text-[10px] text-[#6F6E69] text-center">
                            {copiedKey === `div-${previewMode}-${i}` ? 'Copied' : hex}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Radix / Material 3 Alpha & Translucent Overlay Scales */}
                {(() => {
                  const alphaBundle = (
                    system.alphaScales ?? buildAlphaScales(system.light, system.dark)
                  )[previewMode];
                  const steps = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10', 'a11', 'a12'] as const;
                  const backdropBg = system[previewMode].bgCanvas;
                  return (
                    <div className="pt-4 border-t border-[#ECEBE6] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-[#141413]">
                          Translucent Alpha &amp; Overlay Tokens ({previewMode === 'light' ? 'Light' : 'Dark'})
                        </div>
                        <span className="font-mono text-[10px] text-[#787771]">
                          --scale-primary-a1..a12 · --scale-neutral-a1..a12 · --glass-surface
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-medium text-[#5C5B55]">Primary Alpha (a1–a12)</div>
                          <div
                            className="grid grid-cols-12 gap-1 p-1.5 rounded-lg border border-[#ECEBE6]"
                            style={{ backgroundColor: backdropBg }}
                          >
                            {steps.map((step) => (
                              <button
                                key={`pa-${step}`}
                                type="button"
                                onClick={() =>
                                  copyValue(`pa-${previewMode}-${step}`, alphaBundle.primaryAlpha[step])
                                }
                                title={`--scale-primary-${step}: ${alphaBundle.primaryAlpha[step]}`}
                                className="h-7 rounded-[4px] border border-black/10 cursor-pointer"
                                style={{ backgroundColor: alphaBundle.primaryAlpha[step] }}
                              />
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="text-[11px] font-medium text-[#5C5B55]">Neutral Alpha (a1–a12)</div>
                          <div
                            className="grid grid-cols-12 gap-1 p-1.5 rounded-lg border border-[#ECEBE6]"
                            style={{ backgroundColor: backdropBg }}
                          >
                            {steps.map((step) => (
                              <button
                                key={`na-${step}`}
                                type="button"
                                onClick={() =>
                                  copyValue(`na-${previewMode}-${step}`, alphaBundle.neutralAlpha[step])
                                }
                                title={`--scale-neutral-${step}: ${alphaBundle.neutralAlpha[step]}`}
                                className="h-7 rounded-[4px] border border-black/10 cursor-pointer"
                                style={{ backgroundColor: alphaBundle.neutralAlpha[step] }}
                              />
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[10px] font-mono">
                        {(
                          [
                            ['surfaceOverlay', alphaBundle.surfaceOverlay],
                            ['glassSurface', alphaBundle.glassSurface],
                            ['borderAlpha', alphaBundle.borderAlpha],
                            ['stateHoverAlpha', alphaBundle.stateHoverAlpha],
                            ['statePressedAlpha', alphaBundle.statePressedAlpha],
                          ] as const
                        ).map(([label, value]) => (
                          <button
                            key={label}
                            type="button"
                            onClick={() => copyValue(`ov-${previewMode}-${label}`, value)}
                            className="rounded-lg border border-[#ECEBE6] bg-[#FAF9F6] p-2 text-left hover:border-[#141413]/40 cursor-pointer"
                          >
                            <div
                              className="h-6 rounded border border-black/10 mb-1.5"
                              style={{ backgroundColor: backdropBg }}
                            >
                              <div className="w-full h-full rounded" style={{ backgroundColor: value }} />
                            </div>
                            <div className="font-semibold text-[#141413] truncate">{label}</div>
                            <div className="text-[#787771] truncate">
                              {copiedKey === `ov-${previewMode}-${label}` ? 'Copied' : value}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Core Foundation Tokens (Radii, Spacing, Motion, Z-Index) */}
                <div className="pt-4 border-t border-[#ECEBE6] grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="rounded-xl border border-[#ECEBE6] bg-[#FAF9F6] p-3.5 space-y-2">
                    <div className="font-semibold text-[#141413]">Border Radii ({system.mood})</div>
                    <div className="grid grid-cols-3 gap-2 font-mono text-[10px] text-[#5C5B55]">
                      {(['none', 'sm', 'md', 'lg', 'xl', 'full'] as const).map((k) => (
                        <div key={k} className="flex items-center gap-1.5">
                          <span
                            className="h-4 w-4 border border-[#141413]/40 bg-white shrink-0"
                            style={{ borderRadius: foundation.radii[k] }}
                          />
                          <span>
                            {k}: {foundation.radii[k]}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#ECEBE6] bg-[#FAF9F6] p-3.5 space-y-2">
                    <div className="font-semibold text-[#141413]">Spacing &amp; Breakpoints</div>
                    <div className="font-mono text-[10px] text-[#5C5B55] space-y-1">
                      <div>
                        Base 4px · 1={foundation.spacing['1']} · 4={foundation.spacing['4']} · 8={foundation.spacing['8']} · 16={foundation.spacing['16']}
                      </div>
                      <div>
                        sm {foundation.breakpoints.sm} · md {foundation.breakpoints.md} · lg {foundation.breakpoints.lg} · xl {foundation.breakpoints.xl}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#ECEBE6] bg-[#FAF9F6] p-3.5 space-y-2">
                    <div className="font-semibold text-[#141413]">Motion &amp; Z-Index</div>
                    <div className="font-mono text-[10px] text-[#5C5B55] space-y-1">
                      <div>
                        fast {foundation.motion.durationFast} · normal {foundation.motion.durationNormal} · slow {foundation.motion.durationSlow}
                      </div>
                      <div>
                        sticky {foundation.zIndex.sticky} · modal {foundation.zIndex.modal} · toast {foundation.zIndex.toast}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ),
          })}

          {/* Optional Expanded Complete Rationale Reference */}
          {showAllReasoning && (
            <section className="space-y-3 pt-4 border-t border-[#E6E5E0]">
              <h2 className="text-sm font-bold text-[#141413]">Complete Per-Color Design Rationale</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {system.reasoning.map((item) => (
                  <article
                    key={`${item.role}-${item.tokenKey}`}
                    className="rounded-xl border border-[#E6E5E0] bg-white p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-bold text-[#141413]">{item.role}</h3>
                        <span className="font-mono text-[10px] text-[#787771]">
                          {formatCssVarName(item.tokenKey)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                        <span
                          className="h-4 w-4 rounded-[3px] border border-black/15"
                          style={{ backgroundColor: system.light[item.tokenKey] }}
                        />
                        <span
                          className="h-4 w-4 rounded-[3px] border border-black/15"
                          style={{ backgroundColor: system.dark[item.tokenKey] }}
                        />
                      </div>
                    </div>
                    <p className="text-xs text-[#42423E] leading-relaxed">{item.summary}</p>
                    <div className="text-[11px] text-[#6F6E69] leading-relaxed pt-2 border-t border-[#F0EFEA]">
                      <strong className="text-[#141413]">Rule:</strong> {item.uxGuidance}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* RIGHT STICKY INSPECTOR: Live Dual-Mode Editor & Deep Per-Color Reasoning */}
        <aside
          aria-label="Token inspector"
          className="rounded-2xl border border-[#E6E5E0] bg-white overflow-hidden xl:sticky xl:top-[76px]"
        >
          {/* Dual Light / Dark Architectural Specimen Header */}
          <div className="grid grid-cols-2 h-32 border-b border-[#ECEBE6]">
            {(['light', 'dark'] as const).map((mode) => {
              const hex = system[mode][selectedSwatch.key];
              const ink = pickReadableOnColor(hex, '#141413', '#FFFFFF');
              return (
                <label
                  key={mode}
                  className={`relative p-3.5 flex flex-col justify-between cursor-pointer ${
                    mode === 'dark' ? 'border-l border-black/10' : ''
                  }`}
                  style={{ backgroundColor: hex, color: ink }}
                >
                  <input
                    type="color"
                    value={normalizeHex(hex)}
                    onChange={(e) => onUpdateTokenColor(mode, selectedSwatch.key, e.target.value)}
                    aria-label={`Edit ${mode} ${selectedSwatch.label}`}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                  <span className="text-[10px] font-semibold uppercase tracking-wider opacity-80">
                    {mode} · Edit
                  </span>
                  <span className="font-mono text-xs font-bold tabular-nums">{hex}</span>
                </label>
              );
            })}
          </div>

          <div className="p-5 space-y-5">
            {/* Token Identity & CSS Var */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#141413]">{selectedSwatch.label}</h2>
                <button
                  type="button"
                  onClick={() =>
                    copyValue(`var-${selectedSwatch.key}`, `var(${formatCssVarName(selectedSwatch.key)})`)
                  }
                  className="text-[11px] font-mono text-[#5C5B55] hover:text-[#141413] cursor-pointer"
                >
                  {copiedKey === `var-${selectedSwatch.key}` ? 'Copied var' : 'Copy var()'}
                </button>
              </div>
              <div className="font-mono text-xs text-[#6F6E69]">
                {formatCssVarName(selectedSwatch.key)}
              </div>
            </div>

            {/* OKLCH & Contrast Telemetry */}
            <div className="rounded-xl bg-[#FAF9F6] border border-[#ECEBE6] p-3 space-y-2 text-[11px] font-mono tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#787771]">Light OKLCH</span>
                <span className="text-[#141413]">{formatOklchString(system.light[selectedSwatch.key])}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#787771]">Dark OKLCH</span>
                <span className="text-[#141413]">{formatOklchString(system.dark[selectedSwatch.key])}</span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#ECEBE6]">
                <span className="text-[#787771]">vs Surface (L / D)</span>
                <span className="text-[#141413] font-semibold">
                  {getContrastRatio(system.light[selectedSwatch.key], system.light.bgSurface).toFixed(1)}:1 ·{' '}
                  {getContrastRatio(system.dark[selectedSwatch.key], system.dark.bgSurface).toFixed(1)}:1
                </span>
              </div>
            </div>

            {/* Perceptual Reasoning for Selected Token */}
            {selectedReasoning && (
              <div className="space-y-3 text-xs leading-relaxed">
                <div className="space-y-1">
                  <div className="font-semibold text-[#141413]">Why this color</div>
                  <p className="text-[#42423E]">{selectedReasoning.summary}</p>
                </div>
                <div className="grid grid-cols-1 gap-2.5 pt-2.5 border-t border-[#ECEBE6]">
                  <div>
                    <div className="font-semibold text-[#141413]">Light Mode</div>
                    <p className="text-[#5C5B55] mt-0.5">{selectedReasoning.lightModeLogic}</p>
                  </div>
                  <div>
                    <div className="font-semibold text-[#141413]">Dark Mode</div>
                    <p className="text-[#5C5B55] mt-0.5">{selectedReasoning.darkModeLogic}</p>
                  </div>
                  <div>
                    <div className="font-semibold text-[#141413]">UI/UX Guidance</div>
                    <p className="text-[#5C5B55] mt-0.5">{selectedReasoning.uxGuidance}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
