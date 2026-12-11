import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditDesignSystem,
  buildDesignSystemFromSeeds,
  derivePaletteSeedsFromColors,
  hexToOklch,
  oklchToHex,
  synthesizeDynamicSeedsFromBrief,
} from './colorEngine';
import { parseExistingTokensToDesignSystem } from './tokenWorkflow';
import {
  circularHueDiff,
  oklchDistance,
  polishSystemWithQaEngine,
  runColorTheoryQa,
  simulateCvdHex,
} from './colorQaEngine';

test('circularHueDiff and oklchDistance compute accurate OKLCH perceptual metrics', () => {
  assert.equal(circularHueDiff(10, 350), 20);
  assert.equal(circularHueDiff(45, 225), 180);
  assert.equal(circularHueDiff(120, 120), 0);
  assert.equal(oklchDistance('#1D4ED8', '#1D4ED8'), 0);
  assert.ok(oklchDistance('#1D4ED8', '#FACC15') > 0.25);
});

test('simulateCvdHex maps red and green closer together under Deuteranopia & Protanopia', () => {
  const red = '#DC2626';
  const green = '#16A34A';
  const normalDist = oklchDistance(red, green);
  const deutanDist = oklchDistance(
    simulateCvdHex(red, 'deuteranopia'),
    simulateCvdHex(green, 'deuteranopia'),
  );
  const protanDist = oklchDistance(
    simulateCvdHex(red, 'protanopia'),
    simulateCvdHex(green, 'protanopia'),
  );
  assert.ok(deutanDist < normalDist, 'Red and green should move closer under deuteranopia');
  assert.ok(protanDist < normalDist, 'Red and green should move closer under protanopia');
});

test('dynamically synthesized systems across 6 domains achieve 10/10 Color Theory QA after auto-polish', () => {
  const domains = [
    { name: 'EdTech Campus', brief: 'Interactive EdTech university course platform and student quiz studio', mood: 'institutional' as const },
    { name: 'Treasury Ledger', brief: 'Enterprise B2B fintech treasury banking payments and accounting ledger', mood: 'institutional' as const },
    { name: 'Clinical EHR', brief: 'Healthcare telemedicine hospital clinical diagnostic portal for doctors', mood: 'editorial' as const },
    { name: 'Atelier Commerce', brief: 'Editorial luxury fashion atelier and architectural skincare boutique store', mood: 'editorial' as const },
    { name: 'Cloud Telemetry', brief: 'Developer infrastructure observability API deployment cloud console', mood: 'technical' as const },
    { name: 'Climate Grid', brief: 'Sustainable climate energy solar agriculture carbon tracking dashboard', mood: 'vibrant' as const },
  ];

  for (const domain of domains) {
    const synth = synthesizeDynamicSeedsFromBrief(domain.brief, domain.mood, 'auto', 0);
    const raw = buildDesignSystemFromSeeds({
      name: domain.name,
      projectBrief: domain.brief,
      platform: 'web-mobile',
      mood: domain.mood,
      seeds: {
        primary: synth.primary,
        usePrimary: true,
        secondary: synth.secondary,
        useSecondary: false,
        accent: synth.accent,
        useAccent: false,
        harmony: 'auto',
      },
    });
    const { system: polished } = polishSystemWithQaEngine(raw);
    const qa = runColorTheoryQa(polished);
    const wcag = auditDesignSystem(polished);

    assert.equal(
      qa.passCount,
      qa.totalChecks,
      `Expected 10/10 QA pass for ${domain.name}, got ${qa.passCount}/${qa.totalChecks}: ${qa.checks
        .filter((c) => c.status !== 'pass')
        .map((c) => `${c.id}(${c.metric})`)
        .join(', ')}`,
    );
    assert.equal(wcag.overallPassAA, wcag.overallTotal);
  }
});

