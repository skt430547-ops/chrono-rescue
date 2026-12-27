import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  buildSafeWhatsAppHref,
  deliveryStatusBadgeClass,
  fetchAdminAuthStatus,
  fetchAdminNotificationSettings,
  fetchNotificationAuditLogs,
  fetchSosAlerts,
  formatDeliveryStatusLabel,
  isSafeExternalMapUrl,
  loginAdmin,
  logoutAdmin,
  retrySosAlertChannel,
  saveAdminNotificationSettings,
  setupAdminPassword,
  triggerChannelTest,
  updateSosAlert,
  type AdminAuthStatus,
  type AdminNotificationSettingsView,
  type ChannelDispatchResult,
  type NotificationAttemptLog,
  type NotificationChannel,
  type SmsProviderPreference,
  type SosAlertRecord,
  type SosAlertWorkflowStatus,
} from '../services/sosNotificationsClient';
import { useToast } from '../components/ToastProvider';

type FilterTab = 'all' | 'unread' | SosAlertWorkflowStatus;

const CHANNEL_META: Record<
  NotificationChannel,
  { label: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  whatsapp: { label: 'WhatsApp', Icon: MessageSquare },
  sms: { label: 'SMS', Icon: Smartphone },
};

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function severityPillClass(severity: SosAlertRecord['severity']): string {
  if (severity === 'critical') return 'border-red-500/50 bg-red-500/15 text-red-300';
  if (severity === 'high') return 'border-orange-500/50 bg-orange-500/15 text-orange-300';
  if (severity === 'moderate' || severity === 'medium')
    return 'border-amber-500/50 bg-amber-500/15 text-amber-300';
  return 'border-sky-500/50 bg-sky-500/15 text-sky-300';
}

