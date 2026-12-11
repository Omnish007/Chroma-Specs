import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Search,
  Settings,
  Terminal,
  Users,
  X,
} from 'lucide-react';
import { hexToRgbaString } from '../../utils/colorEngine';
import type { PreviewContextProps } from './previewTypes';

interface DemoRow {
  id: string;
  customer: string;
  plan: string;
  date: string;
  amount: string;
  status: 'Paid' | 'Pending' | 'Failed' | 'Processing';
}

const DEMO_TRANSACTIONS: DemoRow[] = [
  { id: 'INV-4092', customer: 'Northstar Logistics', plan: 'Enterprise Annual', date: 'Dec 10, 2026', amount: '$14,400.00', status: 'Paid' },
  { id: 'INV-4091', customer: 'Helios BioLabs', plan: 'Scale Workspace', date: 'Dec 09, 2026', amount: '$3,280.00', status: 'Pending' },
  { id: 'INV-4090', customer: 'Kanso Architectural', plan: 'Pro Team', date: 'Dec 08, 2026', amount: '$1,190.00', status: 'Failed' },
  { id: 'INV-4089', customer: 'Meridian Freight', plan: 'Enterprise Annual', date: 'Dec 07, 2026', amount: '$9,600.00', status: 'Processing' },
  { id: 'INV-4088', customer: 'Vellum Publishing', plan: 'Scale Workspace', date: 'Dec 06, 2026', amount: '$2,450.00', status: 'Paid' },
  { id: 'INV-4087', customer: 'Solstice Energy', plan: 'Pro Team', date: 'Dec 05, 2026', amount: '$1,840.00', status: 'Paid' },
];

const MONTHLY_CHART_DATA = [
  { month: 'Jul', primary: 58, secondary: 36, trend: 46 },
  { month: 'Aug', primary: 66, secondary: 42, trend: 55 },
  { month: 'Sep', primary: 61, secondary: 45, trend: 52 },
  { month: 'Oct', primary: 79, secondary: 52, trend: 71 },
  { month: 'Nov', primary: 86, secondary: 58, trend: 79 },
  { month: 'Dec', primary: 94, secondary: 64, trend: 90 },
];

const SIDEBAR_LINKS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'transactions', label: 'Ledger', icon: CreditCard },
  { id: 'projects', label: 'Workflows', icon: FolderKanban },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'logs', label: 'Audit Logs', icon: Terminal },
  { id: 'settings', label: 'Settings', icon: Settings },
] as const;

