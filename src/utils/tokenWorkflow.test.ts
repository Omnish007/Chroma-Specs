import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildDesignSystemFromSeeds } from './colorEngine';
import {
  parseChromaSpecLockfile,
  parseCssColorToHex,
  parseExistingTokensToDesignSystem,
  sanitizeBrandSvg,
  sanitizeCssTokenValue,
  serializeChromaSpecLockfile,
} from './tokenWorkflow';
import { polishSystemWithQaEngine, runColorTheoryQa } from './colorQaEngine';
import { scanWorkspaceForColorDrift } from '../mcp/driftScanner';

function createFixtureSystem() {
  return buildDesignSystemFromSeeds({
    name: 'Meridian Treasury',
    projectBrief: 'Institutional treasury analytics platform with crisp editorial clarity.',
    platform: 'web-saas',
    mood: 'institutional',
    neutralTemperature: 'warm',
    seeds: {
      primary: '#0F4C5C',
      usePrimary: true,
      secondary: '#8C5A2B',
      useSecondary: true,
      accent: '#C46D28',
      useAccent: true,
      harmony: 'auto',
    },
  });
}

test('serializeChromaSpecLockfile and parseChromaSpecLockfile round-trip cleanly', () => {
  const original = createFixtureSystem();
  const serialized = serializeChromaSpecLockfile(original);
  const parsed = parseChromaSpecLockfile(serialized);

  assert.equal(parsed.migratedFromVersion, '1.3.0');
  assert.equal(parsed.backfilledTokens.length, 0);
  assert.equal(parsed.system.name, original.name);
  assert.equal(parsed.system.light.primary, original.light.primary);
  assert.equal(parsed.system.light.primaryBorder, original.light.primaryBorder);
  assert.equal(parsed.system.dark.accentActive, original.dark.accentActive);
  assert.ok(parsed.system.alphaScales?.light.primaryAlpha.a9);
});

