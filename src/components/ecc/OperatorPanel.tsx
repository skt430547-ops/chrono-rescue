import React, { useEffect, useState } from 'react';
import { ArrowRightLeft, UserCheck } from 'lucide-react';
import { EccIncident, EccOperator, EccStatus } from '../../ecc/types';
import { STATUS_LABELS } from './StatusBadge';

interface OperatorPanelProps {
  incident: EccIncident;
  operators: EccOperator[];
  onAssignOperator: (incidentId: string, operatorId: string, mode: 'assign' | 'transfer') => void;
  onStatusChange: (incidentId: string, status: EccStatus) => void;
}

const AVAILABILITY_CLASS: Record<EccOperator['availability'], string> = {
  Available: 'border-[#20D6A0]/40 bg-[#20D6A0]/12 text-[#20D6A0]',
  Busy: 'border-[#FF9B42]/40 bg-[#FF9B42]/12 text-[#FFB067]',
  Offline: 'border-[#5C6E87]/40 bg-[#111D30] text-[#8292A8]',
};

export const OperatorPanel: React.FC<OperatorPanelProps> = ({
  incident,
  operators,
  onAssignOperator,
  onStatusChange,
}) => {
  const [selectedOpId, setSelectedOpId] = useState<string>(
    incident.assignedOperatorId ?? operators[0]?.id ?? ''
  );

  useEffect(() => {
    setSelectedOpId(incident.assignedOperatorId ?? operators[0]?.id ?? '');
  }, [incident.id, incident.assignedOperatorId, operators]);

  const currentOperator = operators.find((o) => o.id === incident.assignedOperatorId);

  return (
    <div className="space-y-3">
      {/* Current Assignment */}
      <div className="rounded-md border border-[#1D2B40] bg-[#0B1423] p-2.5">
        <span className="font-mono text-[9px] tracking-wider text-[#8292A8]">
          ASSIGNED OPERATOR
        </span>
        {currentOperator ? (
          <div className="mt-2 flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#E8EEF7]">{currentOperator.name}</p>
              <p className="text-[11px] text-[#8292A8]">{currentOperator.role}</p>
            </div>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold ${
                AVAILABILITY_CLASS[currentOperator.availability]
              }`}
            >
              {currentOperator.availability}
            </span>
          </div>
        ) : (
          <p className="mt-1.5 text-[11px] text-[#F7DA78]">Unassigned — awaiting desk handoff.</p>
        )}
      </div>

      {/* Assign / Transfer Controls */}
      <div className="rounded-md border border-[#1D2B40] bg-[#0B1423] p-2.5">
        <label
          htmlFor="ecc-operator-select"
          className="mb-1.5 block font-mono text-[9px] tracking-wider text-[#8292A8]"
        >
          DISPATCH DESK
        </label>
        <select
          id="ecc-operator-select"
          value={selectedOpId}
          onChange={(e) => setSelectedOpId(e.target.value)}
          className="h-[32px] w-full rounded border border-[#1D2B40] bg-[#050B16] px-2 text-[11px] text-[#E8EEF7] focus:border-[#16C7F4] focus:outline-none"
        >
          {operators.map((op) => (
            <option key={op.id} value={op.id}>
              {op.name} ({op.availability})
            </option>
          ))}
        </select>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!selectedOpId}
            onClick={() => onAssignOperator(incident.id, selectedOpId, 'assign')}
            className="inline-flex h-[30px] items-center justify-center gap-1 rounded border border-[#16C7F4]/45 bg-[#16C7F4]/15 px-2 text-[11px] font-medium text-[#58DAF9] transition-colors hover:bg-[#16C7F4]/25 disabled:opacity-45"
          >
            <UserCheck className="h-3 w-3" aria-hidden="true" />
            <span>Assign</span>
          </button>
          <button
            type="button"
            disabled={!selectedOpId}
            onClick={() => onAssignOperator(incident.id, selectedOpId, 'transfer')}
            className="inline-flex h-[30px] items-center justify-center gap-1 rounded border border-[#FF9B42]/45 bg-[#FF9B42]/12 px-2 text-[11px] font-medium text-[#FFB067] transition-colors hover:bg-[#FF9B42]/22 disabled:opacity-45"
          >
            <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
            <span>Transfer</span>
          </button>
        </div>
      </div>

      {/* Incident Status Control */}
      <div className="rounded-md border border-[#1D2B40] bg-[#0B1423] p-2.5">
        <label
          htmlFor="ecc-status-select"
          className="mb-1.5 block font-mono text-[9px] tracking-wider text-[#8292A8]"
        >
          INCIDENT STATUS
        </label>
        <select
          id="ecc-status-select"
          value={incident.status}
          onChange={(e) => onStatusChange(incident.id, e.target.value as EccStatus)}
          className="h-[32px] w-full rounded border border-[#1D2B40] bg-[#050B16] px-2 text-[11px] text-[#E8EEF7] focus:border-[#16C7F4] focus:outline-none"
        >
          {(Object.keys(STATUS_LABELS) as EccStatus[]).map((statusKey) => (
            <option key={statusKey} value={statusKey}>
              {STATUS_LABELS[statusKey]}
            </option>
          ))}
        </select>
      </div>

      {/* Operator Roster Snapshot */}
      <div className="space-y-1">
        <h3 className="font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
          ROSTER AVAILABILITY
        </h3>
        {operators.map((op) => (
          <div
            key={op.id}
            className="flex items-center justify-between rounded border border-[#1D2B40] bg-[#070E1B] px-2 py-1.5 text-[11px]"
          >
            <span className="truncate text-[#CBD5E1]">{op.name}</span>
            <span
              className={`shrink-0 font-mono text-[9px] ${
                op.availability === 'Available'
                  ? 'text-[#20D6A0]'
                  : op.availability === 'Busy'
                  ? 'text-[#FFB067]'
                  : 'text-[#64748B]'
              }`}
            >
              {op.availability.toUpperCase()}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
