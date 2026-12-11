import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createChromaSpecMcpServer, MCP_TOOL_CATALOG } from './serverFactory';
import { DesignSystemStore } from './systemStore';

async function createConnectedTestHarness() {
  const store = new DesignSystemStore(16);
  const server = createChromaSpecMcpServer({
    store,
    baseUrl: 'https://chromaspec.test',
  });
  const client = new Client({ name: 'test-agent-client', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  return {
    store,
    server,
    client,
    close: async () => {
      await Promise.all([client.close(), server.close()]);
    },
  };
}

function parseToolText(result: Awaited<ReturnType<Client['callTool']>>): string {
  const content = result.content as Array<{ type: string; text?: string }>;
  assert.ok(Array.isArray(content) && content.length > 0);
  assert.equal(content[0].type, 'text');
  return content[0].text ?? '';
}

test('MCP server exposes all 24 tools, resources, and prompts cleanly', async () => {
  const { client, close } = await createConnectedTestHarness();
  try {
    const toolsRes = await client.listTools();
    const toolNames = toolsRes.tools.map((t) => t.name).sort();
    assert.equal(toolNames.length, 24);
    assert.deepEqual(toolNames, [...MCP_TOOL_CATALOG].sort());

    const resourcesRes = await client.listResources();
    assert.ok(resourcesRes.resources.some((r) => r.uri === 'chromaspec://catalog'));
    assert.ok(resourcesRes.resources.some((r) => r.uri === 'chromaspec://systems'));

    const promptsRes = await client.listPrompts();
    const promptNames = promptsRes.prompts.map((p) => p.name);
    assert.ok(promptNames.includes('architect_design_system'));
    assert.ok(promptNames.includes('audit_and_fix_palette'));

    const promptPayload = await client.getPrompt({
      name: 'architect_design_system',
      arguments: {
        projectBrief: 'Modern EdTech cohort learning web app',
        primaryHex: '#2563EB',
      },
    });
    assert.equal(promptPayload.messages.length, 1);
  } finally {
    await close();
  }
});

test('End-to-end MCP agent workflow: generate, edit, break & fix WCAG/QA, typography, regenerate, export, preview, delete', async () => {
  const { client, close } = await createConnectedTestHarness();
  try {
    // 1. Catalog discovery
    const catalogRes = await client.callTool({ name: 'list_catalog_options', arguments: {} });
    const catalog = JSON.parse(parseToolText(catalogRes));
    assert.equal(catalog.semanticTokenKeys.length, 55);
    assert.ok(catalog.fontPairings.length >= 5);

    // 2. Generate design system with pre-selected seeds
    const genRes = await client.callTool({
      name: 'generate_design_system',
      arguments: {
        projectBrief:
          'Interactive EdTech coding academy and university cohort platform with quizzes and instructor dashboards.',
        name: 'Cohort Academy',
        platform: 'web-mobile',
        mood: 'vibrant',
        primaryHex: '#2563EB',
        secondaryHex: '#0D9488',
        autoPolish: true,
      },
    });
    assert.notEqual(genRes.isError, true);
    const created = JSON.parse(parseToolText(genRes));
    assert.ok(typeof created.systemId === 'string' && created.systemId.startsWith('cs-cohort-academy-'));
    assert.equal(created.qaSummary.passCount, 10);
    assert.equal(created.wcagSummary.overallPassAA, 40);
    assert.ok(created.links.previewUrl.startsWith('https://chromaspec.test/api/preview/'));

    const systemId: string = created.systemId;

    // 3. List & Get design systems
    const listRes = await client.callTool({ name: 'list_design_systems', arguments: {} });
    const listed = JSON.parse(parseToolText(listRes));
    assert.equal(listed.count, 1);
    assert.equal(listed.systems[0].id, systemId);

    const getTokensRes = await client.callTool({
      name: 'get_design_system',
      arguments: { systemId, section: 'tokens' },
    });
    const tokensData = JSON.parse(parseToolText(getTokensRes));
    assert.ok(tokensData.light.primary.startsWith('#'));
    assert.ok(tokensData.dark.bgCanvas.startsWith('#'));

    // 4. Intentionally break dark primaryText contrast via edit_color_tokens
    const editRes = await client.callTool({
      name: 'edit_color_tokens',
      arguments: {
        systemId,
        edits: [
          { mode: 'dark', token: 'primaryText', hex: '#1C2230' },
          { mode: 'dark', token: 'bgCanvas', hex: '#000000' },
        ],
      },
    });
    assert.notEqual(editRes.isError, true);

    // 5. Audit WCAG detects the failure
    const failAuditRes = await client.callTool({
      name: 'audit_wcag_contrast',
      arguments: { systemId, mode: 'dark', onlyFailingAA: true },
    });
    const failAudit = JSON.parse(parseToolText(failAuditRes));
    assert.ok(failAudit.items.some((i: { id: string }) => i.id === 'dark-primary-link-surface'));

    // 6. Surgically fix just dark-primary-link-surface via fix_single_contrast_pair
    const singleFixRes = await client.callTool({
      name: 'fix_single_contrast_pair',
      arguments: { systemId, pairId: 'dark-primary-link-surface', targetLevel: 'AA' },
    });
    const singleFix = JSON.parse(parseToolText(singleFixRes));
    assert.equal(singleFix.report.alreadyCompliant, false);
    assert.equal(singleFix.report.changes[0].token, 'primaryText');

    // 7. Run Color Theory QA (detects pure black #000000 canvas) -> Auto-polish restores 10/10
    const qaBeforeRes = await client.callTool({
      name: 'run_color_theory_qa',
      arguments: { systemId },
    });
    const qaBefore = JSON.parse(parseToolText(qaBeforeRes));
    assert.ok(qaBefore.report.passCount < 10);

    const polishRes = await client.callTool({
      name: 'auto_polish_qa',
      arguments: { systemId },
    });
    const polished = JSON.parse(parseToolText(polishRes));
    assert.equal(polished.qaSummary.passCount, 10);

    // 8. Optimize to WCAG AAA
    const aaaRes = await client.callTool({
      name: 'optimize_wcag_contrast',
      arguments: { systemId, targetLevel: 'AAA' },
    });
    const aaaData = JSON.parse(parseToolText(aaaRes));
    assert.equal(aaaData.wcagSummary.overallPassAA, 40);
    assert.ok(aaaData.wcagSummary.lightPassAAA + aaaData.wcagSummary.darkPassAAA >= 36);

    // 9. Update typography
    const typoRes = await client.callTool({
      name: 'update_typography',
      arguments: {
        systemId,
        pairingId: 'fraunces-jakarta',
        baseSizePx: 16,
        scaleRatio: 1.333,
      },
    });
    const typoData = JSON.parse(parseToolText(typoRes));
    assert.equal(typoData.typography.displayFont, 'Fraunces');
    assert.ok(typoData.scaleSteps.length >= 6);

    // 10. Check custom contrast pair utility
    const contrastRes = await client.callTool({
      name: 'check_color_contrast',
      arguments: {
        foregroundHex: '#94A3B8',
        backgroundHex: '#FFFFFF',
        targetRatio: 4.5,
      },
    });
    const contrastData = JSON.parse(parseToolText(contrastRes));
    assert.equal(contrastData.meetsTarget, false);
    assert.ok(contrastData.suggestedContrast.ratio >= 4.5);

    // 11. Export artifacts (all + markdown + tailwind + css)
    const exportAllRes = await client.callTool({
      name: 'export_design_artifacts',
      arguments: { systemId, format: 'all' },
    });
    const exported = JSON.parse(parseToolText(exportAllRes));
    assert.ok(exported.markdownSpec.includes('# Cohort Academy'));
    assert.ok(exported.tailwindConfig.includes('darkMode'));
    assert.ok(exported.cssVariables.includes('--color-primary:'));

    // 12. Generate standalone interactive HTML preview
    const previewRes = await client.callTool({
      name: 'generate_html_preview',
      arguments: { systemId, initialMode: 'light', includeHtml: true },
    });
    const previewData = JSON.parse(parseToolText(previewRes));
    assert.ok(previewData.html.startsWith('<!doctype html>'));
    assert.ok(previewData.html.includes('Cohort Academy'));

    // 13. Read MCP Resource templates for the created system
    const specResource = await client.readResource({
      uri: `chromaspec://system/${encodeURIComponent(systemId)}/spec.md`,
    });
    assert.ok((specResource.contents[0] as { text: string }).text.includes('# Cohort Academy'));

    const htmlResource = await client.readResource({
      uri: `chromaspec://system/${encodeURIComponent(systemId)}/preview.html`,
    });
    assert.ok((htmlResource.contents[0] as { text: string }).text.includes('<!doctype html>'));

    // 14. Regenerate variation
    const regenRes = await client.callTool({
      name: 'regenerate_variation',
      arguments: { systemId, variation: 42 },
    });
    const regenerated = JSON.parse(parseToolText(regenRes));
    assert.equal(regenerated.systemId, systemId);
    assert.equal(regenerated.qaSummary.passCount, 10);

    // 15. Validation error on invalid hex
    const badHexRes = await client.callTool({
      name: 'generate_design_system',
      arguments: {
        projectBrief: 'Invalid hex test project',
        primaryHex: 'not-a-color',
      },
    });
    assert.equal(badHexRes.isError, true);

    // 16. Delete system
    const delRes = await client.callTool({
      name: 'delete_design_system',
      arguments: { systemId },
    });
    const delData = JSON.parse(parseToolText(delRes));
    assert.equal(delData.deleted, true);
    assert.equal(delData.remainingCount, 0);
  } finally {
    await close();
  }
});

test('Caller-LLM MCP workflow: get_architect_brain -> commit_ai_designed_system (custom fonts + 8 gradients) -> select_gradient_preset', async () => {
  const { client, close } = await createConnectedTestHarness();
  try {
    // 1. Fetch ChromaSpec Architect Brain (uses zero server LLM quota)
    const brainRes = await client.callTool({
      name: 'get_architect_brain',
      arguments: {
        projectBrief: 'AI-native university EdTech cohort workspace with live code labs',
        platform: 'web-mobile',
        mood: 'vibrant',
        primaryHex: '#2563EB',
        secondaryHex: '#0D9488',
        displayFont: 'Space Grotesk',
        bodyFont: 'Work Sans',
        monoFont: 'Fira Code',
      },
    });
    assert.notEqual(brainRes.isError, true);
    const brain = JSON.parse(parseToolText(brainRes));
    assert.equal(brain.mode, 'caller-llm-reasoning');
    assert.equal(brain.zeroServerLlmTokens, true);
    assert.equal(brain.nextToolToCall, 'commit_ai_designed_system');
    assert.equal(brain.availableGradientPresetIds.length, 8);
    assert.ok(
      typeof brain.architectSystemInstruction === 'string' &&
        brain.architectSystemInstruction.length > 500,
    );
    assert.ok(brain.briefTaskPrompt.includes('Space Grotesk'));

    // 2. Caller LLM commits its own reasoned system with unrestricted custom Google Fonts & gradient preset
    const commitRes = await client.callTool({
      name: 'commit_ai_designed_system',
      arguments: {
        name: 'Nova Cohort Lab',
        projectBrief: 'AI-native university EdTech cohort workspace with live code labs',
        platform: 'web-mobile',
        mood: 'vibrant',
        strategySummary:
          'Cobalt primary paired with studio teal secondary and warm amber accents over midnight slate dark elevation.',
        primaryHex: '#2563EB',
        secondaryHex: '#0D9488',
        accentHex: '#D97706',
        gradientPresetId: 'velvet-depth',
        typography: {
          displayFont: 'Space Grotesk',
          bodyFont: 'Work Sans',
          monoFont: 'Fira Code',
          baseSizePx: 16,
          scaleRatio: 1.25,
          scaleName: 'Major Third (1.250)',
          pairingReasoning: 'Geometric technical display paired with clean humanist body legibility.',
        },
        reasoning: [
          {
            role: 'Primary Brand Fill',
            category: 'Brand',
            tokenKey: 'primary',
            summary: 'Cobalt-indigo conveys educational trust and crisp primary action focus.',
            lightModeLogic: 'Maintains >= 4.5:1 white text contrast on light cards.',
            darkModeLogic: 'Lifted in OKLCH lightness for crisp visibility on midnight slate.',
            uxGuidance: 'Reserve for primary enrollment and submission CTAs.',
          },
        ],
        autoPolish: true,
      },
    });
    assert.notEqual(commitRes.isError, true);
    const committed = JSON.parse(parseToolText(commitRes));
    assert.equal(committed.source, 'caller-llm-verified-by-chromaspec');
    assert.equal(committed.typography.displayFont, 'Space Grotesk');
    assert.equal(committed.typography.bodyFont, 'Work Sans');
    assert.equal(committed.typography.monoFont, 'Fira Code');
    assert.equal(committed.gradientSummary.selectedGradientId, 'velvet-depth');
    assert.equal(committed.gradientSummary.availablePresetIds.length, 8);
    assert.equal(committed.qaSummary.passCount, 10);
    assert.equal(committed.wcagSummary.overallPassAA, 40);

    const systemId: string = committed.systemId;

    // 3. Switch active gradient preset via select_gradient_preset
    const gradRes = await client.callTool({
      name: 'select_gradient_preset',
      arguments: {
        systemId,
        gradientPresetId: 'harmonic-horizon',
      },
    });
    assert.notEqual(gradRes.isError, true);
    const gradData = JSON.parse(parseToolText(gradRes));
    assert.equal(gradData.selectedGradientId, 'harmonic-horizon');
    assert.equal(gradData.presets.light.length, 8);
    assert.equal(gradData.presets.dark.length, 8);

    // 4. Verify CSS export & standalone HTML preview contain all 8 OKLCH gradients and custom fonts
    const cssRes = await client.callTool({
      name: 'export_design_artifacts',
      arguments: { systemId, format: 'css' },
    });
    const cssText = parseToolText(cssRes);
    assert.ok(cssText.includes('--gradient-velvet-depth:'));
    assert.ok(cssText.includes('--gradient-harmonic-horizon:'));
    assert.ok(cssText.includes('Space Grotesk'));

    const previewRes = await client.callTool({
      name: 'generate_html_preview',
      arguments: { systemId, initialMode: 'light', includeHtml: true },
    });
    const preview = JSON.parse(parseToolText(previewRes));
    assert.ok(preview.html.includes('Perceptual OKLCH Gradient Suite'));
    assert.ok(preview.html.includes('Space Grotesk'));
    assert.ok(preview.html.includes('Work Sans'));
  } finally {
    await close();
  }
});

test('MCP v1.2 features: neutralTemperature, decoupled brand/hero gradients, update_metadata_and_reasoning, derive_palette_from_colors, DTCG JSON, and safe disk export', async () => {
  const { client, close } = await createConnectedTestHarness();
  const tmpDirName = `.tmp-mcp-export-test-${Date.now()}`;
  const tmpDirAbs = path.resolve(process.cwd(), tmpDirName);

  try {
    // 1. derive_palette_from_colors extracts warm editorial palette from sampled hexes
    const derivedRes = await client.callTool({
      name: 'derive_palette_from_colors',
      arguments: {
        colors: ['#0F766E', '#D97706', '#1E3A8A', '#F7F4EE'],
        projectBrief: 'Editorial wedding photography studio and private gallery',
        name: 'Atelier Lumina',
        mood: 'editorial',
        autoPolish: true,
      },
    });
    assert.notEqual(derivedRes.isError, true);
    const derivedData = JSON.parse(parseToolText(derivedRes));
    assert.equal(derivedData.neutralTemperature, 'warm');
    assert.equal(derivedData.qaSummary.passCount, 10);
    assert.equal(derivedData.qaSummary.neutralFamily, 'Warm Obsidian Stone');

    const systemId: string = derivedData.systemId;

    // 2. Decoupled select_gradient_preset: setting spotlight-hero must NOT overwrite --gradient-brand
    const gradBefore = await client.callTool({
      name: 'select_gradient_preset',
      arguments: { systemId, brandGradientPresetId: 'velvet-depth' },
    });
    const gradBeforeData = JSON.parse(parseToolText(gradBefore));
    const brandCssBefore = gradBeforeData.activeGradients.light.brand;

    const gradHero = await client.callTool({
      name: 'select_gradient_preset',
      arguments: { systemId, gradientPresetId: 'spotlight-hero' },
    });
    const gradHeroData = JSON.parse(parseToolText(gradHero));
    assert.equal(gradHeroData.selectedBrandGradientId, 'velvet-depth');
    assert.equal(gradHeroData.selectedHeroGradientId, 'spotlight-hero');
    assert.equal(gradHeroData.activeGradients.light.brand, brandCssBefore);
    assert.notEqual(gradHeroData.activeGradients.light.hero, brandCssBefore);

    // 3. update_metadata_and_reasoning syncs copy & switches neutralTemperature without recreating system
    const updateMetaRes = await client.callTool({
      name: 'update_metadata_and_reasoning',
      arguments: {
        systemId,
        strategySummary: 'Synced architectural narrative matching calibrated OKLCH hexes.',
        neutralTemperature: 'cool',
        reasoning: [
          {
            role: 'Primary Brand Fill',
            category: 'Brand',
            tokenKey: 'primary',
            summary: 'Updated rationale matching calibrated primary.',
          },
        ],
      },
    });
    assert.notEqual(updateMetaRes.isError, true);
    const updatedMeta = JSON.parse(parseToolText(updateMetaRes));
    assert.equal(updatedMeta.systemId, systemId);
    assert.equal(updatedMeta.neutralTemperature, 'cool');
    assert.ok(updatedMeta.strategySummary.includes('Synced architectural narrative'));

    // 4. get_design_system accepts "all", "foundation", and "dataViz"
    const foundationRes = await client.callTool({
      name: 'get_design_system',
      arguments: { systemId, section: 'foundation' },
    });
    const foundationData = JSON.parse(parseToolText(foundationRes));
    assert.equal(foundationData.foundation.spacing['4'], '1rem');

    const vizRes = await client.callTool({
      name: 'get_design_system',
      arguments: { systemId, section: 'dataViz' },
    });
    const vizData = JSON.parse(parseToolText(vizRes));
    assert.equal(vizData.dataViz.light.categorical.length, 8);

    const allGetRes = await client.callTool({
      name: 'get_design_system',
      arguments: { systemId, section: 'all' },
    });
    assert.notEqual(allGetRes.isError, true);

    // 5. export_design_artifacts format: "dtcg" and "all" (with dtcgJson + systemJson)
    const dtcgRes = await client.callTool({
      name: 'export_design_artifacts',
      arguments: { systemId, format: 'dtcg' },
    });
    const dtcgParsed = JSON.parse(parseToolText(dtcgRes));
    assert.equal(dtcgParsed.color.light.primary.$type, 'color');

    const dtcgResource = await client.readResource({
      uri: `chromaspec://system/${encodeURIComponent(systemId)}/tokens.dtcg.json`,
    });
    assert.ok((dtcgResource.contents[0] as { text: string }).text.includes('"$type": "color"'));

    const allExportRes = await client.callTool({
      name: 'export_design_artifacts',
      arguments: { systemId, format: 'all' },
    });
    const allExported = JSON.parse(parseToolText(allExportRes));
    assert.ok(allExported.dtcgJson && allExported.systemJson);

    // 6. Safe workspace-confined disk writes & traversal rejection
    const diskExportRes = await client.callTool({
      name: 'export_design_artifacts',
      arguments: { systemId, format: 'all', outputDir: tmpDirName },
    });
    assert.notEqual(diskExportRes.isError, true);
    const diskExport = JSON.parse(parseToolText(diskExportRes));
    assert.equal(diskExport.writtenToDisk, true);
    assert.equal(diskExport.writtenFiles.length, 9);
    assert.ok(fs.existsSync(path.join(tmpDirAbs, 'tokens.css')));
    assert.ok(fs.existsSync(path.join(tmpDirAbs, 'theme-v4.css')));
    assert.ok(fs.existsSync(path.join(tmpDirAbs, 'shadcn-theme.css')));
    assert.ok(fs.existsSync(path.join(tmpDirAbs, 'ChromaSpecTokens.swift')));
    assert.ok(fs.existsSync(path.join(tmpDirAbs, 'ChromaSpecTheme.kt')));
    assert.ok(fs.existsSync(path.join(tmpDirAbs, 'tokens.dtcg.json')));

    const diskPreviewRes = await client.callTool({
      name: 'generate_html_preview',
      arguments: { systemId, outputDir: tmpDirName },
    });
    assert.notEqual(diskPreviewRes.isError, true);
    const diskPreview = JSON.parse(parseToolText(diskPreviewRes));
    assert.equal(diskPreview.writtenToDisk, true);
    assert.equal(diskPreview.html, undefined, 'Should omit inline html by default when writing to disk');
    assert.ok(fs.existsSync(diskPreview.writtenFile.path));

    // Reject path traversal outside workspace with structured errorCode
    const traversalRes = await client.callTool({
      name: 'export_design_artifacts',
      arguments: { systemId, format: 'css', outputDir: '../../etc' },
    });
    assert.equal(traversalRes.isError, true);
    const traversalErr = JSON.parse(parseToolText(traversalRes));
    assert.equal(traversalErr.errorCode, 'PATH_TRAVERSAL_BLOCKED');

    const previewTraversalRes = await client.callTool({
      name: 'generate_html_preview',
      arguments: { systemId, outputPath: '../escape.html' },
    });
    assert.equal(previewTraversalRes.isError, true);
  } finally {
    fs.rmSync(tmpDirAbs, { recursive: true, force: true });
    await close();
  }
});

test('MCP v1.3 features: modern CSS/Tailwind v4/shadcn/SwiftUI/Compose/Lockfile exports, import_design_system, audit_existing_tokens, scan_color_drift, and structured errorCode', async () => {
  const { client, close } = await createConnectedTestHarness();
  const tmpDirName = `.tmp-mcp-v13-test-${Date.now()}`;
  const tmpDirAbs = path.resolve(process.cwd(), tmpDirName);

  try {
    // 1. Structured errorCode on missing system
    const missingRes = await client.callTool({
      name: 'get_design_system',
      arguments: { systemId: 'nonexistent-system-id' },
    });
    assert.equal(missingRes.isError, true);
    const missingErr = JSON.parse(parseToolText(missingRes));
    assert.equal(missingErr.ok, false);
    assert.equal(missingErr.errorCode, 'SYSTEM_NOT_FOUND');

    // 2. Create system and verify modern exports
    const genRes = await client.callTool({
      name: 'generate_design_system',
      arguments: {
        projectBrief: 'Institutional financial analytics dashboard for web and native mobile apps.',
        name: 'Vanguard Ledger',
        platform: 'web-mobile',
        mood: 'institutional',
        primaryHex: '#0F4C5C',
        autoPolish: true,
      },
    });
    const created = JSON.parse(parseToolText(genRes));
    const systemId: string = created.systemId;
    assert.equal(created.wcagSummary.overallPassAA, 40);
    assert.equal(created.qaSummary.cvdTotalPairs, 10);

    const [tw4Res, shadcnRes, swiftRes, composeRes, inlineRes, lockRes] = await Promise.all([
      client.callTool({ name: 'export_design_artifacts', arguments: { systemId, format: 'tailwind-v4' } }),
      client.callTool({ name: 'export_design_artifacts', arguments: { systemId, format: 'shadcn' } }),
      client.callTool({ name: 'export_design_artifacts', arguments: { systemId, format: 'swiftui' } }),
      client.callTool({ name: 'export_design_artifacts', arguments: { systemId, format: 'compose' } }),
      client.callTool({ name: 'export_design_artifacts', arguments: { systemId, format: 'inline-style' } }),
      client.callTool({ name: 'export_design_artifacts', arguments: { systemId, format: 'lockfile' } }),
    ]);

    assert.ok(parseToolText(tw4Res).includes('@theme'));
    assert.ok(parseToolText(shadcnRes).includes('--background:'));
    assert.ok(parseToolText(swiftRes).includes('import SwiftUI'));
    assert.ok(parseToolText(composeRes).includes('lightColorScheme'));
    assert.ok(parseToolText(inlineRes).includes('<style id="chromaspec-tokens">'));
    const lockfileJson = parseToolText(lockRes);
    assert.ok(lockfileJson.includes('"lockfileVersion": "1.3.0"'));

    // 3. Round-trip import_design_system with exact safe overrideId
    const importRes = await client.callTool({
      name: 'import_design_system',
      arguments: { lockfileJson, overrideId: 'reimported-ledger' },
    });
    assert.notEqual(importRes.isError, true);
    const imported = JSON.parse(parseToolText(importRes));
    assert.equal(imported.imported, true);
    assert.equal(imported.systemId, 'reimported-ledger');
    assert.equal(imported.wcagSummary.overallPassAA, 40);

    // 4. audit_existing_tokens on brownfield low-contrast CSS
    const brownfieldRes = await client.callTool({
      name: 'audit_existing_tokens',
      arguments: {
        name: 'Legacy CRM CSS',
        source: ':root { --color-primary: #38BDF8; --color-on-primary: #FFFFFF; --color-text-muted: #CBD5E1; --color-bg-surface: #FFFFFF; }',
        saveToStore: true,
        applyFixes: true,
      },
    });
    assert.notEqual(brownfieldRes.isError, true);
    const brownfield = JSON.parse(parseToolText(brownfieldRes));
    assert.equal(brownfield.detectedFormat, 'css');
    assert.ok(brownfield.beforeAudit.wcagPassAA < 40);
    assert.equal(brownfield.afterFixesAudit.wcagPassAA, 40);
    assert.ok(brownfield.suggestedPatchCount > 0);
    assert.ok(brownfield.savedSystem.systemId);

    // 5. scan_color_drift inside a safe temp dir + traversal check
    fs.mkdirSync(tmpDirAbs, { recursive: true });
    fs.writeFileSync(
      path.join(tmpDirAbs, 'Card.tsx'),
      `export const Card = () => <div style={{ color: '#0F4C5C' }}>Test</div>;\n`,
      'utf8',
    );
    const driftRes = await client.callTool({
      name: 'scan_color_drift',
      arguments: { systemId, directory: tmpDirName },
    });
    assert.notEqual(driftRes.isError, true);
    const drift = JSON.parse(parseToolText(driftRes));
    assert.equal(drift.totalFindings, 1);
    assert.equal(drift.findings[0].rawHex, '#0F4C5C');

    const badDriftRes = await client.callTool({
      name: 'scan_color_drift',
      arguments: { systemId, directory: '../../../etc' },
    });
    assert.equal(badDriftRes.isError, true);
    assert.equal(JSON.parse(parseToolText(badDriftRes)).errorCode, 'PATH_TRAVERSAL_BLOCKED');

    // 6. generate_design_system accepts Augmented Fourth scaleRatio 1.414
    const augFourthRes = await client.callTool({
      name: 'generate_design_system',
      arguments: {
        projectBrief: 'Editorial monograph publishing engine with wide dramatic display hierarchy.',
        name: 'Monograph Scale',
        scaleRatio: 1.414,
      },
    });
    assert.notEqual(augFourthRes.isError, true);

    // 7. Symlink read/write targets inside workspace must be rejected
    const targetFile = path.join(tmpDirAbs, 'real.txt');
    const symlinkPath = path.join(tmpDirAbs, 'link.css');
    fs.writeFileSync(targetFile, ':root { --color-primary: #1D4ED8; }', 'utf8');
    fs.symlinkSync(targetFile, symlinkPath);
    const relSymlink = path.relative(process.cwd(), symlinkPath);

    const symlinkWriteRes = await client.callTool({
      name: 'generate_html_preview',
      arguments: { systemId, outputPath: relSymlink },
    });
    assert.equal(symlinkWriteRes.isError, true);

    const symlinkReadRes = await client.callTool({
      name: 'audit_existing_tokens',
      arguments: { sourcePath: relSymlink },
    });
    assert.equal(symlinkReadRes.isError, true);

    // 8. Malformed percent-encoded resource URI returns clean MCP error instead of crashing with URIError
    await assert.rejects(
      () => client.readResource({ uri: 'chromaspec://systems/%ZZ-invalid' }),
      /not found|-32602/i,
    );
    const badCssUriRes = await client.readResource({ uri: 'chromaspec://systems/%ZZ-invalid/tokens.css' }).catch((e) => e);
    assert.ok(!(badCssUriRes instanceof URIError));
  } finally {
    fs.rmSync(tmpDirAbs, { recursive: true, force: true });
    await close();
  }
});
