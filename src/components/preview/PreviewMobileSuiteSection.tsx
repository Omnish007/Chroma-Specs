import React, { useState } from 'react';
import {
  Bell,
  BookOpen,
  Check,
  CreditCard,
  Home,
  Layers,
  LogOut,
  Settings,
  ShieldCheck,
  Sliders,
  User,
} from 'lucide-react';
import { hexToRgbaString } from '../../utils/colorEngine';
import type { PreviewContextProps } from './previewTypes';

export const PreviewMobileSuiteSection: React.FC<PreviewContextProps> = ({
  system,
  p,
  g,
  s,
  displayFontFamily,
  monoFontFamily,
}) => {
  const [mobileTab, setMobileTab] = useState<'overview' | 'modules'>('overview');
  const [mobilePush, setMobilePush] = useState(true);
  const [mobileBiometric, setMobileBiometric] = useState(true);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-bold" style={{ fontFamily: displayFontFamily, color: p.textPrimary }}>
          Native Mobile App Suite (375px Breakpoints)
        </h3>
        <p className="text-xs mt-0.5" style={{ color: p.textMuted }}>
          Verify touch targets, compact gradients, mobile navigation bars, grouped settings, and bottom sheets side-by-side.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
        {/* SCREEN 1: MOBILE DASHBOARD & WALLET */}
        <article
          aria-label="Mobile Home Dashboard Preview"
          className="rounded-2xl overflow-hidden flex flex-col justify-between"
          style={{
            backgroundColor: p.bgCanvas,
            border: `1px solid ${p.borderStrong}`,
            boxShadow: s.surfaceLg,
          }}
        >
          <div className="p-4 space-y-4">
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums" style={{ color: p.textMuted }}>
              <span>9:41</span>
              <span>Screen 01 · Home</span>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px]" style={{ color: p.textMuted }}>Welcome back</div>
                <div className="text-sm font-bold" style={{ fontFamily: displayFontFamily, color: p.textPrimary }}>
                  {system.name}
                </div>
              </div>
              <span
                className="h-8 w-8 rounded-full flex items-center justify-center"
                style={{ backgroundColor: p.primarySubtle, color: p.primaryText }}
              >
                <Bell className="w-4 h-4" />
              </span>
            </div>

            {/* Mobile Hero Gradient Card */}
            <div className="rounded-xl p-4 space-y-3" style={{ backgroundImage: g.brand, color: p.onPrimary }}>
              <div className="flex items-center justify-between text-[11px] opacity-90">
                <span>Operating Balance</span>
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="text-2xl font-bold tabular-nums" style={{ fontFamily: monoFontFamily }}>
                $48,920.50
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  className="rounded-lg py-1.5 text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: hexToRgbaString(p.onPrimary, 0.2),
                    color: p.onPrimary,
                  }}
                >
                  Transfer
                </button>
                <button
                  type="button"
                  className="rounded-lg py-1.5 text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: p.bgSurface, color: p.primaryText }}
                >
                  Analytics
                </button>
              </div>
            </div>

            {/* Mobile Quick Action Tiles */}
            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                { label: 'Cards', icon: CreditCard },
                { label: 'Vaults', icon: Layers },
                { label: 'Limits', icon: Sliders },
                { label: 'Rules', icon: Settings },
              ].map((qa) => {
                const Icon = qa.icon;
                return (
                  <div
                    key={qa.label}
                    className="rounded-lg py-2 px-1 flex flex-col items-center gap-1"
                    style={{ backgroundColor: p.bgSurface, border: `1px solid ${p.borderSubtle}` }}
                  >
                    <Icon className="w-3.5 h-3.5" style={{ color: p.primaryText }} />
                    <span className="text-[10px] font-medium" style={{ color: p.textSecondary }}>
                      {qa.label}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Compact Activity List */}
            <div
              className="rounded-xl overflow-hidden"
              style={{ backgroundColor: p.bgSurface, border: `1px solid ${p.borderSubtle}` }}
            >
              {[
                { name: 'Cloud Infra', sub: 'Settled · Today', amt: '-$1,420', tone: p.textPrimary },
                { name: 'Renewal Payout', sub: 'Cleared · Yesterday', amt: '+$12,500', tone: p.successText },
                { name: 'Dispute Hold', sub: 'Action required', amt: '-$340', tone: p.errorText },
              ].map((tx, idx) => (
                <div
                  key={tx.name}
                  className="px-3.5 py-2.5 flex items-center justify-between text-xs"
                  style={{ borderTop: idx > 0 ? `1px solid ${p.borderSubtle}` : undefined }}
                >
                  <div>
                    <div className="font-semibold" style={{ color: p.textPrimary }}>{tx.name}</div>
                    <div className="text-[10px]" style={{ color: p.textMuted }}>{tx.sub}</div>
                  </div>
                  <span className="font-mono font-bold tabular-nums" style={{ fontFamily: monoFontFamily, color: tx.tone }}>
                    {tx.amt}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Mobile Tab Bar */}
          <div
            className="px-4 py-2.5 grid grid-cols-4 text-center"
            style={{ backgroundColor: p.bgSurface, borderTop: `1px solid ${p.borderDefault}` }}
          >
            {[
              { label: 'Home', icon: Home, active: true },
              { label: 'Pay', icon: CreditCard, active: false },
              { label: 'Feed', icon: BookOpen, active: false },
              { label: 'Profile', icon: User, active: false },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <div key={tab.label} className="flex flex-col items-center gap-0.5">
                  <Icon className="w-3.5 h-3.5" style={{ color: tab.active ? p.primaryText : p.textMuted }} />
                  <span className="text-[10px] font-semibold" style={{ color: tab.active ? p.primaryText : p.textMuted }}>
                    {tab.label}
                  </span>
                </div>
              );
            })}
          </div>
        </article>

        {/* SCREEN 2: MOBILE COURSE / DETAIL VIEW WITH SEGMENTED CONTROL */}
        <article
          aria-label="Mobile Detail View Preview"
          className="rounded-2xl overflow-hidden flex flex-col justify-between"
          style={{
            backgroundColor: p.bgCanvas,
            border: `1px solid ${p.borderStrong}`,
            boxShadow: s.surfaceLg,
          }}
        >
          <div className="p-4 space-y-4">
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums" style={{ color: p.textMuted }}>
              <span>9:41</span>
              <span>Screen 02 · Workspace</span>
            </div>

            <div className="space-y-1">
              <div className="text-[11px] font-semibold" style={{ color: p.secondaryText }}>
                Active Track · Module 4
              </div>
              <div className="text-base font-bold leading-snug" style={{ fontFamily: displayFontFamily, color: p.textPrimary }}>
                Applied Design Systems &amp; OKLCH Architecture
              </div>
            </div>

            {/* Mobile Segmented Control */}
            <div
              className="grid grid-cols-2 p-1 rounded-lg"
              style={{ backgroundColor: p.bgSubtle, border: `1px solid ${p.borderSubtle}` }}
            >
              {(['overview', 'modules'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setMobileTab(t)}
                  className="py-1.5 text-xs font-semibold rounded-md capitalize cursor-pointer"
                  style={{
                    backgroundColor: mobileTab === t ? p.bgSurface : 'transparent',
                    color: mobileTab === t ? p.textPrimary : p.textMuted,
                    boxShadow: mobileTab === t ? s.surfaceSm : 'none',
                  }}
                >
                  {t}
                </button>
              ))}
            </div>

            {/* Progress Card */}
            <div
              className="rounded-xl p-3.5 space-y-2.5"
              style={{ backgroundColor: p.bgSurface, border: `1px solid ${p.borderDefault}` }}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold" style={{ color: p.textPrimary }}>Completion Progress</span>
                <span className="font-mono font-bold tabular-nums" style={{ color: p.primaryText }}>78%</span>
              </div>
              <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: p.bgMuted }}>
                <div className="h-full rounded-full" style={{ width: '78%', backgroundColor: p.primary }} />
              </div>
              <div className="text-[11px]" style={{ color: p.textMuted }}>
                7 of 9 lessons verified · Next session live at 14:00
              </div>
            </div>

            {/* Checklist Items */}
            <div className="space-y-2">
              {[
                { label: '01. Perceptual Surface Ladders', done: true },
                { label: '02. Dark Mode CTA Decoupling', done: true },
                { label: '03. CVD Color-Blind QA Gate', done: false },
              ].map((step) => (
                <div
                  key={step.label}
                  className="rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                  style={{ backgroundColor: p.bgSurface, border: `1px solid ${p.borderSubtle}` }}
                >
                  <span className="font-medium truncate" style={{ color: p.textPrimary }}>{step.label}</span>
                  <span
                    className="h-5 w-5 rounded-full flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: step.done ? p.successSubtle : p.bgMuted,
                      color: step.done ? p.successText : p.textMuted,
                    }}
                  >
                    <Check className="w-3 h-3" />
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Sticky Mobile CTA Bar */}
          <div
            className="p-3.5 flex items-center gap-2"
            style={{ backgroundColor: p.bgSurface, borderTop: `1px solid ${p.borderDefault}` }}
          >
            <button
              type="button"
              className="flex-1 rounded-lg py-2.5 text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: p.primary, color: p.onPrimary, boxShadow: s.brandGlow }}
            >
              Continue Lesson 03
            </button>
          </div>
        </article>

        {/* SCREEN 3: MOBILE SETTINGS & ELEVATED BOTTOM SHEET */}
        <article
          aria-label="Mobile Settings & Bottom Sheet Preview"
          className="rounded-2xl overflow-hidden flex flex-col justify-between"
          style={{
            backgroundColor: p.bgCanvas,
            border: `1px solid ${p.borderStrong}`,
            boxShadow: s.surfaceLg,
          }}
        >
          <div className="p-4 space-y-4">
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums" style={{ color: p.textMuted }}>
              <span>9:41</span>
              <span>Screen 03 · Preferences</span>
            </div>

            <div className="text-base font-bold" style={{ fontFamily: displayFontFamily, color: p.textPrimary }}>
              Account &amp; Security
            </div>

            <div
              className="rounded-xl overflow-hidden"
              style={{ backgroundColor: p.bgSurface, border: `1px solid ${p.borderSubtle}` }}
            >
              {[
                {
                  label: 'Push Alerts',
                  desc: 'Critical outage pings',
                  val: mobilePush,
                  toggle: () => setMobilePush((v) => !v),
                },
                {
                  label: 'Biometric Sign-In',
                  desc: 'Face ID for transfers',
                  val: mobileBiometric,
                  toggle: () => setMobileBiometric((v) => !v),
                },
              ].map((row, idx) => (
                <div
                  key={row.label}
                  className="px-3.5 py-3 flex items-center justify-between gap-2"
                  style={{ borderTop: idx > 0 ? `1px solid ${p.borderSubtle}` : undefined }}
                >
                  <div>
                    <div className="text-xs font-semibold" style={{ color: p.textPrimary }}>{row.label}</div>
                    <div className="text-[10px]" style={{ color: p.textMuted }}>{row.desc}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={row.val}
                    aria-label={`Mobile toggle ${row.label}`}
                    onClick={row.toggle}
                    className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full cursor-pointer"
                    style={{ backgroundColor: row.val ? p.primary : p.bgMuted }}
                  >
                    <span
                      className="inline-block h-3.5 w-3.5 rounded-full transition-transform"
                      style={{
                        backgroundColor: row.val ? p.onPrimary : p.bgSurface,
                        transform: row.val ? 'translateX(18px)' : 'translateX(3px)',
                      }}
                    />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Elevated Mobile Bottom Sheet Overlay */}
          <div
            className="rounded-t-2xl p-4 space-y-3"
            style={{
              backgroundColor: p.bgElevated,
              borderTop: `1px solid ${p.borderStrong}`,
              boxShadow: s.surfaceLg,
            }}
          >
            <div className="h-1 w-10 rounded-full mx-auto" style={{ backgroundColor: p.borderStrong }} />
            <div className="flex items-center gap-2.5">
              <span
                className="h-8 w-8 rounded-lg flex items-center justify-center shrink-0"
                style={{ backgroundColor: p.errorSubtle, color: p.error }}
              >
                <LogOut className="w-4 h-4" />
              </span>
              <div>
                <div className="text-xs font-bold" style={{ color: p.textPrimary }}>
                  Sign out of all devices?
                </div>
                <div className="text-[11px]" style={{ color: p.textMuted }}>
                  Active mobile tokens will expire immediately.
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                className="rounded-lg py-2 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: p.bgSubtle,
                  color: p.textPrimary,
                  border: `1px solid ${p.borderDefault}`,
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded-lg py-2 text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: p.error, color: p.onError }}
              >
                Sign Out
              </button>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
};
