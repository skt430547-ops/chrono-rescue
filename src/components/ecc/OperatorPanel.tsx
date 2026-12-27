import React, { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Copy,
  Navigation,
  Phone,
  Send,
  UserCheck,
} from 'lucide-react';
import { PRIMARY_RESCUE_CONTACT } from '../../config/env';
import { distanceKm, estimateEtaMinutes, resolveResponderForIncident } from '../../ecc/geoUtils';
import { EccIncident, EccOperator, EccResponderUnit, EccStatus } from '../../ecc/types';
import { copyToClipboard } from '../../utils/clipboard';
import { STATUS_LABELS } from './StatusBadge';

interface OperatorPanelProps {
  incident: EccIncident;
  operators: EccOperator[];
  responders: EccResponderUnit[];
  onAssignOperator: (incidentId: string, operatorId: string, mode: 'assign' | 'transfer') => void;
  onDispatchResponder: (incidentId: string, responderId: string) => void;
  onStatusChange: (incidentId: string, status: EccStatus) => void;
}

const AVAILABILITY_CLASS: Record<EccOperator['availability'], string> = {
  Available: 'border-[#20D6A0]/40 bg-[#20D6A0]/12 text-[#20D6A0]',
  Busy: 'border-[#FF9B42]/40 bg-[#FF9B42]/12 text-[#FFB067]',
  Offline: 'border-[#5C6E87]/40 bg-[#111D30] text-[#8292A8]',
};

const QUICK_WORKFLOW: Array<{ status: EccStatus; label: string; className: string }> = [
  {
    status: 'queued',
    label: 'Pending',
    className:
      'border-[#F5CE55]/40 bg-[#F5CE55]/10 text-[#F7DA78] hover:bg-[#F5CE55]/20',
  },
  {
    status: 'dispatched',
    label: 'Dispatched',
    className:
      'border-[#16C7F4]/45 bg-[#16C7F4]/12 text-[#58DAF9] hover:bg-[#16C7F4]/22',
  },
  {
    status: 'resolved',
    label: 'Resolved',
    className:
      'border-[#20D6A0]/45 bg-[#20D6A0]/12 text-[#20D6A0] hover:bg-[#20D6A0]/22',
  },
];

