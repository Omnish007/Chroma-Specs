# ChromaSpec — Production Color Palette, Typography & Design System Studio

**ChromaSpec** is an interactive design system studio and Model Context Protocol (MCP) server for crafting perceptually uniform **OKLCH** color palettes, modular typography scales, and **WCAG / APCA**-audited light and dark themes—complete with live multi-screen UI previews, brownfield token auditing, codebase color-drift scanning, and multi-platform production exports.

---

## Key Capabilities

### 1. Guided Design System Wizard & Dual Generation Engines
- **Instant OKLCH Engine**: Deterministic, zero-key synthesis from a project brief, platform target (`web-saas`, `mobile-app`, `web-mobile`), brand mood (`institutional`, `editorial`, `technical`, `vibrant`, `auto`), color harmony mode (`analogous`, `split-complementary`, `complementary`, `monochrome-accent`), and optional locked brand seed colors.
- **AI Design System Architect (`/api/generate-system`)**: Optional server-side Gemini integration (`@google/genai`) that reasons over domain semantics, typography pairings, and brand personality to produce structured Light & Dark token systems with role-by-role rationale.

### 2. Semantic Light & Dark Color Architecture
- **Decoupled Interactive & Text Tokens**: Separate fill tokens (`primary`, `secondary`, `accent`) and accessible ink tokens (`primaryText`, `secondaryText`, `accentText`) with full hover/active/subtle/border states and neutral surface ladders.
- **Perceptual OKLCH Calibration**: 11-step tonal scales, neutral temperature controls, calibrated dark-mode elevation surfaces, alpha transparency scales, 8 interpolated OKLCH brand/hero gradient presets, elevation shadows, and categorical data-visualization palettes.

### 3. Modular Typography Scale Studio
- Curated display/body/mono Google Font pairings with dynamic font loading and script-safe fallback stacks.
- Configurable base size and modular scale ratios (`computeTypeScale`) with live interactive specimen inspection.

### 4. Accessibility & Color-Theory QA Engine
- **WCAG 2.1 AA / AAA & APCA**: Pairwise contrast matrix across Light and Dark modes with font-weight-aware APCA `Lc` scoring and a custom foreground/background contrast tester.
- **CVD Simulation**: Deuteranopia, Protanopia, and Tritanopia color-vision deficiency simulation with perceptual $\Delta E_{\text{OK}}$ checks.
- **10-Point Color-Theory QA & Auto-Polish**: Validates harmony invariants and repairs failing contrast pairs individually or across the entire system in one click.

### 5. Live Multi-Screen Preview & Production Exports
- **Live UI Canvas**: Interactive Light/Dark preview across Marketing, SaaS Dashboard, Forms & Workflow, Feedback/Editorial, and Mobile Suite views, plus standalone downloadable HTML previews (`/api/preview/:id`).
- **10 Export Formats**:
  - Markdown Design Spec
  - CSS Custom Properties (modern OKLCH + hex fallbacks)
  - Tailwind CSS v4 (`@theme`) & Tailwind CSS v3 (`tailwind.config.ts`)
  - shadcn/ui CSS Variables
  - W3C Design Tokens Community Group (DTCG) JSON
  - SwiftUI (`Color` extensions) & Jetpack Compose (`Color` / theme tokens)
  - Inline `<style>` snippet
  - Versioned `chromaspec.lock.json` lockfile (`v1.3.0`)
- **Brownfield Reverse-Audit & Drift Scanning**: Parse existing CSS variables, Tailwind configs, or DTCG JSON into ChromaSpec for auditing, and scan local source files to detect hardcoded hex/color drift against your active design tokens.

### 6. Built-In Model Context Protocol (MCP) Server
- Exposes **24 MCP tools**, **7 `chromaspec://` resources**, and **2 prompts** over **Streamable HTTP** (`POST /mcp`) and **stdio** (`npm run mcp:stdio`).
- Includes an interactive **MCP Hub** in the UI for inspecting endpoints, copying client configs (Antigravity, Claude Code, Codex, stdio), testing tools live, and opening agent-created systems directly in the studio.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Motion, Lucide React, `react-markdown` |
| **Backend & API** | Node.js, Express 4, `@google/genai`, Zod |
| **MCP Server** | `@modelcontextprotocol/sdk` (Streamable HTTP + `StdioServerTransport`) |
| **Testing** | Node.js built-in test runner (`node:test`) |

