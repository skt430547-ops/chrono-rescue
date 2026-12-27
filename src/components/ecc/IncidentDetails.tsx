import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { PRIMARY_RESCUE_CONTACT } from '../../config/env';
import {
  DEFAULT_DATE_DISPLAY,
  DateDisplayConfig,
  formatEccDisplayDate,
  getDateDisplayClassName,
} from '../../ecc/dateDisplay';
import {
  NearestResponderMatch,
  RouteResult,
  formatDisplayPhoneNumber,
  resolveResponderForIncident,
  sanitizePhoneHref,
} from '../../ecc/geoUtils';
import { loadCustomRescueContacts, saveCustomRescueContacts } from '../../ecc/storage';
import {
  EccIncident,
  EccOperator,
  EccResponderUnit,
  EccStatus,
  RescueContactEntry,
} from '../../ecc/types';
import { ModeBadge, STATUS_LABELS, SeverityBadge } from './StatusBadge';
import { TriagePanel } from './TriagePanel';
import { OperatorPanel } from './OperatorPanel';
import { LiveVoicePanel } from './LiveVoicePanel';

type DetailTab = 'triage' | 'operator' | 'details' | 'voice';

interface IncidentDetailsProps {
  incident: EccIncident | null;
  operators: EccOperator[];
  responders: EccResponderUnit[];
  dateDisplay?: DateDisplayConfig;
  activeRouteInfo?: {
    incidentId: string;
    match: NearestResponderMatch;
    route: RouteResult;
  } | null;
  onAssignOperator: (incidentId: string, operatorId: string, mode: 'assign' | 'transfer') => void;
  onDispatchResponder: (incidentId: string, responderId: string) => void;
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

function sanitizeDialable(raw: string): string {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  return cleaned;
}

function formatDisplayPhone(raw: string): string {
  const trimmed = raw.trim();
  const digitsOnly = trimmed.replace(/\D/g, '');
  if (digitsOnly.length === 10 && !trimmed.startsWith('+')) {
    return `+91 ${digitsOnly}`;
  }
  return trimmed;
}

const DEFAULT_RESCUE_CONTACT: RescueContactEntry = {
  id: 'rc-primary',
  name: PRIMARY_RESCUE_CONTACT.name,
  role: PRIMARY_RESCUE_CONTACT.role || 'Primary Rescue Contact',
  phone: formatDisplayPhone(PRIMARY_RESCUE_CONTACT.phone ? PRIMARY_RESCUE_CONTACT.displayPhone : ''),
  isCustom: false,
};

export const IncidentDetails: React.FC<IncidentDetailsProps> = ({
  incident,
  operators,
  responders,
  dateDisplay = DEFAULT_DATE_DISPLAY,
  activeRouteInfo = null,
  onAssignOperator,
  onDispatchResponder,
  onStatusChange,
  onSaveNotes,
  onCallStateChange,
  onDeleteIncident,
}) => {
  const [activeTab, setActiveTab] = useState<DetailTab>('triage');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Saved rescue contacts (configured default + custom user-added numbers persisted in localStorage)
  const [customContacts, setCustomContacts] = useState<RescueContactEntry[]>(() =>
    loadCustomRescueContacts()
  );
  const [activeContactId, setActiveContactId] = useState<string>(DEFAULT_RESCUE_CONTACT.id);
  const [contactsOpen, setContactsOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmDelete(false);
  }, [incident?.id]);

  useEffect(() => {
    saveCustomRescueContacts(customContacts);
  }, [customContacts]);

  const allContacts = useMemo(
    () => [DEFAULT_RESCUE_CONTACT, ...customContacts],
    [customContacts]
  );

  const activeContact = useMemo(
    () => allContacts.find((c) => c.id === activeContactId) ?? DEFAULT_RESCUE_CONTACT,
    [allContacts, activeContactId]
  );

  const activeDial = sanitizeDialable(activeContact.phone);

