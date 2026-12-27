import crypto from 'crypto';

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
  // Backward-friendly direct shortcuts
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

export interface SosInputPayload {
  id?: string;
  idempotencyKey?: string;
  title: string;
  description: string;
  category: string;
  severity: SosAlertRecord['severity'];
  reporterName: string;
  reporterPhone?: string;
  reporterWhatsapp?: string;
  reporterContactRaw: string;
  locationName: string;
  zone?: string;
  latitude: number;
  longitude: number;
  affectedPeople: number;
}

const DEFAULT_ADMIN_PHONE_E164 = '';
const FETCH_TIMEOUT_MS = 8000;
const MAX_RETRY_ATTEMPTS = 2; // 1 initial + up to 2 retries = 3 total attempts max
const MAX_ALERTS_STORED = 250;
const MAX_AUDIT_LOGS_STORED = 1000;

const sosAlerts = new Map<string, SosAlertRecord>();
const idempotencyIndex = new Map<string, string>();
const inFlightChannelLocks = new Set<string>();
const auditLogs: NotificationAttemptLog[] = [];

// Admin-configurable non-secret preferences (API keys/tokens ALWAYS stay in process.env)
interface RuntimeNotificationOverrides {
  adminWhatsappE164: string | null;
  whatsappTemplateName: string;
  whatsappTemplateLang: string;
  receiverPhoneE164: string | null;
  providerPreference: SmsProviderPreference;
  msg91SenderId: string;
  msg91TemplateId: string;
}

const runtimeOverrides: RuntimeNotificationOverrides = {
  adminWhatsappE164: null,
  whatsappTemplateName: '',
  whatsappTemplateLang: '',
  receiverPhoneE164: null,
  providerPreference: 'auto',
  msg91SenderId: '',
  msg91TemplateId: '',
};

function trimEnv(name: string): string {
  return (process.env[name] ?? '').trim();
}