---

## Getting Started

### Prerequisites
- **Node.js** 20+ (tested on Node 24)
- **npm** or **Bun** (`bun.lock` is included)
- *(Optional)* A **Gemini API key** if you want to use server-side AI generation in addition to the deterministic Instant OKLCH Engine.

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy the example environment file and configure as needed:

```bash
cp .env.example .env.local
```

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Optional | — | Enables `/api/generate-system` AI generation. Without it, the Instant OKLCH Engine and all MCP tools still work. |
| `APP_URL` | Optional | Request host / `http://localhost:3000` | Public base URL used for generated studio and HTML preview links. |
| `CHROMASPEC_URL` | Optional | `APP_URL` or `http://localhost:3000` | Base URL used by `mcp-stdio.ts` when generating preview/studio links. |
| `PORT` | Optional | `3000` | Port for the Express + Vite server. |

### 3. Run in Development

```bash
npm run dev
```

Starts the Express server with Vite middleware at `http://localhost:3000`.

### 4. Production Build & Start

```bash
npm run build
NODE_ENV=production npm start
```

> **Note:** On Node.js versions without native TypeScript execution for `server.ts`, use `tsx server.ts` or compile your server entrypoint before running in production.

---

## Scripts

| Script | Command | Description |
| --- | --- | --- |
| `npm run dev` | `tsx server.ts` | Start local development server (Express + Vite + MCP HTTP) |
| `npm start` | `node server.ts` | Start server (intended for production after `npm run build`) |
| `npm run build` | `vite build` | Build frontend assets into `dist/` |
| `npm run preview` | `vite preview` | Preview built frontend bundle |
| `npm run mcp:stdio` | `tsx mcp-stdio.ts` | Launch the standalone MCP server over stdio |
| `npm run lint` | `tsc --noEmit` | Run TypeScript typechecking |
| `npm run clean` | `rm -rf dist server.js` | Remove build artifacts |

---

## MCP Integration

ChromaSpec can be connected to MCP-compatible coding agents and IDEs via **Streamable HTTP** (`http://localhost:3000/mcp`) or **stdio**.

### Streamable HTTP (with `npm run dev` running)

**Antigravity / JSON MCP config:**
```json
{
  "mcpServers": {
    "chroma-spec": {
      "serverUrl": "http://localhost:3000/mcp",
      "url": "http://localhost:3000/mcp",
      "type": "http"
    }
  }
}
```

**Claude Code CLI:**
```bash
claude mcp add --transport http chroma-spec http://localhost:3000/mcp
```

**Codex (`config.toml`):**
```toml
[mcp_servers.chroma-spec]
url = "http://localhost:3000/mcp"
```

### Stdio Transport

```json
{
  "mcpServers": {
    "chroma-spec": {
      "command": "npm",
      "args": ["run", "mcp:stdio"],
      "env": {
        "CHROMASPEC_URL": "http://localhost:3000"
      }
    }
  }
}
```

### Exposed MCP Capabilities
- **Tools (24)**:
  - *AI Architect & Generation*: `get_architect_brain`, `commit_ai_designed_system`, `derive_palette_from_colors`, `list_catalog_options`, `generate_design_system`, `regenerate_variation`
  - *Workspace & Editing*: `list_design_systems`, `get_design_system`, `edit_color_tokens`, `update_metadata_and_reasoning`, `update_typography`, `select_gradient_preset`, `delete_design_system`
  - *Audit & QA*: `audit_wcag_contrast`, `check_color_contrast`, `optimize_wcag_contrast`, `fix_single_contrast_pair`, `run_color_theory_qa`, `auto_polish_qa`
  - *Export, Preview & Brownfield*: `export_design_artifacts`, `generate_html_preview`, `import_design_system`, `audit_existing_tokens`, `scan_color_drift`
