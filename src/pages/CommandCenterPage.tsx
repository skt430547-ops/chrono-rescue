import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BLOCKED_ROADS,
  DEMO_OPERATORS,
  DEMO_RESPONDERS,
  DISASTER_SIM_PACK,
  DISASTER_ZONES,
  WORLD_CUP_SIM_PACK,
} from '../ecc/demoData';
import {
  NearestResponderMatch,
  RouteResult,
  distanceKm,
  findNearestRescueUnit,
  resolveResponderForIncident,
} from '../ecc/geoUtils';
import {
  subscribeLiveLocations,
  type PublicLiveLocation,
} from '../services/liveLocationClient';
import {
  DateDisplayConfig,
  loadDateDisplayConfig,
  saveDateDisplayConfig,
} from '../ecc/dateDisplay';
import {
  loadBlockedRoads,
  loadDisasterZones,
  loadEccLayers,
  loadEccPersona,
  saveBlockedRoads,
  saveDisasterZones,
  saveEccLayers,
  saveEccPersona,
} from '../ecc/storage';
import {
  EccBlockedRoad,
  EccDisasterZone,
  EccIncident,
  EccMapLayersState,
  EccPersona,
  EccResponderUnit,
  EccStatus,
} from '../ecc/types';
import { Header, ModeFilterTab } from '../components/ecc/Header';
import { SimulationToolbar } from '../components/ecc/SimulationToolbar';
import { IncidentQueue } from '../components/ecc/IncidentQueue';
import { DisasterMap } from '../components/ecc/DisasterMap';
import { IncidentDetails } from '../components/ecc/IncidentDetails';
import { STATUS_LABELS } from '../components/ecc/StatusBadge';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { useToast } from '../components/ToastProvider';
import { useRescueStore } from '../hooks/useRescueStore';

type MobilePane = 'incidents' | 'map' | 'details';

