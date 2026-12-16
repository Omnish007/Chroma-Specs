import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  ALL_SEMANTIC_TOKEN_KEYS,
  createChromaSpecMcpServer,
  MCP_TOOL_CATALOG,
} from './src/mcp/serverFactory.ts';
import { sharedDesignSystemStore } from './src/mcp/systemStore.ts';
import {
  generateStandaloneHtmlPreview,
  slugifyFilename,
} from './src/utils/htmlPreviewGenerator.ts';
import { DESIGN_SYSTEM_ARCHITECT_BRAIN } from './src/utils/architectBrain.ts';
import {
  applySelectedGradientPreset,
  buildDesignSystemFromSeeds,
  isValidHex,
  normalizeHex,
  synthesizeDynamicSeedsFromBrief,
} from './src/utils/colorEngine.ts';
import { polishSystemWithQaEngine } from './src/utils/colorQaEngine.ts';
import { sanitizeFontFamilyName } from './src/utils/fontLoader.ts';
import { parseChromaSpecLockfile } from './src/utils/tokenWorkflow.ts';
import type {
  BrandMood,
  ColorHarmonyMode,
  ColorReasoningItem,
  NeutralTemperature,
  PlatformTarget,
  SemanticTokenKey,
} from './src/types/designSystem.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function resolveRequestBaseUrl(req: express.Request): string {
  const configuredAppUrl = process.env.APP_URL;
  if (
    configuredAppUrl &&
    configuredAppUrl !== 'MY_APP_URL' &&
    /^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/.test(configuredAppUrl.replace(/\/+$/, ''))
  ) {
    return configuredAppUrl.replace(/\/+$/, '');
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol;
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`)
    .split(',')[0]
    .trim();
  const safeHost = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost) ? rawHost : `localhost:${PORT}`;
  return `${proto}://${safeHost}`;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const COMPACT_ARCHITECT_INSTRUCTION = `${DESIGN_SYSTEM_ARCHITECT_BRAIN}

Execution Efficiency Rules:
- Return ONLY compact creative architecture JSON: 3 brand hex seeds, neutralTemperature, gradient preset IDs, typography pairing + scale, and 1 crisp sentence per role in reasoning. ChromaSpec's OKLCH engine computes all 110 Light/Dark tokens deterministically in <5ms.`;

const creativeDirectionSchema = {
  type: 'object',
  properties: {
    name: {
      type: 'string',
      description: 'Concise, memorable design system title (2-3 words).',
    },
    strategySummary: {
      type: 'string',
      description:
        '2 crisp sentences explaining the palette mood, OKLCH neutral temperature, dark-mode direction, and typography voice.',
    },
    neutralTemperature: {
      type: 'string',
      enum: ['auto', 'warm', 'cool', 'neutral'],
      description: 'Neutral tint family preference (warm ivory/stone, cool slate, graphite, or auto from primary).',
    },
    primaryHex: {
      type: 'string',
      description: 'Primary brand seed in strict 6-digit hex (e.g. #0F4C5C).',
    },
    secondaryHex: {
      type: 'string',
      description: 'Harmonious secondary seed in strict 6-digit hex.',
    },
    accentHex: {
      type: 'string',
      description: 'Distinct 10% accent seed in strict 6-digit hex (>=42 deg away from primary and secondary).',
    },
    brandGradientPresetId: {
      type: 'string',
      enum: ['silk-brand', 'velvet-depth', 'harmonic-horizon', 'prism-edge'],
    },
    heroGradientPresetId: {
      type: 'string',
      enum: ['aurora-mesh', 'spotlight-hero', 'glass-surface', 'executive-canvas'],
    },
    typography: {
      type: 'object',
      properties: {
        displayFont: { type: 'string' },
        bodyFont: { type: 'string' },
        monoFont: { type: 'string' },
        baseSizePx: { type: 'integer' },
        scaleRatio: { type: 'number' },
        scaleName: { type: 'string' },
        pairingReasoning: { type: 'string' },
        mobileGuidance: { type: 'string' },
      },
      required: [
        'displayFont',
        'bodyFont',
        'monoFont',
        'baseSizePx',
        'scaleRatio',
        'scaleName',
        'pairingReasoning',
        'mobileGuidance',
      ],
    },
    reasoning: {
      type: 'array',
      description: 'Concise 1-sentence summaries for key roles: primary, secondary, accent, bgCanvas, textPrimary, error.',
      items: {
        type: 'object',
        properties: {
          tokenKey: { type: 'string' },
          summary: { type: 'string' },
          uxGuidance: { type: 'string' },
        },
        required: ['tokenKey', 'summary', 'uxGuidance'],
      },
    },
  },
  required: [
    'name',
    'strategySummary',
    'neutralTemperature',
    'primaryHex',
    'secondaryHex',
    'accentHex',
    'brandGradientPresetId',
    'heroGradientPresetId',
    'typography',
    'reasoning',
  ],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mcp: true, toolsCount: MCP_TOOL_CATALOG.length });
  });

  // ==========================================================================
  // Model Context Protocol (MCP) — Streamable HTTP Transport (/mcp)
  // Stateless per-request server backed by sharedDesignSystemStore so external
  // agentic LLMs (Antigravity IDE, Claude Code, Cursor, Codex) run on their OWN
  // tokens & quota while driving ChromaSpec's deterministic OKLCH/QA/Preview brain.
  // ==========================================================================
  const setMcpCorsHeaders = (res: express.Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Accept, Mcp-Session-Id, Last-Event-ID, MCP-Protocol-Version',
    );
    res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
  };

  app.options('/mcp', (_req, res) => {
    setMcpCorsHeaders(res);
    res.status(204).end();
  });

  app.post('/mcp', async (req, res) => {
    setMcpCorsHeaders(res);
    const baseUrl = resolveRequestBaseUrl(req);
    const mcpServer = createChromaSpecMcpServer({
      store: sharedDesignSystemStore,
      baseUrl,
    });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    res.on('close', () => {
      void transport.close().catch(() => {});
      void mcpServer.close().catch(() => {});
    });

    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error('[mcp] Error handling Streamable HTTP request:', err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: 'Internal MCP server error',
          },
          id: null,
        });
      }
    }
  });

  app.get('/mcp', (_req, res) => {
    setMcpCorsHeaders(res);
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method not allowed. Send JSON-RPC requests via POST /mcp (stateless Streamable HTTP).',
      },
      id: null,
    });
  });

  app.delete('/mcp', (_req, res) => {
    setMcpCorsHeaders(res);
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method not allowed in stateless Streamable HTTP mode.',
      },
      id: null,
    });
  });

  // ==========================================================================
  // MCP Workspace Sync & Standalone Interactive HTML Preview Routes
  // ==========================================================================
  const isValidSystemIdParam = (id: string) => /^[a-zA-Z0-9_-]{3,80}$/.test(id);

  app.get('/api/mcp/info', (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    res.json({
      serverName: 'chroma-spec',
      version: '1.3.0',
      transport: 'streamable-http',
      mcpEndpoint: `${baseUrl}/mcp`,
      baseUrl,
      toolCount: MCP_TOOL_CATALOG.length,
      tools: MCP_TOOL_CATALOG,
      storedSystemsCount: sharedDesignSystemStore.count(),
    });
  });

  app.get('/api/mcp/systems', (_req, res) => {
    res.json({
      systems: sharedDesignSystemStore.listSummaries(),
    });
  });

  app.get('/api/mcp/systems/:id', (req, res) => {
    const { id } = req.params;
    if (!isValidSystemIdParam(id)) {
      res.status(400).json({ error: 'Invalid system ID format.' });
      return;
    }
    const spec = sharedDesignSystemStore.get(id);
    if (!spec) {
      res.status(404).json({ error: 'Design system not found.' });
      return;
    }
    res.json({ system: spec });
  });

  app.post('/api/mcp/systems', (req, res) => {
    const candidate = req.body?.system as Record<string, unknown> | undefined;
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      res.status(400).json({ error: 'Invalid design system payload.' });
      return;
    }
    try {
      const parsed = parseChromaSpecLockfile(candidate);
      const rawId = typeof candidate.id === 'string' ? candidate.id.trim() : '';
      const systemToSave = isValidSystemIdParam(rawId)
        ? { ...parsed.system, id: rawId }
        : parsed.system;
      const saved = sharedDesignSystemStore.save(systemToSave);
      const baseUrl = resolveRequestBaseUrl(req);
      res.status(201).json({
        systemId: saved.id,
        studioUrl: `${baseUrl}/?systemId=${encodeURIComponent(saved.id)}`,
        previewUrl: `${baseUrl}/api/preview/${encodeURIComponent(saved.id)}`,
        downloadHtmlUrl: `${baseUrl}/api/preview/${encodeURIComponent(saved.id)}/download`,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid design system payload.',
      });
    }
  });

  app.delete('/api/mcp/systems/:id', (req, res) => {
    const { id } = req.params;
    if (!isValidSystemIdParam(id)) {
      res.status(400).json({ error: 'Invalid system ID format.' });
      return;
    }
    const deleted = sharedDesignSystemStore.delete(id);
    if (!deleted) {
      res.status(404).json({ error: 'Design system not found.' });
      return;
    }
    res.json({ deleted: true, id });
  });

  const serveStandalonePreview = (req: express.Request, res: express.Response, download: boolean) => {
    const { id } = req.params;
    if (!isValidSystemIdParam(id)) {
      res.status(400).type('text/plain').send('Invalid design system ID.');
      return;
    }
    const spec = sharedDesignSystemStore.get(id);
    if (!spec) {
      res.status(404).type('text/plain').send('Design system preview not found.');
      return;
    }
    const initialMode = req.query.mode === 'dark' ? 'dark' : 'light';
    const rawCvd = typeof req.query.cvd === 'string' ? req.query.cvd : 'none';
    const initialCvdMode =
      rawCvd === 'deuteranopia' ||
      rawCvd === 'protanopia' ||
      rawCvd === 'tritanopia' ||
      rawCvd === 'grayscale'
        ? rawCvd
        : 'none';
    const html = generateStandaloneHtmlPreview(spec, { initialMode, initialCvdMode });
    const filename = `${slugifyFilename(spec.name)}-preview.html`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'unsafe-inline'; img-src 'self' data:;",
    );
    if (download) {
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    }
    res.send(html);
  };

  app.get('/api/preview/:id', (req, res) => serveStandalonePreview(req, res, false));
  app.get('/api/preview/:id/download', (req, res) => serveStandalonePreview(req, res, true));

  app.post('/api/generate-system', async (req, res) => {
    try {
      const {
        projectBrief,
        platform = 'web-mobile',
        mood = 'auto',
        seeds,
        lockedTypography,
      } = req.body ?? {};

      if (typeof projectBrief !== 'string' || projectBrief.trim().length < 8) {
        res.status(400).json({
          error: 'Please enter a project description of at least 8 characters so the architect can design a tailored system.',
        });
        return;
      }

      const safeBrief = projectBrief.trim().slice(0, 1800);
      const safePlatform =
        platform === 'web-saas' || platform === 'mobile-app' || platform === 'web-mobile'
          ? platform
          : 'web-mobile';
      const safeMood =
        mood === 'institutional' ||
        mood === 'editorial' ||
        mood === 'technical' ||
        mood === 'vibrant' ||
        mood === 'auto'
          ? mood
          : 'auto';
      const rawHarmony = seeds?.harmony;
      const safeHarmony =
        rawHarmony === 'analogous' ||
        rawHarmony === 'split-complementary' ||
        rawHarmony === 'complementary' ||
        rawHarmony === 'monochrome-accent' ||
        rawHarmony === 'auto'
          ? rawHarmony
          : 'auto';

      const ai = getGeminiClient();

      if (!ai) {
        res.status(503).json({
          error:
            'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets, or use the Instant OKLCH Engine.',
        });
        return;
      }

      const seedLines: string[] = [];
      if (seeds?.usePrimary && typeof seeds.primary === 'string' && isValidHex(seeds.primary)) {
        seedLines.push(`- Locked Primary Seed Color: ${normalizeHex(seeds.primary)}`);
      }
      if (seeds?.useSecondary && typeof seeds.secondary === 'string' && isValidHex(seeds.secondary)) {
        seedLines.push(`- Locked Secondary Seed Color: ${normalizeHex(seeds.secondary)}`);
      }
      if (seeds?.useAccent && typeof seeds.accent === 'string' && isValidHex(seeds.accent)) {
        seedLines.push(`- Locked Accent Seed Color: ${normalizeHex(seeds.accent)}`);
      }

      const seedPrompt =
        seedLines.length > 0
          ? `User-Locked Seed Colors (respect their hue identity and harmonize all neutrals, dark-mode fills, and semantic feedback states around them; harmony preference: ${safeHarmony}):\n${seedLines.join('\n')}`
          : `No initial seed colors were locked (harmony preference: ${safeHarmony}). Choose the most polished, cohesive primary, secondary, accent, neutral, and semantic palette from scratch for this domain.`;

      const safeDisplayFont = sanitizeFontFamilyName(String(lockedTypography?.displayFont || '')) || 'Plus Jakarta Sans';
      const safeBodyFont = sanitizeFontFamilyName(String(lockedTypography?.bodyFont || '')) || 'DM Sans';
      const safeMonoFont = sanitizeFontFamilyName(String(lockedTypography?.monoFont || '')) || 'JetBrains Mono';
      const safeBaseSizePx =
        typeof lockedTypography?.baseSizePx === 'number' &&
        Number.isFinite(lockedTypography.baseSizePx)
          ? Math.max(14, Math.min(18, Math.round(lockedTypography.baseSizePx)))
          : 16;
      const safeScaleRatio =
        typeof lockedTypography?.scaleRatio === 'number' &&
        Number.isFinite(lockedTypography.scaleRatio)
          ? Math.max(1.1, Math.min(1.414, lockedTypography.scaleRatio))
          : 1.25;

      const typoPrompt = lockedTypography?.lockFonts
        ? `User-Locked Typography Pairing (preserve these exact fonts and write pairing reasoning tailored to the product): Display="${safeDisplayFont}", Body="${safeBodyFont}", Mono="${safeMonoFont}", BaseSize=${safeBaseSizePx}px, ScaleRatio=${safeScaleRatio}.`
        : 'Typography is unlocked: choose the optimal Google Fonts Display + Body + Mono pairing and modular scale ratio for this product domain.';

      const userPrompt = `Product Description:
${safeBrief}

Target Platform: ${safePlatform}
Desired Brand Mood: ${safeMood}

${seedPrompt}

${typoPrompt}

Select the optimal primaryHex, secondaryHex, accentHex, neutralTemperature, gradient preset IDs, Google Fonts pairing, and 5 concise role summaries (primary, secondary, accent, bgCanvas, textPrimary) in reasoning.`;

      const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

      const withTimeout = async <T,>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          return await Promise.race([
            promise,
            new Promise<T>((_resolve, reject) => {
              timer = setTimeout(() => reject(new Error(`TIMEOUT: ${label} exceeded ${timeoutMs}ms`)), timeoutMs);
            }),
          ]);
        } finally {
          if (timer) clearTimeout(timer);
        }
      };

      const isTransientError = (msg: string) =>
        msg.includes('503') ||
        msg.includes('504') ||
        msg.includes('TIMEOUT:') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand') ||
        msg.includes('overloaded') ||
        msg.includes('500') ||
        msg.includes('INTERNAL');

      const modelPlan: Array<{
        model: string;
        thinkingLevel: 'low' | 'minimal';
        timeoutMs: number;
        retryDelayMs: number;
      }> = [
        { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal', timeoutMs: 20_000, retryDelayMs: 500 },
        { model: 'gemini-3.5-flash-lite', thinkingLevel: 'low', timeoutMs: 20_000, retryDelayMs: 0 },
      ];

      let rawText = '';
      let lastError: unknown = null;

      for (let i = 0; i < modelPlan.length; i++) {
        const step = modelPlan[i];
        try {
          const interaction = await withTimeout(
            ai.interactions.create({
              model: step.model,
              input: userPrompt,
              system_instruction: COMPACT_ARCHITECT_INSTRUCTION,
              store: false,
              generation_config: {
                thinking_level: step.thinkingLevel,
              },
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: creativeDirectionSchema,
              },
            }),
            step.timeoutMs,
            step.model,
          );

          const text = (interaction.output_text ?? '').trim();
          if (text) {
            rawText = text;
            break;
          }
          lastError = new Error('The model returned an empty response.');
        } catch (attemptErr: unknown) {
          lastError = attemptErr;
          const attemptMsg = attemptErr instanceof Error ? attemptErr.message : String(attemptErr);
          if (!isTransientError(attemptMsg)) {
            throw attemptErr;
          }
          if (step.retryDelayMs > 0) {
            await sleep(step.retryDelayMs);
          }
        }
      }

      if (!rawText) {
        if (lastError) {
          throw lastError;
        }
        res.status(502).json({ error: 'The AI model returned an empty response. Please try again.' });
        return;
      }

      const aiChoice = JSON.parse(rawText) as Record<string, unknown>;
      const fallbackSeeds = synthesizeDynamicSeedsFromBrief(safeBrief, safeMood as BrandMood, safeHarmony as ColorHarmonyMode, 0);

      const useLockedPrimary = Boolean(seeds?.usePrimary && typeof seeds.primary === 'string' && isValidHex(seeds.primary));
      const useLockedSecondary = Boolean(seeds?.useSecondary && typeof seeds.secondary === 'string' && isValidHex(seeds.secondary));
      const useLockedAccent = Boolean(seeds?.useAccent && typeof seeds.accent === 'string' && isValidHex(seeds.accent));

      const chosenPrimary = useLockedPrimary
        ? normalizeHex(seeds.primary)
        : typeof aiChoice.primaryHex === 'string' && isValidHex(aiChoice.primaryHex)
          ? normalizeHex(aiChoice.primaryHex)
          : fallbackSeeds.primary;
      const chosenSecondary = useLockedSecondary
        ? normalizeHex(seeds.secondary)
        : typeof aiChoice.secondaryHex === 'string' && isValidHex(aiChoice.secondaryHex)
          ? normalizeHex(aiChoice.secondaryHex)
          : fallbackSeeds.secondary;
      const chosenAccent = useLockedAccent
        ? normalizeHex(seeds.accent)
        : typeof aiChoice.accentHex === 'string' && isValidHex(aiChoice.accentHex)
          ? normalizeHex(aiChoice.accentHex)
          : fallbackSeeds.accent;

      const aiNeutralTemp: NeutralTemperature =
        aiChoice.neutralTemperature === 'warm' ||
        aiChoice.neutralTemperature === 'cool' ||
        aiChoice.neutralTemperature === 'neutral' ||
        aiChoice.neutralTemperature === 'auto'
          ? aiChoice.neutralTemperature
          : 'auto';

      const aiTypo = (aiChoice.typography ?? {}) as Record<string, unknown>;
      const aiDisplayFont = sanitizeFontFamilyName(String(aiTypo.displayFont || ''));
      const aiBodyFont = sanitizeFontFamilyName(String(aiTypo.bodyFont || ''));
      const aiMonoFont = sanitizeFontFamilyName(String(aiTypo.monoFont || ''));

      const aiBaseSizePx =
        typeof aiTypo.baseSizePx === 'number' && Number.isFinite(aiTypo.baseSizePx)
          ? Math.max(14, Math.min(18, Math.round(aiTypo.baseSizePx)))
          : 16;
      const aiScaleRatio =
        typeof aiTypo.scaleRatio === 'number' && Number.isFinite(aiTypo.scaleRatio)
          ? Math.max(1.1, Math.min(1.414, Number(aiTypo.scaleRatio.toFixed(3))))
          : 1.25;

      const builtSystem = buildDesignSystemFromSeeds({
        id: `ai-${Date.now()}`,
        name:
          typeof aiChoice.name === 'string' && aiChoice.name.trim()
            ? aiChoice.name.trim().slice(0, 60)
            : 'Studio Palette',
        projectBrief: safeBrief,
        platform: safePlatform as PlatformTarget,
        mood: safeMood as BrandMood,
        neutralTemperature: aiNeutralTemp,
        strategySummary:
          typeof aiChoice.strategySummary === 'string' && aiChoice.strategySummary.trim()
            ? aiChoice.strategySummary.trim().slice(0, 600)
            : undefined,
        seeds: {
          primary: chosenPrimary,
          usePrimary: true,
          secondary: chosenSecondary,
          useSecondary: true,
          accent: chosenAccent,
          useAccent: true,
          harmony: safeHarmony as ColorHarmonyMode,
        },
        typography: lockedTypography?.lockFonts
          ? {
              displayFont: safeDisplayFont,
              bodyFont: safeBodyFont,
              monoFont: safeMonoFont,
              baseSizePx: safeBaseSizePx,
              scaleRatio: safeScaleRatio,
              scaleName:
                typeof lockedTypography?.scaleName === 'string' && lockedTypography.scaleName.trim()
                  ? lockedTypography.scaleName.trim().slice(0, 50)
                  : undefined,
              pairingReasoning:
                typeof aiTypo.pairingReasoning === 'string' && aiTypo.pairingReasoning.trim()
                  ? aiTypo.pairingReasoning.trim().slice(0, 400)
                  : undefined,
              mobileGuidance:
                typeof aiTypo.mobileGuidance === 'string' && aiTypo.mobileGuidance.trim()
                  ? aiTypo.mobileGuidance.trim().slice(0, 400)
                  : undefined,
            }
          : {
              displayFont: aiDisplayFont || 'Plus Jakarta Sans',
              bodyFont: aiBodyFont || 'DM Sans',
              monoFont: aiMonoFont || 'JetBrains Mono',
              baseSizePx: aiBaseSizePx,
              scaleRatio: aiScaleRatio,
              scaleName:
                typeof aiTypo.scaleName === 'string' && aiTypo.scaleName.trim()
                  ? aiTypo.scaleName.trim().slice(0, 50)
                  : undefined,
              pairingReasoning:
                typeof aiTypo.pairingReasoning === 'string' && aiTypo.pairingReasoning.trim()
                  ? aiTypo.pairingReasoning.trim().slice(0, 400)
                  : undefined,
              mobileGuidance:
                typeof aiTypo.mobileGuidance === 'string' && aiTypo.mobileGuidance.trim()
                  ? aiTypo.mobileGuidance.trim().slice(0, 400)
                  : undefined,
            },
        source: 'ai',
      });

      const validTokenKeys = new Set<string>(ALL_SEMANTIC_TOKEN_KEYS);
      const aiReasoningMap = new Map<SemanticTokenKey, { summary: string; uxGuidance: string }>();

      if (Array.isArray(aiChoice.reasoning)) {
        for (const r of aiChoice.reasoning) {
          if (
            typeof r === 'object' &&
            r !== null &&
            validTokenKeys.has(String((r as Record<string, unknown>).tokenKey)) &&
            typeof (r as Record<string, unknown>).summary === 'string'
          ) {
            const rec = r as Record<string, unknown>;
            const tk = String(rec.tokenKey) as SemanticTokenKey;
            aiReasoningMap.set(tk, {
              summary: String(rec.summary).trim().slice(0, 400),
              uxGuidance:
                typeof rec.uxGuidance === 'string' && rec.uxGuidance.trim()
                  ? rec.uxGuidance.trim().slice(0, 400)
                  : '',
            });
          }
        }
      }

      const mergedReasoning: ColorReasoningItem[] = builtSystem.reasoning.map((item) => {
        const override = aiReasoningMap.get(item.tokenKey);
        if (!override || !override.summary) return item;
        return {
          ...item,
          summary: override.summary,
          uxGuidance: override.uxGuidance || item.uxGuidance,
        };
      });

      let hydrated = {
        ...builtSystem,
        reasoning: mergedReasoning,
      };
      if (typeof aiChoice.brandGradientPresetId === 'string') {
        hydrated = applySelectedGradientPreset(hydrated, aiChoice.brandGradientPresetId);
      }
      if (typeof aiChoice.heroGradientPresetId === 'string') {
        hydrated = applySelectedGradientPreset(hydrated, aiChoice.heroGradientPresetId);
      }

      const { system: verifiedSystem } = polishSystemWithQaEngine(hydrated);
      verifiedSystem.seeds = {
        ...verifiedSystem.seeds,
        usePrimary: useLockedPrimary,
        useSecondary: useLockedSecondary,
        useAccent: useLockedAccent,
      };

      res.json({ system: verifiedSystem });
    } catch (err: unknown) {
      const rawMessage =
        err instanceof Error ? err.message : 'Unexpected server error while generating design system.';

      const isTimeout = rawMessage.includes('TIMEOUT:');
      const isUnavailable =
        rawMessage.includes('503') ||
        rawMessage.includes('UNAVAILABLE') ||
        rawMessage.includes('high demand');
      const isRateLimited = rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED');
      const isAuthError = rawMessage.includes('403') || rawMessage.includes('API_KEY');

      const status = isTimeout ? 504 : isUnavailable ? 503 : isRateLimited ? 429 : isAuthError ? 403 : 500;
      const friendlyMessage = isTimeout
        ? 'AI design generation took longer than expected. Click Retry AI or use Instant OKLCH for immediate generation.'
        : isUnavailable
          ? 'The AI service is temporarily experiencing high demand even after automatic retries. Wait a few seconds and retry, or generate immediately with the Instant OKLCH Engine.'
          : isRateLimited
            ? 'API rate limit reached. Wait a moment and retry, or check your quota in Settings > Secrets.'
            : isAuthError
              ? 'Gemini API key was rejected. Check your API key in Settings > Secrets.'
              : 'Unable to generate the design system right now. Please try again or use the Instant OKLCH Engine.';

      console.error('[api/generate-system] error:', rawMessage);
      res.status(status).json({ error: friendlyMessage });
    }
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ChromaSpec server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
