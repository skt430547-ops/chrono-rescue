import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { INITIAL_RESOURCES, INITIAL_SETTINGS } from '../data/demoData';
import { INITIAL_ECC_INCIDENTS } from '../ecc/demoData';
import { KEY_ECC_INCIDENTS, loadEccIncidents, saveEccIncidents } from '../ecc/storage';
import { EccIncident } from '../ecc/types';
import {
  eccToLegacyIncident,
  legacyInputToEccIncident,
  mapLegacyStatusToEcc,
} from '../ecc/unifiedAdapter';
import {
  deleteSupabaseIncident,
  fetchSupabaseIncidents,
  fetchSupabaseStatus,
  patchSupabaseIncident,
  syncIncidentsToSupabase,
  upsertSupabaseIncident,
} from '../services/supabaseClient';
import { AppSettings, Incident, IncidentStatus, ReliefResource, ResourceStatus } from '../types/rescue';

const STORAGE_KEY_RESOURCES = 'chrono_rescue_resources_v1';
const STORAGE_KEY_SETTINGS = 'chrono_rescue_settings_v1';
const BROADCAST_CHANNEL_NAME = 'chrono-rescue-unified-sync';

export function computeResourceStatus(available: number, minThreshold: number): ResourceStatus {
  if (available <= 0) return 'depleted';
  if (available < minThreshold * 0.5) return 'critical';
  if (available < minThreshold) return 'low_stock';
  return 'adequate';
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface NewIncidentInput
  extends Omit<Incident, 'id' | 'reportedAt' | 'updatedAt' | 'isDemo'> {}

interface NewResourceInput extends Omit<ReliefResource, 'id' | 'lastUpdated'> {}

interface RescueStoreValue {
  // Unified Kolkata ECC live queue (single source of truth)
  eccIncidents: EccIncident[];
  setEccIncidentsState: (next: EccIncident[], opts?: { syncSupabase?: boolean; replaceAll?: boolean }) => void;
  addEccIncident: (incident: EccIncident) => void;
  updateEccIncident: (
    id: string,
    updater: (prev: EccIncident) => EccIncident,
    supabasePatch?: Partial<
      Pick<
        EccIncident,
        'status' | 'callStatus' | 'assignedOperatorId' | 'assignedResponderId' | 'callNotes' | 'history'
      >
    >
  ) => void;
  deleteEccIncident: (id: string) => void;
  refreshUnifiedQueue: () => Promise<{ count: number; source: 'supabase' | 'local' | 'restored' }>;

  // Sync metadata
  supabaseConnected: boolean;
  autoRefreshEnabled: boolean;
  setAutoRefreshEnabled: (enabled: boolean) => void;
  lastSyncedAt: string | null;

  // Legacy-compatible views & mutations backed by the SAME Kolkata queue
  incidents: Incident[];
  resources: ReliefResource[];
  settings: AppSettings;
  addIncident: (input: NewIncidentInput) => Incident;
  updateIncidentStatus: (id: string, status: IncidentStatus, assignedTeam?: string, notes?: string) => void;
  deleteIncident: (id: string) => void;
  addResource: (input: NewResourceInput) => ReliefResource;
  updateResource: (id: string, patch: Partial<Omit<ReliefResource, 'id'>>) => void;
  deleteResource: (id: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  resetDemoData: () => void;
  exportAllDataJson: () => string;
}

const RescueStoreContext = createContext<RescueStoreValue | null>(null);

export const RescueStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [eccIncidents, setEccIncidents] = useState<EccIncident[]>(() => loadEccIncidents());
  const [resources, setResources] = useState<ReliefResource[]>(() =>
    readStorage<ReliefResource[]>(STORAGE_KEY_RESOURCES, INITIAL_RESOURCES)
  );
  const [settings, setSettings] = useState<AppSettings>(() =>
    readStorage<AppSettings>(STORAGE_KEY_SETTINGS, INITIAL_SETTINGS)
  );
  const [supabaseConnected, setSupabaseConnected] = useState(false);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => new Date().toISOString());

  const channelRef = useRef<BroadcastChannel | null>(null);
  const ignoreBroadcastRef = useRef(false);

  const broadcastUpdate = useCallback((next: EccIncident[]) => {
    try {
      channelRef.current?.postMessage({ type: 'INCIDENTS_UPDATED', incidents: next });
    } catch {
      // Ignore if BroadcastChannel unsupported
    }
  }, []);

  // Cross-tab instant sync (BroadcastChannel + storage event fallback)
  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        ch.onmessage = (event: MessageEvent<{ type?: string; incidents?: EccIncident[] }>) => {
          if (event.data?.type === 'INCIDENTS_UPDATED' && Array.isArray(event.data.incidents)) {
            ignoreBroadcastRef.current = true;
            setEccIncidents(event.data.incidents);
            setLastSyncedAt(new Date().toISOString());
          }
        };
        channelRef.current = ch;
      } catch {
        // Ignore
      }
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY_ECC_INCIDENTS && e.newValue) {
        const refreshed = loadEccIncidents();
        ignoreBroadcastRef.current = true;
        setEccIncidents(refreshed);
        setLastSyncedAt(new Date().toISOString());
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('storage', onStorage);
      channelRef.current?.close();
      channelRef.current = null;
    };
  }, []);

  // Detect optional server-side Supabase integration on mount
  useEffect(() => {
    let active = true;
    (async () => {
      const status = await fetchSupabaseStatus();
      if (!active || !status.configured) return;
      setSupabaseConnected(true);

      const remote = await fetchSupabaseIncidents();
      if (!active || !remote) return;

      if (remote.length > 0) {
        ignoreBroadcastRef.current = true;
        setEccIncidents(remote);
        setLastSyncedAt(new Date().toISOString());
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Persist ECC queue to localStorage + broadcast to other open tabs
  useEffect(() => {
    saveEccIncidents(eccIncidents);
    if (ignoreBroadcastRef.current) {
      ignoreBroadcastRef.current = false;
    } else {
      broadcastUpdate(eccIncidents);
    }
  }, [eccIncidents, broadcastUpdate]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_RESOURCES, JSON.stringify(resources));
    } catch {
      // Ignore storage quota issues
    }
  }, [resources]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
    } catch {
      // Ignore storage quota issues
    }
  }, [settings]);

  const refreshUnifiedQueue = useCallback(async (): Promise<{
    count: number;
    source: 'supabase' | 'local' | 'restored';
  }> => {
    if (supabaseConnected) {
      const remote = await fetchSupabaseIncidents();
      if (remote) {
        ignoreBroadcastRef.current = true;
        setEccIncidents(remote);
        setLastSyncedAt(new Date().toISOString());
        return { count: remote.length, source: 'supabase' };
      }
    }

    const stored = loadEccIncidents();
    if (stored.length === 0) {
      setEccIncidents(INITIAL_ECC_INCIDENTS);
      setLastSyncedAt(new Date().toISOString());
      return { count: INITIAL_ECC_INCIDENTS.length, source: 'restored' };
    }
    ignoreBroadcastRef.current = true;
    setEccIncidents(stored);
    setLastSyncedAt(new Date().toISOString());
    return { count: stored.length, source: 'local' };
  }, [supabaseConnected]);

  // Live auto-refresh polling (every 15s when enabled and Supabase is connected)
  useEffect(() => {
    if (!autoRefreshEnabled) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (supabaseConnected) {
        void refreshUnifiedQueue();
      } else {
        setLastSyncedAt(new Date().toISOString());
      }
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [autoRefreshEnabled, supabaseConnected, refreshUnifiedQueue]);

  const setEccIncidentsState = useCallback(
    (next: EccIncident[], opts?: { syncSupabase?: boolean; replaceAll?: boolean }) => {
      setEccIncidents(next);
      setLastSyncedAt(new Date().toISOString());
      if (supabaseConnected && opts?.syncSupabase) {
        void syncIncidentsToSupabase(next, Boolean(opts.replaceAll));
      }
    },
    [supabaseConnected]
  );

  const addEccIncident = useCallback(
    (incident: EccIncident) => {
      setEccIncidents((prev) => [incident, ...prev]);
      setLastSyncedAt(new Date().toISOString());
      if (supabaseConnected) {
        void upsertSupabaseIncident(incident);
      }
    },
    [supabaseConnected]
  );

  const updateEccIncident = useCallback(
    (
      id: string,
      updater: (prev: EccIncident) => EccIncident,
      supabasePatch?: Partial<
        Pick<
          EccIncident,
          'status' | 'callStatus' | 'assignedOperatorId' | 'assignedResponderId' | 'callNotes' | 'history'
        >
      >
    ) => {
      setEccIncidents((prev) => prev.map((inc) => (inc.id === id ? updater(inc) : inc)));
      setLastSyncedAt(new Date().toISOString());
      if (supabaseConnected && supabasePatch) {
        void patchSupabaseIncident(id, supabasePatch);
      }
    },
    [supabaseConnected]
  );

  const deleteEccIncident = useCallback(
    (id: string) => {
      setEccIncidents((prev) => prev.filter((inc) => inc.id !== id));
      setLastSyncedAt(new Date().toISOString());
      if (supabaseConnected) {
        void deleteSupabaseIncident(id);
      }
    },
    [supabaseConnected]
  );

  // Derived legacy-compatible array for secondary pages
  const incidents = useMemo<Incident[]>(
    () => eccIncidents.map(eccToLegacyIncident),
    [eccIncidents]
  );

  const addIncident = useCallback(
    (input: NewIncidentInput): Incident => {
      const suffix = `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 4)}`.toUpperCase();
      const id = `SOS-${suffix}`;
      const eccCreated = legacyInputToEccIncident(input, id);
      addEccIncident(eccCreated);
      return eccToLegacyIncident(eccCreated);
    },
    [addEccIncident]
  );

  const updateIncidentStatus = useCallback(
    (id: string, status: IncidentStatus, assignedTeam?: string, notes?: string) => {
      const eccStatus = mapLegacyStatusToEcc(status);
      const nowIso = new Date().toISOString();
      setEccIncidents((prev) =>
        prev.map((inc) => {
          if (inc.id !== id) return inc;
          const noteText = [
            `Status updated to ${status.replace('_', ' ')}.`,
            assignedTeam ? `Assigned: ${assignedTeam}.` : '',
            notes ? notes : '',
          ]
            .filter(Boolean)
            .join(' ');
          const updated: EccIncident = {
            ...inc,
            status: eccStatus,
            callStatus: eccStatus === 'resolved' ? 'Call Ended' : inc.callStatus,
            callNotes: notes !== undefined ? notes : inc.callNotes,
            updatedAt: nowIso,
            history: [
              {
                id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                time: nowIso,
                actor: settings.coordinatorName || 'Dispatcher',
                note: noteText,
              },
              ...inc.history,
            ],
          };
          if (supabaseConnected) {
            void patchSupabaseIncident(id, {
              status: updated.status,
              callStatus: updated.callStatus,
              callNotes: updated.callNotes,
              history: updated.history,
            });
          }
          return updated;
        })
      );
      setLastSyncedAt(nowIso);
    },
    [settings.coordinatorName, supabaseConnected]
  );

  const deleteIncident = useCallback(
    (id: string) => {
      deleteEccIncident(id);
    },
    [deleteEccIncident]
  );

  const addResource = useCallback(
    (input: NewResourceInput): ReliefResource => {
      const maxNum = resources.reduce((max, res) => {
        const m = res.id.match(/RES-(\d+)/);
        return m ? Math.max(max, Number(m[1])) : max;
      }, 111);
      const created: ReliefResource = {
        ...input,
        id: `RES-${maxNum + 1}`,
        lastUpdated: new Date().toISOString(),
      };
      setResources((prev) => [created, ...prev]);
      return created;
    },
    [resources]
  );

  const updateResource = useCallback((id: string, patch: Partial<Omit<ReliefResource, 'id'>>) => {
    setResources((prev) =>
      prev.map((res) =>
        res.id === id
          ? {
              ...res,
              ...patch,
              lastUpdated: new Date().toISOString(),
            }
          : res
      )
    );
  }, []);

  const deleteResource = useCallback((id: string) => {
    setResources((prev) => prev.filter((res) => res.id !== id));
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetDemoData = useCallback(() => {
    setEccIncidents(INITIAL_ECC_INCIDENTS);
    setResources(INITIAL_RESOURCES);
    setSettings(INITIAL_SETTINGS);
    setLastSyncedAt(new Date().toISOString());
    try {
      window.localStorage.removeItem(KEY_ECC_INCIDENTS);
      window.localStorage.removeItem(STORAGE_KEY_RESOURCES);
      window.localStorage.removeItem(STORAGE_KEY_SETTINGS);
    } catch {
      // ignore
    }
    if (supabaseConnected) {
      void syncIncidentsToSupabase(INITIAL_ECC_INCIDENTS, true);
    }
  }, [supabaseConnected]);

  const exportAllDataJson = useCallback(
    () =>
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          notice: 'Unified Kolkata CHRONO RESCUE queue exported from local store',
          eccIncidents,
          resources,
          settings,
        },
        null,
        2
      ),
    [eccIncidents, resources, settings]
  );

  const value = useMemo<RescueStoreValue>(
    () => ({
      eccIncidents,
      setEccIncidentsState,
      addEccIncident,
      updateEccIncident,
      deleteEccIncident,
      refreshUnifiedQueue,
      supabaseConnected,
      autoRefreshEnabled,
      setAutoRefreshEnabled,
      lastSyncedAt,
      incidents,
      resources,
      settings,
      addIncident,
      updateIncidentStatus,
      deleteIncident,
      addResource,
      updateResource,
      deleteResource,
      updateSettings,
      resetDemoData,
      exportAllDataJson,
    }),
    [
      eccIncidents,
      setEccIncidentsState,
      addEccIncident,
      updateEccIncident,
      deleteEccIncident,
      refreshUnifiedQueue,
      supabaseConnected,
      autoRefreshEnabled,
      lastSyncedAt,
      incidents,
      resources,
      settings,
      addIncident,
      updateIncidentStatus,
      deleteIncident,
      addResource,
      updateResource,
      deleteResource,
      updateSettings,
      resetDemoData,
      exportAllDataJson,
    ]
  );

  return <RescueStoreContext.Provider value={value}>{children}</RescueStoreContext.Provider>;
};

export function useRescueStore(): RescueStoreValue {
  const ctx = useContext(RescueStoreContext);
  if (!ctx) {
    throw new Error('useRescueStore must be used inside RescueStoreProvider');
  }
  return ctx;
}
