import type { CvdSimulationMode, DesignSystemSpec, SemanticTokenKey } from '../types/designSystem';
import {
  auditDesignSystem,
  buildDataVizPalette,
  buildFoundationTokens,
  buildPaletteGradientPresets,
  computeTypeScale,
  formatCssVarName,
  formatOklchString,
  normalizeHex,
} from './colorEngine';
import { buildGoogleFontsHref, sanitizeScriptFallbacks } from './fontLoader';
import { runColorTheoryQa } from './colorQaEngine';
import { generateCssVariables } from './codeGenerators';
import { sanitizeBrandSvg } from './tokenWorkflow';

/**
 * Escapes arbitrary user or LLM-supplied strings for safe interpolation into HTML text & attributes.
 */
export function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Sanitizes a font family name to safe ASCII letters, digits, spaces, and hyphens so it can
 * never break out of CSS strings or Google Fonts query URLs.
 */
export function sanitizeFontName(raw: string, fallback = 'Plus Jakarta Sans'): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return cleaned || fallback;
}

/**
 * Generates a safe ASCII filename slug from a system name.
 */
export function slugifyFilename(raw: string, fallback = 'chromaspec-preview'): string {
  const slug = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || fallback;
}

interface DomainPreviewArchetype {
  id: 'editorial-photo' | 'audio-transcription' | 'edtech' | 'clinical' | 'commerce' | 'saas-fintech';
  badge: string;
  primaryCta: string;
  secondaryCta: string;
  sectionTitle: string;
  navItems: string[];
  kpis: Array<{ label: string; value: string; badge: string; tone: 'success' | 'info' | 'warning' }>;
  tableTitle: string;
  tableCols: [string, string, string];
  tableRows: Array<{ col1: string; col2: string; status: string; tone: 'success' | 'info' | 'warning' | 'error' }>;
  spotlightTitle: string;
  spotlightHtml: string;
  formTitle: string;
  formField1Label: string;
  formField1Value: string;
  formField2Label: string;
  formOptions: string[];
  formSubmit: string;
}

