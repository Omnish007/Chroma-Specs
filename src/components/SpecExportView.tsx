import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowRight,
  Braces,
  Check,
  Code2,
  Copy,
  Download,
  FileCode2,
  FileJson,
  FileText,
  Layers,
  Lock,
  ScanSearch,
  Smartphone,
  Upload,
} from 'lucide-react';
import type { DesignSystemSpec } from '../types/designSystem';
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
import {
  parseChromaSpecLockfile,
  parseExistingTokensToDesignSystem,
  serializeChromaSpecLockfile,
  type BrownfieldAuditResult,
} from '../utils/tokenWorkflow';

interface SpecExportViewProps {
  system: DesignSystemSpec;
  onImportSystem?: (system: DesignSystemSpec, openTab?: 'preview' | 'wcag') => void;
}

type ExportTab =
  | 'markdown'
  | 'css'
  | 'tailwind-v4'
  | 'tailwind'
  | 'shadcn'
  | 'dtcg'
  | 'swiftui'
  | 'compose'
  | 'inline-style'
  | 'lockfile'
  | 'import-audit';

const EXPORT_TABS: Array<{ id: ExportTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'markdown', label: 'Markdown', icon: FileText },
  { id: 'css', label: 'CSS Tokens', icon: Braces },
  { id: 'tailwind-v4', label: 'Tailwind v4', icon: Code2 },
  { id: 'tailwind', label: 'Tailwind v3', icon: Code2 },
  { id: 'shadcn', label: 'shadcn/ui', icon: Layers },
  { id: 'dtcg', label: 'W3C DTCG', icon: FileJson },
  { id: 'swiftui', label: 'SwiftUI', icon: Smartphone },
  { id: 'compose', label: 'Compose', icon: Smartphone },
  { id: 'inline-style', label: 'Inline <style>', icon: FileCode2 },
  { id: 'lockfile', label: 'Lockfile', icon: Lock },
  { id: 'import-audit', label: 'Import / Reverse-Audit', icon: ScanSearch },
];

