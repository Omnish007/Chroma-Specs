import React, { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Info,
  Loader2,
  MoreHorizontal,
  Send,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';
import type { PreviewContextProps } from './previewTypes';

const INITIAL_CHAT = [
  { id: 'm1', sender: 'Maya', role: 'incoming', time: '09:42', text: 'Updated dark-mode card elevation to L=23.2% — contrast on muted labels now clears 5.1:1.' },
  { id: 'm2', sender: 'You', role: 'outgoing', time: '09:44', text: 'Looks crisp on OLED and desktop displays. Ready to export Tailwind config for Q4 launch.' },
];

const FAQ_ITEMS = [
  {
    q: 'Why decouple primary button fills from primary link text in Dark Mode?',
    a: 'Solid CTA buttons need rich jewel-toned mid-luminance fills so crisp white text clears WCAG AA without looking washed-out pastel, whereas inline links on dark cards need luminous OKLCH L ~78% ink.',
  },
  {
    q: 'How are warning, error, success, and info tokens harmonized?',
    a: 'Each semantic intent stays inside its universally recognized hue corridor while gently harmonizing toward your brand hue and enforcing >= 7:1 AAA contrast on alert banners.',
  },
  {
    q: 'Does every token ship with ready-to-paste CSS variables & Tailwind config?',
    a: 'Yes — Light :root and Dark .dark CSS variables, Tailwind config extensions, gradients, elevation shadows, and a complete Markdown specification update in real time.',
  },
];

export const PreviewFeedbackEditorialSection: React.FC<PreviewContextProps> = ({
  p,
  s,
  displayFontFamily,
  monoFontFamily,
  stepSize,
}) => {
  const [dismissedToasts, setDismissedToasts] = useState<string[]>([]);
  const [openFaq, setOpenFaq] = useState<number>(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [messages, setMessages] = useState(INITIAL_CHAT);
  const [chatInput, setChatInput] = useState('');
  const [selectedDay, setSelectedDay] = useState<number>(14);
  const [menuOpen, setMenuOpen] = useState(false);

  const codeSample = `:root {\n  --color-primary: ${p.primary};\n  --color-primary-text: ${p.primaryText};\n  --color-bg-canvas: ${p.bgCanvas};\n  --color-bg-surface: ${p.bgSurface};\n}`;

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    setMessages((prev) => [
      ...prev,
      { id: `m-${Date.now()}`, sender: 'You', role: 'outgoing', time: 'Just now', text: chatInput.trim() },
    ]);
    setChatInput('');
  };

  return (
    <div className="space-y-6">
      {/* 1. COMPLETE BUTTON SYSTEM MATRIX + ELEVATED MODAL & POPOVER MENU */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <article
          className="xl:col-span-7 rounded-xl p-6 space-y-5"
          style={{
            backgroundColor: p.bgSurface,
            border: `1px solid ${p.borderDefault}`,
            boxShadow: s.surfaceSm,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3
                className="font-bold"
                style={{ fontFamily: displayFontFamily, fontSize: stepSize('h3'), color: p.textPrimary }}
              >
                Complete Button System, Progress &amp; Skeletons
              </h3>
              <p className="text-xs mt-0.5" style={{ color: p.textMuted }}>
                All interactive button intents, loading states, linear progress bars, and loading skeletons.
              </p>
            </div>

            {/* Interactive Popover Dropdown Sample */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                aria-label="Open preview action menu"
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: p.bgSubtle,
                  border: `1px solid ${p.borderDefault}`,
                  color: p.textPrimary,
                }}
              >
                <MoreHorizontal className="w-4 h-4" />
                <span>Actions</span>
              </button>
              {menuOpen && (
                <div
                  className="absolute right-0 mt-1.5 w-44 rounded-xl p-1.5 z-10 space-y-0.5 text-xs"
                  style={{
                    backgroundColor: p.bgElevated,
                    border: `1px solid ${p.borderStrong}`,
                    boxShadow: s.surfaceLg,
                  }}
                >
                  {['Duplicate Token Set', 'Copy OKLCH Table', 'Archive Draft'].map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setMenuOpen(false)}
                      className="w-full text-left px-2.5 py-1.5 rounded-md font-medium cursor-pointer"
                      style={{ color: p.textPrimary }}
                    >
                      {item}
                    </button>
                  ))}
                  <div className="my-1 h-px" style={{ backgroundColor: p.borderSubtle }} />
                  <button
                    type="button"
                    onClick={() => setMenuOpen(false)}
                    className="w-full text-left px-2.5 py-1.5 rounded-md font-semibold cursor-pointer"
                    style={{ color: p.errorText }}
                  >
                    Delete Branch
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: p.primary, color: p.onPrimary, boxShadow: s.brandGlow }}
            >
              Primary CTA
            </button>
            <button
              type="button"
              className="rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: p.secondary, color: p.onSecondary }}
            >
              Secondary
            </button>
            <button
              type="button"
              className="rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: p.accent, color: p.onAccent }}
            >
              Accent Action
            </button>
            <button
              type="button"
              className="rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: p.primarySubtle, color: p.primaryText }}
            >
              Tonal Fill
            </button>
            <button
              type="button"
              className="rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'transparent',
                color: p.textPrimary,
                border: `1px solid ${p.borderStrong}`,
              }}
            >
              Outline
            </button>
            <button
              type="button"
              className="rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'transparent', color: p.primaryText }}
            >
              Ghost Link
            </button>
            <button
              type="button"
              className="rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: p.error, color: p.onError }}
            >
              Destructive
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: p.primaryHover, color: p.onPrimary }}
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Saving...</span>
            </button>
            <button
              type="button"
              disabled
              className="rounded-lg px-4 py-2 text-xs font-semibold opacity-60 cursor-not-allowed"
              style={{ backgroundColor: p.bgMuted, color: p.textDisabled }}
            >
              Disabled
            </button>
          </div>

          {/* Progress Bars + Loading Skeleton */}
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4"
            style={{ borderTop: `1px solid ${p.borderSubtle}` }}
          >
            <div className="space-y-3">
              {[
                { label: 'WCAG AAA Contrast Coverage', pct: '92%', color: p.success },
                { label: 'Token Migration Rollout', pct: '68%', color: p.primary },
                { label: 'Legacy Asset Cleanup', pct: '41%', color: p.warning },
              ].map((bar) => (
                <div key={bar.label} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium" style={{ color: p.textSecondary }}>{bar.label}</span>
                    <span className="font-mono font-semibold tabular-nums" style={{ color: p.textPrimary }}>{bar.pct}</span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: p.bgMuted }}>
                    <div className="h-full rounded-full" style={{ width: bar.pct, backgroundColor: bar.color }} />
                  </div>
                </div>
              ))}
            </div>

            <div
              className="rounded-lg p-3.5 space-y-2.5"
              style={{ backgroundColor: p.bgSubtle, border: `1px solid ${p.borderSubtle}` }}
            >
              <div className="text-[11px] font-semibold" style={{ color: p.textMuted }}>
                Loading Skeleton Preview
              </div>
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-full shrink-0" style={{ backgroundColor: p.bgMuted }} />
                <div className="flex-1 space-y-1.5">
                  <div className="h-2.5 w-3/4 rounded" style={{ backgroundColor: p.bgMuted }} />
                  <div className="h-2 w-1/2 rounded" style={{ backgroundColor: p.borderSubtle }} />
                </div>
              </div>
              <div className="h-2.5 w-full rounded" style={{ backgroundColor: p.bgMuted }} />
              <div className="h-2.5 w-5/6 rounded" style={{ backgroundColor: p.borderSubtle }} />
            </div>
          </div>
        </article>

        {/* Elevated Confirmation Dialog & Toast Notification Stack */}
        <div className="xl:col-span-5 flex flex-col justify-between gap-4">
          <article
            className="rounded-xl p-5 space-y-4"
            style={{
              backgroundColor: p.bgElevated,
              border: `1px solid ${p.borderStrong}`,
              boxShadow: s.surfaceLg,
            }}
          >
            <div className="flex items-start gap-3">
              <div
                className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0"
                style={{ backgroundColor: p.errorSubtle, color: p.error }}
              >
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm font-bold" style={{ color: p.textPrimary }}>
                  Revoke Production API Key?
                </h4>
                <p className="text-xs mt-1 leading-relaxed" style={{ color: p.textSecondary }}>
                  Active webhooks using <code className="font-mono">pk_live_89a1</code> will immediately
                  lose access until rotated.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                className="rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: p.bgSubtle,
                  color: p.textPrimary,
                  border: `1px solid ${p.borderDefault}`,
                }}
              >
                Keep Key
              </button>
              <button
                type="button"
                className="rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: p.error, color: p.onError }}
              >
                Revoke Key
              </button>
            </div>
          </article>

          {/* Dismissable Toast Stack */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px]" style={{ color: p.textMuted }}>
              <span className="font-semibold">Toast Notification Stack</span>
              {dismissedToasts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDismissedToasts([])}
                  className="font-semibold underline cursor-pointer"
                  style={{ color: p.primaryText }}
                >
                  Restore Toasts
                </button>
              )}
            </div>
            {[
              { id: 't1', title: 'Tokens synced to GitHub PR #412', tone: p.success, bg: p.bgElevated },
              { id: 't2', title: 'New comment from Maya on Dark Surface L=23%', tone: p.info, bg: p.bgElevated },
            ]
              .filter((t) => !dismissedToasts.includes(t.id))
              .map((toast) => (
                <div
                  key={toast.id}
                  className="rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs"
                  style={{
                    backgroundColor: toast.bg,
                    border: `1px solid ${p.borderDefault}`,
                    boxShadow: s.surfaceMd,
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: toast.tone }} />
                    <span className="font-medium truncate" style={{ color: p.textPrimary }}>
                      {toast.title}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Dismiss ${toast.title}`}
                    onClick={() => setDismissedToasts((prev) => [...prev, toast.id])}
                    className="p-1 rounded cursor-pointer shrink-0"
                    style={{ color: p.textMuted }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
          </div>
        </div>
      </div>

      {/* 2. ALL 4 SEMANTIC STATUS BANNERS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {[
          {
            icon: CheckCircle2,
            title: 'Success · Verified',
            body: 'All 55 tokens synchronized across web & mobile.',
            bg: p.successSubtle,
            border: p.successBorder,
            text: p.successText,
            iconColor: p.success,
          },
          {
            icon: AlertTriangle,
            title: 'Warning · Quota 85%',
            body: 'Monthly API volume nearing limit; review policy.',
            bg: p.warningSubtle,
            border: p.warningBorder,
            text: p.warningText,
            iconColor: p.warning,
          },
          {
            icon: XCircle,
            title: 'Error · Signature Failed',
            body: 'Webhook /v2/events rejected handshake secret.',
            bg: p.errorSubtle,
            border: p.errorBorder,
            text: p.errorText,
            iconColor: p.error,
          },
          {
            icon: Info,
            title: 'Info · Scheduled Window',
            body: 'Read-only compaction Sunday 02:00 UTC (12m).',
            bg: p.infoSubtle,
            border: p.infoBorder,
            text: p.infoText,
            iconColor: p.info,
          },
        ].map((al) => {
          const IconComp = al.icon;
          return (
            <div
              key={al.title}
              className="rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs"
              style={{
                backgroundColor: al.bg,
                border: `1px solid ${al.border}`,
                color: al.text,
              }}
            >
              <IconComp className="w-4 h-4 shrink-0 mt-0.5" style={{ color: al.iconColor }} />
              <div>
                <div className="font-bold">{al.title}</div>
                <div className="mt-0.5 opacity-90 leading-relaxed">{al.body}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 3. DOCUMENTATION / EDITORIAL + CODE BLOCK + FAQ ACCORDION + TEAM CHAT + CALENDAR */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Docs Article, Code Block & FAQ Accordion */}
        <article
          className="xl:col-span-6 rounded-xl p-6 space-y-5"
          style={{
            backgroundColor: p.bgSurface,
            border: `1px solid ${p.borderDefault}`,
            boxShadow: s.surfaceSm,
          }}
        >
          <div className="space-y-2">
            <div className="text-[11px] font-semibold" style={{ color: p.accentText }}>
              Documentation · Editorial Reading Rhythm
            </div>
            <h3
              className="font-bold tracking-tight"
              style={{ fontFamily: displayFontFamily, fontSize: stepSize('h3'), color: p.textPrimary }}
            >
              Perceptual OKLCH typography, code snippets &amp; accordions
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: p.textSecondary }}>
              Inline documentation links like{' '}
              <span className="font-semibold underline underline-offset-4" style={{ color: p.primaryText }}>
                W3C relative luminance math
              </span>{' '}
              stay legible without overwhelming long-form prose.
            </p>
          </div>

          {/* Code Block */}
          <div
            className="rounded-lg overflow-hidden"
            style={{ backgroundColor: p.bgSubtle, border: `1px solid ${p.borderDefault}` }}
          >
            <div
              className="px-3.5 py-2 flex items-center justify-between text-[11px]"
              style={{ borderBottom: `1px solid ${p.borderSubtle}`, color: p.textMuted }}
            >
              <span className="font-mono">tokens.css</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(codeSample).catch(() => {});
                  setCopiedCode(true);
                  window.setTimeout(() => setCopiedCode(false), 1400);
                }}
                className="inline-flex items-center gap-1 font-semibold cursor-pointer"
                style={{ color: p.primaryText }}
              >
                {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedCode ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre
              className="p-3.5 text-[11px] overflow-x-auto leading-relaxed"
              style={{ fontFamily: monoFontFamily, color: p.textPrimary }}
            >
              {codeSample}
            </pre>
          </div>

          {/* Interactive FAQ Accordion */}
          <div className="divide-y" style={{ borderColor: p.borderSubtle }}>
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="py-2.5" style={{ borderColor: p.borderSubtle }}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center justify-between gap-3 text-left text-xs font-semibold cursor-pointer"
                    style={{ color: p.textPrimary }}
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className="w-4 h-4 shrink-0 transition-transform"
                      style={{
                        color: p.textMuted,
                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                      }}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2 text-xs leading-relaxed" style={{ color: p.textSecondary }}>
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </article>

        {/* Team Messaging Thread */}
        <article
          className="xl:col-span-3 rounded-xl overflow-hidden flex flex-col justify-between"
          style={{
            backgroundColor: p.bgSurface,
            border: `1px solid ${p.borderDefault}`,
            boxShadow: s.surfaceSm,
          }}
        >
          <div
            className="px-4 py-3 flex items-center justify-between"
            style={{ borderBottom: `1px solid ${p.borderSubtle}` }}
          >
            <div>
              <div className="text-xs font-bold" style={{ color: p.textPrimary }}>
                #design-systems
              </div>
              <div className="text-[10px]" style={{ color: p.textMuted }}>
                Team messaging bubbles
              </div>
            </div>
            <span className="text-[10px] font-mono tabular-nums" style={{ color: p.successText }}>
              4 active
            </span>
          </div>

          <div className="p-4 space-y-3 max-h-64 overflow-y-auto">
            {messages.map((m) => {
              const out = m.role === 'outgoing';
              return (
                <div key={m.id} className={`flex flex-col ${out ? 'items-end' : 'items-start'}`}>
                  <div
                    className="rounded-xl px-3 py-2 text-xs leading-relaxed max-w-[90%]"
                    style={{
                      backgroundColor: out ? p.primary : p.bgSubtle,
                      color: out ? p.onPrimary : p.textPrimary,
                      border: out ? 'none' : `1px solid ${p.borderSubtle}`,
                    }}
                  >
                    {m.text}
                  </div>
                  <span className="text-[10px] mt-1" style={{ color: p.textMuted }}>
                    {m.sender} · {m.time}
                  </span>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleSendChat}
            className="p-3 flex items-center gap-2"
            style={{ borderTop: `1px solid ${p.borderSubtle}` }}
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Write a message..."
              aria-label="Send preview chat message"
              className="w-full min-w-0 rounded-lg px-2.5 py-1.5 text-xs outline-none"
              style={{
                backgroundColor: p.bgSubtle,
                border: `1px solid ${p.borderDefault}`,
                color: p.textPrimary,
              }}
            />
            <button
              type="submit"
              aria-label="Send message"
              className="h-8 w-8 rounded-lg flex items-center justify-center shrink-0 cursor-pointer"
              style={{ backgroundColor: p.primary, color: p.onPrimary }}
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </article>

        {/* Interactive Mini Calendar / Date Picker */}
        <article
          className="xl:col-span-3 rounded-xl p-4 space-y-3"
          style={{
            backgroundColor: p.bgSurface,
            border: `1px solid ${p.borderDefault}`,
            boxShadow: s.surfaceSm,
          }}
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-bold" style={{ color: p.textPrimary }}>
                December 2026
              </div>
              <div className="text-[10px]" style={{ color: p.textMuted }}>
                Selected: Dec {selectedDay}
              </div>
            </div>
            <Calendar className="w-4 h-4" style={{ color: p.primaryText }} />
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold" style={{ color: p.textMuted }}>
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
              <span key={i} className="py-1">{d}</span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => {
              const isSelected = day === selectedDay;
              const inRange = day > selectedDay && day <= Math.min(28, selectedDay + 3);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  className="h-7 rounded-md text-[11px] font-mono tabular-nums cursor-pointer"
                  style={{
                    backgroundColor: isSelected
                      ? p.primary
                      : inRange
                        ? p.primarySubtle
                        : 'transparent',
                    color: isSelected
                      ? p.onPrimary
                      : inRange
                        ? p.primaryText
                        : p.textPrimary,
                    fontWeight: isSelected ? 700 : 500,
                  }}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </article>
      </div>
    </div>
  );
};
