import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDesignSystemFromSeeds } from './colorEngine';
import {
  detectPreviewArchetype,
  escapeHtml,
  generateStandaloneHtmlPreview,
  sanitizeFontName,
  slugifyFilename,
} from './htmlPreviewGenerator';

test('escapeHtml, sanitizeFontName, and slugifyFilename neutralize unsafe characters', () => {
  assert.equal(
    escapeHtml('<script>alert("xss")</script>&\''),
    '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;&amp;&#39;',
  );
  assert.equal(sanitizeFontName('Plus Jakarta Sans"; } body{display:none}'), 'Plus Jakarta Sans bodydisplaynone');
  assert.equal(sanitizeFontName('!!!', 'Fallback Sans'), 'Fallback Sans');
  assert.equal(slugifyFilename('Cohort Academy — EdTech 2.0!'), 'cohort-academy-edtech-2-0');
});

test('generateStandaloneHtmlPreview outputs valid interactive Light/Dark HTML and escapes adversarial inputs', () => {
  const base = buildDesignSystemFromSeeds({
    name: 'Test <script>alert(1)</script> Studio',
    projectBrief: 'Brief with "quotes" & </style><img src=x onerror=alert(1)>',
    platform: 'web-mobile',
    mood: 'technical',
    seeds: {
      primary: '#2563EB',
      usePrimary: true,
      secondary: '#0D9488',
      useSecondary: true,
      accent: '#D97706',
      useAccent: false,
      harmony: 'auto',
    },
    source: 'algorithmic',
  });

  const html = generateStandaloneHtmlPreview(base, {
    initialMode: 'dark',
    initialCvdMode: 'deuteranopia',
    customLogoSvg: '<svg viewBox="0 0 24 24" onload="alert(1)"><script>alert(1)</script><circle cx="12" cy="12" r="8" fill="currentColor"/></svg>',
    customHeadline: 'Custom Brand Headline',
  });

  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.includes('<html lang="en" class="dark" data-cvd="deuteranopia">'));
  assert.ok(html.includes('id="cvd-select"'));
  assert.ok(html.includes('id="cvd-deuteranopia"'));
  assert.ok(html.includes('Custom Brand Headline'));
  assert.ok(html.includes('<circle cx="12" cy="12" r="8" fill="currentColor" />'));
  assert.equal(html.includes('onload="alert(1)"'), false);
  assert.ok(html.includes('--color-primary:'));
  assert.ok(html.includes('--color-primary-border:'));
  assert.ok(html.includes('--color-bg-canvas:'));
  assert.ok(html.includes('.dark {'));
  assert.ok(html.includes('id="theme-toggle"'));
  assert.ok(html.includes('APCA Lc'));
  assert.ok(html.includes('--viz-1:'));
  assert.ok(html.includes('@media print'));
  // Ensure XSS payloads were strictly escaped
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.equal(html.includes('<img src=x onerror=alert(1)>'), false);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('detectPreviewArchetype and HTML preview adapt to editorial-photo and multilingual audio-transcription briefs', () => {
  const photoSys = buildDesignSystemFromSeeds({
    name: 'Atelier Lumina',
    projectBrief: 'Editorial wedding & portrait photography studio and private client gallery proofing.',
    platform: 'web-mobile',
    mood: 'editorial',
    neutralTemperature: 'warm',
    seeds: {
      primary: '#0F766E',
      usePrimary: true,
      secondary: '#7C2D12',
      useSecondary: false,
      accent: '#D97706',
      useAccent: false,
      harmony: 'auto',
    },
    typography: { displayFont: 'Fraunces', bodyFont: 'Work Sans', monoFont: 'JetBrains Mono' },
  });
  assert.equal(detectPreviewArchetype(photoSys.projectBrief, photoSys.name, photoSys.typography.scriptFallbacks).id, 'editorial-photo');
  const photoHtml = generateStandaloneHtmlPreview(photoSys);
  assert.ok(photoHtml.includes('Client Galleries') || photoHtml.includes('Proofing'));
  assert.ok(photoHtml.includes("Georgia, 'Times New Roman', serif"));

  const audioSys = buildDesignSystemFromSeeds({
    name: 'Vani Transcribe',
    projectBrief: 'Multilingual Gujarati & Hindi podcast audio transcription and subtitle workbench.',
    platform: 'web-saas',
    mood: 'technical',
    seeds: {
      primary: '#1D4ED8',
      usePrimary: true,
      secondary: '#0D9488',
      useSecondary: false,
      accent: '#D97706',
      useAccent: false,
      harmony: 'auto',
    },
    typography: {
      displayFont: 'Plus Jakarta Sans',
      bodyFont: 'DM Sans',
      monoFont: 'JetBrains Mono',
      scriptFallbacks: ['Noto Sans Gujarati', 'Noto Sans Devanagari'],
    },
  });
  assert.equal(detectPreviewArchetype(audioSys.projectBrief, audioSys.name, audioSys.typography.scriptFallbacks).id, 'audio-transcription');
  const audioHtml = generateStandaloneHtmlPreview(audioSys);
  assert.ok(audioHtml.includes('Noto+Sans+Gujarati'));
  assert.ok(audioHtml.includes('Transcription') || audioHtml.includes('Waveform') || audioHtml.includes('Speakers'));
});

test('generateStandaloneHtmlPreview omits empty Google Fonts <link> for all-system fonts and escapes &amp; when present', () => {
  const systemOnly = buildDesignSystemFromSeeds({
    name: 'Native System Fonts',
    projectBrief: 'Zero-network offline workstation app',
    platform: 'web-saas',
    mood: 'editorial',
    seeds: {
      primary: '#1D4ED8',
      usePrimary: true,
      secondary: '#0F766E',
      useSecondary: false,
      accent: '#D97706',
      useAccent: false,
      harmony: 'auto',
    },
    typography: {
      displayFont: 'Georgia',
      bodyFont: 'Arial',
      monoFont: 'Consolas',
    },
  });

  const sysHtml = generateStandaloneHtmlPreview(systemOnly);
  assert.equal(sysHtml.includes('fonts.googleapis.com/css2'), false);
  assert.equal(sysHtml.includes('href=""'), false);

  const webFontSys = buildDesignSystemFromSeeds({
    name: 'Web Font Check',
    projectBrief: 'Editorial web studio',
    platform: 'web-saas',
    mood: 'editorial',
    seeds: {
      primary: '#0F4C5C',
      usePrimary: true,
      secondary: '#8C5A2B',
      useSecondary: false,
      accent: '#C46D28',
      useAccent: false,
      harmony: 'auto',
    },
    typography: {
      displayFont: 'Fraunces',
      bodyFont: 'Work Sans',
      monoFont: 'JetBrains Mono',
    },
  });
  const webHtml = generateStandaloneHtmlPreview(webFontSys);
  assert.ok(webHtml.includes('fonts.googleapis.com/css2'));
  assert.ok(webHtml.includes('&amp;display=swap'));
});