export function detectPreviewArchetype(
  projectBrief: string,
  name: string,
  scriptFallbacks?: string[],
): DomainPreviewArchetype {
  const hay = `${name} ${projectBrief}`.toLowerCase();

  if (/\b(photo|photography|camera|portrait|gallery|editorial|studio|wedding|magazine|atelier|portfolio|film|lens)\b/.test(hay)) {
    return {
      id: 'editorial-photo',
      badge: 'Editorial & Photography Studio',
      primaryCta: 'Book Studio Session',
      secondaryCta: 'Open Proof Gallery',
      sectionTitle: 'Client Galleries & Print Proofing Workspace',
      navItems: ['Active Shoots', 'Client Proofs', 'Print Editions', 'Licensing', 'Invoices'],
      kpis: [
        { label: 'Curated Selects', value: '342 Frames', badge: 'RAW + 16-bit', tone: 'success' },
        { label: 'Client Approvals', value: '94%', badge: '4 Galleries Live', tone: 'info' },
        { label: 'Print Proofs Due', value: '6 Editions', badge: 'Cotton Rag', tone: 'warning' },
      ],
      tableTitle: 'Recent Commissions & Editions',
      tableCols: ['Commission', 'Deliverable', 'Stage'],
      tableRows: [
        { col1: 'Monolith Editorial — Issue 14', col2: '48 Archival Plates', status: 'Approved', tone: 'success' },
        { col1: 'Autumn Atelier Lookbook', col2: '120 Selects', status: 'Color Grading', tone: 'info' },
        { col1: 'Kyoto Monograph Print Run', col2: '350 GSM Proof', status: 'Awaiting Sign-off', tone: 'warning' },
        { col1: 'Exhibition Wall Frame #09', col2: 'Custom Brass', status: 'Revision Flagged', tone: 'error' },
      ],
      spotlightTitle: 'Contact Sheet & Print Proofing Strip',
      spotlightHtml: `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:10px;">
        <div style="border-radius:var(--radius-md);overflow:hidden;border:1px solid var(--color-border-subtle);background:var(--color-bg-subtle);">
          <div class="bg-gradient-brand" style="height:68px;"></div>
          <div style="padding:8px;"><div class="mono-sm">IMG_0412.DNG</div><div class="muted-sm">50mm · f/1.8 · ISO 100</div></div>
        </div>
        <div style="border-radius:var(--radius-md);overflow:hidden;border:1px solid var(--color-border-subtle);background:var(--color-bg-subtle);">
          <div class="bg-gradient-velvet-depth" style="height:68px;"></div>
          <div style="padding:8px;"><div class="mono-sm">IMG_0419.DNG</div><div class="muted-sm">85mm · f/2.0 · ISO 200</div></div>
        </div>
        <div style="border-radius:var(--radius-md);overflow:hidden;border:1px solid var(--color-border-subtle);background:var(--color-bg-subtle);">
          <div class="bg-gradient-harmonic-horizon" style="height:68px;"></div>
          <div style="padding:8px;"><div class="mono-sm">IMG_0427.DNG</div><div class="muted-sm">35mm · f/2.8 · ISO 160</div></div>
        </div>
      </div>`,
      formTitle: 'Commission Inquiry & Booking',
      formField1Label: 'Client / Publication Email',
      formField1Value: 'editor@atelier-journal.com',
      formField2Label: 'Commission Format',
      formOptions: ['Editorial Lookbook (Full Day)', 'Archival Print Edition', 'Architectural Monograph'],
      formSubmit: 'Request Studio Dates',
    };
  }

  if (/\b(transcript|transcription|audio|speech|voice|subtitle|caption|multilingual|gujarati|hindi|translation|dictation|podcast|asr|whisper)\b/.test(hay)) {
    const hasIndic = (scriptFallbacks || []).some((f) => /gujarati|devanagari|hindi|indic/i.test(f));
    const scriptCue = hasIndic
      ? `<div style="margin-top:10px;padding:10px 12px;border-radius:var(--radius-md);background:var(--color-bg-subtle);border:1px solid var(--color-border-subtle);">
          <div class="label-xs">Multilingual Script Specimen (${escapeHtml((scriptFallbacks || []).join(', '))})</div>
          <div style="font-size:15px;color:var(--color-text-primary);margin-top:4px;">00:14.2 · નમસ્તે — આજની મીટિંગનો સારાંશ તૈયાર છે · नमस्ते — प्रतिलेख सत्यापित।</div>
        </div>`
      : '';
    return {
      id: 'audio-transcription',
      badge: 'Audio & Multilingual Transcription Workbench',
      primaryCta: 'Start Live Capture',
      secondaryCta: 'Export SRT / VTT',
      sectionTitle: 'Transcription Queue & Speaker Diarization',
      navItems: ['Live Workbench', 'Transcripts', 'Speaker Voices', 'Glossary', 'Export API'],
      kpis: [
        { label: 'Word Accuracy', value: '99.2%', badge: 'Diarized', tone: 'success' },
        { label: 'Audio Processed', value: '42.6 hrs', badge: '12 Languages', tone: 'info' },
        { label: 'Low-Confidence Cues', value: '7 Spans', badge: 'Review Queue', tone: 'warning' },
      ],
      tableTitle: 'Active Media & Subtitle Jobs',
      tableCols: ['Session', 'Duration / Lang', 'Status'],
      tableRows: [
        { col1: 'Keynote Interview — Track 01', col2: '48m · EN + GU', status: 'Verified', tone: 'success' },
        { col1: 'Product Research Call #19', col2: '32m · EN + HI', status: 'Diarizing', tone: 'info' },
        { col1: 'Field Recording — Noise Filter', col2: '19m · 48kHz', status: '3 Low-Conf', tone: 'warning' },
        { col1: 'Legacy MP3 Batch Upload', col2: 'Corrupt Header', status: 'Needs Re-encode', tone: 'error' },
      ],
      spotlightTitle: 'Synchronized Waveform & Speaker Timeline',
      spotlightHtml: `<div style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
        <div style="display:flex;align-items:center;gap:4px;height:44px;padding:8px 10px;border-radius:var(--radius-md);background:var(--color-bg-subtle);border:1px solid var(--color-border-subtle);">
          ${[26, 52, 84, 62, 94, 48, 72, 90, 58, 40, 78, 96, 64, 50, 82, 42]
            .map(
              (h, idx) =>
                `<span style="flex:1;height:${h}%;border-radius:3px;background:${idx < 7 ? 'var(--color-primary)' : idx < 11 ? 'var(--color-secondary)' : 'var(--color-accent)'};opacity:${idx < 11 ? 0.95 : 0.72};"></span>`,
            )
            .join('')}
        </div>
        <div class="mono-sm" style="display:flex;justify-content:space-between;">
          <span>Speaker A · 00:08.4 — 00:14.2</span>
          <span>Confidence 0.98</span>
        </div>
        ${scriptCue}
      </div>`,
      formTitle: 'New Audio Ingestion & Language Profile',
      formField1Label: 'Workspace Webhook / Email',
      formField1Value: 'ops@voice-workbench.io',
      formField2Label: 'Transcription Profile',
      formOptions: ['Multilingual Auto-Detect + Diarization', 'Broadcast Subtitles (SRT/VTT)', 'Verbatim Legal Transcript'],
      formSubmit: 'Queue Audio Pipeline',
    };
  }

  if (/\b(edtech|education|learning|course|student|academy|school|university|tutor|curriculum|classroom)\b/.test(hay)) {
    return {
      id: 'edtech',
      badge: 'EdTech & Learning Platform',
      primaryCta: 'Continue Lesson',
      secondaryCta: 'Browse Curriculum',
      sectionTitle: 'Cohort Progress & Assessment Studio',
      navItems: ['My Courses', 'Live Cohorts', 'Assignments', 'Mentorship', 'Certificates'],
      kpis: [
        { label: 'Course Completion', value: '86.4%', badge: '+9.2% Cohort', tone: 'success' },
        { label: 'Active Learners', value: '4,820', badge: 'Live Session', tone: 'info' },
        { label: 'Ungraded Rubrics', value: '14 Submissions', badge: 'Due Today', tone: 'warning' },
      ],
      tableTitle: 'Cohort Modules & Assessments',
      tableCols: ['Module', 'Enrolled', 'Status'],
      tableRows: [
        { col1: 'Module 04: Perceptual Systems', col2: '612 Students', status: 'Published', tone: 'success' },
        { col1: 'Live Critique Workshop', col2: '140 RSVP', status: 'In Progress', tone: 'info' },
        { col1: 'Capstone Peer Review', col2: '28 Pending', status: 'Reviewing', tone: 'warning' },
        { col1: 'Lab Environment Sync', col2: 'Sandbox #2', status: 'Timeout', tone: 'error' },
      ],
      spotlightTitle: 'Learner Mastery Track',
      spotlightHtml: `<div style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
        <div style="display:flex;justify-content:space-between;" class="body-sm"><strong>Applied Design Engineering</strong><span class="mono-sm">82% Complete</span></div>
        <div style="height:10px;border-radius:999px;background:var(--color-bg-muted);overflow:hidden;"><div style="width:82%;height:100%;background:var(--gradient-brand);"></div></div>
        <div class="muted-sm">Next milestone: Accessibility Audit Lab · Estimated 25 min</div>
      </div>`,
      formTitle: 'Enroll Learner Cohort',
      formField1Label: 'Instructor Email',
      formField1Value: 'faculty@academy.edu',
      formField2Label: 'Track Format',
      formOptions: ['Cohort-Based Live Track', 'Self-Paced Certification', 'Enterprise Team Seat'],
      formSubmit: 'Publish Enrollment',
    };
  }

  if (/\b(health|clinical|medical|patient|hospital|biolab|biotech|diagnostic|therapy|clinic|care|wellness)\b/.test(hay)) {
    return {
      id: 'clinical',
      badge: 'Clinical & Healthcare Platform',
      primaryCta: 'Record Clinical Note',
      secondaryCta: 'Patient Triage',
      sectionTitle: 'Clinical Triage & Care Coordination',
      navItems: ['Triage Board', 'Patient Charts', 'Lab Panels', 'Care Plans', 'Compliance'],
      kpis: [
        { label: 'Charts Verified', value: '99.6%', badge: 'HIPAA Ready', tone: 'success' },
        { label: 'Active Encounters', value: '128', badge: 'Avg 11m Wait', tone: 'info' },
        { label: 'Abnormal Labs', value: '4 Panels', badge: 'Physician Review', tone: 'warning' },
      ],
      tableTitle: 'Diagnostic Queue',
      tableCols: ['Panel / Encounter', 'Turnaround', 'Status'],
      tableRows: [
        { col1: 'Comprehensive Metabolic #812', col2: '42 min', status: 'Normal Range', tone: 'success' },
        { col1: 'Cardiology Telemetry Sync', col2: 'Live Stream', status: 'Monitoring', tone: 'info' },
        { col1: 'Follow-Up Prescription Renew', col2: '2h SLA', status: 'Pending Sign', tone: 'warning' },
        { col1: 'Critical Biomarker Alert', col2: 'Ward 4B', status: 'Escalate', tone: 'error' },
      ],
      spotlightTitle: 'Care Team Readiness',
      spotlightHtml: `<div class="muted-sm" style="margin-top:8px;">High-contrast clinical ink hierarchy ensures zero glare during overnight rounds while preserving unmistakable red/emerald separation for color-blind clinicians.</div>`,
      formTitle: 'Schedule Patient Intake',
      formField1Label: 'Clinician Email',
      formField1Value: 'triage@northstar-health.org',
      formField2Label: 'Department',
      formOptions: ['Primary Care Intake', 'Cardiology Diagnostics', 'Telehealth Follow-up'],
      formSubmit: 'Confirm Intake Slot',
    };
  }

  if (/\b(commerce|store|shop|luxury|fashion|boutique|furniture|homeware|retail|jewelry|coffee|restaurant)\b/.test(hay)) {
    return {
      id: 'commerce',
      badge: 'Editorial Commerce & Retail',
      primaryCta: 'Add to Bag',
      secondaryCta: 'Explore Lookbook',
      sectionTitle: 'Merchandising & Order Fulfillment',
      navItems: ['Collections', 'Catalog', 'Orders', 'Inventory', 'VIP Clients'],
      kpis: [
        { label: 'Conversion Rate', value: '4.82%', badge: '+0.9% YoY', tone: 'success' },
        { label: 'Average Order', value: '$286', badge: 'Curated Bundles', tone: 'info' },
        { label: 'Low Stock SKUs', value: '9 Pieces', badge: 'Restock Soon', tone: 'warning' },
      ],
      tableTitle: 'Recent Boutique Orders',
      tableCols: ['Order / Edition', 'Total', 'Fulfillment'],
      tableRows: [
        { col1: 'Stoneware Carafe Set #104', col2: '$340.00', status: 'Dispatched', tone: 'success' },
        { col1: 'Linen Studio Throw — Oat', col2: '$220.00', status: 'Packing', tone: 'info' },
        { col1: 'Hand-Turned Brass Lamp', col2: '$680.00', status: 'Backorder', tone: 'warning' },
        { col1: 'International Express #99', col2: '$410.00', status: 'Customs Hold', tone: 'error' },
      ],
      spotlightTitle: 'Featured Collection Card',
      spotlightHtml: `<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:10px;padding:12px;border-radius:var(--radius-md);background:var(--color-bg-subtle);border:1px solid var(--color-border-subtle);">
        <div><div style="font-weight:700;font-size:14px;">Autumn Ceramic Monograph</div><div class="muted-sm">Small-batch kiln glaze · Edition of 150</div></div>
        <div class="kpi-val" style="font-size:18px;">$245</div>
      </div>`,
      formTitle: 'VIP Release Waitlist',
      formField1Label: 'Customer Email',
      formField1Value: 'collector@maison-craft.com',
      formField2Label: 'Edition Preference',
      formOptions: ['First-Run Numbered Edition', 'Studio Gift Packaging', 'Trade / Interior Designer'],
      formSubmit: 'Reserve Allocation',
    };
  }

  return {
    id: 'saas-fintech',
    badge: 'Production SaaS & Fintech Workspace',
    primaryCta: 'Primary Action',
    secondaryCta: 'Secondary Action',
    sectionTitle: 'Application Shell & Analytics',
    navItems: ['Overview', 'Analytics & KPIs', 'Ledger & Billing', 'Team Access', 'API & Webhooks'],
    kpis: [
      { label: 'Monthly Volume', value: '$184,920', badge: '+14.2% MoM', tone: 'success' },
      { label: 'Active Sessions', value: '12,480', badge: '99.98% SLA', tone: 'info' },
      { label: 'Pending Reviews', value: '19', badge: 'Action Needed', tone: 'warning' },
    ],
    tableTitle: 'Recent Activity',
    tableCols: ['Record', 'Amount', 'Status'],
    tableRows: [
      { col1: 'Batch Settlement #408', col2: '$24,500', status: 'Verified', tone: 'success' },
      { col1: 'API Quota Upgrade', col2: '$1,200', status: 'Syncing', tone: 'info' },
      { col1: 'Webhook Retry Queue', col2: '3 events', status: 'Delayed', tone: 'warning' },
      { col1: 'Card Authorization', col2: '$890', status: 'Declined', tone: 'error' },
    ],
    spotlightTitle: 'Multi-Series Velocity',
    spotlightHtml: `<div class="muted-sm" style="margin-top:6px;">8 CVD-safe data-visualization series adapt automatically across Light and Dark dashboards.</div>`,
    formTitle: 'Account & Workspace Form',
    formField1Label: 'Work Email',
    formField1Value: 'design@company.com',
    formField2Label: 'Role',
    formOptions: ['Design Systems Lead', 'Frontend Engineer', 'Product Manager'],
    formSubmit: 'Save Configuration',
  };
}

