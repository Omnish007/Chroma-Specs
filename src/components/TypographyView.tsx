import React, { useEffect, useState } from 'react';
import type {
  DesignSystemSpec,
  FontFallbackCategory,
  PreviewThemeMode,
  TypographySystem,
} from '../types/designSystem';
import { CURATED_FONT_PAIRINGS, SCALE_RATIO_OPTIONS } from '../data/presets';
import { buildFontStackCss, computeTypeScale } from '../utils/colorEngine';
import { sanitizeScriptFallbacks } from '../utils/fontLoader';

interface TypographyViewProps {
  system: DesignSystemSpec;
  previewMode: PreviewThemeMode;
  onChangePreviewMode: (mode: PreviewThemeMode) => void;
  onUpdateTypography: (next: TypographySystem) => void;
}

const DISPLAY_FONTS = [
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
  'Manrope',
  'DM Sans',
  'DM Serif Display',
  'Cormorant Garamond',
  'Archivo',
  'Barlow Condensed',
  'Newsreader',
  'Urbanist',
  'Poppins',
  'Montserrat',
  'Raleway',
];

const BODY_FONTS = [
  'DM Sans',
  'Work Sans',
  'Plus Jakarta Sans',
  'Public Sans',
  'Manrope',
  'Inter',
  'IBM Plex Sans',
  'Source Sans 3',
  'Source Serif 4',
  'Lora',
  'Outfit',
  'Figtree',
  'Nunito Sans',
  'Rubik',
  'Karla',
  'Open Sans',
  'Lato',
];

const MONO_FONTS = [
  'JetBrains Mono',
  'Fira Code',
  'IBM Plex Mono',
  'Space Mono',
  'Source Code Pro',
  'Inconsolata',
  'Roboto Mono',
  'Azeret Mono',
];

