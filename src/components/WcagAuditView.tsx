import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type {
  ContrastAuditItem,
  ContrastAuditSummary,
  ContrastOptimizationReport,
  DesignSystemQaReport,
  DesignSystemSpec,
  PreviewThemeMode,
  QaPolishReport,
  SemanticTokenKey,
} from '../types/designSystem';
import { evaluateContrast, formatCssVarName } from '../utils/colorEngine';

interface WcagAuditViewProps {
  system: DesignSystemSpec;
  audit: ContrastAuditSummary;
  qaReport: DesignSystemQaReport;
  lastReport: ContrastOptimizationReport | null;
  lastQaPolishReport: QaPolishReport | null;
  canUndoOptimization: boolean;
  onAutoPolishQa: () => void;
  onAutoFixContrast: (targetLevel: 'AA' | 'AAA') => void;
  onFixSinglePair: (item: ContrastAuditItem, targetLevel: 'AA' | 'AAA') => void;
  onUndoOptimization: () => void;
  onDismissReport: () => void;
}

const TESTABLE_TOKENS: Array<{ key: SemanticTokenKey; label: string }> = [
  { key: 'textPrimary', label: 'Text Primary' },
  { key: 'textSecondary', label: 'Text Secondary' },
  { key: 'textMuted', label: 'Text Muted' },
  { key: 'primary', label: 'Primary Fill' },
  { key: 'onPrimary', label: 'On Primary' },
  { key: 'primaryText', label: 'Primary Link' },
  { key: 'secondary', label: 'Secondary Fill' },
  { key: 'onSecondary', label: 'On Secondary' },
  { key: 'secondaryText', label: 'Secondary Ink' },
  { key: 'accent', label: 'Accent Fill' },
  { key: 'accentText', label: 'Accent Ink' },
  { key: 'bgCanvas', label: 'Canvas' },
  { key: 'bgSurface', label: 'Card Surface' },
  { key: 'bgSubtle', label: 'Subtle Well' },
  { key: 'errorText', label: 'Error Ink' },
  { key: 'errorSubtle', label: 'Error Surface' },
  { key: 'warningText', label: 'Warning Ink' },
  { key: 'warningSubtle', label: 'Warning Surface' },
  { key: 'successText', label: 'Success Ink' },
  { key: 'successSubtle', label: 'Success Surface' },
  { key: 'infoText', label: 'Info Ink' },
  { key: 'infoSubtle', label: 'Info Surface' },
  { key: 'focusRing', label: 'Focus Ring' },
];

