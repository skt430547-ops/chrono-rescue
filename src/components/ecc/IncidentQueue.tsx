import React from 'react';
import { Search } from 'lucide-react';
import { DEFAULT_DATE_DISPLAY, DateDisplayConfig } from '../../ecc/dateDisplay';
import { EccIncident, EccOperator } from '../../ecc/types';
import { runDemoAiTriage } from '../../ecc/triageEngine';
import { ModeFilterTab } from './Header';
import { IncidentCard } from './IncidentCard';
import { STATUS_LABELS } from './StatusBadge';

interface IncidentQueueProps {
  incidents: EccIncident[];
  operators: EccOperator[];
  selectedId: string | null;
  dateDisplay?: DateDisplayConfig;
  onSelect: (id: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  modeFilter: ModeFilterTab;
  onModeFilterChange: (m: ModeFilterTab) => void;
  urgencyFilter: string;
  onUrgencyFilterChange: (u: string) => void;
  statusFilter: string;
  onStatusFilterChange: (s: string) => void;
  operatorFilter: string;
  onOperatorFilterChange: (o: string) => void;
}

export const IncidentQueue: React.FC<IncidentQueueProps> = ({
  incidents,
  operators,
  selectedId,
  dateDisplay = DEFAULT_DATE_DISPLAY,
  onSelect,
  searchQuery,
  onSearchChange,
  modeFilter,
  onModeFilterChange,
  urgencyFilter,
  onUrgencyFilterChange,
  statusFilter,
  onStatusFilterChange,
  operatorFilter,
  onOperatorFilterChange,
}) => {
  return (
    <aside className="flex h-full min-h-0 flex-col border-r border-[#1e293b] bg-[#080c12]">
      <div className="shrink-0 border-b border-[#1e293b] p-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-mono text-[10px] font-semibold tracking-wider text-[#8292A8]">
            INCIDENT QUEUE
          </h2>
          <span className="text-xs font-semibold text-[#E8EEF7]">
            <span className="font-mono tabular-nums">{incidents.length}</span>{' '}
            <span className="font-normal text-[#8292A8]">shown</span>
          </span>
        </div>

        <div className="relative mt-2">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8292A8]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search ID, title, area..."
            aria-label="Search incidents"
            className="h-[30px] w-full rounded border border-[#1e293b] bg-[#0f1722] pr-2 pl-8 text-[11px] text-[#E8EEF7] placeholder:text-[#5C6E87] focus:border-[#16C7F4] focus:outline-none"
          />
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <div>
            <span className="mb-0.5 block font-mono text-[8px] text-[#8292A8]">MODE</span>
            <select
              aria-label="Filter by mode"
              value={modeFilter}
              onChange={(e) => onModeFilterChange(e.target.value as ModeFilterTab)}
              className="h-[28px] w-full rounded border border-[#1e293b] bg-[#0f1722] px-1.5 text-[11px] text-[#E8EEF7] focus:border-[#16C7F4] focus:outline-none"
            >
              <option value="all">All modes</option>
              <option value="normal">Normal</option>
              <option value="disaster">Disaster</option>
              <option value="world_cup">World Cup</option>
            </select>
          </div>

          <div>
            <span className="mb-0.5 block font-mono text-[8px] text-[#8292A8]">URGENCY</span>
            <select
              aria-label="Filter by urgency"
              value={urgencyFilter}
              onChange={(e) => onUrgencyFilterChange(e.target.value)}
              className="h-[28px] w-full rounded border border-[#1e293b] bg-[#0f1722] px-1.5 text-[11px] text-[#E8EEF7] focus:border-[#16C7F4] focus:outline-none"
            >
              <option value="all">All urgency</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="normal">Normal</option>
            </select>
          </div>

          <div>
            <span className="mb-0.5 block font-mono text-[8px] text-[#8292A8]">STATUS</span>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value)}
              className="h-[28px] w-full rounded border border-[#1e293b] bg-[#0f1722] px-1.5 text-[11px] text-[#E8EEF7] focus:border-[#16C7F4] focus:outline-none"
            >
              <option value="all">All status</option>
              {(Object.keys(STATUS_LABELS) as Array<keyof typeof STATUS_LABELS>).map((key) => (
                <option key={key} value={key}>
                  {STATUS_LABELS[key]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="mb-0.5 block font-mono text-[8px] text-[#8292A8]">OPERATOR</span>
            <select
              aria-label="Filter by operator"
              value={operatorFilter}
              onChange={(e) => onOperatorFilterChange(e.target.value)}
              className="h-[28px] w-full rounded border border-[#1e293b] bg-[#0f1722] px-1.5 text-[11px] text-[#E8EEF7] focus:border-[#16C7F4] focus:outline-none"
            >
              <option value="all">All operators</option>
              <option value="unassigned">Unassigned</option>
              {operators.map((op) => (
                <option key={op.id} value={op.id}>
                  {op.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
        {incidents.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#1e293b] p-6 text-center text-xs text-[#8292A8]">
            No incidents match the current filters. Run a simulation or reset filters above.
          </div>
        ) : (
          incidents.map((inc) => {
            const operator = operators.find((o) => o.id === inc.assignedOperatorId);
            const risk = runDemoAiTriage(inc).riskScore;
            return (
              <IncidentCard
                key={inc.id}
                incident={inc}
                operator={operator}
                isSelected={inc.id === selectedId}
                riskScore={risk}
                dateDisplay={dateDisplay}
                onSelect={() => onSelect(inc.id)}
              />
            );
          })
        )}
      </div>
    </aside>
  );
};
