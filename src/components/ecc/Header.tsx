import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { EccMode, EccPersona } from '../../ecc/types';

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
}) => {
  const [navMenuOpen, setNavMenuOpen] = useState(false);

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[#1D2B40] bg-[#050B16] px-4 py-2.5 lg:h-[78px] lg:flex-nowrap lg:py-0">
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
            <span className="hidden rounded-full border border-[#1D2B40] bg-[#111D30] px-2 py-0.5 font-mono text-[9px] font-medium text-[#8292A8] sm:inline-block">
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
            className="h-[28px] rounded border border-[#1D2B40] bg-[#0B1423] px-2 text-[11px] font-medium text-[#E8EEF7] focus:border-[#16C7F4] focus:outline-none"
          >
            <option value="Developer">Developer</option>
            <option value="Administrator">Administrator</option>
            <option value="Responder">Responder</option>
          </select>
        </div>

        <div
          role="tablist"
          aria-label="Command mode filter"
          className="flex items-center gap-0.5 rounded-full border border-[#1D2B40] bg-[#0B1423] p-0.5"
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
          <div className="min-w-[66px] rounded-md border border-[#1D2B40] bg-[#0B1423] px-2.5 py-1 text-center">
            <p className="font-mono text-sm font-semibold leading-none tabular-nums text-[#E8EEF7]">
              {String(activeCalls).padStart(2, '0')}
            </p>
            <p className="mt-1 font-mono text-[8px] text-[#8292A8]">ACTIVE CALLS</p>
          </div>
          <div className="min-w-[58px] rounded-md border border-[#1D2B40] bg-[#0B1423] px-2.5 py-1 text-center">
            <p className="font-mono text-sm font-semibold leading-none tabular-nums text-[#FF4545]">
              {String(criticalCount).padStart(2, '0')}
            </p>
            <p className="mt-1 font-mono text-[8px] text-[#8292A8]">CRITICAL</p>
          </div>
          <div className="min-w-[68px] rounded-md border border-[#1D2B40] bg-[#0B1423] px-2.5 py-1 text-center xl:hidden">
            <p className="font-mono text-sm font-semibold leading-none tabular-nums text-[#E8EEF7]">
              {operatorLoadPct}%
            </p>
            <p className="mt-1 font-mono text-[8px] text-[#8292A8]">OP LOAD</p>
          </div>
        </div>

        <div className="hidden w-[184px] rounded-md border border-[#1D2B40] bg-[#0B1423] px-3 py-1.5 xl:block">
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

        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex h-[32px] items-center gap-1.5 rounded-md border border-[#1D2B40] bg-[#111D30] px-2.5 text-[11px] font-medium text-[#E8EEF7] transition-colors hover:bg-[#192841]"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          <span className="hidden sm:inline">Refresh</span>
        </button>

        <span className="hidden items-center rounded-full border border-[#20D6A0]/40 bg-[#20D6A0]/10 px-2.5 py-1 font-mono text-[9px] font-semibold text-[#20D6A0] sm:inline-flex">
          DEMO REALTIME
        </span>

        {/* Compact Navigation Menu to preserve access to existing pages */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setNavMenuOpen((v) => !v)}
            className="inline-flex h-[32px] items-center gap-1 rounded-md border border-[#1D2B40] bg-[#0B1423] px-2.5 text-[11px] font-medium text-[#8292A8] hover:text-[#E8EEF7]"
          >
            <span>Pages</span>
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          </button>
          {navMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-44 rounded-lg border border-[#1D2B40] bg-[#0B1423] p-1 shadow-2xl">
              {[
                { label: 'Hero Overview', to: '/' },
                { label: 'Report SOS', to: '/report-sos' },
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
    </header>
  );
};
