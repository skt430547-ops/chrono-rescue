import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Eye, MapPin, Plus, Search } from 'lucide-react';
import { ZONES } from '../data/demoData';
import { useRescueStore } from '../hooks/useRescueStore';
import { Incident, IncidentStatus } from '../types/rescue';
import { SeverityLabel, STATUS_META } from '../components/SeverityLabel';
import { IncidentDetailDrawer } from '../components/IncidentDetailDrawer';
import { useToast } from '../components/ToastProvider';
import { formatRelativeTime, triggerFileDownload } from '../utils/formatters';

const STATUS_OPTIONS: IncidentStatus[] = ['reported', 'verified', 'dispatched', 'in_progress', 'resolved'];

export const IncidentsPage: React.FC = () => {
  const { incidents, updateIncidentStatus, deleteIncident } = useRescueStore();
  const { showToast } = useToast();

  const [query, setQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [zoneFilter, setZoneFilter] = useState('All Zones');
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return incidents.filter((inc) => {
      if (severityFilter !== 'all' && inc.severity !== severityFilter) return false;
      if (statusFilter !== 'all' && inc.status !== statusFilter) return false;
      if (zoneFilter !== 'All Zones' && inc.zone !== zoneFilter) return false;
      if (!q) return true;
      return (
        inc.id.toLowerCase().includes(q) ||
        inc.title.toLowerCase().includes(q) ||
        inc.locationName.toLowerCase().includes(q) ||
        inc.category.toLowerCase().includes(q) ||
        inc.reporterName.toLowerCase().includes(q)
      );
    });
  }, [incidents, query, severityFilter, statusFilter, zoneFilter]);

  const exportCsv = () => {
    const headers = ['ID', 'Title', 'Category', 'Severity', 'Status', 'Zone', 'Location', 'Lat', 'Lng', 'Affected', 'Reporter', 'ReportedAt'];
    const escape = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = filtered.map((i) =>
      [i.id, i.title, i.category, i.severity, i.status, i.zone, i.locationName, i.latitude, i.longitude, i.affectedPeople, i.reporterName, i.reportedAt]
        .map(escape)
        .join(',')
    );
    triggerFileDownload('chrono-rescue-incidents-demo.csv', [headers.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
    showToast(`Exported ${filtered.length} incident records to CSV.`, 'success');
  };

  return (
    <div className="space-y-5">
      {/* Search and Filter Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#1F304A] bg-[#111C2E] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ID, title, location..."
              aria-label="Search incidents"
              className="min-h-[40px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] pr-3 pl-9 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="min-h-[40px] rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="moderate">Moderate</option>
            <option value="low">Low</option>
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[40px] rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {STATUS_META[opt].label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by zone"
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="min-h-[40px] rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
          >
            {ZONES.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#1F304A] bg-[#080F1C] px-3.5 text-xs font-medium text-slate-200 hover:bg-[#17253B]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
          <Link
            to="/report-sos"
            className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-500"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New SOS
          </Link>
        </div>
      </div>

      {/* Responsive Table */}
      <div className="overflow-hidden rounded-xl border border-[#1F304A] bg-[#111C2E]">
        <div className="flex items-center justify-between border-b border-[#1F304A] px-5 py-3 text-xs text-slate-400">
          <span>
            Showing <strong className="font-mono tabular-nums text-white">{filtered.length}</strong> of{' '}
            <strong className="font-mono tabular-nums text-white">{incidents.length}</strong> incidents
          </span>
          <span>Inline status updates persist automatically</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#1F304A] text-xs font-medium text-slate-400">
                <th className="px-5 py-3">ID</th>
                <th className="px-4 py-3">Title & Location</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3 text-right">Affected</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Reported</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F304A]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-sm text-slate-400">
                    No incidents match your search and filter criteria.
                  </td>
                </tr>
              ) : (
                filtered.map((inc) => (
                  <tr key={inc.id} className="transition-colors hover:bg-[#152238]">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs tabular-nums text-slate-300">
                      {inc.id}
                    </td>
                    <td className="max-w-[300px] px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => setSelectedIncident(inc)}
                        className="text-left font-medium text-slate-100 hover:text-blue-300"
                      >
                        {inc.title}
                      </button>
                      <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-400">
                        <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{inc.locationName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{inc.zone}</span>
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-300">{inc.category}</td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <SeverityLabel severity={inc.severity} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-200">
                      {inc.affectedPeople}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <select
                        aria-label={`Update status for ${inc.id}`}
                        value={inc.status}
                        onChange={(e) => {
                          const next = e.target.value as IncidentStatus;
                          updateIncidentStatus(inc.id, next);
                          showToast(`${inc.id} status set to ${STATUS_META[next].label}.`, 'success');
                        }}
                        className={`min-h-[34px] rounded-md border border-[#1F304A] bg-[#080F1C] px-2 text-xs font-medium focus:border-blue-500 focus:outline-none ${STATUS_META[inc.status].textClass}`}
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt} className="text-slate-100">
                            {STATUS_META[opt].label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-400">
                      {formatRelativeTime(inc.reportedAt)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedIncident(inc)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#1F304A] bg-[#080F1C] px-2.5 text-xs font-medium text-slate-200 hover:bg-[#17253B] hover:text-white"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Details
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <IncidentDetailDrawer
        incident={selectedIncident}
        onClose={() => setSelectedIncident(null)}
        onUpdateStatus={(id, status, team, notes) => {
          updateIncidentStatus(id, status, team, notes);
          showToast(`Updated ${id} to ${STATUS_META[status].label}.`, 'success');
        }}
        onDelete={(id) => {
          deleteIncident(id);
          showToast(`Removed record ${id}.`, 'info');
        }}
      />
    </div>
  );
};
