import React, { useState } from 'react';
import { Download, RotateCcw, Save } from 'lucide-react';
import { useRescueStore } from '../hooks/useRescueStore';
import { MapTileStyle } from '../types/rescue';
import { useToast } from '../components/ToastProvider';
import { triggerFileDownload } from '../utils/formatters';

export const SettingsPage: React.FC = () => {
  const { settings, incidents, resources, updateSettings, resetDemoData, exportAllDataJson } = useRescueStore();
  const { showToast } = useToast();

  const [coordinatorName, setCoordinatorName] = useState(settings.coordinatorName);
  const [coordinatorRole, setCoordinatorRole] = useState(settings.coordinatorRole);
  const [regionName, setRegionName] = useState(settings.regionName);
  const [mapTileStyle, setMapTileStyle] = useState<MapTileStyle>(settings.mapTileStyle);
  const [showDemoBanner, setShowDemoBanner] = useState(settings.showDemoBanner);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      coordinatorName: coordinatorName.trim() || 'Operations Coordinator',
      coordinatorRole: coordinatorRole.trim() || 'Duty Lead',
      regionName: regionName.trim() || 'Coastal Sector (Demo)',
      mapTileStyle,
      showDemoBanner,
    });
    showToast('Workspace preferences saved locally.', 'success');
  };

  const handleExport = () => {
    triggerFileDownload(
      'chrono-rescue-demo-backup.json',
      exportAllDataJson(),
      'application/json;charset=utf-8'
    );
    showToast('Downloaded JSON snapshot of local demo data.', 'success');
  };

  const handleReset = () => {
    resetDemoData();
    setCoordinatorName('Elena Vance');
    setCoordinatorRole('Operations Coordinator');
    setRegionName('Bay Harbor Coastal Sector (Demo)');
    setMapTileStyle('dark');
    setShowDemoBanner(true);
    setConfirmReset(false);
    showToast('Demo data restored to initial sample records.', 'info');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <form
        onSubmit={handleSave}
        className="space-y-6 rounded-xl border border-[#1F304A] bg-[#111C2E] p-6"
      >
        <div>
          <h2 className="font-display text-lg font-semibold text-white">Workspace Preferences</h2>
          <p className="mt-1 text-sm text-slate-400">
            Configure coordinator display details and default OpenStreetMap tile rendering.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="set-name" className="block text-xs font-medium text-slate-300">
              Coordinator Name
            </label>
            <input
              id="set-name"
              type="text"
              value={coordinatorName}
              onChange={(e) => setCoordinatorName(e.target.value)}
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 text-sm text-white focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="set-role" className="block text-xs font-medium text-slate-300">
              Role Title
            </label>
            <input
              id="set-role"
              type="text"
              value={coordinatorRole}
              onChange={(e) => setCoordinatorRole(e.target.value)}
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 text-sm text-white focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="set-region" className="block text-xs font-medium text-slate-300">
              Active Sector Label
            </label>
            <input
              id="set-region"
              type="text"
              value={regionName}
              onChange={(e) => setRegionName(e.target.value)}
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 text-sm text-white focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="set-tiles" className="block text-xs font-medium text-slate-300">
              Default Map Basemap
            </label>
            <select
              id="set-tiles"
              value={mapTileStyle}
              onChange={(e) => setMapTileStyle(e.target.value as MapTileStyle)}
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 text-sm text-white focus:border-blue-500 focus:outline-none"
            >
              <option value="dark">Dark Canvas (CARTO + OSM)</option>
              <option value="osm">OpenStreetMap Standard</option>
            </select>
          </div>

          <div className="flex items-end pb-2">
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-slate-200">
              <input
                type="checkbox"
                checked={showDemoBanner}
                onChange={(e) => setShowDemoBanner(e.target.checked)}
                className="h-4 w-4 rounded border-[#1F304A] bg-[#080F1C] text-blue-600 focus:ring-blue-500"
              />
              Show Demo Data notice bar
            </label>
          </div>
        </div>

        <div className="flex justify-end border-t border-[#1F304A] pt-5">
          <button
            type="submit"
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-500"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            Save Preferences
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-[#1F304A] bg-[#111C2E] p-6">
        <h2 className="font-display text-lg font-semibold text-white">Local Demo Storage</h2>
        <p className="mt-1 text-sm text-slate-400">
          This prototype persists all data exclusively inside your browser&apos;s localStorage without any backend or external API keys.
        </p>

        <dl className="mt-5 grid grid-cols-2 gap-4 border-y border-[#1F304A] py-4 text-sm">
          <div>
            <dt className="text-xs text-slate-400">Stored Incidents</dt>
            <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-white">{incidents.length}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-400">Stored Resources</dt>
            <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-white">{resources.length}</dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#1F304A] bg-[#080F1C] px-4 text-sm font-medium text-slate-200 hover:bg-[#17253B] hover:text-white"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export Data (JSON)
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-red-500/35 px-4 text-sm font-medium text-red-400 hover:bg-red-500/10"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reset Demo Data
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[42px] rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-500"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[42px] rounded-lg border border-[#1F304A] px-3 text-sm text-slate-300 hover:bg-[#17253B]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