  const nearestMatch = useMemo(() => {
    if (!incident) return null;
    if (activeRouteInfo && activeRouteInfo.incidentId === incident.id) {
      return activeRouteInfo.match;
    }
    return resolveResponderForIncident(incident, responders);
  }, [incident, responders, activeRouteInfo]);

  const routeMetrics = useMemo(() => {
    if (!incident || !nearestMatch) return null;
    if (activeRouteInfo && activeRouteInfo.incidentId === incident.id) {
      return {
        distanceKm: activeRouteInfo.route.distanceKm,
        etaMin: activeRouteInfo.route.etaMin,
        source: activeRouteInfo.route.source,
      };
    }
    return {
      distanceKm: nearestMatch.km,
      etaMin: nearestMatch.etaMin,
      source: 'fallback' as const,
    };
  }, [incident, nearestMatch, activeRouteInfo]);

  const nearestPhone = nearestMatch?.unit.phone
    ? formatDisplayPhoneNumber(nearestMatch.unit.phone)
    : activeContact.phone;
  const nearestDial = nearestMatch?.unit.phone
    ? sanitizePhoneHref(nearestMatch.unit.phone)
    : activeDial;

  const handleAddContact = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newName.trim();
    const trimmedPhone = newPhone.trim();
    const dialable = sanitizeDialable(trimmedPhone);
    if (!trimmedName) {
      setFormError('Enter a contact name.');
      return;
    }
    if (!dialable || dialable.replace(/\D/g, '').length < 7) {
      setFormError('Enter a valid phone number.');
      return;
    }

    const entry: RescueContactEntry = {
      id: `rc-${Date.now()}`,
      name: trimmedName,
      role: newRole.trim() || 'My Rescue Contact',
      phone: formatDisplayPhone(trimmedPhone),
      isCustom: true,
    };

