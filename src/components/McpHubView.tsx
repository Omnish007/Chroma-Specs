import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Play,
  RefreshCw,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DesignSystemSpec } from '../types/designSystem';

interface StoredSystemSummary {
  id: string;
  name: string;
  projectBrief: string;
  platform: DesignSystemSpec['platform'];
  mood: DesignSystemSpec['mood'];
  source: DesignSystemSpec['source'];
  createdAt: string;
  updatedAt: string;
  lightPrimary: string;
  lightSecondary: string;
  lightAccent: string;
  darkPrimary: string;
  darkBgCanvas: string;
  displayFont: string;
  bodyFont: string;
  qaPassCount: number;
  qaTotalChecks: number;
  wcagPassAA: number;
  wcagTotalPairs: number;
}

interface McpServerInfo {
  serverName: string;
  version: string;
  transport: string;
  mcpEndpoint: string;
  baseUrl: string;
  toolCount: number;
  tools: string[];
  storedSystemsCount: number;
}

interface McpHubViewProps {
  currentSystem: DesignSystemSpec;
  onOpenSystemInStudio: (system: DesignSystemSpec) => void;
}

type ClientFormat = 'antigravity' | 'claude-code' | 'codex' | 'stdio';

interface ToolPreset {
  name: string;
  category: 'AI Brain' | 'Generate' | 'Edit' | 'Audit & QA' | 'Export';
  summary: string;
  buildArgs: (systemId: string) => Record<string, unknown>;
}

