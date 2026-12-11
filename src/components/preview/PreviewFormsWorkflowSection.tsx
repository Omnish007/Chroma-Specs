import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';
import type { PreviewContextProps } from './previewTypes';

interface KanbanTask {
  id: string;
  title: string;
  tag: string;
  col: 'backlog' | 'progress' | 'review';
  priority: 'high' | 'medium' | 'low';
  progress: number;
  owner: string;
}

const INITIAL_TASKS: KanbanTask[] = [
  { id: 'T-104', title: 'Audit dark-mode table focus rings', tag: 'Accessibility', col: 'backlog', priority: 'medium', progress: 20, owner: 'AR' },
  { id: 'T-109', title: 'Ship OKLCH button hover tokens', tag: 'Design System', col: 'progress', priority: 'high', progress: 68, owner: 'MK' },
  { id: 'T-112', title: 'Sync iOS semantic status sheets', tag: 'Mobile', col: 'progress', priority: 'low', progress: 45, owner: 'DL' },
  { id: 'T-115', title: 'Publish Tailwind v4 theme preset', tag: 'Release', col: 'review', priority: 'high', progress: 95, owner: 'SR' },
];

export const PreviewFormsWorkflowSection: React.FC<PreviewContextProps> = ({
  p,
  s,
  displayFontFamily,
  monoFontFamily,
  stepSize,
}) => {
  const [activeStep, setActiveStep] = useState(2);
  const [focusedField, setFocusedField] = useState(false);
  const [toggleAutoSync, setToggleAutoSync] = useState(true);
  const [toggleAuditAlerts, setToggleAuditAlerts] = useState(false);
  const [selectedRadio, setSelectedRadio] = useState<'standard' | 'strict'>('strict');
  const [sliderValue, setSliderValue] = useState(72);
  const [notes, setNotes] = useState('Enforce 7:1 AAA contrast on all billing and alert surfaces.');
  const [chips, setChips] = useState<string[]>(['Web SaaS', 'iOS Native', 'Dark Theme']);
  const [showPassword, setShowPassword] = useState(false);
  const [tasks, setTasks] = useState<KanbanTask[]>(INITIAL_TASKS);

  const moveTask = (id: string) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const nextCol: KanbanTask['col'] =
          t.col === 'backlog' ? 'progress' : t.col === 'progress' ? 'review' : 'backlog';
        const nextProg = nextCol === 'backlog' ? 20 : nextCol === 'progress' ? 65 : 95;
        return { ...t, col: nextCol, progress: nextProg };
      }),
    );
  };

  const priorityTone = (pr: KanbanTask['priority']) => {
    if (pr === 'high') return { bg: p.errorSubtle, fg: p.errorText };
    if (pr === 'medium') return { bg: p.warningSubtle, fg: p.warningText };
    return { bg: p.infoSubtle, fg: p.infoText };
  };

  return (
    <div className="space-y-6">
      {/* 1. MULTI-STEP WORKFLOW STEPPER */}
      <section
        aria-label="Preview multi-step progress bar"
        className="rounded-xl p-5 space-y-3"
        style={{
          backgroundColor: p.bgSurface,
          border: `1px solid ${p.borderDefault}`,
          boxShadow: s.surfaceSm,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold" style={{ fontFamily: displayFontFamily, color: p.textPrimary }}>
            Multi-Step Onboarding Stepper
          </h3>
          <span className="text-xs font-mono tabular-nums" style={{ color: p.primaryText }}>
            Step {activeStep} of 4
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { num: 1, title: 'Brand Seeds' },
            { num: 2, title: 'Token Calibration' },
            { num: 3, title: 'WCAG Verification' },
            { num: 4, title: 'Publish Release' },
          ].map((st) => {
            const done = st.num < activeStep;
            const current = st.num === activeStep;
            return (
              <button
                key={st.num}
                type="button"
                onClick={() => setActiveStep(st.num)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left cursor-pointer"
                style={{
                  backgroundColor: current ? p.primarySubtle : p.bgSubtle,
                  border: `1px solid ${current ? p.primary : p.borderSubtle}`,
                }}
              >
                <span
                  className="h-6 w-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 tabular-nums"
                  style={{
                    backgroundColor: done ? p.success : current ? p.primary : p.bgMuted,
                    color: done ? p.onSuccess : current ? p.onPrimary : p.textMuted,
                  }}
                >
                  {done ? <Check className="w-3.5 h-3.5" /> : st.num}
                </span>
                <span
                  className="text-xs font-semibold truncate"
                  style={{ color: current ? p.primaryText : p.textPrimary }}
                >
                  {st.title}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. COMPLETE FORM CONTROLS SUITE + AUTHENTICATION CARD */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <article
          className="xl:col-span-8 rounded-xl p-6 space-y-5"
          style={{
            backgroundColor: p.bgSurface,
            border: `1px solid ${p.borderDefault}`,
            boxShadow: s.surfaceSm,
          }}
        >
          <div>
            <h3
              className="font-bold"
              style={{ fontFamily: displayFontFamily, fontSize: stepSize('h3'), color: p.textPrimary }}
            >
              Complete Form Controls &amp; Validation Matrix
            </h3>
            <p className="text-xs mt-0.5" style={{ color: p.textMuted }}>
              Inspect focus rings, success/warning/error inputs, tag chips, switches, radios, sliders, and dropzones.
            </p>
          </div>

          {/* 4-State Input Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="demo-focus-input" className="block text-xs font-semibold" style={{ color: p.textPrimary }}>
                Workspace Domain (Focus Ring)
              </label>
              <input
                id="demo-focus-input"
                type="text"
                defaultValue="studio.company.io"
                onFocus={() => setFocusedField(true)}
                onBlur={() => setFocusedField(false)}
                className="w-full rounded-lg px-3 py-2 text-xs outline-none transition-shadow"
                style={{
                  backgroundColor: p.bgSubtle,
                  color: p.textPrimary,
                  border: `1px solid ${focusedField ? p.focusRing : p.borderDefault}`,
                  boxShadow: focusedField ? s.focusRing : 'none',
                }}
              />
              <span className="block text-[11px]" style={{ color: p.textMuted }}>
                Click inside to test <code className="font-mono">--shadow-focus-ring</code>
              </span>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="demo-valid-input" className="block text-xs font-semibold" style={{ color: p.textPrimary }}>
                Custom CNAME (Verified State)
              </label>
              <input
                id="demo-valid-input"
                type="text"
                defaultValue="tokens.northstar.dev"
                readOnly
                className="w-full rounded-lg px-3 py-2 text-xs font-mono outline-none"
                style={{
                  backgroundColor: p.successSubtle,
                  color: p.successText,
                  border: `1px solid ${p.success}`,
                }}
              />
              <span className="flex items-center gap-1 text-[11px] font-medium" style={{ color: p.successText }}>
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                TLS certificate provisioned and active.
              </span>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="demo-warn-input" className="block text-xs font-semibold" style={{ color: p.textPrimary }}>
                Cache TTL Seconds (Caution State)
              </label>
              <input
                id="demo-warn-input"
                type="text"
                defaultValue="30"
                readOnly
                className="w-full rounded-lg px-3 py-2 text-xs font-mono outline-none"
                style={{
                  backgroundColor: p.warningSubtle,
                  color: p.warningText,
                  border: `1px solid ${p.warning}`,
                }}
              />
              <span className="flex items-center gap-1 text-[11px] font-medium" style={{ color: p.warningText }}>
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Values under 60s increase edge origin traffic.
              </span>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="demo-error-input" className="block text-xs font-semibold" style={{ color: p.textPrimary }}>
                Webhook Secret (Error State)
              </label>
              <input
                id="demo-error-input"
                type="text"
                defaultValue="whsec_expired_991a"
                readOnly
                className="w-full rounded-lg px-3 py-2 text-xs font-mono outline-none"
                style={{
                  backgroundColor: p.errorSubtle,
                  color: p.errorText,
                  border: `1px solid ${p.error}`,
                }}
              />
              <span className="flex items-center gap-1 text-[11px] font-medium" style={{ color: p.errorText }}>
                <XCircle className="w-3.5 h-3.5 shrink-0" />
                Secret expired — rotate key to resume delivery.
              </span>
            </div>
          </div>

          {/* Select + Multi-Tag Chips + Textarea */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="demo-region-select" className="block text-xs font-semibold" style={{ color: p.textPrimary }}>
                  Deployment Region
                </label>
                <select
                  id="demo-region-select"
                  defaultValue="us-west"
                  className="w-full rounded-lg px-3 py-2 text-xs outline-none"
                  style={{
                    backgroundColor: p.bgSubtle,
                    border: `1px solid ${p.borderDefault}`,
                    color: p.textPrimary,
                  }}
                >
                  <option value="us-west">US West (Oregon · 14ms)</option>
                  <option value="eu-central">EU Central (Frankfurt · 22ms)</option>
                  <option value="ap-east">Asia Pacific (Tokyo · 19ms)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold" style={{ color: p.textPrimary }}>
                  Target Platforms (Interactive Chips)
                </span>
                <div
                  className="rounded-lg p-2 flex flex-wrap items-center gap-1.5"
                  style={{ backgroundColor: p.bgSubtle, border: `1px solid ${p.borderDefault}` }}
                >
                  {chips.map((ch) => (
                    <span
                      key={ch}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold"
                      style={{ backgroundColor: p.primarySubtle, color: p.primaryText }}
                    >
                      <span>{ch}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${ch}`}
                        onClick={() => setChips((prev) => prev.filter((x) => x !== ch))}
                        className="cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                  {chips.length < 4 && (
                    <button
                      type="button"
                      onClick={() => setChips((prev) => [...prev, `Target ${prev.length + 1}`])}
                      className="text-[11px] font-semibold px-2 py-1 rounded cursor-pointer"
                      style={{ color: p.secondaryText }}
                    >
                      + Add
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="demo-notes" className="font-semibold" style={{ color: p.textPrimary }}>
                  Governance Notes
                </label>
                <span className="font-mono text-[10px] tabular-nums" style={{ color: p.textMuted }}>
                  {notes.length}/160
                </span>
              </div>
              <textarea
                id="demo-notes"
                rows={4}
                maxLength={160}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg px-3 py-2 text-xs outline-none resize-none leading-relaxed"
                style={{
                  backgroundColor: p.bgSubtle,
                  border: `1px solid ${p.borderDefault}`,
                  color: p.textPrimary,
                }}
              />
            </div>
          </div>

          {/* Switches, Radio Cards, Slider & File Upload Dropzone */}
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4"
            style={{ borderTop: `1px solid ${p.borderSubtle}` }}
          >
            <div className="space-y-3">
              {[
                {
                  label: 'Auto-sync design tokens',
                  desc: 'Push CSS updates on merge',
                  checked: toggleAutoSync,
                  toggle: () => setToggleAutoSync((v) => !v),
                },
                {
                  label: 'Strict AAA contrast gate',
                  desc: 'Block PRs below 7.0:1 ratio',
                  checked: toggleAuditAlerts,
                  toggle: () => setToggleAuditAlerts((v) => !v),
                },
              ].map((sw) => (
                <div key={sw.label} className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold" style={{ color: p.textPrimary }}>
                      {sw.label}
                    </div>
                    <div className="text-[11px]" style={{ color: p.textMuted }}>
                      {sw.desc}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={sw.checked}
                    aria-label={`Toggle ${sw.label}`}
                    onClick={sw.toggle}
                    className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer"
                    style={{ backgroundColor: sw.checked ? p.primary : p.bgMuted }}
                  >
                    <span
                      className="inline-block h-4 w-4 rounded-full transition-transform"
                      style={{
                        backgroundColor: sw.checked ? p.onPrimary : p.bgSurface,
                        transform: sw.checked ? 'translateX(22px)' : 'translateX(4px)',
                      }}
                    />
                  </button>
                </div>
              ))}

              <div className="space-y-1 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="demo-slider" className="font-semibold" style={{ color: p.textPrimary }}>
                    Rate Limit Allocation
                  </label>
                  <span className="font-mono tabular-nums" style={{ fontFamily: monoFontFamily, color: p.primaryText }}>
                    {sliderValue}%
                  </span>
                </div>
                <input
                  id="demo-slider"
                  type="range"
                  min={10}
                  max={100}
                  value={sliderValue}
                  onChange={(e) => setSliderValue(Number(e.target.value))}
                  className="w-full cursor-pointer"
                  style={{ accentColor: p.primary }}
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {(['standard', 'strict'] as const).map((opt) => (
                  <label
                    key={opt}
                    className="rounded-lg p-2.5 cursor-pointer flex items-center gap-2 text-xs"
                    style={{
                      backgroundColor: selectedRadio === opt ? p.primarySubtle : p.bgSubtle,
                      border: `1px solid ${selectedRadio === opt ? p.primary : p.borderDefault}`,
                    }}
                  >
                    <input
                      type="radio"
                      name="demo-policy"
                      checked={selectedRadio === opt}
                      onChange={() => setSelectedRadio(opt)}
                      style={{ accentColor: p.primary }}
                    />
                    <span
                      className="font-semibold capitalize"
                      style={{ color: selectedRadio === opt ? p.primaryText : p.textPrimary }}
                    >
                      {opt} Gate
                    </span>
                  </label>
                ))}
              </div>

              {/* File Upload Dropzone */}
              <div
                className="rounded-lg p-3.5 text-center space-y-1"
                style={{
                  backgroundColor: p.bgSubtle,
                  border: `1px dashed ${p.borderStrong}`,
                }}
              >
                <UploadCloud className="w-4 h-4 mx-auto" style={{ color: p.primaryText }} />
                <div className="text-xs font-semibold" style={{ color: p.textPrimary }}>
                  Drop design-tokens.json or SVG logo
                </div>
                <div className="text-[10px]" style={{ color: p.textMuted }}>
                  W3C DTCG JSON · Max 5 MB
                </div>
              </div>
            </div>
          </div>
        </article>

        {/* Authentication / Sign-In Card */}
        <article
          className="xl:col-span-4 rounded-xl p-6 space-y-5"
          style={{
            backgroundColor: p.bgElevated,
            border: `1px solid ${p.borderDefault}`,
            boxShadow: s.surfaceMd,
          }}
        >
          <div className="space-y-1">
            <div
              className="h-9 w-9 rounded-lg flex items-center justify-center mb-3"
              style={{ backgroundColor: p.primarySubtle, color: p.primaryText }}
            >
              <Lock className="w-4 h-4" />
            </div>
            <h3
              className="text-base font-bold"
              style={{ fontFamily: displayFontFamily, color: p.textPrimary }}
            >
              Sign in to workspace
            </h3>
            <p className="text-xs" style={{ color: p.textMuted }}>
              Verify authentication inputs, secondary SSO buttons, and inline link legibility.
            </p>
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="auth-email" className="block text-xs font-semibold" style={{ color: p.textPrimary }}>
                Work Email
              </label>
              <input
                id="auth-email"
                type="email"
                defaultValue="alex@northstar.io"
                className="w-full rounded-lg px-3 py-2 text-xs outline-none"
                style={{
                  backgroundColor: p.bgSubtle,
                  border: `1px solid ${p.borderDefault}`,
                  color: p.textPrimary,
                }}
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="auth-pass" className="font-semibold" style={{ color: p.textPrimary }}>
                  Password
                </label>
                <span className="font-semibold" style={{ color: p.primaryText }}>
                  Forgot password?
                </span>
              </div>
              <div className="relative">
                <input
                  id="auth-pass"
                  type={showPassword ? 'text' : 'password'}
                  defaultValue="chromaspec-2026"
                  className="w-full rounded-lg pl-3 pr-9 py-2 text-xs outline-none"
                  style={{
                    backgroundColor: p.bgSubtle,
                    border: `1px solid ${p.borderDefault}`,
                    color: p.textPrimary,
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  style={{ color: p.textMuted }}
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <button
              type="button"
              className="w-full rounded-lg py-2.5 px-4 text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: p.primary, color: p.onPrimary, boxShadow: s.brandGlow }}
            >
              Continue with Email
            </button>

            <div className="flex items-center gap-3 text-[11px]" style={{ color: p.textMuted }}>
              <span className="flex-1 h-px" style={{ backgroundColor: p.borderSubtle }} />
              <span>or</span>
              <span className="flex-1 h-px" style={{ backgroundColor: p.borderSubtle }} />
            </div>

            <button
              type="button"
              className="w-full rounded-lg py-2 px-4 text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: p.bgSurface,
                color: p.textPrimary,
                border: `1px solid ${p.borderStrong}`,
              }}
            >
              Sign in with Enterprise SSO
            </button>
          </div>
        </article>
      </div>

      {/* 3. INTERACTIVE 3-COLUMN KANBAN WORKFLOW BOARD */}
      <section
        aria-label="Preview interactive kanban board"
        className="rounded-xl p-5 space-y-4"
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
              Interactive Sprint &amp; Kanban Workflow
            </h3>
            <p className="text-xs mt-0.5" style={{ color: p.textMuted }}>
              Click &ldquo;Advance&rdquo; on any card to preview layered column contrast (`bgSubtle` vs `bgSurface`).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(
            [
              { id: 'backlog', label: 'Backlog' },
              { id: 'progress', label: 'In Progress' },
              { id: 'review', label: 'In Review' },
            ] as const
          ).map((col) => {
            const colTasks = tasks.filter((t) => t.col === col.id);
            return (
              <div
                key={col.id}
                className="rounded-xl p-3 space-y-3"
                style={{
                  backgroundColor: p.bgSubtle,
                  border: `1px solid ${p.borderSubtle}`,
                }}
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-bold" style={{ color: p.textPrimary }}>
                    {col.label}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums" style={{ color: p.textMuted }}>
                    {colTasks.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {colTasks.map((task) => {
                    const pr = priorityTone(task.priority);
                    return (
                      <div
                        key={task.id}
                        className="rounded-lg p-3.5 space-y-2.5"
                        style={{
                          backgroundColor: p.bgSurface,
                          border: `1px solid ${p.borderDefault}`,
                          boxShadow: s.surfaceSm,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="font-mono font-semibold" style={{ color: p.textMuted }}>
                            {task.id} · {task.tag}
                          </span>
                          <span
                            className="rounded px-1.5 py-0.5 font-semibold capitalize"
                            style={{ backgroundColor: pr.bg, color: pr.fg }}
                          >
                            {task.priority}
                          </span>
                        </div>

                        <div className="text-xs font-semibold leading-snug" style={{ color: p.textPrimary }}>
                          {task.title}
                        </div>

                        <div
                          className="h-1.5 rounded-full overflow-hidden"
                          style={{ backgroundColor: p.bgMuted }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${task.progress}%`,
                              backgroundColor: task.col === 'review' ? p.success : p.primary,
                            }}
                          />
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <span
                            className="h-6 w-6 rounded-full flex items-center justify-center text-[10px] font-bold"
                            style={{ backgroundColor: p.secondarySubtle, color: p.secondaryText }}
                          >
                            {task.owner}
                          </span>
                          <button
                            type="button"
                            onClick={() => moveTask(task.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                            style={{ color: p.primaryText }}
                          >
                            <span>Advance</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
