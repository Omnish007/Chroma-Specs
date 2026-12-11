import fs from 'node:fs';
import path from 'node:path';
import type {
  ColorDriftFinding,
  DesignSystemSpec,
  PreviewThemeMode,
  SemanticTokenKey,
} from '../types/designSystem';
import { formatCssVarName, normalizeHex } from '../utils/colorEngine';
import { ORDERED_SEMANTIC_KEYS } from '../utils/codeGenerators';
import { oklchDistance } from '../utils/colorQaEngine';

export interface DriftScanOptions {
  mode?: PreviewThemeMode;
  maxFiles?: number;
  maxFindings?: number;
  includeTests?: boolean;
  extensions?: string[];
}

export interface DriftScanSummary {
  scannedDirectory: string;
  scannedFiles: number;
  skippedFiles: number;
  totalFindings: number;
  truncated: boolean;
  topOffendingFiles: Array<{ file: string; count: number }>;
  findings: ColorDriftFinding[];
}

const DEFAULT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.css',
  '.scss',
  '.html',
  '.vue',
  '.svelte',
  '.swift',
  '.kt',
]);

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.playwright-cli',
  'coverage',
  '.turbo',
  '.cache',
]);

const IGNORED_FILENAMES = new Set([
  'tokens.css',
  'tokens-modern.css',
  'theme-v4.css',
  'shadcn-theme.css',
  'tokens.dtcg.json',
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
]);

function isIgnoredTokenDefinitionFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  if (IGNORED_FILENAMES.has(lower)) return true;
  if (lower.endsWith('.chromaspec.json')) return true;
  if (/^tailwind\.config\.(ts|js|mjs|cjs)$/.test(lower)) return true;
  return false;
}

/**
 * Confines directory scans strictly within the active workspace root,
 * rejecting path traversal (`..`) and symlink escapes.
 */
export function resolveSafeScanDirectory(rawDir: string): {
  workspaceRoot: string;
  resolvedDir: string;
  relativeDir: string;
} {
  const trimmed = (rawDir || '.').trim();
  if (trimmed.includes('\0')) {
    throw new Error('Invalid scan directory: contains null byte.');
  }
  const workspaceRoot = fs.realpathSync(process.cwd());
  const candidate = path.resolve(workspaceRoot, trimmed);
  const rel = path.relative(workspaceRoot, candidate);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(
      `Path traversal blocked: "${rawDir}" escapes the active workspace directory.`,
    );
  }
  if (!fs.existsSync(candidate)) {
    throw new Error(`Directory not found inside workspace: "${rawDir}".`);
  }
  const realDir = fs.realpathSync(candidate);
  const realRel = path.relative(workspaceRoot, realDir);
  if (realRel.startsWith('..') || path.isAbsolute(realRel)) {
    throw new Error(
      `Symlink traversal blocked: "${rawDir}" resolves outside the active workspace directory.`,
    );
  }
  const stat = fs.statSync(realDir);
  if (!stat.isDirectory()) {
    throw new Error(`Scan target "${rawDir}" is not a directory.`);
  }
  return {
    workspaceRoot,
    resolvedDir: realDir,
    relativeDir: realRel || '.',
  };
}

function findClosestSemanticToken(
  hex: string,
  palette: DesignSystemSpec['light'],
): { token: SemanticTokenKey; hex: string; deltaE: number } {
  let bestToken: SemanticTokenKey = 'primary';
  let bestHex = palette.primary;
  let bestDelta = Number.POSITIVE_INFINITY;

  for (const key of ORDERED_SEMANTIC_KEYS) {
    const tokenHex = palette[key];
    const delta = oklchDistance(hex, tokenHex);
    if (delta < bestDelta) {
      bestDelta = delta;
      bestToken = key;
      bestHex = tokenHex;
    }
  }

  return {
    token: bestToken,
    hex: bestHex,
    deltaE: Number(bestDelta.toFixed(4)),
  };
}

/**
 * Scans source files inside a workspace-confined directory for hardcoded `#RGB` / `#RRGGBB`
 * color literals that bypass design tokens and recommends the closest semantic CSS custom
 * property via perceptual OKLCH distance.
 */