export function normalizeE164(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return '';
  // If a 10-digit Indian mobile number is entered without country code, prefix +91
  if (!trimmed.startsWith('+') && digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  return `+${digits}`;
}

export function maskPhone(phone: string): string {
  const clean = phone.trim();
  if (!clean) return 'not set';
  if (clean.length <= 6) return '••••';
  return `${clean.slice(0, 3)}•••••${clean.slice(-4)}`;
}

function getEffectiveReceiverPhone(): {
  phone: string;
  source: 'admin_override' | 'env' | 'default';
} {
  if (runtimeOverrides.receiverPhoneE164) {
    return { phone: runtimeOverrides.receiverPhoneE164, source: 'admin_override' };
  }
  const envPhone = normalizeE164(trimEnv('ADMIN_PHONE_E164'));
  if (envPhone) {
    return { phone: envPhone, source: 'env' };
  }
  return { phone: DEFAULT_ADMIN_PHONE_E164, source: 'default' };
}

function getEffectiveWhatsappPhone(): {
  phone: string;
  source: 'admin_override' | 'env' | 'default';
} {
  if (runtimeOverrides.adminWhatsappE164) {
    return { phone: runtimeOverrides.adminWhatsappE164, source: 'admin_override' };
  }
  const envWa = normalizeE164(trimEnv('ADMIN_WHATSAPP_E164'));
  if (envWa) {
    return { phone: envWa, source: 'env' };
  }
  const envPhone = normalizeE164(trimEnv('ADMIN_PHONE_E164'));
  if (envPhone) {
    return { phone: envPhone, source: 'env' };
  }
  return { phone: DEFAULT_ADMIN_PHONE_E164, source: 'default' };
}

export function buildGoogleMapsUrl(lat: number, lng: number): string {
  const safeLat = Number(lat.toFixed(6));
  const safeLng = Number(lng.toFixed(6));
  return `https://www.google.com/maps?q=${encodeURIComponent(`${safeLat},${safeLng}`)}`;
}

function generateSosId(): string {
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  return `SOS-${stamp}-${suffix}`;
}

function appendAuditLog(
  entry: Omit<NotificationAttemptLog, 'id' | 'timestamp'>
): NotificationAttemptLog {
  const record: NotificationAttemptLog = {
    id: `AUD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  auditLogs.unshift(record);
  if (auditLogs.length > MAX_AUDIT_LOGS_STORED) {
    auditLogs.length = MAX_AUDIT_LOGS_STORED;
  }
  return record;
}

function sanitizeErrorText(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/Basic\s+[A-Za-z0-9._~+/=-]+/gi, 'Basic [REDACTED]')
    .replace(/authkey["']?\s*[:=]\s*["']?[A-Za-z0-9._-]+/gi, 'authkey=[REDACTED]')
    .replace(/(AC|SK|EA)[A-Za-z0-9_-]{18,}/g, '[REDACTED]')
    .slice(0, 320);
}

function safeLog(level: 'info' | 'warn' | 'error', message: string): void {
  const clean = sanitizeErrorText(message);
  if (level === 'error') {
    console.error(`[sos-notify] ${clean}`);
  } else if (level === 'warn') {
    console.warn(`[sos-notify] ${clean}`);
  } else {
    console.log(`[sos-notify] ${clean}`);
  }
}

function getWhatsAppConfig() {
  const accessToken = trimEnv('WHATSAPP_ACCESS_TOKEN');
  const phoneNumberId = trimEnv('WHATSAPP_PHONE_NUMBER_ID');
  const rawApiVersion = trimEnv('WHATSAPP_API_VERSION') || 'v21.0';
  const apiVersion = /^v\d+\.\d+$/.test(rawApiVersion) ? rawApiVersion : 'v21.0';
  const recipient = getEffectiveWhatsappPhone().phone;
  const templateName = runtimeOverrides.whatsappTemplateName || trimEnv('WHATSAPP_TEMPLATE_NAME');
  const templateLang =
    runtimeOverrides.whatsappTemplateLang || trimEnv('WHATSAPP_TEMPLATE_LANG') || 'en_US';

  const missing: string[] = [];
  if (!accessToken) missing.push('WHATSAPP_ACCESS_TOKEN');
  if (!phoneNumberId) missing.push('WHATSAPP_PHONE_NUMBER_ID');
  if (!recipient) missing.push('ADMIN_WHATSAPP_E164');

  return {
    accessToken,
    phoneNumberId,
    apiVersion,
    recipient,
    templateName,
    templateLang,
    configured: missing.length === 0,
    missing,
  };
}

function getTwilioConfig() {
  const accountSid = trimEnv('TWILIO_ACCOUNT_SID');
  const authToken = trimEnv('TWILIO_AUTH_TOKEN');
  const fromNumber = trimEnv('TWILIO_FROM_NUMBER');
  const messagingServiceSid = trimEnv('TWILIO_MESSAGING_SERVICE_SID');
  const receiver = getEffectiveReceiverPhone().phone;

  const missing: string[] = [];
  if (!accountSid) missing.push('TWILIO_ACCOUNT_SID');
  if (!authToken) missing.push('TWILIO_AUTH_TOKEN');
  if (!fromNumber && !messagingServiceSid) {
    missing.push('TWILIO_FROM_NUMBER (or TWILIO_MESSAGING_SERVICE_SID)');
  }
  if (!receiver) missing.push('ADMIN_PHONE_E164');

  return {
    accountSid,
    authToken,
    fromNumber,
    messagingServiceSid,
    receiver,
    configured: missing.length === 0,
    missing,
  };
}

function getMsg91Config() {
  const authKey = trimEnv('MSG91_AUTH_KEY');
  const senderId = runtimeOverrides.msg91SenderId || trimEnv('MSG91_SENDER_ID');
  const templateId = runtimeOverrides.msg91TemplateId || trimEnv('MSG91_TEMPLATE_ID');
  const receiver = getEffectiveReceiverPhone().phone;

  const missing: string[] = [];
  if (!authKey) missing.push('MSG91_AUTH_KEY');
  if (!senderId) missing.push('MSG91_SENDER_ID');
  if (!templateId) missing.push('MSG91_TEMPLATE_ID');
  if (!receiver) missing.push('ADMIN_PHONE_E164');

  return {
    authKey,
    senderId,
    templateId,
    receiver,
    configured: missing.length === 0,
    missing,
  };
}

function getEffectiveProviderPreference(): SmsProviderPreference {
  if (runtimeOverrides.providerPreference !== 'auto') {
    return runtimeOverrides.providerPreference;
  }
  const envPref = trimEnv('SMS_PROVIDER').toLowerCase();
  if (envPref === 'twilio' || envPref === 'msg91') {
    return envPref;
  }
  return 'auto';
}

function resolveActiveSmsProvider(): {
  provider: SmsProviderKind;
  preference: SmsProviderPreference;
  twilio: ReturnType<typeof getTwilioConfig>;
  msg91: ReturnType<typeof getMsg91Config>;
} {
  const preference = getEffectiveProviderPreference();
  const twilio = getTwilioConfig();
  const msg91 = getMsg91Config();

  let provider: SmsProviderKind = 'twilio';
  if (preference === 'msg91') {
    provider = 'msg91';
  } else if (preference === 'twilio') {
    provider = 'twilio';
  } else if (twilio.configured) {
    provider = 'twilio';
  } else if (msg91.configured) {
    provider = 'msg91';
  }

  return { provider, preference, twilio, msg91 };
}

function getWebhookCallbackUrl(kind: 'whatsapp' | 'twilio' | 'msg91'): string | null {
  const appUrl = trimEnv('APP_URL');
  if (!appUrl.startsWith('https://')) return null;
  const base = appUrl.replace(/\/$/, '');
  return `${base}/api/webhooks/${kind}`;
}

export function getWhatsAppPublicStatus(): WhatsAppPublicStatus {
  const wa = getWhatsAppConfig();
  return {
    channel: 'whatsapp',
    provider: 'meta_whatsapp',
    providerLabel: 'Meta WhatsApp Cloud API',
    configured: wa.configured,
    missingEnvVars: wa.missing,
    recipientMasked: maskPhone(wa.recipient),
    apiVersion: wa.apiVersion,
    templateConfigured: Boolean(wa.templateName),
    webhookCallbackUrl: getWebhookCallbackUrl('whatsapp'),
    webhookVerificationConfigured: Boolean(
      trimEnv('WHATSAPP_APP_SECRET') && trimEnv('WHATSAPP_WEBHOOK_VERIFY_TOKEN')
    ),
    requirementsNote: wa.templateName
      ? `Using approved template "${wa.templateName}" (${wa.templateLang}). Delivery confirmation updates via /api/webhooks/whatsapp.`
      : 'Recipient must opt in. Outside Meta’s 24-hour messaging window, set an approved template name (WHATSAPP_TEMPLATE_NAME).',
  };
}

export function getSmsPublicStatus(): SmsPublicStatus {
  const { provider, preference, twilio, msg91 } = resolveActiveSmsProvider();
  const receiver = getEffectiveReceiverPhone().phone;
  const isMsg91 = provider === 'msg91';
  const configured = isMsg91 ? msg91.configured : twilio.configured;
  const missingEnvVars = isMsg91 ? msg91.missing : twilio.missing;

  const requirementsNote = isMsg91
    ? 'MSG91 Flow API requires an approved Indian DLT Sender ID and Template ID. Delivery updates arrive via /api/webhooks/msg91.'
    : receiver.startsWith('+91')
    ? 'Twilio SMS to India (+91) requires enabled India Geo Permissions and DLT-compliant sender/template configuration on Indian carrier routes.'
    : 'Status "Sent" means accepted by Twilio; "Delivered" is shown only after Twilio confirms handset delivery via webhook.';

  return {
    channel: 'sms',
    provider,
    providerLabel: isMsg91 ? 'MSG91 (India DLT Flow API)' : 'Twilio Programmable SMS',
    providerPreference: preference,
    configured,
    missingEnvVars,
    recipientMasked: maskPhone(receiver),
    webhookCallbackUrl: getWebhookCallbackUrl(provider),
    webhookVerificationConfigured: isMsg91
      ? Boolean(trimEnv('MSG91_WEBHOOK_SECRET'))
      : Boolean(trimEnv('TWILIO_AUTH_TOKEN')),
    dltTemplateConfigured: isMsg91
      ? Boolean(msg91.templateId && msg91.senderId)
      : Boolean(twilio.messagingServiceSid),
    requirementsNote,
  };
}

export function getNotificationSystemPublicStatus(): NotificationSystemPublicStatus {
  return {
    whatsapp: getWhatsAppPublicStatus(),
    sms: getSmsPublicStatus(),
  };
}

export function getAdminNotificationSettingsView(): AdminNotificationSettingsView {
  const pub = getNotificationSystemPublicStatus();
  const waPhone = getEffectiveWhatsappPhone();
  const waCfg = getWhatsAppConfig();
  const receiver = getEffectiveReceiverPhone();
  const twilio = getTwilioConfig();
  const msg91 = getMsg91Config();

  return {
    ...pub,
    adminWhatsappE164: waPhone.phone,
    adminWhatsappSource: waPhone.source,
    whatsappTemplateName: waCfg.templateName,
    whatsappTemplateLang: waCfg.templateLang,
    receiverPhoneE164: receiver.phone,
    receiverPhoneSource: receiver.source,
    providerAvailability: {
      twilio: {
        configured: twilio.configured,
        missingEnvVars: twilio.missing,
        fromConfigured: Boolean(twilio.fromNumber),
        messagingServiceConfigured: Boolean(twilio.messagingServiceSid),
      },
      msg91: {
        configured: msg91.configured,
        missingEnvVars: msg91.missing,
        senderId: msg91.senderId,
        templateId: msg91.templateId,
      },
    },
    customSenderId: runtimeOverrides.msg91SenderId,
    customTemplateId: runtimeOverrides.msg91TemplateId,
    envSecretsPresent: {
      WHATSAPP_ACCESS_TOKEN: Boolean(trimEnv('WHATSAPP_ACCESS_TOKEN')),
      WHATSAPP_PHONE_NUMBER_ID: Boolean(trimEnv('WHATSAPP_PHONE_NUMBER_ID')),
      WHATSAPP_APP_SECRET: Boolean(trimEnv('WHATSAPP_APP_SECRET')),
      WHATSAPP_WEBHOOK_VERIFY_TOKEN: Boolean(trimEnv('WHATSAPP_WEBHOOK_VERIFY_TOKEN')),
      TWILIO_ACCOUNT_SID: Boolean(trimEnv('TWILIO_ACCOUNT_SID')),
      TWILIO_AUTH_TOKEN: Boolean(trimEnv('TWILIO_AUTH_TOKEN')),
      TWILIO_FROM_NUMBER: Boolean(trimEnv('TWILIO_FROM_NUMBER')),
      TWILIO_MESSAGING_SERVICE_SID: Boolean(trimEnv('TWILIO_MESSAGING_SERVICE_SID')),
      MSG91_AUTH_KEY: Boolean(trimEnv('MSG91_AUTH_KEY')),
      MSG91_SENDER_ID: Boolean(trimEnv('MSG91_SENDER_ID')),
      MSG91_TEMPLATE_ID: Boolean(trimEnv('MSG91_TEMPLATE_ID')),
      MSG91_WEBHOOK_SECRET: Boolean(trimEnv('MSG91_WEBHOOK_SECRET')),
    },
  };
}

export function updateAdminNotificationSettings(patch: {
  whatsappPhone?: string;
  whatsappTemplateName?: string;
  whatsappTemplateLang?: string;
  receiverPhone?: string;
  providerPreference?: SmsProviderPreference;
  msg91SenderId?: string;
  msg91TemplateId?: string;
}): { ok: true; settings: AdminNotificationSettingsView } | { ok: false; error: string } {
  if (typeof patch.whatsappPhone === 'string') {
    const normalized = normalizeE164(patch.whatsappPhone);
    if (!normalized) {
      return {
        ok: false,
        error: 'Enter a valid WhatsApp number in E.164 format (for example +91XXXXXXXXXX).',
      };
    }
    runtimeOverrides.adminWhatsappE164 = normalized;
  }

  if (typeof patch.whatsappTemplateName === 'string') {
    const cleanTpl = patch.whatsappTemplateName.trim();
    if (cleanTpl && !/^[a-z0-9_]{2,128}$/.test(cleanTpl)) {
      return {
        ok: false,
        error: 'WhatsApp template name must use lowercase letters, numbers, and underscores only.',
      };
    }
    runtimeOverrides.whatsappTemplateName = cleanTpl;
  }

  if (typeof patch.whatsappTemplateLang === 'string') {
    const cleanLang = patch.whatsappTemplateLang.trim();
    if (cleanLang && !/^[a-z]{2}(_[A-Z]{2})?$/.test(cleanLang)) {
      return {
        ok: false,
        error: 'WhatsApp template language must look like "en_US" or "en".',
      };
    }
    runtimeOverrides.whatsappTemplateLang = cleanLang;
  }

  if (typeof patch.receiverPhone === 'string') {
    const normalized = normalizeE164(patch.receiverPhone);
    if (!normalized) {
      return {
        ok: false,
        error: 'Enter a valid SMS receiver number in E.164 format (for example +91XXXXXXXXXX).',
      };
    }
    runtimeOverrides.receiverPhoneE164 = normalized;
  }

  if (patch.providerPreference !== undefined) {
    if (
      patch.providerPreference !== 'auto' &&
      patch.providerPreference !== 'twilio' &&
      patch.providerPreference !== 'msg91'
    ) {
      return { ok: false, error: 'Invalid SMS provider. Use auto, twilio, or msg91.' };
    }
    runtimeOverrides.providerPreference = patch.providerPreference;
  }

  if (typeof patch.msg91SenderId === 'string') {
    const cleanSender = patch.msg91SenderId.trim().toUpperCase();
    if (cleanSender && !/^[A-Z0-9]{3,11}$/.test(cleanSender)) {
      return { ok: false, error: 'DLT Sender ID must be 3 to 11 alphanumeric characters.' };
    }
    runtimeOverrides.msg91SenderId = cleanSender;
  }

  if (typeof patch.msg91TemplateId === 'string') {
    const cleanTpl = patch.msg91TemplateId.trim();
    if (cleanTpl && !/^[A-Za-z0-9_-]{4,80}$/.test(cleanTpl)) {
      return { ok: false, error: 'DLT Template ID contains invalid characters.' };
    }
    runtimeOverrides.msg91TemplateId = cleanTpl;
  }

  return { ok: true, settings: getAdminNotificationSettingsView() };
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(
  url: string,
  init: RequestInit
): Promise<{ ok: boolean; status: number; bodyText: string; attempts: number; networkError?: string }> {
  let attempt = 0;
  while (attempt <= MAX_RETRY_ATTEMPTS) {
    attempt += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      const bodyText = await response.text();
      if (response.ok || !isRetryableStatus(response.status) || attempt > MAX_RETRY_ATTEMPTS) {
        return { ok: response.ok, status: response.status, bodyText, attempts: attempt };
      }
      await sleep(400 * attempt * attempt);
    } catch (err) {
      clearTimeout(timer);
      const msg =
        err instanceof Error
          ? err.name === 'AbortError'
            ? 'Provider request timed out after 8 seconds.'
            : err.message
          : 'Network request failed.';
      if (attempt > MAX_RETRY_ATTEMPTS) {
        return {
          ok: false,
          status: 0,
          bodyText: '',
          attempts: attempt,
          networkError: sanitizeErrorText(msg),
        };
      }
      await sleep(400 * attempt * attempt);
    }
  }
  return { ok: false, status: 0, bodyText: '', attempts: attempt, networkError: 'Exceeded retry attempts.' };
}

export function buildAlertMessageBody(alert: SosAlertRecord, isTest: boolean): string {
  const formattedTime = new Date(alert.submittedAt).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'medium',
  });

  if (isTest) {
    return [
      `CHRONO RESCUE - TEST ALERT`,
      `SOS ID: ${alert.id}`,
      `Type: Connectivity Verification`,
      `Coordinates: ${alert.latitude.toFixed(6)}, ${alert.longitude.toFixed(6)}`,
      `Maps: ${alert.googleMapsUrl}`,
      `Time (IST): ${formattedTime}`,
    ].join('\n');
  }

  const desc = alert.description.replace(/\s+/g, ' ').trim().slice(0, 320);
  const fullLocation = [alert.locationName, alert.zone].filter(Boolean).join(', ');
  const waContact = alert.reporterWhatsapp ? `\nWhatsApp: ${alert.reporterWhatsapp}` : '';
  return [
    `CHRONO RESCUE SOS ALERT`,
    `SOS ID: ${alert.id}`,
    `Reporter: ${alert.reporterName}`,
    `Phone: ${alert.reporterPhone || alert.reporterContactRaw}${waContact}`,
    `Type/Severity: ${alert.category} | ${alert.severity.toUpperCase()}`,
    `Details: ${desc}`,
    `Location: ${fullLocation}`,
    `GPS: ${alert.latitude.toFixed(6)}, ${alert.longitude.toFixed(6)}`,
    `Time (IST): ${formattedTime}`,
    `Maps: ${alert.googleMapsUrl}`,
  ].join('\n');
}

function parseJsonSafe(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function sendWhatsAppAlert(
  alert: SosAlertRecord,
  isTest: boolean,
  priorAttempts: number
): Promise<ChannelDispatchResult> {
  const cfg = getWhatsAppConfig();
  const recipientMasked = maskPhone(cfg.recipient);
  const now = new Date().toISOString();

  if (!cfg.configured) {
    const note = `Missing server env vars for WhatsApp: ${cfg.missing.join(', ')}.`;
    appendAuditLog({
      alertId: alert.id,
      channel: 'whatsapp',
      provider: 'meta_whatsapp',
      attempt: priorAttempts + 1,
      status: 'not_configured',
      note,
      recipientMasked,
      isTest,
    });
    return {
      channel: 'whatsapp',
      provider: 'meta_whatsapp',
      status: 'not_configured',
      configured: false,
      recipientMasked,
      note,
      attemptCount: priorAttempts,
      lastAttemptAt: now,
    };
  }

  const endpoint = `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(
    cfg.phoneNumberId
  )}/messages`;
  const toDigits = cfg.recipient.replace(/^\+/, '');
  const fullBody = buildAlertMessageBody(alert, isTest);

  const payload = cfg.templateName
    ? {
        messaging_product: 'whatsapp',
        to: toDigits,
        type: 'template',
        template: {
          name: cfg.templateName,
          language: { code: cfg.templateLang },
          components: [
            {
              type: 'body',
              parameters: [
                {
                  type: 'text',
                  text: fullBody.replace(/\n/g, ' | ').slice(0, 1000),
                },
              ],
            },
          ],
        },
      }
    : {
        messaging_product: 'whatsapp',
        to: toDigits,
        type: 'text',
        text: {
          preview_url: true,
          body: fullBody.slice(0, 4096),
        },
      };

  const result = await fetchWithRetry(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const parsed = parseJsonSafe(result.bodyText);
  if (result.ok) {
    const messages = Array.isArray(parsed?.messages) ? parsed.messages : [];
    const firstMsg = messages[0] as Record<string, unknown> | undefined;
    const msgId = typeof firstMsg?.id === 'string' ? firstMsg.id : undefined;

    if (!msgId) {
      const errMsg = 'Meta WhatsApp API returned 2xx without a message ID; treating as failed.';
      appendAuditLog({
        alertId: alert.id,
        channel: 'whatsapp',
        provider: 'meta_whatsapp',
        attempt: priorAttempts + result.attempts,
        status: 'failed',
        httpStatus: result.status,
        error: errMsg,
        recipientMasked,
        isTest,
      });
      return {
        channel: 'whatsapp',
        provider: 'meta_whatsapp',
        status: 'failed',
        configured: true,
        recipientMasked,
        httpStatus: result.status,
        error: errMsg,
        attemptCount: priorAttempts + result.attempts,
        lastAttemptAt: new Date().toISOString(),
      };
    }

    const note = cfg.templateName
      ? `Accepted by Meta Cloud API using template "${cfg.templateName}". "Delivered" updates only after webhook confirmation.`
      : 'Accepted by Meta Cloud API (text message). "Delivered" updates only after webhook confirmation.';
    appendAuditLog({
      alertId: alert.id,
      channel: 'whatsapp',
      provider: 'meta_whatsapp',
      attempt: priorAttempts + result.attempts,
      status: 'sent',
      httpStatus: result.status,
      providerMessageId: msgId,
      note,
      recipientMasked,
      isTest,
    });
    safeLog('info', `WhatsApp sent for ${alert.id} (id ${msgId})`);

    return {
      channel: 'whatsapp',
      provider: 'meta_whatsapp',
      status: 'sent',
      configured: true,
      recipientMasked,
      providerMessageId: msgId,
      httpStatus: result.status,
      note,
      attemptCount: priorAttempts + result.attempts,
      lastAttemptAt: new Date().toISOString(),
    };
  }

  const errObj = (parsed?.error ?? null) as Record<string, unknown> | null;
  const metaCode = typeof errObj?.code === 'number' ? errObj.code : undefined;
  const metaMsg =
    typeof errObj?.message === 'string'
      ? errObj.message
      : result.networkError || `Meta WhatsApp API returned HTTP ${result.status}.`;
  let note: string | undefined;
  if (metaCode === 131047) {
    note =
      'Outside the 24-hour customer care window. Configure an approved WhatsApp template name in Admin Settings.';
  } else if (metaCode === 131030) {
    note = 'Recipient WhatsApp number is not opted in or not on the allowed recipient list.';
  }

  const sanitizedError = sanitizeErrorText(metaCode ? `[Meta ${metaCode}] ${metaMsg}` : metaMsg);
  appendAuditLog({
    alertId: alert.id,
    channel: 'whatsapp',
    provider: 'meta_whatsapp',
    attempt: priorAttempts + result.attempts,
    status: 'failed',
    httpStatus: result.status || undefined,
    error: sanitizedError,
    note,
    recipientMasked,
    isTest,
  });
  safeLog('warn', `WhatsApp failed for ${alert.id}: ${sanitizedError}`);

  return {
    channel: 'whatsapp',
    provider: 'meta_whatsapp',
    status: 'failed',
    configured: true,
    recipientMasked,
    httpStatus: result.status || undefined,
    error: sanitizedError,
    note,
    attemptCount: priorAttempts + result.attempts,
    lastAttemptAt: new Date().toISOString(),
  };
}

async function sendViaTwilio(
  alert: SosAlertRecord,
  isTest: boolean,
  priorAttempts: number,
  cfg: ReturnType<typeof getTwilioConfig>
): Promise<ChannelDispatchResult> {
  const recipientMasked = maskPhone(cfg.receiver);
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
    cfg.accountSid
  )}/Messages.json`;

  const form = new URLSearchParams();
  form.set('To', cfg.receiver);
  if (cfg.messagingServiceSid) {
    form.set('MessagingServiceSid', cfg.messagingServiceSid);
  } else {
    form.set('From', cfg.fromNumber);
  }
  form.set('Body', buildAlertMessageBody(alert, isTest).slice(0, 1500));

  const callbackUrl = getWebhookCallbackUrl('twilio');
  if (callbackUrl) {
    form.set('StatusCallback', callbackUrl);
  }

  const basicAuth = Buffer.from(`${cfg.accountSid}:${cfg.authToken}`).toString('base64');
  const result = await fetchWithRetry(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  const parsed = parseJsonSafe(result.bodyText);
  if (result.ok) {
    const sid = typeof parsed?.sid === 'string' ? parsed.sid : undefined;
    const twilioStatus = typeof parsed?.status === 'string' ? parsed.status.toLowerCase() : '';

    if (!sid) {
      const errMsg = 'Twilio API returned 2xx without a message SID; treating as failed.';
      appendAuditLog({
        alertId: alert.id,
        channel: 'sms',
        provider: 'twilio',
        attempt: priorAttempts + result.attempts,
        status: 'failed',
        httpStatus: result.status,
        error: errMsg,
        recipientMasked,
        isTest,
      });
      return {
        channel: 'sms',
        provider: 'twilio',
        status: 'failed',
        configured: true,
        recipientMasked,
        httpStatus: result.status,
        error: errMsg,
        attemptCount: priorAttempts + result.attempts,
        lastAttemptAt: new Date().toISOString(),
      };
    }

    let status: NotificationDeliveryStatus = 'sent';
    let note = '';
    if (twilioStatus === 'delivered') {
      status = 'delivered';
      note = 'Twilio confirmed handset delivery.';
    } else if (
      twilioStatus === 'failed' ||
      twilioStatus === 'undelivered' ||
      twilioStatus === 'canceled'
    ) {
      status = 'failed';
      note = `Twilio reported status: ${twilioStatus}.`;
    } else {
      status = 'sent';
      note = `Twilio accepted message (provider status: ${twilioStatus || 'queued'}). Awaiting handset delivery confirmation via webhook.`;
    }

    appendAuditLog({
      alertId: alert.id,
      channel: 'sms',
      provider: 'twilio',
      attempt: priorAttempts + result.attempts,
      status,
      httpStatus: result.status,
      providerMessageId: sid,
      note,
      recipientMasked,
      isTest,
    });
    safeLog('info', `Twilio SMS ${status} for ${alert.id} (sid ${sid})`);

    return {
      channel: 'sms',
      provider: 'twilio',
      status,
      configured: true,
      recipientMasked,
      providerMessageId: sid,
      httpStatus: result.status,
      note,
      attemptCount: priorAttempts + result.attempts,
      lastAttemptAt: new Date().toISOString(),
    };
  }

  const twilioCode = typeof parsed?.code === 'number' ? parsed.code : undefined;
  const twilioMsg =
    typeof parsed?.message === 'string'
      ? parsed.message
      : result.networkError || `Twilio API returned HTTP ${result.status}.`;
  const note =
    cfg.receiver.startsWith('+91') ||
    twilioCode === 21408 ||
    twilioCode === 30007 ||
    twilioCode === 30034 ||
    twilioCode === 30044
      ? 'Check Twilio Geo Permissions for India (+91) and Indian DLT requirements.'
      : undefined;

  const sanitizedError = sanitizeErrorText(
    twilioCode ? `[Twilio ${twilioCode}] ${twilioMsg}` : twilioMsg
  );
  appendAuditLog({
    alertId: alert.id,
    channel: 'sms',
    provider: 'twilio',
    attempt: priorAttempts + result.attempts,
    status: 'failed',
    httpStatus: result.status || undefined,
    error: sanitizedError,
    note,
    recipientMasked,
    isTest,
  });
  safeLog('warn', `Twilio SMS failed for ${alert.id}: ${sanitizedError}`);

  return {
    channel: 'sms',
    provider: 'twilio',
    status: 'failed',
    configured: true,
    recipientMasked,
    httpStatus: result.status || undefined,
    error: sanitizedError,
    note,
    attemptCount: priorAttempts + result.attempts,
    lastAttemptAt: new Date().toISOString(),
  };
}

async function sendViaMsg91(
  alert: SosAlertRecord,
  isTest: boolean,
  priorAttempts: number,
  cfg: ReturnType<typeof getMsg91Config>
): Promise<ChannelDispatchResult> {
  const recipientMasked = maskPhone(cfg.receiver);
  const toDigits = cfg.receiver.replace(/^\+/, '');
  const formattedTime = new Date(alert.submittedAt).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'medium',
  });

  const payload = {
    template_id: cfg.templateId,
    sender: cfg.senderId,
    short_url: '0',
    recipients: [
      {
        mobiles: toDigits,
        sos_id: alert.id,
        reporter_name: alert.reporterName,
        reporter_phone: alert.reporterPhone || alert.reporterContactRaw,
        reporter_whatsapp: alert.reporterWhatsapp || alert.reporterPhone || alert.reporterContactRaw,
        category: alert.category,
        severity: alert.severity.toUpperCase(),
        description: alert.description.replace(/\s+/g, ' ').trim().slice(0, 260),
        location: [alert.locationName, alert.zone].filter(Boolean).join(', '),
        coordinates: `${alert.latitude.toFixed(6)}, ${alert.longitude.toFixed(6)}`,
        submitted_at: formattedTime,
        maps_url: alert.googleMapsUrl,
        message: buildAlertMessageBody(alert, isTest).slice(0, 1000),
      },
    ],
  };

  const result = await fetchWithRetry('https://control.msg91.com/api/v5/flow/', {
    method: 'POST',
    headers: {
      authkey: cfg.authKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const parsed = parseJsonSafe(result.bodyText);
  const msg91Type = typeof parsed?.type === 'string' ? parsed.type.toLowerCase() : '';
  const msg91Message = typeof parsed?.message === 'string' ? parsed.message : '';

  if (result.ok && msg91Type === 'success' && msg91Message) {
    const note =
      'Accepted by MSG91 Flow API. "Delivered" is shown only after MSG91 confirms delivery via webhook.';
    appendAuditLog({
      alertId: alert.id,
      channel: 'sms',
      provider: 'msg91',
      attempt: priorAttempts + result.attempts,
      status: 'sent',
      httpStatus: result.status,
      providerMessageId: msg91Message,
      note,
      recipientMasked,
      isTest,
    });
    safeLog('info', `MSG91 SMS sent for ${alert.id} (request ${msg91Message})`);
    return {
      channel: 'sms',
      provider: 'msg91',
      status: 'sent',
      configured: true,
      recipientMasked,
      providerMessageId: msg91Message,
      httpStatus: result.status,
      note,
      attemptCount: priorAttempts + result.attempts,
      lastAttemptAt: new Date().toISOString(),
    };
  }

  const errText = sanitizeErrorText(
    msg91Message || result.networkError || `MSG91 API returned HTTP ${result.status}.`
  );
  const note =
    'Verify MSG91 auth key, DLT-approved Sender ID, and DLT Template ID variable placeholders.';
  appendAuditLog({
    alertId: alert.id,
    channel: 'sms',
    provider: 'msg91',
    attempt: priorAttempts + result.attempts,
    status: 'failed',
    httpStatus: result.status || undefined,
    error: errText,
    note,
    recipientMasked,
    isTest,
  });
  safeLog('warn', `MSG91 SMS failed for ${alert.id}: ${errText}`);

  return {
    channel: 'sms',
    provider: 'msg91',
    status: 'failed',
    configured: true,
    recipientMasked,
    httpStatus: result.status || undefined,
    error: errText,
    note,
    attemptCount: priorAttempts + result.attempts,
    lastAttemptAt: new Date().toISOString(),
  };
}

async function sendSmsAlert(
  alert: SosAlertRecord,
  isTest: boolean,
  priorAttempts: number
): Promise<ChannelDispatchResult> {
  const { provider, twilio, msg91 } = resolveActiveSmsProvider();
  const cfg = provider === 'msg91' ? msg91 : twilio;
  const recipientMasked = maskPhone(cfg.receiver);
  const now = new Date().toISOString();

  if (!cfg.configured) {
    const note = `Missing server env vars for ${
      provider === 'msg91' ? 'MSG91' : 'Twilio'
    }: ${cfg.missing.join(', ')}.`;
    appendAuditLog({
      alertId: alert.id,
      channel: 'sms',
      provider,
      attempt: priorAttempts + 1,
      status: 'not_configured',
      note,
      recipientMasked,
      isTest,
    });
    return {
      channel: 'sms',
      provider,
      status: 'not_configured',
      configured: false,
      recipientMasked,
      note,
      attemptCount: priorAttempts,
      lastAttemptAt: now,
    };
  }

  return provider === 'msg91'
    ? sendViaMsg91(alert, isTest, priorAttempts, msg91)
    : sendViaTwilio(alert, isTest, priorAttempts, twilio);
}

function makeEmptyChannelResult(channel: NotificationChannel): ChannelDispatchResult {
  if (channel === 'whatsapp') {
    const st = getWhatsAppPublicStatus();
    return {
      channel: 'whatsapp',
      provider: 'meta_whatsapp',
      status: 'not_configured',
      configured: st.configured,
      recipientMasked: st.recipientMasked,
      attemptCount: 0,
      lastAttemptAt: new Date().toISOString(),
    };
  }
  const st = getSmsPublicStatus();
  return {
    channel: 'sms',
    provider: st.provider,
    status: 'not_configured',
    configured: st.configured,
    recipientMasked: st.recipientMasked,
    attemptCount: 0,
    lastAttemptAt: new Date().toISOString(),
  };
}

function syncShortcutFields(alert: SosAlertRecord): void {
  alert.whatsappStatus = alert.channels.whatsapp;
  alert.smsStatus = alert.channels.sms;
}

export function createSosAlertRecord(
  input: SosInputPayload,
  persistedTo: 'supabase' | 'server_memory'
): { alert: SosAlertRecord; duplicate: boolean } {
  if (input.idempotencyKey && idempotencyIndex.has(input.idempotencyKey)) {
    const existingId = idempotencyIndex.get(input.idempotencyKey)!;
    const existing = sosAlerts.get(existingId);
    if (existing) {
      return { alert: existing, duplicate: true };
    }
  }

  const now = new Date().toISOString();
  const id = input.id && /^[A-Za-z0-9_-]{4,64}$/.test(input.id) ? input.id : generateSosId();
  const googleMapsUrl = buildGoogleMapsUrl(input.latitude, input.longitude);

  const whatsappResult = makeEmptyChannelResult('whatsapp');
  const smsResult = makeEmptyChannelResult('sms');

  const alert: SosAlertRecord = {
    id,
    idempotencyKey: input.idempotencyKey,
    submittedAt: now,
    updatedAt: now,
    status: 'new',
    read: false,
    title: input.title,
    description: input.description,
    category: input.category,
    severity: input.severity,
    reporterName: input.reporterName,
    reporterPhone: input.reporterPhone ?? '',
    reporterWhatsapp: input.reporterWhatsapp ? normalizeE164(input.reporterWhatsapp) : '',
    reporterContactRaw: input.reporterContactRaw,
    locationName: input.locationName,
    zone: input.zone,
    latitude: input.latitude,
    longitude: input.longitude,
    affectedPeople: input.affectedPeople,
    googleMapsUrl,
    persistedTo,
    channels: {
      whatsapp: whatsappResult,
      sms: smsResult,
    },
    whatsappStatus: whatsappResult,
    smsStatus: smsResult,
  };

  sosAlerts.set(alert.id, alert);
  if (input.idempotencyKey) {
    idempotencyIndex.set(input.idempotencyKey, alert.id);
  }

  if (sosAlerts.size > MAX_ALERTS_STORED) {
    const oldestKey = sosAlerts.keys().next().value;
    if (oldestKey) {
      const oldest = sosAlerts.get(oldestKey);
      if (oldest?.idempotencyKey) idempotencyIndex.delete(oldest.idempotencyKey);
      sosAlerts.delete(oldestKey);
    }
  }

  return { alert, duplicate: false };
}

export async function dispatchSosNotifications(
  alert: SosAlertRecord,
  options?: { channels?: NotificationChannel[]; isTest?: boolean; allowResend?: boolean }
): Promise<Record<NotificationChannel, ChannelDispatchResult>> {
  const targetChannels: NotificationChannel[] = options?.channels ?? ['whatsapp', 'sms'];
  const isTest = Boolean(options?.isTest);

  const jobs = targetChannels.map(async (ch) => {
    const current = alert.channels[ch];
    if (!isTest && !options?.allowResend) {
      if (current.status === 'sent' || current.status === 'delivered') {
        return current;
      }
    }

    const lockKey = `${alert.id}:${ch}`;
    if (!isTest && inFlightChannelLocks.has(lockKey)) {
      return current;
    }
    if (!isTest) inFlightChannelLocks.add(lockKey);

    try {
      const prior = current.attemptCount ?? 0;
      const result =
        ch === 'whatsapp'
          ? await sendWhatsAppAlert(alert, isTest, prior)
          : await sendSmsAlert(alert, isTest, prior);
      alert.channels[ch] = result;
      return result;
    } catch (err) {
      const errMsg = sanitizeErrorText(
        err instanceof Error ? err.message : `Unexpected ${ch} dispatch error.`
      );
      const fallback: ChannelDispatchResult = {
        channel: ch,
        provider: ch === 'whatsapp' ? 'meta_whatsapp' : resolveActiveSmsProvider().provider,
        status: 'failed',
        configured:
          ch === 'whatsapp'
            ? getWhatsAppPublicStatus().configured
            : getSmsPublicStatus().configured,
        recipientMasked: current.recipientMasked,
        error: errMsg,
        attemptCount: (current.attemptCount ?? 0) + 1,
        lastAttemptAt: new Date().toISOString(),
      };
      alert.channels[ch] = fallback;
      appendAuditLog({
        alertId: alert.id,
        channel: ch,
        provider: fallback.provider,
        attempt: fallback.attemptCount,
        status: 'failed',
        error: errMsg,
        recipientMasked: fallback.recipientMasked,
        isTest,
      });
      return fallback;
    } finally {
      if (!isTest) inFlightChannelLocks.delete(lockKey);
    }
  });

  await Promise.allSettled(jobs);
  syncShortcutFields(alert);
  alert.updatedAt = new Date().toISOString();
  if (!isTest) {
    sosAlerts.set(alert.id, alert);
  }
  return alert.channels;
}

export async function runChannelTest(channel: NotificationChannel): Promise<ChannelDispatchResult> {
  const now = new Date().toISOString();
  const recipient =
    channel === 'whatsapp' ? getEffectiveWhatsappPhone().phone : getEffectiveReceiverPhone().phone;
  const googleMapsUrl = buildGoogleMapsUrl(22.3149, 87.3105);
  const testAlert: SosAlertRecord = {
    id: `TEST-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    submittedAt: now,
    updatedAt: now,
    status: 'acknowledged',
    read: true,
    title: 'Admin Alert Connectivity Verification',
    description: `Real ${channel === 'whatsapp' ? 'WhatsApp' : 'SMS'} connectivity test triggered from Chrono Rescue Admin Settings.`,
    category: 'System Test',
    severity: 'moderate',
    reporterName: 'Chrono Rescue Admin',
    reporterPhone: recipient,
    reporterWhatsapp: channel === 'whatsapp' ? recipient : '',
    reporterContactRaw: recipient,
    locationName: 'Kharagpur Verification Point, West Bengal',
    zone: 'Kharagpur / Paschim Medinipur',
    latitude: 22.3149,
    longitude: 87.3105,
    affectedPeople: 0,
    googleMapsUrl,
    persistedTo: 'server_memory',
    channels: {
      whatsapp: makeEmptyChannelResult('whatsapp'),
      sms: makeEmptyChannelResult('sms'),
    },
    whatsappStatus: makeEmptyChannelResult('whatsapp'),
    smsStatus: makeEmptyChannelResult('sms'),
  };

  return channel === 'whatsapp'
    ? sendWhatsAppAlert(testAlert, true, 0)
    : sendSmsAlert(testAlert, true, 0);
}

export function listSosAlerts(): {
  alerts: SosAlertRecord[];
  unreadCount: number;
  counts: { new: number; acknowledged: number; resolved: number };
} {
  const alerts = Array.from(sosAlerts.values()).sort(
    (a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt)
  );
  let unreadCount = 0;
  const counts = { new: 0, acknowledged: 0, resolved: 0 };
  for (const alert of alerts) {
    if (!alert.read) unreadCount += 1;
    counts[alert.status] += 1;
  }
  return { alerts, unreadCount, counts };
}

export function getSosAlertById(id: string): SosAlertRecord | undefined {
  return sosAlerts.get(id);
}

export function updateSosAlertState(
  id: string,
  patch: { read?: boolean; status?: SosAlertWorkflowStatus }
): SosAlertRecord | null {
  const existing = sosAlerts.get(id);
  if (!existing) return null;
  if (typeof patch.read === 'boolean') {
    existing.read = patch.read;
  }
  if (patch.status) {
    existing.status = patch.status;
    if (patch.status === 'acknowledged' || patch.status === 'resolved') {
      existing.read = true;
    }
  }
  existing.updatedAt = new Date().toISOString();
  sosAlerts.set(id, existing);
  return existing;
}

export function listAuditLogs(limit = 120): NotificationAttemptLog[] {
  return auditLogs.slice(0, Math.min(Math.max(1, limit), MAX_AUDIT_LOGS_STORED));
}

export function applyProviderWebhookStatus(
  channel: NotificationChannel,
  providerMessageId: string,
  nextStatus: NotificationDeliveryStatus,
  detail?: string
): boolean {
  if (!providerMessageId) return false;
  for (const alert of sosAlerts.values()) {
    const chResult = alert.channels[channel];
    if (chResult && chResult.providerMessageId === providerMessageId) {
      chResult.status = nextStatus;
      chResult.lastAttemptAt = new Date().toISOString();
      if (detail) {
        if (nextStatus === 'failed') {
          chResult.error = sanitizeErrorText(detail);
        } else {
          chResult.note = sanitizeErrorText(detail);
        }
      }
      syncShortcutFields(alert);
      alert.updatedAt = chResult.lastAttemptAt;
      appendAuditLog({
        alertId: alert.id,
        channel,
        provider: chResult.provider,
        attempt: chResult.attemptCount,
        status: nextStatus,
        providerMessageId,
        note: detail ? `Webhook update: ${sanitizeErrorText(detail)}` : `Webhook status: ${nextStatus}`,
        recipientMasked: chResult.recipientMasked,
        isTest: false,
      });
      return true;
    }
  }
  return false;
}

export function verifyWhatsAppSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined
): boolean {
  const secret = trimEnv('WHATSAPP_APP_SECRET');
  if (!secret || !signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected =
    'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyTwilioSignature(
  fullUrl: string,
  params: Record<string, string>,
  signatureHeader: string | undefined
): boolean {
  const authToken = trimEnv('TWILIO_AUTH_TOKEN');
  if (!authToken || !signatureHeader) return false;
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + params[key], fullUrl);
  const expected = crypto.createHmac('sha1', authToken).update(data).digest('base64');
  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyMsg91WebhookSecret(providedSecret: string | undefined): boolean {
  const secret = trimEnv('MSG91_WEBHOOK_SECRET');
  if (!secret || !providedSecret) return false;
  const a = Buffer.from(providedSecret.trim());
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
