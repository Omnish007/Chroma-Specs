import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Heart,
  Layers,
  ShieldCheck,
  ShoppingBag,
  Star,
  Zap,
} from 'lucide-react';
import { hexToRgbaString } from '../../utils/colorEngine';
import type { PreviewContextProps } from './previewTypes';

const PRODUCTS = [
  {
    id: 'prod-1',
    title: 'Modular Workspace Kit',
    category: 'Design Tokens',
    price: '$149',
    rating: '4.9',
    reviews: 128,
    tag: 'Bestseller',
  },
  {
    id: 'prod-2',
    title: 'Adaptive Dark UI System',
    category: 'Component Pack',
    price: '$89',
    rating: '4.8',
    reviews: 94,
    tag: 'New Release',
  },
  {
    id: 'prod-3',
    title: 'Enterprise Accessibility Suite',
    category: 'WCAG AAA Kit',
    price: '$240',
    rating: '5.0',
    reviews: 61,
    tag: 'Verified',
  },
];

export const PreviewMarketingSection: React.FC<PreviewContextProps> = ({
  system,
  previewMode,
  p,
  g,
  s,
  displayFontFamily,
  monoFontFamily,
  stepSize,
  onJumpToCode,
}) => {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('annual');
  const [favorites, setFavorites] = useState<string[]>(['prod-1']);
  const [cartCount, setCartCount] = useState(1);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);

  const toggleFav = (id: string) => {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-6">
      {/* 1. FULL LANDING PAGE HERO BANNER */}
      <article
        className="rounded-xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
        style={{
          backgroundColor: p.bgSurface,
          border: `1px solid ${p.borderDefault}`,
          boxShadow: s.surfaceMd,
        }}
      >
        <div className="lg:col-span-7 space-y-4">
          <div className="text-xs font-semibold" style={{ color: p.primaryText }}>
            {system.name} · Design System Showcase
          </div>
          <h2
            className="font-bold tracking-tight"
            style={{
              fontFamily: displayFontFamily,
              fontSize: stepSize('display'),
              lineHeight: 1.08,
              color: p.textPrimary,
              textWrap: 'balance',
            }}
          >
            Ship coherent interfaces across web and mobile from day one
          </h2>
          <p className="text-sm sm:text-base leading-relaxed max-w-xl" style={{ color: p.textSecondary }}>
            Experience how hero display typography, primary brand gradients, subtle surface depth,
            and secondary outline buttons establish immediate visual authority.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onJumpToCode}
              className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs sm:text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: p.primary,
                color: p.onPrimary,
                boxShadow: s.brandGlow,
              }}
            >
              <span>Start Building Free</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onJumpToCode}
              className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs sm:text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: p.bgSubtle,
                color: p.textPrimary,
                border: `1px solid ${p.borderStrong}`,
              }}
            >
              <span>Explore Live Docs</span>
            </button>
          </div>

          <div
            className="pt-4 grid grid-cols-3 gap-4 max-w-md"
            style={{ borderTop: `1px solid ${p.borderSubtle}` }}
          >
            {[
              { stat: '55', label: 'Semantic Tokens' },
              { stat: '100%', label: 'WCAG AA Floor' },
              { stat: '<16ms', label: 'Theme Switch' },
            ].map((m) => (
              <div key={m.label}>
                <div
                  className="text-lg font-bold tabular-nums"
                  style={{ fontFamily: monoFontFamily, color: p.textPrimary }}
                >
                  {m.stat}
                </div>
                <div className="text-[11px]" style={{ color: p.textMuted }}>
                  {m.label}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Hero Brand Gradient Visual Card */}
        <div
          className="lg:col-span-5 rounded-xl p-6 space-y-4"
          style={{
            backgroundImage: g.brand,
            color: p.onPrimary,
            boxShadow: s.surfaceLg,
          }}
        >
          <div className="flex items-center justify-between text-xs opacity-90">
            <span className="font-semibold">Live Surface Depth</span>
            <span className="font-mono tabular-nums">{previewMode.toUpperCase()}</span>
          </div>
          <div className="space-y-1">
            <div
              className="text-2xl font-bold tracking-tight"
              style={{ fontFamily: displayFontFamily }}
            >
              Brand Gradient Proof
            </div>
            <p className="text-xs opacity-90 leading-relaxed">
              Tests how your primary-to-secondary linear gradient carries hero headlines and high-contrast button ink.
            </p>
          </div>
          <div
            className="rounded-lg p-3.5 space-y-2"
            style={{
              backgroundColor: hexToRgbaString(p.bgCanvas, 0.24),
              border: `1px solid ${hexToRgbaString(p.onPrimary, 0.22)}`,
            }}
          >
            <div className="flex items-center justify-between text-xs font-mono">
              <span>Contrast Polarity</span>
              <span>Verified</span>
            </div>
            <div
              className="h-1.5 rounded-full overflow-hidden"
              style={{ backgroundColor: hexToRgbaString(p.onPrimary, 0.22) }}
            >
              <div
                className="h-full rounded-full"
                style={{ width: '88%', backgroundColor: p.onPrimary }}
              />
            </div>
          </div>
        </div>
      </article>

      {/* 2. FEATURE BENTO GRID (PRIMARY / SECONDARY / ACCENT SUBTLE WELLS) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            icon: Layers,
            title: 'Perceptual Elevation',
            body: 'Background canvas, recessed wells, elevated cards, and floating modals step smoothly in OKLCH.',
            wellBg: p.primarySubtle,
            wellFg: p.primaryText,
          },
          {
            icon: ShieldCheck,
            title: 'Accessible By Construction',
            body: 'Solid button fills and inline links are decoupled so dark mode never suffers washed-out buttons.',
            wellBg: p.secondarySubtle,
            wellFg: p.secondaryText,
          },
          {
            icon: Zap,
            title: 'Harmonic Accent Discipline',
            body: 'The 60-30-10 budget reserves chromatic intensity strictly for CTAs, metrics, and focus states.',
            wellBg: p.accentSubtle,
            wellFg: p.accentText,
          },
        ].map((feat) => {
          const Icon = feat.icon;
          return (
            <article
              key={feat.title}
              className="rounded-xl p-5 space-y-3"
              style={{
                backgroundColor: p.bgSurface,
                border: `1px solid ${p.borderDefault}`,
                boxShadow: s.surfaceSm,
              }}
            >
              <div
                className="h-9 w-9 rounded-lg flex items-center justify-center"
                style={{ backgroundColor: feat.wellBg, color: feat.wellFg }}
              >
                <Icon className="w-4 h-4" />
              </div>
              <h3
                className="text-sm font-bold"
                style={{ fontFamily: displayFontFamily, color: p.textPrimary }}
              >
                {feat.title}
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: p.textSecondary }}>
                {feat.body}
              </p>
            </article>
          );
        })}
      </div>

      {/* 3. 3-TIER COMPARISON PRICING SECTION */}
      <section
        aria-label="Preview pricing comparison"
        className="rounded-xl p-6 space-y-5"
        style={{
          backgroundColor: p.bgSurface,
          border: `1px solid ${p.borderDefault}`,
          boxShadow: s.surfaceSm,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3
              className="font-bold"
              style={{ fontFamily: displayFontFamily, fontSize: stepSize('h3'), color: p.textPrimary }}
            >
              Transparent Tiered Pricing
            </h3>
            <p className="text-xs mt-0.5" style={{ color: p.textMuted }}>
              Compare standard cards against a gradient-highlighted flagship tier.
            </p>
          </div>
          <div
            role="group"
            aria-label="Preview pricing cadence"
            className="inline-flex rounded-lg p-1"
            style={{ backgroundColor: p.bgSubtle, border: `1px solid ${p.borderSubtle}` }}
          >
            {(['monthly', 'annual'] as const).map((cycle) => (
              <button
                key={cycle}
                type="button"
                onClick={() => setBillingCycle(cycle)}
                className="px-3 py-1 text-xs font-semibold rounded-md capitalize cursor-pointer"
                style={{
                  backgroundColor: billingCycle === cycle ? p.bgSurface : 'transparent',
                  color: billingCycle === cycle ? p.textPrimary : p.textMuted,
                  boxShadow: billingCycle === cycle ? s.surfaceSm : 'none',
                }}
              >
                {cycle === 'annual' ? 'Annual (-20%)' : 'Monthly'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          {[
            {
              tier: 'For solo makers',
              name: 'Starter',
              price: billingCycle === 'annual' ? '$19' : '$24',
              featured: false,
              features: ['1 production workspace', 'Light & Dark CSS variables', 'Automated AA contrast checks'],
              cta: 'Choose Starter',
            },
            {
              tier: 'For scaling teams',
              name: 'Growth Pro',
              price: billingCycle === 'annual' ? '$79' : '$96',
              featured: true,
              features: ['Unlimited brand themes', 'Full Tailwind & mobile export', '40-pair WCAG AAA optimizer'],
              cta: 'Start Pro Trial',
            },
            {
              tier: 'For multi-brand orgs',
              name: 'Enterprise',
              price: billingCycle === 'annual' ? '$249' : '$299',
              featured: false,
              features: ['SAML SSO & audit controls', 'Custom CI token pipelines', 'Dedicated design architect'],
              cta: 'Contact Sales',
            },
          ].map((plan) => (
            <div
              key={plan.name}
              className="rounded-xl overflow-hidden flex flex-col justify-between"
              style={{
                backgroundColor: plan.featured ? p.bgElevated : p.bgSubtle,
                border: `1px solid ${plan.featured ? p.primary : p.borderDefault}`,
                boxShadow: plan.featured ? s.surfaceMd : 'none',
              }}
            >
              <div
                className="p-5"
                style={
                  plan.featured
                    ? { backgroundImage: g.brand, color: p.onPrimary }
                    : { borderBottom: `1px solid ${p.borderSubtle}` }
                }
              >
                <div
                  className="text-xs font-semibold"
                  style={{ color: plan.featured ? p.onPrimary : p.primaryText, opacity: plan.featured ? 0.9 : 1 }}
                >
                  {plan.tier}
                </div>
                <div
                  className="mt-1 text-base font-bold"
                  style={{ fontFamily: displayFontFamily, color: plan.featured ? p.onPrimary : p.textPrimary }}
                >
                  {plan.name}
                </div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span
                    className="text-3xl font-bold tabular-nums"
                    style={{ fontFamily: monoFontFamily, color: plan.featured ? p.onPrimary : p.textPrimary }}
                  >
                    {plan.price}
                  </span>
                  <span
                    className="text-xs"
                    style={{ color: plan.featured ? p.onPrimary : p.textMuted, opacity: plan.featured ? 0.85 : 1 }}
                  >
                    / mo
                  </span>
                </div>
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between gap-5">
                <ul className="space-y-2 text-xs" style={{ color: p.textSecondary }}>
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: p.success }} />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  onClick={onJumpToCode}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg py-2 px-4 text-xs font-semibold cursor-pointer"
                  style={
                    plan.featured
                      ? { backgroundColor: p.primary, color: p.onPrimary, boxShadow: s.brandGlow }
                      : {
                          backgroundColor: p.bgSurface,
                          color: p.textPrimary,
                          border: `1px solid ${p.borderStrong}`,
                        }
                  }
                >
                  <span>{plan.cta}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. E-COMMERCE / MARKETPLACE PRODUCT CARDS */}
      <section
        aria-label="Preview e-commerce product cards"
        className="rounded-xl p-6 space-y-4"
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
              Storefront &amp; Marketplace Cards
            </h3>
            <p className="text-xs mt-0.5" style={{ color: p.textMuted }}>
              Tests merchandising accents, ratings, variant swatches, and add-to-bag actions.
            </p>
          </div>
          <div
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold tabular-nums"
            style={{ backgroundColor: p.primarySubtle, color: p.primaryText }}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Bag ({cartCount})</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {PRODUCTS.map((item, idx) => {
            const isFav = favorites.includes(item.id);
            const coverBg =
              idx === 0
                ? g.brand
                : idx === 1
                  ? `linear-gradient(135deg, ${p.secondary} 0%, ${p.primary} 100%)`
                  : `linear-gradient(135deg, ${p.accent} 0%, ${p.secondary} 100%)`;
            return (
              <article
                key={item.id}
                className="rounded-xl overflow-hidden flex flex-col justify-between"
                style={{
                  backgroundColor: p.bgSubtle,
                  border: `1px solid ${p.borderSubtle}`,
                }}
              >
                <div className="relative h-32 p-4 flex flex-col justify-between" style={{ backgroundImage: coverBg }}>
                  <div className="flex items-center justify-between">
                    <span
                      className="rounded-md px-2 py-0.5 text-[10px] font-semibold"
                      style={{
                        backgroundColor: hexToRgbaString(p.bgCanvas, 0.35),
                        color: p.onPrimary,
                      }}
                    >
                      {item.tag}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleFav(item.id)}
                      aria-label={`Favorite ${item.title}`}
                      className="h-7 w-7 rounded-full flex items-center justify-center cursor-pointer"
                      style={{
                        backgroundColor: p.bgSurface,
                        color: isFav ? p.error : p.textMuted,
                      }}
                    >
                      <Heart className="w-3.5 h-3.5" fill={isFav ? p.error : 'none'} />
                    </button>
                  </div>
                  <div className="text-xs font-mono opacity-90" style={{ color: p.onPrimary }}>
                    {item.category}
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-bold truncate" style={{ color: p.textPrimary }}>
                        {item.title}
                      </h4>
                      <span
                        className="text-sm font-bold font-mono tabular-nums shrink-0"
                        style={{ fontFamily: monoFontFamily, color: p.textPrimary }}
                      >
                        {item.price}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[11px]" style={{ color: p.textMuted }}>
                      <Star className="w-3 h-3" style={{ color: p.warning }} fill={p.warning} />
                      <span className="font-semibold tabular-nums" style={{ color: p.textPrimary }}>
                        {item.rating}
                      </span>
                      <span>({item.reviews} reviews)</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5" aria-hidden="true">
                      <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: p.primary }} />
                      <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: p.secondary }} />
                      <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: p.accent }} />
                    </div>
                    <button
                      type="button"
                      onClick={() => setCartCount((c) => c + 1)}
                      className="rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                      style={{ backgroundColor: p.primary, color: p.onPrimary }}
                    >
                      Add to Bag
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 5. TESTIMONIAL + 4-COLUMN FOOTER WITH NEWSLETTER */}
      <footer
        className="rounded-xl p-6 space-y-6"
        style={{
          backgroundColor: p.bgSubtle,
          border: `1px solid ${p.borderDefault}`,
        }}
      >
        <div
          className="rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
          style={{
            backgroundColor: p.bgSurface,
            border: `1px solid ${p.borderSubtle}`,
          }}
        >
          <blockquote className="text-sm leading-relaxed max-w-2xl" style={{ color: p.textPrimary }}>
            &ldquo;Switching to perceptually calibrated OKLCH surfaces cut our dark-mode QA bugs to
            zero and unified 14 engineering squads under one accessible token file.&rdquo;
          </blockquote>
          <div className="shrink-0 text-xs">
            <div className="font-bold" style={{ color: p.textPrimary }}>
              Elena Vance
            </div>
            <div style={{ color: p.textMuted }}>VP Design Systems · Northstar Cloud</div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-xs">
          <div className="space-y-2">
            <div className="font-bold text-sm" style={{ fontFamily: displayFontFamily, color: p.textPrimary }}>
              {system.name}
            </div>
            <p className="leading-relaxed" style={{ color: p.textMuted }}>
              Perceptual color architecture and typography scales built for production web &amp; mobile products.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="font-bold" style={{ color: p.textPrimary }}>Product</div>
            <div style={{ color: p.textSecondary }}>Design Tokens</div>
            <div style={{ color: p.textSecondary }}>Dark Mode Engine</div>
            <div style={{ color: p.textSecondary }}>WCAG Verification</div>
          </div>
          <div className="space-y-1.5">
            <div className="font-bold" style={{ color: p.textPrimary }}>Resources</div>
            <div style={{ color: p.textSecondary }}>Tailwind v4 Guide</div>
            <div style={{ color: p.textSecondary }}>Figma Token Sync</div>
            <div style={{ color: p.textSecondary }}>Accessibility Spec</div>
          </div>
          <div className="space-y-2">
            <div className="font-bold" style={{ color: p.textPrimary }}>Release Notes</div>
            {newsletterSubscribed ? (
              <div
                className="rounded-lg px-3 py-2 text-[11px] font-semibold"
                style={{ backgroundColor: p.successSubtle, color: p.successText }}
              >
                Subscribed to quarterly token updates.
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newsletterEmail.trim()) setNewsletterSubscribed(true);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="email"
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  placeholder="you@company.com"
                  aria-label="Preview newsletter email"
                  className="w-full min-w-0 rounded-lg px-2.5 py-1.5 text-xs outline-none"
                  style={{
                    backgroundColor: p.bgSurface,
                    border: `1px solid ${p.borderDefault}`,
                    color: p.textPrimary,
                  }}
                />
                <button
                  type="submit"
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold shrink-0 cursor-pointer"
                  style={{ backgroundColor: p.primary, color: p.onPrimary }}
                >
                  Join
                </button>
              </form>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};
