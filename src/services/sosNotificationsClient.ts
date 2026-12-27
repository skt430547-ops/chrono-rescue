export type NotificationChannel = 'whatsapp' | 'sms';
export type SmsProviderKind = 'twilio' | 'msg91';
export type SmsProviderPreference = 'auto' | SmsProviderKind;

export type NotificationDeliveryStatus =
  | 'not_configured'
  | 'failed'
  | 'sent'
  | 'delivered';

export type SosAlertWorkflowStatus = 'new' | 'acknowledged' | 'resolved';

export interface NotificationAttemptLog {
  id: string;
  alertId: string;
  channel: NotificationChannel;
  provider: 'meta_whatsapp' | SmsProviderKind | 'none';
  attempt: number;
  status: NotificationDeliveryStatus;
  httpStatus?: number;
  providerMessageId?: string;
  error?: string;
  note?: string;
  recipientMasked: string;
  isTest: boolean;
  timestamp: string;
}

export interface ChannelDispatchResult {
  channel: NotificationChannel;
  provider: 'meta_whatsapp' | SmsProviderKind | 'none';
  status: NotificationDeliveryStatus;
  configured: boolean;
  recipientMasked: string;
  providerMessageId?: string;
  httpStatus?: number;
  error?: string;
  note?: string;
  attemptCount: number;
  lastAttemptAt: string;
}

export interface SosAlertRecord {
  id: string;
  idempotencyKey?: string;
  submittedAt: string;
  updatedAt: string;
  status: SosAlertWorkflowStatus;
  read: boolean;
  title: string;
  description: string;
  category: string;
  severity: 'critical' | 'high' | 'moderate' | 'low' | 'medium' | 'normal';
  reporterName: string;
  reporterPhone: string;
  reporterWhatsapp: string;
  reporterContactRaw: string;
  locationName: string;
  zone?: string;
  latitude: number;
  longitude: number;
  affectedPeople: number;
  googleMapsUrl: string;
  persistedTo: 'supabase' | 'server_memory';
  channels: Record<NotificationChannel, ChannelDispatchResult>;
  whatsappStatus: ChannelDispatchResult;
  smsStatus: ChannelDispatchResult;
}

export interface WhatsAppPublicStatus {
  channel: 'whatsapp';
  provider: 'meta_whatsapp';
  providerLabel: string;
  configured: boolean;
  missingEnvVars: string[];
  recipientMasked: string;
  apiVersion: string;
  templateConfigured: boolean;
  webhookCallbackUrl: string | null;
  webhookVerificationConfigured: boolean;
  requirementsNote: string;
}

export interface SmsPublicStatus {
  channel: 'sms';
  provider: SmsProviderKind;
  providerLabel: string;
  providerPreference: SmsProviderPreference;
  configured: boolean;
  missingEnvVars: string[];
  recipientMasked: string;
  webhookCallbackUrl: string | null;
  webhookVerificationConfigured: boolean;
  dltTemplateConfigured: boolean;
  requirementsNote: string;
}

export interface NotificationSystemPublicStatus {
  whatsapp: WhatsAppPublicStatus;
  sms: SmsPublicStatus;
}

export interface AdminNotificationSettingsView extends NotificationSystemPublicStatus {
  adminWhatsappE164: string;
  adminWhatsappSource: 'admin_override' | 'env' | 'default';
  whatsappTemplateName: string;
  whatsappTemplateLang: string;
  receiverPhoneE164: string;
  receiverPhoneSource: 'admin_override' | 'env' | 'default';
  providerAvailability: {
    twilio: {
      configured: boolean;
      missingEnvVars: string[];
      fromConfigured: boolean;
      messagingServiceConfigured: boolean;
    };
    msg91: {
      configured: boolean;
      missingEnvVars: string[];
      senderId: string;
      templateId: string;
    };
  };
  customSenderId: string;
  customTemplateId: string;
  envSecretsPresent: {
    WHATSAPP_ACCESS_TOKEN: boolean;
    WHATSAPP_PHONE_NUMBER_ID: boolean;
    WHATSAPP_APP_SECRET: boolean;
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: boolean;
    TWILIO_ACCOUNT_SID: boolean;
    TWILIO_AUTH_TOKEN: boolean;
    TWILIO_FROM_NUMBER: boolean;
    TWILIO_MESSAGING_SERVICE_SID: boolean;
    MSG91_AUTH_KEY: boolean;
    MSG91_SENDER_ID: boolean;
    MSG91_TEMPLATE_ID: boolean;
    MSG91_WEBHOOK_SECRET: boolean;
  };
}

