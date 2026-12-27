import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ChevronDown,
  Menu,
  Phone,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { LoginModal } from './LoginModal';
import {
  AUTH_CHANGED_EVENT,
  AuthSession,
  loadAuthSession,
  restoreDemoSessionFromServer,
  signOutAuth,
} from '../lib/auth';
import { PRIMARY_RESCUE_CONTACT } from '../config/env';
import { useRescueStore } from '../hooks/useRescueStore';

type AnimationVariant =
  | 'fade-up'
  | 'fade-down'
  | 'fade-left'
  | 'fade-right'
  | 'fade-scale';

interface AnimateProps {
  children: React.ReactNode;
  variant?: AnimationVariant;
  delay?: number;
  className?: string;
}

function Animate({
  children,
  variant = 'fade-up',
  delay = 0,
  className = '',
}: AnimateProps) {
  return (
    <div
      className={`opacity-0 animate-${variant} ${className}`}
      style={{ animationDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

interface SystemStatusCardProps {
  activeCalls: number;
  criticalCount: number;
  totalIncidents: number;
  onOpenCommandCenter: () => void;
}

function formatLeadPhone(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10 && !trimmed.startsWith('+')) {
    return `+91 ${digits}`;
  }
  return trimmed;
}

function SystemStatusCard({
  activeCalls,
  criticalCount,
  totalIncidents,
  onOpenCommandCenter,
}: SystemStatusCardProps) {
  const hasLeadPhone = Boolean(PRIMARY_RESCUE_CONTACT.phone);
  const leadPhoneDisplay = hasLeadPhone ? formatLeadPhone(PRIMARY_RESCUE_CONTACT.displayPhone) : 'Not set';

  return (
    <div className="w-full max-w-[390px] rounded-[24px] border border-white/[0.12] bg-[rgba(17,16,15,0.35)] p-6 backdrop-blur-[20px]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] font-medium tracking-[0.16em] text-white/60 uppercase">
            Sector Coverage
          </p>
          <h2 className="mt-1.5 text-[24px] font-normal leading-tight tracking-[-0.025em] text-white sm:text-[26px]">
            Kolkata Command
          </h2>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#20D6A0]/40 bg-[#20D6A0]/12 px-2.5 py-1 font-mono text-[10px] font-medium text-[#20D6A0]">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#20D6A0]" />
          ONLINE
        </span>
      </div>

      {/* Read-only live metrics pulled from existing incident state */}
      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-[16px] border border-white/[0.08] bg-white/[0.04] p-3.5">
          <div className="flex items-center gap-1.5 font-mono text-[9px] tracking-[0.12em] text-white/55 uppercase">
            <Activity className="h-3 w-3 text-[#16C7F4]" aria-hidden="true" />
            <span>Active Calls</span>
          </div>
          <p className="mt-2 font-mono text-[30px] font-normal leading-none tracking-[-0.03em] text-white tabular-nums">
            {String(activeCalls).padStart(2, '0')}
          </p>
        </div>

        <div className="rounded-[16px] border border-white/[0.08] bg-white/[0.04] p-3.5">
          <div className="flex items-center gap-1.5 font-mono text-[9px] tracking-[0.12em] text-white/55 uppercase">
            <ShieldAlert className="h-3 w-3 text-[#FF5C5C]" aria-hidden="true" />
            <span>Critical</span>
          </div>
          <p className="mt-2 font-mono text-[30px] font-normal leading-none tracking-[-0.03em] text-[#FF6B6B] tabular-nums">
            {String(criticalCount).padStart(2, '0')}
          </p>
        </div>
      </div>

      {/* Assigned Lead Contact */}
      <div className="mt-4 rounded-[16px] border border-white/[0.08] bg-white/[0.04] px-4 py-3">
        <p className="font-mono text-[9px] tracking-[0.14em] text-white/50 uppercase">
          Assigned Lead Contact
        </p>
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <p className="truncate text-[13px] font-medium text-white">
            {PRIMARY_RESCUE_CONTACT.name} ·{' '}
            <span className="font-mono text-[12px] text-white/85 tabular-nums">
              {leadPhoneDisplay}
            </span>
          </p>
          {hasLeadPhone && PRIMARY_RESCUE_CONTACT.telHref && (
            <a
              href={PRIMARY_RESCUE_CONTACT.telHref}
              aria-label={`Call ${PRIMARY_RESCUE_CONTACT.name}`}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#20D6A0]/40 bg-[#20D6A0]/15 text-[#20D6A0] transition-colors hover:bg-[#20D6A0]/25"
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-white/[0.08] pt-3.5 text-[11px] text-white/60">
        <span className="font-mono tabular-nums">
          {totalIncidents} total queued records
        </span>
        <button
          type="button"
          onClick={onOpenCommandCenter}
          className="font-medium text-white transition-opacity hover:underline"
        >
          Inspect map →
        </button>
      </div>
    </div>
  );
}

interface HeroProps {
  onOpenCommandCenter?: () => void;
}

export default function Hero({ onOpenCommandCenter }: HeroProps) {
  const navigate = useNavigate();
  const { eccIncidents } = useRescueStore();
  const [loginOpen, setLoginOpen] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(() => loadAuthSession());

  useEffect(() => {
    let active = true;
    const syncLocal = () => {
      if (active) setSession(loadAuthSession());
    };
    window.addEventListener(AUTH_CHANGED_EVENT, syncLocal);
    if (!loadAuthSession()) {
      void restoreDemoSessionFromServer().then((restored) => {
        if (active && restored) setSession(restored);
      });
    }
    return () => {
      active = false;
      window.removeEventListener(AUTH_CHANGED_EVENT, syncLocal);
    };
  }, []);

  // Strictly read-only summary derived from existing incident state (zero mutation)
  const summary = useMemo(() => {
    const openIncidents = eccIncidents.filter((i) => i.status !== 'resolved');
    const activeCalls = openIncidents.filter(
      (i) =>
        i.status === 'active_call' ||
        i.status === 'transferring' ||
        i.callStatus === 'Active Call'
    ).length;
    const criticalCount = openIncidents.filter((i) => i.severity === 'critical').length;
    return {
      activeCalls,
      criticalCount,
      totalIncidents: eccIncidents.length,
    };
  }, [eccIncidents]);

  const handleOpenEcc = () => {
    if (onOpenCommandCenter) {
      onOpenCommandCenter();
    } else {
      navigate('/dashboard');
    }
  };

  const handleLoginSuccess = (nextSession: AuthSession) => {
    setSession(nextSession);
    setLoginOpen(false);
    handleOpenEcc();
  };

  const handleSignOut = () => {
    void signOutAuth().then(() => {
      setSession(null);
    });
  };

  return (
    <section className="font-suisse relative flex min-h-screen w-full flex-col overflow-x-hidden bg-[#080A19]">
      {/* Background Video — NO dark gradient overlay */}
      <video
        autoPlay
        loop
        muted
        playsInline
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260813_092641_de52eb87-daf2-41db-92cb-7a56eae012a5.mp4"
      />

      {/* Top Navigation in normal document flow so it NEVER overlaps the hero headline */}
      <Nav
        session={session}
        onOpenCommandCenter={handleOpenEcc}
        onOpenLogin={() => setLoginOpen(true)}
        onSignOut={handleSignOut}
      />

      {/* Main Content Container */}
      <div className="relative z-10 mx-auto flex w-full max-w-[1800px] flex-1 flex-col justify-end px-5 pt-6 pb-10 sm:px-8 sm:pt-10 sm:pb-14 md:px-[82px] lg:pb-[74px]">
        <div className="flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-end lg:gap-12">
          {/* Left Copy & CTAs */}
          <div className="max-w-[680px]">
            <Animate variant="fade-up" delay={200}>
              <h1 className="text-[36px] font-normal leading-[1.06] tracking-[-0.035em] text-white sm:text-[52px] md:text-[62px] lg:text-[72px]">
                Emergency dispatch, rebuilt for speed
              </h1>
            </Animate>

            <Animate variant="fade-up" delay={350}>
              <p className="mt-5 max-w-[440px] text-[15px] font-[450] leading-[1.52] tracking-[-0.01em] text-white/80 sm:mt-6 sm:text-[17px]">
                Real-time incident triage, dark tactical mapping, and responder
                coordination across Kolkata.
              </p>
            </Animate>

            <Animate variant="fade-up" delay={500}>
              <div className="mt-7 flex flex-wrap items-center gap-3 sm:mt-9 sm:gap-3.5">
                <button
                  type="button"
                  onClick={handleOpenEcc}
                  className="inline-flex h-[46px] items-center justify-center rounded-full bg-[#E9E9E9] px-5 text-[14px] font-medium text-[#0A0707] transition-colors hover:bg-white sm:h-[51px] sm:px-[27px] sm:text-[15px]"
                >
                  Open Command Center
                </button>
                <button
                  type="button"
                  onClick={() => setLoginOpen(true)}
                  className="inline-flex h-[46px] items-center justify-center rounded-full border border-white/85 px-5 text-[14px] font-normal text-white transition-colors hover:bg-white/10 sm:h-[51px] sm:px-[27px] sm:text-[15px]"
                >
                  Responder Login
                </button>
              </div>
            </Animate>
          </div>

          {/* Right System Status Glass Card */}
          <Animate
            variant="fade-left"
            delay={650}
            className="w-full max-w-[390px] lg:shrink-0"
          >
            <SystemStatusCard
              activeCalls={summary.activeCalls}
              criticalCount={summary.criticalCount}
              totalIncidents={summary.totalIncidents}
              onOpenCommandCenter={handleOpenEcc}
            />
          </Animate>
        </div>
      </div>

      {/* Free / Open-Source Login Modal (Google + Phone + OTP) */}
      <LoginModal
        isOpen={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={handleLoginSuccess}
      />
    </section>
  );
}

interface NavProps {
  session: AuthSession | null;
  onOpenCommandCenter: () => void;
  onOpenLogin: () => void;
  onSignOut: () => void;
}

function Nav({ session, onOpenCommandCenter, onOpenLogin, onSignOut }: NavProps) {
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileMenuOpen]);

  const navItems = [
    { label: 'Command Center', to: '/dashboard', hasDropdown: false },
    { label: 'Live Map', to: '/map', hasDropdown: false },
    { label: 'Incidents', to: '/incidents', hasDropdown: false },
    { label: 'Resources', to: '/resources', hasDropdown: false },
  ];

  const handleNavRoute = (to: string) => {
    setMobileMenuOpen(false);
    navigate(to);
  };

  const handleLoginClick = () => {
    setMobileMenuOpen(false);
    onOpenLogin();
  };

  return (
    <>
      <header className="relative z-20 mb-4 w-full shrink-0 pt-5 pb-4 sm:mb-6 sm:pt-7 sm:pb-5">
        <div className="mx-auto flex w-full max-w-[1800px] items-center justify-between gap-4 px-5 sm:px-8 md:px-[82px]">
          {/* Brand Logo */}
          <Animate variant="fade-down" delay={0}>
            <button
              type="button"
              onClick={onOpenCommandCenter}
              className="flex items-center gap-2.5 text-white transition-opacity hover:opacity-90"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 backdrop-blur-[17px]">
                <ShieldAlert className="h-4 w-4 text-white" aria-hidden="true" />
              </span>
              <span className="font-mono text-[14px] font-semibold tracking-[0.18em] text-white uppercase sm:text-[15px]">
                CHRONO RESCUE
              </span>
            </button>
          </Animate>

          {/* Center Glass Pill */}
          <Animate
            variant="fade-down"
            delay={100}
            className="hidden lg:block"
          >
            <nav
              aria-label="Primary navigation"
              className="flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.08] px-2 py-1.5 backdrop-blur-[17px]"
            >
              {navItems.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleNavRoute(item.to)}
                  className="inline-flex items-center gap-1 rounded-full px-4 py-1.5 text-[14px] font-normal text-white/85 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <span>{item.label}</span>
                  {item.hasDropdown && (
                    <ChevronDown className="h-3.5 w-3.5 opacity-65" aria-hidden="true" />
                  )}
                </button>
              ))}
            </nav>
          </Animate>

          {/* Right Auth Pill */}
          <Animate
            variant="fade-down"
            delay={200}
            className="hidden lg:block"
          >
            <div className="flex items-center gap-[5px] rounded-full border border-white/15 bg-white/[0.08] p-[3px] backdrop-blur-[17px]">
              {session ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  title={`Signed in as ${session.name} (${session.mode === 'supabase' ? 'Supabase' : 'Demo'}) — click to sign out`}
                  className="inline-flex h-[38px] items-center justify-center rounded-full px-4 text-[13px] font-normal text-white/90 transition-colors hover:bg-white/10 hover:text-white"
                >
                  Sign Out
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleLoginClick}
                  className="inline-flex h-[38px] items-center justify-center rounded-full px-4 text-[14px] font-normal text-white/90 transition-colors hover:bg-white/10 hover:text-white"
                >
                  Login
                </button>
              )}
              <button
                type="button"
                onClick={onOpenCommandCenter}
                className="inline-flex h-[38px] items-center justify-center rounded-full bg-[#E9E9E9] px-5 text-[14px] font-medium text-[#0A0707] transition-colors hover:bg-white"
              >
                Command Center
              </button>
            </div>
          </Animate>

          {/* Mobile 44x44 Hamburger */}
          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="relative z-40 inline-flex h-[44px] w-[44px] items-center justify-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur-[17px] transition-colors hover:bg-white/15 lg:hidden"
          >
            <Menu
              className={`h-5 w-5 transition-all duration-200 ${
                mobileMenuOpen
                  ? 'scale-75 rotate-90 opacity-0'
                  : 'scale-100 rotate-0 opacity-100'
              }`}
              aria-hidden="true"
            />
            <X
              className={`absolute h-5 w-5 transition-all duration-200 ${
                mobileMenuOpen
                  ? 'scale-100 rotate-0 opacity-100'
                  : 'scale-75 -rotate-90 opacity-0'
              }`}
              aria-hidden="true"
            />
          </button>
        </div>
      </header>

      {/* Visibility-toggled mobile overlay (never unmounted) */}
      <div
        aria-hidden={!mobileMenuOpen}
        className={`fixed inset-0 z-30 flex flex-col justify-between bg-[#080A19]/96 px-6 pt-28 pb-10 backdrop-blur-[24px] transition-all duration-300 lg:hidden ${
          mobileMenuOpen
            ? 'pointer-events-auto visible opacity-100'
            : 'pointer-events-none invisible opacity-0'
        }`}
      >
        <nav aria-label="Mobile navigation" className="flex flex-col gap-2">
          {navItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => handleNavRoute(item.to)}
              className="flex items-center justify-between border-b border-white/10 py-4 text-left text-[24px] font-normal tracking-[-0.02em] text-white"
            >
              <span>{item.label}</span>
              {item.hasDropdown && (
                <ChevronDown className="h-5 w-5 opacity-60" aria-hidden="true" />
              )}
            </button>
          ))}
        </nav>

        <div className="flex flex-col gap-3">
          {session ? (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onSignOut();
              }}
              className="inline-flex h-[48px] w-full items-center justify-center rounded-full border border-white/25 bg-white/5 text-[15px] font-normal text-white"
            >
              Sign Out ({session.name.split(' ')[0]})
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLoginClick}
              className="inline-flex h-[48px] w-full items-center justify-center rounded-full border border-white/25 bg-white/5 text-[15px] font-normal text-white"
            >
              Responder Login
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenCommandCenter();
            }}
            className="inline-flex h-[48px] w-full items-center justify-center rounded-full bg-[#E9E9E9] text-[15px] font-medium text-[#0A0707]"
          >
            Open Command Center
          </button>
        </div>
      </div>
    </>
  );
}
