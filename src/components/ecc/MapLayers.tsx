import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Layers } from 'lucide-react';
import { EccMapLayersState } from '../../ecc/types';

interface MapLayersProps {
  layers: EccMapLayersState;
  onToggle: (key: keyof EccMapLayersState) => void;
}

interface ToggleRowProps {
  label: string;
  checked: boolean;
  onChange: () => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, checked, onChange }) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className="flex w-full items-center justify-between gap-2 rounded-md border border-[#1e293b] bg-[#0f1722]/95 px-2.5 py-1.5 text-left transition-colors hover:border-[#2C405E]"
    >
      <span className="truncate text-[11px] font-medium text-[#E8EEF7]">{label}</span>
      <span className="flex shrink-0 items-center gap-1.5">
        <span
          className={`font-mono text-[9px] font-semibold tracking-wider ${
            checked ? 'text-[#20D6A0]' : 'text-[#5C6E87]'
          }`}
        >
          {checked ? 'ON' : 'OFF'}
        </span>
        <span
          className={`relative inline-flex h-[16px] w-[30px] shrink-0 items-center rounded-full border transition-colors ${
            checked
              ? 'border-[#20D6A0]/60 bg-[#20D6A0]/25'
              : 'border-[#2A3B55] bg-[#111D30]'
          }`}
        >
          <span
            className={`absolute left-[2px] h-[10px] w-[10px] rounded-full transition-transform duration-150 ${
              checked ? 'translate-x-[14px] bg-[#20D6A0]' : 'translate-x-0 bg-[#64748B]'
            }`}
          />
        </span>
      </span>
    </button>
  );
};

export const MapLayers: React.FC<MapLayersProps> = ({ layers, onToggle }) => {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="pointer-events-auto w-[212px] overflow-hidden rounded-lg border border-[#1e293b] bg-[#080c12]/92 shadow-2xl backdrop-blur-md">
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        className="flex w-full items-center justify-between border-b border-[#1e293b] bg-[#0f1722]/95 px-3 py-2 text-left"
      >
        <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.14em] text-[#E8EEF7]">
          <Layers className="h-3.5 w-3.5 text-[#16C7F4]" aria-hidden="true" />
          LAYERS
        </span>
        <span className="flex items-center gap-1.5">
          <span className="font-mono text-[8px] tracking-wider text-[#8292A8]">ECC MAP</span>
          {collapsed ? (
            <ChevronDown className="h-3.5 w-3.5 text-[#8292A8]" aria-hidden="true" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5 text-[#8292A8]" aria-hidden="true" />
          )}
        </span>
      </button>

      {!collapsed && (
        <div className="max-h-[calc(100vh-290px)] space-y-2.5 overflow-y-auto p-2.5">
          <section className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <span className="font-mono text-[9px] font-semibold tracking-wider text-[#16C7F4]">
                CORE
              </span>
              <span className="truncate font-mono text-[8px] text-[#5C6E87]">
                Live demo pins
              </span>
            </div>
            <ToggleRow
              label="Incidents"
              checked={layers.incidents}
              onChange={() => onToggle('incidents')}
            />
            <ToggleRow
              label="Responders"
              checked={layers.responders}
              onChange={() => onToggle('responders')}
            />
            <ToggleRow
              label="Clusters"
              checked={layers.clusters}
              onChange={() => onToggle('clusters')}
            />
          </section>

          <section className="space-y-1.5 border-t border-[#1e293b] pt-2">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <span className="font-mono text-[9px] font-semibold tracking-wider text-[#FF9B42]">
                DISASTER
              </span>
              <span className="truncate font-mono text-[8px] text-[#5C6E87]">
                Impact & detours
              </span>
            </div>
            <ToggleRow
              label="Heatmap"
              checked={layers.heatmap}
              onChange={() => onToggle('heatmap')}
            />
            <ToggleRow
              label="Disaster Zones"
              checked={layers.disasterZones}
              onChange={() => onToggle('disasterZones')}
            />
            <ToggleRow
              label="Blocked Roads"
              checked={layers.blockedRoads}
              onChange={() => onToggle('blockedRoads')}
            />
          </section>

          <section className="space-y-1.5 border-t border-[#1e293b] pt-2">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <span className="font-mono text-[9px] font-semibold tracking-wider text-[#C084FC]">
                WORLD CUP
              </span>
              <span className="truncate font-mono text-[8px] text-[#5C6E87]">
                Medical & fan sites
              </span>
            </div>
            <ToggleRow
              label="Event Layers"
              checked={layers.eventLayers}
              onChange={() => onToggle('eventLayers')}
            />
          </section>

          <section className="space-y-1.5 border-t border-[#1e293b] pt-2">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <span className="font-mono text-[9px] font-semibold tracking-wider text-[#20D6A0]">
                DISPATCH
              </span>
              <span className="truncate font-mono text-[8px] text-[#5C6E87]">
                Corridors & ETA
              </span>
            </div>
            <ToggleRow
              label="Route Lines"
              checked={layers.routeLines}
              onChange={() => onToggle('routeLines')}
            />
          </section>

          <section className="space-y-1.5 border-t border-[#1e293b] pt-2">
            <div className="flex items-baseline justify-between gap-2 px-0.5">
              <span className="font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
                BASEMAP
              </span>
              <span className="truncate font-mono text-[8px] text-[#5C6E87]">
                {layers.darkBasemap ? 'Dark Matter' : 'Light (CARTO/OSM)'}
              </span>
            </div>
            <ToggleRow
              label={layers.darkBasemap ? 'Dark Map' : 'Light Map'}
              checked={layers.darkBasemap}
              onChange={() => onToggle('darkBasemap')}
            />
          </section>
        </div>
      )}
    </div>
  );
};