export const OperatorPanel: React.FC<OperatorPanelProps> = ({
  incident,
  operators,
  responders,
  onAssignOperator,
  onDispatchResponder,
  onStatusChange,
}) => {
  const [selectedOpId, setSelectedOpId] = useState<string>(
    incident.assignedOperatorId ?? operators[0]?.id ?? ''
  );
  const recommended = resolveResponderForIncident(incident, responders);
  const [selectedUnitId, setSelectedUnitId] = useState<string>(
    incident.assignedResponderId ?? recommended?.unit.id ?? responders[0]?.id ?? ''
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSelectedOpId(incident.assignedOperatorId ?? operators[0]?.id ?? '');
  }, [incident.id, incident.assignedOperatorId, operators]);

  useEffect(() => {
    const rec = resolveResponderForIncident(incident, responders);
    setSelectedUnitId(incident.assignedResponderId ?? rec?.unit.id ?? responders[0]?.id ?? '');
  }, [incident.id, incident.assignedResponderId, responders]);

  const currentOperator = operators.find((o) => o.id === incident.assignedOperatorId);
  const currentUnit = responders.find((r) => r.id === incident.assignedResponderId);
  const primaryOp = operators.find((o) => o.isPrimaryContact) ?? operators[0];

  const handleCopy = async () => {
    if (!PRIMARY_RESCUE_CONTACT.phone) return;
    const ok = await copyToClipboard(PRIMARY_RESCUE_CONTACT.phone);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDispatchPrimary = () => {
    if (!primaryOp) return;
    onAssignOperator(incident.id, primaryOp.id, 'assign');
    if (selectedUnitId) {
      onDispatchResponder(incident.id, selectedUnitId);
    } else if (incident.status !== 'dispatched' && incident.status !== 'resolved') {
      onStatusChange(incident.id, 'dispatched');
    }
  };

  return (
    <div className="space-y-3">
      {/* Primary Rescue Team Contact Quick-Action Card */}
      <div className="rounded-md border border-[#20D6A0]/35 bg-[#081A1D] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[9px] font-semibold tracking-wider text-[#20D6A0]">
            PRIMARY RESCUE CONTACT
          </span>
          <span className="font-mono text-[9px] text-[#8292A8]">ON CALL</span>
        </div>
        <div className="mt-1.5 flex items-baseline justify-between gap-2">
          <p className="text-xs font-semibold text-[#E8EEF7]">{PRIMARY_RESCUE_CONTACT.name}</p>
          {PRIMARY_RESCUE_CONTACT.telHref ? (
            <a
              href={PRIMARY_RESCUE_CONTACT.telHref}
              className="font-mono text-[11px] font-medium text-[#58DAF9] hover:underline"
            >
              {PRIMARY_RESCUE_CONTACT.displayPhone}
            </a>
          ) : (
            <span className="font-mono text-[11px] text-[#8292A8]">Not set</span>
          )}
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {PRIMARY_RESCUE_CONTACT.telHref ? (
            <a
              href={PRIMARY_RESCUE_CONTACT.telHref}
              className="inline-flex h-[28px] items-center justify-center gap-1 rounded border border-[#20D6A0]/45 bg-[#20D6A0]/15 text-[10px] font-semibold text-[#20D6A0] transition-colors hover:bg-[#20D6A0]/25"
            >
              <Phone className="h-3 w-3" aria-hidden="true" />
              <span>Call</span>
            </a>
          ) : (
            <span className="inline-flex h-[28px] cursor-not-allowed items-center justify-center gap-1 rounded border border-[#1D2B40] bg-[#0B1423] text-[10px] font-medium text-[#5C6E87]">
              <Phone className="h-3 w-3" aria-hidden="true" />
              <span>No No.</span>
            </span>
          )}
          <button
            type="button"
            onClick={handleCopy}
            disabled={!PRIMARY_RESCUE_CONTACT.phone}
            className="inline-flex h-[28px] items-center justify-center gap-1 rounded border border-[#1D2B40] bg-[#0B1423] text-[10px] font-medium text-[#E8EEF7] transition-colors hover:bg-[#111D30] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-[#20D6A0]" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDispatchPrimary}
            className="inline-flex h-[28px] items-center justify-center gap-1 rounded border border-[#16C7F4]/45 bg-[#16C7F4]/15 text-[10px] font-semibold text-[#58DAF9] transition-colors hover:bg-[#16C7F4]/25"
          >
            <Send className="h-3 w-3" aria-hidden="true" />
            <span>Dispatch</span>
          </button>
        </div>
      </div>

      {/* Field Responder Unit Dispatch with Live Distance & ETA */}
      <div className="rounded-md border border-[#16C7F4]/35 bg-[#091726] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[9px] font-semibold tracking-wider text-[#58DAF9]">
            FIELD UNIT & ETA
          </span>
          {recommended && (
            <span className="font-mono text-[9px] text-[#20D6A0]">
              {recommended.etaMin === 0 ? 'ON SCENE' : `ETA ${recommended.etaMin}m`}
            </span>
          )}
        </div>

        {currentUnit ? (
          <div className="mt-1.5 rounded border border-[#1D2B40] bg-[#050B16] px-2 py-1.5 text-[10px]">
            <p className="font-semibold text-[#E8EEF7]">{currentUnit.name}</p>
            <p className="text-[#8292A8]">
              {currentUnit.type} · {currentUnit.status} ·{' '}
              {distanceKm(
                currentUnit.latitude,
                currentUnit.longitude,
                incident.latitude,
                incident.longitude
              ).toFixed(1)}{' '}
              km away
            </p>
          </div>
        ) : (
          <p className="mt-1 text-[10px] text-[#94A3B8]">
            Suggested: {recommended?.unit.name ?? 'None'} ({recommended?.km.toFixed(1) ?? '—'} km)
          </p>
        )}

        <select
          aria-label="Select field responder unit"
          value={selectedUnitId}
          onChange={(e) => setSelectedUnitId(e.target.value)}
          className="mt-2 h-[30px] w-full rounded border border-[#1D2B40] bg-[#050B16] px-2 text-[11px] text-[#E8EEF7] focus:border-[#16C7F4] focus:outline-none"
        >
          {responders.map((unit) => {
            const km = distanceKm(
              unit.latitude,
              unit.longitude,
              incident.latitude,
              incident.longitude
            );
            const eta = estimateEtaMinutes(km);
            return (
              <option key={unit.id} value={unit.id}>
                {unit.name} · {km.toFixed(1)}km ({eta === 0 ? 'On scene' : `~${eta}m`})
              </option>
            );
          })}
        </select>

        <button
          type="button"
          disabled={!selectedUnitId}
          onClick={() => onDispatchResponder(incident.id, selectedUnitId)}
          className="mt-2 inline-flex h-[30px] w-full items-center justify-center gap-1.5 rounded border border-[#20D6A0]/50 bg-[#20D6A0]/15 text-[11px] font-semibold text-[#20D6A0] transition-colors hover:bg-[#20D6A0]/25 disabled:opacity-45"
        >
          <Navigation className="h-3 w-3" aria-hidden="true" />
          <span>Dispatch Unit & Draw Route</span>
        </button>
      </div>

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
              {currentOperator.phone && (
                <a
                  href={`tel:${currentOperator.phone.replace(/[^\d+]/g, '')}`}
                  className="mt-0.5 inline-block font-mono text-[10px] text-[#58DAF9] hover:underline"
                >
                  {currentOperator.phone}
                </a>
              )}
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
              {op.name}
              {op.phone ? ` · ${op.phone}` : ''} ({op.availability})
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

      {/* Incident Status Quick Transitions (Pending -> Dispatched -> Resolved) */}
      <div className="rounded-md border border-[#1D2B40] bg-[#0B1423] p-2.5">
        <span className="mb-1.5 block font-mono text-[9px] tracking-wider text-[#8292A8]">
          QUICK TRANSITION
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {QUICK_WORKFLOW.map((step) => {
            const isCurrent = incident.status === step.status;
            return (
              <button
                key={step.status}
                type="button"
                aria-pressed={isCurrent}
                onClick={() => onStatusChange(incident.id, step.status)}
                className={`h-[28px] rounded border px-1 text-[10px] font-semibold transition-colors ${
                  isCurrent ? `${step.className} ring-1 ring-white/40` : step.className
                }`}
              >
                {step.label}
              </button>
            );
          })}
        </div>

        <label
          htmlFor="ecc-status-select"
          className="mt-2.5 mb-1 block font-mono text-[9px] tracking-wider text-[#8292A8]"
        >
          ALL STATUSES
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
            className="flex items-center justify-between gap-2 rounded border border-[#1D2B40] bg-[#070E1B] px-2 py-1.5 text-[11px]"
          >
            <div className="min-w-0">
              <p className="truncate text-[#CBD5E1]">{op.name}</p>
              {op.phone && (
                <p className="font-mono text-[9px] text-[#58DAF9]">{op.phone}</p>
              )}
            </div>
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
