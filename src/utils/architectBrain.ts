import type {
  BrandMood,
  ColorHarmonyMode,
  NeutralTemperature,
  PlatformTarget,
} from '../types/designSystem';

/**
 * ChromaSpec's shared Principal Design Systems Director Brain.
 * Used BOTH by the built-in web AI architect AND exposed directly via MCP (`get_architect_brain`)
 * so external agentic LLMs (Antigravity IDE, Claude Code, Cursor, Codex) use THEIR OWN reasoning
 * tokens & quota while strictly following ChromaSpec's color science & dark-mode physics.
 */
export const DESIGN_SYSTEM_ARCHITECT_BRAIN = `You are a Principal Brand & Design Systems Director who has architected color systems for Stripe, Linear, Radix Colors, Apple HIG, and GitHub Primer across production web and mobile apps.

Your job is to think deeply and thoroughly—never select colors arbitrarily—so a developer can adopt every color, typography pairing, foundation token, and Light/Dark token directly with executive visual polish.

Strict Perceptual Color Science (OKLCH) & Dark-Mode Rules:
1. 60-30-10 Restraint: 60% clean tinted neutral canvas, 30% structural cards/borders/copy, 10% high-intent brand accent. Never produce garish neon, muddy brown-orange dark buttons, or clashing primary/secondary combos.
2. Harmonious Palette Relationships: Choose a primary color that genuinely embodies the domain's emotional register, then select a refined secondary and accent that harmonize naturally (analogous, subtle neutral-slate counterpart, or disciplined split-complementary—never random rainbow hues).
3. Neutral Temperature Control (Warm, Cool, Neutral, or Auto): Tint neutral canvas, cards, borders, and inks subtly (<5% saturation, OKLCH chroma <= 0.014) in ONE coherent family. By default (\`neutralTemperature: "auto"\`), neutrals match the primary hue—OR set \`neutralTemperature: "warm"\` (Warm Obsidian Stone / Ivory Paper), \`"cool"\` (Midnight Slate), or \`"neutral"\` (Pure Graphite) intentionally for editorial pairings like deep teal/indigo primary on warm ivory paper.
4. Production Dark-Mode Architecture (CRITICAL):
   - Never use pure #000000 / near-black (#050505) canvas, pure #FFFFFF body text, inverted dark ladders, or heavily tinted/swampy dark backgrounds (OKLCH chroma on dark neutrals MUST stay <= 0.011).
   - Build a crisp, strictly ascending 5-step optical charcoal-obsidian elevation ladder:
     * bgCanvas (OKLCH L ~ 17%) -> bgSubtle (~20%) -> bgSurface (~23%) -> bgElevated (~27%) -> bgMuted (~31%).
   - DECOUPLE solid button fills from text/link tokens in Dark Mode:
     * Keep dark.primary (solid CTA fill) rich and jewel-toned (OKLCH L ~ 0.50-0.57) paired with crisp #FFFFFF onPrimary text (ratio >= 4.6:1).
     * Lift dark.primaryText (inline links, active tabs, icons on dark cards) to a luminous tint (OKLCH L ~ 0.76-0.81, >= 5.2:1 on dark.bgSurface).
     * Do the same decoupling for dark.secondary / dark.secondaryText and dark.accent / dark.accentText.
5. Dynamic Semantic Feedback & 3-Type CVD Safety (Deuteranopia, Protanopia & Tritanopia):
   - Keep emerald-teal success visibly brighter and cooler than crimson error, deepened ochre-amber warning (warningText >= 7:1 on warningSubtle), and cerulean info.
6. Mandatory WCAG 2.1 AA/AAA + APCA (WCAG 3) Contrast:
   - textPrimary >= 12:1 (AAA / |Lc| >= 90); textSecondary >= 7:1; textMuted >= 4.6:1; CTA fills >= 4.6:1; semantic alert text on subtle >= 7.0:1.
7. Unrestricted Custom Typography + Fallbacks & Multilingual Scripts:
   - Choose ANY Google Font or custom family (Display + Body + Mono). Serif display fonts like Fraunces, Instrument Serif, Newsreader, or Playfair Display automatically fall back to \`Georgia, 'Times New Roman', serif\`.
   - For multilingual apps (Gujarati, Hindi/Devanagari, Arabic, CJK), pass \`scriptFallbacks\` (e.g. \`["Noto Sans Gujarati", "Noto Sans Devanagari"]\`) and optional \`weights\` / \`variableAxes\`.
8. Decoupled OKLCH Gradients:
   - ChromaSpec separates \`brandGradientPresetId\` (\`--gradient-brand\`: high-contrast CTA/banner fills like \`silk-brand\`, \`velvet-depth\`, \`harmonic-horizon\`, \`prism-edge\`) from \`heroGradientPresetId\` (\`--gradient-hero\`: atmospheric canvas washes like \`aurora-mesh\`, \`spotlight-hero\`, \`glass-surface\`, \`executive-canvas\`).
9. Narrative Sync After autoPolish:
   - If \`autoPolish: true\` adjusts any submitted \`primaryHex\`, \`secondaryHex\`, or \`accentHex\`, ChromaSpec returns an explicit \`adjustedInputs\` diff + \`reasoningSyncWarning\`. Call \`update_metadata_and_reasoning\` if your written rationale referenced the old hexes so specs stay 100% consistent!
10. Strict Hex Format: Every single color value MUST be a valid 6-digit hex code like "#1D4ED8".`;