export interface AdminAuthStatus {
  needsSetup: boolean;
  envPasscodeConfigured: boolean;
  passwordConfigured: boolean;
  authenticated: boolean;
  label: string | null;
}

export interface SosAlertsResponse {
  alerts: SosAlertRecord[];
  unreadCount: number;
  counts: { new: number; acknowledged: number; resolved: number };
  systemStatus: NotificationSystemPublicStatus;
}

export interface SosAlertsSummaryResponse {
  unreadCount: number;
  counts: { new: number; acknowledged: number; resolved: number };
  notifications: NotificationSystemPublicStatus;
}

export interface SubmitSosRequest {
  id?: string;
  idempotencyKey: string;
  title: string;
  description: string;
  category: string;
  severity: 'critical' | 'high' | 'moderate' | 'low' | 'medium' | 'normal';
  reporterName: string;
  reporterContact: string;
  reporterPhone?: string;
  reporterWhatsapp?: string;
  locationName: string;
  zone?: string;
  latitude: number;
  longitude: number;
  affectedPeople: number;
}

export interface SubmitSosResponse {
  duplicate: boolean;
  alert: SosAlertRecord;
  channels: Record<NotificationChannel, ChannelDispatchResult>;
  whatsapp: ChannelDispatchResult;
  sms: ChannelDispatchResult;
  persistedTo: 'supabase' | 'server_memory';
}

export const SOS_ALERTS_UPDATED_EVENT = 'chrono-sos-alerts-updated';

// Admin bearer token lives strictly in JS memory (never localStorage or sessionStorage)
let adminBearerToken = '';

export function getAdminToken(): string {
  return adminBearerToken;
}

export function setAdminToken(token: string): void {
  adminBearerToken = token.trim();
}

export function clearAdminToken(): void {
  adminBearerToken = '';
}

function adminHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (adminBearerToken) {
    headers.Authorization = `Bearer ${adminBearerToken}`;
  }
  return headers;
}

export function emitSosAlertsUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SOS_ALERTS_UPDATED_EVENT));
  }
}

export async function fetchAdminAuthStatus(): Promise<AdminAuthStatus> {
  const res = await fetch('/api/admin/auth/status', {
    headers: adminHeaders(),
  });
  if (!res.ok) {
    throw new Error('Unable to check admin authentication status.');
  }
  return (await res.json()) as AdminAuthStatus;
}

export async function setupAdminPassword(
  password: string,
  label = 'Admin'
): Promise<{ token: string; label: string }> {
  const res = await fetch('/api/admin/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, label }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data?.token !== 'string') {
    throw new Error(typeof data?.error === 'string' ? data.error : 'Admin setup failed.');
  }
  setAdminToken(data.token);
  return { token: data.token, label: String(data.label ?? 'Admin') };
}

export async function loginAdmin(password: string): Promise<{ token: string; label: string }> {
  const res = await fetch('/api/admin/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data?.token !== 'string') {
    throw new Error(typeof data?.error === 'string' ? data.error : 'Admin sign-in failed.');
  }
  setAdminToken(data.token);
  return { token: data.token, label: String(data.label ?? 'Admin') };
}

export async function logoutAdmin(): Promise<void> {
  try {
    await fetch('/api/admin/auth/logout', {
      method: 'POST',
      headers: adminHeaders(),
    });
  } finally {
    clearAdminToken();
  }
}

export async function fetchNotificationStatus(): Promise<NotificationSystemPublicStatus> {
  const res = await fetch('/api/notifications/status');
  if (!res.ok) {
    throw new Error('Unable to load alert status.');
  }
  return (await res.json()) as NotificationSystemPublicStatus;
}

export async function fetchSosAlertsSummary(): Promise<SosAlertsSummaryResponse> {
  const res = await fetch('/api/sos/alerts/summary');
  if (!res.ok) {
    throw new Error('Unable to load SOS summary.');
  }
  return (await res.json()) as SosAlertsSummaryResponse;
}

export async function submitSosWithNotifications(
  payload: SubmitSosRequest
): Promise<SubmitSosResponse> {
  const res = await fetch('/api/sos', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Idempotency-Key': payload.idempotencyKey,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `SOS submission failed (HTTP ${res.status}).`
    );
  }
  emitSosAlertsUpdated();
  return data as SubmitSosResponse;
}

