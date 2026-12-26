import React from 'react';
import { ModeFilterTab } from './Header';

interface SimulationToolbarProps {
  activeMode: ModeFilterTab;
  replaceExisting: boolean;
  onReplaceExistingChange: (v: boolean) => void;
  onSimulateDisaster: () => void;
  onSimulateWorldCup: () => void;
  onClearAll: () => void;
  onRefresh: () => void;
  onResetView: () => void;
  lastActionMessage: string;
}

export const SimulationToolbar: React.FC<SimulationToolbarProps> = ({
  activeMode,
  replaceExisting,
  onReplaceExistingChange,
  onSimulateDisaster,
  onSimulateWorldCup,
  onClearAll,
  onRefresh,
  onResetView,
  lastActionMessage,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1D2B40] bg-[#070E1B] px-4 py-2 lg:h-[60px] lg:flex-nowrap">
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2 text-[10px]">
          <span className="font-mono font-semibold tracking-wider text-[#8292A8]">
            DEMO CONTROLS
          </span>
          <span className="rounded border border-[#1D2B40] bg-[#111D30] px-1.5 py-0.5 font-mono text-[9px] text-[#E8EEF7]">
            {activeMode === 'all' ? 'All Modes' : activeMode.replace('_', ' ')}
          </span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#8292A8] hover:text-[#E8EEF7]">
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(e) => onReplaceExistingChange(e.target.checked)}
              className="h-3 w-3 rounded border-[#1D2B40] bg-[#050B16] accent-[#16C7F4]"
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
            onClick={onClearAll}
            className="rounded border border-[#FF4545]/45 bg-[#FF4545]/12 px-2.5 py-1 text-[11px] font-medium text-[#FF8080] transition-colors hover:bg-[#FF4545]/22"
          >
            Clear all incidents
          </button>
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
            className="rounded border border-[#1D2B40] bg-[#111D30] px-2.5 py-1 text-[11px] font-medium text-[#8292A8] transition-colors hover:text-[#E8EEF7]"
          >
            Reset view / clear selection
          </button>
        </div>
      </div>

      <p className="hidden max-w-md truncate text-right font-mono text-[10px] text-[#8292A8] xl:block">
        {lastActionMessage}
      </p>
    </div>
  );
};
