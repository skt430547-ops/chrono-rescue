import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  Phone,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { getIntegrationStatuses, PRIMARY_RESCUE_CONTACT } from '../config/env';
import { useRescueStore } from '../hooks/useRescueStore';
import {
  fetchSupabaseStatus,
  syncIncidentsToSupabase,
  type SupabaseStatusResponse,
} from '../services/supabaseClient';
import { MapTileStyle } from '../types/rescue';
import { copyToClipboard } from '../utils/clipboard';
import { useToast } from '../components/ToastProvider';
import { triggerFileDownload } from '../utils/formatters';
import { getSupabaseAuthConfigStatus } from '../lib/auth';

export const SettingsPage: React.FC = () => {
  const {
    settings,
    eccIncidents,
    incidents,
    resources,
    updateSettings,
    resetDemoData,
    exportAllDataJson,
    autoRefreshEnabled,
    setAutoRefreshEnabled,
  } = useRescueStore();
  const { showToast } = useToast();

  const [coordinatorName, setCoordinatorName] = useState(settings.coordinatorName);
  const [coordinatorRole, setCoordinatorRole] = useState(settings.coordinatorRole);
  const [regionName, setRegionName] = useState(settings.regionName);
  const [mapTileStyle, setMapTileStyle] = useState<MapTileStyle>(settings.mapTileStyle);
  const [showDemoBanner, setShowDemoBanner] = useState(settings.showDemoBanner);
  const [confirmReset, setConfirmReset] = useState(false);
  const [copiedContact, setCopiedContact] = useState(false);
  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseStatusResponse>({
    configured: false,
    table: 'ecc_incidents',
    mode: 'local_fallback',
  });
  const [syncingSupabase, setSyncingSupabase] = useState(false);
  const integrations = getIntegrationStatuses();
  const authConfigStatus = getSupabaseAuthConfigStatus();

  useEffect(() => {
    let active = true;
    void fetchSupabaseStatus().then((status) => {
      if (active) setSupabaseStatus(status);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSyncToSupabase = async () => {
    setSyncingSupabase(true);
    const res = await syncIncidentsToSupabase(eccIncidents, false);
    setSyncingSupabase(false);
    if (res.ok) {
      showToast(`Synced ${res.synced} ECC incidents to Supabase.`, 'success');
    } else {
      showToast(res.error ?? 'Supabase sync failed.', 'error');
    }
  };

  const handleCopyContact = async () => {
    if (!PRIMARY_RESCUE_CONTACT.phone) return;
    const ok = await copyToClipboard(PRIMARY_RESCUE_CONTACT.phone);
    if (ok) {
      setCopiedContact(true);
      showToast(`Copied ${PRIMARY_RESCUE_CONTACT.name}'s phone number.`, 'success');
      window.setTimeout(() => setCopiedContact(false), 1800);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      coordinatorName: coordinatorName.trim() || PRIMARY_RESCUE_CONTACT.name,
      coordinatorRole: coordinatorRole.trim() || PRIMARY_RESCUE_CONTACT.role,
      regionName: regionName.trim() || 'Kolkata Metropolitan Sector (Demo)',
      mapTileStyle,
      showDemoBanner,
      autoRefreshDisplay: autoRefreshEnabled,
    });
    setAutoRefreshEnabled(autoRefreshEnabled);
    showToast('Workspace preferences saved locally.', 'success');
  };

  const handleExport = () => {
    triggerFileDownload(
      'chrono-rescue-kolkata-backup.json',
      exportAllDataJson(),
      'application/json;charset=utf-8'
    );
    showToast('Downloaded JSON snapshot of unified Kolkata queue.', 'success');
  };

  const handleReset = () => {
    resetDemoData();
    setCoordinatorName(PRIMARY_RESCUE_CONTACT.name);
    setCoordinatorRole(PRIMARY_RESCUE_CONTACT.role);
    setRegionName('Kolkata Metropolitan Sector (Demo)');
    setMapTileStyle('dark');
    setShowDemoBanner(true);
    setConfirmReset(false);
    showToast('Unified Kolkata queue restored to default sample records.', 'info');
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
          By default, this app persists data in your browser&apos;s localStorage and works with zero API keys. Optional map, geocoding, routing, and AI proxy settings are documented in <code className="font-mono text-xs text-slate-200">.env.example</code>.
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

      {/* Primary Rescue Team Contact Card */}
      <div className="rounded-xl border border-[#20D6A0]/35 bg-[#081A1D] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] font-semibold tracking-wider text-[#20D6A0]">
              PRIMARY RESCUE TEAM CONTACT
            </p>
            <h2 className="mt-1 font-display text-lg font-semibold text-[#E8EEF7]">
              {PRIMARY_RESCUE_CONTACT.name}
            </h2>
            <p className="mt-0.5 font-mono text-sm text-[#58DAF9]">
              {PRIMARY_RESCUE_CONTACT.displayPhone}
            </p>
          </div>
          {PRIMARY_RESCUE_CONTACT.telHref && (
            <div className="flex gap-2">
              <a
                href={PRIMARY_RESCUE_CONTACT.telHref}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#20D6A0]/45 bg-[#20D6A0]/15 px-4 text-sm font-semibold text-[#20D6A0] hover:bg-[#20D6A0]/25"
              >
                <Phone className="h-4 w-4" aria-hidden="true" />
                Call
              </a>
              <button
                type="button"
                onClick={handleCopyContact}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#1D2B40] bg-[#0B1423] px-4 text-sm font-medium text-[#E8EEF7] hover:bg-[#111D30]"
              >
                {copiedContact ? <Check className="h-4 w-4 text-[#20D6A0]" /> : <Copy className="h-4 w-4" />}
                {copiedContact ? 'Copied' : 'Copy Number'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Server-Side Supabase Persistence Panel */}
      <div className="rounded-xl border border-[#1D2B40] bg-[#0B1423] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Database className="h-5 w-5 text-[#20D6A0]" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-[#E8EEF7]">
                Supabase Server Sync
              </h2>
            </div>
            <p className="mt-1 text-sm text-[#8292A8]">
              Running zero-config in{' '}
              <code className="font-mono text-xs text-[#CBD5E1]">
                {authConfigStatus.configured ? 'Supabase Auth' : 'Demo / Local'}
              </code>{' '}
              mode. Optionally connect a free Supabase project using{' '}
              <code className="font-mono text-xs text-[#CBD5E1]">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono text-xs text-[#CBD5E1]">VITE_SUPABASE_ANON_KEY</code> in{' '}
              <code className="font-mono text-xs text-[#CBD5E1]">.env</code>.
            </p>
            {authConfigStatus.configNote && (
              <p className="mt-1.5 text-xs text-[#94A3B8]">
                Note: {authConfigStatus.configNote} Demo / Local Mode remains active.
              </p>
            )}
          </div>
          <span
            className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
              supabaseStatus.configured
                ? 'border-[#20D6A0]/40 bg-[#20D6A0]/12 text-[#20D6A0]'
                : 'border-[#F5CE55]/40 bg-[#F5CE55]/12 text-[#F7DA78]'
            }`}
          >
            {supabaseStatus.configured ? 'Connected' : 'Local Fallback'}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#1D2B40] pt-4 text-xs text-[#8292A8]">
          <span>
            Target table: <code className="font-mono text-[#CBD5E1]">public.{supabaseStatus.table}</code>{' '}
            (schema in <code className="font-mono text-[#CBD5E1]">supabase/schema.sql</code>)
          </span>
          <button
            type="button"
            disabled={!supabaseStatus.configured || syncingSupabase}
            onClick={handleSyncToSupabase}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#16C7F4]/40 bg-[#16C7F4]/12 px-3 text-xs font-semibold text-[#58DAF9] hover:bg-[#16C7F4]/22 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncingSupabase ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {syncingSupabase ? 'Syncing...' : 'Sync ECC Queue to Supabase'}
          </button>
        </div>
      </div>

      {/* Runtime Environment & Integration Audit */}
      <div className="rounded-xl border border-[#1D2B40] bg-[#0B1423] p-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#16C7F4]" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-[#E8EEF7]">
            Map &amp; Integration Status
          </h2>
        </div>
        <p className="mt-1 text-sm text-[#8292A8]">
          Read-only runtime status loaded from optional <code className="font-mono text-xs text-[#CBD5E1]">VITE_*</code> environment variables. Secret API keys are never displayed.
        </p>

        <div className="mt-4 divide-y divide-[#1D2B40]">
          {integrations.map((item) => (
            <div key={item.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
              <div>
                <p className="text-sm font-medium text-[#E8EEF7]">{item.label}</p>
                <p className="text-xs text-[#8292A8]">{item.detail}</p>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                  item.status === 'Active'
                    ? 'border-[#20D6A0]/40 bg-[#20D6A0]/12 text-[#20D6A0]'
                    : item.status === 'Zero-Key Fallback' || item.status === 'Local Engine'
                    ? 'border-[#16C7F4]/40 bg-[#16C7F4]/12 text-[#58DAF9]'
                    : 'border-[#1D2B40] bg-[#111D30] text-[#8292A8]'
                }`}
              >
                {item.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