export const PreviewDashboardSection: React.FC<PreviewContextProps> = ({
  system,
  previewMode,
  p,
  g,
  s,
  displayFontFamily,
  monoFontFamily,
  stepSize,
  onJumpToCode,
  compact = false,
}) => {
  const [activeNav, setActiveNav] = useState<string>('overview');
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [tableStatusFilter, setTableStatusFilter] = useState<'All' | DemoRow['status']>('All');
  const [tableSearch, setTableSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>(['INV-4092']);
  const [page, setPage] = useState(1);

  const filteredRows = DEMO_TRANSACTIONS.filter((row) => {
    const matchesStatus = tableStatusFilter === 'All' || row.status === tableStatusFilter;
    const matchesQuery =
      tableSearch.trim() === '' ||
      row.customer.toLowerCase().includes(tableSearch.toLowerCase()) ||
      row.id.toLowerCase().includes(tableSearch.toLowerCase());
    return matchesStatus && matchesQuery;
  });

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const statusStyle = (status: DemoRow['status']) => {
    switch (status) {
      case 'Paid':
        return { bg: p.successSubtle, border: p.successBorder, text: p.successText, icon: p.success };
      case 'Pending':
        return { bg: p.warningSubtle, border: p.warningBorder, text: p.warningText, icon: p.warning };
      case 'Failed':
        return { bg: p.errorSubtle, border: p.errorBorder, text: p.errorText, icon: p.error };
      case 'Processing':
        return { bg: p.infoSubtle, border: p.infoBorder, text: p.infoText, icon: p.info };
    }
  };

  const commandActions = [
    { label: 'Export CSS & Tailwind Config', hint: 'Spec & Code', action: onJumpToCode },
    { label: 'Switch to Ledger View', hint: 'Navigation', action: () => setActiveNav('transactions') },
    { label: 'Filter Failed Settlements', hint: 'Table Filter', action: () => setTableStatusFilter('Failed') },
    { label: 'Reset Table Filters', hint: 'Table Filter', action: () => { setTableStatusFilter('All'); setTableSearch(''); } },
  ].filter((a) => !cmdQuery.trim() || a.label.toLowerCase().includes(cmdQuery.toLowerCase()));

  return (
    <div className="space-y-6">
      {/* 1. FULL APPLICATION SHELL (SIDEBAR + TOPBAR + COMMAND PALETTE + KPIS + 3 CHARTS) */}
      <div
        className={`rounded-xl overflow-hidden grid grid-cols-1 ${compact ? '' : 'lg:grid-cols-[224px_minmax(0,1fr)]'}`}
        style={{
          backgroundColor: p.bgSurface,
          border: `1px solid ${p.borderDefault}`,
          boxShadow: s.surfaceSm,
        }}
      >
        {/* Realistic App Sidebar (bgSubtle) */}
        <aside
          aria-label="Preview application sidebar"
          className="p-4 flex flex-col justify-between gap-6"
          style={{
            backgroundColor: p.bgSubtle,
            borderBottom: `1px solid ${p.borderSubtle}`,
            borderRight: `1px solid ${p.borderSubtle}`,
          }}
        >
          <div className="space-y-5">
            {/* Workspace Switcher */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="h-7 w-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0"
                  style={{ backgroundImage: g.brand, color: p.onPrimary }}
                >
                  {system.name.slice(0, 1)}
                </span>
                <div className="min-w-0">
                  <div
                    className="text-xs font-bold truncate"
                    style={{ fontFamily: displayFontFamily, color: p.textPrimary }}
                  >
                    {system.name}
                  </div>
                  <div className="text-[10px] truncate" style={{ color: p.textMuted }}>
                    Production Workspace
                  </div>
                </div>
              </div>
            </div>

            {/* Sidebar Nav Items */}
            <nav className="space-y-1">
              {SIDEBAR_LINKS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveNav(item.id)}
                    className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer text-left"
                    style={{
                      backgroundColor: active ? p.primarySubtle : 'transparent',
                      color: active ? p.primaryText : p.textSecondary,
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Sidebar Quota Card + User Profile */}
          <div className="space-y-3">
            <div
              className="rounded-lg p-3 space-y-2"
              style={{
                backgroundColor: p.bgSurface,
                border: `1px solid ${p.borderSubtle}`,
              }}
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold" style={{ color: p.textPrimary }}>
                  Monthly Quota
                </span>
                <span className="font-mono tabular-nums" style={{ color: p.primaryText }}>
                  74%
                </span>
              </div>
              <div
                className="h-1.5 rounded-full overflow-hidden"
                style={{ backgroundColor: p.bgMuted }}
              >
                <div
                  className="h-full rounded-full"
                  style={{ width: '74%', backgroundImage: g.brand }}
                />
              </div>
              <div className="text-[10px]" style={{ color: p.textMuted }}>
                740K / 1.0M API events
              </div>
            </div>

            <div
              className="pt-3 flex items-center gap-2.5"
              style={{ borderTop: `1px solid ${p.borderSubtle}` }}
            >
              <span
                className="h-7 w-7 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                style={{ backgroundColor: p.secondarySubtle, color: p.secondaryText }}
              >
                AR
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate" style={{ color: p.textPrimary }}>
                  Aarav Rao
                </div>
                <div className="text-[10px] truncate" style={{ color: p.textMuted }}>
                  Principal Architect
                </div>
              </div>
            </div>
          </div>
        </aside>

        {/* Main App Content Column */}
        <div className="min-w-0 flex flex-col">
          {/* App Topbar with Breadcrumb + Command Palette Trigger */}
          <div
            className="px-5 py-3 flex flex-wrap items-center justify-between gap-3"
            style={{ borderBottom: `1px solid ${p.borderSubtle}` }}
          >
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span style={{ color: p.textMuted }}>Workspace</span>
              <span style={{ color: p.textDisabled }}>/</span>
              <span className="font-semibold capitalize" style={{ color: p.textPrimary }}>
                {activeNav}
              </span>
              <span style={{ color: p.textDisabled }}>/</span>
              <span style={{ color: p.primaryText }}>Q4 Summary</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCmdOpen((v) => !v)}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs cursor-pointer"
                style={{
                  backgroundColor: p.bgSubtle,
                  border: `1px solid ${p.borderDefault}`,
                  color: p.textMuted,
                }}
              >
                <Search className="w-3.5 h-3.5" />
                <span>Command palette...</span>
                <span
                  className="ml-2 font-mono text-[10px] px-1.5 py-0.5 rounded"
                  style={{ backgroundColor: p.bgMuted, color: p.textSecondary }}
                >
                  ⌘K
                </span>
              </button>

              <button
                type="button"
                aria-label="Preview notifications"
                onClick={() => setActiveNav('logs')}
                className="h-8 w-8 rounded-lg flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: p.bgSubtle,
                  border: `1px solid ${p.borderDefault}`,
                  color: p.textSecondary,
                }}
              >
                <Bell className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onJumpToCode}
                className="rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: p.primary,
                  color: p.onPrimary,
                  boxShadow: s.brandGlow,
                }}
              >
                New Report
              </button>
            </div>
          </div>

          {/* Inline Interactive Command Palette Preview */}
          {cmdOpen && (
            <div
              className="mx-5 mt-4 rounded-xl overflow-hidden"
              style={{
                backgroundColor: p.bgElevated,
                border: `1px solid ${p.borderStrong}`,
                boxShadow: s.surfaceLg,
              }}
            >
              <div
                className="px-3.5 py-2.5 flex items-center gap-2"
                style={{ borderBottom: `1px solid ${p.borderSubtle}` }}
              >
                <Search className="w-3.5 h-3.5 shrink-0" style={{ color: p.primaryText }} />
                <input
                  type="text"
                  value={cmdQuery}
                  onChange={(e) => setCmdQuery(e.target.value)}
                  placeholder="Type a command or search views..."
                  aria-label="Command palette search"
                  className="w-full bg-transparent text-xs outline-none"
                  style={{ color: p.textPrimary }}
                />
                <button
                  type="button"
                  onClick={() => setCmdOpen(false)}
                  aria-label="Close command palette"
                  className="p-1 rounded cursor-pointer"
                  style={{ color: p.textMuted }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="p-1.5 space-y-0.5">
                {commandActions.map((act) => (
                  <button
                    key={act.label}
                    type="button"
                    onClick={() => {
                      act.action();
                      setCmdOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs cursor-pointer text-left"
                    style={{ color: p.textPrimary }}
                  >
                    <span className="font-medium">{act.label}</span>
                    <span className="text-[11px]" style={{ color: p.textMuted }}>
                      {act.hint}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Executive Headline + 4 Sparkline KPIs */}
          <div className="p-5 sm:p-6 space-y-6">
            <div className="space-y-1.5">
              <h2
                className="font-bold tracking-tight"
                style={{
                  fontFamily: displayFontFamily,
                  fontSize: stepSize('h2'),
                  lineHeight: 1.18,
                  color: p.textPrimary,
                  textWrap: 'balance',
                }}
              >
                Real-time visibility across revenue, latency, and team operations
              </h2>
              <p className="text-sm max-w-2xl leading-relaxed" style={{ color: p.textSecondary }}>
                Inspect how sidebar navigation, primary CTAs, luminous links, multi-series charts,
                and dense tabular ledgers harmonize in {previewMode} mode.
              </p>
            </div>

            {/* 4 KPI Cards with Sparklines */}
            <div className={`grid grid-cols-1 sm:grid-cols-2 ${compact ? '' : 'xl:grid-cols-4'} gap-3.5`}>
              {[
                { label: 'Net Revenue', val: '$482.6K', delta: '+14.2%', tone: p.successText, stroke: p.primary, pts: '0,22 18,19 36,16 54,18 72,11 90,6' },
                { label: 'Active Seats', val: '12,840', delta: '+6.8%', tone: p.successText, stroke: p.secondary, pts: '0,24 18,21 36,18 54,14 72,12 90,8' },
                { label: 'Error Rate', val: '0.12%', delta: 'Nominal', tone: p.infoText, stroke: p.info, pts: '0,10 18,14 36,12 54,17 72,19 90,21' },
                { label: 'p99 Latency', val: '118 ms', delta: '-19 ms', tone: p.accentText, stroke: p.accent, pts: '0,8 18,12 36,15 54,13 72,18 90,20' },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-xl p-3.5 space-y-2"
                  style={{
                    backgroundColor: p.bgSubtle,
                    border: `1px solid ${p.borderSubtle}`,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium" style={{ color: p.textMuted }}>
                      {kpi.label}
                    </span>
                    <span className="text-[11px] font-semibold tabular-nums" style={{ color: kpi.tone }}>
                      {kpi.delta}
                    </span>
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <span
                      className="text-xl font-bold tabular-nums"
                      style={{ fontFamily: monoFontFamily, color: p.textPrimary }}
                    >
                      {kpi.val}
                    </span>
                    <svg viewBox="0 0 92 28" className="w-16 h-6 shrink-0" aria-hidden="true">
                      <polyline
                        fill="none"
                        stroke={kpi.stroke}
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={kpi.pts}
                      />
                    </svg>
                  </div>
                </div>
              ))}
            </div>

            {/* 3-Chart Analytics Row: Bar + Area Trend + Donut Allocation */}
            <div className={`grid grid-cols-1 ${compact ? '' : 'xl:grid-cols-12'} gap-4`}>
              {/* Bar Chart */}
              <div
                className={`${compact ? '' : 'xl:col-span-5'} rounded-xl p-4 flex flex-col justify-between gap-3`}
                style={{
                  backgroundColor: p.bgSubtle,
                  border: `1px solid ${p.borderSubtle}`,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold" style={{ color: p.textPrimary }}>
                      Monthly Volume Comparison
                    </div>
                    <div className="text-[11px]" style={{ color: p.textMuted }}>
                      Primary vs Secondary harmony
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 text-[10px]" style={{ color: p.textSecondary }}>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: p.primary }} />
                      Primary
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: p.secondary }} />
                      Secondary
                    </span>
                  </div>
                </div>

                <svg
                  viewBox="0 0 320 132"
                  role="img"
                  aria-label="Six-month bar chart comparing primary and secondary volume"
                  className="w-full h-32"
                >
                  {[22, 60, 98].map((y) => (
                    <line
                      key={y}
                      x1="0"
                      y1={y}
                      x2="320"
                      y2={y}
                      stroke={p.borderDefault}
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                  ))}
                  {MONTHLY_CHART_DATA.map((d, idx) => {
                    const xBase = 16 + idx * 50;
                    const h1 = d.primary * 0.96;
                    const h2 = d.secondary * 0.96;
                    return (
                      <g key={d.month}>
                        <rect x={xBase} y={108 - h1} width="14" height={h1} rx="3" fill={p.primary} />
                        <rect x={xBase + 17} y={108 - h2} width="14" height={h2} rx="3" fill={p.secondary} />
                        <text
                          x={xBase + 15}
                          y="125"
                          textAnchor="middle"
                          fontSize="10"
                          fill={p.textMuted}
                          fontFamily={monoFontFamily}
                        >
                          {d.month}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Area / Trend Line Chart */}
              <div
                className={`${compact ? '' : 'xl:col-span-4'} rounded-xl p-4 flex flex-col justify-between gap-3`}
                style={{
                  backgroundColor: p.bgSubtle,
                  border: `1px solid ${p.borderSubtle}`,
                }}
              >
                <div>
                  <div className="text-xs font-bold" style={{ color: p.textPrimary }}>
                    Retention Velocity
                  </div>
                  <div className="text-[11px]" style={{ color: p.textMuted }}>
                    Area fill &amp; Accent threshold
                  </div>
                </div>
                <svg viewBox="0 0 260 120" className="w-full h-32" role="img" aria-label="Retention trend area chart">
                  <defs>
                    <linearGradient id={`areaGrad-${previewMode}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={p.primary} stopOpacity="0.32" />
                      <stop offset="100%" stopColor={p.primary} stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  <line x1="0" y1="44" x2="260" y2="44" stroke={p.accent} strokeDasharray="4 4" strokeWidth="1.2" />
                  <path
                    d="M 8 92 L 56 76 L 104 82 L 152 50 L 200 34 L 252 18 L 252 108 L 8 108 Z"
                    fill={`url(#areaGrad-${previewMode})`}
                  />
                  <polyline
                    fill="none"
                    stroke={p.primary}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points="8,92 56,76 104,82 152,50 200,34 252,18"
                  />
                  {[
                    [8, 92],
                    [56, 76],
                    [104, 82],
                    [152, 50],
                    [200, 34],
                    [252, 18],
                  ].map(([cx, cy], i) => (
                    <circle key={i} cx={cx} cy={cy} r="3.5" fill={p.bgSurface} stroke={p.primary} strokeWidth="2" />
                  ))}
                </svg>
              </div>

              {/* Donut Allocation Breakdown */}
              <div
                className={`${compact ? '' : 'xl:col-span-3'} rounded-xl p-4 flex flex-col justify-between gap-3`}
                style={{
                  backgroundColor: p.bgSubtle,
                  border: `1px solid ${p.borderSubtle}`,
                }}
              >
                <div>
                  <div className="text-xs font-bold" style={{ color: p.textPrimary }}>
                    Traffic Mix
                  </div>
                  <div className="text-[11px]" style={{ color: p.textMuted }}>
                    3-series radial harmony
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <svg viewBox="0 0 100 100" className="w-24 h-24 shrink-0" role="img" aria-label="Traffic mix donut chart">
                    <circle cx="50" cy="50" r="36" fill="none" stroke={p.bgMuted} strokeWidth="12" />
                    <circle
                      cx="50"
                      cy="50"
                      r="36"
                      fill="none"
                      stroke={p.primary}
                      strokeWidth="12"
                      strokeDasharray="118 226"
                      transform="rotate(-90 50 50)"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="36"
                      fill="none"
                      stroke={p.secondary}
                      strokeWidth="12"
                      strokeDasharray="68 226"
                      strokeDashoffset="-118"
                      transform="rotate(-90 50 50)"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="36"
                      fill="none"
                      stroke={p.accent}
                      strokeWidth="12"
                      strokeDasharray="40 226"
                      strokeDashoffset="-186"
                      transform="rotate(-90 50 50)"
                    />
                    <text
                      x="50"
                      y="54"
                      textAnchor="middle"
                      fontSize="13"
                      fontWeight="700"
                      fill={p.textPrimary}
                      fontFamily={monoFontFamily}
                    >
                      99.4%
                    </text>
                  </svg>
                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs shrink-0" style={{ backgroundColor: p.primary }} />
                      <span style={{ color: p.textSecondary }}>Direct 52%</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs shrink-0" style={{ backgroundColor: p.secondary }} />
                      <span style={{ color: p.textSecondary }}>API 30%</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs shrink-0" style={{ backgroundColor: p.accent }} />
                      <span style={{ color: p.textSecondary }}>Partner 18%</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. DATA LEDGER TABLE (WITH SELECTION, BULK BAR & PAGINATION) + ACTIVITY FEED */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <article
          className="xl:col-span-8 rounded-xl overflow-hidden"
          style={{
            backgroundColor: p.bgSurface,
            border: `1px solid ${p.borderDefault}`,
            boxShadow: s.surfaceSm,
          }}
        >
          <div
            className="px-5 py-4 flex flex-wrap items-center justify-between gap-3"
            style={{ borderBottom: `1px solid ${p.borderSubtle}` }}
          >
            <div>
              <h3
                className="font-bold"
                style={{ fontFamily: displayFontFamily, fontSize: stepSize('h3'), color: p.textPrimary }}
              >
                Recent Settlements &amp; Ledger Table
              </h3>
              <p className="text-xs mt-0.5" style={{ color: p.textMuted }}>
                Interactive row selection, tabular figures, search, status filters, and bulk bar.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Filter transactions by status"
                className="inline-flex items-center p-1 rounded-lg"
                style={{ backgroundColor: p.bgSubtle, border: `1px solid ${p.borderSubtle}` }}
              >
                {(['All', 'Paid', 'Pending', 'Failed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setTableStatusFilter(st)}
                    className="px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer"
                    style={{
                      backgroundColor: tableStatusFilter === st ? p.bgSurface : 'transparent',
                      color: tableStatusFilter === st ? p.textPrimary : p.textMuted,
                      boxShadow: tableStatusFilter === st ? s.surfaceSm : 'none',
                    }}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <input
                type="search"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Filter customer..."
                aria-label="Filter preview transactions"
                className="rounded-lg px-3 py-1.5 text-xs outline-none w-36"
                style={{
                  backgroundColor: p.bgSubtle,
                  border: `1px solid ${p.borderDefault}`,
                  color: p.textPrimary,
                }}
              />
            </div>
          </div>

          {selectedIds.length > 0 && (
            <div
              className="px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              style={{
                backgroundColor: p.primarySubtle,
                borderBottom: `1px solid ${p.borderSubtle}`,
                color: p.primaryText,
              }}
            >
              <span className="font-semibold tabular-nums">
                {selectedIds.length} invoice{selectedIds.length === 1 ? '' : 's'} selected
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onJumpToCode}
                  className="font-semibold underline underline-offset-4 cursor-pointer"
                  style={{ color: p.primaryText }}
                >
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="font-medium cursor-pointer"
                  style={{ color: p.textSecondary }}
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            {filteredRows.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2">
                <div className="text-sm font-semibold" style={{ color: p.textPrimary }}>
                  No matching settlements
                </div>
                <p className="text-xs" style={{ color: p.textMuted }}>
                  Try clearing your search query or switching the status filter back to All.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTableSearch('');
                    setTableStatusFilter('All');
                  }}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: p.primary, color: p.onPrimary }}
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr
                    style={{
                      backgroundColor: p.bgSubtle,
                      borderBottom: `1px solid ${p.borderDefault}`,
                      color: p.textMuted,
                    }}
                  >
                    <th className="px-4 py-2.5 w-8">
                      <span className="sr-only">Select</span>
                    </th>
                    <th className="px-3 py-2.5 font-semibold">Invoice</th>
                    <th className="px-3 py-2.5 font-semibold">Account</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((row, idx) => {
                    const st = statusStyle(row.status);
                    const checked = selectedIds.includes(row.id);
                    return (
                      <tr
                        key={row.id}
                        style={{
                          borderTop: idx > 0 ? `1px solid ${p.borderSubtle}` : undefined,
                          backgroundColor: checked
                            ? hexToRgbaString(p.primary, previewMode === 'light' ? 0.05 : 0.11)
                            : 'transparent',
                        }}
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRow(row.id)}
                            aria-label={`Select invoice ${row.id}`}
                            className="cursor-pointer"
                            style={{ accentColor: p.primary }}
                          />
                        </td>
                        <td
                          className="px-3 py-3 font-mono font-semibold tabular-nums whitespace-nowrap"
                          style={{ fontFamily: monoFontFamily, color: p.primaryText }}
                        >
                          {row.id}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="font-semibold" style={{ color: p.textPrimary }}>
                            {row.customer}
                          </div>
                          <div className="text-[11px]" style={{ color: p.textMuted }}>
                            {row.plan} · {row.date}
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold"
                            style={{
                              backgroundColor: st.bg,
                              border: `1px solid ${st.border}`,
                              color: st.text,
                            }}
                          >
                            <Check className="w-3 h-3" style={{ color: st.icon }} />
                            {row.status}
                          </span>
                        </td>
                        <td
                          className="px-4 py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap"
                          style={{ fontFamily: monoFontFamily, color: p.textPrimary }}
                        >
                          {row.amount}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Pagination Bar */}
          <div
            className="px-5 py-3 flex items-center justify-between gap-2 text-xs"
            style={{ borderTop: `1px solid ${p.borderSubtle}`, color: p.textMuted }}
          >
            <span className="tabular-nums">
              Showing {filteredRows.length} of {DEMO_TRANSACTIONS.length} entries · Page {page} of 3
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPage((n) => Math.max(1, n - 1))}
                aria-label="Previous page"
                className="p-1.5 rounded-md cursor-pointer"
                style={{
                  backgroundColor: p.bgSubtle,
                  border: `1px solid ${p.borderDefault}`,
                  color: p.textPrimary,
                }}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPage(n)}
                  className="px-2.5 py-1 rounded-md font-mono text-xs font-semibold cursor-pointer tabular-nums"
                  style={{
                    backgroundColor: page === n ? p.primary : p.bgSubtle,
                    color: page === n ? p.onPrimary : p.textSecondary,
                    border: `1px solid ${page === n ? p.primary : p.borderSubtle}`,
                  }}
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPage((n) => Math.min(3, n + 1))}
                aria-label="Next page"
                className="p-1.5 rounded-md cursor-pointer"
                style={{
                  backgroundColor: p.bgSubtle,
                  border: `1px solid ${p.borderDefault}`,
                  color: p.textPrimary,
                }}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </article>

        {/* Activity Timeline & Audit Stream */}
        <article
          className="xl:col-span-4 rounded-xl p-5 space-y-4"
          style={{
            backgroundColor: p.bgSurface,
            border: `1px solid ${p.borderDefault}`,
            boxShadow: s.surfaceSm,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3
                className="font-bold text-sm"
                style={{ fontFamily: displayFontFamily, color: p.textPrimary }}
              >
                Workspace Activity Timeline
              </h3>
              <p className="text-[11px]" style={{ color: p.textMuted }}>
                Real-time deployments &amp; permissions
              </p>
            </div>
            <Activity className="w-4 h-4" style={{ color: p.primaryText }} />
          </div>

          <ol className="space-y-4">
            {[
              {
                initials: 'MK',
                who: 'Maya Kapoor',
                action: 'published v4.2 color tokens to production CDN',
                time: '4 mins ago',
                bg: p.primarySubtle,
                fg: p.primaryText,
              },
              {
                initials: 'DL',
                who: 'Devon Lin',
                action: 'resolved webhook timeout in EU-Central cluster',
                time: '26 mins ago',
                bg: p.successSubtle,
                fg: p.successText,
              },
              {
                initials: 'SR',
                who: 'Sofia Reyes',
                action: 'flagged invoice INV-4090 for card verification',
                time: '1 hour ago',
                bg: p.warningSubtle,
                fg: p.warningText,
              },
              {
                initials: 'JT',
                who: 'Jordan Tan',
                action: 'added 4 enterprise seats to Meridian Freight',
                time: '3 hours ago',
                bg: p.secondarySubtle,
                fg: p.secondaryText,
              },
            ].map((ev, idx) => (
              <li key={idx} className="flex items-start gap-3">
                <span
                  className="h-7 w-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5"
                  style={{ backgroundColor: ev.bg, color: ev.fg }}
                >
                  {ev.initials}
                </span>
                <div className="min-w-0 text-xs">
                  <p style={{ color: p.textSecondary }}>
                    <strong style={{ color: p.textPrimary }}>{ev.who}</strong> {ev.action}
                  </p>
                  <div className="text-[11px] mt-0.5" style={{ color: p.textMuted }}>
                    {ev.time}
                  </div>
                </div>
              </li>
            ))}
          </ol>

          <button
            type="button"
            onClick={() => setActiveNav('logs')}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg py-2 px-3 text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: p.bgSubtle,
              color: p.textPrimary,
              border: `1px solid ${p.borderDefault}`,
            }}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>View Full Audit Log</span>
          </button>
        </article>
      </div>
    </div>
  );
};
