import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, MapPin } from 'lucide-react';
import { DEMO_INCIDENT_TREND } from '../data/demoData';
import { computeResourceStatus, useRescueStore } from '../hooks/useRescueStore';
import { Incident, ResourceStatus } from '../types/rescue';
import { ResourceStatusLabel, SEVERITY_META, SeverityLabel, StatusLabel } from '../components/SeverityLabel';
import { IncidentDetailDrawer } from '../components/IncidentDetailDrawer';
import { useToast } from '../components/ToastProvider';
import { formatRelativeTime } from '../utils/formatters';

export const DashboardPage: React.FC = () => {
  const { incidents, resources, updateIncidentStatus, deleteIncident } = useRescueStore();
  const { showToast } = useToast();
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);

  const metrics = useMemo(() => {
    const total = incidents.length;
    const active = incidents.filter((i) => i.status !== 'resolved').length;
    const critical = incidents.filter((i) => i.severity === 'critical' && i.status !== 'resolved').length;
    const resolved = incidents.filter((i) => i.status === 'resolved').length;
    const totalAffected = incidents
      .filter((i) => i.status !== 'resolved')
      .reduce((sum, i) => sum + i.affectedPeople, 0);
    return { total, active, critical, resolved, totalAffected };
  }, [incidents]);

  const priorityData = useMemo(() => {
    const counts = { critical: 0, high: 0, moderate: 0, low: 0 };
    for (const inc of incidents) {
      counts[inc.severity] += 1;
    }
    return [
      { name: 'Critical', count: counts.critical, color: SEVERITY_META.critical.hex },
      { name: 'High', count: counts.high, color: SEVERITY_META.high.hex },
      { name: 'Moderate', count: counts.moderate, color: SEVERITY_META.moderate.hex },
      { name: 'Low', count: counts.low, color: SEVERITY_META.low.hex },
    ];
  }, [incidents]);

  const categorySummary = useMemo(() => {
    const map = new Map<string, number>();
    for (const inc of incidents) {
      map.set(inc.category, (map.get(inc.category) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [incidents]);

  const recentIncidents = useMemo(
    () =>
      [...incidents]
        .sort((a, b) => new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime())
        .slice(0, 6),
    [incidents]
  );

  const resourceByCategory = useMemo(() => {
    const cats = ['Food', 'Drinking Water', 'Medicines', 'Rescue Equipment'] as const;
    return cats.map((cat) => {
      const items = resources.filter((r) => r.category === cat);
      const available = items.reduce((s, r) => s + r.availableQuantity, 0);
      const assigned = items.reduce((s, r) => s + r.assignedQuantity, 0);
      const total = available + assigned || 1;
      const pct = Math.round((available / total) * 100);
      const worstStatus: ResourceStatus = items.some((r) => computeResourceStatus(r.availableQuantity, r.minThreshold) === 'depleted')
        ? 'depleted'
        : items.some((r) => computeResourceStatus(r.availableQuantity, r.minThreshold) === 'critical')
        ? 'critical'
        : items.some((r) => computeResourceStatus(r.availableQuantity, r.minThreshold) === 'low_stock')
        ? 'low_stock'
        : 'adequate';
      return { category: cat, available, assigned, pct, itemCount: items.length, worstStatus };
    });
  }, [resources]);

  const chartTrendData = useMemo(() => {
    // Reflect live demo additions in the final point of the trend series
    return DEMO_INCIDENT_TREND.map((pt, idx) =>
      idx === DEMO_INCIDENT_TREND.length - 1
        ? { ...pt, reported: metrics.total, resolved: metrics.resolved, critical: metrics.critical }
        : pt
    );
  }, [metrics]);

  return (
    <div className="space-y-6">
      {/* KPI strip — single-elevation grid separated by hairline borders */}
      <section aria-label="Key emergency metrics" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[#1F304A] bg-[#111C2E] p-5">
          <p className="text-xs font-medium text-slate-400">Total Emergency Reports</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-white">{metrics.total}</p>
          <p className="mt-2 text-xs text-slate-400">
            <span className="font-mono tabular-nums text-slate-200">{metrics.totalAffected}</span> people affected in open cases
          </p>
        </div>

        <div className="rounded-xl border border-[#1F304A] bg-[#111C2E] p-5">
          <p className="text-xs font-medium text-slate-400">Active Incidents</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-blue-400">{metrics.active}</p>
          <p className="mt-2 text-xs text-slate-400">Awaiting verification, dispatch, or closure</p>
        </div>

        <div className="rounded-xl border border-[#1F304A] bg-[#111C2E] p-5">
          <p className="text-xs font-medium text-slate-400">Critical Emergencies</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-red-400">{metrics.critical}</p>
          <p className="mt-2 text-xs text-slate-400">Immediate life-safety priority open</p>
        </div>

        <div className="rounded-xl border border-[#1F304A] bg-[#111C2E] p-5">
          <p className="text-xs font-medium text-slate-400">Resolved Incidents</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-green-400">{metrics.resolved}</p>
          <p className="mt-2 text-xs text-slate-400">
            <span className="font-mono tabular-nums text-slate-200">
              {metrics.total > 0 ? Math.round((metrics.resolved / metrics.total) * 100) : 0}%
            </span>{' '}
            clearance rate (demo)
          </p>
        </div>
      </section>

      {/* Analytics Row */}
      <section className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-[#1F304A] bg-[#111C2E] p-5 lg:col-span-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-white">Incident Volume & Resolution</h2>
              <p className="mt-0.5 text-xs text-slate-400">Demo operational timeline across current shift</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-blue-500" aria-hidden="true" />
                Reported
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-green-500" aria-hidden="true" />
                Resolved
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-red-500" aria-hidden="true" />
                Critical
              </span>
            </div>
          </div>

          <div className="mt-5 h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartTrendData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="fillReported" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="fillResolved" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22C55E" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#22C55E" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#1F304A" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0C1526',
                    border: '1px solid #263a59',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                />
                <Area type="monotone" dataKey="reported" name="Reported" stroke="#3B82F6" strokeWidth={2} fill="url(#fillReported)" />
                <Area type="monotone" dataKey="resolved" name="Resolved" stroke="#22C55E" strokeWidth={2} fill="url(#fillResolved)" />
                <Area type="monotone" dataKey="critical" name="Critical" stroke="#EF4444" strokeWidth={2} fill="none" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1F304A] bg-[#111C2E] p-5">
          <h2 className="font-display text-base font-semibold text-white">Priority Distribution</h2>
          <p className="mt-0.5 text-xs text-slate-400">Incident count by severity tier</p>

          <div className="mt-5 h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={priorityData} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid stroke="#1F304A" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  contentStyle={{
                    backgroundColor: '#0C1526',
                    border: '1px solid #263a59',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                />
                <Bar dataKey="count" name="Incidents" radius={[4, 4, 0, 0]} maxBarSize={42}>
                  {priorityData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-[#1F304A] pt-3 text-xs">
            {priorityData.map((item) => (
              <div key={item.name} className="flex items-center justify-between">
                <span className="text-slate-300">{item.name}</span>
                <span className="font-mono font-semibold tabular-nums text-white">{item.count}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom Row: Recent SOS Reports + Resource Availability */}
      <section className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-[#1F304A] bg-[#111C2E] lg:col-span-2">
          <div className="flex items-center justify-between gap-4 border-b border-[#1F304A] px-5 py-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">Recent SOS Reports</h2>
              <p className="mt-0.5 text-xs text-slate-400">Select any row to inspect details or update status</p>
            </div>
            <Link
              to="/incidents"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-blue-400 hover:text-blue-300"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#1F304A] text-xs font-medium text-slate-400">
                  <th className="px-5 py-3">ID</th>
                  <th className="px-4 py-3">Incident</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Reported</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F304A]">
                {recentIncidents.map((inc) => (
                  <tr
                    key={inc.id}
                    onClick={() => setSelectedIncident(inc)}
                    className="cursor-pointer transition-colors hover:bg-[#17253B]"
                  >
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs tabular-nums text-slate-300">
                      {inc.id}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-slate-100">{inc.title}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
                        <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{inc.locationName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{inc.zone}</span>
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <SeverityLabel severity={inc.severity} />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusLabel status={inc.status} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right font-mono text-xs tabular-nums text-slate-400">
                      {formatRelativeTime(inc.reportedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-col gap-6">
          <div className="rounded-xl border border-[#1F304A] bg-[#111C2E] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-white">Resource Availability</h2>
              <Link to="/resources" className="text-xs font-medium text-blue-400 hover:text-blue-300">
                Manage
              </Link>
            </div>
            <div className="mt-4 space-y-4">
              {resourceByCategory.map((group) => (
                <div key={group.category}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-200">{group.category}</span>
                    <ResourceStatusLabel status={group.worstStatus} />
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#080F1C]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        group.worstStatus === 'depleted' || group.worstStatus === 'critical'
                          ? 'bg-red-500'
                          : group.worstStatus === 'low_stock'
                          ? 'bg-orange-400'
                          : 'bg-green-500'
                      }`}
                      style={{ width: `${Math.max(4, group.pct)}%` }}
                    />
                  </div>
                  <div className="mt-1 flex justify-between font-mono text-[11px] tabular-nums text-slate-400">
                    <span>{group.available.toLocaleString()} available</span>
                    <span>{group.assigned.toLocaleString()} assigned</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#1F304A] bg-[#111C2E] p-5">
            <h2 className="font-display text-base font-semibold text-white">Top Categories</h2>
            <div className="mt-3 space-y-2.5">
              {categorySummary.map((cat) => (
                <div key={cat.name} className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">{cat.name}</span>
                  <span className="font-mono font-semibold tabular-nums text-white">{cat.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <IncidentDetailDrawer
        incident={selectedIncident}
        onClose={() => setSelectedIncident(null)}
        onUpdateStatus={(id, status, team, notes) => {
          updateIncidentStatus(id, status, team, notes);
          showToast(`Updated ${id} to ${status.replace('_', ' ')}.`, 'success');
        }}
        onDelete={(id) => {
          deleteIncident(id);
          showToast(`Removed record ${id}.`, 'info');
        }}
      />
    </div>
  );
};