export const SosInboxPage: React.FC = () => {
  const { showToast } = useToast();

  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [alerts, setAlerts] = useState<SosAlertRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [counts, setCounts] = useState({ new: 0, acknowledged: 0, resolved: 0 });
  const [settings, setSettings] = useState<AdminNotificationSettingsView | null>(null);
  const [auditLogs, setAuditLogs] = useState<NotificationAttemptLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterTab>('all');

  // Admin WhatsApp & SMS settings form state (non-secret values only)
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [whatsappTemplateName, setWhatsappTemplateName] = useState('');
  const [whatsappTemplateLang, setWhatsappTemplateLang] = useState('en_US');
  const [receiverPhone, setReceiverPhone] = useState('');
  const [providerPref, setProviderPref] = useState<SmsProviderPreference>('auto');
  const [senderId, setSenderId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const [testingChannel, setTestingChannel] = useState<NotificationChannel | null>(null);
  const [testResults, setTestResults] = useState<
    Partial<Record<NotificationChannel, ChannelDispatchResult>>
  >({});
  const [busyAlertId, setBusyAlertId] = useState<string | null>(null);

  const syncAuth = useCallback(async () => {
    setAuthLoading(true);
    try {
      const st = await fetchAdminAuthStatus();
      setAuthStatus(st);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to check admin status.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const applySettingsToForm = (s: AdminNotificationSettingsView) => {
    setSettings(s);
    setWhatsappPhone(s.adminWhatsappE164);
    setWhatsappTemplateName(s.whatsappTemplateName);
    setWhatsappTemplateLang(s.whatsappTemplateLang || 'en_US');
    setReceiverPhone(s.receiverPhoneE164);
    setProviderPref(s.sms.providerPreference);
    setSenderId(s.customSenderId || s.providerAvailability.msg91.senderId);
    setTemplateId(s.customTemplateId || s.providerAvailability.msg91.templateId);
  };

  const loadAll = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) setLoading(true);
      setError(null);
      try {
        const [inbox, loadedSettings, logs] = await Promise.all([
          fetchSosAlerts(),
          fetchAdminNotificationSettings(),
          fetchNotificationAuditLogs(100),
        ]);
        setAlerts(inbox.alerts);
        setUnreadCount(inbox.unreadCount);
        setCounts(inbox.counts);
        applySettingsToForm(loadedSettings);
        setAuditLogs(logs);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load SOS inbox.';
        setError(msg);
        if (msg.toLowerCase().includes('authentication required')) {
          void syncAuth();
        }
      } finally {
        setLoading(false);
      }
    },
    [syncAuth]
  );

  useEffect(() => {
    void syncAuth();
  }, [syncAuth]);

  useEffect(() => {
    if (!authStatus?.authenticated) return;
    void loadAll(true);
    const id = window.setInterval(() => {
      void loadAll(false);
    }, 15000);
    return () => window.clearInterval(id);
  }, [authStatus?.authenticated, loadAll]);

  const filteredAlerts = useMemo(() => {
    if (filter === 'all') return alerts;
    if (filter === 'unread') return alerts.filter((a) => !a.read);
    return alerts.filter((a) => a.status === filter);
  }, [alerts, filter]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!passwordInput.trim()) {
      setAuthError('Enter your admin password.');
      return;
    }
    if (authStatus?.needsSetup && passwordInput !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }

    setAuthSubmitting(true);
    try {
      if (authStatus?.needsSetup) {
        await setupAdminPassword(passwordInput, 'Admin');
        showToast('Admin password configured. WhatsApp & SMS settings unlocked.', 'success');
      } else {
        await loginAdmin(passwordInput);
        showToast('Signed in as Admin.', 'success');
      }
      setPasswordInput('');
      setConfirmPassword('');
      await syncAuth();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await logoutAdmin();
    setAlerts([]);
    setSettings(null);
    setAuditLogs([]);
    setTestResults({});
    showToast('Signed out of Admin notification controls.', 'info');
    await syncAuth();
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const updated = await saveAdminNotificationSettings({
        whatsappPhone: whatsappPhone.trim(),
        whatsappTemplateName: whatsappTemplateName.trim(),
        whatsappTemplateLang: whatsappTemplateLang.trim() || 'en_US',
        receiverPhone: receiverPhone.trim(),
        providerPreference: providerPref,
        msg91SenderId: senderId.trim(),
        msg91TemplateId: templateId.trim(),
      });
      applySettingsToForm(updated);
      showToast('WhatsApp & SMS alert settings saved on the server.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save alert settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestChannel = async (channel: NotificationChannel) => {
    setTestingChannel(channel);
    try {
      const response = await triggerChannelTest(channel);
      setTestResults((prev) => ({ ...prev, [channel]: response.result }));
      const label = CHANNEL_META[channel].label;
      if (response.result.status === 'not_configured') {
        showToast(`${label} provider is not configured on the backend yet.`, 'info');
      } else if (response.result.status === 'failed') {
        showToast(
          `Test ${label} failed: ${response.result.error ?? 'Provider rejected request'}`,
          'error'
        );
      } else {
        showToast(
          `Test ${label} status: ${formatDeliveryStatusLabel(response.result.status)}.`,
          'success'
        );
      }
      await loadAll(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Test request failed.', 'error');
    } finally {
      setTestingChannel(null);
    }
  };

  const handleStatusChange = async (id: string, status: SosAlertWorkflowStatus) => {
    setBusyAlertId(id);
    try {
      await updateSosAlert(id, { status, read: true });
      showToast(`Alert ${id} marked as ${status}.`, 'success');
      await loadAll(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update alert.', 'error');
    } finally {
      setBusyAlertId(null);
    }
  };

  const handleRetryChannels = async (id: string, channel?: NotificationChannel) => {
    setBusyAlertId(id);
    try {
      const res = await retrySosAlertChannel(id, channel);
      if (res.retried.length === 0) {
        showToast(res.note ?? 'Skipped retry to prevent duplicate alerts.', 'info');
      } else {
        showToast(
          `Retried ${res.retried.map((c) => CHANNEL_META[c].label).join(' & ')} for ${id}.`,
          'info'
        );
      }
      await loadAll(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Retry failed.', 'error');
    } finally {
      setBusyAlertId(null);
    }
  };

  if (authLoading) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-[#1D2B40] bg-[#0B1423] p-12 text-sm text-slate-300">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#16C7F4]" aria-hidden="true" />
        Checking admin access...
      </div>
    );
  }

  if (!authStatus?.authenticated) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-[#1D2B40] bg-[#0B1423] p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#16C7F4]/40 bg-[#16C7F4]/10">
            <Lock className="h-5 w-5 text-[#16C7F4]" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              {authStatus?.needsSetup ? 'Set Up Admin Access' : 'Admin Sign-In Required'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              {authStatus?.needsSetup
                ? 'Create the Admin password to unlock WhatsApp & SMS alert number settings, test buttons, and the SOS Inbox.'
                : 'Sign in with your Admin password to manage WhatsApp & SMS alert numbers, test alerts, and SOS records.'}
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleAuthSubmit(e)} className="mt-5 space-y-4">
          <div>
            <label htmlFor="admin-pw" className="block text-xs font-medium text-slate-300">
              {authStatus?.needsSetup ? 'New Admin Password (min 8 characters)' : 'Admin Password'}
            </label>
            <input
              id="admin-pw"
              type="password"
              autoComplete={authStatus?.needsSetup ? 'new-password' : 'current-password'}
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1D2B40] bg-[#080F1C] px-3 text-sm text-white focus:border-[#16C7F4] focus:outline-none"
              placeholder={authStatus?.needsSetup ? 'At least 8 characters' : 'Enter admin password'}
            />
          </div>

          {authStatus?.needsSetup && (
            <div>
              <label htmlFor="admin-pw-confirm" className="block text-xs font-medium text-slate-300">
                Confirm Admin Password
              </label>
              <input
                id="admin-pw-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1D2B40] bg-[#080F1C] px-3 text-sm text-white focus:border-[#16C7F4] focus:outline-none"
                placeholder="Re-enter password"
              />
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={authSubmitting}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#16C7F4] px-4 text-sm font-semibold text-[#050B16] hover:bg-[#58DAF9] disabled:opacity-60"
          >
            {authSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            )}
            {authStatus?.needsSetup ? 'Create Password & Unlock' : 'Sign In to Admin Inbox'}
          </button>
        </form>

        <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
          Your session stays in memory only. WhatsApp and SMS API credentials remain strictly on the backend and are never exposed to ordinary users.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#1D2B40] bg-[#0B1423] p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#16C7F4]/35 bg-[#16C7F4]/10">
            <Bell className="h-5 w-5 text-[#16C7F4]" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-semibold text-white">
                Admin SOS Inbox & WhatsApp / SMS Settings
              </h2>
              {unreadCount > 0 && (
                <span className="rounded-full border border-red-500/50 bg-red-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-red-200">
                  {unreadCount} UNREAD
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Alerts route to your configured <strong className="text-slate-200">WhatsApp</strong> and{' '}
              <strong className="text-slate-200">SMS</strong> numbers (no Email/Gmail). Status{' '}
              <span className="font-mono text-slate-200">Delivered</span> appears only after provider webhook confirmation.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAll(true)}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#1D2B40] bg-[#111C2E] px-3.5 text-xs font-medium text-slate-200 hover:bg-[#192841] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
          <Link
            to="/report-sos"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#16C7F4] px-3.5 text-xs font-semibold text-[#050B16] hover:bg-[#58DAF9]"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            Submit SOS
          </Link>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#334155] bg-[#0B1423] px-3 text-xs font-medium text-slate-300 hover:bg-[#111D30] hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Lock Admin
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-500/45 bg-red-500/10 px-4 py-3 text-xs text-red-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Admin WhatsApp & SMS Settings Form + Test Cards */}
      <div className="grid gap-4 lg:grid-cols-3">
        <form
          onSubmit={(e) => void handleSaveSettings(e)}
          className="rounded-xl border border-[#1D2B40] bg-[#111C2E] p-5 lg:col-span-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-[#16C7F4]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-white">
                Alert Delivery Numbers (WhatsApp & SMS)
              </h3>
            </div>
            <span className="font-mono text-[10px] text-slate-400">
              Email/Gmail Disabled
            </span>
          </div>

          {/* WhatsApp Section */}
          <div className="mt-4 rounded-lg border border-[#20D6A0]/30 bg-[#081A1D]/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#20D6A0]">
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                WhatsApp Alert Configuration (Meta Cloud API)
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold ${
                  settings?.whatsapp.configured
                    ? 'border-[#20D6A0]/45 bg-[#20D6A0]/15 text-[#20D6A0]'
                    : 'border-[#334155] bg-[#0B1423] text-slate-400'
                }`}
              >
                {settings?.whatsapp.configured ? 'CONFIGURED' : 'NOT CONFIGURED'}
              </span>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-1">
                <label htmlFor="wa-receiver" className="block text-xs font-medium text-slate-200">
                  Admin WhatsApp Number
                </label>
                <input
                  id="wa-receiver"
                  type="tel"
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  placeholder="+91XXXXXXXXXX"
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1D2B40] bg-[#080F1C] px-3 font-mono text-xs text-white focus:border-[#20D6A0] focus:outline-none"
                />
                <p className="mt-1 text-[10px] text-slate-400">
                  E.164 format or 10-digit India number ({settings?.adminWhatsappSource ?? 'default'})
                </p>
              </div>

              <div>
                <label htmlFor="wa-template" className="block text-xs font-medium text-slate-300">
                  Template Name (Optional)
                </label>
                <input
                  id="wa-template"
                  type="text"
                  value={whatsappTemplateName}
                  onChange={(e) => setWhatsappTemplateName(e.target.value.toLowerCase())}
                  placeholder="sos_alert_template"
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1D2B40] bg-[#080F1C] px-3 font-mono text-xs text-white focus:border-[#20D6A0] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="wa-lang" className="block text-xs font-medium text-slate-300">
                  Template Language
                </label>
                <input
                  id="wa-lang"
                  type="text"
                  value={whatsappTemplateLang}
                  onChange={(e) => setWhatsappTemplateLang(e.target.value)}
                  placeholder="en_US"
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1D2B40] bg-[#080F1C] px-3 font-mono text-xs text-white focus:border-[#20D6A0] focus:outline-none"
                />
              </div>
            </div>

            {settings?.whatsapp.missingEnvVars && settings.whatsapp.missingEnvVars.length > 0 && (
              <p className="mt-2.5 text-[10px] text-amber-300/90">
                Missing server secrets:{' '}
                <span className="font-mono">{settings.whatsapp.missingEnvVars.join(', ')}</span>
              </p>
            )}
          </div>

          {/* SMS Section */}
          <div className="mt-4 rounded-lg border border-[#1D2B40] bg-[#080F1C] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#58DAF9]">
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                SMS Fallback Configuration (Twilio / MSG91 India DLT)
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold ${
                  settings?.sms.configured
                    ? 'border-[#20D6A0]/45 bg-[#20D6A0]/15 text-[#20D6A0]'
                    : 'border-[#334155] bg-[#0B1423] text-slate-400'
                }`}
              >
                {settings?.sms.configured ? 'CONFIGURED' : 'NOT CONFIGURED'}
              </span>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="sms-receiver" className="block text-xs font-medium text-slate-300">
                  Admin SMS Receiver Number
                </label>
                <input
                  id="sms-receiver"
                  type="tel"
                  value={receiverPhone}
                  onChange={(e) => setReceiverPhone(e.target.value)}
                  placeholder="+91XXXXXXXXXX"
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1D2B40] bg-[#0B1423] px-3 font-mono text-xs text-white focus:border-[#16C7F4] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="sms-provider" className="block text-xs font-medium text-slate-300">
                  Active SMS Provider
                </label>
                <select
                  id="sms-provider"
                  value={providerPref}
                  onChange={(e) => setProviderPref(e.target.value as SmsProviderPreference)}
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1D2B40] bg-[#0B1423] px-3 text-xs text-white focus:border-[#16C7F4] focus:outline-none"
                >
                  <option value="auto">Auto (Twilio first, else MSG91)</option>
                  <option value="twilio">Twilio Programmable SMS</option>
                  <option value="msg91">MSG91 (India DLT Flow API)</option>
                </select>
              </div>

              <div>
                <label htmlFor="msg91-sender" className="block text-xs font-medium text-slate-300">
                  DLT Sender ID (MSG91)
                </label>
                <input
                  id="msg91-sender"
                  type="text"
                  value={senderId}
                  onChange={(e) => setSenderId(e.target.value.toUpperCase())}
                  placeholder="CHRNRS"
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1D2B40] bg-[#0B1423] px-3 font-mono text-xs text-white focus:border-[#16C7F4] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="msg91-tpl" className="block text-xs font-medium text-slate-300">
                  DLT Template ID (MSG91)
                </label>
                <input
                  id="msg91-tpl"
                  type="text"
                  value={templateId}
                  onChange={(e) => setTemplateId(e.target.value)}
                  placeholder="Approved DLT template ID"
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1D2B40] bg-[#0B1423] px-3 font-mono text-xs text-white focus:border-[#16C7F4] focus:outline-none"
                />
              </div>
            </div>

            {settings?.sms.missingEnvVars && settings.sms.missingEnvVars.length > 0 && (
              <p className="mt-2.5 text-[10px] text-amber-300/90">
                Missing server secrets:{' '}
                <span className="font-mono">{settings.sms.missingEnvVars.join(', ')}</span>
              </p>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#1D2B40] pt-4">
            <p className="text-[11px] text-slate-400">
              API tokens and webhook secrets stay strictly in backend environment variables.
            </p>
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#16C7F4] px-4 text-xs font-semibold text-[#050B16] hover:bg-[#58DAF9] disabled:opacity-60"
            >
              {savingSettings ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Save Numbers & Settings
            </button>
          </div>
        </form>

        {/* Independent Channel Test Column */}
        <div className="flex flex-col gap-4">
          {(['whatsapp', 'sms'] as NotificationChannel[]).map((ch) => {
            const meta = CHANNEL_META[ch];
            const Icon = meta.Icon;
            const st = settings?.[ch];
            const lastTest = testResults[ch];
            const isTesting = testingChannel === ch;

            return (
              <div
                key={ch}
                className="flex flex-1 flex-col justify-between rounded-xl border border-[#1D2B40] bg-[#111C2E] p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon
                        className={`h-4 w-4 ${
                          ch === 'whatsapp' ? 'text-[#20D6A0]' : 'text-[#16C7F4]'
                        }`}
                        aria-hidden="true"
                      />
                      <div>
                        <h3 className="text-sm font-semibold text-white">Test {meta.label}</h3>
                        <p className="text-[11px] text-slate-400">
                          {st?.providerLabel ?? 'Backend API'}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold ${
                        st?.configured
                          ? 'border-[#20D6A0]/45 bg-[#20D6A0]/15 text-[#20D6A0]'
                          : 'border-[#334155] bg-[#0B1423] text-slate-400'
                      }`}
                    >
                      {st?.configured ? 'READY' : 'NOT CONFIGURED'}
                    </span>
                  </div>

                  <p className="mt-2 font-mono text-[10px] text-slate-300">
                    Target: {st?.recipientMasked ?? 'not set'}
                  </p>
                  {st?.webhookCallbackUrl && (
                    <p className="mt-1 break-all font-mono text-[9px] text-slate-400">
                      Webhook: {st.webhookCallbackUrl}
                    </p>
                  )}

                  {lastTest && (
                    <div className="mt-2.5 rounded-lg border border-[#1D2B40] bg-[#080F1C] p-2.5 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Last Test</span>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold ${deliveryStatusBadgeClass(
                            lastTest.status
                          )}`}
                        >
                          {formatDeliveryStatusLabel(lastTest.status)}
                        </span>
                      </div>
                      {lastTest.providerMessageId && (
                        <p className="mt-1 truncate font-mono text-[10px] text-sky-300">
                          ID: {lastTest.providerMessageId}
                        </p>
                      )}
                      {lastTest.error && (
                        <p className="mt-1 text-[10px] text-red-300">{lastTest.error}</p>
                      )}
                      {lastTest.note && !lastTest.error && (
                        <p className="mt-1 text-[10px] text-slate-400">{lastTest.note}</p>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleTestChannel(ch)}
                  disabled={isTesting}
                  className={`mt-3 inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors disabled:opacity-60 ${
                    ch === 'whatsapp'
                      ? 'border-[#20D6A0]/45 bg-[#20D6A0]/10 text-[#20D6A0] hover:bg-[#20D6A0]/20'
                      : 'border-[#16C7F4]/40 bg-[#16C7F4]/10 text-[#58DAF9] hover:bg-[#16C7F4]/20'
                  }`}
                >
                  {isTesting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {isTesting ? `Sending Test ${meta.label}...` : `Send Test ${meta.label}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter SOS alerts"
          className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#1D2B40] bg-[#0B1423] p-1"
        >
          {(
            [
              { key: 'all', label: `All (${alerts.length})` },
              { key: 'unread', label: `Unread (${unreadCount})` },
              { key: 'new', label: `New (${counts.new})` },
              { key: 'acknowledged', label: `Acknowledged (${counts.acknowledged})` },
              { key: 'resolved', label: `Resolved (${counts.resolved})` },
            ] as Array<{ key: FilterTab; label: string }>
          ).map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#16C7F4] font-semibold text-[#050B16]'
                    : 'text-slate-300 hover:bg-[#111D30] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <span className="font-mono text-[10px] text-slate-400">Auto-refreshes every 15s</span>
      </div>

      {/* SOS Alert Feed */}
      <div className="space-y-4">
        {loading && alerts.length === 0 ? (
          <div className="flex items-center justify-center rounded-xl border border-[#1D2B40] bg-[#0B1423] p-10 text-sm text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            Loading SOS alerts...
          </div>
        ) : filteredAlerts.length === 0 ? (
          <div className="rounded-xl border border-[#1D2B40] bg-[#0B1423] p-10 text-center">
            <ShieldCheck className="mx-auto h-8 w-8 text-slate-500" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-white">No SOS alerts match this filter</p>
            <p className="mt-1 text-xs text-slate-400">
              Submit a report from{' '}
              <Link to="/report-sos" className="text-[#16C7F4] hover:underline">
                Report SOS
              </Link>{' '}
              to test storage, unique SOS ID generation, and WhatsApp/SMS dispatch.
            </p>
          </div>
        ) : (
          filteredAlerts.map((alert) => {
            const isBusy = busyAlertId === alert.id;
            const waReplyHref = alert.reporterWhatsapp
              ? buildSafeWhatsAppHref(alert.reporterWhatsapp)
              : null;
            const hasRetryable = (['whatsapp', 'sms'] as NotificationChannel[]).some(
              (ch) =>
                alert.channels[ch].status === 'failed' ||
                alert.channels[ch].status === 'not_configured'
            );

            return (
              <article
                key={alert.id}
                className={`rounded-xl border p-5 transition-colors ${
                  !alert.read
                    ? 'border-[#16C7F4]/55 bg-[#0D1A2E]'
                    : 'border-[#1D2B40] bg-[#111C2E]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!alert.read && (
                        <span className="rounded-full bg-[#16C7F4] px-2 py-0.5 font-mono text-[9px] font-bold text-[#050B16]">
                          NEW
                        </span>
                      )}
                      <span className="font-mono text-xs font-semibold text-[#58DAF9]">
                        {alert.id}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${severityPillClass(
                          alert.severity
                        )}`}
                      >
                        {alert.severity}
                      </span>
                      <span className="rounded-full border border-[#334155] bg-[#0B1423] px-2 py-0.5 text-[10px] text-slate-300">
                        {alert.category}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        Stored: {alert.persistedTo === 'supabase' ? 'Supabase' : 'Server Memory'}
                      </span>
                    </div>
                    <h3 className="mt-2 font-display text-base font-semibold text-white">
                      {alert.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">
                      {alert.description}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1 text-right">
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {formatTime(alert.submittedAt)} IST
                    </span>
                    <span className="font-mono text-[10px] uppercase text-slate-300">
                      Workflow: <strong className="text-white">{alert.status}</strong>
                    </span>
                  </div>
                </div>

                {/* Details Grid */}
                <div className="mt-4 grid gap-3 border-y border-[#1D2B40] py-3 text-xs sm:grid-cols-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">Reporter</p>
                    <p className="mt-0.5 font-medium text-white">{alert.reporterName}</p>
                    <p className="font-mono text-[11px] text-slate-300">
                      {alert.reporterPhone || alert.reporterContactRaw}
                    </p>
                    {alert.reporterWhatsapp && waReplyHref && (
                      <a
                        href={waReplyHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-[#20D6A0] hover:underline"
                      >
                        <MessageSquare className="h-3 w-3" aria-hidden="true" />
                        WA: {alert.reporterWhatsapp}
                      </a>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">
                      Exact Location
                    </p>
                    <p className="mt-0.5 font-medium text-white">{alert.locationName}</p>
                    <p className="font-mono text-[11px] tabular-nums text-[#58DAF9]">
                      {alert.latitude.toFixed(6)}, {alert.longitude.toFixed(6)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">
                      Google Maps & Affected
                    </p>
                    <p className="mt-0.5 text-slate-200">
                      Affected: <strong className="font-mono">{alert.affectedPeople}</strong>
                    </p>
                    {isSafeExternalMapUrl(alert.googleMapsUrl) && (
                      <a
                        href={alert.googleMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#16C7F4] hover:underline"
                      >
                        Open Google Maps <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>

                {/* WhatsApp & SMS Delivery Status Cards */}
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {(['whatsapp', 'sms'] as NotificationChannel[]).map((ch) => {
                    const meta = CHANNEL_META[ch];
                    const Icon = meta.Icon;
                    const chRes = alert.channels[ch];
                    return (
                      <div
                        key={ch}
                        className="rounded-lg border border-[#1D2B40] bg-[#080F1C] p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
                            <Icon
                              className={`h-3.5 w-3.5 ${
                                ch === 'whatsapp' ? 'text-[#20D6A0]' : 'text-[#16C7F4]'
                              }`}
                              aria-hidden="true"
                            />
                            {meta.label} ({chRes.provider})
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${deliveryStatusBadgeClass(
                              chRes.status
                            )}`}
                          >
                            {formatDeliveryStatusLabel(chRes.status)}
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-[10px] text-slate-400">
                          To: {chRes.recipientMasked} · Attempts: {chRes.attemptCount}
                          {chRes.httpStatus ? ` · HTTP ${chRes.httpStatus}` : ''}
                        </p>
                        {chRes.providerMessageId && (
                          <p className="mt-1 truncate font-mono text-[10px] text-sky-300">
                            ID: {chRes.providerMessageId}
                          </p>
                        )}
                        {chRes.error && (
                          <p className="mt-1 text-[11px] leading-snug text-red-300">
                            {chRes.error}
                          </p>
                        )}
                        {chRes.note && !chRes.error && (
                          <p className="mt-1 text-[11px] leading-snug text-slate-400">
                            {chRes.note}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <Link
                      to={`/dashboard?select=${encodeURIComponent(alert.id)}`}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#16C7F4]/40 bg-[#16C7F4]/10 px-3 text-xs font-semibold text-[#58DAF9] hover:bg-[#16C7F4]/20"
                    >
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      Open on Map
                    </Link>
                    {alert.status !== 'acknowledged' && alert.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(alert.id, 'acknowledged')}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Acknowledge
                      </button>
                    )}
                    {alert.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(alert.id, 'resolved')}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#20D6A0]/40 bg-[#20D6A0]/15 px-3 text-xs font-semibold text-[#20D6A0] hover:bg-[#20D6A0]/25 disabled:opacity-60"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Resolve Incident
                      </button>
                    )}
                  </div>

                  {hasRetryable && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRetryChannels(alert.id)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#334155] bg-[#0B1423] px-3 text-xs font-medium text-slate-200 hover:bg-[#192841] disabled:opacity-60"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry Failed Alerts
                    </button>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Delivery Attempt Log Table */}
      <section className="rounded-xl border border-[#1D2B40] bg-[#0B1423] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-white">
              WhatsApp & SMS Delivery Attempt Log
            </h3>
            <p className="text-[11px] text-slate-400">
              Chronological record of every server-side WhatsApp and SMS attempt (credentials redacted).
            </p>
          </div>
          <span className="font-mono text-[10px] text-slate-400">
            {auditLogs.length} entries
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#1D2B40] font-mono text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">Timestamp (IST)</th>
                <th className="py-2 pr-3">SOS ID</th>
                <th className="py-2 pr-3">Channel</th>
                <th className="py-2 pr-3">Provider</th>
                <th className="py-2 pr-3">Attempt</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Details / Provider ID</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    No alert attempts recorded yet.
                  </td>
                </tr>
              ) : (
                auditLogs.map((log) => (
                  <tr
                    key={log.id}
                    className="border-b border-[#1D2B40]/60 text-[11px] text-slate-300"
                  >
                    <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[10px] text-slate-400">
                      {formatTime(log.timestamp)}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[#58DAF9]">
                      {log.alertId}
                      {log.isTest && (
                        <span className="ml-1.5 rounded bg-sky-500/20 px-1 py-0.5 text-[9px] text-sky-300">
                          TEST
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 uppercase font-medium">
                      {log.channel}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 uppercase text-slate-400">
                      {log.provider}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 font-mono">#{log.attempt}</td>
                    <td className="whitespace-nowrap py-2.5 pr-3">
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold ${deliveryStatusBadgeClass(
                          log.status
                        )}`}
                      >
                        {formatDeliveryStatusLabel(log.status)}
                      </span>
                    </td>
                    <td className="max-w-[340px] py-2.5">
                      {log.providerMessageId && (
                        <p className="truncate font-mono text-[10px] text-sky-300">
                          ID: {log.providerMessageId}
                        </p>
                      )}
                      {log.error && <p className="text-[10px] text-red-300">{log.error}</p>}
                      {log.note && !log.error && (
                        <p className="text-[10px] text-slate-400">{log.note}</p>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
