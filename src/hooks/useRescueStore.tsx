import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { INITIAL_INCIDENTS, INITIAL_RESOURCES, INITIAL_SETTINGS } from '../data/demoData';
import { AppSettings, Incident, IncidentStatus, ReliefResource, ResourceStatus } from '../types/rescue';

const STORAGE_KEY_INCIDENTS = 'chrono_rescue_incidents_v1';
const STORAGE_KEY_RESOURCES = 'chrono_rescue_resources_v1';
const STORAGE_KEY_SETTINGS = 'chrono_rescue_settings_v1';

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

interface NewResourceInput
  extends Omit<ReliefResource, 'id' | 'lastUpdated'> {}

interface RescueStoreValue {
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
  const [incidents, setIncidents] = useState<Incident[]>(() =>
    readStorage<Incident[]>(STORAGE_KEY_INCIDENTS, INITIAL_INCIDENTS)
  );
  const [resources, setResources] = useState<ReliefResource[]>(() =>
    readStorage<ReliefResource[]>(STORAGE_KEY_RESOURCES, INITIAL_RESOURCES)
  );
  const [settings, setSettings] = useState<AppSettings>(() =>
    readStorage<AppSettings>(STORAGE_KEY_SETTINGS, INITIAL_SETTINGS)
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_INCIDENTS, JSON.stringify(incidents));
    } catch {
      // Ignore storage quota issues in demo mode
    }
  }, [incidents]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_RESOURCES, JSON.stringify(resources));
    } catch {
      // Ignore storage quota issues in demo mode
    }
  }, [resources]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
    } catch {
      // Ignore storage quota issues in demo mode
    }
  }, [settings]);

  const addIncident = (input: NewIncidentInput): Incident => {
    const maxNum = incidents.reduce((max, inc) => {
      const m = inc.id.match(/CR-(\d+)/);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 2414);
    const nowIso = new Date().toISOString();
    const created: Incident = {
      ...input,
      id: `CR-${maxNum + 1}`,
      reportedAt: nowIso,
      updatedAt: nowIso,
      isDemo: true,
    };
    setIncidents((prev) => [created, ...prev]);
    return created;
  };

  const updateIncidentStatus = (
    id: string,
    status: IncidentStatus,
    assignedTeam?: string,
    notes?: string
  ) => {
    setIncidents((prev) =>
      prev.map((inc) =>
        inc.id === id
          ? {
              ...inc,
              status,
              assignedTeam: assignedTeam !== undefined ? assignedTeam : inc.assignedTeam,
              notes: notes !== undefined ? notes : inc.notes,
              updatedAt: new Date().toISOString(),
            }
          : inc
      )
    );
  };

  const deleteIncident = (id: string) => {
    setIncidents((prev) => prev.filter((inc) => inc.id !== id));
  };

  const addResource = (input: NewResourceInput): ReliefResource => {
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
  };

  const updateResource = (id: string, patch: Partial<Omit<ReliefResource, 'id'>>) => {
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
  };

  const deleteResource = (id: string) => {
    setResources((prev) => prev.filter((res) => res.id !== id));
  };

  const updateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const resetDemoData = () => {
    setIncidents(INITIAL_INCIDENTS);
    setResources(INITIAL_RESOURCES);
    setSettings(INITIAL_SETTINGS);
    try {
      window.localStorage.removeItem(STORAGE_KEY_INCIDENTS);
      window.localStorage.removeItem(STORAGE_KEY_RESOURCES);
      window.localStorage.removeItem(STORAGE_KEY_SETTINGS);
    } catch {
      // ignore
    }
  };

  const exportAllDataJson = () =>
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        notice: 'DEMO DATA exported from CHRONO RESCUE local browser storage',
        incidents,
        resources,
        settings,
      },
      null,
      2
    );

  const value = useMemo<RescueStoreValue>(
    () => ({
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
    [incidents, resources, settings]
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
