import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Copy, MapPin, Phone, Send, Sparkles, Trash2, Users, X } from 'lucide-react';
import { PRIMARY_RESCUE_CONTACT } from '../config/env';
import { Incident, IncidentStatus } from '../types/rescue';
import { copyToClipboard } from '../utils/clipboard';
import { SeverityLabel, STATUS_META } from './SeverityLabel';
import { formatCoord, formatTimestamp } from '../utils/formatters';

interface IncidentDetailDrawerProps {
  incident: Incident | null;
  onClose: () => void;
  onUpdateStatus: (id: string, status: IncidentStatus, assignedTeam?: string, notes?: string) => void;
  onDelete: (id: string) => void;
}

const STATUS_OPTIONS: IncidentStatus[] = ['reported', 'verified', 'dispatched', 'in_progress', 'resolved'];

export const IncidentDetailDrawer: React.FC<IncidentDetailDrawerProps> = ({
  incident,
  onClose,
  onUpdateStatus,
  onDelete,
}) => {
  const navigate = useNavigate();
  const [status, setStatus] = useState<IncidentStatus>('reported');
  const [assignedTeam, setAssignedTeam] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  useEffect(() => {
    if (incident) {
      setStatus(incident.status);
      setAssignedTeam(incident.assignedTeam ?? '');
      setNotes(incident.notes ?? '');
      setConfirmDelete(false);
      setCopiedPhone(false);
    }
  }, [incident]);

  if (!incident) return null;

  const handleCopyPhone = async () => {
    const ok = await copyToClipboard(PRIMARY_RESCUE_CONTACT.phone);
    if (ok) {
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 1800);
    }
  };

  const handleDispatchPrimary = () => {
    const teamLabel = `${PRIMARY_RESCUE_CONTACT.name} (${PRIMARY_RESCUE_CONTACT.displayPhone})`;
    setAssignedTeam(teamLabel);
    setStatus('dispatched');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateStatus(incident.id, status, assignedTeam.trim() || undefined, notes.trim() || undefined);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Incident details for ${incident.id}`}
    >
      <div className="flex-1" onClick={onClose} />
      <aside className="flex h-full w-full max-w-lg flex-col border-l border-[#1F304A] bg-[#0C1526] text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#1F304A] px-6 py-5">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="font-mono tabular-nums text-slate-200">{incident.id}</span>
              <span aria-hidden="true">·</span>
              <span>{incident.category}</span>
              <span aria-hidden="true">·</span>
              <SeverityLabel severity={incident.severity} />
            </div>
            <h2 className="mt-2 font-display text-lg font-semibold leading-snug text-white">
              {incident.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail panel"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#1F304A] text-slate-300 transition-colors hover:bg-[#17253B] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          <div className="space-y-2">
            <h3 className="text-xs font-medium text-slate-400">Situation Summary</h3>
            <p className="text-sm leading-relaxed text-slate-200">{incident.description}</p>
          </div>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-[#1F304A] py-4 text-sm">
            <div>
              <dt className="text-xs text-slate-400">Location</dt>
              <dd className="mt-1 font-medium text-slate-100">{incident.locationName}</dd>
              <dd className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
                {formatCoord(incident.latitude)}, {formatCoord(incident.longitude)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Zone</dt>
              <dd className="mt-1 font-medium text-slate-100">{incident.zone}</dd>
              <dd className="mt-0.5 text-xs text-slate-400">
                Updated {formatTimestamp(incident.updatedAt)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Reporter</dt>
              <dd className="mt-1 font-medium text-slate-100">{incident.reporterName}</dd>
              <dd className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs text-slate-400">
                <Phone className="h-3 w-3" aria-hidden="true" />
                {incident.reporterContact}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Affected People</dt>
              <dd className="mt-1 inline-flex items-center gap-1.5 font-mono text-sm font-medium tabular-nums text-slate-100">
                <Users className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                {incident.affectedPeople}
              </dd>
              <dd className="mt-0.5 text-xs text-slate-400">
                Reported {formatTimestamp(incident.reportedAt)}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate(`/map?focus=${incident.id}`);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#1D2B40] bg-[#0B1423] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#111D30] hover:text-white"
            >
              <MapPin className="h-3.5 w-3.5 text-[#16C7F4]" aria-hidden="true" />
              View on Map
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate(`/ai-intelligence?incident=${incident.id}`);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#1D2B40] bg-[#0B1423] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#111D30] hover:text-white"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#16C7F4]" aria-hidden="true" />
              Run AI Analysis
            </button>
          </div>

          <div className="rounded-lg border border-[#20D6A0]/35 bg-[#081A1D] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-[#20D6A0]">
                PRIMARY RESCUE CONTACT
              </span>
              <span className="font-mono text-xs text-[#58DAF9]">
                {PRIMARY_RESCUE_CONTACT.displayPhone}
              </span>
            </div>
            <p className="mt-1 text-sm font-semibold text-[#E8EEF7]">{PRIMARY_RESCUE_CONTACT.name}</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <a
                href={PRIMARY_RESCUE_CONTACT.telHref}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#20D6A0]/45 bg-[#20D6A0]/15 px-3 text-xs font-semibold text-[#20D6A0] hover:bg-[#20D6A0]/25"
              >
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                Call
              </a>
              <button
                type="button"
                onClick={handleCopyPhone}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#1D2B40] bg-[#0B1423] px-3 text-xs font-medium text-[#E8EEF7] hover:bg-[#111D30]"
              >
                {copiedPhone ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#20D6A0]" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy Number
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDispatchPrimary}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#16C7F4]/45 bg-[#16C7F4]/15 px-3 text-xs font-semibold text-[#58DAF9] hover:bg-[#16C7F4]/25"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Assign &amp; Dispatch
              </button>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label htmlFor="drawer-status" className="block text-xs font-medium text-slate-300">
                Response Status
              </label>
              <select
                id="drawer-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as IncidentStatus)}
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#111C2E] px-3 text-sm text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {STATUS_META[opt].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="drawer-team" className="block text-xs font-medium text-slate-300">
                Assigned Team
              </label>
              <input
                id="drawer-team"
                type="text"
                value={assignedTeam}
                onChange={(e) => setAssignedTeam(e.target.value)}
                placeholder="e.g. Swift Water Unit 02"
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#111C2E] px-3 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label htmlFor="drawer-notes" className="block text-xs font-medium text-slate-300">
                Coordinator Notes
              </label>
              <textarea
                id="drawer-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add dispatch updates, road clearance notes, or staging directions..."
                className="mt-1.5 w-full rounded-lg border border-[#1F304A] bg-[#111C2E] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[#1F304A] pt-5">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-red-400 transition-colors hover:bg-red-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Remove Record
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onDelete(incident.id);
                    onClose();
                  }}
                  className="min-h-[36px] rounded-lg bg-red-600 px-3 text-xs font-medium text-white hover:bg-red-500"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[36px] rounded-lg border border-[#1F304A] px-3 text-xs text-slate-300 hover:bg-[#17253B]"
                >
                  Cancel
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] rounded-lg border border-[#1F304A] px-4 text-sm font-medium text-slate-300 hover:bg-[#17253B] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-500"
              >
                Save Changes
              </button>
            </div>
          </div>
        </form>
      </aside>
    </div>
  );
};
