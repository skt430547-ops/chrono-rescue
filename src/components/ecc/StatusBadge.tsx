import React from 'react';
import { EccMode, EccSeverity, EccStatus } from '../../ecc/types';

export const SEVERITY_COLORS: Record<
  EccSeverity,
  { hex: string; label: string; badgeClass: string; borderClass: string }
> = {
  critical: {
    hex: '#FF4545',
    label: 'CRITICAL',
    badgeClass: 'border-[#FF4545]/45 bg-[#FF4545]/15 text-[#FF6B6B]',
    borderClass: 'border-[#FF4545]/50',
  },
  high: {
    hex: '#FF9B42',
    label: 'HIGH',
    badgeClass: 'border-[#FF9B42]/45 bg-[#FF9B42]/15 text-[#FFB067]',
    borderClass: 'border-[#FF9B42]/40',
  },
  medium: {
    hex: '#F5CE55',
    label: 'MEDIUM',
    badgeClass: 'border-[#F5CE55]/40 bg-[#F5CE55]/12 text-[#F7DA78]',
    borderClass: 'border-[#F5CE55]/35',
  },
  normal: {
    hex: '#16C7F4',
    label: 'NORMAL',
    badgeClass: 'border-[#16C7F4]/35 bg-[#16C7F4]/12 text-[#58DAF9]',
    borderClass: 'border-[#1D2B40]',
  },
};

export const MODE_META: Record<EccMode, { label: string; badgeClass: string }> = {
  normal: {
    label: 'NORMAL',
    badgeClass: 'border-[#16C7F4]/35 bg-[#16C7F4]/12 text-[#58DAF9]',
  },
  disaster: {
    label: 'DISASTER',
    badgeClass: 'border-[#FF9B42]/40 bg-[#FF9B42]/15 text-[#FFB067]',
  },
  world_cup: {
    label: 'WORLD CUP',
    badgeClass: 'border-[#C084FC]/40 bg-[#C084FC]/15 text-[#D8B4FE]',
  },
};

export const STATUS_LABELS: Record<EccStatus, string> = {
  active_call: 'Active Call',
  transferring: 'Transferring To Operator',
  queued: 'Queued',
  dispatched: 'Dispatched',
  resolved: 'Resolved',
};

export const SeverityBadge: React.FC<{ severity: EccSeverity }> = ({ severity }) => {
  const cfg = SEVERITY_COLORS[severity];
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wide ${cfg.badgeClass}`}
    >
      {cfg.label}
    </span>
  );
};

export const ModeBadge: React.FC<{ mode: EccMode }> = ({ mode }) => {
  const cfg = MODE_META[mode];
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wide ${cfg.badgeClass}`}
    >
      {cfg.label}
    </span>
  );
};
