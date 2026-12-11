import React, { useMemo, useState } from 'react';
import { Columns2, Eye, Monitor, SlidersHorizontal, Smartphone, X } from 'lucide-react';
import type {
  ContrastAuditSummary,
  CvdSimulationMode,
  DesignSystemQaReport,
  DesignSystemSpec,
  PreviewThemeMode,
} from '../types/designSystem';
import { buildFontStackCss, computeTypeScale } from '../utils/colorEngine';
import { sanitizeBrandSvg } from '../utils/tokenWorkflow';
import { PreviewDashboardSection } from './preview/PreviewDashboardSection';
import { PreviewMarketingSection } from './preview/PreviewMarketingSection';
import { PreviewFormsWorkflowSection } from './preview/PreviewFormsWorkflowSection';
import { PreviewFeedbackEditorialSection } from './preview/PreviewFeedbackEditorialSection';
import { PreviewMobileSuiteSection } from './preview/PreviewMobileSuiteSection';

interface LivePreviewCanvasProps {
  system: DesignSystemSpec;
  previewMode: PreviewThemeMode;
  audit: ContrastAuditSummary;
  qaReport: DesignSystemQaReport;
  onChangePreviewMode: (mode: PreviewThemeMode) => void;
  onRegenerateDynamicVariation: () => void;
  onJumpToAudit: () => void;
  onJumpToCode: () => void;
}

type ShowcaseSectionFilter =
  | 'all'
  | 'dashboard'
  | 'marketing'
  | 'forms-workflow'
  | 'feedback-editorial'
  | 'mobile';

type ViewportMode = 'desktop' | 'mobile' | 'split';

const CVD_FILTER_CSS: Record<CvdSimulationMode, string | undefined> = {
  none: undefined,
  deuteranopia: 'url(#studio-cvd-deuteranopia)',
  protanopia: 'url(#studio-cvd-protanopia)',
  tritanopia: 'url(#studio-cvd-tritanopia)',
  grayscale: 'grayscale(1)',
};