const TOOL_PRESETS: ToolPreset[] = [
  {
    name: 'get_architect_brain',
    category: 'AI Brain',
    summary:
      'Step 1 (Your LLM Quota): Fetch ChromaSpec’s complete OKLCH color theory, dark-elevation physics & typography rules so YOUR agent reasons with its own tokens.',
    buildArgs: () => ({
      projectBrief:
        'Interactive university cohort EdTech platform and coding academy for students and instructors tracking live workshops and certifications.',
      platform: 'web-mobile',
      mood: 'vibrant',
      primaryHex: '#2563EB',
      secondaryHex: '#0D9488',
      displayFont: 'Space Grotesk',
      bodyFont: 'Work Sans',
      monoFont: 'Fira Code',
    }),
  },
  {
    name: 'commit_ai_designed_system',
    category: 'AI Brain',
    summary:
      'Step 2 (Your LLM Quota): Commit your agent’s reasoned palette, any custom Google Fonts, gradient preset, and per-token rationale into ChromaSpec’s QA & WCAG verifier.',
    buildArgs: () => ({
      name: 'Cohort Academy',
      projectBrief:
        'Interactive university cohort EdTech platform and coding academy for students and instructors tracking live workshops and certifications.',
      platform: 'web-mobile',
      mood: 'vibrant',
      neutralTemperature: 'warm',
      strategySummary:
        'Anchored on cobalt-indigo trust (#2563EB) paired with studio teal momentum (#0D9488) and warm amber milestone highlights (#D97706) over warm ivory paper & obsidian surfaces.',
      primaryHex: '#2563EB',
      secondaryHex: '#0D9488',
      accentHex: '#D97706',
      brandGradientPresetId: 'velvet-depth',
      heroGradientPresetId: 'spotlight-hero',
      typography: {
        displayFont: 'Fraunces',
        bodyFont: 'Work Sans',
        monoFont: 'Fira Code',
        scriptFallbacks: ['Noto Sans Gujarati', 'Noto Sans Devanagari'],
        baseSizePx: 16,
        scaleRatio: 1.25,
        scaleName: 'Major Third (1.250)',
        pairingReasoning:
          'Fraunces brings editorial craft with serif fallbacks while Work Sans + Noto Sans scripts keep multilingual copy crisp.',
      },
      autoPolish: true,
    }),
  },
  {
    name: 'derive_palette_from_colors',
    category: 'Generate',
    summary:
      'Extract & calibrate a complete 10/10 Light & Dark system (with inferred warm/cool neutrals, Data-Viz, and Foundation tokens) from 1–12 sampled brand or image hexes.',
    buildArgs: () => ({
      colors: ['#0F766E', '#D97706', '#1E3A8A', '#F7F4EE'],
      projectBrief: 'Editorial portrait photography studio and private client gallery.',
      name: 'Atelier Lumina',
      mood: 'editorial',
      autoPolish: true,
    }),
  },
  {
    name: 'generate_design_system',
    category: 'Generate',
    summary: 'Instantly synthesize a complete 55-token Light & Dark OKLCH system with Alpha scales, optional seeds, neutralTemperature, and any custom Google Fonts.',
    buildArgs: () => ({
      projectBrief:
        'Interactive university cohort EdTech platform and coding academy for students and instructors tracking live workshops and certifications.',
      name: 'Cohort Academy',
      platform: 'web-mobile',
      mood: 'vibrant',
      neutralTemperature: 'auto',
      primaryHex: '#2563EB',
      secondaryHex: '#0D9488',
      displayFont: 'Space Grotesk',
      bodyFont: 'Work Sans',
      monoFont: 'Fira Code',
      autoPolish: true,
    }),
  },
  {
    name: 'regenerate_variation',
    category: 'Generate',
    summary: 'Synthesize a fresh dynamic color direction for an existing systemId.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
      variation: 7,
      autoPolish: true,
    }),
  },
  {
    name: 'list_design_systems',
    category: 'Generate',
    summary: 'List all design systems currently stored in the shared MCP workspace.',
    buildArgs: () => ({}),
  },
  {
    name: 'get_design_system',
    category: 'Generate',
    summary: 'Read the full JSON specification (or tokens, scales, typography, reasoning, foundation, dataViz section) of a system.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
      section: 'foundation',
    }),
  },
  {
    name: 'list_catalog_options',
    category: 'Generate',
    summary: 'List domain brief templates, curated font pairings, scale ratios, harmony modes, and all 55 semantic token keys.',
    buildArgs: () => ({}),
  },
  {
    name: 'edit_color_tokens',
    category: 'Edit',
    summary: 'Edit 1–110 semantic tokens in Light/Dark mode and rebuild tonal scales, decoupled gradients, Data-Viz, and shadows.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
      edits: [
        { mode: 'light', token: 'primary', hex: '#1D4ED8' },
        { mode: 'dark', token: 'primary', hex: '#3B82F6' },
      ],
      recalibrateDarkLadder: true,
    }),
  },
  {
    name: 'update_metadata_and_reasoning',
    category: 'Edit',
    summary: 'Sync strategySummary, per-color reasoning, mood, or neutralTemperature (warm/cool/neutral) without recreating the system.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
      neutralTemperature: 'warm',
      strategySummary:
        'Synced narrative describing the QA-calibrated OKLCH brand tokens over warm ivory paper & obsidian dark elevation.',
    }),
  },
  {
    name: 'select_gradient_preset',
    category: 'Edit',
    summary: 'Inspect all 8 OKLCH Light & Dark gradient presets and independently set --gradient-brand and --gradient-hero.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
      brandGradientPresetId: 'velvet-depth',
      heroGradientPresetId: 'spotlight-hero',
    }),
  },
  {
    name: 'update_typography',
    category: 'Edit',
    summary: 'Set ANY Display/Body/Mono Google Font, serif/sans fallbacks, multilingual scriptFallbacks, weights, and modular scale.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
      displayFont: 'Fraunces',
      bodyFont: 'Work Sans',
      monoFont: 'Fira Code',
      scriptFallbacks: ['Noto Sans Gujarati', 'Noto Sans Devanagari'],
      baseSizePx: 16,
      scaleRatio: 1.25,
    }),
  },
  {
    name: 'run_color_theory_qa',
    category: 'Audit & QA',
    summary: 'Run the 10-check Color Theory, Dark Elevation & Deuteranopia/Protanopia/Tritanopia CVD QA engine.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
    }),
  },
  {
    name: 'auto_polish_qa',
    category: 'Audit & QA',
    summary: 'Multi-angle OKLCH repair for harmony, accent-synergy, dark elevation, CVD collisions, and AA contrast — with explicit adjustedInputs diff.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
    }),
  },
  {
    name: 'audit_wcag_contrast',
    category: 'Audit & QA',
    summary: 'Run the full 40-pair WCAG 2.1 (incl. SC 1.4.11 non-text borders & brand-subtle pairs) + font-weight APCA Lc audit.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
      mode: 'all',
      onlyFailingAA: false,
    }),
  },
  {
    name: 'optimize_wcag_contrast',
    category: 'Audit & QA',
    summary: 'Perceptually upgrade all contrast pairs to WCAG AA or AAA in OKLCH.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
      targetLevel: 'AAA',
    }),
  },
  {
    name: 'fix_single_contrast_pair',
    category: 'Audit & QA',
    summary: 'Surgically fix one contrast pair by pairId without modifying unrelated tokens.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
      pairId: 'dark-primary-link-surface',
      targetLevel: 'AAA',
    }),
  },
  {
    name: 'check_color_contrast',
    category: 'Audit & QA',
    summary: 'Test any foreground/background hex pair for exact WCAG ratio + APCA Lc and get an OKLCH-calibrated fix.',
    buildArgs: () => ({
      foregroundHex: '#60A5FA',
      backgroundHex: '#101218',
      targetRatio: 7.0,
    }),
  },
  {
    name: 'export_design_artifacts',
    category: 'Export',
    summary: 'Export Markdown, Modern OKLCH CSS, Tailwind v4 (@theme), Tailwind v3, shadcn/ui, W3C DTCG 2025.10, SwiftUI, Compose, Inline <style>, or .chromaspec.json Lockfile.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
      format: 'tailwind-v4',
    }),
  },
  {
    name: 'generate_html_preview',
    category: 'Export',
    summary: 'Generate a domain-aware Light/Dark HTML preview with live CVD filter, custom sanitized logo SVG, and optional disk write.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
      initialMode: 'light',
      initialCvdMode: 'none',
      includeHtml: false,
    }),
  },
  {
    name: 'import_design_system',
    category: 'Export',
    summary: 'Import a portable .chromaspec.json lockfile (inline JSON or workspace filePath) into the live workspace with automatic v1.0–v1.2 backfill.',
    buildArgs: () => ({
      filePath: './design-tokens/my-system.chromaspec.json',
    }),
  },
  {
    name: 'audit_existing_tokens',
    category: 'Audit & QA',
    summary: 'Reverse-audit an existing tokens.css, Tailwind v3/v4 config, or DTCG JSON through ChromaSpec’s 10-check QA, 10-pair CVD, and 40-pair WCAG + APCA engine.',
    buildArgs: () => ({
      format: 'auto',
      name: 'Brownfield App Audit',
      source: ':root {\n  --color-primary: #38BDF8;\n  --color-bg-canvas: #FFFFFF;\n  --color-text-muted: #CBD5E1;\n}',
      saveToStore: true,
      applyFixes: false,
    }),
  },
  {
    name: 'scan_color_drift',
    category: 'Audit & QA',
    summary: 'Scan a workspace directory for hardcoded #hex literals and suggest the closest semantic var(--color-*) token via OKLCH distance.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
      directory: 'src/components',
      mode: 'light',
      maxFindings: 40,
    }),
  },
  {
    name: 'delete_design_system',
    category: 'Edit',
    summary: 'Delete a design system from the shared MCP workspace.',
    buildArgs: (systemId) => ({
      systemId: systemId || 'REPLACE_WITH_SYSTEM_ID',
    }),
  },
];