export const SpecExportView: React.FC<SpecExportViewProps> = ({ system, onImportSystem }) => {
  const [activeTab, setActiveTab] = useState<ExportTab>('markdown');
  const [showRawMarkdown, setShowRawMarkdown] = useState(false);
  const [modernCss, setModernCss] = useState(true);
  const [copiedTab, setCopiedTab] = useState<ExportTab | null>(null);

  // Day-2 Import & Brownfield Reverse-Audit State
  const [lockfileInput, setLockfileInput] = useState('');
  const [lockfileFeedback, setLockfileFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [brownfieldSource, setBrownfieldSource] = useState('');
  const [brownfieldError, setBrownfieldError] = useState<string | null>(null);
  const [brownfieldResult, setBrownfieldResult] = useState<BrownfieldAuditResult | null>(null);

  const markdownContent = useMemo(() => generateMarkdownSpec(system), [system]);
  const cssContent = useMemo(() => generateCssVariables(system, { modernCss }), [system, modernCss]);
  const tailwindV4Content = useMemo(() => generateTailwindV4ThemeCss(system), [system]);
  const tailwindContent = useMemo(() => generateTailwindConfig(system), [system]);
  const shadcnContent = useMemo(() => generateShadcnCssVariables(system), [system]);
  const dtcgContent = useMemo(() => generateDtcgTokensJson(system), [system]);
  const swiftUiContent = useMemo(() => generateSwiftUiTokens(system), [system]);
  const composeContent = useMemo(() => generateComposeTokens(system), [system]);
  const inlineStyleContent = useMemo(() => generateInlineStyleSnippet(system), [system]);
  const lockfileContent = useMemo(() => serializeChromaSpecLockfile(system), [system]);

  const slug =
    system.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'design-system';

  const contentMap: Record<Exclude<ExportTab, 'import-audit'>, { content: string; fileName: string }> = {
    markdown: { content: markdownContent, fileName: `${slug}-design-spec.md` },
    css: { content: cssContent, fileName: 'tokens.css' },
    'tailwind-v4': { content: tailwindV4Content, fileName: 'theme-v4.css' },
    tailwind: { content: tailwindContent, fileName: 'tailwind.config.ts' },
    shadcn: { content: shadcnContent, fileName: 'shadcn-theme.css' },
    dtcg: { content: dtcgContent, fileName: 'tokens.dtcg.json' },
    swiftui: { content: swiftUiContent, fileName: 'ChromaSpecTokens.swift' },
    compose: { content: composeContent, fileName: 'ChromaSpecTheme.kt' },
    'inline-style': { content: inlineStyleContent, fileName: `${slug}-inline-style.html` },
    lockfile: { content: lockfileContent, fileName: `${slug}.chromaspec.json` },
  };

  const activeExport = activeTab !== 'import-audit' ? contentMap[activeTab] : null;

  const handleCopy = () => {
    if (!activeExport) return;
    navigator.clipboard?.writeText(activeExport.content).catch(() => {});
    setCopiedTab(activeTab);
    window.setTimeout(() => setCopiedTab(null), 1800);
  };

  const handleDownload = () => {
    if (!activeExport) return;
    const blob = new Blob([activeExport.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeExport.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportLockfile = () => {
    setLockfileFeedback(null);
    try {
      const parsed = parseChromaSpecLockfile(lockfileInput);
      onImportSystem?.(parsed.system, 'preview');
      setLockfileFeedback({
        kind: 'ok',
        text: `Imported "${parsed.system.name}" (v${parsed.migratedFromVersion}${parsed.backfilledTokens.length ? `, backfilled ${parsed.backfilledTokens.length} v1.3 tokens` : ''}).`,
      });
    } catch (err) {
      setLockfileFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to parse lockfile JSON.',
      });
    }
  };

  const handleLockfileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 512_000) {
      setLockfileFeedback({
        kind: 'err',
        text: 'Lockfile exceeds the 500 KB upload limit.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setLockfileInput(text);
      setLockfileFeedback(null);
    };
    reader.onerror = () => {
      setLockfileFeedback({
        kind: 'err',
        text: 'Unable to read the selected file.',
      });
    };
    reader.readAsText(file);
  };

  const handleRunBrownfieldAudit = () => {
    setBrownfieldError(null);
    setBrownfieldResult(null);
    try {
      const result = parseExistingTokensToDesignSystem({
        source: brownfieldSource,
        format: 'auto',
      });
      setBrownfieldResult(result);
    } catch (err) {
      setBrownfieldError(
        err instanceof Error ? err.message : 'Unable to parse CSS, Tailwind, or DTCG tokens.',
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Export Format Switcher & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6E5E0]">
        <div
          role="tablist"
          aria-label="Export format"
          className="inline-flex flex-wrap items-center gap-0.5 p-1 bg-[#EFEEE9] rounded-lg max-w-full"
        >
          {EXPORT_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-white text-[#141413] shadow-2xs font-semibold'
                    : 'text-[#5C5B55] hover:text-[#141413]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {activeExport && (
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'markdown' && (
              <div
                role="group"
                aria-label="Markdown view mode"
                className="inline-flex items-center p-0.5 bg-[#EFEEE9] rounded-lg"
              >
                <button
                  type="button"
                  onClick={() => setShowRawMarkdown(false)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    !showRawMarkdown ? 'bg-white text-[#141413] shadow-2xs font-semibold' : 'text-[#5C5B55]'
                  }`}
                >
                  Rendered
                </button>
                <button
                  type="button"
                  onClick={() => setShowRawMarkdown(true)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    showRawMarkdown ? 'bg-white text-[#141413] shadow-2xs font-semibold' : 'text-[#5C5B55]'
                  }`}
                >
                  Raw
                </button>
              </div>
            )}

            {activeTab === 'css' && (
              <div
                role="group"
                aria-label="CSS standard level"
                className="inline-flex items-center p-0.5 bg-[#EFEEE9] rounded-lg"
              >
                <button
                  type="button"
                  onClick={() => setModernCss(true)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    modernCss ? 'bg-white text-[#141413] shadow-2xs font-semibold' : 'text-[#5C5B55]'
                  }`}
                >
                  Modern OKLCH
                </button>
                <button
                  type="button"
                  onClick={() => setModernCss(false)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    !modernCss ? 'bg-white text-[#141413] shadow-2xs font-semibold' : 'text-[#5C5B55]'
                  }`}
                >
                  sRGB Hex Only
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F5F4F0] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#2A2A27] transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedTab === activeTab ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy {activeExport.fileName}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Import Lockfile & Brownfield Reverse-Audit Workspace */}
      {activeTab === 'import-audit' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Card 1: Portable .chromaspec.json Lockfile Import */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#141413]">
                  Import .chromaspec.json Lockfile
                </h2>
                <p className="text-xs text-[#6F6E69] mt-0.5">
                  Reopen any Git-committed ChromaSpec lockfile (v1.0–v1.3) to tweak tokens, upgrade contrast, or re-export.
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F0EFEA] cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>Load File</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleLockfileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <textarea
              value={lockfileInput}
              onChange={(e) => setLockfileInput(e.target.value)}
              rows={9}
              placeholder='Paste your .chromaspec.json lockfile contents here...'
              className="w-full rounded-xl border border-[#DCDAD3] bg-[#FAF9F6] p-3 font-mono text-[11px] text-[#141413] focus:outline-none focus:border-[#141413]"
            />

            {lockfileFeedback && (
              <div
                className={`rounded-lg px-3 py-2 text-xs font-medium ${
                  lockfileFeedback.kind === 'ok'
                    ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                    : 'bg-red-50 text-red-900 border border-red-200'
                }`}
              >
                {lockfileFeedback.text}
              </div>
            )}

            <button
              type="button"
              onClick={handleImportLockfile}
              disabled={!lockfileInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2A2A27] disabled:opacity-40 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Import Lockfile into Studio</span>
            </button>
          </section>

          {/* Card 2: Brownfield Reverse-Audit (CSS / Tailwind / DTCG) */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-[#141413]">
                Brownfield Reverse-Audit (CSS / Tailwind / DTCG)
              </h2>
              <p className="text-xs text-[#6F6E69] mt-0.5">
                Paste existing <code className="font-mono">tokens.css</code>, Tailwind v3/v4 config, or DTCG JSON to run ChromaSpec’s 10-check QA, 10-pair CVD, and 40-pair WCAG 1.4.11 + APCA audit.
              </p>
            </div>

            <textarea
              value={brownfieldSource}
              onChange={(e) => setBrownfieldSource(e.target.value)}
              rows={9}
              placeholder={`:root {\n  --color-primary: #38BDF8;\n  --color-bg-canvas: #FFFFFF;\n  --color-text-muted: #CBD5E1;\n}`}
              className="w-full rounded-xl border border-[#DCDAD3] bg-[#FAF9F6] p-3 font-mono text-[11px] text-[#141413] focus:outline-none focus:border-[#141413]"
            />

            {brownfieldError && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-900">
                {brownfieldError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRunBrownfieldAudit}
                disabled={!brownfieldSource.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2A2A27] disabled:opacity-40 cursor-pointer"
              >
                <ScanSearch className="w-3.5 h-3.5" />
                <span>Audit Existing Tokens</span>
              </button>
              {brownfieldResult && onImportSystem && (
                <>
                  <button
                    type="button"
                    onClick={() => onImportSystem(brownfieldResult.system, 'wcag')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs font-semibold text-[#141413] hover:bg-[#F5F4F0] cursor-pointer"
                  >
                    <span>Inspect Raw Audit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onImportSystem(brownfieldResult.fixedSystem, 'preview')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    <span>Apply {brownfieldResult.suggestedPatches.length} Fixes &amp; Open</span>
                  </button>
                </>
              )}
            </div>

            {brownfieldResult && (
              <div className="rounded-xl border border-[#ECEBE6] bg-[#FAF9F6] p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="font-semibold text-[#141413]">
                    Format: {brownfieldResult.detectedFormat.toUpperCase()} · {brownfieldResult.extractedCount} tokens extracted
                  </span>
                  <span className="text-[#5C5B55]">
                    QA {brownfieldResult.qaReport.passCount}/{brownfieldResult.qaReport.totalChecks} →{' '}
                    <strong className="text-emerald-700">
                      {brownfieldResult.fixedQaReport.passCount}/{brownfieldResult.fixedQaReport.totalChecks}
                    </strong>{' '}
                    · WCAG {brownfieldResult.wcagAudit.overallPassAA}/{brownfieldResult.wcagAudit.overallTotal} →{' '}
                    <strong className="text-emerald-700">
                      {brownfieldResult.fixedWcagAudit.overallPassAA}/{brownfieldResult.fixedWcagAudit.overallTotal}
                    </strong>
                  </span>
                </div>

                {brownfieldResult.suggestedPatches.length > 0 && (
                  <div className="max-h-40 overflow-y-auto divide-y divide-[#ECEBE6] bg-white rounded-lg border border-[#ECEBE6]">
                    {brownfieldResult.suggestedPatches.slice(0, 12).map((patch, idx) => (
                      <div
                        key={`${patch.mode}-${patch.token}-${idx}`}
                        className="px-2.5 py-1.5 flex items-center justify-between gap-2 font-mono text-[10px]"
                      >
                        <span className="text-[#42423E]">
                          {patch.mode}.{patch.token}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 text-[#787771]">
                            <span className="h-3 w-3 rounded-[2px] border border-black/15" style={{ backgroundColor: patch.beforeHex }} />
                            {patch.beforeHex}
                          </span>
                          <ArrowRight className="w-2.5 h-2.5 text-[#9A988F]" />
                          <span className="inline-flex items-center gap-1 font-semibold text-[#141413]">
                            <span className="h-3 w-3 rounded-[2px] border border-black/15" style={{ backgroundColor: patch.afterHex }} />
                            {patch.afterHex}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      ) : activeTab === 'markdown' && !showRawMarkdown ? (
        <article className="rounded-2xl border border-[#E6E5E0] bg-white p-6 sm:p-10 spec-markdown overflow-x-auto max-w-5xl">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{markdownContent}</ReactMarkdown>
        </article>
      ) : activeExport ? (
        <div className="rounded-2xl border border-[#24262A] bg-[#141517] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#24262A] text-[11px] text-[#9A9CA3] font-mono">
            <span>{activeExport.fileName}</span>
            <span className="tabular-nums">{activeExport.content.split('\n').length} lines</span>
          </div>
          <pre className="p-5 text-xs font-mono text-[#E6E7EB] overflow-x-auto leading-relaxed max-h-[74vh]">
            <code>{activeExport.content}</code>
          </pre>
        </div>
      ) : null}
    </div>
  );
};