export const LivePreviewCanvas: React.FC<LivePreviewCanvasProps> = ({
  system,
  previewMode,
  qaReport,
  onJumpToCode,
}) => {
  const [sectionFilter, setSectionFilter] = useState<ShowcaseSectionFilter>('all');
  const [cvdMode, setCvdMode] = useState<CvdSimulationMode>('none');
  const [viewportMode, setViewportMode] = useState<ViewportMode>('desktop');
  const [showBrandInjector, setShowBrandInjector] = useState(false);
  const [customLogoSvg, setCustomLogoSvg] = useState('');
  const [customHeadline, setCustomHeadline] = useState('');
  const [customSubhead, setCustomSubhead] = useState('');

  const safeLogoSvg = useMemo(() => sanitizeBrandSvg(customLogoSvg), [customLogoSvg]);
  const hasBrandContext = Boolean(safeLogoSvg || customHeadline.trim() || customSubhead.trim());

  const typeSteps = computeTypeScale(system.typography);
  const stepSize = (token: string) =>
    `${typeSteps.find((t) => t.token === token)?.sizeRem ?? 1}rem`;

  const displayFontFamily = buildFontStackCss(
    system.typography.displayFont,
    'display',
    system.typography.displayFallback,
    system.typography.scriptFallbacks,
  );
  const bodyFontFamily = buildFontStackCss(
    system.typography.bodyFont,
    'body',
    system.typography.bodyFallback,
    system.typography.scriptFallbacks,
  );
  const monoFontFamily = buildFontStackCss(system.typography.monoFont, 'mono');

  const renderStage = (mode: PreviewThemeMode, compactLabel?: string) => {
    const p = system[mode];
    const g = system.gradients[mode];
    const s = system.shadows[mode];
    const sharedProps = {
      system,
      previewMode: mode,
      p,
      g,
      s,
      displayFontFamily,
      bodyFontFamily,
      monoFontFamily,
      stepSize,
      onJumpToCode,
      compact: viewportMode !== 'desktop',
    };

    return (
      <section
        key={mode}
        aria-label={compactLabel ? `${compactLabel} Live UI Preview` : 'Comprehensive Live UI Preview'}
        data-testid={compactLabel ? `live-preview-stage-${mode}` : 'live-preview-stage'}
        data-preview-mode={mode}
        data-cvd-mode={cvdMode}
        className={`rounded-2xl transition-colors duration-200 ${
          viewportMode === 'mobile'
            ? 'max-w-[390px] mx-auto p-3.5 space-y-6 shadow-md'
            : compactLabel
              ? 'p-4 space-y-6 min-w-0'
              : 'p-4 sm:p-7 space-y-8'
        }`}
        style={{
          background: g.hero,
          border: `1px solid ${p.borderDefault}`,
          color: p.textPrimary,
          fontFamily: bodyFontFamily,
          filter: CVD_FILTER_CSS[cvdMode],
        }}
      >
        {compactLabel && (
          <div
            className="flex items-center justify-between pb-3 text-[11px] font-semibold uppercase tracking-wider"
            style={{ borderBottom: `1px solid ${p.borderSubtle}`, color: p.textSecondary }}
          >
            <span>{compactLabel}</span>
            <span className="font-mono">{p.bgCanvas}</span>
          </div>
        )}

        {hasBrandContext && (
          <div
            className="rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4"
            style={{
              backgroundColor: p.bgSurface,
              border: `1px solid ${p.primaryBorder}`,
              boxShadow: s.surfaceSm,
            }}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              {safeLogoSvg && (
                <div
                  className="h-10 w-10 rounded-lg flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: p.primarySubtle,
                    color: p.primaryText,
                    border: `1px solid ${p.primaryBorder}`,
                  }}
                  // Strictly allowlist-sanitized SVG from sanitizeBrandSvg()
                  dangerouslySetInnerHTML={{ __html: safeLogoSvg }}
                />
              )}
              <div className="min-w-0">
                <div
                  className="font-bold tracking-tight truncate"
                  style={{
                    fontFamily: displayFontFamily,
                    fontSize: stepSize('h3'),
                    color: p.textPrimary,
                  }}
                >
                  {customHeadline.trim() || system.name}
                </div>
                {customSubhead.trim() && (
                  <p className="text-xs mt-0.5 line-clamp-2" style={{ color: p.textSecondary }}>
                    {customSubhead.trim()}
                  </p>
                )}
              </div>
            </div>
            <span
              className="rounded-md px-2.5 py-1 text-[11px] font-semibold shrink-0"
              style={{
                backgroundColor: p.primary,
                color: p.onPrimary,
              }}
            >
              Brand Context Active
            </span>
          </div>
        )}

        {(sectionFilter === 'all' || sectionFilter === 'dashboard') && (
          <PreviewDashboardSection {...sharedProps} />
        )}

        {(sectionFilter === 'all' || sectionFilter === 'marketing') && (
          <PreviewMarketingSection {...sharedProps} />
        )}

        {(sectionFilter === 'all' || sectionFilter === 'forms-workflow') && (
          <PreviewFormsWorkflowSection {...sharedProps} />
        )}

        {(sectionFilter === 'all' || sectionFilter === 'feedback-editorial') && (
          <PreviewFeedbackEditorialSection {...sharedProps} />
        )}

        {(sectionFilter === 'all' || sectionFilter === 'mobile') && (
          <PreviewMobileSuiteSection {...sharedProps} />
        )}
      </section>
    );
  };

  return (
    <div className="space-y-4">
      {/* Hidden SVG Color-Vision Deficiency Matrices for live perceptual filtering */}
      <svg aria-hidden="true" className="absolute w-0 h-0 overflow-hidden pointer-events-none">
        <defs>
          <filter id="studio-cvd-deuteranopia">
            <feColorMatrix
              type="matrix"
              values="0.625 0.375 0 0 0  0.70 0.30 0 0 0  0 0.30 0.70 0 0  0 0 0 1 0"
            />
          </filter>
          <filter id="studio-cvd-protanopia">
            <feColorMatrix
              type="matrix"
              values="0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0"
            />
          </filter>
          <filter id="studio-cvd-tritanopia">
            <feColorMatrix
              type="matrix"
              values="0.95 0.05 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0"
            />
          </filter>
        </defs>
      </svg>

      {/* Compact Controls Row: Pattern Switcher + Viewport/Split + CVD Filter + Brand Context */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="group"
          aria-label="Preview UI pattern filter"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EFEEE9] rounded-lg max-w-full"
        >
          {(
            [
              { id: 'all', label: 'All 20 Patterns' },
              { id: 'dashboard', label: 'App Shell & Charts' },
              { id: 'marketing', label: 'Landing, Pricing & Shop' },
              { id: 'forms-workflow', label: 'Forms, Auth & Kanban' },
              { id: 'feedback-editorial', label: 'Buttons, Docs & Chat' },
              { id: 'mobile', label: 'Mobile Suite (3)' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setSectionFilter(f.id)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                sectionFilter === f.id
                  ? 'bg-white text-[#141413] shadow-2xs font-semibold'
                  : 'text-[#5C5B55] hover:text-[#141413]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Viewport / Split Light-Dark Toggle */}
          <div
            role="group"
            aria-label="Preview viewport layout"
            className="inline-flex items-center p-0.5 bg-[#EFEEE9] rounded-lg"
          >
            {(
              [
                { id: 'desktop', label: 'Desktop', icon: Monitor },
                { id: 'mobile', label: '375px', icon: Smartphone },
                { id: 'split', label: 'Split L/D', icon: Columns2 },
              ] as const
            ).map((vp) => {
              const Icon = vp.icon;
              return (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => setViewportMode(vp.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    viewportMode === vp.id
                      ? 'bg-white text-[#141413] shadow-2xs font-semibold'
                      : 'text-[#5C5B55] hover:text-[#141413]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{vp.label}</span>
                </button>
              );
            })}
          </div>

          {/* Vision / CVD Filter */}
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-medium text-[#141413]">
            <Eye className="w-3.5 h-3.5 text-[#6F6E69] shrink-0" />
            <select
              aria-label="Color vision simulation filter"
              value={cvdMode}
              onChange={(e) => setCvdMode(e.target.value as CvdSimulationMode)}
              className="bg-transparent text-[11px] font-medium text-[#141413] focus:outline-none cursor-pointer"
            >
              <option value="none">Normal Vision</option>
              <option value="deuteranopia">Deuteranopia</option>
              <option value="protanopia">Protanopia</option>
              <option value="tritanopia">Tritanopia</option>
              <option value="grayscale">Grayscale</option>
            </select>
          </label>

          {/* Brand Context Injector Toggle */}
          <button
            type="button"
            onClick={() => setShowBrandInjector((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showBrandInjector || hasBrandContext
                ? 'border-[#141413] bg-[#141413] text-white'
                : 'border-[#DCDAD3] bg-white text-[#141413] hover:bg-[#F5F4F0]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Brand Context</span>
          </button>
        </div>
      </div>

      {/* Collapsible Brand Context Drawer (Sanitized SVG Logo + Custom Copy) */}
      {showBrandInjector && (
        <div className="rounded-xl border border-[#DCDAD3] bg-white p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-[#141413]">
                Inject Brand Logo SVG &amp; Sample Copy
              </h3>
              <p className="text-[11px] text-[#6F6E69]">
                Preview your real brand mark and headline directly inside the themed canvas (SVG is strictly allowlist-sanitized).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowBrandInjector(false)}
              aria-label="Close brand context panel"
              className="p-1 text-[#6F6E69] hover:text-[#141413] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#5C5B55] mb-1">
                Custom Headline
              </label>
              <input
                type="text"
                value={customHeadline}
                onChange={(e) => setCustomHeadline(e.target.value)}
                placeholder={system.name}
                maxLength={140}
                className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#141413]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#5C5B55] mb-1">
                Custom Subheadline
              </label>
              <input
                type="text"
                value={customSubhead}
                onChange={(e) => setCustomSubhead(e.target.value)}
                placeholder="Paste your product value proposition..."
                maxLength={240}
                className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#141413]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#5C5B55] mb-1">
                Inline Brand Logo &lt;svg&gt;
              </label>
              <input
                type="text"
                value={customLogoSvg}
                onChange={(e) => setCustomLogoSvg(e.target.value)}
                placeholder='<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="currentColor"/></svg>'
                className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-[11px] text-[#141413]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#6F6E69]">
            <span>
              {qaReport.harmonyType} · ΔH {qaReport.primarySecondaryHueDelta}° · {qaReport.neutralFamily}
            </span>
            {hasBrandContext && (
              <button
                type="button"
                onClick={() => {
                  setCustomLogoSvg('');
                  setCustomHeadline('');
                  setCustomSubhead('');
                }}
                className="font-medium text-[#141413] hover:underline cursor-pointer"
              >
                Reset Brand Context
              </button>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          LIVE THEMED PRODUCTION PREVIEW CANVAS (DESKTOP / 375PX / SPLIT L+D)
          ==================================================================== */}
      {viewportMode === 'split' ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          {renderStage('light', 'Light Mode')}
          {renderStage('dark', 'Dark Mode')}
        </div>
      ) : (
        renderStage(previewMode)
      )}
    </div>
  );
};