export const WcagAuditView: React.FC<WcagAuditViewProps> = ({
  system,
  audit,
  qaReport,
  lastReport,
  lastQaPolishReport,
  canUndoOptimization,
  onAutoPolishQa,
  onAutoFixContrast,
  onFixSinglePair,
  onUndoOptimization,
  onDismissReport,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'light' | 'dark' | 'failing' | 'below-aaa'>(
    'all',
  );
  const [customMode, setCustomMode] = useState<PreviewThemeMode>('light');
  const [customFg, setCustomFg] = useState<SemanticTokenKey>('primaryText');
  const [customBg, setCustomBg] = useState<SemanticTokenKey>('bgSurface');

  const passesAA = (item: ContrastAuditItem) =>
    item.isLargeOrUi ? item.contrast.aaLarge : item.contrast.aaNormal;
  const passesAAA = (item: ContrastAuditItem) =>
    item.isLargeOrUi ? item.contrast.aaaLarge : item.contrast.aaaNormal;

  const failingCount = audit.overallTotal - audit.overallPassAA;
  const totalPassAAA = audit.lightPassAAA + audit.darkPassAAA;
  const belowAAACount = audit.overallTotal - totalPassAAA;

  const filteredItems = audit.items.filter((item) => {
    if (filterMode === 'light') return item.mode === 'light';
    if (filterMode === 'dark') return item.mode === 'dark';
    if (filterMode === 'failing') return !passesAA(item);
    if (filterMode === 'below-aaa') return !passesAAA(item);
    return true;
  });

  const customFgHex = system[customMode][customFg];
  const customBgHex = system[customMode][customBg];
  const customResult = evaluateContrast(customFgHex, customBgHex);

  return (
    <div className="space-y-7">
      {/* Compact Instrument Header & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6E5E0]">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="font-studio-display text-lg font-bold tracking-tight text-[#141413]">
            Color QA &amp; WCAG 2.1 Audit
          </h1>
          <span className="text-xs text-[#787771]">
            · 10 harmony invariants · {qaReport.cvdPairs.length}-pair CVD · {audit.overallTotal} WCAG + font-weight APCA pairs
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canUndoOptimization && (
            <button
              type="button"
              onClick={onUndoOptimization}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F5F4F0] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
          )}
          <button
            type="button"
            onClick={onAutoPolishQa}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#2A2A27] transition-colors cursor-pointer whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Auto-Polish Harmony &amp; QA</span>
          </button>
          <button
            type="button"
            onClick={() => onAutoFixContrast('AA')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-[#141413] hover:bg-[#F5F4F0] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Fix AA</span>
          </button>
          <button
            type="button"
            onClick={() => onAutoFixContrast('AAA')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#141413] bg-white px-3 py-1.5 text-xs font-semibold text-[#141413] hover:bg-[#F0EFEA] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Optimize for AAA</span>
          </button>
        </div>
      </div>

      {/* Live Diff Report Banner (QA Polish OR WCAG Optimization) */}
      {(lastQaPolishReport || lastReport) && (
        <section
          aria-live="polite"
          className="rounded-xl border border-[#DCDAD3] bg-white overflow-hidden"
        >
          {lastQaPolishReport && (
            <>
              <div className="px-4 py-3 bg-[#FAF9F6] border-b border-[#ECEBE6] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#141413]">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    {lastQaPolishReport.alreadyOptimal
                      ? `All ${lastQaPolishReport.totalChecks}/${lastQaPolishReport.totalChecks} Color Theory QA invariants already pass.`
                      : `Polished ${lastQaPolishReport.changes.length} tokens · QA ${lastQaPolishReport.beforePass}/${lastQaPolishReport.totalChecks} → ${lastQaPolishReport.afterPass}/${lastQaPolishReport.totalChecks}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onDismissReport}
                  aria-label="Dismiss report"
                  className="p-1 text-[#787771] hover:text-[#141413] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {lastQaPolishReport.reasoningSyncWarning && (
                <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
                  {lastQaPolishReport.reasoningSyncWarning}
                </div>
              )}
              {lastQaPolishReport.changes.length > 0 && (
                <div className="divide-y divide-[#F0EFEA] max-h-56 overflow-y-auto">
                  {lastQaPolishReport.changes.map((chg, idx) => (
                    <div
                      key={`${chg.mode}-${chg.token}-${idx}`}
                      className="px-4 py-2 grid grid-cols-1 md:grid-cols-[170px_200px_minmax(0,1fr)] gap-3 items-center text-xs"
                    >
                      <div className="font-mono text-[11px] text-[#141413]">
                        <span className="capitalize text-[#787771]">{chg.mode}</span> · {chg.token}
                      </div>
                      <div className="flex items-center gap-2 font-mono tabular-nums text-[11px]">
                        <span className="inline-flex items-center gap-1.5 text-[#787771]">
                          <span className="h-3.5 w-3.5 rounded-[3px] border border-black/15" style={{ backgroundColor: chg.beforeHex }} />
                          {chg.beforeHex}
                        </span>
                        <ArrowRight className="w-3 h-3 text-[#9A988F]" />
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#141413]">
                          <span className="h-3.5 w-3.5 rounded-[3px] border border-black/15" style={{ backgroundColor: chg.afterHex }} />
                          {chg.afterHex}
                        </span>
                      </div>
                      <div className="text-[#5C5B55]">{chg.reason}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {lastReport && (
            <>
              <div className="px-4 py-3 bg-[#FAF9F6] border-b border-[#ECEBE6] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#141413] tabular-nums">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    {lastReport.alreadyCompliant
                      ? `Already 100% WCAG ${lastReport.targetLevel} compliant (${lastReport.totalPairs}/${lastReport.totalPairs})`
                      : `Auto-Optimized ${lastReport.changes.length} tokens for WCAG ${lastReport.targetLevel} · AAA ${lastReport.beforePassAAA} → ${lastReport.afterPassAAA}/${lastReport.totalPairs}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onDismissReport}
                  aria-label="Dismiss report"
                  className="p-1 text-[#787771] hover:text-[#141413] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {lastReport.changes.length > 0 && (
                <div className="divide-y divide-[#F0EFEA] max-h-56 overflow-y-auto">
                  {lastReport.changes.map((chg, idx) => (
                    <div
                      key={`${chg.mode}-${chg.token}-${idx}`}
                      className="px-4 py-2 grid grid-cols-1 md:grid-cols-[190px_200px_minmax(0,1fr)] gap-3 items-center text-xs"
                    >
                      <div className="text-[#141413] font-medium">
                        <span className="capitalize text-[#787771]">{chg.mode}</span> · {chg.roleLabel}
                      </div>
                      <div className="flex items-center gap-2 font-mono tabular-nums text-[11px]">
                        <span className="inline-flex items-center gap-1.5 text-[#787771]">
                          <span className="h-3.5 w-3.5 rounded-[3px] border border-black/15" style={{ backgroundColor: chg.beforeHex }} />
                          {chg.beforeHex}
                        </span>
                        <ArrowRight className="w-3 h-3 text-[#9A988F]" />
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#141413]">
                          <span className="h-3.5 w-3.5 rounded-[3px] border border-black/15" style={{ backgroundColor: chg.afterHex }} />
                          {chg.afterHex}
                        </span>
                      </div>
                      <div className="text-[#5C5B55] tabular-nums">
                        <span className="font-mono font-semibold text-emerald-700 mr-1.5">
                          {chg.beforeRatio.toFixed(1)}:1 → {chg.afterRatio.toFixed(1)}:1
                        </span>
                        {chg.reasoning}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Clean 4-Metric Hairline Summary Bar */}
      <div className="rounded-2xl border border-[#E6E5E0] bg-white grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#ECEBE6]">
        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-medium text-[#787771]">Harmony QA Gate</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#141413]">
            {qaReport.passCount}/{qaReport.totalChecks}
          </div>
          <div className="mt-0.5 text-xs text-[#6F6E69] tabular-nums">
            {qaReport.failCount} fail · {qaReport.warnCount} warn
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-medium text-[#787771]">Geometry &amp; Neutral</div>
          <div className="mt-1.5 text-sm font-bold text-[#141413] truncate">
            {qaReport.harmonyType}
          </div>
          <div className="mt-1 text-xs text-[#6F6E69] tabular-nums truncate">
            ΔH {qaReport.primarySecondaryHueDelta}° · {qaReport.neutralFamily}
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-medium text-[#787771]">WCAG 2.1 Coverage</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#141413]">
            {audit.overallPassAA}/{audit.overallTotal}
          </div>
          <div className="mt-0.5 text-xs text-[#6F6E69] tabular-nums">
            {totalPassAAA}/{audit.overallTotal} AAA · APCA {audit.apcaPassCount ?? audit.overallPassAA}/{audit.overallTotal}
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-medium text-[#787771]">Color-Blind Safety</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#141413]">
            {qaReport.cvdPairs.filter((c) => c.safe).length}/{qaReport.cvdPairs.length}
          </div>
          <div className="mt-0.5 text-xs text-[#6F6E69]">Deutan, Protan &amp; Tritan</div>
        </div>
      </div>

      {/* 10 Color Theory Invariants — Architectural Hairline Checklist Grid */}
      <section aria-labelledby="color-qa-heading" className="rounded-2xl border border-[#E6E5E0] bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECEBE6] flex flex-wrap items-center justify-between gap-2 bg-[#FAF9F6]">
          <h2 id="color-qa-heading" className="text-xs font-bold text-[#141413]">
            01. Perceptual Color Theory &amp; Visual Craft Checks
          </h2>
          <span className="text-[11px] text-[#787771]">
            Stripe · Linear · Radix · Apple HIG · Material 3 · Primer
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:gap-px bg-[#ECEBE6]">
          {qaReport.checks.map((chk) => {
            const isPass = chk.status === 'pass';
            const isFail = chk.status === 'fail';
            return (
              <div key={chk.id} className="bg-white p-4 sm:p-5 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-[#141413]">{chk.title}</h3>
                    <div className="text-[11px] text-[#787771] mt-0.5">
                      {chk.referenceSystem} · <span className="font-mono tabular-nums text-[#42423E]">{chk.metric}</span>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold shrink-0 ${
                      isPass ? 'text-emerald-700' : isFail ? 'text-red-700' : 'text-amber-700'
                    }`}
                  >
                    {isPass ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : isFail ? (
                      <ShieldAlert className="w-3.5 h-3.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    )}
                    <span className="capitalize">{chk.status}</span>
                  </span>
                </div>
                <p className="text-xs text-[#5C5B55] leading-relaxed">{chk.detail}</p>
                {chk.recommendation && (
                  <p className="text-[11px] font-medium text-amber-800">{chk.recommendation}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* CVD Color-Blindness Simulation Strip */}
      <section className="rounded-2xl border border-[#E6E5E0] bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECEBE6] flex items-center justify-between gap-2 bg-[#FAF9F6]">
          <h2 className="text-xs font-bold text-[#141413] flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5 text-[#5C5B55]" />
            <span>02. Color-Vision Deficiency Simulation</span>
          </h2>
          <span className="text-[11px] text-[#787771]">Deuteranopia · Protanopia · Tritanopia ΔE_OK</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-px bg-[#ECEBE6]">
          {qaReport.cvdPairs.map((pair) => (
            <div key={pair.id} className="bg-white p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#141413] truncate">{pair.label}</span>
                <span className={`text-[11px] font-semibold ${pair.safe ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {pair.safe ? 'Distinct' : 'Close'}
                </span>
              </div>
              <div className="space-y-1.5 text-[11px] font-mono tabular-nums">
                {[
                  { label: 'Normal', a: pair.colorA, b: pair.colorB },
                  { label: `Deutan ${pair.deutanDeltaE.toFixed(2)}`, a: pair.simDeutanA, b: pair.simDeutanB },
                  { label: `Protan ${pair.protanDeltaE.toFixed(2)}`, a: pair.simProtanA, b: pair.simProtanB },
                  {
                    label: `Tritan ${(pair.tritanDeltaE ?? 0).toFixed(2)}`,
                    a: pair.simTritanA ?? pair.colorA,
                    b: pair.simTritanB ?? pair.colorB,
                  },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-2">
                    <span className="text-[#6F6E69]">{row.label}</span>
                    <div className="flex items-center gap-1">
                      <span className="h-4 w-7 rounded-[3px] border border-black/10" style={{ backgroundColor: row.a }} />
                      <span className="h-4 w-7 rounded-[3px] border border-black/10" style={{ backgroundColor: row.b }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 30-Pair WCAG Matrix */}
      <section aria-labelledby="audit-table-heading" className="rounded-2xl border border-[#E6E5E0] bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECEBE6] bg-[#FAF9F6] flex flex-wrap items-center justify-between gap-3">
          <h2 id="audit-table-heading" className="text-xs font-bold text-[#141413]">
            03. Pairwise WCAG 2.1 Matrix ({audit.overallTotal} Pairs)
          </h2>

          <div
            role="group"
            aria-label="Filter contrast rows"
            className="inline-flex flex-wrap items-center p-0.5 bg-[#ECEBE6] rounded-lg"
          >
            {(
              [
                { id: 'all', label: `All (${audit.overallTotal})` },
                { id: 'light', label: `Light (${audit.lightTotal})` },
                { id: 'dark', label: `Dark (${audit.darkTotal})` },
                { id: 'failing', label: `Fail (${failingCount})` },
                { id: 'below-aaa', label: `Below AAA (${belowAAACount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap tabular-nums ${
                  filterMode === tab.id ? 'bg-white text-[#141413] shadow-2xs font-semibold' : 'text-[#5C5B55]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          {filteredItems.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6F6E69]">
              Every audited pair clears this threshold across both Light and Dark themes.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#ECEBE6] text-[11px] font-semibold text-[#6F6E69]">
                  <th className="px-4 py-2.5">Mode</th>
                  <th className="px-4 py-2.5">Token Pair</th>
                  <th className="px-4 py-2.5">Sample</th>
                  <th className="px-4 py-2.5">Hex</th>
                  <th className="px-4 py-2.5 text-right">WCAG</th>
                  <th className="px-4 py-2.5 text-right">APCA Lc</th>
                  <th className="px-4 py-2.5">AA</th>
                  <th className="px-4 py-2.5">AAA</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EFEA] text-xs">
                {filteredItems.map((item) => {
                  const okAA = passesAA(item);
                  const okAAA = passesAAA(item);
                  const apca = item.contrast.apcaLc ?? 0;
                  return (
                    <tr key={item.id} className="hover:bg-[#FAF9F6]">
                      <td className="px-4 py-2.5 font-medium text-[#5C5B55] capitalize whitespace-nowrap">
                        {item.mode}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-[#141413]">{item.label}</div>
                        <div className="font-mono text-[10px] text-[#787771]">
                          {formatCssVarName(item.fgToken)} / {formatCssVarName(item.bgToken)}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className="inline-flex items-center justify-center rounded px-2.5 py-0.5 font-semibold text-[11px] border border-black/10 whitespace-nowrap"
                          style={{ backgroundColor: item.bgHex, color: item.fgHex }}
                        >
                          Aa Sample
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-[#5C5B55] whitespace-nowrap">
                        {item.fgHex} / {item.bgHex}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-[#141413] whitespace-nowrap">
                        {item.contrast.ratio.toFixed(2)}:1
                      </td>
                      <td
                        className="px-4 py-2.5 text-right font-mono text-[11px] tabular-nums whitespace-nowrap"
                        title={item.apcaFontContext || undefined}
                      >
                        <span className={item.apcaPass === false ? 'font-semibold text-amber-700' : 'text-[#5C5B55]'}>
                          Lc {Math.abs(apca).toFixed(0)}
                        </span>
                        {item.apcaMinLc ? (
                          <span className="block text-[9px] text-[#787771]">min {item.apcaMinLc}</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap font-semibold">
                        <span className={okAA ? 'text-emerald-700' : 'text-red-700'}>
                          {okAA ? 'Pass' : 'Fail'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className={okAAA ? 'font-semibold text-emerald-700' : 'text-[#787771]'}>
                          {okAAA ? 'Pass' : 'Below'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        {!okAA ? (
                          <button
                            type="button"
                            onClick={() => onFixSinglePair(item, 'AA')}
                            className="rounded-md bg-[#141413] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#2A2A27] cursor-pointer"
                          >
                            Fix AA
                          </button>
                        ) : !okAAA ? (
                          <button
                            type="button"
                            onClick={() => onFixSinglePair(item, 'AAA')}
                            className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:bg-[#F5F4F0] cursor-pointer"
                          >
                            Boost AAA
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#9A988F]">Optimal</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Inline Custom Token Pair Tester */}
      <section className="rounded-2xl border border-[#E6E5E0] bg-white p-5">
        <div className="grid grid-cols-1 lg:grid-cols-[180px_1fr_1fr_240px] gap-4 items-end">
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-[#141413]">Custom Pair Tester</div>
            <div className="inline-flex items-center p-0.5 bg-[#EFEEE9] rounded-md">
              {(['light', 'dark'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCustomMode(m)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-[4px] capitalize cursor-pointer ${
                    customMode === m ? 'bg-white text-[#141413] shadow-2xs font-semibold' : 'text-[#5C5B55]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="custom-fg-select" className="block text-[11px] font-medium text-[#6F6E69] mb-1">
              Foreground
            </label>
            <select
              id="custom-fg-select"
              value={customFg}
              onChange={(e) => setCustomFg(e.target.value as SemanticTokenKey)}
              className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs text-[#141413]"
            >
              {TESTABLE_TOKENS.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label} ({system[customMode][t.key]})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="custom-bg-select" className="block text-[11px] font-medium text-[#6F6E69] mb-1">
              Background
            </label>
            <select
              id="custom-bg-select"
              value={customBg}
              onChange={(e) => setCustomBg(e.target.value as SemanticTokenKey)}
              className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs text-[#141413]"
            >
              {TESTABLE_TOKENS.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label} ({system[customMode][t.key]})
                </option>
              ))}
            </select>
          </div>

          <div
            className="rounded-xl px-4 py-2.5 border border-black/10 flex items-center justify-between gap-3"
            style={{ backgroundColor: customBgHex, color: customFgHex }}
          >
            <div className="text-xs font-bold">Aa Sample</div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-sm font-bold">{customResult.ratio.toFixed(2)}:1</div>
              <div className="text-[10px] font-semibold opacity-90">
                {customResult.grade} · Lc {Math.abs(customResult.apcaLc ?? 0).toFixed(0)}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
