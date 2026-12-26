import React, { useEffect, useState } from 'react';
import { Clock, MapPin, Trash2, Users } from 'lucide-react';
import { EccIncident, EccOperator, EccStatus } from '../../ecc/types';
import { ModeBadge, STATUS_LABELS, SeverityBadge } from './StatusBadge';
import { TriagePanel } from './TriagePanel';
import { OperatorPanel } from './OperatorPanel';
import { LiveVoicePanel } from './LiveVoicePanel';

type DetailTab = 'triage' | 'operator' | 'details' | 'voice';

interface IncidentDetailsProps {
  incident: EccIncident | null;
  operators: EccOperator[];
  onAssignOperator: (incidentId: string, operatorId: string, mode: 'assign' | 'transfer') => void;
  onStatusChange: (incidentId: string, status: EccStatus) => void;
  onSaveNotes: (incidentId: string, notes: string) => void;
  onCallStateChange: (
    incidentId: string,
    callStatus: EccIncident['callStatus'],
    note: string
  ) => void;
  onDeleteIncident: (incidentId: string) => void;
}

const TABS: Array<{ key: DetailTab; label: string }> = [
  { key: 'triage', label: 'TRIAGE' },
  { key: 'operator', label: 'OPERATOR' },
  { key: 'details', label: 'DETAILS' },
  { key: 'voice', label: 'LIVE VOICE' },
];

function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const IncidentDetails: React.FC<IncidentDetailsProps> = ({
  incident,
  operators,
  onAssignOperator,
  onStatusChange,
  onSaveNotes,
  onCallStateChange,
  onDeleteIncident,
}) => {
  const [activeTab, setActiveTab] = useState<DetailTab>('triage');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
  }, [incident?.id]);

  if (!incident) {
    return (
      <aside className="flex h-full min-h-0 flex-col items-center justify-center border-l border-[#1D2B40] bg-[#050B16] p-6 text-center">
        <p className="font-mono text-[10px] font-semibold tracking-wider text-[#8292A8]">
          INCIDENT INTELLIGENCE
        </p>
        <p className="mt-2 max-w-[220px] text-xs leading-relaxed text-[#5C6E87]">
          Select an incident from the queue or click a pin on the Kolkata map to inspect AI triage,
          operator handoff, and voice notes.
        </p>
      </aside>
    );
  }

  return (
    <aside className="flex h-full min-h-0 flex-col border-l border-[#1D2B40] bg-[#050B16]">
      {/* Header Summary */}
      <div className="shrink-0 border-b border-[#1D2B40] p-3">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[10px] font-medium text-[#8292A8]">{incident.id}</span>
            <ModeBadge mode={incident.mode} />
          </div>
          {incident.isEmergency ? (
            <span className="rounded-full border border-[#FF4545]/45 bg-[#FF4545]/12 px-2 py-0.5 font-mono text-[9px] font-semibold text-[#FF6B6B]">
              EMERGENCY
            </span>
          ) : (
            <span className="rounded-full border border-[#16C7F4]/35 bg-[#16C7F4]/12 px-2 py-0.5 font-mono text-[9px] font-semibold text-[#58DAF9]">
              NON-EMERGENCY
            </span>
          )}
        </div>

        <div className="mt-2 flex items-start justify-between gap-2">
          <h2 className="font-display text-base font-semibold leading-snug text-[#E8EEF7]">
            {incident.title}
          </h2>
          <SeverityBadge severity={incident.severity} />
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-[#94A3B8]">{incident.description}</p>
      </div>

      {/* 4-Tab Bar */}
      <div
        role="tablist"
        aria-label="Incident intelligence tabs"
        className="grid shrink-0 grid-cols-4 border-b border-[#1D2B40] bg-[#070E1B]"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.key)}
              className={`border-b-2 px-1 py-2 font-mono text-[9px] font-semibold tracking-wider transition-colors ${
                isActive
                  ? 'border-[#16C7F4] text-[#E8EEF7]'
                  : 'border-transparent text-[#8292A8] hover:text-[#CBD5E1]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Active Tab Content */}
      <div className="flex-1 overflow-y-auto p-3">
        {activeTab === 'triage' && <TriagePanel incident={incident} />}

        {activeTab === 'operator' && (
          <OperatorPanel
            incident={incident}
            operators={operators}
            onAssignOperator={onAssignOperator}
            onStatusChange={onStatusChange}
          />
        )}

        {activeTab === 'voice' && (
          <LiveVoicePanel
            incident={incident}
            onSaveNotes={onSaveNotes}
            onCallStateChange={onCallStateChange}
          />
        )}

        {activeTab === 'details' && (
          <div className="space-y-3">
            <div className="space-y-2 rounded-md border border-[#1D2B40] bg-[#0B1423] p-2.5 text-[11px]">
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16C7F4]" aria-hidden="true" />
                <div>
                  <p className="font-medium text-[#E8EEF7]">{incident.locationName}</p>
                  <p className="font-mono text-[10px] text-[#8292A8]">
                    {incident.latitude.toFixed(4)}, {incident.longitude.toFixed(4)} (Simulated)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 border-t border-[#1D2B40] pt-2 text-[#CBD5E1]">
                <Clock className="h-3.5 w-3.5 shrink-0 text-[#8292A8]" aria-hidden="true" />
                <span>Reported {formatShortTime(incident.createdAt)}</span>
              </div>

              <div className="flex items-center gap-2 text-[#CBD5E1]">
                <Users className="h-3.5 w-3.5 shrink-0 text-[#8292A8]" aria-hidden="true" />
                <span>
                  {incident.affectedPeople !== undefined
                    ? `${incident.affectedPeople} people potentially affected`
                    : 'Affected count not yet reported'}
                </span>
              </div>

              <div className="flex items-center justify-between border-t border-[#1D2B40] pt-2">
                <span className="text-[#8292A8]">Workflow Status</span>
                <span className="font-medium text-[#E8EEF7]">{STATUS_LABELS[incident.status]}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#8292A8]">Call Status</span>
                <span className="font-medium text-[#E8EEF7]">{incident.callStatus}</span>
              </div>
            </div>

            {/* Activity History */}
            <div>
              <h3 className="mb-1.5 font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
                ACTIVITY TIMELINE
              </h3>
              <ol className="space-y-2 border-l border-[#1D2B40] pl-3">
                {incident.history.map((entry) => (
                  <li key={entry.id} className="relative text-[11px]">
                    <span className="absolute top-1 -left-[16.5px] h-2 w-2 rounded-full border border-[#050B16] bg-[#16C7F4]" />
                    <p className="text-[#E8EEF7]">{entry.note}</p>
                    <p className="font-mono text-[9px] text-[#8292A8]">
                      {entry.actor} · {formatShortTime(entry.time)}
                    </p>
                  </li>
                ))}
              </ol>
            </div>

            {/* Inline Delete Action with Confirm */}
            <div className="border-t border-[#1D2B40] pt-2">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex h-[30px] w-full items-center justify-center gap-1.5 rounded border border-[#FF4545]/35 bg-[#FF4545]/10 text-[11px] font-medium text-[#FF8080] transition-colors hover:bg-[#FF4545]/20"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete Incident</span>
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onDeleteIncident(incident.id)}
                    className="h-[30px] flex-1 rounded border border-[#FF4545] bg-[#FF4545]/25 text-[11px] font-semibold text-[#FFE4E4] hover:bg-[#FF4545]/35"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="h-[30px] flex-1 rounded border border-[#1D2B40] bg-[#111D30] text-[11px] text-[#CBD5E1] hover:bg-[#192841]"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
