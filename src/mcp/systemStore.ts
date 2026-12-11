import crypto from 'node:crypto';
import type { DesignSystemSpec } from '../types/designSystem';
import { auditDesignSystem } from '../utils/colorEngine';
import { runColorTheoryQa } from '../utils/colorQaEngine';

export interface StoredSystemSummary {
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

interface StoredRecord {
  system: DesignSystemSpec;
  updatedAt: string;
}

const MAX_STORED_SYSTEMS = 64;

export function createSafeSystemId(name?: string): string {
  const slug = String(name || 'system')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'system';
  const rand = crypto.randomBytes(3).toString('hex');
  return `cs-${slug}-${rand}`;
}

export class DesignSystemStore {
  private readonly records = new Map<string, StoredRecord>();
  private readonly maxItems: number;

  constructor(maxItems = MAX_STORED_SYSTEMS) {
    this.maxItems = maxItems;
  }

  save(system: DesignSystemSpec): DesignSystemSpec {
    const id =
      typeof system.id === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(system.id)
        ? system.id
        : createSafeSystemId(system.name);

    const storedSpec: DesignSystemSpec = {
      ...system,
      id,
      createdAt: system.createdAt || new Date().toISOString(),
    };

    // Refresh LRU order on update
    if (this.records.has(id)) {
      this.records.delete(id);
    }
    this.records.set(id, {
      system: storedSpec,
      updatedAt: new Date().toISOString(),
    });

    while (this.records.size > this.maxItems) {
      const oldestKey = this.records.keys().next().value;
      if (oldestKey) {
        this.records.delete(oldestKey);
      } else {
        break;
      }
    }

    return storedSpec;
  }

  get(id: string): DesignSystemSpec | null {
    if (!id || typeof id !== 'string') return null;
    const found = this.records.get(id);
    return found ? found.system : null;
  }

  delete(id: string): boolean {
    return this.records.delete(id);
  }

  clear(): void {
    this.records.clear();
  }

  count(): number {
    return this.records.size;
  }

  listSummaries(): StoredSystemSummary[] {
    const items = Array.from(this.records.values()).reverse();
    return items.map(({ system, updatedAt }) => {
      const audit = auditDesignSystem(system);
      const qa = runColorTheoryQa(system);
      return {
        id: system.id,
        name: system.name,
        projectBrief: system.projectBrief,
        platform: system.platform,
        mood: system.mood,
        source: system.source,
        createdAt: system.createdAt,
        updatedAt,
        lightPrimary: system.light.primary,
        lightSecondary: system.light.secondary,
        lightAccent: system.light.accent,
        darkPrimary: system.dark.primary,
        darkBgCanvas: system.dark.bgCanvas,
        displayFont: system.typography.displayFont,
        bodyFont: system.typography.bodyFont,
        qaPassCount: qa.passCount,
        qaTotalChecks: qa.totalChecks,
        wcagPassAA: audit.overallPassAA,
        wcagTotalPairs: audit.overallTotal,
      };
    });
  }
}

export const sharedDesignSystemStore = new DesignSystemStore();