test('parseChromaSpecLockfile backfills v1.1 systems missing the 6 new symmetric tokens and alpha scales', () => {
  const original = createFixtureSystem();
  const legacyLight = { ...original.light } as Record<string, unknown>;
  const legacyDark = { ...original.dark } as Record<string, unknown>;
  for (const key of [
    'primaryBorder',
    'secondaryActive',
    'secondaryBorder',
    'accentHover',
    'accentActive',
    'accentBorder',
  ]) {
    delete legacyLight[key];
    delete legacyDark[key];
  }

  const legacyLockfile = JSON.stringify({
    lockfileVersion: '1.1.0',
    system: {
      id: 'legacy-1',
      name: 'Legacy v1.1 System',
      projectBrief: 'Older export without v1.3 tokens.',
      platform: 'web-saas',
      mood: 'technical',
      light: legacyLight,
      dark: legacyDark,
    },
  });

  const parsed = parseChromaSpecLockfile(legacyLockfile);
  assert.equal(parsed.migratedFromVersion, '1.1.0');
  assert.equal(parsed.backfilledTokens.length, 12);
  assert.match(parsed.system.light.primaryBorder, /^#[0-9A-F]{6}$/);
  assert.match(parsed.system.dark.accentHover, /^#[0-9A-F]{6}$/);
  assert.ok(parsed.system.alphaScales?.dark.glassSurface);
});

test('parseChromaSpecLockfile rejects malformed JSON or missing palettes', () => {
  assert.throws(() => parseChromaSpecLockfile('{broken json'), /Invalid JSON lockfile/);
  assert.throws(() => parseChromaSpecLockfile('{"foo":"bar"}'), /light.*dark/i);
});

test('parseExistingTokensToDesignSystem reverse-audits CSS with low-contrast defects and generates surgical patches', () => {
  const brownfieldCss = `
    :root {
      --color-primary: #38BDF8;
      --color-on-primary: #FFFFFF;
      --color-bg-canvas: #FFFFFF;
      --color-bg-surface: #FFFFFF;
      --color-text-primary: #111827;
      --color-text-muted: #CBD5E1;
      --color-border-default: #F1F5F9;
    }
    .dark {
      --color-primary: #1E3A8A;
      --color-bg-canvas: #090D16;
      --color-bg-surface: #111827;
      --color-text-primary: #F8FAFC;
    }
  `;

  const result = parseExistingTokensToDesignSystem({
    source: brownfieldCss,
    format: 'auto',
    name: 'Legacy App CSS',
  });

  assert.equal(result.detectedFormat, 'css');
  assert.ok(result.extractedCount >= 9);
  assert.equal(result.system.light.primary, '#38BDF8');
  assert.equal(result.system.light.textMuted, '#CBD5E1');
  // Original brownfield CSS has failing pairs (light cyan button with white text, low-contrast muted text & border)
  assert.ok(result.wcagAudit.overallPassAA < result.wcagAudit.overallTotal);
  // Fixed system repairs WCAG compliance and produces surgical patch suggestions
  assert.equal(result.fixedWcagAudit.overallPassAA, result.fixedWcagAudit.overallTotal);
  assert.ok(result.suggestedPatches.length > 0);
});

test('parseExistingTokensToDesignSystem supports Tailwind v4 @theme and W3C DTCG JSON', () => {
  const twV4 = `
    @theme {
      --color-primary: #1D4ED8;
      --color-secondary: #0F766E;
      --color-accent: #D97706;
    }
  `;
  const twResult = parseExistingTokensToDesignSystem({ source: twV4, format: 'tailwind' });
  assert.equal(twResult.detectedFormat, 'tailwind');
  assert.equal(twResult.system.light.primary, '#1D4ED8');
  assert.equal(twResult.system.light.secondary, '#0F766E');

  const dtcg = JSON.stringify({
    color: {
      light: {
        primary: { $value: '#0F4C5C', $type: 'color' },
        bgCanvas: { $value: '#FAF8F5', $type: 'color' },
      },
      dark: {
        primary: { $value: '#5FB8C9', $type: 'color' },
        bgCanvas: { $value: '#0C1216', $type: 'color' },
      },
    },
  });
  const dtcgResult = parseExistingTokensToDesignSystem({ source: dtcg, format: 'auto' });
  assert.equal(dtcgResult.detectedFormat, 'dtcg');
  assert.equal(dtcgResult.system.light.primary, '#0F4C5C');
  assert.equal(dtcgResult.system.dark.bgCanvas, '#0C1216');
});

test('sanitizeBrandSvg neutralizes XSS payloads while preserving clean vector geometry', () => {
  const malicious = `
    <svg viewBox="0 0 32 32" onload="alert(1)">
      <script>alert('xss')</script>
      <foreignObject><iframe src="https://evil.test"></iframe></foreignObject>
      <a href="javascript:alert(1)"><circle cx="16" cy="16" r="10" fill="#0F4C5C" onclick="steal()" /></a>
      <path d="M4 16 L28 16" stroke="currentColor" stroke-width="2" />
    </svg>
  `;
  const safe = sanitizeBrandSvg(malicious);
  assert.ok(safe.includes('<svg'));
  assert.ok(safe.includes('<path'));
  assert.ok(!safe.includes('<script'));
  assert.ok(!safe.includes('onload'));
  assert.ok(!safe.includes('onclick'));
  assert.ok(!safe.includes('javascript:'));
  assert.ok(!safe.includes('foreignObject'));
  assert.ok(!safe.includes('iframe'));

  assert.equal(sanitizeBrandSvg('<script>alert(1)</script>'), '');
  const cleanedCss = sanitizeCssTokenValue('red; } body { background: url(javascript:x) }');
  assert.equal(cleanedCss.includes('javascript:'), false);
  assert.equal(cleanedCss.includes('url('), false);
  assert.equal(sanitizeCssTokenValue('vbscript:evil data:text/html behavior:url(x) -moz-binding:foo "\\bar"').includes('vbscript:'), false);
  assert.equal(sanitizeCssTokenValue('data:text/html,evil').includes('data:'), false);

  // Self-closing SMIL tags and mismatched/unclosed SVG tags must be stripped/neutralized
  const smilAndBroken = `<svg viewBox="0 0 24 24"><animate attributeName="x" from="0" to="10" /><set attributeName="fill" to="red" /><g><path d="M0 0 L24 24" /></svg>`;
  const safeSmil = sanitizeBrandSvg(smilAndBroken);
  assert.equal(safeSmil.toLowerCase().includes('<animate'), false);
  assert.equal(safeSmil.toLowerCase().includes('<set'), false);
  assert.ok(safeSmil.includes('<path'));
  // Unclosed <g> should be auto-closed before </svg>
  assert.ok(safeSmil.includes('</g>'));
});

test('parseCssColorToHex parses #RGB, #RRGGBB, #RRGGBBAA, rgb/rgba, hsl/hsla, and oklch()', () => {
  assert.equal(parseCssColorToHex('#0f8'), '#00FF88');
  assert.equal(parseCssColorToHex('#0F4C5CCC'), '#0F4C5C');
  assert.equal(parseCssColorToHex('rgb(15, 76, 92)'), '#0F4C5C');
  assert.equal(parseCssColorToHex('rgba(15 76 92 / 80%)'), '#0F4C5C');
  assert.equal(parseCssColorToHex('rgb(100%, 0%, 50%)'), '#FF0080');
  assert.equal(parseCssColorToHex('hsl(210, 100%, 50%)'), '#0080FF');
  assert.equal(parseCssColorToHex('hsla(0 100% 50% / 0.5)'), '#FF0000');
  const fromOklch = parseCssColorToHex('oklch(0.55 0.14 250)');
  assert.ok(fromOklch && /^#[0-9A-F]{6}$/.test(fromOklch));
  assert.equal(parseCssColorToHex('not-a-color'), null);
});

test('parseExistingTokensToDesignSystem maps --color-secondary-text accurately, parses nested prefers-color-scheme: dark, and skips @media print / .dark-dim', () => {
  const modernCss = `
    :root {
      --color-primary: oklch(0.42 0.09 210);
      --color-secondary: rgb(140, 90, 43);
      --color-secondary-text: #7A4B22;
      --color-text-secondary: #475569;
      --color-bg-canvas: #FAF8F5;
      --color-bg-surface: #FFFFFF;
      --color-text-primary: hsl(215 28% 12%);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --color-primary: #5FB8C9;
        --color-bg-canvas: #0D1114;
        --color-bg-surface: #141A1F;
        --color-text-primary: #F1F5F9;
      }
    }
    .dark-dim {
      --color-bg-canvas: #222B35;
    }
    @media print {
      :root {
        --color-bg-canvas: #FFFFFF;
        --color-text-primary: #000000;
      }
    }
  `;

  const res = parseExistingTokensToDesignSystem({ source: modernCss, format: 'css', name: 'Modern CSS Audit' });
  assert.equal(res.system.light.secondary, '#8C5A2B');
  assert.equal(res.system.light.secondaryText, '#7A4B22');
  assert.equal(res.system.light.textSecondary, '#475569');
  assert.equal(res.system.dark.primary, '#5FB8C9');
  assert.equal(res.system.dark.bgCanvas, '#0D1114'); // not overwritten by .dark-dim or @media print
  assert.equal(res.fixedWcagAudit.overallPassAA, 40);
  assert.equal(res.fixedQaReport.passCount, 10);
});

test('parseChromaSpecLockfile sanitizes untrusted gradients/shadows/typography and preserves brand & hero preset selections', () => {
  const { system: original } = polishSystemWithQaEngine(createFixtureSystem());
  const payload = JSON.parse(serializeChromaSpecLockfile(original));
  payload.system.selectedBrandGradientId = 'velvet-depth';
  payload.system.selectedHeroGradientId = 'spotlight-hero';
  payload.system.gradients.light.brand = 'linear-gradient(red, blue); } body { background: url(javascript:alert(1)) }';
  payload.system.typography.displayFont = 'Fraunces"; } body { display:none }';
  payload.system.typography.variableAxes = '"opsz" 72; } body { color:red }';

  const parsed = parseChromaSpecLockfile(JSON.stringify(payload));
  assert.equal(parsed.system.selectedBrandGradientId, 'velvet-depth');
  assert.equal(parsed.system.selectedHeroGradientId, 'spotlight-hero');
  assert.equal(parsed.system.gradients.light.brand.includes('javascript:'), false);
  assert.equal(parsed.system.gradients.light.brand.includes('}'), false);
  assert.equal(parsed.system.typography.displayFont.includes('}'), false);
  assert.equal(parsed.system.typography.variableAxes?.includes('}'), false);
  assert.equal(runColorTheoryQa(parsed.system).passCount, 10);
});

test('scanWorkspaceForColorDrift blocks path traversal, detects #RRGGBBAA, and ignores CSS IDs, href anchors, and SVG url(#id)', () => {
  const system = createFixtureSystem();

  // Must block traversal outside workspace
  assert.throws(
    () => scanWorkspaceForColorDrift(system, '../../../etc'),
    /Path traversal blocked/,
  );

  // Create a temp directory inside workspace to verify detection and clean up after
  const tmpDir = path.join(process.cwd(), `.tmp-drift-test-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'Widget.tsx'),
      [
        `export const Widget = () => (`,
        `  <div style={{ color: '#0F4C5C', background: '#FAF8F5CC' }}>`,
        `    <a href="#abc">Jump</a>`,
        `    <svg><rect fill="url(#def)" /><circle id="bad-button" /></svg>`,
        `  </div>`,
        `);`,
      ].join('\n'),
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmpDir, 'styles.css'),
      `#add { display: flex; }\n#bad-button { opacity: 1; }\n.chip { border-color: #0F4C5C; }\n`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmpDir, 'tokens.css'),
      `:root { --color-primary: #0F4C5C; }\n`,
      'utf8',
    );

    const summary = scanWorkspaceForColorDrift(system, path.relative(process.cwd(), tmpDir));
    assert.equal(summary.scannedFiles, 2); // tokens.css ignored; Widget.tsx + styles.css scanned
    assert.equal(summary.totalFindings, 3); // #0F4C5C, #FAF8F5CC, and #0F4C5C in styles.css (no false positives on #abc, #def, #add, #bad-button)
    assert.equal(summary.findings[0].rawHex, '#0F4C5C');
    assert.equal(summary.findings[0].suggestedCssVar, 'var(--color-primary)');
    assert.equal(summary.findings[0].deltaE, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
