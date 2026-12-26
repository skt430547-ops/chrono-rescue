import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Menu, Play, ShieldAlert, X } from 'lucide-react';
import { HERO_IMAGE_PATH } from '../../data/demoData';

export interface HeroNavLink {
  label: string;
  href: string;
  isActive?: boolean;
}

export interface HeroPartner {
  name?: string;
  logoUrl?: string;
  href: string;
}

export interface ResponsiveHeroBannerProps {
  brandName?: string;
  logoUrl?: string;
  backgroundImageUrl?: string;
  navLinks?: HeroNavLink[];
  ctaButtonText?: string;
  ctaButtonHref?: string;
  badgeText?: string;
  badgeLabel?: string;
  title?: string;
  titleLine2?: string;
  description?: string;
  primaryButtonText?: string;
  primaryButtonHref?: string;
  secondaryButtonText?: string;
  secondaryButtonHref?: string;
  partnersTitle?: string;
  partners?: HeroPartner[];
}

const isInternalRoute = (href: string) => href.startsWith('/');

const ResponsiveHeroBanner: React.FC<ResponsiveHeroBannerProps> = ({
  brandName = 'CHRONO RESCUE',
  logoUrl,
  backgroundImageUrl = HERO_IMAGE_PATH,
  navLinks = [
    { label: 'Command Center', href: '/dashboard', isActive: true },
    { label: 'Live Map', href: '/map' },
    { label: 'Incidents', href: '/incidents' },
    { label: 'Resources', href: '/resources' },
    { label: 'AI Intelligence', href: '/ai-intelligence' },
  ],
  ctaButtonText = 'Report SOS',
  ctaButtonHref = '/report-sos',
  badgeLabel = 'New',
  badgeText = 'Full-Screen Emergency Command Center Live Demo',
  title = 'Coordinated Response',
  titleLine2 = 'When Every Minute Counts',
  description = 'Monitor citizen SOS reports, visualize severity across interactive OpenStreetMap corridors, allocate relief supplies, and triage emergencies from one unified command interface.',
  primaryButtonText = 'Open Command Center',
  primaryButtonHref = '/dashboard',
  secondaryButtonText = 'Report Emergency',
  secondaryButtonHref = '/report-sos',
  partnersTitle = 'Powered by open mapping and real-time emergency triage tooling',
  partners = [
    { name: 'OpenStreetMap', href: '/map' },
    { name: 'Leaflet Maps', href: '/map' },
    { name: 'AI Triage Demo', href: '/ai-intelligence' },
    { name: 'Live Geolocation', href: '/report-sos' },
    { name: 'Local Demo Store', href: '/settings' },
  ],
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const renderLink = (
    href: string,
    className: string,
    children: React.ReactNode,
    onClick?: () => void,
    key?: React.Key
  ) => {
    if (isInternalRoute(href)) {
      return (
        <Link key={key} to={href} className={className} onClick={onClick}>
          {children}
        </Link>
      );
    }
    return (
      <a key={key} href={href} className={className} onClick={onClick}>
        {children}
      </a>
    );
  };

  return (
    <section className="relative isolate flex min-h-screen w-full flex-col overflow-hidden bg-[#050B16]">
      {!imgFailed ? (
        <img
          src={backgroundImageUrl}
          alt="Aerial coastal harbor at dusk during emergency relief operations"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,#162b4d_0%,#050B16_62%,#03070e_100%)]"
        />
      )}

      {/* Subtle ring + balanced dark-navy scrim so the aerial rescue photo stays vivid and text remains crisp */}
      <div className="pointer-events-none absolute inset-0 ring-1 ring-black/30" aria-hidden="true" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#050B16]/55 via-[#050B16]/32 to-[#050B16]/90"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(5,11,22,0.48)_0%,rgba(5,11,22,0.18)_62%,rgba(5,11,22,0.65)_100%)]"
      />

      {/* Translucent glass navigation bar matching @sensewood8 ResponsiveHeroBanner */}
      <header className="relative z-20 xl:top-4">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex items-center justify-between pt-4">
            <Link
              to="/"
              className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={brandName}
                  referrerPolicy="no-referrer"
                  className="h-10 w-auto rounded object-contain"
                />
              ) : (
                <span className="inline-flex h-10 items-center gap-2.5 px-1">
                  <ShieldAlert className="h-5 w-5 text-white" aria-hidden="true" />
                  <span className="font-display text-sm font-bold tracking-tight text-white">
                    {brandName}
                  </span>
                </span>
              )}
            </Link>

            <nav className="hidden items-center gap-2 md:flex" aria-label="Primary">
              <div className="flex items-center gap-1 rounded-full bg-white/5 px-1 py-1 ring-1 ring-white/10 backdrop-blur-md">
                {navLinks.map((link, index) =>
                  renderLink(
                    link.href,
                    `whitespace-nowrap shrink-0 rounded-full px-3 py-2 text-sm font-medium transition-colors hover:text-white ${
                      link.isActive ? 'text-white/95' : 'text-white/80'
                    }`,
                    link.label,
                    undefined,
                    `${link.href}-${link.label}-${index}`
                  )
                )}
                {renderLink(
                  ctaButtonHref,
                  'ml-1 inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-white px-3.5 py-2 text-sm font-medium text-neutral-900 transition-colors hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80',
                  <>
                    <span>{ctaButtonText}</span>
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </div>
            </nav>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/15 backdrop-blur transition-colors hover:bg-white/15 md:hidden"
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5 text-white/90" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5 text-white/90" aria-hidden="true" />
              )}
            </button>
          </div>

          {mobileMenuOpen && (
            <div className="mt-3 rounded-2xl border border-white/15 bg-[#050B16]/90 p-3 backdrop-blur-md md:hidden">
              <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
                {navLinks.map((link, index) =>
                  renderLink(
                    link.href,
                    'flex min-h-[42px] items-center rounded-xl px-4 text-sm font-medium text-white/90 transition-colors hover:bg-white/10',
                    link.label,
                    () => setMobileMenuOpen(false),
                    `${link.href}-${link.label}-${index}`
                  )
                )}
                {renderLink(
                  ctaButtonHref,
                  'mt-2 flex min-h-[42px] items-center justify-center gap-2 rounded-full bg-white px-4 text-sm font-medium text-neutral-900 transition-colors hover:bg-white/90',
                  <>
                    <span>{ctaButtonText}</span>
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </>,
                  () => setMobileMenuOpen(false)
                )}
              </nav>
            </div>
          )}
        </div>
      </header>

      {/* Main centered editorial hero content matching @sensewood8 ResponsiveHeroBanner */}
      <div className="relative z-10 flex flex-1 flex-col justify-center">
        <div className="mx-auto w-full max-w-7xl px-6 pb-14 pt-20 sm:pt-24 md:pt-28 lg:pt-32">
          <div className="mx-auto max-w-3xl text-center">
            <div className="animate-fade-slide-in-1 mb-6 inline-flex items-center gap-3 rounded-full bg-white/10 px-2.5 py-2 ring-1 ring-white/15 backdrop-blur-md">
              <span className="inline-flex items-center rounded-full bg-white/90 px-2 py-0.5 text-xs font-medium text-neutral-900">
                {badgeLabel}
              </span>
              <span className="pr-1 text-xs font-medium text-white/90 sm:text-sm">
                {badgeText}
              </span>
            </div>

            <h1 className="animate-fade-slide-in-2 font-serif text-balance text-4xl font-normal leading-[1.08] tracking-tight text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.45)] sm:text-5xl md:text-6xl lg:text-7xl">
              {title}
              {titleLine2 && (
                <>
                  <br className="hidden sm:block" /> {titleLine2}
                </>
              )}
            </h1>

            <p className="animate-fade-slide-in-3 mx-auto mt-6 max-w-2xl text-base leading-relaxed text-white/85 drop-shadow-[0_2px_12px_rgba(0,0,0,0.5)] sm:text-lg">
              {description}
            </p>

            <div className="animate-fade-slide-in-4 mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4">
              {renderLink(
                primaryButtonHref,
                'inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white/10 px-5 py-3 text-sm font-medium text-white ring-1 ring-white/15 backdrop-blur-md transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',
                <>
                  <span>{primaryButtonText}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
              {renderLink(
                secondaryButtonHref,
                'inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap rounded-full bg-transparent px-5 py-3 text-sm font-medium text-white/90 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',
                <>
                  <span>{secondaryButtonText}</span>
                  <Play className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </div>
          </div>

          <div className="mx-auto mt-20 max-w-5xl">
            <p className="animate-fade-slide-in-1 text-center text-sm text-white/75">
              {partnersTitle}
            </p>
            <div className="animate-fade-slide-in-2 mt-6 grid grid-cols-2 items-center justify-items-center gap-4 text-white/80 sm:grid-cols-3 md:grid-cols-5">
              {partners.map((partner, index) =>
                renderLink(
                  partner.href,
                  'inline-flex h-9 items-center justify-center rounded-full px-3 text-sm font-medium whitespace-nowrap opacity-80 transition-opacity hover:opacity-100',
                  partner.logoUrl ? (
                    <img
                      src={partner.logoUrl}
                      alt={partner.name || `Partner ${index + 1}`}
                      referrerPolicy="no-referrer"
                      className="h-7 w-auto object-contain"
                    />
                  ) : (
                    <span>{partner.name}</span>
                  ),
                  undefined,
                  `${partner.name ?? partner.logoUrl ?? 'partner'}-${index}`
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ResponsiveHeroBanner;
