import React from 'react';
import { Clock } from 'lucide-react';
import {
  DEFAULT_DATE_DISPLAY,
  DateDisplayConfig,
  formatEccDisplayDate,
  getDateDisplayClassName,
} from '../../ecc/dateDisplay';
import { EccIncident, EccOperator } from '../../ecc/types';
import { ModeBadge, SEVERITY_COLORS, SeverityBadge, STATUS_LABELS } from './StatusBadge';

interface IncidentCardProps {
  incident: EccIncident;
  operator?: EccOperator;
  isSelected: boolean;
  riskScore: number;
  dateDisplay?: DateDisplayConfig;
  onSelect: () => void;
}

export const IncidentCard: React.FC<IncidentCardProps> = ({
  incident,
  operator,
  isSelected,
  riskScore,
  dateDisplay = DEFAULT_DATE_DISPLAY,
  onSelect,
}) => {
  const sev = SEVERITY_COLORS[incident.severity];
  const isCritical = incident.severity === 'critical' && incident.status !== 'resolved';
  const formattedTime = formatEccDisplayDate(incident.createdAt, dateDisplay);
  const timeClass = getDateDisplayClassName(dateDisplay.style);

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`block w-full rounded-lg border p-2.5 text-left transition-colors duration-150 ${
        isSelected
          ? 'border-[#16C7F4] bg-[#112138]'
          : isCritical
          ? 'border-[#FF4545]/55 bg-[#121220] hover:bg-[#171728]'
          : 'border-[#1e293b] bg-[#0f1722] hover:border-[#334155] hover:bg-[#131e2d]'
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-mono text-[10px] text-[#8292A8]">{incident.id}</span>
          <ModeBadge mode={incident.mode} />
        </div>
        <SeverityBadge severity={incident.severity} />
      </div>

      <p className="mt-1.5 text-[12px] font-semibold leading-snug text-[#E8EEF7]">
        {incident.title}
      </p>
      <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#8292A8]">
        {incident.description}
      </p>

      <div className="mt-2 flex flex-wrap items-center gap-1">
        <span className="rounded border border-white/10 bg-[#152032] px-1.5 py-0.5 text-[9px] font-medium text-[#E8EEF7]">
          {incident.callStatus}
        </span>
        <span className="rounded border border-white/10 bg-[#080c12] px-1.5 py-0.5 text-[9px] text-[#8292A8]">
          {STATUS_LABELS[incident.status]}
        </span>
        <span className="rounded border border-[#16C7F4]/30 bg-[#16C7F4]/10 px-1.5 py-0.5 font-mono text-[9px] tabular-nums text-[#58DAF9]">
          Risk {riskScore}
        </span>
        {incident.aiActive && (
          <span className="rounded border border-[#20D6A0]/35 bg-[#20D6A0]/10 px-1.5 py-0.5 font-mono text-[9px] font-medium text-[#20D6A0]">
            AI active
          </span>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/5 pt-1.5 text-[10px] text-[#8292A8]">
        <span className="truncate">{incident.locationName}</span>
        <span
          title={`Original timestamp: ${incident.createdAt}`}
          className={`inline-flex shrink-0 items-center gap-1 ${timeClass}`}
        >
          {dateDisplay.showIcon && <Clock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />}
          <span>{formattedTime}</span>
        </span>
      </div>

      {operator && (
        <p className="mt-1 truncate font-mono text-[9px]" style={{ color: sev.hex }}>
          Operator: {operator.name}
        </p>
      )}
    </button>
  );
};
