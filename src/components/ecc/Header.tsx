import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, ChevronDown, Home, LogIn, LogOut, Phone, RefreshCw } from 'lucide-react';
import { PRIMARY_RESCUE_CONTACT } from '../../config/env';
import { EccMode, EccPersona } from '../../ecc/types';
import { fetchSosAlertsSummary, SOS_ALERTS_UPDATED_EVENT } from '../../services/sosNotificationsClient';
import {
  AUTH_CHANGED_EVENT,
  AuthSession,
  loadAuthSession,
  restoreDemoSessionFromServer,
  signOutAuth,
} from '../../lib/auth';
import { LoginModal } from '../LoginModal';

export type ModeFilterTab = 'all' | EccMode;

interface HeaderProps {
  persona: EccPersona;
  onPersonaChange: (p: EccPersona) => void;
  activeMode: ModeFilterTab;
  onModeChange: (m: ModeFilterTab) => void;
  activeCalls: number;
  criticalCount: number;
  operatorLoadPct: number;
  humanActive: number;
  operatorsRequired: number;
  assignedCount: number;
  onRefresh: () => void;
  supabaseConnected?: boolean;
  autoRefreshEnabled?: boolean;
}

const MODE_TABS: Array<{ key: ModeFilterTab; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'normal', label: 'Normal' },
  { key: 'disaster', label: 'Disaster' },
  { key: 'world_cup', label: 'World Cup' },
];

