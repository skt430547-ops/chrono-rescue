import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Brain,
  LayoutDashboard,
  Map,
  Menu,
  Package,
  Phone,
  Radio,
  Settings,
  ShieldAlert,
  X,
} from 'lucide-react';
import { PRIMARY_RESCUE_CONTACT } from '../config/env';
import { COORDINATOR_AVATAR_PATH } from '../data/demoData';
import { useRescueStore } from '../hooks/useRescueStore';
import { fetchSosAlertsSummary, SOS_ALERTS_UPDATED_EVENT } from '../services/sosNotificationsClient';

const NAV_ITEMS = [
  { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
  { label: 'Live Disaster Map', to: '/map', icon: Map },
  { label: 'Report SOS', to: '/report-sos', icon: Radio },
  { label: 'SOS Inbox', to: '/sos-inbox', icon: Bell },
  { label: 'Incidents', to: '/incidents', icon: AlertTriangle },
  { label: 'Resources', to: '/resources', icon: Package },
  { label: 'AI Intelligence', to: '/ai-intelligence', icon: Brain },
  { label: 'Settings', to: '/settings', icon: Settings },
];

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Admin Dashboard',
  '/map': 'Live Disaster Map',
  '/report-sos': 'Report SOS',
  '/sos-inbox': 'Admin SOS Inbox',
  '/incidents': 'Incident Management',
  '/resources': 'Relief Resources',
  '/ai-intelligence': 'AI Intelligence',
  '/settings': 'Settings',
};

export const AppLayout: React.FC = () => {
  const { settings, incidents } = useRescueStore();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [unreadSosCount, setUnreadSosCount] = useState(0);

  useEffect(() => {
    let active = true;
    const syncUnread = async () => {
      try {
        const res = await fetchSosAlertsSummary();
        if (active) setUnreadSosCount(res.unreadCount);
      } catch {
        // Silently keep previous badge value when offline
      }
    };
    void syncUnread();
    const timer = window.setInterval(() => void syncUnread(), 20000);
    const onUpdated = () => void syncUnread();
    window.addEventListener(SOS_ALERTS_UPDATED_EVENT, onUpdated);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener(SOS_ALERTS_UPDATED_EVENT, onUpdated);
    };
  }, []);

  const pageTitle = ROUTE_TITLES[location.pathname] ?? 'Command Center';
  const activeCount = incidents.filter((i) => i.status !== 'resolved').length;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#070E1B]">
      <div className="flex h-16 items-center justify-between border-b border-[#1D2B40] px-5">
        <Link
          to="/"
          onClick={() => setSidebarOpen(false)}
          className="inline-flex items-center gap-2.5 whitespace-nowrap font-display text-sm font-bold tracking-tight text-[#E8EEF7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16C7F4]"
        >
          <ShieldAlert className="h-5 w-5 shrink-0 text-[#16C7F4]" aria-hidden="true" />
          <span>CHRONO RESCUE</span>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#8292A8] hover:bg-[#111D30] hover:text-[#E8EEF7] lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Workspace navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map(({ label, to, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex min-h-[40px] items-center justify-between rounded-md px-3 py-2 text-xs font-medium transition-colors duration-150 ${
                isActive
                  ? 'border border-[#16C7F4]/35 bg-[#111D30] text-[#E8EEF7]'
                  : 'border border-transparent text-[#8292A8] hover:bg-[#0B1423] hover:text-[#E8EEF7]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#16C7F4]' : 'text-[#8292A8]'}`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </span>
                {to === '/sos-inbox' && unreadSosCount > 0 && (
                  <span className="rounded-full bg-red-500 px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums text-white">
                    {unreadSosCount}
                  </span>
                )}
                {to === '/incidents' && activeCount > 0 && (
                  <span className="font-mono text-[10px] tabular-nums text-[#16C7F4]">
                    {activeCount}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-[#1D2B40] p-3">
        {PRIMARY_RESCUE_CONTACT.telHref && (
          <a
            href={PRIMARY_RESCUE_CONTACT.telHref}
            className="mb-3 flex items-center justify-between gap-2 rounded-md border border-[#20D6A0]/35 bg-[#081A1D] px-2.5 py-2 transition-colors hover:border-[#20D6A0]/65"
          >
            <div className="min-w-0">
              <p className="font-mono text-[8px] font-semibold tracking-wider text-[#20D6A0]">
                RESCUE HOTLINE
              </p>
              <p className="truncate text-xs font-semibold text-[#E8EEF7]">
                {PRIMARY_RESCUE_CONTACT.name}
              </p>
              <p className="font-mono text-[10px] text-[#58DAF9]">
                {PRIMARY_RESCUE_CONTACT.displayPhone}
              </p>
            </div>
            <Phone className="h-4 w-4 shrink-0 text-[#20D6A0]" aria-hidden="true" />
          </a>
        )}

        <div className="flex items-center gap-3 px-1">
          {!avatarFailed ? (
            <img
              src={COORDINATOR_AVATAR_PATH}
              alt={settings.coordinatorName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="h-9 w-9 shrink-0 rounded-md border border-[#1D2B40] object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#1D2B40] bg-[#111D30] font-mono text-xs font-semibold text-[#16C7F4]">
              {settings.coordinatorName
                .split(' ')
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-[#E8EEF7]">{settings.coordinatorName}</p>
            <p className="truncate text-[11px] text-[#8292A8]">{settings.coordinatorRole}</p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-[#050B16] text-[#E8EEF7]">
      {/* Desktop persistent sidebar */}
      <aside className="hidden w-[240px] shrink-0 border-r border-[#1D2B40] lg:sticky lg:top-0 lg:block lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile collapsible drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-[260px] max-w-[82vw] border-r border-[#1D2B40] shadow-2xl">
            {sidebarContent}
          </div>
          <button
            type="button"
            aria-label="Close navigation overlay"
            className="flex-1 bg-black/70 backdrop-blur-[2px]"
            onClick={() => setSidebarOpen(false)}
          />
        </div>
      )}

      {/* Main viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#1D2B40] bg-[#050B16]/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#1D2B40] bg-[#0B1423] text-[#E8EEF7] hover:bg-[#111D30] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-baseline gap-2.5 truncate">
              <h1 className="truncate font-display text-sm font-semibold text-[#E8EEF7] sm:text-base">
                {pageTitle}
              </h1>
              <span className="hidden font-mono text-[10px] text-[#8292A8] sm:inline">
                {settings.regionName}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <span className="hidden rounded-full border border-[#20D6A0]/40 bg-[#20D6A0]/10 px-2.5 py-0.5 font-mono text-[9px] font-semibold text-[#20D6A0] sm:inline-flex">
              DEMO REALTIME
            </span>
            <Link
              to="/report-sos"
              className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-md bg-[#16C7F4] px-3 py-1.5 text-xs font-semibold text-[#050B16] transition-colors hover:bg-[#58DAF9]"
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Report SOS</span>
            </Link>
          </div>
        </header>

        {settings.showDemoBanner && (
          <div className="border-b border-[#1D2B40] bg-[#070E1B] px-4 py-1.5 font-mono text-[10px] text-[#8292A8] sm:px-6 lg:px-8">
            <span className="font-semibold text-[#16C7F4]">DEMO DATA</span>
            <span className="mx-2 text-[#1D2B40]" aria-hidden="true">|</span>
            <span>
              Simulated emergency reports and supply counts persisted locally in your browser.
            </span>
          </div>
        )}

        <main
          className={
            location.pathname === '/map'
              ? 'flex w-full flex-1 flex-col p-0'
              : 'mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8'
          }
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
};
