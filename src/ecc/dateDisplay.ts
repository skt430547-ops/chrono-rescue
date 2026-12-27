export type DateDisplayFormat =
  | 'short'
  | '24h'
  | 'iso'
  | 'ist'
  | 'date_only'
  | 'time_only';

export type DateDisplayStyle = 'mono' | 'cyan' | 'amber' | 'pill' | 'bright';

export interface DateDisplayConfig {
  format: DateDisplayFormat;
  style: DateDisplayStyle;
  showIcon: boolean;
  overrideLabel: string;
}

export const KEY_DATE_DISPLAY_PREFS = 'chrono_ecc_date_display_prefs_v1';

export const DEFAULT_DATE_DISPLAY: DateDisplayConfig = {
  format: 'short',
  style: 'mono',
  showIcon: false,
  overrideLabel: '',
};

export const DATE_FORMAT_OPTIONS: Array<{
  key: DateDisplayFormat;
  label: string;
  shortLabel: string;
}> = [
  { key: 'short', label: 'Short (12h)', shortLabel: '12h' },
  { key: '24h', label: '24-Hour', shortLabel: '24h' },
  { key: 'iso', label: 'ISO-8601', shortLabel: 'ISO' },
  { key: 'ist', label: 'IST (Kolkata)', shortLabel: 'IST' },
  { key: 'date_only', label: 'Date Only', shortLabel: 'Date' },
  { key: 'time_only', label: 'Time Only', shortLabel: 'Time' },
];

export const DATE_STYLE_OPTIONS: Array<{
  key: DateDisplayStyle;
  label: string;
}> = [
  { key: 'mono', label: 'Mono' },
  { key: 'cyan', label: 'Cyan' },
  { key: 'amber', label: 'Amber' },
  { key: 'pill', label: 'Pill' },
  { key: 'bright', label: 'Bright' },
];

export function loadDateDisplayConfig(): DateDisplayConfig {
  try {
    const raw = window.localStorage.getItem(KEY_DATE_DISPLAY_PREFS);
    if (!raw) return DEFAULT_DATE_DISPLAY;
    const parsed = JSON.parse(raw) as Partial<DateDisplayConfig>;
    const validFormats: DateDisplayFormat[] = [
      'short',
      '24h',
      'iso',
      'ist',
      'date_only',
      'time_only',
    ];
    const validStyles: DateDisplayStyle[] = ['mono', 'cyan', 'amber', 'pill', 'bright'];
    return {
      format:
        parsed.format && validFormats.includes(parsed.format)
          ? parsed.format
          : DEFAULT_DATE_DISPLAY.format,
      style:
        parsed.style && validStyles.includes(parsed.style)
          ? parsed.style
          : DEFAULT_DATE_DISPLAY.style,
      showIcon: Boolean(parsed.showIcon),
      overrideLabel: typeof parsed.overrideLabel === 'string' ? parsed.overrideLabel : '',
    };
  } catch {
    return DEFAULT_DATE_DISPLAY;
  }
}

export function saveDateDisplayConfig(config: DateDisplayConfig) {
  try {
    window.localStorage.setItem(KEY_DATE_DISPLAY_PREFS, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Pure render-time formatter.
 * Never mutates the underlying incident object or calls Date.now() / current clock.
 */
export function formatEccDisplayDate(iso: string, config: DateDisplayConfig): string {
  const override = config.overrideLabel.trim();
  if (override) {
    return override;
  }

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }

  switch (config.format) {
    case '24h':
      return date.toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    case 'iso': {
      const y = date.getUTCFullYear();
      const m = String(date.getUTCMonth() + 1).padStart(2, '0');
      const d = String(date.getUTCDate()).padStart(2, '0');
      const hh = String(date.getUTCHours()).padStart(2, '0');
      const mm = String(date.getUTCMinutes()).padStart(2, '0');
      return `${y}-${m}-${d} ${hh}:${mm}Z`;
    }
    case 'ist':
      return `${date.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })} IST`;
    case 'date_only':
      return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    case 'time_only':
      return date.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      });
    case 'short':
    default:
      return date.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
  }
}

export function getDateDisplayClassName(style: DateDisplayStyle): string {
  switch (style) {
    case 'cyan':
      return 'font-mono text-[9px] tabular-nums text-[#58DAF9]';
    case 'amber':
      return 'font-mono text-[9px] tabular-nums text-[#F5CE55]';
    case 'pill':
      return 'rounded border border-[#1e293b] bg-[#080c12] px-1.5 py-0.5 font-mono text-[9px] tabular-nums text-[#CBD5E1]';
    case 'bright':
      return 'font-mono text-[9px] font-semibold tabular-nums text-[#E8EEF7]';
    case 'mono':
    default:
      return 'font-mono text-[9px] tabular-nums text-[#8292A8]';
  }
}