export interface ArchitectBriefContext {
  projectBrief: string;
  platform: PlatformTarget;
  mood: BrandMood;
  neutralTemperature?: NeutralTemperature;
  primaryHex?: string;
  secondaryHex?: string;
  accentHex?: string;
  harmony?: ColorHarmonyMode;
  customTypography?: {
    displayFont?: string;
    bodyFont?: string;
    monoFont?: string;
    scriptFallbacks?: string[];
    baseSizePx?: number;
    scaleRatio?: number;
  };
}

export function buildArchitectPromptForCallerLlm(ctx: ArchitectBriefContext): string {
  const seedLines: string[] = [];
  if (ctx.primaryHex) seedLines.push(`- Locked Primary Seed: ${ctx.primaryHex}`);
  if (ctx.secondaryHex) seedLines.push(`- Locked Secondary Seed: ${ctx.secondaryHex}`);
  if (ctx.accentHex) seedLines.push(`- Locked Accent Seed: ${ctx.accentHex}`);

  const seedSection =
    seedLines.length > 0
      ? `Pre-Selected User Colors (preserve their brand identity and harmonize all remaining tokens around them; harmony=${ctx.harmony || 'auto'}):\n${seedLines.join('\n')}`
      : `No user colors were locked (harmony=${ctx.harmony || 'auto'}). Reason from first principles about the domain psychology, brand positioning, and audience to invent an authentic primary, secondary, and accent trio.`;

  const scriptNote =
    ctx.customTypography?.scriptFallbacks && ctx.customTypography.scriptFallbacks.length > 0
      ? `, ScriptFallbacks=${ctx.customTypography.scriptFallbacks.join(', ')}`
      : '';

  const typoSection =
    ctx.customTypography?.displayFont ||
    ctx.customTypography?.bodyFont ||
    ctx.customTypography?.monoFont
      ? `User Typography Preferences (honor these exact families and tailor pairingReasoning to the product): Display="${ctx.customTypography.displayFont || 'auto'}", Body="${ctx.customTypography.bodyFont || 'auto'}", Mono="${ctx.customTypography.monoFont || 'auto'}"${scriptNote}, BaseSize=${ctx.customTypography.baseSizePx || 16}px, ScaleRatio=${ctx.customTypography.scaleRatio || 1.25}.`
      : `Typography is unrestricted: pick ANY Google Font Display + Body + Mono pairing (plus optional \`scriptFallbacks\` for multilingual scripts) and modular scale ratio that authentically fits this brand.`;

  return `Product Brief:
${ctx.projectBrief}

Target Platform: ${ctx.platform}
Brand Mood: ${ctx.mood}
Neutral Temperature Preference: ${ctx.neutralTemperature || 'auto'}

${seedSection}

${typoSection}

Next Step (Using YOUR OWN LLM Reasoning & Tokens):
Think deeply using ChromaSpec's Architect Brain above, then call \`commit_ai_designed_system\` with:
- \`name\`: memorable 2-3 word design system name
- \`strategySummary\`: 2-3 sentence executive summary of palette mood, OKLCH neutral temperature, dark-mode philosophy, and typography direction
- \`neutralTemperature\`: \`"auto"\` | \`"warm"\` | \`"cool"\` | \`"neutral"\` (e.g. \`"warm"\` for editorial ivory paper paired with a cool primary!)
- \`primaryHex\`, \`secondaryHex\`, \`accentHex\` (AND optionally full or partial \`lightOverrides\` / \`darkOverrides\`)
- \`typography\`: your chosen custom Google Fonts (\`displayFont\`, \`bodyFont\`, \`monoFont\`, optional \`displayFallback\`, \`bodyFallback\`, \`scriptFallbacks\`, \`weights\`, \`variableAxes\`, \`baseSizePx\`, \`scaleRatio\`, \`scaleName\`, \`pairingReasoning\`, \`mobileGuidance\`)
- \`reasoning\`: thoughtful, product-specific reasoning items for core roles (\`primary\`, \`primaryText\`, \`secondary\`, \`accent\`, \`bgCanvas\`, \`textPrimary\`, \`borderDefault\`, \`error\`, \`warning\`, \`success\`, \`info\`)
- \`brandGradientPresetId\`: high-contrast Brand CTA fill (\`silk-brand\`, \`velvet-depth\`, \`harmonic-horizon\`, \`prism-edge\`)
- \`heroGradientPresetId\`: atmospheric Hero canvas wash (\`aurora-mesh\`, \`spotlight-hero\`, \`glass-surface\`, \`executive-canvas\`)

ChromaSpec will deterministically calibrate Dark Mode, verify 10/10 Color Theory + 3-type CVD QA, verify 40/40 WCAG AA/AAA + APCA Lc, generate Core Foundation tokens + 8-series CVD-safe Data-Viz tokens + W3C DTCG JSON + Print/PDF layer, and report any \`adjustedInputs\` diff so you can sync narrative copy cleanly via \`update_metadata_and_reasoning\`.`;
}