export const Header: React.FC<HeaderProps> = ({
  persona,
  onPersonaChange,
  activeMode,
  onModeChange,
  activeCalls,
  criticalCount,
  operatorLoadPct,
  humanActive,
  operatorsRequired,
  assignedCount,
  onRefresh,
  supabaseConnected = false,
  autoRefreshEnabled = true,
}) => {
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(() => loadAuthSession());
  const [unreadSosCount, setUnreadSosCount] = useState(0);

  useEffect(() => {
    let active = true;
    const syncLocal = () => {
      if (active) setSession(loadAuthSession());
    };
    const syncUnread = async () => {
      try {
        const res = await fetchSosAlertsSummary();
        if (active) setUnreadSosCount(res.unreadCount);
      } catch {
        // Keep last badge count if request fails
      }
    };
    window.addEventListener(AUTH_CHANGED_EVENT, syncLocal);
    window.addEventListener(SOS_ALERTS_UPDATED_EVENT, syncUnread);
    void syncUnread();
    const timer = window.setInterval(() => void syncUnread(), 20000);
    if (!loadAuthSession()) {
      void restoreDemoSessionFromServer().then((restored) => {
        if (active && restored) setSession(restored);
      });
    }
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener(AUTH_CHANGED_EVENT, syncLocal);
      window.removeEventListener(SOS_ALERTS_UPDATED_EVENT, syncUnread);
    };
  }, []);

  const handleSignOut = () => {
    void signOutAuth().then(() => {
      setSession(null);
    });
  };

  const handleLoginSuccess = (nextSession: AuthSession) => {
    setSession(nextSession);
    setLoginOpen(false);
  };

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[#1e293b] bg-[#080c12] px-4 py-2.5 lg:h-[78px] lg:flex-nowrap lg:py-0">
      {/* LEFT: Brand + Heading + Mode Indicator */}
      <div className="flex shrink-0 items-center gap-3">
        <div>
          <p className="font-mono text-[9px] font-medium tracking-[0.22em] text-[#8292A8]">
            CHRONO RESCUE
          </p>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-base font-semibold leading-tight text-[#E8EEF7] lg:text-[18px]">
              Emergency Command Center
            </h1>
            <span className="hidden rounded-full border border-[#1e293b] bg-[#111D30] px-2 py-0.5 font-mono text-[9px] font-medium text-[#8292A8] sm:inline-block">
              {activeMode === 'all'
                ? 'ALL MODES'
                : activeMode === 'world_cup'
                ? 'WORLD CUP'
                : activeMode.toUpperCase()}
            </span>
          </div>
        </div>
      </div>

      {/* CENTER: Persona Dropdown + Mode Tabs */}
      <div className="flex flex-wrap items-center gap-2.5 lg:flex-nowrap">
        <div className="hidden flex-col sm:flex">
          <span className="font-mono text-[8px] tracking-wider text-[#8292A8]">PERSONA</span>
          <select
            aria-label="Select persona"
            value={persona}
            onChange={(e) => onPersonaChange(e.target.value as EccPersona)}
            className="h-[28px] rounded border border-[#1e293b] bg-[#0f1722] px-2 text-[11px] font-medium text-[#E8EEF7] focus:border-[#16C7F4] focus:outline-none"
          >
            <option value="Developer">Developer</option>
            <option value="Administrator">Administrator</option>
            <option value="Responder">Responder</option>
          </select>
        </div>

        <div
          role="tablist"
          aria-label="Command mode filter"
          className="flex items-center gap-0.5 rounded-full border border-[#1e293b] bg-[#0f1722] p-0.5"
        >
          {MODE_TABS.map((tab) => {
            const isActive = activeMode === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onModeChange(tab.key)}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                  isActive
                    ? 'bg-[#16C7F4] font-semibold text-[#050B16]'
                    : 'text-[#8292A8] hover:text-[#E8EEF7]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* RIGHT: Compact Counters + Operator Load + Refresh + Demo Realtime + Pages Menu */}
      <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
        <div className="flex items-center gap-1.5">
          <div className="min-w-[66px] rounded-md border border-[#1e293b] bg-[#0f1722] px-2.5 py-1 text-center">
            <p className="font-mono text-sm font-semibold leading-none tabular-nums text-[#E8EEF7]">
              {String(activeCalls).padStart(2, '0')}
            </p>
            <p className="mt-1 font-mono text-[8px] text-[#8292A8]">ACTIVE CALLS</p>
          </div>
          <div className="min-w-[58px] rounded-md border border-[#1e293b] bg-[#0f1722] px-2.5 py-1 text-center">
            <p className="font-mono text-sm font-semibold leading-none tabular-nums text-[#FF4545]">
              {String(criticalCount).padStart(2, '0')}
            </p>
            <p className="mt-1 font-mono text-[8px] text-[#8292A8]">CRITICAL</p>
          </div>
          <div className="min-w-[68px] rounded-md border border-[#1e293b] bg-[#0f1722] px-2.5 py-1 text-center xl:hidden">
            <p className="font-mono text-sm font-semibold leading-none tabular-nums text-[#E8EEF7]">
              {operatorLoadPct}%
            </p>
            <p className="mt-1 font-mono text-[8px] text-[#8292A8]">OP LOAD</p>
          </div>
        </div>

        <div className="hidden w-[184px] rounded-md border border-[#1e293b] bg-[#0f1722] px-3 py-1.5 xl:block">
          <div className="flex items-center justify-between font-mono text-[9px]">
            <span className="text-[#8292A8]">OPERATOR LOAD</span>
            <span className="font-semibold tabular-nums text-[#E8EEF7]">{operatorLoadPct}%</span>
          </div>
          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[#1D2B40]">
            <div
              className="h-full rounded-full bg-[#20D6A0] transition-all duration-300"
              style={{ width: `${Math.min(100, operatorLoadPct)}%` }}
            />
          </div>
          <p className="mt-1 truncate font-mono text-[8px] tabular-nums text-[#8292A8]">
            {humanActive} active / {operatorsRequired} req / {assignedCount} assigned
          </p>
        </div>

        <Link
          to="/sos-inbox"
          title="Open Admin SOS Inbox & WhatsApp / SMS Settings"
          className="relative inline-flex h-[32px] items-center gap-1.5 rounded-md border border-[#1e293b] bg-[#0f1722] px-2.5 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-[#16C7F4]/60 hover:text-white"
        >
          <Bell className={`h-3 w-3 ${unreadSosCount > 0 ? 'text-red-400' : 'text-[#16C7F4]'}`} aria-hidden="true" />
          <span className="hidden sm:inline">Inbox</span>
          {unreadSosCount > 0 && (
            <span className="rounded-full bg-red-500 px-1.5 py-0.5 font-mono text-[9px] font-bold leading-none text-white">
              {unreadSosCount}
            </span>
          )}
        </Link>

        <Link
          to="/"
          title="Return to Chrono Rescue Overview"
          className="inline-flex h-[32px] items-center gap-1.5 rounded-md border border-[#1e293b] bg-[#0f1722] px-2.5 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-white"
        >
          <Home className="h-3 w-3 text-[#16C7F4]" aria-hidden="true" />
          <span className="hidden sm:inline">Overview</span>
        </Link>

        {session ? (
          <button
            type="button"
            onClick={handleSignOut}
            title={`Signed in as ${session.name} (${session.mode === 'supabase' ? 'Supabase' : 'Demo'}) — click to sign out`}
            className="inline-flex h-[32px] items-center gap-1.5 rounded-md border border-[#1e293b] bg-[#0f1722] px-2.5 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-[#FF4545]/50 hover:text-[#FF8080]"
          >
            <span
              className={`hidden rounded px-1 py-0.5 font-mono text-[8px] font-semibold sm:inline-block ${
                session.mode === 'supabase'
                  ? 'bg-[#20D6A0]/15 text-[#20D6A0]'
                  : 'bg-sky-500/15 text-sky-300'
              }`}
            >
              {session.mode === 'supabase' ? 'AUTH' : 'DEMO'}
            </span>
            <LogOut className="h-3 w-3" aria-hidden="true" />
            <span className="hidden md:inline">Sign Out</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setLoginOpen(true)}
            title="Sign in with Demo Operator, Google, Email, or Phone OTP"
            className="inline-flex h-[32px] items-center gap-1.5 rounded-md border border-[#16C7F4]/35 bg-[#0f1722] px-2.5 text-[11px] font-medium text-[#58DAF9] transition-colors hover:border-[#16C7F4] hover:bg-[#111D30]"
          >
            <LogIn className="h-3 w-3" aria-hidden="true" />
            <span className="hidden sm:inline">Sign In</span>
          </button>
        )}

        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex h-[32px] items-center gap-1.5 rounded-md border border-[#1e293b] bg-[#111D30] px-2.5 text-[11px] font-medium text-[#E8EEF7] transition-colors hover:bg-[#192841]"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          <span className="hidden sm:inline">Refresh</span>
        </button>

        {PRIMARY_RESCUE_CONTACT.telHref && (
          <a
            href={PRIMARY_RESCUE_CONTACT.telHref}
            title={`Call Primary Rescue Contact: ${PRIMARY_RESCUE_CONTACT.name} (${PRIMARY_RESCUE_CONTACT.displayPhone})`}
            className="hidden h-[32px] items-center gap-1.5 rounded-md border border-[#16C7F4]/35 bg-[#0f1722] px-2.5 text-[11px] font-medium text-[#E8EEF7] transition-colors hover:border-[#16C7F4] hover:bg-[#111D30] 2xl:inline-flex"
          >
            <Phone className="h-3 w-3 text-[#20D6A0]" aria-hidden="true" />
            <span className="truncate">{PRIMARY_RESCUE_CONTACT.name}</span>
            <span className="font-mono text-[10px] text-[#58DAF9]">
              {PRIMARY_RESCUE_CONTACT.displayPhone}
            </span>
          </a>
        )}

        <span
          className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[9px] font-semibold sm:inline-flex ${
            autoRefreshEnabled
              ? 'border-[#20D6A0]/40 bg-[#20D6A0]/10 text-[#20D6A0]'
              : 'border-[#5C6E87]/40 bg-[#111D30] text-[#8292A8]'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              autoRefreshEnabled ? 'animate-pulse bg-[#20D6A0]' : 'bg-[#64748B]'
            }`}
          />
          {supabaseConnected
            ? autoRefreshEnabled
              ? 'SUPABASE LIVE'
              : 'SUPABASE PAUSED'
            : autoRefreshEnabled
            ? 'LIVE TAB SYNC'
            : 'SYNC PAUSED'}
        </span>

        {/* Compact Navigation Menu to preserve access to existing pages */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setNavMenuOpen((v) => !v)}
            className="inline-flex h-[32px] items-center gap-1 rounded-md border border-[#1e293b] bg-[#0f1722] px-2.5 text-[11px] font-medium text-[#8292A8] hover:text-[#E8EEF7]"
          >
            <span>Pages</span>
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          </button>
          {navMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-44 rounded-lg border border-[#1e293b] bg-[#0f1722] p-1 shadow-2xl">
              {[
                { label: 'Rescue Overview', to: '/' },
                { label: 'Report SOS', to: '/report-sos' },
                { label: unreadSosCount > 0 ? `SOS Inbox (${unreadSosCount})` : 'SOS Inbox', to: '/sos-inbox' },
                { label: 'Incidents Table', to: '/incidents' },
                { label: 'Relief Resources', to: '/resources' },
                { label: 'AI Intelligence', to: '/ai-intelligence' },
                { label: 'Settings', to: '/settings' },
              ].map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setNavMenuOpen(false)}
                  className="block rounded px-2.5 py-1.5 text-xs text-[#E8EEF7] hover:bg-[#111D30]"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
      <LoginModal
        isOpen={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={handleLoginSuccess}
      />
    </header>
  );
};