export async function fetchSosAlerts(): Promise<SosAlertsResponse> {
  const res = await fetch('/api/sos/alerts', {
    headers: adminHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string' ? data.error : 'Unable to load SOS inbox alerts.'
    );
  }
  return data as SosAlertsResponse;
}

export async function fetchAdminNotificationSettings(): Promise<AdminNotificationSettingsView> {
  const res = await fetch('/api/admin/notifications/settings', {
    headers: adminHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.settings) {
    throw new Error(
      typeof data?.error === 'string' ? data.error : 'Unable to load notification settings.'
    );
  }
  return data.settings as AdminNotificationSettingsView;
}

export async function saveAdminNotificationSettings(patch: {
  whatsappPhone?: string;
  whatsappTemplateName?: string;
  whatsappTemplateLang?: string;
  receiverPhone?: string;
  providerPreference?: SmsProviderPreference;
  msg91SenderId?: string;
  msg91TemplateId?: string;
}): Promise<AdminNotificationSettingsView> {
  const res = await fetch('/api/admin/notifications/settings', {
    method: 'PUT',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(patch),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.settings) {
    throw new Error(
      typeof data?.error === 'string' ? data.error : 'Unable to save notification settings.'
    );
  }
  emitSosAlertsUpdated();
  return data.settings as AdminNotificationSettingsView;
}

export async function updateSosAlert(
  id: string,
  patch: { read?: boolean; status?: SosAlertWorkflowStatus }
): Promise<SosAlertRecord> {
  const res = await fetch(`/api/sos/alerts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(patch),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string' ? data.error : 'Unable to update SOS alert.'
    );
  }
  emitSosAlertsUpdated();
  return data.alert as SosAlertRecord;
}

export async function retrySosAlertChannel(
  id: string,
  channel?: NotificationChannel
): Promise<{ alert: SosAlertRecord; retried: NotificationChannel[]; note?: string }> {
  const res = await fetch(`/api/sos/alerts/${encodeURIComponent(id)}/retry`, {
    method: 'POST',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(channel ? { channel } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string' ? data.error : 'Retry request failed.'
    );
  }
  emitSosAlertsUpdated();
  return data as { alert: SosAlertRecord; retried: NotificationChannel[]; note?: string };
}

export async function fetchNotificationAuditLogs(
  limit = 100
): Promise<NotificationAttemptLog[]> {
  const res = await fetch(`/api/notifications/audit?limit=${encodeURIComponent(String(limit))}`, {
    headers: adminHeaders(),
  });
  if (!res.ok) {
    throw new Error('Unable to load notification audit log.');
  }
  const data = await res.json();
  return Array.isArray(data?.logs) ? (data.logs as NotificationAttemptLog[]) : [];
}

export async function triggerChannelTest(channel: NotificationChannel): Promise<{
  channel: NotificationChannel;
  result: ChannelDispatchResult;
  systemStatus: WhatsAppPublicStatus | SmsPublicStatus;
}> {
  const endpoint =
    channel === 'whatsapp' ? '/api/admin/whatsapp/test' : '/api/admin/sms/test';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
  });
  const data = await res.json().catch(() => ({}));
  if (!data?.result) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `Test ${channel} request failed (HTTP ${res.status}).`
    );
  }
  emitSosAlertsUpdated();
  return data as {
    channel: NotificationChannel;
    result: ChannelDispatchResult;
    systemStatus: WhatsAppPublicStatus | SmsPublicStatus;
  };
}

export function formatDeliveryStatusLabel(status: NotificationDeliveryStatus): string {
  switch (status) {
    case 'delivered':
      return 'Delivered';
    case 'sent':
      return 'Sent';
    case 'failed':
      return 'Failed';
    case 'not_configured':
    default:
      return 'Not Configured';
  }
}

export function deliveryStatusBadgeClass(status: NotificationDeliveryStatus): string {
  switch (status) {
    case 'delivered':
      return 'border-[#20D6A0]/50 bg-[#20D6A0]/15 text-[#20D6A0]';
    case 'sent':
      return 'border-sky-400/50 bg-sky-500/15 text-sky-300';
    case 'failed':
      return 'border-red-500/50 bg-red-500/15 text-red-300';
    case 'not_configured':
    default:
      return 'border-[#334155] bg-[#111D30] text-[#94A3B8]';
  }
}

export function buildSafeWhatsAppHref(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  return `https://wa.me/${digits}`;
}

export function isSafeExternalMapUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'www.google.com' || parsed.hostname === 'maps.google.com')
    );
  } catch {
    return false;
  }
}
