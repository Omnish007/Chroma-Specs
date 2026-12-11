import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createChromaSpecMcpServer, MCP_TOOL_CATALOG } from './src/mcp/serverFactory.ts';
import { sharedDesignSystemStore } from './src/mcp/systemStore.ts';
import {
  generateStandaloneHtmlPreview,
  slugifyFilename,
} from './src/utils/htmlPreviewGenerator.ts';
import { DESIGN_SYSTEM_ARCHITECT_BRAIN } from './src/utils/architectBrain.ts';
import { isValidHex, normalizeHex } from './src/utils/colorEngine.ts';
import { sanitizeFontFamilyName } from './src/utils/fontLoader.ts';
import { parseChromaSpecLockfile } from './src/utils/tokenWorkflow.ts';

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

const DESIGN_SYSTEM_INSTRUCTION = DESIGN_SYSTEM_ARCHITECT_BRAIN;

const modePaletteSchema = {
  type: Type.OBJECT,
  properties: {
    primary: { type: Type.STRING },
    primaryHover: { type: Type.STRING },
    primaryActive: { type: Type.STRING },
    onPrimary: { type: Type.STRING },
    primaryText: { type: Type.STRING },
    primarySubtle: { type: Type.STRING },
    primaryBorder: { type: Type.STRING },
    secondary: { type: Type.STRING },
    secondaryHover: { type: Type.STRING },
    secondaryActive: { type: Type.STRING },
    onSecondary: { type: Type.STRING },
    secondaryText: { type: Type.STRING },
    secondarySubtle: { type: Type.STRING },
    secondaryBorder: { type: Type.STRING },
    accent: { type: Type.STRING },
    accentHover: { type: Type.STRING },
    accentActive: { type: Type.STRING },
    onAccent: { type: Type.STRING },
    accentText: { type: Type.STRING },
    accentSubtle: { type: Type.STRING },
    accentBorder: { type: Type.STRING },
    bgCanvas: { type: Type.STRING },
    bgSubtle: { type: Type.STRING },
    bgSurface: { type: Type.STRING },
    bgElevated: { type: Type.STRING },
    bgMuted: { type: Type.STRING },
    textPrimary: { type: Type.STRING },
    textSecondary: { type: Type.STRING },
    textMuted: { type: Type.STRING },
    textDisabled: { type: Type.STRING },
    textInverse: { type: Type.STRING },
    borderSubtle: { type: Type.STRING },
    borderDefault: { type: Type.STRING },
    borderStrong: { type: Type.STRING },
    focusRing: { type: Type.STRING },
    success: { type: Type.STRING },
    successSubtle: { type: Type.STRING },
    successBorder: { type: Type.STRING },
    successText: { type: Type.STRING },
    onSuccess: { type: Type.STRING },
    warning: { type: Type.STRING },
    warningSubtle: { type: Type.STRING },
    warningBorder: { type: Type.STRING },
    warningText: { type: Type.STRING },
    onWarning: { type: Type.STRING },
    error: { type: Type.STRING },
    errorSubtle: { type: Type.STRING },
    errorBorder: { type: Type.STRING },
    errorText: { type: Type.STRING },
    onError: { type: Type.STRING },
    info: { type: Type.STRING },
    infoSubtle: { type: Type.STRING },
    infoBorder: { type: Type.STRING },
    infoText: { type: Type.STRING },
    onInfo: { type: Type.STRING },
  },
  required: [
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
  ],
};

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING, description: 'Concise, memorable design system title (2-3 words).' },
    strategySummary: {
      type: Type.STRING,
      description: '2-3 sentence executive summary explaining the palette mood, OKLCH neutral temperature, dark-mode philosophy, and UX direction for this product.',
    },
    light: modePaletteSchema,
    dark: modePaletteSchema,
    typography: {
      type: Type.OBJECT,
      properties: {
        displayFont: { type: Type.STRING },
        bodyFont: { type: Type.STRING },
        monoFont: { type: Type.STRING },
        baseSizePx: { type: Type.INTEGER },
        scaleRatio: { type: Type.NUMBER },
        scaleName: { type: Type.STRING },
        pairingReasoning: { type: Type.STRING },
        mobileGuidance: { type: Type.STRING },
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
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          role: { type: Type.STRING },
          category: { type: Type.STRING },
          tokenKey: { type: Type.STRING },
          summary: { type: Type.STRING },
          lightModeLogic: { type: Type.STRING },
          darkModeLogic: { type: Type.STRING },
          uxGuidance: { type: Type.STRING },
        },
        required: [
          'role',
          'category',
          'tokenKey',
          'summary',
          'lightModeLogic',
          'darkModeLogic',
          'uxGuidance',
        ],
      },
    },
  },
  required: ['name', 'strategySummary', 'light', 'dark', 'typography', 'reasoning'],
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

Generate the complete Light & Dark production semantic token system (including decoupled primary/primaryText, secondary/secondaryText, accent/accentText), typography specification, and deep, product-specific reasoning for all 11 core color roles (primary, primaryText, secondary, accent, bgCanvas, textPrimary, borderDefault, error, warning, success, info). Use exact tokenKey values from that list and category values strictly from: "Brand", "Neutral Surface", "Typography", "Borders & Focus", "Semantic Feedback".`;

      const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

      const isTransientError = (msg: string) =>
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand') ||
        msg.includes('overloaded') ||
        msg.includes('500') ||
        msg.includes('INTERNAL');

      const modelPlan: Array<{ model: string; retryDelayMs: number }> = [
        { model: 'gemini-4-hydrogen', retryDelayMs: 1200 },
        { model: 'gemini-4-hydrogen', retryDelayMs: 1800 },
        { model: 'gemini-3.5-flash-lite', retryDelayMs: 1200 },
        { model: 'gemini-3.5-flash-lite', retryDelayMs: 0 },
      ];

      let rawText = '';
      let lastError: unknown = null;

      for (let i = 0; i < modelPlan.length; i++) {
        const step = modelPlan[i];
        try {
          const response = await ai.models.generateContent({
            model: step.model,
            contents: userPrompt,
            config: {
              systemInstruction: DESIGN_SYSTEM_INSTRUCTION,
              responseMimeType: 'application/json',
              responseSchema,
            },
          });

          const text = (response.text ?? '').trim();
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

      const parsed = JSON.parse(rawText);
      res.json({ system: parsed });
    } catch (err: unknown) {
      const rawMessage =
        err instanceof Error ? err.message : 'Unexpected server error while generating design system.';

      let extracted = rawMessage;
      try {
        const jsonStart = rawMessage.indexOf('{');
        if (jsonStart !== -1) {
          const parsedErr = JSON.parse(rawMessage.slice(jsonStart));
          if (typeof parsedErr?.error?.message === 'string') {
            extracted = parsedErr.error.message;
          }
        }
      } catch {
        // Keep rawMessage
      }

      const isUnavailable =
        rawMessage.includes('503') ||
        rawMessage.includes('UNAVAILABLE') ||
        rawMessage.includes('high demand');
      const isRateLimited = rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED');
      const isAuthError = rawMessage.includes('403') || rawMessage.includes('API_KEY');

      const status = isUnavailable ? 503 : isRateLimited ? 429 : isAuthError ? 403 : 500;
      const friendlyMessage = isUnavailable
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