export const TypographyView: React.FC<TypographyViewProps> = ({
  system,
  previewMode,
  onUpdateTypography,
}) => {
  const [specimenText, setSpecimenText] = useState(
    'Design systems turn visual decisions into calm, repeatable craft.',
  );
  const externalScriptFallbacksStr = (system.typography.scriptFallbacks ?? []).join(', ');
  const [scriptFallbacksInput, setScriptFallbacksInput] = useState(externalScriptFallbacksStr);
  const [editingScriptFallbacks, setEditingScriptFallbacks] = useState(false);

  useEffect(() => {
    if (!editingScriptFallbacks) {
      setScriptFallbacksInput(externalScriptFallbacksStr);
    }
  }, [externalScriptFallbacksStr, editingScriptFallbacks, system.id]);

  const typeSteps = computeTypeScale(system.typography);
  const p = system[previewMode];

  const getFontFamily = (role: 'display' | 'body' | 'mono') => {
    if (role === 'display') {
      return buildFontStackCss(
        system.typography.displayFont,
        'display',
        system.typography.displayFallback,
        system.typography.scriptFallbacks,
      );
    }
    if (role === 'mono') {
      return buildFontStackCss(system.typography.monoFont, 'mono');
    }
    return buildFontStackCss(
      system.typography.bodyFont,
      'body',
      system.typography.bodyFallback,
      system.typography.scriptFallbacks,
    );
  };

  return (
    <div className="space-y-6">
      {/* Slim Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-[#E6E5E0]">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="font-studio-display text-lg font-bold tracking-tight text-[#141413]">
            Typography &amp; Type Scale
          </h1>
          <span className="text-xs text-[#787771] tabular-nums">
            · {system.typography.displayFont} + {system.typography.bodyFont} · {system.typography.scaleName}
          </span>
        </div>
        <div className="w-full sm:w-80">
          <input
            type="text"
            value={specimenText}
            onChange={(e) => setSpecimenText(e.target.value)}
            aria-label="Live specimen preview phrase"
            placeholder="Type custom specimen text..."
            className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
          />
        </div>
      </div>

      {/* Type Foundry Split: Compact Controls Rail + Live Specimen Sheet */}
      <div className="grid grid-cols-1 xl:grid-cols-[360px_minmax(0,1fr)] gap-6 items-start">
        {/* LEFT CONTROL RAIL */}
        <aside className="rounded-2xl border border-[#E6E5E0] bg-white p-5 space-y-5 xl:sticky xl:top-[76px]">
          <div className="space-y-2.5">
            <h2 className="text-xs font-semibold text-[#141413]">Curated Pairings</h2>
            <div className="grid grid-cols-1 gap-2">
              {CURATED_FONT_PAIRINGS.map((pair) => {
                const active =
                  system.typography.displayFont === pair.displayFont &&
                  system.typography.bodyFont === pair.bodyFont;
                return (
                  <button
                    key={pair.id}
                    type="button"
                    onClick={() =>
                      onUpdateTypography({
                        ...system.typography,
                        displayFont: pair.displayFont,
                        bodyFont: pair.bodyFont,
                        monoFont: pair.monoFont,
                        pairingReasoning: pair.reasoning,
                      })
                    }
                    className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#141413] bg-[#FAF9F6]'
                        : 'border-[#ECEBE6] bg-white hover:border-[#BDBAB0]'
                    }`}
                  >
                    <div
                      className="text-sm font-bold text-[#141413]"
                      style={{ fontFamily: buildFontStackCss(pair.displayFont, 'display') }}
                    >
                      {pair.label}
                    </div>
                    <div className="text-[11px] text-[#787771] mt-0.5">{pair.character}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-[#ECEBE6]">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="display-font-input" className="block text-[11px] font-medium text-[#5C5B55]">
                  Display (any Google Font)
                </label>
              </div>
              <input
                id="display-font-input"
                type="text"
                list="studio-display-font-list"
                value={system.typography.displayFont}
                onChange={(e) =>
                  onUpdateTypography({ ...system.typography, displayFont: e.target.value })
                }
                placeholder="Type any Google Font, e.g. Instrument Serif"
                className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
              />
              <datalist id="studio-display-font-list">
                {DISPLAY_FONTS.map((font) => (
                  <option key={font} value={font} />
                ))}
              </datalist>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="body-font-input" className="block text-[11px] font-medium text-[#5C5B55] mb-1">
                  Body
                </label>
                <input
                  id="body-font-input"
                  type="text"
                  list="studio-body-font-list"
                  value={system.typography.bodyFont}
                  onChange={(e) =>
                    onUpdateTypography({ ...system.typography, bodyFont: e.target.value })
                  }
                  placeholder="e.g. Work Sans"
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
                />
                <datalist id="studio-body-font-list">
                  {BODY_FONTS.map((font) => (
                    <option key={font} value={font} />
                  ))}
                </datalist>
              </div>

              <div>
                <label htmlFor="mono-font-input" className="block text-[11px] font-medium text-[#5C5B55] mb-1">
                  Mono
                </label>
                <input
                  id="mono-font-input"
                  type="text"
                  list="studio-mono-font-list"
                  value={system.typography.monoFont}
                  onChange={(e) =>
                    onUpdateTypography({ ...system.typography, monoFont: e.target.value })
                  }
                  placeholder="e.g. Fira Code"
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
                />
                <datalist id="studio-mono-font-list">
                  {MONO_FONTS.map((font) => (
                    <option key={font} value={font} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label htmlFor="scale-ratio-select" className="block text-[11px] font-medium text-[#5C5B55] mb-1">
                  Scale ratio
                </label>
                <select
                  id="scale-ratio-select"
                  value={
                    SCALE_RATIO_OPTIONS.some((o) => o.value === system.typography.scaleRatio)
                      ? system.typography.scaleRatio
                      : 'custom'
                  }
                  onChange={(e) => {
                    if (e.target.value === 'custom') return;
                    const ratio = Number(e.target.value);
                    const found = SCALE_RATIO_OPTIONS.find((o) => o.value === ratio);
                    onUpdateTypography({
                      ...system.typography,
                      scaleRatio: ratio,
                      scaleName: found ? found.label.split(' — ')[0] : `Custom (${ratio})`,
                    });
                  }}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
                >
                  {!SCALE_RATIO_OPTIONS.some((o) => o.value === system.typography.scaleRatio) && (
                    <option value="custom">Custom ({system.typography.scaleRatio.toFixed(3)})</option>
                  )}
                  {SCALE_RATIO_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label.split(' — ')[0]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="custom-scale-ratio" className="block text-[11px] font-medium text-[#5C5B55] mb-1">
                  Exact
                </label>
                <input
                  id="custom-scale-ratio"
                  type="number"
                  step="0.005"
                  min="1.1"
                  max="1.414"
                  value={system.typography.scaleRatio}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (!Number.isFinite(val) || val < 1.1 || val > 1.414) return;
                    const found = SCALE_RATIO_OPTIONS.find((o) => Math.abs(o.value - val) < 0.002);
                    onUpdateTypography({
                      ...system.typography,
                      scaleRatio: Number(val.toFixed(3)),
                      scaleName: found ? found.label.split(' — ')[0] : `Custom (${val.toFixed(3)})`,
                    });
                  }}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2 py-1.5 text-xs text-[#141413] tabular-nums focus:border-[#141413] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="base-size-select" className="block text-[11px] font-medium text-[#5C5B55] mb-1">
                Base size
              </label>
              <select
                id="base-size-select"
                value={system.typography.baseSizePx}
                onChange={(e) =>
                  onUpdateTypography({ ...system.typography, baseSizePx: Number(e.target.value) })
                }
                className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none tabular-nums"
              >
                {[14, 15, 16, 17, 18].map((px) => (
                  <option key={px} value={px}>
                    {px}px
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#F0EFEA]">
              <div>
                <label htmlFor="display-fallback-select" className="block text-[11px] font-medium text-[#5C5B55] mb-1">
                  Display fallback
                </label>
                <select
                  id="display-fallback-select"
                  value={system.typography.displayFallback ?? 'auto'}
                  onChange={(e) =>
                    onUpdateTypography({
                      ...system.typography,
                      displayFallback: e.target.value as FontFallbackCategory,
                    })
                  }
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
                >
                  <option value="auto">Auto-detect</option>
                  <option value="serif">Serif (Georgia)</option>
                  <option value="sans-serif">Sans-serif</option>
                </select>
              </div>
              <div>
                <label htmlFor="body-fallback-select" className="block text-[11px] font-medium text-[#5C5B55] mb-1">
                  Body fallback
                </label>
                <select
                  id="body-fallback-select"
                  value={system.typography.bodyFallback ?? 'auto'}
                  onChange={(e) =>
                    onUpdateTypography({
                      ...system.typography,
                      bodyFallback: e.target.value as FontFallbackCategory,
                    })
                  }
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
                >
                  <option value="auto">Auto-detect</option>
                  <option value="serif">Serif (Georgia)</option>
                  <option value="sans-serif">Sans-serif</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="script-fallbacks-input" className="block text-[11px] font-medium text-[#5C5B55] mb-1">
                Multilingual Script Fallbacks (comma-separated)
              </label>
              <input
                id="script-fallbacks-input"
                type="text"
                value={scriptFallbacksInput}
                onFocus={() => setEditingScriptFallbacks(true)}
                onChange={(e) => {
                  const nextRaw = e.target.value;
                  setScriptFallbacksInput(nextRaw);
                  const list = nextRaw
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  onUpdateTypography({
                    ...system.typography,
                    scriptFallbacks: sanitizeScriptFallbacks(list),
                  });
                }}
                onBlur={() => {
                  const sanitized = sanitizeScriptFallbacks(
                    scriptFallbacksInput
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  );
                  setScriptFallbacksInput(sanitized.join(', '));
                  setEditingScriptFallbacks(false);
                  onUpdateTypography({
                    ...system.typography,
                    scriptFallbacks: sanitized,
                  });
                }}
                placeholder="e.g. Noto Sans Gujarati, Noto Sans Devanagari"
                className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
              />
            </div>
          </div>

          {/* Concise Rationale */}
          <div className="pt-4 border-t border-[#ECEBE6] space-y-2 text-xs leading-relaxed">
            <div className="font-semibold text-[#141413]">Pairing rationale</div>
            <p className="text-[#5C5B55]">{system.typography.pairingReasoning}</p>
            <p className="text-[11px] text-[#787771]">{system.typography.mobileGuidance}</p>
          </div>
        </aside>

        {/* RIGHT: LIVE TYPE FOUNDRY SPECIMEN SHEET */}
        <section
          aria-label="Modular Type Scale Specimen"
          className="rounded-2xl overflow-hidden transition-colors"
          style={{
            backgroundColor: p.bgSurface,
            color: p.textPrimary,
            border: `1px solid ${p.borderDefault}`,
          }}
        >
          <div
            className="px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{
              backgroundColor: p.bgSubtle,
              borderBottom: `1px solid ${p.borderDefault}`,
              color: p.textSecondary,
            }}
          >
            <span className="font-semibold tabular-nums">
              {system.typography.scaleName} · Base {system.typography.baseSizePx}px
            </span>
            <span className="font-mono text-[11px] tabular-nums" style={{ color: p.textMuted }}>
              {system.typography.displayFont} / {system.typography.bodyFont} / {system.typography.monoFont}
            </span>
          </div>

          <div>
            {typeSteps.map((step) => (
              <div
                key={step.token}
                className="px-6 py-5 grid grid-cols-1 md:grid-cols-[200px_minmax(0,1fr)] gap-4 items-baseline"
                style={{ borderBottom: `1px solid ${p.borderSubtle}` }}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold" style={{ color: p.primaryText }}>
                      text-{step.token}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums" style={{ color: p.textMuted }}>
                      {step.sizePx}px
                    </span>
                  </div>
                  <div className="font-mono text-[10px] tabular-nums" style={{ color: p.textMuted }}>
                    {step.sizeRem}rem · LH {step.lineHeight} · W{step.fontWeight}
                  </div>
                </div>

                <div
                  className="min-w-0 truncate"
                  style={{
                    fontFamily: getFontFamily(step.fontRole),
                    fontSize: `${step.sizeRem}rem`,
                    lineHeight: step.lineHeight,
                    letterSpacing: step.letterSpacing,
                    fontWeight: step.fontWeight,
                    color: step.token === 'caption' ? p.textMuted : p.textPrimary,
                  }}
                >
                  {step.fontRole === 'mono'
                    ? '$48,920.50 · #1E40AF · 12.42:1 (AAA)'
                    : specimenText}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