test('runColorTheoryQa flags adversarial color theory defects and polishSystemWithQaEngine repairs all of them', () => {
  const base = buildDesignSystemFromSeeds({
    name: 'Adversarial QA System',
    projectBrief: 'Enterprise SaaS platform',
    platform: 'web-saas',
    mood: 'institutional',
    seeds: {
      primary: '#1D4ED8',
      usePrimary: true,
      secondary: '#0F766E',
      useSecondary: false,
      accent: '#D97706',
      useAccent: false,
      harmony: 'auto',
    },
  });

  const lp = hexToOklch(base.light.primary);

  // Inject multiple real-world design defects simultaneously
  const broken = structuredClone(base);
  // 1. Muddy uncanny-valley secondary (19° away from primary)
  broken.light.secondary = oklchToHex({ l: lp.l, c: 0.21, h: (lp.h + 19) % 360 });
  broken.dark.secondary = broken.light.secondary;
  // 2. Over-saturated swampy neutrals
  broken.light.bgCanvas = '#DCE8FF';
  broken.dark.bgCanvas = '#000000'; // crushed OLED black
  broken.dark.bgSubtle = '#030303';
  broken.dark.bgSurface = '#083D2B'; // over-tinted swamp green
  // 3. Accent colliding with destructive crimson error
  broken.light.accent = broken.light.error;
  // 4. Washed-out pastel dark CTA + drifted hue + un-decoupled link
  broken.dark.primary = oklchToHex({ l: 0.79, c: 0.14, h: (lp.h + 65) % 360 });
  broken.dark.primaryText = oklchToHex({ l: 0.42, c: 0.12, h: (lp.h + 65) % 360 });
  // 5. Broken semantic corridors (purple success)
  broken.light.success = '#7C3AED';
  broken.dark.success = '#7C3AED';
  // 6. Broken WCAG contrast
  broken.light.textMuted = '#D4D4D8';

  const beforeQa = runColorTheoryQa(broken);
  assert.ok(beforeQa.failCount >= 4, `Expected >= 4 failing QA checks, got ${beforeQa.failCount}`);
  assert.equal(beforeQa.allPassed, false);

  const checkById = (id: string) => beforeQa.checks.find((c) => c.id === id);
  assert.equal(checkById('primary-secondary-harmony')?.status, 'fail');
  assert.equal(checkById('chroma-hierarchy-60-30-10')?.status, 'fail');
  assert.equal(checkById('accent-synergy')?.status, 'fail');
  assert.equal(checkById('dark-elevation-physics')?.status, 'fail');
  assert.equal(checkById('cross-mode-continuity-wcag')?.status, 'fail');

  // Auto-polish should resolve every single defect cleanly
  const { system: repaired, report } = polishSystemWithQaEngine(broken);
  const afterQa = runColorTheoryQa(repaired);
  const afterWcag = auditDesignSystem(repaired);

  assert.equal(
    afterQa.passCount,
    afterQa.totalChecks,
    `Expected 10/10 after polish, got ${afterQa.passCount}/${afterQa.totalChecks}: ${afterQa.checks
      .filter((c) => c.status !== 'pass')
      .map((c) => `${c.id}(${c.metric})`)
      .join(', ')}`,
  );
  assert.equal(afterWcag.overallPassAA, afterWcag.overallTotal);
  assert.equal(report.alreadyOptimal, false);
  assert.ok(report.changes.length >= 4);

  // Second pass must be idempotent
  const secondPass = polishSystemWithQaEngine(repaired);
  assert.equal(secondPass.report.alreadyOptimal, true);
  assert.equal(secondPass.report.changes.length, 0);
});

test('runColorTheoryQa detects vibrating high-chroma direct complementary pairs', () => {
  const sys = buildDesignSystemFromSeeds({
    name: 'Complementary Vibration Test',
    projectBrief: 'Marketing platform',
    platform: 'web-saas',
    seeds: {
      primary: '#1D4ED8',
      usePrimary: true,
      secondary: '#CA8A04',
      useSecondary: true,
      accent: '#0F766E',
      useAccent: false,
      harmony: 'complementary',
    },
  });

  // In-gamut opposite hues (~172° apart, both C >= 0.18): royal cobalt blue vs vivid yellow-gold
  sys.light.primary = '#1D4ED8';
  sys.light.secondary = '#EAB308';

  const qa = runColorTheoryQa(sys);
  const harmonyCheck = qa.checks.find((c) => c.id === 'primary-secondary-harmony');
  assert.equal(harmonyCheck?.status, 'fail');

  const { system: fixed } = polishSystemWithQaEngine(sys);
  const fixedQa = runColorTheoryQa(fixed);
  assert.equal(fixedQa.allPassed, true);
});