    setCustomContacts((prev) => [...prev, entry]);
    setActiveContactId(entry.id);
    setNewName('');
    setNewRole('');
    setNewPhone('');
    setFormError(null);
    setAddModalOpen(false);
    setContactsOpen(true);
  };

  const handleDeleteCustomContact = (id: string) => {
    setCustomContacts((prev) => prev.filter((c) => c.id !== id));
    if (activeContactId === id) {
      setActiveContactId(DEFAULT_RESCUE_CONTACT.id);
    }
  };

  const renderBottomContactsBar = () => (
    <div className="relative shrink-0 border-t border-[#1e293b] bg-[#0a1018]">
      {/* Expandable Saved Contacts List */}
      {contactsOpen && (
        <div className="max-h-52 space-y-1.5 overflow-y-auto border-b border-[#1e293b] bg-[#080c12] p-2.5">
          {allContacts.map((contact) => {
            const dial = sanitizeDialable(contact.phone);
            const isSelected = contact.id === activeContact.id;
            return (
              <div
                key={contact.id}
                className={`flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 ${
                  isSelected
                    ? 'border-[#16C7F4]/55 bg-[#0f1f30]'
                    : 'border-[#1e293b] bg-[#0f1722]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveContactId(contact.id)}
                  className="min-w-0 flex-1 text-left"
                  title="Use as active assigned rescue contact"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[11px] font-semibold text-[#E8EEF7]">
                      {contact.name}
                    </span>
                    {isSelected && (
                      <Check className="h-3 w-3 shrink-0 text-[#20D6A0]" aria-hidden="true" />
                    )}
                  </div>
                  <p className="truncate font-mono text-[9px] tabular-nums text-[#8292A8]">
                    {contact.phone} · {contact.role}
                  </p>
                </button>
                <div className="flex shrink-0 items-center gap-1">
                  {dial && (
                    <>
                      <a
                        href={`tel:${dial}`}
                        aria-label={`Call ${contact.name}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#20D6A0]/40 bg-[#20D6A0]/12 text-[#20D6A0] hover:bg-[#20D6A0]/25"
                      >
                        <Phone className="h-3 w-3" aria-hidden="true" />
                      </a>
                      <a
                        href={`sms:${dial}`}
                        aria-label={`Message ${contact.name}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#16C7F4]/40 bg-[#16C7F4]/12 text-[#58DAF9] hover:bg-[#16C7F4]/25"
                      >
                        <MessageSquare className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </>
                  )}
                  {contact.isCustom && (
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomContact(contact.id)}
                      aria-label={`Delete ${contact.name}`}
                      className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#FF4545]/35 bg-[#FF4545]/10 text-[#FF8080] hover:bg-[#FF4545]/25"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add My No. Compact Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-rescue-contact-title"
            className="w-full max-w-sm rounded-lg border border-[#1e293b] bg-[#0f1722] p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#1e293b] pb-2.5">
              <h3
                id="add-rescue-contact-title"
                className="font-mono text-[11px] font-semibold tracking-wider text-[#E8EEF7]"
              >
                ADD RESCUE CONTACT NUMBER
              </h3>
              <button
                type="button"
                onClick={() => {
                  setAddModalOpen(false);
                  setFormError(null);
                }}
                className="rounded p-1 text-[#8292A8] hover:bg-[#1e293b] hover:text-[#E8EEF7]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleAddContact} className="mt-3 space-y-2.5">
              <div>
                <label className="mb-1 block font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
                  CONTACT NAME
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Field Coordinator"
                  className="h-8 w-full rounded border border-[#1e293b] bg-[#080c12] px-2.5 text-xs text-[#E8EEF7] placeholder:text-[#5C6E87] focus:border-[#16C7F4] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
                  PHONE NUMBER
                </label>
                <input
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="e.g. +91 XXXXXXXXXX"
                  className="h-8 w-full rounded border border-[#1e293b] bg-[#080c12] px-2.5 font-mono text-xs text-[#E8EEF7] placeholder:text-[#5C6E87] focus:border-[#16C7F4] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
                  ROLE / UNIT (OPTIONAL)
                </label>
                <input
                  type="text"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="e.g. Field Coordinator"
                  className="h-8 w-full rounded border border-[#1e293b] bg-[#080c12] px-2.5 text-xs text-[#E8EEF7] placeholder:text-[#5C6E87] focus:border-[#16C7F4] focus:outline-none"
                />
              </div>

              {formError && <p className="text-[11px] text-[#FF8080]">{formError}</p>}

              <div className="flex justify-end gap-2 pt-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAddModalOpen(false);
                    setFormError(null);
                  }}
                  className="h-8 rounded border border-[#1e293b] bg-[#080c12] px-3 text-[11px] font-medium text-[#CBD5E1] hover:bg-[#162133]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-8 rounded border border-[#16C7F4]/60 bg-[#16C7F4]/20 px-3 text-[11px] font-semibold text-[#E8EEF7] hover:bg-[#16C7F4]/30"
                >
                  Save Contact
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sticky Footer Strip */}
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => setContactsOpen((v) => !v)}
          className="flex min-w-0 items-center gap-1.5 text-left"
        >
          <Phone className="h-3.5 w-3.5 shrink-0 text-[#20D6A0]" aria-hidden="true" />
          <span className="truncate font-mono text-[9px] font-semibold tracking-wider text-[#CBD5E1]">
            RESCUE CONTACTS
          </span>
          <span className="shrink-0 rounded border border-[#20D6A0]/35 bg-[#20D6A0]/12 px-1.5 py-0.5 font-mono text-[8px] font-semibold tabular-nums text-[#20D6A0]">
            +{customContacts.length} MY
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setContactsOpen((v) => !v)}
            aria-label={contactsOpen ? 'Collapse rescue contacts' : 'Expand rescue contacts'}
            className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#1e293b] bg-[#0f1722] text-[#8292A8] hover:text-[#E8EEF7]"
          >
            {contactsOpen ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex h-6 items-center gap-1 rounded border border-[#16C7F4]/45 bg-[#16C7F4]/12 px-2 font-mono text-[9px] font-semibold text-[#58DAF9] transition-colors hover:border-[#16C7F4] hover:bg-[#16C7F4]/22"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            <span>ADD MY NO.</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (!incident) {
    return (
      <aside className="flex h-full min-h-0 flex-col border-l border-[#1e293b] bg-[#080c12]">
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-[#8292A8]">
            INCIDENT INTELLIGENCE
          </p>
          <p className="mt-2 max-w-[220px] text-xs leading-relaxed text-[#5C6E87]">
            Select an incident from the queue or click a pin on the Kolkata map to inspect AI
            triage, operator handoff, and voice notes.
          </p>
        </div>
        {renderBottomContactsBar()}
      </aside>
    );
  }

  return (
    <aside className="flex h-full min-h-0 flex-col border-l border-[#1e293b] bg-[#080c12]">
      {/* Header Summary */}
      <div className="shrink-0 border-b border-[#1e293b] p-3">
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

        {/* Location & Coordinates Row */}
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#1e293b]/80 pt-2 text-[10px]">
          <span className="flex min-w-0 items-center gap-1.5 text-[#CBD5E1]">
            <MapPin className="h-3 w-3 shrink-0 text-[#16C7F4]" aria-hidden="true" />
            <span className="truncate">{incident.locationName}</span>
          </span>
          <span className="shrink-0 font-mono text-[9px] tabular-nums text-[#8292A8]">
            ({incident.latitude.toFixed(4)}, {incident.longitude.toFixed(4)})
          </span>
        </div>
      </div>

      {/* Nearest Rescue Team & Direct Call Card */}
      <div className="shrink-0 border-b border-[#1e293b] bg-[#0a1018] px-3 py-2.5">
        <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[9px] font-semibold tracking-wider text-[#20D6A0]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>NEAREST RESCUE TEAM</span>
          </span>
          {routeMetrics && (
            <span
              className={`rounded border px-1.5 py-0.5 text-[8px] font-semibold ${
                routeMetrics.source === 'osrm'
                  ? 'border-[#16C7F4]/45 bg-[#16C7F4]/12 text-[#58DAF9]'
                  : 'border-[#FF9B42]/45 bg-[#FF9B42]/12 text-[#FFB067]'
              }`}
            >
              {routeMetrics.source === 'osrm' ? 'OSRM ROAD' : 'DIRECT EST.'}
            </span>
          )}
        </div>

        <div className="rounded-md border border-[#1e293b] bg-[#0f1722] px-2.5 py-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[12px] font-semibold text-[#E8EEF7]">
                {nearestMatch ? nearestMatch.unit.name : activeContact.name}
              </p>
              <p className="truncate font-mono text-[9px] text-[#8292A8]">
                {nearestMatch?.unit.region || nearestMatch?.unit.locationName || activeContact.role}
              </p>
              <p className="mt-0.5 truncate font-mono text-[10px] tabular-nums text-[#CBD5E1]">
                {nearestPhone || 'Not set'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {nearestDial && (
                <>
                  <a
                    href={`tel:${nearestDial}`}
                    className="inline-flex h-7 items-center gap-1 rounded border border-[#20D6A0]/45 bg-[#20D6A0]/15 px-2 text-[10px] font-semibold text-[#20D6A0] transition-colors hover:bg-[#20D6A0]/25"
                  >
                    <Phone className="h-3 w-3" aria-hidden="true" />
                    <span>Call</span>
                  </a>
                  <a
                    href={`sms:${nearestDial}`}
                    className="inline-flex h-7 items-center gap-1 rounded border border-[#16C7F4]/45 bg-[#16C7F4]/15 px-2 text-[10px] font-semibold text-[#58DAF9] transition-colors hover:bg-[#16C7F4]/25"
                  >
                    <MessageSquare className="h-3 w-3" aria-hidden="true" />
                    <span>Msg</span>
                  </a>
                </>
              )}
            </div>
          </div>

          {routeMetrics && (
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#1e293b]/80 pt-1.5 font-mono text-[10px] tabular-nums">
              <span className="text-[#94A3B8]">
                Dist:{' '}
                <strong className="text-[#E8EEF7]">
                  {routeMetrics.distanceKm.toFixed(1)} km
                </strong>
              </span>
              <span className="text-[#94A3B8]">
                ETA:{' '}
                <strong className="text-[#20D6A0]">
                  {routeMetrics.etaMin === 0 ? 'On Scene' : `${routeMetrics.etaMin} min`}
                </strong>
              </span>
            </div>
          )}

          {nearestMatch && activeContact.id !== DEFAULT_RESCUE_CONTACT.id && (
            <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[#1e293b]/60 pt-1 text-[9px] text-[#8292A8]">
              <span className="truncate">
                Saved contact: {activeContact.name} ({activeContact.phone})
              </span>
              {activeDial && (
                <a href={`tel:${activeDial}`} className="shrink-0 font-mono text-[#20D6A0] hover:underline">
                  Call
                </a>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 4-Tab Bar */}
      <div
        role="tablist"
        aria-label="Incident intelligence tabs"
        className="grid shrink-0 grid-cols-4 border-b border-[#1e293b] bg-[#0a1018]"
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
            responders={responders}
            onAssignOperator={onAssignOperator}
            onDispatchResponder={onDispatchResponder}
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
            <div className="space-y-2 rounded-md border border-[#1e293b] bg-[#0f1722] p-2.5 text-[11px]">
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16C7F4]" aria-hidden="true" />
                <div>
                  <p className="font-medium text-[#E8EEF7]">{incident.locationName}</p>
                  <p className="font-mono text-[10px] tabular-nums text-[#8292A8]">
                    {incident.latitude.toFixed(4)}, {incident.longitude.toFixed(4)} (Simulated)
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[#1e293b] pt-2 text-[#CBD5E1]">
                <span className="inline-flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-[#8292A8]" aria-hidden="true" />
                  <span>Reported</span>
                </span>
                <span
                  title={`Original timestamp: ${incident.createdAt}`}
                  className={getDateDisplayClassName(dateDisplay.style)}
                >
                  {formatEccDisplayDate(incident.createdAt, dateDisplay)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="text-[#8292A8]">Raw ISO</span>
                <span className="truncate font-mono text-[9px] tabular-nums text-[#64748B]">
                  {incident.createdAt}
                </span>
              </div>

              <div className="flex items-center gap-2 text-[#CBD5E1]">
                <Users className="h-3.5 w-3.5 shrink-0 text-[#8292A8]" aria-hidden="true" />
                <span>
                  {incident.affectedPeople !== undefined
                    ? `${incident.affectedPeople} people potentially affected`
                    : 'Affected count not yet reported'}
                </span>
              </div>

              <div className="flex items-center justify-between border-t border-[#1e293b] pt-2">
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
              <ol className="space-y-2 border-l border-[#1e293b] pl-3">
                {incident.history.map((entry) => (
                  <li key={entry.id} className="relative text-[11px]">
                    <span className="absolute top-1 -left-[16.5px] h-2 w-2 rounded-full border border-[#080c12] bg-[#16C7F4]" />
                    <p className="text-[#E8EEF7]">{entry.note}</p>
                    <p className="flex flex-wrap items-center gap-1.5 font-mono text-[9px] text-[#8292A8]">
                      <span>{entry.actor} ·</span>
                      <span
                        title={`Original timestamp: ${entry.time}`}
                        className={getDateDisplayClassName(dateDisplay.style)}
                      >
                        {formatEccDisplayDate(entry.time, dateDisplay)}
                      </span>
                    </p>
                  </li>
                ))}
              </ol>
            </div>

            {/* Inline Delete Action with Confirm */}
            <div className="border-t border-[#1e293b] pt-2">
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
                    className="h-[30px] flex-1 rounded border border-[#1e293b] bg-[#0f1722] text-[11px] text-[#CBD5E1] hover:bg-[#192841]"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Sticky Rescue Contacts Bar */}
      {renderBottomContactsBar()}
    </aside>
  );
};