export function scanWorkspaceForColorDrift(
  system: DesignSystemSpec,
  targetDir = 'src',
  options: DriftScanOptions = {},
): DriftScanSummary {
  const { workspaceRoot, resolvedDir, relativeDir } = resolveSafeScanDirectory(targetDir);
  const mode: PreviewThemeMode = options.mode ?? 'light';
  const palette = system[mode];
  const maxFiles = Math.min(Math.max(options.maxFiles ?? 200, 1), 500);
  const maxFindings = Math.min(Math.max(options.maxFindings ?? 150, 1), 500);
  const includeTests = Boolean(options.includeTests);
  const allowedExtensions = options.extensions
    ? new Set(options.extensions.map((e) => (e.startsWith('.') ? e.toLowerCase() : `.${e.toLowerCase()}`)))
    : DEFAULT_EXTENSIONS;

  const filesToScan: string[] = [];
  let skippedFiles = 0;

  const walk = (dir: string) => {
    if (filesToScan.length >= maxFiles) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (filesToScan.length >= maxFiles) break;
      if (entry.isSymbolicLink()) {
        skippedFiles++;
        continue;
      }
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        walk(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!allowedExtensions.has(ext)) continue;
        if (isIgnoredTokenDefinitionFile(entry.name)) {
          skippedFiles++;
          continue;
        }
        if (!includeTests && /\.(test|spec)\.[a-z]+$/i.test(entry.name)) {
          skippedFiles++;
          continue;
        }
        const stat = fs.statSync(fullPath);
        if (stat.size > 262_144) {
          skippedFiles++;
          continue;
        }
        filesToScan.push(fullPath);
      }
    }
  };

  walk(resolvedDir);

  const findings: ColorDriftFinding[] = [];
  const fileCounts = new Map<string, number>();
  let truncated = false;

  const hexLiteralRegex =
    /(?<![a-zA-Z0-9_-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![a-zA-Z0-9_-])/g;

  for (const absFile of filesToScan) {
    const relFile = path.relative(workspaceRoot, absFile);
    const content = fs.readFileSync(absFile, 'utf8');
    const lines = content.split(/\r?\n/);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      // Skip pure comment lines, CSS custom property definitions, or CSS ID selectors (e.g. `#add {`)
      if (
        trimmed.startsWith('//') ||
        trimmed.startsWith('*') ||
        trimmed.startsWith('/*') ||
        /^--color-[a-z0-9-]+\s*:/.test(trimmed) ||
        /^#[a-zA-Z0-9_-]+\s*[{,:]/.test(trimmed)
      ) {
        continue;
      }

      hexLiteralRegex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = hexLiteralRegex.exec(line)) !== null) {
        // Skip HTML fragment links (`href="#abc"`), SVG `url(#def)`, or anchor/id references
        const prefix = line.slice(Math.max(0, match.index - 18), match.index);
        if (
          /(?:href|to|xlink:href|for)\s*=\s*["']\s*$/i.test(prefix) ||
          /url\(\s*["']?\s*$/i.test(prefix)
        ) {
          continue;
        }

        const rawHex = match[0];
        const opaqueBase = rawHex.length === 9 ? rawHex.slice(0, 7) : rawHex;
        const normalized = normalizeHex(opaqueBase);
        const reportedHex = rawHex.length === 9 ? rawHex.toUpperCase() : normalized;
        const closest = findClosestSemanticToken(normalized, palette);

        if (findings.length >= maxFindings) {
          truncated = true;
          break;
        }

        findings.push({
          file: relFile,
          line: i + 1,
          column: match.index + 1,
          rawHex: reportedHex,
          suggestedToken: closest.token,
          suggestedCssVar: `var(${formatCssVarName(closest.token)})`,
          suggestedHex: closest.hex,
          deltaE: closest.deltaE,
          lineSnippet: trimmed.slice(0, 120),
        });
        fileCounts.set(relFile, (fileCounts.get(relFile) ?? 0) + 1);
      }
      if (truncated) break;
    }
    if (truncated) break;
  }

  const topOffendingFiles = Array.from(fileCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([file, count]) => ({ file, count }));

  return {
    scannedDirectory: relativeDir,
    scannedFiles: filesToScan.length,
    skippedFiles,
    totalFindings: findings.length,
    truncated,
    topOffendingFiles,
    findings,
  };
}
