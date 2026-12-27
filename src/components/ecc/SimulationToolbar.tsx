import React, { useEffect, useState } from 'react';
import { CalendarClock, Navigation, Pause, Play, RefreshCw, RotateCcw, X } from 'lucide-react';
import {
  DATE_FORMAT_OPTIONS,
  DATE_STYLE_OPTIONS,
  DEFAULT_DATE_DISPLAY,
  DateDisplayConfig,
} from '../../ecc/dateDisplay';
import { ModeFilterTab } from './Header';

interface SimulationToolbarProps {
  activeMode: ModeFilterTab;
  replaceExisting: boolean;
  onReplaceExistingChange: (v: boolean) => void;
  simulatingMovement: boolean;
  onToggleSimMovement: () => void;
  autoRefreshEnabled: boolean;
  onToggleAutoRefresh: () => void;
  onSimulateDisaster: () => void;
  onSimulateWorldCup: () => void;
  onClearAll: () => void;
  onRefresh: () => void;
  onResetView: () => void;
  lastActionMessage: string;
  dateDisplay: DateDisplayConfig;
  onDateDisplayChange: (next: DateDisplayConfig) => void;
}

export const SimulationToolbar: React.FC<SimulationToolbarProps> = ({
  activeMode,
  replaceExisting,
  onReplaceExistingChange,
  simulatingMovement,
  onToggleSimMovement,
  autoRefreshEnabled,
  onToggleAutoRefresh,
  onSimulateDisaster,
  onSimulateWorldCup,
  onClearAll,
  onRefresh,
  onResetView,
  lastActionMessage,
  dateDisplay,
  onDateDisplayChange,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const [datePopoverOpen, setDatePopoverOpen] = useState(false);

  useEffect(() => {
    if (!confirmClear) return;
    const t = window.setTimeout(() => setConfirmClear(false), 5000);
    return () => window.clearTimeout(t);
  }, [confirmClear]);

  const activeFormatMeta =
    DATE_FORMAT_OPTIONS.find((opt) => opt.key === dateDisplay.format) ?? DATE_FORMAT_OPTIONS[0];
  const hasOverride = dateDisplay.overrideLabel.trim().length > 0;

  return (
    <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-b border-[#1e293b] bg-[#0a1018] px-4 py-2 lg:h-[62px] lg:flex-nowrap">
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2 text-[10px]">
          <span className="font-mono font-semibold tracking-wider text-[#8292A8]">
            DEMO CONTROLS
          </span>
          <span className="rounded border border-[#1e293b] bg-[#0f1722] px-1.5 py-0.5 font-mono text-[9px] text-[#E8EEF7]">
            {activeMode === 'all' ? 'All Modes' : activeMode.replace('_', ' ')}
          </span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#8292A8] hover:text-[#E8EEF7]">
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(e) => onReplaceExistingChange(e.target.checked)}
              className="h-3 w-3 rounded border-[#1e293b] bg-[#080c12] accent-[#16C7F4]"
            />
            <span>Replace existing first</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onSimulateDisaster}
            className="rounded border border-[#16C7F4]/35 bg-[#111D30] px-2.5 py-1 text-[11px] font-medium text-[#E8EEF7] transition-colors hover:border-[#16C7F4] hover:bg-[#16C7F4]/15"
          >
            Disaster simulation
          </button>
          <button
            type="button"
            onClick={onSimulateWorldCup}
            className="rounded border border-[#C084FC]/35 bg-[#111D30] px-2.5 py-1 text-[11px] font-medium text-[#E8EEF7] transition-colors hover:border-[#C084FC] hover:bg-[#C084FC]/15"
          >
            World Cup simulation
          </button>

          <button
            type="button"
            onClick={onToggleSimMovement}
            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              simulatingMovement
                ? 'border-[#20D6A0] bg-[#20D6A0]/20 text-[#20D6A0]'
                : 'border-[#20D6A0]/35 bg-[#111D30] text-[#CBD5E1] hover:border-[#20D6A0] hover:text-[#20D6A0]'
            }`}
          >
            {simulatingMovement ? (
              <>
                <Pause className="h-3 w-3" aria-hidden="true" />
                <span>Pause Units</span>
              </>
            ) : (
              <>
                <Play className="h-3 w-3" aria-hidden="true" />
                <span>Move Units</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleAutoRefresh}
            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              autoRefreshEnabled
                ? 'border-[#16C7F4]/50 bg-[#16C7F4]/15 text-[#58DAF9]'
                : 'border-[#1D2B40] bg-[#111D30] text-[#8292A8] hover:text-[#E8EEF7]'
            }`}
            title="Toggle automatic cross-tab / Supabase queue refresh"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>{autoRefreshEnabled ? 'Auto-Sync ON' : 'Auto-Sync OFF'}</span>
          </button>

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="rounded border border-[#FF4545]/45 bg-[#FF4545]/12 px-2.5 py-1 text-[11px] font-medium text-[#FF8080] transition-colors hover:bg-[#FF4545]/22"
            >
              Clear all incidents
            </button>
          ) : (
            <span className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onClearAll();
                  setConfirmClear(false);
                }}
                className="rounded border border-[#FF4545] bg-[#FF4545]/30 px-2.5 py-1 text-[11px] font-semibold text-[#FFE4E4] hover:bg-[#FF4545]/45"
              >
                Confirm Clear?
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded border border-[#1D2B40] bg-[#111D30] px-2 py-1 text-[11px] text-[#CBD5E1] hover:bg-[#192841]"
              >
                Cancel
              </button>
            </span>
          )}

          <button
            type="button"
            onClick={onRefresh}
            className="rounded border border-[#16C7F4]/35 bg-[#16C7F4]/12 px-2.5 py-1 text-[11px] font-medium text-[#58DAF9] transition-colors hover:bg-[#16C7F4]/22"
          >
            Refresh incidents
          </button>
          <button
            type="button"
            onClick={onResetView}
            className="inline-flex items-center gap-1 rounded border border-[#1e293b] bg-[#0f1722] px-2.5 py-1 text-[11px] font-medium text-[#8292A8] transition-colors hover:text-[#E8EEF7]"
          >
            <Navigation className="h-3 w-3" aria-hidden="true" />
            <span>Reset view / clear selection</span>
          </button>
        </div>
      </div>

      {/* RIGHT: Date Display Style Control (presentation-only, never mutates data) + status text */}
      <div className="relative flex shrink-0 items-center gap-3">
        <p className="hidden max-w-xs truncate text-right font-mono text-[10px] text-[#8292A8] xl:block">
          {lastActionMessage}
        </p>

        <button
          type="button"
          onClick={() => setDatePopoverOpen((v) => !v)}
          aria-expanded={datePopoverOpen}
          title="Change date/time display format or style (does not modify underlying data)"
          className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-[10px] font-medium transition-colors ${
            datePopoverOpen || hasOverride || dateDisplay.style !== 'mono' || dateDisplay.format !== 'short'
              ? 'border-[#16C7F4]/60 bg-[#16C7F4]/15 text-[#58DAF9]'
              : 'border-[#1e293b] bg-[#0f1722] text-[#CBD5E1] hover:border-[#334155] hover:text-white'
          }`}
        >
          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Date Style</span>
          <span className="rounded bg-[#080c12] px-1 py-0.5 text-[8px] text-[#94A3B8]">
            {hasOverride ? 'OVR' : activeFormatMeta.shortLabel}
          </span>
        </button>

        {datePopoverOpen && (
          <div className="absolute top-full right-0 z-[1000] mt-2 w-[300px] rounded-lg border border-[#1e293b] bg-[#0f1722] p-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#1e293b] pb-2">
              <div>
                <p className="font-mono text-[10px] font-semibold tracking-wider text-[#E8EEF7]">
                  DATE / TIME DISPLAY
                </p>
                <p className="text-[10px] text-[#8292A8]">
                  Render-only — underlying timestamps stay frozen.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDatePopoverOpen(false)}
                aria-label="Close date display settings"
                className="rounded p-1 text-[#8292A8] hover:bg-[#1e293b] hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-2.5 space-y-3">
              {/* Format */}
              <div>
                <span className="mb-1 block font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
                  FORMAT
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {DATE_FORMAT_OPTIONS.map((opt) => {
                    const active = dateDisplay.format === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => onDateDisplayChange({ ...dateDisplay, format: opt.key })}
                        className={`rounded border px-2 py-1 text-left text-[10px] font-medium transition-colors ${
                          active
                            ? 'border-[#16C7F4] bg-[#16C7F4]/15 text-[#E8EEF7]'
                            : 'border-[#1e293b] bg-[#080c12] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Visual Style */}
              <div>
                <span className="mb-1 block font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
                  STYLE
                </span>
                <div className="flex flex-wrap gap-1">
                  {DATE_STYLE_OPTIONS.map((opt) => {
                    const active = dateDisplay.style === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => onDateDisplayChange({ ...dateDisplay, style: opt.key })}
                        className={`rounded border px-2 py-1 font-mono text-[9px] font-medium transition-colors ${
                          active
                            ? 'border-[#16C7F4] bg-[#16C7F4]/15 text-[#58DAF9]'
                            : 'border-[#1e293b] bg-[#080c12] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Clock Icon Toggle */}
              <label className="flex cursor-pointer items-center justify-between rounded border border-[#1e293b] bg-[#080c12] px-2.5 py-1.5 text-[10px] text-[#CBD5E1]">
                <span>Show clock icon on cards</span>
                <input
                  type="checkbox"
                  checked={dateDisplay.showIcon}
                  onChange={(e) =>
                    onDateDisplayChange({ ...dateDisplay, showIcon: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded border-[#1e293b] bg-[#0f1722] accent-[#16C7F4]"
                />
              </label>

              {/* Render-only Display Override */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
                    DISPLAY OVERRIDE (OPTIONAL)
                  </span>
                  {hasOverride && (
                    <button
                      type="button"
                      onClick={() => onDateDisplayChange({ ...dateDisplay, overrideLabel: '' })}
                      className="font-mono text-[9px] text-[#58DAF9] hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={dateDisplay.overrideLabel}
                  onChange={(e) =>
                    onDateDisplayChange({ ...dateDisplay, overrideLabel: e.target.value })
                  }
                  placeholder="e.g. Dec 26 · Shift A"
                  className="h-7 w-full rounded border border-[#1e293b] bg-[#080c12] px-2 text-[11px] text-[#E8EEF7] placeholder:text-[#5C6E87] focus:border-[#16C7F4] focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => onDateDisplayChange(DEFAULT_DATE_DISPLAY)}
                className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded border border-[#1e293b] bg-[#080c12] text-[10px] font-medium text-[#CBD5E1] hover:bg-[#152032]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset Date Display</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