test('polishSystemWithQaEngine resolves accent-synergy collisions via multi-angle search with zero no-ops and emits adjustedInputs diff', () => {
  // Reproduces the exact field-report edge case: primary + shifted teal secondary + colliding teal accent #006F70
  const sys = buildDesignSystemFromSeeds({
    name: 'Accent Collision Regression',
    projectBrief: 'Editorial photo studio and client gallery',
    platform: 'web-mobile',
    mood: 'editorial',
    seeds: {
      primary: '#1E3A8A',
      usePrimary: true,
      secondary: '#005E7B',
      useSecondary: true,
      accent: '#006F70',
      useAccent: true,
      harmony: 'auto',
    },
  });

  // Force accent right next to secondary in hue
  sys.light.secondary = '#005E7B';
  sys.light.accent = '#006F70';

  const beforeQa = runColorTheoryQa(sys);
  assert.notEqual(beforeQa.checks.find((c) => c.id === 'accent-synergy')?.status, 'pass');

  const { system: repaired, report } = polishSystemWithQaEngine(sys);
  const afterQa = runColorTheoryQa(repaired);

  assert.equal(
    afterQa.passCount,
    10,
    `Expected 10/10 after multi-angle accent repair, got ${afterQa.passCount}/10: ${afterQa.checks
      .filter((c) => c.status !== 'pass')
      .map((c) => `${c.id}(${c.metric})`)
      .join(', ')}`,
  );
  // Zero no-op changes allowed
  for (const chg of report.changes) {
    assert.notEqual(chg.beforeHex, chg.afterHex, `No-op change detected on ${chg.mode}.${chg.token}`);
  }
  assert.ok((report.adjustedInputs?.length ?? 0) >= 1, 'Expected adjustedInputs diff when accent shifted');
  assert.ok(report.reasoningSyncWarning && report.reasoningSyncWarning.length > 10);
});

test('Tritanopia CVD simulation and cool-primary + warm-neutral editorial pairing pass 10/10 QA', () => {
  const tritanSim = simulateCvdHex('#2563EB', 'tritanopia');
  assert.ok(tritanSim.startsWith('#') && tritanSim.length === 7);

  const editorial = buildDesignSystemFromSeeds({
    name: 'Warm Paper Indigo',
    projectBrief: 'Editorial magazine and archival gallery',
    platform: 'web-mobile',
    mood: 'editorial',
    neutralTemperature: 'warm',
    seeds: {
      primary: '#0F766E',
      usePrimary: true,
      secondary: '#1D4ED8',
      useSecondary: false,
      accent: '#D97706',
      useAccent: false,
      harmony: 'auto',
    },
  });

  const { system: polished } = polishSystemWithQaEngine(editorial);
  const qa = runColorTheoryQa(polished);
  assert.equal(qa.passCount, 10);
  assert.equal(qa.neutralFamily, 'Warm Obsidian Stone');
  for (const pair of qa.cvdPairs) {
    assert.equal(typeof pair.tritanDeltaE, 'number');
    assert.ok(pair.simTritanA?.startsWith('#'));
  }
});