export const McpHubView: React.FC<McpHubViewProps> = ({
  currentSystem,
  onOpenSystemInStudio,
}) => {
  const [info, setInfo] = useState<McpServerInfo | null>(null);
  const [systems, setSystems] = useState<StoredSystemSummary[]>([]);
  const [loadingSystems, setLoadingSystems] = useState(false);
  const [syncingStudio, setSyncingStudio] = useState(false);

  const [clientFormat, setClientFormat] = useState<ClientFormat>('antigravity');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [selectedTool, setSelectedTool] = useState<string>('get_architect_brain');
  const [argsJson, setArgsJson] = useState<string>(() =>
    JSON.stringify(TOOL_PRESETS[0].buildArgs(''), null, 2),
  );
  const [runningTool, setRunningTool] = useState(false);
  const [toolError, setToolError] = useState<string | null>(null);
  const [toolLatencyMs, setToolLatencyMs] = useState<number | null>(null);
  const [toolOutput, setToolOutput] = useState<string | null>(null);
  const [lastCreatedSystemId, setLastCreatedSystemId] = useState<string | null>(null);

  const fallbackEndpoint = useMemo(() => {
    if (typeof window !== 'undefined' && window.location.origin) {
      return `${window.location.origin}/mcp`;
    }
    return 'http://localhost:3000/mcp';
  }, []);

  const mcpEndpoint = info?.mcpEndpoint || fallbackEndpoint;
  const activeSystemId = lastCreatedSystemId || systems[0]?.id || '';

  const refreshWorkspace = useCallback(async () => {
    setLoadingSystems(true);
    try {
      const [infoRes, listRes] = await Promise.all([
        fetch('/api/mcp/info'),
        fetch('/api/mcp/systems'),
      ]);
      if (infoRes.ok) {
        const parsedInfo = (await infoRes.json()) as McpServerInfo;
        setInfo(parsedInfo);
      }
      if (listRes.ok) {
        const parsedList = (await listRes.json()) as { systems?: StoredSystemSummary[] };
        setSystems(Array.isArray(parsedList.systems) ? parsedList.systems : []);
      }
    } catch {
      // Ignore transient network errors on initial poll
    } finally {
      setLoadingSystems(false);
    }
  }, []);

  useEffect(() => {
    void refreshWorkspace();
  }, [refreshWorkspace]);

  const copyText = (id: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const clientConfigSnippet = useMemo(() => {
    if (clientFormat === 'antigravity') {
      return JSON.stringify(
        {
          mcpServers: {
            'chroma-spec': {
              serverUrl: mcpEndpoint,
              url: mcpEndpoint,
              type: 'http',
            },
          },
        },
        null,
        2,
      );
    }
    if (clientFormat === 'claude-code') {
      return `claude mcp add --transport http chroma-spec ${mcpEndpoint}`;
    }
    if (clientFormat === 'codex') {
      return `[mcp_servers.chroma-spec]\nurl = "${mcpEndpoint}"`;
    }
    return JSON.stringify(
      {
        mcpServers: {
          'chroma-spec': {
            command: 'npm',
            args: ['run', 'mcp:stdio'],
            env: {
              CHROMASPEC_URL: info?.baseUrl || mcpEndpoint.replace(/\/mcp$/, ''),
            },
          },
        },
      },
      null,
      2,
    );
  }, [clientFormat, info?.baseUrl, mcpEndpoint]);

  const examplePrompt = `@chroma-spec use get_architect_brain to read ChromaSpec's OKLCH rules, then design a color palette and custom typography system (Space Grotesk + Work Sans + Fira Code) for my EdTech cohort platform (primary: #2563EB, secondary: #0D9488) using your own reasoning. Commit via commit_ai_designed_system, pick the best of the 8 OKLCH gradients, verify 10/10 QA and WCAG AA/AAA, and return the Markdown spec plus a downloadable standalone HTML preview.`;

  const handleSelectTool = (toolName: string) => {
    setSelectedTool(toolName);
    setToolError(null);
    const preset = TOOL_PRESETS.find((t) => t.name === toolName);
    if (preset) {
      setArgsJson(JSON.stringify(preset.buildArgs(activeSystemId), null, 2));
    }
  };

  const handleRunMcpTool = async () => {
    setToolError(null);
    let parsedArgs: Record<string, unknown> = {};
    try {
      const candidate = JSON.parse(argsJson.trim() || '{}');
      if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
        throw new Error('Arguments must be a JSON object.');
      }
      parsedArgs = candidate as Record<string, unknown>;
    } catch (err) {
      setToolError(err instanceof Error ? err.message : 'Invalid JSON arguments.');
      return;
    }

    setRunningTool(true);
    const started = performance.now();
    try {
      const response = await fetch('/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method: 'tools/call',
          params: {
            name: selectedTool,
            arguments: parsedArgs,
          },
        }),
      });

      const elapsed = Math.round(performance.now() - started);
      setToolLatencyMs(elapsed);

      const rawBody = await response.text();
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${rawBody.slice(0, 300)}`);
      }

      const rpcPayload = JSON.parse(rawBody);
      if (rpcPayload.error) {
        throw new Error(rpcPayload.error.message || 'MCP JSON-RPC error.');
      }

      const textParts: string[] = Array.isArray(rpcPayload.result?.content)
        ? rpcPayload.result.content
            .filter((c: { type?: string; text?: string }) => c?.type === 'text' && typeof c.text === 'string')
            .map((c: { text: string }) => c.text)
        : [JSON.stringify(rpcPayload.result, null, 2)];

      const combined = textParts.join('\n\n');
      setToolOutput(combined);

      try {
        const inner = JSON.parse(combined);
        if (rpcPayload.result?.isError) {
          setToolError(
            typeof inner?.error === 'string'
              ? `${inner.errorCode ? `[${inner.errorCode}] ` : ''}${inner.error}`
              : 'MCP tool returned an error.',
          );
        } else if (typeof inner?.systemId === 'string' && inner.systemId) {
          setLastCreatedSystemId(inner.systemId);
        }
      } catch {
        if (rpcPayload.result?.isError) {
          setToolError(combined.slice(0, 280) || 'MCP tool returned an error.');
        }
      }

      await refreshWorkspace();
    } catch (err) {
      setToolError(err instanceof Error ? err.message : 'Failed to execute MCP tool.');
    } finally {
      setRunningTool(false);
    }
  };

  const handleSyncCurrentSystem = async () => {
    setSyncingStudio(true);
    setToolError(null);
    try {
      const res = await fetch('/api/mcp/systems', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ system: currentSystem }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Failed to sync system (HTTP ${res.status}).`);
      }
      const data = (await res.json()) as { systemId?: string };
      if (data.systemId) {
        setLastCreatedSystemId(data.systemId);
      }
      await refreshWorkspace();
    } catch (err) {
      setToolError(err instanceof Error ? err.message : 'Unable to push Studio system to MCP.');
    } finally {
      setSyncingStudio(false);
    }
  };

  const handleOpenStoredSystem = async (id: string) => {
    setToolError(null);
    try {
      const res = await fetch(`/api/mcp/systems/${encodeURIComponent(id)}`);
      if (!res.ok) {
        throw new Error(`Unable to load stored system "${id}" (HTTP ${res.status}).`);
      }
      const data = (await res.json()) as { system?: DesignSystemSpec };
      if (data.system) {
        onOpenSystemInStudio(data.system);
      }
    } catch (err) {
      setToolError(err instanceof Error ? err.message : 'Unable to open MCP system in Studio.');
    }
  };

  const handleDeleteStoredSystem = async (id: string) => {
    setToolError(null);
    try {
      const res = await fetch(`/api/mcp/systems/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) {
        throw new Error(`Unable to delete stored system "${id}" (HTTP ${res.status}).`);
      }
      if (lastCreatedSystemId === id) setLastCreatedSystemId(null);
      await refreshWorkspace();
    } catch (err) {
      setToolError(err instanceof Error ? err.message : 'Unable to delete MCP system.');
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      {/* Clean Editorial Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E6E5E0]">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="font-studio-display text-2xl sm:text-[30px] font-bold tracking-[-0.03em] text-[#141413] leading-tight">
            MCP Server &amp; Agent Bridge
          </h1>
          <p className="text-sm text-[#5C5B55]">
            Connect Antigravity IDE, Claude Code, Cursor, or Codex to ChromaSpec&apos;s deterministic
            OKLCH color, QA, and preview engine using your own model tokens and quota.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5">
            <span className="font-mono text-xs text-[#141413] truncate max-w-[260px] sm:max-w-[360px]">
              {mcpEndpoint}
            </span>
            <button
              type="button"
              onClick={() => copyText('endpoint', mcpEndpoint)}
              aria-label="Copy MCP endpoint URL"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#5C5B55] hover:text-[#141413] cursor-pointer shrink-0"
            >
              {copiedId === 'endpoint' ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={handleSyncCurrentSystem}
            disabled={syncingStudio}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2A2A27] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{syncingStudio ? 'Syncing...' : 'Push Studio System to MCP'}</span>
          </button>
        </div>
      </div>

      {/* Main 2-Column Split Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] gap-8 items-start">
        {/* LEFT COLUMN: Client Setup + Prompt + 16-Tool Reference */}
        <div className="space-y-6">
          {/* Client Connection Config */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#141413]">Client Configuration</h2>
                <p className="text-xs text-[#6F6E69] mt-0.5">
                  Streamable HTTP endpoint (zero server LLM tokens) or local stdio transport.
                </p>
              </div>
              <div
                role="tablist"
                aria-label="MCP client configuration formats"
                className="inline-flex flex-wrap items-center gap-0.5 p-0.5 bg-[#F0EFEA] rounded-lg max-w-full"
              >
                {(
                  [
                    { id: 'antigravity', label: 'Antigravity / Cursor' },
                    { id: 'claude-code', label: 'Claude Code' },
                    { id: 'codex', label: 'Codex' },
                    { id: 'stdio', label: 'Local Stdio' },
                  ] as Array<{ id: ClientFormat; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={clientFormat === tab.id}
                    onClick={() => setClientFormat(tab.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                      clientFormat === tab.id
                        ? 'bg-white text-[#141413] shadow-2xs'
                        : 'text-[#6F6E69] hover:text-[#141413]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative rounded-xl bg-[#141517] text-[#E6E5E0] p-4 font-mono text-xs leading-relaxed overflow-x-auto">
              <button
                type="button"
                onClick={() => copyText('config', clientConfigSnippet)}
                className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-sans font-medium text-white hover:bg-white/10 cursor-pointer"
              >
                {copiedId === 'config' ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              <pre className="pr-20 whitespace-pre">{clientConfigSnippet}</pre>
            </div>

            {/* Ready-to-paste Agent Prompt */}
            <div className="rounded-xl border border-[#E6E5E0] bg-[#FAF9F6] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#141413]">
                  Example Prompt for Your IDE Agent
                </span>
                <button
                  type="button"
                  onClick={() => copyText('prompt', examplePrompt)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#5C5B55] hover:text-[#141413] cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copiedId === 'prompt' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Prompt</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-xs text-[#4A4944] leading-relaxed font-mono">{examplePrompt}</p>
            </div>
          </section>

          {/* 16 MCP Tools Catalog */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E6E5E0] flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#141413]">
                  Available MCP Tools ({TOOL_PRESETS.length})
                </h2>
                <p className="text-xs text-[#6F6E69] mt-0.5">
                  Full parity with ChromaSpec Studio — click any tool to load it in the live playground.
                </p>
              </div>
              <span className="font-mono text-[11px] text-[#6F6E69] whitespace-nowrap shrink-0">
                7 Resources · 2 Prompts
              </span>
            </div>

            <div className="divide-y divide-[#EFEEE9] max-h-[520px] overflow-y-auto">
              {TOOL_PRESETS.map((tool) => {
                const active = selectedTool === tool.name;
                return (
                  <button
                    key={tool.name}
                    type="button"
                    onClick={() => handleSelectTool(tool.name)}
                    className={`w-full text-left px-6 py-3 flex items-start justify-between gap-4 transition-colors cursor-pointer ${
                      active ? 'bg-[#F5F4F0]' : 'hover:bg-[#FAF9F6]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#141413]">
                          {tool.name}
                        </span>
                        <span className="text-[10px] font-medium text-[#6F6E69] uppercase tracking-wider">
                          {tool.category}
                        </span>
                      </div>
                      <p className="text-xs text-[#5C5B55] mt-0.5 leading-snug">{tool.summary}</p>
                    </div>
                    <span className="text-[11px] font-medium text-[#141413] shrink-0 mt-0.5">
                      {active ? 'Selected' : 'Load'}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: Live MCP Tool Playground + Agent Workspace */}
        <div className="space-y-6">
          {/* Interactive Streamable HTTP MCP Playground */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[#141413]" />
                <h2 className="text-sm font-semibold text-[#141413]">
                  Live MCP Playground (POST /mcp)
                </h2>
              </div>
              {toolLatencyMs !== null && (
                <span className="font-mono text-[11px] text-[#6F6E69]">
                  Last call · {toolLatencyMs}ms
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-2.5 items-end">
              <div className="space-y-1.5">
                <label
                  htmlFor="mcp-tool-select"
                  className="block text-xs font-medium text-[#5C5B55]"
                >
                  MCP Tool
                </label>
                <select
                  id="mcp-tool-select"
                  value={selectedTool}
                  onChange={(e) => handleSelectTool(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs font-mono text-[#141413] focus:bg-white focus:border-[#141413] focus:outline-none"
                >
                  {TOOL_PRESETS.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleRunMcpTool}
                disabled={runningTool}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#141413] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2A2A27] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{runningTool ? 'Running...' : 'Execute MCP Tool'}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="mcp-args-editor"
                className="block text-xs font-medium text-[#5C5B55]"
              >
                Tool Arguments (JSON)
              </label>
              <textarea
                id="mcp-args-editor"
                rows={7}
                value={argsJson}
                onChange={(e) => setArgsJson(e.target.value)}
                spellCheck={false}
                className="w-full rounded-xl border border-[#DCDAD3] bg-[#FAF9F6] px-3.5 py-2.5 font-mono text-xs text-[#141413] focus:bg-white focus:border-[#141413] focus:outline-none leading-relaxed"
              />
            </div>

            {toolError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
              >
                {toolError}
              </div>
            )}

            {toolOutput !== null && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#141413]">MCP Tool Response</span>
                  <button
                    type="button"
                    onClick={() => copyText('output', toolOutput)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#5C5B55] hover:text-[#141413] cursor-pointer"
                  >
                    {copiedId === 'output' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Output</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="rounded-xl bg-[#141517] text-[#E6E5E0] p-4 font-mono text-[11px] leading-relaxed max-h-[300px] overflow-auto whitespace-pre-wrap break-words">
                  {toolOutput}
                </pre>
              </div>
            )}
          </section>

          {/* Shared Live Agent Workspace */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E6E5E0] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#141413]">
                  Live MCP Workspace ({systems.length})
                </h2>
                <p className="text-xs text-[#6F6E69] mt-0.5">
                  Systems generated or edited via MCP appear here immediately for preview or download.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void refreshWorkspace()}
                disabled={loadingSystems}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-xs font-medium text-[#141413] hover:bg-[#F5F4F0] transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${loadingSystems ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {systems.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2">
                <p className="text-sm font-medium text-[#141413]">No MCP systems yet</p>
                <p className="text-xs text-[#6F6E69] max-w-sm mx-auto">
                  Run <span className="font-mono">get_architect_brain</span> then <span className="font-mono">commit_ai_designed_system</span> (using your own LLM tokens), or call <span className="font-mono">generate_design_system</span> above.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#EFEEE9]">
                {systems.map((item) => (
                  <div
                    key={item.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="inline-flex rounded-[4px] overflow-hidden border border-black/10 shrink-0"
                          aria-hidden="true"
                        >
                          <span className="h-3.5 w-3.5" style={{ backgroundColor: item.lightPrimary }} />
                          <span className="h-3.5 w-3.5" style={{ backgroundColor: item.lightSecondary }} />
                          <span className="h-3.5 w-3.5" style={{ backgroundColor: item.lightAccent }} />
                          <span className="h-3.5 w-3.5" style={{ backgroundColor: item.darkBgCanvas }} />
                        </span>
                        <span className="text-sm font-semibold text-[#141413] truncate">
                          {item.name}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#6F6E69]">
                        <span className="font-mono">{item.id}</span>
                        <span>
                          {item.qaPassCount}/{item.qaTotalChecks} QA · {item.wcagPassAA}/
                          {item.wcagTotalPairs} AA
                        </span>
                        <span>
                          {item.displayFont} / {item.bodyFont}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleOpenStoredSystem(item.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-[#141413] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#2A2A27] cursor-pointer whitespace-nowrap"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open in Studio</span>
                      </button>
                      <a
                        href={`/api/preview/${encodeURIComponent(item.id)}/download`}
                        download
                        className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F5F4F0] whitespace-nowrap"
                      >
                        <Download className="w-3 h-3" />
                        <span>HTML</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleDeleteStoredSystem(item.id)}
                        aria-label={`Delete MCP system ${item.name}`}
                        className="inline-flex items-center justify-center rounded-md border border-[#E6E5E0] p-1.5 text-[#6F6E69] hover:text-red-700 hover:border-red-200 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