const SWATCH_SECTIONS: Array<{ title: string; keys: SemanticTokenKey[] }> = [
  {
    title: 'Brand & Interactive',
    keys: [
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
    ],
  },
  {
    title: 'Neutral Elevation & Typography Ink',
    keys: [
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
    ],
  },
  {
    title: 'Semantic Feedback States',
    keys: [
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
  },
];

export interface StandalonePreviewOptions {
  initialMode?: 'light' | 'dark';
  initialCvdMode?: CvdSimulationMode;
  customLogoSvg?: string;
  customHeadline?: string;
  customSubhead?: string;
}

/**
 * Generates a self-contained, zero-dependency, XSS-safe, domain-aware interactive HTML preview page
 * for any DesignSystemSpec. Adapts workspace copy & widgets to the product domain, includes Light/Dark
 * switching, live CVD & Grayscale vision filter simulation, custom brand SVG logo/copy injection,
 * Google Fonts (plus multilingual scriptFallbacks), 8-series CVD-safe Data-Viz chart,
 * Foundation Tokens, 55-token Swatch Grid, 8 OKLCH Gradients, Typography Scale, 40-pair APCA + WCAG 2.1 Audit,
 * and dedicated @media print styles.
 */
export function generateStandaloneHtmlPreview(
  system: DesignSystemSpec,
  options?: StandalonePreviewOptions,
): string {
  const initialMode = options?.initialMode === 'dark' ? 'dark' : 'light';
  const validCvdModes: CvdSimulationMode[] = [
    'none',
    'deuteranopia',
    'protanopia',
    'tritanopia',
    'grayscale',
  ];
  const initialCvdMode: CvdSimulationMode =
    options?.initialCvdMode && validCvdModes.includes(options.initialCvdMode)
      ? options.initialCvdMode
      : 'none';
  const safeLogoSvg = sanitizeBrandSvg(options?.customLogoSvg);
  const displayFont = sanitizeFontName(system.typography.displayFont, 'Plus Jakarta Sans');
  const bodyFont = sanitizeFontName(system.typography.bodyFont, 'DM Sans');
  const monoFont = sanitizeFontName(system.typography.monoFont, 'JetBrains Mono');
  const scriptFallbacks = sanitizeScriptFallbacks(system.typography.scriptFallbacks);

  const safeCssCommentText = (raw: string, fallback: string) =>
    String(raw || '')
      .replace(/[<>/*\r\n]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || fallback;

  const safeSystem: DesignSystemSpec = {
    ...system,
    name: safeCssCommentText(system.name, 'ChromaSpec Design System'),
    typography: {
      ...system.typography,
      displayFont,
      bodyFont,
      monoFont,
      scriptFallbacks,
      scaleName: safeCssCommentText(system.typography.scaleName, 'Major Third (1.250)'),
    },
  };

  const cssVars = generateCssVariables(safeSystem).replace(/[<>]/g, '');
  const audit = auditDesignSystem(safeSystem);
  const qa = runColorTheoryQa(safeSystem);
  const typeSteps = computeTypeScale(safeSystem.typography);
  const foundation = safeSystem.foundation ?? buildFoundationTokens(safeSystem.mood);
  const dataViz = safeSystem.dataViz ?? buildDataVizPalette(safeSystem.light, safeSystem.dark);
  const archetype = detectPreviewArchetype(system.projectBrief || '', system.name || '', scriptFallbacks);

  const googleFontsUrl = buildGoogleFontsHref(safeSystem.typography);
  const googleFontsTags = googleFontsUrl
    ? `  <link rel="preconnect" href="https://fonts.googleapis.com" />\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n  <link href="${escapeHtml(googleFontsUrl)}" rel="stylesheet" />\n`
    : '';

  const safeName = escapeHtml(system.name || 'ChromaSpec Design System');
  const safeHeadline = escapeHtml(
    options?.customHeadline?.trim().slice(0, 140) || system.name || 'ChromaSpec Design System',
  );
  const safeBrief = escapeHtml(
    options?.customSubhead?.trim().slice(0, 320) ||
      system.projectBrief ||
      'Production Light & Dark OKLCH design system preview.',
  );
  const safeSummary = escapeHtml(system.strategySummary || '');

  const swatchSectionsHtml = SWATCH_SECTIONS.map((section) => {
    const cards = section.keys
      .map((key) => {
        const lightHex = normalizeHex(system.light[key]);
        const darkHex = normalizeHex(system.dark[key]);
        const varName = formatCssVarName(key);
        return `<div class="swatch-card">
          <div class="swatch-split">
            <div class="swatch-half" style="background:${lightHex};" title="Light ${lightHex}"></div>
            <div class="swatch-half" style="background:${darkHex};" title="Dark ${darkHex}"></div>
          </div>
          <div class="swatch-meta">
            <div class="swatch-name">${escapeHtml(key)}</div>
            <div class="swatch-var">${escapeHtml(varName)}</div>
            <div class="swatch-hexes"><span>L ${lightHex}</span><span>D ${darkHex}</span></div>
          </div>
        </div>`;
      })
      .join('');
    return `<div class="swatch-group">
      <h3 class="subhead">${escapeHtml(section.title)}</h3>
      <div class="swatch-grid">${cards}</div>
    </div>`;
  }).join('');

  const dataVizBarsHtml = dataViz.light.categorical
    .map((lightHex, idx) => {
      const darkHex = dataViz.dark.categorical[idx] || lightHex;
      const heights = [62, 86, 54, 78, 92, 68, 74, 58];
      return `<div style="display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;justify-content:flex-end;">
        <div class="bar" style="width:100%;height:${heights[idx % heights.length]}%;background:var(--viz-${idx + 1});" title="Series ${idx + 1}: L ${lightHex} / D ${darkHex}"></div>
        <span class="mono-sm">S${idx + 1}</span>
      </div>`;
    })
    .join('');

  const dataVizChipsHtml = dataViz.light.categorical
    .map(
      (lightHex, idx) =>
        `<div class="swatch-card">
          <div class="swatch-split" style="height:36px;">
            <div style="background:${normalizeHex(lightHex)};" title="Light ${lightHex}"></div>
            <div style="background:${normalizeHex(dataViz.dark.categorical[idx] || lightHex)};" title="Dark ${dataViz.dark.categorical[idx]}"></div>
          </div>
          <div class="swatch-meta">
            <div class="swatch-name">Series ${idx + 1}</div>
            <div class="swatch-var">--viz-${idx + 1}</div>
          </div>
        </div>`,
    )
    .join('');

  const gradientPresets =
    safeSystem.gradientPresets?.light ?? buildPaletteGradientPresets(safeSystem.light, 'light');
  const gradientGalleryHtml = gradientPresets
    .map((preset) => {
      const stopDots = preset.stops
        .map(
          (hex) =>
            `<span class="dot" style="background:${normalizeHex(hex)};" title="${normalizeHex(hex)}"></span>`,
        )
        .join('');
      const roleTag =
        preset.id === (safeSystem.selectedBrandGradientId || 'silk-brand')
          ? 'Active Brand'
          : preset.id === (safeSystem.selectedHeroGradientId || 'aurora-mesh')
            ? 'Active Hero'
            : preset.category;
      return `<div class="swatch-card">
        <div class="bg-gradient-${escapeHtml(preset.id)}" style="height:86px;border-bottom:1px solid var(--color-border-subtle);padding:10px;display:flex;align-items:flex-end;justify-content:space-between;gap:6px;">
          <span class="mono-pill" style="opacity:0.92;">.${escapeHtml(`bg-gradient-${preset.id}`)}</span>
          <span class="mono-pill" style="opacity:0.92;">${escapeHtml(roleTag)}</span>
        </div>
        <div class="swatch-meta">
          <div class="swatch-name">${escapeHtml(preset.name)}</div>
          <div class="muted-sm" style="margin-top:2px;">${escapeHtml(preset.usage)}</div>
          <div style="display:flex;gap:4px;margin-top:8px;">${stopDots}</div>
        </div>
      </div>`;
    })
    .join('');

  const typeRowsHtml = typeSteps
    .map((s) => {
      const famVar =
        s.fontRole === 'display'
          ? 'var(--font-display)'
          : s.fontRole === 'mono'
            ? 'var(--font-mono)'
            : 'var(--font-body)';
      return `<div class="type-row">
        <div class="type-meta">
          <span class="mono-pill">${escapeHtml(s.token)}</span>
          <span class="muted-sm">${s.sizePx}px · ${s.sizeRem}rem · LH ${s.lineHeight} · LS ${escapeHtml(s.letterSpacing)} · W${s.fontWeight}</span>
        </div>
        <div class="type-sample" style="font-family:${famVar};font-size:${Math.min(s.sizePx, 44)}px;line-height:${s.lineHeight};letter-spacing:${escapeHtml(s.letterSpacing)};font-weight:${s.fontWeight};">
          ${escapeHtml(s.label)} — ${safeName}
        </div>
      </div>`;
    })
    .join('');

  const qaChecksHtml = qa.checks
    .map((chk) => {
      const badgeClass =
        chk.status === 'pass'
          ? 'badge-success'
          : chk.status === 'warn'
            ? 'badge-warning'
            : 'badge-error';
      return `<div class="qa-row">
        <div>
          <div class="qa-title">${escapeHtml(chk.title)}</div>
          <div class="muted-sm">${escapeHtml(chk.detail)}</div>
        </div>
        <div class="qa-right">
          <span class="mono-sm">${escapeHtml(chk.metric)}</span>
          <span class="status-badge ${badgeClass}">${escapeHtml(chk.status.toUpperCase())}</span>
        </div>
      </div>`;
    })
    .join('');

  const wcagRowsHtml = audit.items
    .map((item) => {
      const fg = normalizeHex(item.fgHex);
      const bg = normalizeHex(item.bgHex);
      const badgeClass =
        item.contrast.grade === 'AAA' || item.contrast.grade === 'AA'
          ? 'badge-success'
          : item.contrast.grade === 'AA Large'
            ? 'badge-warning'
            : 'badge-error';
      return `<tr>
        <td>${item.mode === 'light' ? 'Light' : 'Dark'}</td>
        <td>${escapeHtml(item.label)}</td>
        <td><span class="pair-chip" style="background:${bg};color:${fg};">Aa</span> <span class="mono-sm">${fg} / ${bg}</span></td>
        <td class="mono-sm"><strong>${item.contrast.ratio}:1</strong></td>
        <td class="mono-sm">Lc ${item.contrast.apcaLc}</td>
        <td><span class="status-badge ${badgeClass}">${escapeHtml(item.contrast.grade)}</span></td>
      </tr>`;
    })
    .join('');

  const reasoningHtml = system.reasoning
    .map((item) => {
      const lightHex = normalizeHex(system.light[item.tokenKey]);
      const darkHex = normalizeHex(system.dark[item.tokenKey]);
      return `<div class="reason-card">
        <div class="reason-head">
          <div class="reason-swatches">
            <span class="dot" style="background:${lightHex};" title="Light ${lightHex}"></span>
            <span class="dot" style="background:${darkHex};" title="Dark ${darkHex}"></span>
            <strong>${escapeHtml(item.role)}</strong>
          </div>
          <span class="mono-sm">${escapeHtml(formatCssVarName(item.tokenKey))} · ${escapeHtml(formatOklchString(lightHex))}</span>
        </div>
        <p class="body-sm">${escapeHtml(item.summary)}</p>
        <div class="reason-grid">
          <div><span class="label-xs">Light Mode</span><p class="muted-sm">${escapeHtml(item.lightModeLogic)}</p></div>
          <div><span class="label-xs">Dark Mode</span><p class="muted-sm">${escapeHtml(item.darkModeLogic)}</p></div>
        </div>
      </div>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en" class="${initialMode === 'dark' ? 'dark' : ''}" data-cvd="${initialCvdMode}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeName} — ChromaSpec Interactive Preview</title>
${googleFontsTags}  <style>
${cssVars}
    *, *::before, *::after { box-sizing: border-box; }
    html[data-cvd="deuteranopia"] main { filter: url(#cvd-deuteranopia); }
    html[data-cvd="protanopia"] main { filter: url(#cvd-protanopia); }
    html[data-cvd="tritanopia"] main { filter: url(#cvd-tritanopia); }
    html[data-cvd="grayscale"] main { filter: grayscale(1); }
    .topbar-controls { display:flex; align-items:center; gap:8px; }
    .cvd-select {
      padding: 7px 10px;
      border-radius: var(--radius-md);
      border: 1px solid var(--color-border-default);
      background: var(--color-bg-surface);
      color: var(--color-text-primary);
      font-family: var(--font-body);
      font-size: 12px;
      cursor: pointer;
    }
    .brand-logo-wrap { display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px; color:var(--color-primary); }
    .brand-logo-wrap svg { width:24px; height:24px; display:block; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--color-bg-canvas);
      color: var(--color-text-primary);
      font-family: var(--font-body);
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }
    h1, h2, h3, h4 {
      font-family: var(--font-display);
      margin: 0;
      letter-spacing: -0.025em;
    }
    p { margin: 0; }
    a { color: var(--color-primary-text); text-decoration: none; }
    .topbar {
      position: sticky;
      top: 0;
      z-index: var(--z-sticky);
      background: var(--color-bg-surface);
      border-bottom: 1px solid var(--color-border-subtle);
      backdrop-filter: blur(8px);
    }
    .topbar-inner {
      max-width: 1240px;
      margin: 0 auto;
      padding: 12px 20px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .brand-mark { display: flex; align-items: center; gap: 10px; font-weight: 700; font-family: var(--font-display); }
    .triplet { display: inline-flex; border-radius: 5px; overflow: hidden; border: 1px solid var(--color-border-default); }
    .triplet span { width: 12px; height: 12px; display: block; }
    .nav-links { display: flex; flex-wrap: wrap; gap: 16px; font-size: 13px; font-weight: 500; }
    .nav-links a { color: var(--color-text-secondary); }
    .nav-links a:hover { color: var(--color-primary-text); }
    .mode-btn {
      border: 1px solid var(--color-border-default);
      background: var(--color-bg-subtle);
      color: var(--color-text-primary);
      padding: 6px 12px;
      border-radius: var(--radius-md);
      font-size: 12px;
      font-weight: 600;
      font-family: var(--font-body);
      cursor: pointer;
    }
    .mode-btn:focus-visible, .btn:focus-visible, input:focus-visible {
      outline: none;
      box-shadow: var(--shadow-focus-ring);
    }
    .container { max-width: 1240px; margin: 0 auto; padding: 28px 20px 64px; display: flex; flex-direction: column; gap: 36px; }
    .hero {
      background: var(--gradient-hero);
      border: 1px solid var(--color-border-subtle);
      border-radius: var(--radius-xl);
      padding: 36px;
      box-shadow: var(--shadow-surface-md);
      display: grid;
      grid-template-columns: minmax(0, 1.35fr) minmax(280px, 0.9fr);
      gap: 28px;
      align-items: center;
    }
    @media (max-width: 860px) { .hero { grid-template-columns: 1fr; padding: 24px; } }
    .eyebrow {
      display: inline-block;
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--color-primary-text);
      background: var(--color-primary-subtle);
      padding: 4px 10px;
      border-radius: var(--radius-sm);
      margin-bottom: 14px;
    }
    .hero h1 { font-size: clamp(28px, 3.6vw, 44px); line-height: 1.1; margin-bottom: 12px; }
    .lead { font-size: 15px; color: var(--color-text-secondary); max-width: 60ch; }
    .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 22px; }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 10px 18px;
      border-radius: var(--radius-md);
      font-size: 13px;
      font-weight: 600;
      font-family: var(--font-body);
      cursor: pointer;
      border: 1px solid transparent;
      transition: opacity var(--duration-fast) var(--ease-standard);
    }
    .btn-primary { background: var(--color-primary); color: var(--color-on-primary); box-shadow: var(--shadow-brand-glow); }
    .btn-primary:hover { background: var(--color-primary-hover); }
    .btn-secondary { background: var(--color-secondary); color: var(--color-on-secondary); }
    .btn-secondary:hover { background: var(--color-secondary-hover); }
    .btn-ghost { background: var(--color-bg-surface); color: var(--color-text-primary); border-color: var(--color-border-default); }
    .summary-panel {
      background: var(--color-bg-surface);
      border: 1px solid var(--color-border-subtle);
      border-radius: var(--radius-lg);
      padding: 20px;
      box-shadow: var(--shadow-surface-sm);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .kpi-mini-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
    .kpi-mini {
      background: var(--color-bg-subtle);
      border: 1px solid var(--color-border-subtle);
      border-radius: var(--radius-md);
      padding: 12px;
    }
    .kpi-val { font-family: var(--font-display); font-size: 20px; font-weight: 700; }
    .section-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 14px; }
    .section-head h2 { font-size: 22px; }
    .muted-sm { font-size: 12px; color: var(--color-text-muted); }
    .body-sm { font-size: 13px; color: var(--color-text-secondary); }
    .mono-sm { font-family: var(--font-mono); font-size: 11px; color: var(--color-text-secondary); }
    .mono-pill {
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: var(--radius-sm);
      background: var(--color-bg-muted);
      color: var(--color-text-primary);
    }
    .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
    .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
    @media (max-width: 900px) { .grid-3, .grid-2 { grid-template-columns: 1fr; } }
    .card {
      background: var(--color-bg-surface);
      border: 1px solid var(--color-border-subtle);
      border-radius: var(--radius-lg);
      padding: 20px;
      box-shadow: var(--shadow-surface-sm);
    }
    .card-elevated {
      background: var(--color-bg-elevated);
      border: 1px solid var(--color-border-default);
      border-radius: var(--radius-lg);
      padding: 20px;
      box-shadow: var(--shadow-surface-md);
    }
    .dashboard-shell {
      display: grid;
      grid-template-columns: 210px minmax(0, 1fr);
      border: 1px solid var(--color-border-subtle);
      border-radius: var(--radius-xl);
      overflow: hidden;
      background: var(--color-bg-surface);
      box-shadow: var(--shadow-surface-md);
    }
    @media (max-width: 820px) { .dashboard-shell { grid-template-columns: 1fr; } }
    .sidebar {
      background: var(--color-bg-subtle);
      border-right: 1px solid var(--color-border-subtle);
      padding: 18px 14px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .nav-item { padding: 8px 10px; border-radius: var(--radius-md); font-size: 13px; font-weight: 500; color: var(--color-text-secondary); }
    .nav-item.active { background: var(--color-primary-subtle); color: var(--color-primary-text); font-weight: 600; }
    .dash-main { padding: 20px; display: flex; flex-direction: column; gap: 16px; }
    .bars { display: grid; grid-template-columns: repeat(8, 1fr); gap: 8px; align-items: end; height: 124px; padding-top: 10px; }
    .bar { border-radius: var(--radius-sm) var(--radius-sm) 2px 2px; min-height: 18px; }
    .alert {
      border-radius: var(--radius-md);
      padding: 12px 14px;
      font-size: 13px;
      border: 1px solid transparent;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .alert-success { background: var(--color-success-subtle); border-color: var(--color-success-border); color: var(--color-success-text); }
    .alert-warning { background: var(--color-warning-subtle); border-color: var(--color-warning-border); color: var(--color-warning-text); }
    .alert-error { background: var(--color-error-subtle); border-color: var(--color-error-border); color: var(--color-error-text); }
    .alert-info { background: var(--color-info-subtle); border-color: var(--color-info-border); color: var(--color-info-text); }
    .field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; }
    .field label { font-size: 12px; font-weight: 600; color: var(--color-text-primary); }
    .field input, .field select {
      background: var(--color-bg-subtle);
      border: 1px solid var(--color-border-default);
      color: var(--color-text-primary);
      border-radius: var(--radius-md);
      padding: 9px 12px;
      font-size: 13px;
      font-family: var(--font-body);
    }
    .pricing-featured {
      border: 2px solid var(--color-primary);
      background: var(--color-bg-elevated);
      box-shadow: var(--shadow-surface-lg);
    }
    .status-badge {
      display: inline-block;
      font-family: var(--font-mono);
      font-size: 10px;
      font-weight: 700;
      padding: 3px 7px;
      border-radius: var(--radius-sm);
      border: 1px solid transparent;
    }
    .badge-success { background: var(--color-success-subtle); color: var(--color-success-text); border-color: var(--color-success-border); }
    .badge-warning { background: var(--color-warning-subtle); color: var(--color-warning-text); border-color: var(--color-warning-border); }
    .badge-error { background: var(--color-error-subtle); color: var(--color-error-text); border-color: var(--color-error-border); }
    .badge-info { background: var(--color-info-subtle); color: var(--color-info-text); border-color: var(--color-info-border); }
    .swatch-group { margin-bottom: 22px; }
    .subhead { font-size: 15px; margin-bottom: 10px; color: var(--color-text-primary); }
    .swatch-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)); gap: 10px; }
    .swatch-card {
      background: var(--color-bg-surface);
      border: 1px solid var(--color-border-subtle);
      border-radius: var(--radius-md);
      overflow: hidden;
    }
    .swatch-split { display: grid; grid-template-columns: 1fr 1fr; height: 52px; border-bottom: 1px solid var(--color-border-subtle); }
    .swatch-meta { padding: 8px 10px; }
    .swatch-name { font-size: 12px; font-weight: 600; color: var(--color-text-primary); }
    .swatch-var { font-family: var(--font-mono); font-size: 10px; color: var(--color-text-muted); margin-top: 2px; word-break: break-all; }
    .swatch-hexes { display: flex; justify-content: space-between; font-family: var(--font-mono); font-size: 10px; color: var(--color-text-secondary); margin-top: 6px; }
    .type-row {
      padding: 14px 0;
      border-bottom: 1px solid var(--color-border-subtle);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .type-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .qa-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      padding: 12px 0;
      border-bottom: 1px solid var(--color-border-subtle);
    }
    .qa-title { font-size: 13px; font-weight: 600; color: var(--color-text-primary); }
    .qa-right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid var(--color-border-subtle); }
    th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--color-text-muted); background: var(--color-bg-subtle); }
    .pair-chip { display: inline-block; padding: 2px 7px; border-radius: 5px; font-weight: 700; font-size: 11px; margin-right: 6px; border: 1px solid var(--color-border-subtle); }
    .reason-card {
      background: var(--color-bg-surface);
      border: 1px solid var(--color-border-subtle);
      border-radius: var(--radius-lg);
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .reason-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; }
    .reason-swatches { display: flex; align-items: center; gap: 8px; }
    .dot { width: 14px; height: 14px; border-radius: 4px; border: 1px solid var(--color-border-default); display: inline-block; }
    .reason-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; padding-top: 8px; border-top: 1px solid var(--color-border-subtle); }
    @media (max-width: 640px) { .reason-grid { grid-template-columns: 1fr; } }
    .label-xs { display: block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--color-text-muted); margin-bottom: 3px; }
    .mobile-frame {
      max-width: 310px;
      background: var(--color-bg-canvas);
      border: 1px solid var(--color-border-strong);
      border-radius: 26px;
      padding: 16px;
      box-shadow: var(--shadow-surface-lg);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    @media print {
      .topbar, .mode-btn { display: none !important; }
      .container { padding: 0; gap: 20px; }
    }
  </style>
</head>
<body>
  <svg aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden;">
    <defs>
      <filter id="cvd-deuteranopia"><feColorMatrix type="matrix" values="0.625 0.375 0 0 0  0.70 0.30 0 0 0  0 0.30 0.70 0 0  0 0 0 1 0"/></filter>
      <filter id="cvd-protanopia"><feColorMatrix type="matrix" values="0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0"/></filter>
      <filter id="cvd-tritanopia"><feColorMatrix type="matrix" values="0.95 0.05 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0"/></filter>
    </defs>
  </svg>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand-mark">
        ${
          safeLogoSvg
            ? `<span class="brand-logo-wrap" aria-hidden="true">${safeLogoSvg}</span>`
            : `<span class="triplet" aria-hidden="true">
          <span style="background:var(--color-primary);"></span>
          <span style="background:var(--color-secondary);"></span>
          <span style="background:var(--color-accent);"></span>
        </span>`
        }
        <span>${safeName}</span>
      </div>
      <nav class="nav-links" aria-label="Preview sections">
        <a href="#dashboard">Workspace</a>
        <a href="#components">Components</a>
        <a href="#palette">55 Tokens</a>
        <a href="#dataviz">Data-Viz</a>
        <a href="#typography">Typography</a>
        <a href="#qa">QA &amp; APCA</a>
      </nav>
      <div class="topbar-controls">
        <select id="cvd-select" class="cvd-select" aria-label="Vision and CVD simulation mode">
          <option value="none"${initialCvdMode === 'none' ? ' selected' : ''}>Vision: Normal</option>
          <option value="deuteranopia"${initialCvdMode === 'deuteranopia' ? ' selected' : ''}>Deuteranopia</option>
          <option value="protanopia"${initialCvdMode === 'protanopia' ? ' selected' : ''}>Protanopia</option>
          <option value="tritanopia"${initialCvdMode === 'tritanopia' ? ' selected' : ''}>Tritanopia</option>
          <option value="grayscale"${initialCvdMode === 'grayscale' ? ' selected' : ''}>Grayscale</option>
        </select>
        <button type="button" id="theme-toggle" class="mode-btn" aria-label="Toggle Light and Dark Mode">
          Switch to ${initialMode === 'dark' ? 'Light' : 'Dark'} Mode
        </button>
      </div>
    </div>
  </header>

  <main class="container">
    <section class="hero">
      <div>
        <span class="eyebrow">${escapeHtml(archetype.badge)} · ${escapeHtml(system.platform)}</span>
        <h1>${safeHeadline}</h1>
        <p class="lead">${safeBrief}</p>
        <div class="actions">
          <button type="button" class="btn btn-primary">${escapeHtml(archetype.primaryCta)}</button>
          <button type="button" class="btn btn-secondary">${escapeHtml(archetype.secondaryCta)}</button>
          <a href="#palette" class="btn btn-ghost">Inspect 55 Tokens</a>
        </div>
      </div>
      <div class="summary-panel">
        <div class="label-xs">Verified System Architecture</div>
        <div class="kpi-mini-grid">
          <div class="kpi-mini">
            <div class="kpi-val">${qa.passCount}/${qa.totalChecks}</div>
            <div class="muted-sm">Color Theory QA</div>
          </div>
          <div class="kpi-mini">
            <div class="kpi-val">${audit.overallPassAA}/${audit.overallTotal}</div>
            <div class="muted-sm">WCAG 2.1 AA + APCA</div>
          </div>
          <div class="kpi-mini">
            <div class="kpi-val" style="font-size:16px;line-height:1.25;">${escapeHtml(displayFont)}</div>
            <div class="muted-sm">Display Font</div>
          </div>
          <div class="kpi-mini">
            <div class="kpi-val" style="font-size:16px;line-height:1.25;">${escapeHtml(qa.neutralFamily)}</div>
            <div class="muted-sm">Neutral (${escapeHtml(system.neutralTemperature || 'auto')})</div>
          </div>
        </div>
        <p class="muted-sm">${safeSummary}</p>
      </div>
    </section>

    <section id="dashboard">
      <div class="section-head">
        <h2>${escapeHtml(archetype.sectionTitle)}</h2>
        <span class="muted-sm">60% canvas · 30% structural cards · 10% brand accent</span>
      </div>
      <div class="dashboard-shell">
        <aside class="sidebar">
          <div class="label-xs" style="padding:4px 10px;">Workspace</div>
          ${archetype.navItems
            .map((item, idx) => `<div class="nav-item${idx === 0 ? ' active' : ''}">${escapeHtml(item)}</div>`)
            .join('')}
        </aside>
        <div class="dash-main">
          <div class="grid-3">
            ${archetype.kpis
              .map(
                (kpi) => `<div class="card">
                  <div class="muted-sm">${escapeHtml(kpi.label)}</div>
                  <div class="kpi-val" style="margin:4px 0;">${escapeHtml(kpi.value)}</div>
                  <span class="status-badge badge-${kpi.tone}">${escapeHtml(kpi.badge)}</span>
                </div>`,
              )
              .join('')}
          </div>
          <div class="grid-2">
            <div class="card">
              <div class="subhead">${escapeHtml(archetype.spotlightTitle)}</div>
              ${archetype.spotlightHtml}
            </div>
            <div class="card">
              <div class="subhead">${escapeHtml(archetype.tableTitle)}</div>
              <table>
                <thead><tr><th>${escapeHtml(archetype.tableCols[0])}</th><th>${escapeHtml(archetype.tableCols[1])}</th><th>${escapeHtml(archetype.tableCols[2])}</th></tr></thead>
                <tbody>
                  ${archetype.tableRows
                    .map(
                      (row) =>
                        `<tr><td>${escapeHtml(row.col1)}</td><td class="mono-sm">${escapeHtml(row.col2)}</td><td><span class="status-badge badge-${row.tone}">${escapeHtml(row.status)}</span></td></tr>`,
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section id="components">
      <div class="section-head">
        <h2>Forms, Semantic Alerts, Brand Banner &amp; Mobile Card</h2>
        <span class="muted-sm">Decoupled --gradient-brand CTA fills, focus rings, calibrated feedback states</span>
      </div>
      <div class="grid-3">
        <div class="card">
          <div class="subhead">${escapeHtml(archetype.formTitle)}</div>
          <div class="field">
            <label for="demo-email">${escapeHtml(archetype.formField1Label)}</label>
            <input id="demo-email" type="email" value="${escapeHtml(archetype.formField1Value)}" />
          </div>
          <div class="field">
            <label for="demo-role">${escapeHtml(archetype.formField2Label)}</label>
            <select id="demo-role">
              ${archetype.formOptions.map((opt) => `<option>${escapeHtml(opt)}</option>`).join('')}
            </select>
          </div>
          <button type="button" class="btn btn-primary" style="width:100%;">${escapeHtml(archetype.formSubmit)}</button>
        </div>

        <div class="card" style="display:flex;flex-direction:column;gap:10px;">
          <div class="subhead">Semantic Feedback States</div>
          <div class="alert alert-success"><strong>System Verified</strong><span>All 55 tokens pass Light &amp; Dark checks.</span></div>
          <div class="alert alert-warning"><strong>Review Recommended</strong><span>Check contrast before locking custom brand overrides.</span></div>
          <div class="alert alert-error"><strong>Action Required</strong><span>Validation failed — clear icon + copy required for CVD safety.</span></div>
          <div class="alert alert-info"><strong>Print &amp; PDF Ready</strong><span>Dedicated @media print tokens preserve white paper contrast.</span></div>
        </div>

        <div style="display:flex;flex-direction:column;gap:14px;">
          <div class="card bg-gradient-brand" style="color:var(--color-on-primary);border-color:transparent;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <strong>Decoupled Brand Fill</strong>
              <span class="mono-pill" style="background:rgba(255,255,255,0.18);color:var(--color-on-primary);">--gradient-brand</span>
            </div>
            <p style="font-size:13px;opacity:0.92;margin-bottom:14px;">Stays high-contrast for banners and promo cards even when --gradient-hero uses an atmospheric wash.</p>
            <button type="button" class="btn" style="width:100%;background:var(--color-bg-surface);color:var(--color-text-primary);">Explore Tokens</button>
          </div>
          <div class="mobile-frame">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="font-size:13px;">Mobile Companion</strong>
              <span class="status-badge badge-success">Synced</span>
            </div>
            <div class="card-elevated" style="padding:12px;">
              <div class="muted-sm">${escapeHtml(archetype.kpis[0].label)}</div>
              <div class="kpi-val" style="font-size:19px;">${escapeHtml(archetype.kpis[0].value)}</div>
            </div>
            <button type="button" class="btn btn-secondary" style="width:100%;padding:8px;">${escapeHtml(archetype.secondaryCta)}</button>
          </div>
        </div>
      </div>
    </section>

    <section id="dataviz">
      <div class="section-head">
        <h2>CVD-Safe Data Visualization (8 Series) &amp; Core Foundations</h2>
        <span class="muted-sm">Verified for Deuteranopia, Protanopia &amp; Tritanopia + Spacing, Radii &amp; Motion</span>
      </div>
      <div class="grid-2">
        <div class="card">
          <div class="subhead">8-Series Categorical Chart Preview</div>
          <div class="bars">${dataVizBarsHtml}</div>
          <div class="swatch-grid" style="margin-top:14px;grid-template-columns:repeat(4,minmax(0,1fr));">${dataVizChipsHtml}</div>
        </div>
        <div class="card" style="display:flex;flex-direction:column;gap:14px;">
          <div class="subhead">Core Foundation Tokens (${escapeHtml(system.mood === 'auto' ? 'balanced' : system.mood)} mood)</div>
          <div>
            <div class="label-xs">Border Radii</div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;">
              ${Object.entries(foundation.radii)
                .map(
                  ([k, v]) =>
                    `<div style="padding:8px 12px;border:1px solid var(--color-border-default);background:var(--color-bg-subtle);border-radius:${escapeHtml(v)};font-family:var(--font-mono);font-size:11px;">${escapeHtml(k)}: ${escapeHtml(v)}</div>`,
                )
                .join('')}
            </div>
          </div>
          <div>
            <div class="label-xs">Motion &amp; Easing</div>
            <div class="mono-sm">Fast ${escapeHtml(foundation.motion.durationFast)} · Normal ${escapeHtml(foundation.motion.durationNormal)} · Slow ${escapeHtml(foundation.motion.durationSlow)}</div>
            <div class="mono-sm" style="margin-top:4px;">Standard: ${escapeHtml(foundation.motion.easeStandard)}</div>
          </div>
          <div>
            <div class="label-xs">Layout Containers &amp; Z-Index</div>
            <div class="mono-sm">Prose ${escapeHtml(foundation.containerWidths.prose)} · Default ${escapeHtml(foundation.containerWidths.default)} · Wide ${escapeHtml(foundation.containerWidths.wide)}</div>
            <div class="mono-sm" style="margin-top:4px;">Sticky ${foundation.zIndex.sticky} · Dropdown ${foundation.zIndex.dropdown} · Modal ${foundation.zIndex.modal} · Toast ${foundation.zIndex.toast}</div>
          </div>
        </div>
      </div>
    </section>

    <section id="palette">
      <div class="section-head">
        <h2>Complete 55-Token Semantic Matrix</h2>
        <span class="muted-sm">Each swatch displays Light Mode (left) alongside Dark Mode (right)</span>
      </div>
      ${swatchSectionsHtml}
    </section>

    <section id="gradients">
      <div class="section-head">
        <h2>Perceptual OKLCH Gradient Suite (8 Presets)</h2>
        <span class="muted-sm">Brand (${escapeHtml(safeSystem.selectedBrandGradientId || 'silk-brand')}) decoupled from Hero (${escapeHtml(safeSystem.selectedHeroGradientId || 'aurora-mesh')})</span>
      </div>
      <div class="grid-3">${gradientGalleryHtml}</div>
    </section>

    <section id="reasoning">
      <div class="section-head">
        <h2>Color-by-Color Architecture Rationale</h2>
        <span class="muted-sm">Perceptual OKLCH logic and UI/UX usage rules</span>
      </div>
      <div class="grid-2">${reasoningHtml}</div>
    </section>

    <section id="typography">
      <div class="section-head">
        <h2>Typography Pairing &amp; Modular Scale</h2>
        <span class="muted-sm">${escapeHtml(displayFont)} / ${escapeHtml(bodyFont)} / ${escapeHtml(monoFont)}${scriptFallbacks.length ? ` · Scripts: ${escapeHtml(scriptFallbacks.join(', '))}` : ''} · ${escapeHtml(system.typography.scaleName)}</span>
      </div>
      <div class="card">${typeRowsHtml}</div>
    </section>

    <section id="qa">
      <div class="section-head">
        <h2>10-Check Color Theory QA &amp; ${audit.overallTotal}-Pair WCAG 2.1 + APCA Audit</h2>
        <span class="muted-sm">${qa.passCount}/${qa.totalChecks} QA Passed · ${audit.overallPassAA}/${audit.overallTotal} AA · ${audit.lightPassAAA + audit.darkPassAAA}/${audit.overallTotal} AAA · ${qa.cvdPairs.filter((p) => p.safe).length}/${qa.cvdPairs.length} CVD Safe</span>
      </div>
      <div class="grid-2">
        <div class="card">
          <div class="subhead">Color Theory &amp; 10-Pair 3-Type CVD Checks</div>
          ${qaChecksHtml}
        </div>
        <div class="card" style="overflow-x:auto;">
          <div class="subhead">WCAG 2.1 (incl. SC 1.4.11) &amp; Font-Weight APCA Lc Table</div>
          <table>
            <thead><tr><th>Mode</th><th>Pair</th><th>Swatches</th><th>WCAG</th><th>APCA</th><th>Grade</th></tr></thead>
            <tbody>${wcagRowsHtml}</tbody>
          </table>
        </div>
      </div>
    </section>
  </main>

  <script>
    (function () {
      var btn = document.getElementById('theme-toggle');
      var cvdSelect = document.getElementById('cvd-select');
      var root = document.documentElement;
      function syncLabel() {
        var isDark = root.classList.contains('dark');
        btn.textContent = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';
      }
      btn.addEventListener('click', function () {
        root.classList.toggle('dark');
        syncLabel();
      });
      if (cvdSelect) {
        cvdSelect.addEventListener('change', function () {
          root.setAttribute('data-cvd', cvdSelect.value || 'none');
        });
      }
      syncLabel();
    })();
  </script>
</body>
</html>`;
}