- **Resources (7)**: `chromaspec://catalog`, `chromaspec://systems`, and per-system `spec.md`, `tokens.css`, `tailwind.config.ts`, `tokens.dtcg.json`, `preview.html`
- **Prompts (2)**: `architect_design_system`, `audit_and_fix_palette`

> **Workspace Persistence Note:** The MCP server stores active systems in an in-memory store (`DesignSystemStore`, capped at 64 systems) synced with `/api/mcp/systems`, while the browser studio also persists saved systems in `localStorage`. Export a `chromaspec.lock.json` lockfile or code artifacts to version systems in Git.

---

## Server API Endpoints

| Method & Path | Description |
| --- | --- |
| `GET /api/health` | Health check returning MCP readiness and tool count |
| `POST /api/generate-system` | Generate a complete Light & Dark design system via Gemini |
| `POST /mcp` | Stateless Streamable HTTP MCP endpoint |
| `GET /api/mcp/info` | Server metadata, active MCP endpoint URL, and tool catalog |
| `GET /api/mcp/systems` | List stored design system summaries |
| `GET /api/mcp/systems/:id` | Fetch a full stored design system spec |
| `POST /api/mcp/systems` | Save/sync a validated lockfile or design system spec |
| `DELETE /api/mcp/systems/:id` | Remove a stored design system |
| `GET /api/preview/:id` | Render standalone interactive HTML preview |
| `GET /api/preview/:id/download` | Download standalone HTML preview as an attachment |

---

## Project Structure

```text
.
├── server.ts                      # Express server, Gemini API route, MCP HTTP & preview endpoints
├── mcp-stdio.ts                   # Standalone stdio entrypoint for MCP clients
├── index.html                     # Vite HTML entry
├── vite.config.ts                 # Vite + React + Tailwind v4 configuration
├── .env.example                   # Environment variable template
└── src/
    ├── App.tsx                    # Studio shell, navigation, and local persistence
    ├── data/presets.ts            # Domain briefs, font pairings, and modular scale ratios
    ├── types/designSystem.ts      # Core TypeScript domain types
    ├── components/
    │   ├── DesignWizard.tsx       # 3-step creation wizard (AI & Instant OKLCH)
    │   ├── LivePreviewCanvas.tsx  # Multi-screen interactive preview host
    │   ├── ColorSystemView.tsx    # Semantic swatches, tonal ramps, gradients & data viz
    │   ├── TypographyView.tsx     # Type scale inspector & font pairing controls
    │   ├── WcagAuditView.tsx      # WCAG AA/AAA, APCA Lc, CVD simulation & QA fixes
    │   ├── SpecExportView.tsx     # Multi-format code export, lockfile & brownfield audit
    │   ├── McpHubView.tsx         # Live MCP endpoint guide & interactive tool runner
    │   └── preview/               # Marketing, Dashboard, Forms, Feedback & Mobile sections
    ├── mcp/
    │   ├── serverFactory.ts       # MCP server definition (24 tools, 7 resources, 2 prompts)
    │   ├── systemStore.ts         # In-memory workspace store for MCP & preview routes
    │   └── driftScanner.ts        # Codebase scanner for hardcoded color drift
    └── utils/
        ├── colorEngine.ts         # OKLCH conversions, contrast math, tonal & theme synthesis
        ├── colorQaEngine.ts       # 10-point color-theory QA & CVD simulation engine
        ├── codeGenerators.ts      # CSS, Tailwind v3/v4, shadcn/ui, DTCG, SwiftUI, Compose, MD
        ├── tokenWorkflow.ts       # Lockfile v1.3.0 serialization, SVG sanitization & brownfield parser
        ├── htmlPreviewGenerator.ts# Self-contained HTML preview generator
        ├── architectBrain.ts      # System prompt & ruleset for AI design system synthesis
        └── fontLoader.ts          # Dynamic Google Fonts loader & fallback sanitization
```
