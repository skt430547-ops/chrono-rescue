import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEMO_OPERATORS,
  DEMO_RESPONDERS,
  DISASTER_SIM_PACK,
  INITIAL_ECC_INCIDENTS,
  WORLD_CUP_SIM_PACK,
} from '../ecc/demoData';
import {
  loadEccIncidents,
  loadEccLayers,
  loadEccPersona,
  saveEccIncidents,
  saveEccLayers,
  saveEccPersona,
} from '../ecc/storage';
import { EccIncident, EccMapLayersState, EccPersona, EccStatus } from '../ecc/types';
import { Header, ModeFilterTab } from '../components/ecc/Header';
import { SimulationToolbar } from '../components/ecc/SimulationToolbar';
import { IncidentQueue } from '../components/ecc/IncidentQueue';
import { DisasterMap } from '../components/ecc/DisasterMap';
import { IncidentDetails } from '../components/ecc/IncidentDetails';
import { STATUS_LABELS } from '../components/ecc/StatusBadge';
import { useToast } from '../components/ToastProvider';

type MobilePane = 'incidents' | 'map' | 'details';

const makeHistoryId = () => `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

function mergeSimulationPack(
  current: EccIncident[],
  pack: EccIncident[],
  replaceExisting: boolean
): { next: EccIncident[]; addedCount: number } {
  const now = new Date().toISOString();
  const stampedPack = pack.map((item) => ({
    ...item,
    createdAt: item.createdAt,
    updatedAt: now,
  }));

  if (replaceExisting) {
    return { next: stampedPack, addedCount: stampedPack.length };
  }

  const existingIds = new Set(current.map((i) => i.id));
  const fresh = stampedPack.filter((item) => !existingIds.has(item.id));

  if (fresh.length > 0) {
    return { next: [...fresh, ...current], addedCount: fresh.length };
  }

  // If the user runs the same simulation again without replacing, append cloned IDs so it always responds visibly
  const suffix = String(Date.now()).slice(-3);
  const cloned = stampedPack.map((item) => ({
    ...item,
    id: `${item.id}-${suffix}`,
    history: [
      {
        id: makeHistoryId(),
        time: now,
        actor: 'Demo Simulation',
        note: 'Re-injected simulated incident wave.',
      },
    ],
  }));
  return { next: [...cloned, ...current], addedCount: cloned.length };
}

export const CommandCenterPage: React.FC = () => {
  const { showToast } = useToast();

  const [incidents, setIncidents] = useState<EccIncident[]>(() => loadEccIncidents());
  const [layers, setLayers] = useState<EccMapLayersState>(() => loadEccLayers());
  const [persona, setPersona] = useState<EccPersona>(() => loadEccPersona());

  const [activeMode, setActiveMode] = useState<ModeFilterTab>('all');
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [urgencyFilter, setUrgencyFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [operatorFilter, setOperatorFilter] = useState('all');

  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const initial = loadEccIncidents();
    return initial[0]?.id ?? null;
  });
  const [mobilePane, setMobilePane] = useState<MobilePane>('map');
  const [resetTrigger, setResetTrigger] = useState(0);
  const [lastActionMessage, setLastActionMessage] = useState(
    'Ready · Local Kolkata demo dataset loaded'
  );

  // Persist to localStorage
  useEffect(() => {
    saveEccIncidents(incidents);
  }, [incidents]);

  useEffect(() => {
    saveEccLayers(layers);
  }, [layers]);

  useEffect(() => {
    saveEccPersona(persona);
  }, [persona]);

  // Keep selectedId valid if incidents are removed
  useEffect(() => {
    if (selectedId && !incidents.some((i) => i.id === selectedId)) {
      setSelectedId(incidents[0]?.id ?? null);
    }
  }, [incidents, selectedId]);

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incidents.filter((inc) => {
      if (activeMode !== 'all' && inc.mode !== activeMode) return false;
      if (urgencyFilter !== 'all' && inc.severity !== urgencyFilter) return false;
      if (statusFilter !== 'all' && inc.status !== statusFilter) return false;
      if (operatorFilter === 'unassigned' && inc.assignedOperatorId) return false;
      if (
        operatorFilter !== 'all' &&
        operatorFilter !== 'unassigned' &&
        inc.assignedOperatorId !== operatorFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${inc.id} ${inc.title} ${inc.description} ${inc.locationName} ${inc.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [incidents, activeMode, urgencyFilter, statusFilter, operatorFilter, searchQuery]);

  // Dynamic header KPI calculations
  const kpis = useMemo(() => {
    const openIncidents = incidents.filter((i) => i.status !== 'resolved');
    const activeCalls = openIncidents.filter(
      (i) => i.status === 'active_call' || i.status === 'transferring' || i.callStatus === 'Active Call'
    ).length;
    const criticalCount = openIncidents.filter((i) => i.severity === 'critical').length;
    const assignedCount = openIncidents.filter((i) => Boolean(i.assignedOperatorId)).length;
    const humanActive = DEMO_OPERATORS.filter((o) => o.availability !== 'Offline').length;
    const operatorsRequired = Math.max(2, Math.ceil(openIncidents.length / 3));
    const capacity = Math.max(1, humanActive * 3);
    const operatorLoadPct = Math.min(100, Math.round((assignedCount / capacity) * 100));

    return {
      activeCalls,
      criticalCount,
      assignedCount,
      humanActive,
      operatorsRequired,
      operatorLoadPct,
    };
  }, [incidents]);

  const selectedIncident = useMemo(
    () => incidents.find((i) => i.id === selectedId) ?? null,
    [incidents, selectedId]
  );

  const handleToggleLayer = useCallback((key: keyof EccMapLayersState) => {
    setLayers((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      return next;
    });
  }, []);

  const handleSelectIncident = useCallback((id: string) => {
    setSelectedId(id);
    if (window.innerWidth < 1024) {
      setMobilePane('details');
    }
  }, []);

  const handleSimulateDisaster = () => {
    const { next, addedCount } = mergeSimulationPack(
      incidents,
      DISASTER_SIM_PACK,
      replaceExisting
    );
    setIncidents(next);
    setSelectedId(next[0]?.id ?? null);
    setActiveMode('all');
    const msg = replaceExisting
      ? `Disaster simulation replaced queue with ${addedCount} incidents.`
      : `Disaster simulation added ${addedCount} Kolkata incidents.`;
    setLastActionMessage(msg);
    showToast(msg, 'info');
  };

  const handleSimulateWorldCup = () => {
    const { next, addedCount } = mergeSimulationPack(
      incidents,
      WORLD_CUP_SIM_PACK,
      replaceExisting
    );
    setIncidents(next);
    setSelectedId(next[0]?.id ?? null);
    setActiveMode('all');
    const msg = replaceExisting
      ? `World Cup simulation replaced queue with ${addedCount} incidents.`
      : `World Cup simulation added ${addedCount} event incidents.`;
    setLastActionMessage(msg);
    showToast(msg, 'info');
  };

  const handleClearAll = () => {
    setIncidents([]);
    setSelectedId(null);
    const msg = 'All demo incidents cleared from queue.';
    setLastActionMessage(msg);
    showToast(msg, 'info');
  };

  const handleRefresh = () => {
    if (incidents.length === 0) {
      setIncidents(INITIAL_ECC_INCIDENTS);
      setSelectedId(INITIAL_ECC_INCIDENTS[0]?.id ?? null);
      const msg = `Restored ${INITIAL_ECC_INCIDENTS.length} default Kolkata demo incidents.`;
      setLastActionMessage(msg);
      showToast(msg, 'success');
      return;
    }
    const stored = loadEccIncidents();
    setIncidents(stored);
    const msg = `Synced ${stored.length} incidents from local demo store.`;
    setLastActionMessage(msg);
    showToast(msg, 'success');
  };

  const handleResetView = () => {
    setSelectedId(null);
    setSearchQuery('');
    setActiveMode('all');
    setUrgencyFilter('all');
    setStatusFilter('all');
    setOperatorFilter('all');
    setResetTrigger((n) => n + 1);
    setMobilePane('map');
    const msg = 'Map centered on Kolkata & filters cleared.';
    setLastActionMessage(msg);
  };

  const handleAssignOperator = (
    incidentId: string,
    operatorId: string,
    mode: 'assign' | 'transfer'
  ) => {
    const op = DEMO_OPERATORS.find((o) => o.id === operatorId);
    const now = new Date().toISOString();
    setIncidents((prev) =>
      prev.map((inc) => {
        if (inc.id !== incidentId) return inc;
        const note =
          mode === 'assign'
            ? `Assigned to ${op?.name ?? operatorId} (${op?.role ?? 'Operator'}).`
            : `Transferred to ${op?.name ?? operatorId} (${op?.role ?? 'Operator'}).`;
        return {
          ...inc,
          assignedOperatorId: operatorId,
          status: mode === 'transfer' ? 'transferring' : inc.status === 'queued' ? 'dispatched' : inc.status,
          callStatus: mode === 'transfer' ? 'Transferring To Operator' : inc.callStatus,
          updatedAt: now,
          history: [{ id: makeHistoryId(), time: now, actor: persona, note }, ...inc.history],
        };
      })
    );
    const msg = `${mode === 'assign' ? 'Assigned' : 'Transferred'} ${incidentId} to ${op?.name ?? operatorId}.`;
    setLastActionMessage(msg);
    showToast(msg, 'success');
  };

  const handleStatusChange = (incidentId: string, status: EccStatus) => {
    const now = new Date().toISOString();
    setIncidents((prev) =>
      prev.map((inc) => {
        if (inc.id !== incidentId) return inc;
        return {
          ...inc,
          status,
          callStatus: status === 'resolved' ? 'Call Ended' : inc.callStatus,
          updatedAt: now,
          history: [
            {
              id: makeHistoryId(),
              time: now,
              actor: persona,
              note: `Status updated to ${STATUS_LABELS[status]}.`,
            },
            ...inc.history,
          ],
        };
      })
    );
    const msg = `${incidentId} marked ${STATUS_LABELS[status]}.`;
    setLastActionMessage(msg);
    showToast(msg, 'success');
  };

  const handleSaveNotes = (incidentId: string, notes: string) => {
    const now = new Date().toISOString();
    setIncidents((prev) =>
      prev.map((inc) =>
        inc.id === incidentId
          ? {
              ...inc,
              callNotes: notes,
              updatedAt: now,
              history: [
                {
                  id: makeHistoryId(),
                  time: now,
                  actor: persona,
                  note: 'Updated simulated voice call notes.',
                },
                ...inc.history,
              ],
            }
          : inc
      )
    );
    const msg = `Call notes saved for ${incidentId}.`;
    setLastActionMessage(msg);
    showToast(msg, 'success');
  };

  const handleCallStateChange = (
    incidentId: string,
    callStatus: EccIncident['callStatus'],
    note: string
  ) => {
    const now = new Date().toISOString();
    setIncidents((prev) =>
      prev.map((inc) =>
        inc.id === incidentId
          ? {
              ...inc,
              callStatus,
              updatedAt: now,
              history: [{ id: makeHistoryId(), time: now, actor: persona, note }, ...inc.history],
            }
          : inc
      )
    );
    setLastActionMessage(`${incidentId}: ${note}`);
  };

  const handleDeleteIncident = (incidentId: string) => {
    setIncidents((prev) => prev.filter((inc) => inc.id !== incidentId));
    const msg = `Deleted incident ${incidentId}.`;
    setLastActionMessage(msg);
    showToast(msg, 'info');
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#050B16] text-[#E8EEF7]">
      {/* TOP HEADER */}
      <Header
        persona={persona}
        onPersonaChange={(p) => {
          setPersona(p);
          setLastActionMessage(`Switched active persona to ${p}.`);
        }}
        activeMode={activeMode}
        onModeChange={setActiveMode}
        activeCalls={kpis.activeCalls}
        criticalCount={kpis.criticalCount}
        operatorLoadPct={kpis.operatorLoadPct}
        humanActive={kpis.humanActive}
        operatorsRequired={kpis.operatorsRequired}
        assignedCount={kpis.assignedCount}
        onRefresh={handleRefresh}
      />

      {/* SIMULATION TOOLBAR */}
      <SimulationToolbar
        activeMode={activeMode}
        replaceExisting={replaceExisting}
        onReplaceExistingChange={setReplaceExisting}
        onSimulateDisaster={handleSimulateDisaster}
        onSimulateWorldCup={handleSimulateWorldCup}
        onClearAll={handleClearAll}
        onRefresh={handleRefresh}
        onResetView={handleResetView}
        lastActionMessage={lastActionMessage}
      />

      {/* MOBILE / TABLET PANE SWITCHER */}
      <div
        role="tablist"
        aria-label="Workspace pane switcher"
        className="grid shrink-0 grid-cols-3 border-b border-[#1D2B40] bg-[#0B1423] lg:hidden"
      >
        {(
          [
            { key: 'incidents', label: `Incidents (${filteredIncidents.length})` },
            { key: 'map', label: 'Map' },
            { key: 'details', label: 'Details' },
          ] as Array<{ key: MobilePane; label: string }>
        ).map((tab) => {
          const active = mobilePane === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMobilePane(tab.key)}
              className={`border-b-2 px-2 py-2 font-mono text-[10px] font-semibold tracking-wider transition-colors ${
                active
                  ? 'border-[#16C7F4] bg-[#111D30] text-[#E8EEF7]'
                  : 'border-transparent text-[#8292A8]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* MAIN 3-PANEL WORKSPACE (Desktop: 20% / ~59% / 21%) */}
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT: INCIDENT QUEUE (20%) */}
        <div
          className={`h-full min-h-0 w-full shrink-0 lg:block lg:w-[20%] lg:min-w-[260px] lg:max-w-[360px] ${
            mobilePane === 'incidents' ? 'block' : 'hidden'
          }`}
        >
          <IncidentQueue
            incidents={filteredIncidents}
            operators={DEMO_OPERATORS}
            selectedId={selectedId}
            onSelect={handleSelectIncident}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            modeFilter={activeMode}
            onModeFilterChange={setActiveMode}
            urgencyFilter={urgencyFilter}
            onUrgencyFilterChange={setUrgencyFilter}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            operatorFilter={operatorFilter}
            onOperatorFilterChange={setOperatorFilter}
          />
        </div>

        {/* CENTER: LIVE KOLKATA DISASTER MAP (~59%) */}
        <div
          className={`isolate relative h-full min-h-0 min-w-0 flex-1 overflow-hidden lg:block ${
            mobilePane === 'map' ? 'block' : 'hidden'
          }`}
        >
          <DisasterMap
            incidents={filteredIncidents}
            responders={DEMO_RESPONDERS}
            selectedId={selectedId}
            onSelectIncident={handleSelectIncident}
            layers={layers}
            onToggleLayer={handleToggleLayer}
            resetTrigger={resetTrigger}
          />
        </div>

        {/* RIGHT: INCIDENT INTELLIGENCE (21%) */}
        <div
          className={`h-full min-h-0 w-full shrink-0 lg:block lg:w-[21%] lg:min-w-[275px] lg:max-w-[380px] ${
            mobilePane === 'details' ? 'block' : 'hidden'
          }`}
        >
          <IncidentDetails
            incident={selectedIncident}
            operators={DEMO_OPERATORS}
            onAssignOperator={handleAssignOperator}
            onStatusChange={handleStatusChange}
            onSaveNotes={handleSaveNotes}
            onCallStateChange={handleCallStateChange}
            onDeleteIncident={handleDeleteIncident}
          />
        </div>
      </main>
    </div>
  );
};
