import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import {
  AuthSession,
  continueInDemoMode,
  DEMO_OPERATOR_ACCOUNT,
  formatPhoneHint,
  getSupabaseAuthConfigStatus,
  sendPhoneOtp,
  signInWithEmailPassword,
  signInWithGoogle,
  verifyPhoneOtp,
} from '../lib/auth';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (session: AuthSession) => void;
}

const OTP_LENGTH = 6;
const RESEND_SECONDS = 30;

type AuthTab = 'email' | 'phone';

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const authStatus = getSupabaseAuthConfigStatus();
  const [activeTab, setActiveTab] = useState<AuthTab>('email');
  const [step, setStep] = useState<'credentials' | 'otp'>('credentials');

  // Email/password state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>('signin');
  const [loadingEmail, setLoadingEmail] = useState(false);

  // Phone/OTP state
  const [phone, setPhone] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [copiedOtp, setCopiedOtp] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingSend, setLoadingSend] = useState(false);
  const [loadingVerify, setLoadingVerify] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [devToastVisible, setDevToastVisible] = useState(false);

  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (!isOpen) {
      setError(null);
      setNotice(null);
      setDevToastVisible(false);
      return;
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((v) => v - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  useEffect(() => {
    if (isOpen && step === 'otp') {
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 60);
    }
  }, [isOpen, step]);

  if (!isOpen) return null;

  const handleContinueDemo = () => {
    setError(null);
    const session = continueInDemoMode();
    onSuccess(session);
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setNotice(null);
    setLoadingGoogle(true);
    try {
      const res = await signInWithGoogle();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (res.session) {
        onSuccess(res.session);
      }
    } catch {
      setError('Google sign-in encountered an unexpected error. Try Demo / Local Mode below.');
    } finally {
      setLoadingGoogle(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoadingEmail(true);
    try {
      const res = await signInWithEmailPassword(email, password, emailMode);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (res.message) {
        setNotice(res.message);
        return;
      }
      onSuccess(res.session);
    } catch {
      setError('Unable to sign in right now. You can continue in Demo / Local Mode below.');
    } finally {
      setLoadingEmail(false);
    }
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setNotice(null);
    setCopiedOtp(false);
    setLoadingSend(true);
    try {
      const res = await sendPhoneOtp(phone);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setPhone(formatPhoneHint(res.phone));
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setResendIn(RESEND_SECONDS);
      setStep('otp');
      if (res.devOtp) {
        setDevOtp(res.devOtp);
        setDevToastVisible(true);
      } else {
        setDevOtp(null);
        setDevToastVisible(false);
      }
    } catch {
      setError('Unable to send OTP right now. You can continue in Demo / Local Mode below.');
    } finally {
      setLoadingSend(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    const digitsOnly = value.replace(/\D/g, '');
    if (!digitsOnly) {
      const next = [...otpDigits];
      next[index] = '';
      setOtpDigits(next);
      return;
    }

    if (digitsOnly.length > 1) {
      const next = [...otpDigits];
      for (let i = 0; i < OTP_LENGTH; i++) {
        if (digitsOnly[i]) next[i] = digitsOnly[i];
      }
      setOtpDigits(next);
      const focusIdx = Math.min(OTP_LENGTH - 1, digitsOnly.length);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[index] = digitsOnly;
    setOtpDigits(next);
    setError(null);
    if (index < OTP_LENGTH - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      const next = [...otpDigits];
      next[index - 1] = '';
      setOtpDigits(next);
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) return;
    e.preventDefault();
    const next = Array(OTP_LENGTH).fill('');
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setOtpDigits(next);
    setError(null);
    otpInputRefs.current[Math.min(OTP_LENGTH - 1, pasted.length - 1)]?.focus();
  };

  const handleCopyDevOtp = async () => {
    if (!devOtp) return;
    try {
      await navigator.clipboard.writeText(devOtp);
      setCopiedOtp(true);
      window.setTimeout(() => setCopiedOtp(false), 1800);
    } catch {
      setOtpDigits(devOtp.split('').slice(0, OTP_LENGTH));
      setCopiedOtp(true);
      window.setTimeout(() => setCopiedOtp(false), 1800);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoadingVerify(true);
    try {
      const code = otpDigits.join('');
      const res = await verifyPhoneOtp(phone, code, devOtp ?? undefined);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setDevToastVisible(false);
      onSuccess(res.session);
    } catch {
      setError('Verification failed unexpectedly. Try Demo / Local Mode below.');
    } finally {
      setLoadingVerify(false);
    }
  };

  return (
    <div
      className="font-suisse fixed inset-0 z-[1500] flex items-center justify-center bg-[#080A19]/75 p-4 backdrop-blur-[12px]"
      onClick={onClose}
    >
      {/* In-app Open-Source Dev OTP Toast */}
      {devToastVisible && devOtp && step === 'otp' && (
        <div
          onClick={(e) => e.stopPropagation()}
          role="status"
          aria-live="polite"
          className="fixed top-5 right-5 z-[1600] w-[290px] rounded-[16px] border border-white/[0.14] bg-[rgba(17,16,15,0.92)] p-3.5 text-white shadow-2xl backdrop-blur-[24px]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#20D6A0]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Open-Source Dev OTP Toast</span>
            </div>
            <button
              type="button"
              onClick={() => setDevToastVisible(false)}
              aria-label="Dismiss OTP toast"
              className="rounded p-0.5 text-white/50 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-white/65">
            Free local verification code for <span className="text-white/90">{phone}</span> (no SMS cost).
          </p>
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-[10px] border border-white/10 bg-white/[0.06] px-3 py-2">
            <span className="font-mono text-[20px] font-semibold tracking-[0.22em] text-white tabular-nums">
              {devOtp}
            </span>
            <button
              type="button"
              onClick={handleCopyDevOtp}
              className="inline-flex h-7 items-center gap-1 rounded-full bg-[#E9E9E9] px-2.5 text-[11px] font-medium text-[#0A0707] transition-colors hover:bg-white"
            >
              {copiedOtp ? (
                <>
                  <Check className="h-3 w-3" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  <span>Copy OTP</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Main Glassmorphic Login Card */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="chrono-login-title"
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[92vh] w-full max-w-[430px] overflow-y-auto rounded-[24px] border border-white/[0.1] bg-[rgba(17,16,15,0.82)] p-6 text-white shadow-2xl backdrop-blur-[24px] sm:p-7"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close login modal"
          className="absolute top-5 right-5 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-white/70 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Brand */}
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/20 bg-white/10">
            <ShieldAlert className="h-3.5 w-3.5 text-white" aria-hidden="true" />
          </span>
          <span className="font-mono text-[12px] font-semibold tracking-[0.16em] text-white uppercase">
            CHRONO RESCUE
          </span>
        </div>

        <h2
          id="chrono-login-title"
          className="mt-4 text-[25px] font-normal leading-tight tracking-[-0.025em] text-white"
        >
          {step === 'otp' ? 'Verify your phone' : 'Sign in to Command Center'}
        </h2>
        <p className="mt-1 text-[13px] text-white/60">
          {step === 'otp'
            ? `Enter the 6-digit code sent to ${phone}.`
            : 'Access live triage, GPS dispatch, and incident routing.'}
        </p>

        {/* Auth Mode Status Badge */}
        <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10px] font-medium text-white/80">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              authStatus.configured ? 'bg-[#20D6A0]' : 'bg-sky-400'
            }`}
          />
          <span>
            {authStatus.configured
              ? 'Supabase Auth Connected'
              : authStatus.demoAllowed
              ? 'Demo / Local Mode · Zero Credentials Required'
              : 'Supabase Auth Required'}
          </span>
        </div>

        {/* Inline Config Warning Banner (only shown when explicit Supabase mode is misconfigured) */}
        {authStatus.warning && (
          <div
            role="status"
            className="mt-3 flex items-start gap-2 rounded-[12px] border border-amber-400/35 bg-amber-500/12 px-3 py-2 text-[11px] leading-snug text-amber-200"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
            <span>{authStatus.warning}</span>
          </div>
        )}

        {/* Inline Error Banner */}
        {error && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-[12px] border border-red-400/40 bg-red-500/15 px-3 py-2 text-[12px] leading-snug text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-300" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Inline Info Notice */}
        {notice && (
          <div
            role="status"
            className="mt-3 rounded-[12px] border border-emerald-400/35 bg-emerald-500/12 px-3 py-2 text-[12px] leading-snug text-emerald-200"
          >
            {notice}
          </div>
        )}

        {step === 'credentials' ? (
          <div className="mt-4 space-y-4">
            {/* Google Sign-In */}
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loadingGoogle}
              className="flex h-[44px] w-full items-center justify-center gap-2.5 rounded-full border border-white/15 bg-white/[0.08] px-4 text-[13px] font-medium text-white transition-colors hover:bg-white/[0.14] disabled:opacity-60"
            >
              {loadingGoogle ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
                  />
                </svg>
              )}
              <span>Continue with Google</span>
            </button>

            {/* Tab Switcher: Email / Password vs Phone / OTP */}
            <div className="grid grid-cols-2 gap-1 rounded-[12px] border border-white/10 bg-white/[0.04] p-1">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('email');
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-[8px] py-1.5 text-[12px] font-medium transition-colors ${
                  activeTab === 'email'
                    ? 'bg-white/15 text-white'
                    : 'text-white/55 hover:text-white/85'
                }`}
              >
                Email / Password
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('phone');
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-[8px] py-1.5 text-[12px] font-medium transition-colors ${
                  activeTab === 'phone'
                    ? 'bg-white/15 text-white'
                    : 'text-white/55 hover:text-white/85'
                }`}
              >
                Phone / OTP
              </button>
            </div>

            {activeTab === 'email' ? (
              <form onSubmit={handleEmailSubmit} className="space-y-3">
                <div>
                  <label
                    htmlFor="login-email-input"
                    className="mb-1 block text-[11px] font-medium text-white/65"
                  >
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-white/40"
                      aria-hidden="true"
                    />
                    <input
                      id="login-email-input"
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setError(null);
                      }}
                      placeholder="operator@chrono-rescue.local"
                      autoComplete="email"
                      className="h-[44px] w-full rounded-[12px] border border-white/12 bg-white/[0.05] pr-3 pl-10 text-[13px] text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-password-input"
                    className="mb-1 block text-[11px] font-medium text-white/65"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <KeyRound
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-white/40"
                      aria-hidden="true"
                    />
                    <input
                      id="login-password-input"
                      type="password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setError(null);
                      }}
                      placeholder="Minimum 6 characters"
                      autoComplete={emailMode === 'signup' ? 'new-password' : 'current-password'}
                      className="h-[44px] w-full rounded-[12px] border border-white/12 bg-white/[0.05] pr-3 pl-10 text-[13px] text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loadingEmail}
                  className="inline-flex h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#E9E9E9] text-[13px] font-medium text-[#0A0707] transition-colors hover:bg-white disabled:opacity-60"
                >
                  {loadingEmail && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{emailMode === 'signin' ? 'Sign In' : 'Create Account'}</span>
                </button>

                <p className="text-center text-[11px] text-white/55">
                  {emailMode === 'signin' ? 'Need an operator account?' : 'Already have an account?'}{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setEmailMode((m) => (m === 'signin' ? 'signup' : 'signin'));
                      setError(null);
                      setNotice(null);
                    }}
                    className="font-medium text-white hover:underline"
                  >
                    {emailMode === 'signin' ? 'Sign up' : 'Sign in'}
                  </button>
                </p>
              </form>
            ) : (
              <form onSubmit={handleSendOtp} className="space-y-3">
                <div>
                  <label
                    htmlFor="login-phone-input"
                    className="mb-1 block text-[11px] font-medium text-white/65"
                  >
                    Phone Number
                  </label>
                  <div className="relative">
                    <Phone
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-white/40"
                      aria-hidden="true"
                    />
                    <input
                      id="login-phone-input"
                      type="tel"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        setError(null);
                      }}
                      placeholder="+91 XXXXXXXXXX"
                      className="h-[44px] w-full rounded-[12px] border border-white/12 bg-white/[0.05] pr-3 pl-10 font-mono text-[14px] text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loadingSend}
                  className="inline-flex h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#E9E9E9] text-[13px] font-medium text-[#0A0707] transition-colors hover:bg-white disabled:opacity-60"
                >
                  {loadingSend && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>Send OTP</span>
                </button>
              </form>
            )}
          </div>
        ) : (
          <form onSubmit={handleVerifyOtp} className="mt-4 space-y-4">
            <button
              type="button"
              onClick={() => {
                setStep('credentials');
                setError(null);
                setDevToastVisible(false);
              }}
              className="inline-flex items-center gap-1.5 text-[12px] text-white/65 transition-colors hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Change phone number</span>
            </button>

            <div className="flex items-center justify-between gap-2">
              {otpDigits.map((digit, i) => (
                <input
                  key={i}
                  ref={(el) => {
                    otpInputRefs.current[i] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  aria-label={`OTP digit ${i + 1}`}
                  value={digit}
                  onChange={(e) => handleOtpChange(i, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(i, e)}
                  onPaste={handleOtpPaste}
                  className="h-[50px] w-full min-w-0 rounded-[12px] border border-white/15 bg-white/[0.06] text-center font-mono text-[20px] font-medium text-white tabular-nums transition-colors focus:border-white focus:bg-white/[0.1] focus:outline-none"
                />
              ))}
            </div>

            <button
              type="submit"
              disabled={loadingVerify}
              className="inline-flex h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#E9E9E9] text-[13px] font-medium text-[#0A0707] transition-colors hover:bg-white disabled:opacity-60"
            >
              {loadingVerify && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>Verify & Open Command Center</span>
            </button>

            <div className="flex items-center justify-between text-[12px] text-white/55">
              <span>
                {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Didn’t receive a code?'}
              </span>
              <button
                type="button"
                disabled={resendIn > 0 || loadingSend}
                onClick={() => void handleSendOtp()}
                className="font-medium text-white transition-opacity hover:underline disabled:opacity-35 disabled:no-underline"
              >
                Resend OTP
              </button>
            </div>
          </form>
        )}

        {/* Demo Operator Account Quick Access (hidden when production enforces Supabase auth) */}
        {authStatus.demoAllowed && (
          <div className="mt-5 border-t border-white/10 pt-4">
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-[12px] border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px]">
              <div className="min-w-0">
                <p className="truncate font-medium text-white">{DEMO_OPERATOR_ACCOUNT.name}</p>
                <p className="truncate font-mono text-[10px] text-white/55">
                  {DEMO_OPERATOR_ACCOUNT.email}
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-[#20D6A0]/35 bg-[#20D6A0]/12 px-2 py-0.5 font-mono text-[9px] font-semibold text-[#20D6A0]">
                {DEMO_OPERATOR_ACCOUNT.role.toUpperCase()}
              </span>
            </div>
            <button
              type="button"
              onClick={handleContinueDemo}
              className="flex h-[42px] w-full items-center justify-center gap-2 rounded-full border border-[#20D6A0]/45 bg-[#20D6A0]/12 px-4 text-[13px] font-medium text-[#20D6A0] transition-colors hover:bg-[#20D6A0]/22"
            >
              <UserCheck className="h-4 w-4" aria-hidden="true" />
              <span>Enter as Demo Operator</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