test('autoPolish accent search excludes ±42° around both primary and secondary (eliminates #006F70 teal bias)', () => {
  // 1. Direct teal primary (#0C4C50) + teal secondary (#004856) + colliding accent
  const tealSys = buildDesignSystemFromSeeds({
    name: 'Teal Primary Regression',
    projectBrief: 'Deep ocean treasury and editorial publishing app',
    platform: 'web-mobile',
    mood: 'editorial',
    seeds: {
      primary: '#0C4C50',
      usePrimary: true,
      secondary: '#004856',
      useSecondary: true,
      accent: '#0F766E',
      useAccent: true,
      harmony: 'auto',
    },
  });
  const { system: polishedTeal } = polishSystemWithQaEngine(tealSys);
  const tealQa = runColorTheoryQa(polishedTeal);
  const tealPri = hexToOklch(polishedTeal.light.primary);
  const tealSec = hexToOklch(polishedTeal.light.secondary);
  const tealAcc = hexToOklch(polishedTeal.light.accent);
  assert.equal(tealQa.passCount, 10, `Expected 10/10 QA on #0C4C50/#004856, got ${tealQa.passCount}/10`);
  assert.notEqual(polishedTeal.light.accent, '#006F70');
  assert.ok(
    circularHueDiff(tealAcc.h, tealPri.h) >= 42,
    `Accent hue ${tealAcc.h.toFixed(1)}° must be >= 42° from Primary ${tealPri.h.toFixed(1)}°`,
  );
  assert.ok(
    circularHueDiff(tealAcc.h, tealSec.h) >= 42,
    `Accent hue ${tealAcc.h.toFixed(1)}° must be >= 42° from Secondary ${tealSec.h.toFixed(1)}°`,
  );

  // 2. derivePaletteSeedsFromColors with cool teal + navy
  const derived = derivePaletteSeedsFromColors(['#0C4C50', '#1E3A8A', '#F7F4EE'], 'editorial', 'auto');
  const derivedSys = buildDesignSystemFromSeeds({
    name: 'Derived Cool Teal',
    projectBrief: 'Maritime analytics',
    platform: 'web-saas',
    neutralTemperature: derived.neutralTemperature,
    seeds: {
      primary: derived.primary,
      usePrimary: true,
      secondary: derived.secondary,
      useSecondary: true,
      accent: derived.accent,
      useAccent: true,
      harmony: 'auto',
    },
  });
  const { system: polishedDerived } = polishSystemWithQaEngine(derivedSys);
  const derivedQa = runColorTheoryQa(polishedDerived);
  assert.equal(derivedQa.passCount, 10);
  assert.notEqual(polishedDerived.light.accent, '#006F70');
  const dPri = hexToOklch(polishedDerived.light.primary);
  const dSec = hexToOklch(polishedDerived.light.secondary);
  const dAcc = hexToOklch(polishedDerived.light.accent);
  assert.ok(circularHueDiff(dAcc.h, dPri.h) >= 40 && circularHueDiff(dAcc.h, dSec.h) >= 40);

  // 3. Brownfield reverse-audit CSS where secondary repairs into teal (#004856)
  const brownfieldCss = `
    :root {
      --color-primary: #2563EB;
      --color-secondary: #004856;
      --color-accent: #DC2626;
      --color-bg-canvas: #FFFFFF;
      --color-text-primary: #94A3B8;
    }
  `;
  const parsed = parseExistingTokensToDesignSystem({
    source: brownfieldCss,
    format: 'css',
    name: 'Legacy Blue-Teal Audit',
  });
  const { system: repairedBrownfield } = polishSystemWithQaEngine(parsed.system);
  const brownfieldQa = runColorTheoryQa(repairedBrownfield);
  assert.equal(
    brownfieldQa.passCount,
    10,
    `Expected brownfield afterFixesAudit to reach 10/10 QA, got ${brownfieldQa.passCount}/10: ${brownfieldQa.checks
      .filter((c) => c.status !== 'pass')
      .map((c) => `${c.id}(${c.metric})`)
      .join(', ')}`,
  );
  assert.notEqual(repairedBrownfield.light.accent, '#006F70');
  const bPri = hexToOklch(repairedBrownfield.light.primary);
  const bSec = hexToOklch(repairedBrownfield.light.secondary);
  const bAcc = hexToOklch(repairedBrownfield.light.accent);
  assert.ok(circularHueDiff(bAcc.h, bPri.h) >= 40 && circularHueDiff(bAcc.h, bSec.h) >= 40);
});