const makeHistoryId = () => `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

function mergeSimulationPack(
  current: EccIncident[],
  pack: EccIncident[],
  replaceExisting: boolean
): { next: EccIncident[]; addedCount: number } {
  // Keep every frozen incident object, timestamp, ID, coordinate, and history entry untouched.
  const frozenPack = pack.map((item) => ({ ...item }));

  if (replaceExisting) {
    return { next: frozenPack, addedCount: frozenPack.length };
  }

  const existingIds = new Set(current.map((i) => i.id));
  const fresh = frozenPack.filter((item) => !existingIds.has(item.id));

  if (fresh.length > 0) {
    return { next: [...fresh, ...current], addedCount: fresh.length };
  }

  // Pack incidents are already present — return existing array unchanged (no re-seeding or timestamp mutation).
  return { next: current, addedCount: 0 };
}

export const CommandCenterPage: React.FC = () => {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    eccIncidents: incidents,
    setEccIncidentsState,
    addEccIncident,
    updateEccIncident,
    deleteEccIncident,
    refreshUnifiedQueue,
    supabaseConnected,
    autoRefreshEnabled,
    setAutoRefreshEnabled,
  } = useRescueStore();

  const [layers, setLayers] = useState<EccMapLayersState>(() => loadEccLayers());
  const [persona, setPersona] = useState<EccPersona>(() => loadEccPersona());
  const [disasterZones, setDisasterZones] = useState<EccDisasterZone[]>(() => loadDisasterZones());
  const [blockedRoads, setBlockedRoads] = useState<EccBlockedRoad[]>(() => loadBlockedRoads());
  const [responders, setResponders] = useState<EccResponderUnit[]>(() => DEMO_RESPONDERS);
  const [liveLocations, setLiveLocations] = useState<PublicLiveLocation[]>([]);
  const [simulatingMovement, setSimulatingMovement] = useState(false);
  const [dateDisplay, setDateDisplay] = useState<DateDisplayConfig>(() => loadDateDisplayConfig());

  // Subscribe to real-time live user & rescue-team GPS updates over SSE
  useEffect(() => {
    const unsubscribe = subscribeLiveLocations({
      onSnapshot: (list) => setLiveLocations(list),
      onUpdated: (loc) => {
        setLiveLocations((prev) => {
          const idx = prev.findIndex((p) => p.clientId === loc.clientId);
          if (idx === -1) return [loc, ...prev];
          const next = prev.slice();
          next[idx] = loc;
          return next;
        });
      },
      onRemoved: (clientId) => {
        setLiveLocations((prev) => prev.filter((p) => p.clientId !== clientId));
      },
    });
    return unsubscribe;
  }, []);

  // Merge real live GPS-sharing rescue teams with static station directory
  const combinedResponders = useMemo<EccResponderUnit[]>(() => {
    const liveTeams: EccResponderUnit[] = liveLocations
      .filter((loc) => loc.role === 'rescue_team')
      .map((loc) => {
        const mappedType: EccResponderUnit['type'] =
          loc.teamType === 'Fire' ||
          loc.teamType === 'Medical' ||
          loc.teamType === 'Flood Rescue' ||
          loc.teamType === 'Crowd Control' ||
          loc.teamType === 'Utility'
            ? loc.teamType
            : 'Flood Rescue';
        return {
          id: loc.clientId,
          name: loc.displayName,
          type: mappedType,
          status: 'Active',
          latitude: loc.latitude,
          longitude: loc.longitude,
          locationName:
            loc.address?.shortName ||
            `${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`,
          region: [loc.address?.city, loc.address?.district, loc.address?.state]
            .filter(Boolean)
            .join(', '),
          phone: loc.phone,
          isLiveGps: true,
          accuracy: loc.accuracy,
          updatedAt: loc.updatedAt,
        };
      });
    return [...liveTeams, ...responders];
  }, [liveLocations, responders]);

  const [activeMode, setActiveMode] = useState<ModeFilterTab>('all');
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [urgencyFilter, setUrgencyFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [operatorFilter, setOperatorFilter] = useState('all');

  const [selectedId, setSelectedId] = useState<string | null>(() => incidents[0]?.id ?? null);
  const [activeRouteInfo, setActiveRouteInfo] = useState<{
    incidentId: string;
    match: NearestResponderMatch;
    route: RouteResult;
  } | null>(null);
  const [mobilePane, setMobilePane] = useState<MobilePane>('map');
  const [resetTrigger, setResetTrigger] = useState(0);
  const [lastActionMessage, setLastActionMessage] = useState(
    'Ready · Universal live map & queue active'
  );

  // Auto-select incident when navigated with ?select=<id> (e.g., from Report SOS)
  useEffect(() => {
    const requested = searchParams.get('select');
    if (!requested) return;
    if (incidents.some((i) => i.id === requested)) {
      setSelectedId(requested);
      setLayers((prev) => (prev.routeLines ? prev : { ...prev, routeLines: true }));
      setLastActionMessage(`Focused SOS ${requested} and active rescue route.`);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('select');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams, incidents]);

  // Persist layers, persona, and custom map overlays
  useEffect(() => {
    saveEccLayers(layers);
  }, [layers]);

  useEffect(() => {
    saveEccPersona(persona);
  }, [persona]);

  useEffect(() => {
    saveDisasterZones(disasterZones);
  }, [disasterZones]);

  useEffect(() => {
    saveBlockedRoads(blockedRoads);
  }, [blockedRoads]);

  useEffect(() => {
    saveDateDisplayConfig(dateDisplay);
  }, [dateDisplay]);

  // Keep selectedId valid if incidents are removed
  useEffect(() => {
    if (selectedId && !incidents.some((i) => i.id === selectedId)) {
      setSelectedId(incidents[0]?.id ?? null);
    }
  }, [incidents, selectedId]);

  // Simulate responder unit movement smoothly toward assigned/dispatched incidents
  useEffect(() => {
    if (!simulatingMovement) return;
    const timer = window.setInterval(() => {
      setResponders((prevUnits) =>
        prevUnits.map((unit) => {
          const targetInc =
            incidents.find(
              (inc) => inc.status !== 'resolved' && inc.assignedResponderId === unit.id
            ) ??
            incidents.find(
              (inc) =>
                inc.status === 'dispatched' &&
                resolveResponderForIncident(inc, prevUnits)?.unit.id === unit.id
            );

          if (!targetInc) return unit;

          const dKm = distanceKm(
            unit.latitude,
            unit.longitude,
            targetInc.latitude,
            targetInc.longitude
          );
          if (dKm <= 0.12) {
            return { ...unit, status: 'Active' };
          }

          // Move ~14% of remaining distance (min step ~0.001 deg) toward incident
          const stepFactor = Math.min(0.25, Math.max(0.1, 0.35 / Math.max(dKm, 0.4)));
          const nextLat = unit.latitude + (targetInc.latitude - unit.latitude) * stepFactor;
          const nextLng = unit.longitude + (targetInc.longitude - unit.longitude) * stepFactor;

          return {
            ...unit,
            latitude: Number(nextLat.toFixed(5)),
            longitude: Number(nextLng.toFixed(5)),
            status: 'En Route',
          };
        })
      );
    }, 1200);

    return () => window.clearInterval(timer);
  }, [simulatingMovement, incidents]);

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
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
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
    if (addedCount > 0 || replaceExisting) {
      setEccIncidentsState(next, { syncSupabase: true, replaceAll: replaceExisting });
      setSelectedId(next[0]?.id ?? null);
    }
    setActiveMode('all');
    const msg =
      addedCount === 0 && !replaceExisting
        ? 'Disaster simulation incidents already loaded (timestamps unchanged).'
        : replaceExisting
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
    if (addedCount > 0 || replaceExisting) {
      setEccIncidentsState(next, { syncSupabase: true, replaceAll: replaceExisting });
      setSelectedId(next[0]?.id ?? null);
    }
    setActiveMode('all');
    const msg =
      addedCount === 0 && !replaceExisting
        ? 'World Cup simulation incidents already loaded (timestamps unchanged).'
        : replaceExisting
        ? `World Cup simulation replaced queue with ${addedCount} incidents.`
        : `World Cup simulation added ${addedCount} event incidents.`;
    setLastActionMessage(msg);
    showToast(msg, 'info');
  };

  const handleClearAll = () => {
    setEccIncidentsState([], { syncSupabase: true, replaceAll: true });
    setSelectedId(null);
    const msg = 'All incidents cleared from unified queue.';
    setLastActionMessage(msg);
    showToast(msg, 'info');
  };

  const handleRefresh = () => {
    void (async () => {
      const res = await refreshUnifiedQueue();
      const msg =
        res.source === 'supabase'
          ? `Synced ${res.count} incidents from Supabase.`
          : res.source === 'restored'
          ? `Restored ${res.count} default Kolkata incidents.`
          : `Refreshed ${res.count} incidents from unified queue.`;
      setLastActionMessage(msg);
      showToast(msg, 'success');
    })();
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
    setLastActionMessage('Map centered on Kolkata & filters cleared.');
  };

  const handleAssignOperator = (
    incidentId: string,
    operatorId: string,
    mode: 'assign' | 'transfer'
  ) => {
    const op = DEMO_OPERATORS.find((o) => o.id === operatorId);
    const now = new Date().toISOString();
    const target = incidents.find((i) => i.id === incidentId);
    const note =
      mode === 'assign'
        ? `Assigned to ${op?.name ?? operatorId} (${op?.role ?? 'Operator'}).`
        : `Transferred to ${op?.name ?? operatorId} (${op?.role ?? 'Operator'}).`;
    const nextHistory = [{ id: makeHistoryId(), time: now, actor: persona, note }, ...(target?.history ?? [])];
    const nextStatus: EccStatus =
      mode === 'transfer'
        ? 'transferring'
        : target?.status === 'queued'
        ? 'dispatched'
        : target?.status ?? 'dispatched';
    const nextCallStatus =
      mode === 'transfer' ? 'Transferring To Operator' : target?.callStatus ?? 'Active Call';

    updateEccIncident(
      incidentId,
      (inc) => ({
        ...inc,
        assignedOperatorId: operatorId,
        status: nextStatus,
        callStatus: nextCallStatus,
        updatedAt: now,
        history: nextHistory,
      }),
      {
        assignedOperatorId: operatorId,
        status: nextStatus,
        callStatus: nextCallStatus,
        history: nextHistory,
      }
    );

    const msg = `${mode === 'assign' ? 'Assigned' : 'Transferred'} ${incidentId} to ${op?.name ?? operatorId}.`;
    setLastActionMessage(msg);
    showToast(msg, 'success');
  };

  const handleDispatchResponder = (incidentId: string, responderId: string) => {
    const unit = combinedResponders.find((r) => r.id === responderId);
    const target = incidents.find((i) => i.id === incidentId);
    if (!unit || !target) return;

    const now = new Date().toISOString();
    const km = distanceKm(unit.latitude, unit.longitude, target.latitude, target.longitude);
    const note = `Dispatched ${unit.name}${unit.isLiveGps ? ' (LIVE GPS)' : ''} (${km.toFixed(1)} km away). Live route active.`;
    const nextHistory = [{ id: makeHistoryId(), time: now, actor: persona, note }, ...target.history];

    if (!unit.isLiveGps) {
      setResponders((prev) =>
        prev.map((r) => (r.id === responderId ? { ...r, status: 'En Route', assignedIncidentId: incidentId } : r))
      );
    }

    updateEccIncident(
      incidentId,
      (inc) => ({
        ...inc,
        assignedResponderId: responderId,
        status: inc.status === 'resolved' ? 'resolved' : 'dispatched',
        updatedAt: now,
        history: nextHistory,
      }),
      {
        status: target.status === 'resolved' ? 'resolved' : 'dispatched',
        history: nextHistory,
      }
    );

    setLayers((prev) => (prev.routeLines ? prev : { ...prev, routeLines: true }));
    const msg = `Dispatched ${unit.name} to ${incidentId} (${km.toFixed(1)} km).`;
    setLastActionMessage(msg);
    showToast(msg, 'success');
  };

  const handleStatusChange = (incidentId: string, status: EccStatus) => {
    const now = new Date().toISOString();
    const target = incidents.find((i) => i.id === incidentId);
    const nextHistory = [
      {
        id: makeHistoryId(),
        time: now,
        actor: persona,
        note: `Status updated to ${STATUS_LABELS[status]}.`,
      },
      ...(target?.history ?? []),
    ];
    const nextCallStatus = status === 'resolved' ? 'Call Ended' : target?.callStatus ?? 'Active Call';

    updateEccIncident(
      incidentId,
      (inc) => ({
        ...inc,
        status,
        callStatus: nextCallStatus,
        updatedAt: now,
        history: nextHistory,
      }),
      {
        status,
        callStatus: nextCallStatus,
        history: nextHistory,
      }
    );

    const msg = `${incidentId} marked ${STATUS_LABELS[status]}.`;
    setLastActionMessage(msg);
    showToast(msg, 'success');
  };

  const handleSaveNotes = (incidentId: string, notes: string) => {
    const now = new Date().toISOString();
    const target = incidents.find((i) => i.id === incidentId);
    const nextHistory = [
      {
        id: makeHistoryId(),
        time: now,
        actor: persona,
        note: 'Updated voice call notes.',
      },
      ...(target?.history ?? []),
    ];

    updateEccIncident(
      incidentId,
      (inc) => ({
        ...inc,
        callNotes: notes,
        updatedAt: now,
        history: nextHistory,
      }),
      { callNotes: notes, history: nextHistory }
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
    const target = incidents.find((i) => i.id === incidentId);
    const nextHistory = [{ id: makeHistoryId(), time: now, actor: persona, note }, ...(target?.history ?? [])];

    updateEccIncident(
      incidentId,
      (inc) => ({
        ...inc,
        callStatus,
        updatedAt: now,
        history: nextHistory,
      }),
      { callStatus, history: nextHistory }
    );
    setLastActionMessage(`${incidentId}: ${note}`);
  };

  const handleDeleteIncident = (incidentId: string) => {
    deleteEccIncident(incidentId);
    const msg = `Deleted incident ${incidentId}.`;
    setLastActionMessage(msg);
    showToast(msg, 'info');
  };

  const handleCreateSosAtLocation = useCallback(
    (lat: number, lng: number, address: string) => {
      try {
        const now = new Date().toISOString();
        const nearest = findNearestRescueUnit(lat, lng, combinedResponders);
        const id = `SOS-${Date.now().toString().slice(-4)}`;
        const newIncident: EccIncident = {
          id,
          title: `Field SOS — ${address}`,
          description: `Live SOS pin logged directly from map coordinates (${lat.toFixed(4)}, ${lng.toFixed(
            4
          )}).${
            nearest
              ? ` Auto-assigned nearest rescue team: ${nearest.unit.name} (${nearest.km.toFixed(1)} km away).`
              : ''
          }`,
          mode: 'normal',
          category: 'Rescue Request',
          isEmergency: true,
          severity: 'high',
          status: 'dispatched',
          callStatus: 'Active Call',
          aiActive: true,
          locationName: address,
          latitude: lat,
          longitude: lng,
          createdAt: now,
          updatedAt: now,
          callerName: 'Live GPS Caller',
          assignedResponderId: nearest?.unit.id,
          callNotes: '',
          isSimulated: true,
          history: [
            {
              id: makeHistoryId(),
              time: now,
              actor: persona,
              note: `Logged SOS at ${address} (${lat.toFixed(4)}, ${lng.toFixed(4)}).`,
            },
            ...(nearest
              ? [
                  {
                    id: makeHistoryId(),
                    time: now,
                    actor: 'Auto-Dispatch',
                    note: `Nearest team assigned: ${nearest.unit.name} (${nearest.km.toFixed(
                      1
                    )} km · ETA ${nearest.etaMin} min).`,
                  },
                ]
              : []),
          ],
        };

        addEccIncident(newIncident);
        setSelectedId(newIncident.id);
        setLayers((prev) => (prev.routeLines ? prev : { ...prev, routeLines: true }));
        const msg = nearest
          ? `Logged ${id} at ${address} · Nearest team: ${nearest.unit.name} (${nearest.km.toFixed(1)} km).`
          : `Logged ${id} at ${address}.`;
        setLastActionMessage(msg);
        showToast(msg, 'success');
      } catch (err) {
        console.error('[CommandCenter] Failed to log SOS from map pin:', err);
        showToast('Could not log SOS at this pin. Please retry or use the Report SOS page.', 'error');
      }
    },
    [addEccIncident, persona, combinedResponders, showToast]
  );

  // Overlay editing handlers
  const handleAddZone = (zone: EccDisasterZone) => {
    setDisasterZones((prev) => [zone, ...prev]);
    setLayers((prev) => (prev.disasterZones ? prev : { ...prev, disasterZones: true }));
    showToast(`Saved disaster zone "${zone.name}".`, 'success');
    setLastActionMessage(`Added disaster zone: ${zone.name}`);
  };

  const handleUpdateZoneName = (id: string, name: string) => {
    setDisasterZones((prev) => prev.map((z) => (z.id === id ? { ...z, name } : z)));
    showToast('Disaster zone renamed.', 'success');
  };

  const handleDeleteZone = (id: string) => {
    setDisasterZones((prev) => prev.filter((z) => z.id !== id));
    showToast('Disaster zone removed.', 'info');
  };

  const handleAddRoad = (road: EccBlockedRoad) => {
    setBlockedRoads((prev) => [road, ...prev]);
    setLayers((prev) => (prev.blockedRoads ? prev : { ...prev, blockedRoads: true }));
    showToast(`Saved blocked road "${road.name}".`, 'success');
    setLastActionMessage(`Added blocked road: ${road.name}`);
  };

  const handleUpdateRoadName = (id: string, name: string) => {
    setBlockedRoads((prev) => prev.map((r) => (r.id === id ? { ...r, name } : r)));
    showToast('Blocked road renamed.', 'success');
  };

  const handleDeleteRoad = (id: string) => {
    setBlockedRoads((prev) => prev.filter((r) => r.id !== id));
    showToast('Blocked road removed.', 'info');
  };

  const handleResetOverlays = () => {
    setDisasterZones(DISASTER_ZONES);
    setBlockedRoads(BLOCKED_ROADS);
    setResponders(DEMO_RESPONDERS);
    setSimulatingMovement(false);
    showToast('Restored default Kolkata zones, roads, and unit positions.', 'info');
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#080c12] text-[#E8EEF7]">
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
        supabaseConnected={supabaseConnected}
        autoRefreshEnabled={autoRefreshEnabled}
      />

      {/* OPERATIONS CONTROLS TOOLBAR */}
      <SimulationToolbar
        activeMode={activeMode}
        replaceExisting={replaceExisting}
        onReplaceExistingChange={setReplaceExisting}
        simulatingMovement={simulatingMovement}
        onToggleSimMovement={() => {
          setSimulatingMovement((v) => {
            const next = !v;
            setLastActionMessage(
              next
                ? 'Simulating live responder movement along active routes.'
                : 'Responder movement simulation paused.'
            );
            return next;
          });
        }}
        autoRefreshEnabled={autoRefreshEnabled}
        onToggleAutoRefresh={() => setAutoRefreshEnabled(!autoRefreshEnabled)}
        onSimulateDisaster={handleSimulateDisaster}
        onSimulateWorldCup={handleSimulateWorldCup}
        onClearAll={handleClearAll}
        onRefresh={handleRefresh}
        onResetView={handleResetView}
        lastActionMessage={lastActionMessage}
        dateDisplay={dateDisplay}
        onDateDisplayChange={setDateDisplay}
      />

      {/* MOBILE / TABLET PANE SWITCHER */}
      <div
        role="tablist"
        aria-label="Workspace pane switcher"
        className="grid shrink-0 grid-cols-3 border-b border-[#1e293b] bg-[#0f1722] lg:hidden"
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
            dateDisplay={dateDisplay}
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

        {/* CENTER: UNIVERSAL LIVE RESCUE MAP (~59%) */}
        <div
          className={`isolate relative h-full min-h-[420px] min-w-0 flex-1 overflow-hidden lg:block ${
            mobilePane === 'map' ? 'block' : 'hidden'
          }`}
        >
          <ErrorBoundary
            compact
            fallbackTitle="Map view encountered an error"
            fallbackDescription="The live rescue map failed to render. Your incident queue and saved dispatch contacts are unaffected."
          >
            <DisasterMap
              incidents={filteredIncidents}
              responders={combinedResponders}
              liveLocations={liveLocations}
              disasterZones={disasterZones}
              blockedRoads={blockedRoads}
              onAddZone={handleAddZone}
              onUpdateZoneName={handleUpdateZoneName}
              onDeleteZone={handleDeleteZone}
              onAddRoad={handleAddRoad}
              onUpdateRoadName={handleUpdateRoadName}
              onDeleteRoad={handleDeleteRoad}
              onResetOverlays={handleResetOverlays}
              selectedId={selectedId}
              onSelectIncident={handleSelectIncident}
              layers={layers}
              onToggleLayer={handleToggleLayer}
              resetTrigger={resetTrigger}
              onCreateSosAtLocation={handleCreateSosAtLocation}
              onRouteInfoChange={setActiveRouteInfo}
            />
          </ErrorBoundary>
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
            responders={combinedResponders}
            dateDisplay={dateDisplay}
            activeRouteInfo={activeRouteInfo}
            onAssignOperator={handleAssignOperator}
            onDispatchResponder={handleDispatchResponder}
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
