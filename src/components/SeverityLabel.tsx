import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { IncidentStatus, ResourceStatus, Severity } from '../types/rescue';

export const SEVERITY_META: Record<
  Severity,
  { label: string; color: string; textClass: string; bgSoft: string; hex: string }
> = {
  critical: {
    label: 'Critical',
    color: 'text-red-400',
    textClass: 'text-red-400',
    bgSoft: 'bg-red-500/12',
    hex: '#EF4444',
  },
  high: {
    label: 'High',
    color: 'text-orange-400',
    textClass: 'text-orange-400',
    bgSoft: 'bg-orange-500/12',
    hex: '#F97316',
  },
  moderate: {
    label: 'Moderate',
    color: 'text-amber-400',
    textClass: 'text-amber-400',
    bgSoft: 'bg-amber-500/12',
    hex: '#EAB308',
  },
  low: {
    label: 'Low',
    color: 'text-sky-400',
    textClass: 'text-sky-400',
    bgSoft: 'bg-sky-500/12',
    hex: '#38BDF8',
  },
};

export const STATUS_META: Record<IncidentStatus, { label: string; textClass: string }> = {
  reported: { label: 'Reported', textClass: 'text-slate-300' },
  verified: { label: 'Verified', textClass: 'text-blue-400' },
  dispatched: { label: 'Dispatched', textClass: 'text-orange-400' },
  in_progress: { label: 'In Progress', textClass: 'text-amber-300' },
  resolved: { label: 'Resolved', textClass: 'text-green-400' },
};

export const RESOURCE_STATUS_META: Record<ResourceStatus, { label: string; textClass: string }> = {
  adequate: { label: 'Adequate', textClass: 'text-green-400' },
  low_stock: { label: 'Low Stock', textClass: 'text-orange-400' },
  critical: { label: 'Critical', textClass: 'text-red-400' },
  depleted: { label: 'Depleted', textClass: 'text-red-500' },
};

/** Unboxed semantic label pairing icon + explicit text so status never relies on color alone */
export const SeverityLabel: React.FC<{ severity: Severity }> = ({ severity }) => {
  const meta = SEVERITY_META[severity];
  const Icon =
    severity === 'critical'
      ? AlertCircle
      : severity === 'high'
      ? AlertTriangle
      : severity === 'moderate'
      ? Info
      : CheckCircle2;

  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold ${meta.textClass}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
};

export const StatusLabel: React.FC<{ status: IncidentStatus }> = ({ status }) => {
  const meta = STATUS_META[status];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium ${meta.textClass}`}>
      {status === 'resolved' && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      <span>{meta.label}</span>
    </span>
  );
};

export const ResourceStatusLabel: React.FC<{ status: ResourceStatus }> = ({ status }) => {
  const meta = RESOURCE_STATUS_META[status];
  return (
    <span className={`whitespace-nowrap text-xs font-semibold ${meta.textClass}`}>
      {meta.label}
    </span>
  );
};
