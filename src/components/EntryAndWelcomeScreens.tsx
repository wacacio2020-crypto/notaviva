import { Eye, EyeOff, Fingerprint, KeyRound, Lock, Mail, RefreshCw, ShieldCheck, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import {
  hasBiometricEnrollment,
  hasBiometricLoginCredentials,
  isBiometricsSupported,
} from '../utils/biometrics';
import { getPinLockoutState, hasPrivacyPin } from '../utils/noteExtras';

function GreenNotebookEmblem({ className = 'w-10 h-10' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="7" y="4" width="26" height="32" rx="4" fill="#0f172a" />
      <rect x="9" y="6" width="21" height="28" rx="2.5" fill="#16a34a" />
      <rect x="9" y="6" width="4" height="28" rx="1.5" fill="#15803d" />
      <rect x="29.5" y="9" width="2.5" height="22" rx="1" fill="#f8fafc" />
    </svg>
  );
}

interface EntryGateScreenProps {
  onRecoverPinWithGoogle: () => Promise<void>;
  onRecoverPinWithEmail: (email: string, password: string) => Promise<void>;
  onSignInEmail: (email: string, password: string, rememberBiometrics: boolean) => Promise<void>;
  onRegisterEmail: (email: string, password: string, rememberBiometrics: boolean) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
  onPinEnter: (pin: string) => Promise<void>;
  onCreatePinAndEnter: (pin: string) => Promise<void>;
  onBiometricEnter: () => Promise<void>;
  errorMessage?: string | null;
}

export const EntryGateScreen: React.FC<EntryGateScreenProps> = ({
  onRecoverPinWithGoogle,
  onRecoverPinWithEmail,
  onSignInEmail,
  onRegisterEmail,
  onResetPassword,
  onPinEnter,
  onCreatePinAndEnter,
  onBiometricEnter,
  errorMessage,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pinConfigured, setPinConfigured] = useState(() => hasPrivacyPin());
  const [showCreatePinForm, setShowCreatePinForm] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirmInput, setPinConfirmInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [rememberBio, setRememberBio] = useState(() => hasBiometricEnrollment());
  const [bioSupported, setBioSupported] = useState(false);
  const [bioEnrolled, setBioEnrolled] = useState(() => hasBiometricEnrollment());
  const [bioHasCloudCreds, setBioHasCloudCreds] = useState(() => hasBiometricLoginCredentials());
  const [busyAction, setBusyAction] = useState<'google' | 'bio' | 'pin' | 'email' | 'reset' | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localInfo, setLocalInfo] = useState<string | null>(null);
  const [showAccountPanel, setShowAccountPanel] = useState(false);
  const [lockoutSeconds, setLockoutSeconds] = useState(() => getPinLockoutState().remainingSeconds);

  useEffect(() => {
    let active = true;
    setPinConfigured(hasPrivacyPin());
    setBioEnrolled(hasBiometricEnrollment());
    setBioHasCloudCreds(hasBiometricLoginCredentials());
    setLockoutSeconds(getPinLockoutState().remainingSeconds);
    isBiometricsSupported().then((supported) => {
      if (active) setBioSupported(supported);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const id = setInterval(() => {
      const next = getPinLockoutState().remainingSeconds;
      setLockoutSeconds(next);
      if (next <= 0) {
        setLocalError((prev) => (prev && prev.includes('Aguarde') ? null : prev));
      }
    }, 1000);
    return () => clearInterval(id);
  }, [lockoutSeconds]);

  const displayedError = localError || errorMessage;

  async function handleRecoverGoogleClick() {
    setLocalError(null);
    setLocalInfo(null);
    setBusyAction('google');
    try {
      await onRecoverPinWithGoogle();
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Não foi possível confirmar sua identidade.'
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    setLocalInfo(null);
    const cleaned = pinInput.trim();

    if (!pinConfigured) {
      if (cleaned.length < 4 || cleaned.length > 8) {
        setLocalError('Escolha um PIN de 4 a 8 dígitos ou caracteres.');
        return;
      }
      if (cleaned !== pinConfirmInput.trim()) {
        setLocalError('Os dois campos do PIN não coincidem.');
        return;
      }
      setBusyAction('pin');
      try {
        await onCreatePinAndEnter(cleaned);
        setPinConfigured(true);
        setPinInput('');
        setPinConfirmInput('');
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : 'Não foi possível salvar o PIN.');
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (!cleaned) {
      setLocalError('Digite seu PIN para entrar no caderno.');
      return;
    }

    const currentLock = getPinLockoutState();
    if (currentLock.remainingSeconds > 0) {
      setLockoutSeconds(currentLock.remainingSeconds);
      setLocalError(`Muitas tentativas incorretas. Aguarde ${currentLock.remainingSeconds}s para tentar novamente.`);
      return;
    }

    setBusyAction('pin');
    try {
      await onPinEnter(cleaned);
      setPinInput('');
      setLockoutSeconds(0);
    } catch (err) {
      const nextLock = getPinLockoutState();
      setLockoutSeconds(nextLock.remainingSeconds);
      setLocalError(err instanceof Error ? err.message : 'PIN incorreto. Tente novamente.');
      setPinInput('');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleBiometricClick() {
    setLocalError(null);
    setLocalInfo(null);
    setBusyAction('bio');
    try {
      await onBiometricEnter();
      setBioEnrolled(hasBiometricEnrollment());
      setBioHasCloudCreds(hasBiometricLoginCredentials());
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Não foi possível validar a impressão digital / biometria.'
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    setLocalInfo(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Digite um e-mail válido.');
      return;
    }
    if (password.length < 6) {
      setLocalError('A senha precisa ter pelo menos 6 caracteres.');
      return;
    }

    setBusyAction('email');
    try {
      if (pinConfigured && authMode === 'login') {
        await onRecoverPinWithEmail(trimmedEmail, password);
      } else if (authMode === 'login') {
        await onSignInEmail(trimmedEmail, password, bioSupported && rememberBio);
      } else {
        await onRegisterEmail(trimmedEmail, password, bioSupported && rememberBio);
      }
      setBioEnrolled(hasBiometricEnrollment());
      setBioHasCloudCreds(hasBiometricLoginCredentials());
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Falha na autenticação por e-mail.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleForgotPassword() {
    setLocalError(null);
    setLocalInfo(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Digite seu e-mail acima para receber o link de redefinição de senha.');
      return;
    }
    setBusyAction('reset');
    try {
      await onResetPassword(trimmedEmail);
      setLocalInfo(`Enviamos um link para redefinir sua senha para ${trimmedEmail}.`);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Não foi possível enviar o e-mail de recuperação.'
      );
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="min-h-[100dvh] w-full overflow-y-auto flex items-center justify-center p-4 py-6 bg-[#0d3320] bg-[radial-gradient(circle_at_top,_rgba(16,185,129,0.18),_transparent_62%)]">
      <div className="w-full max-w-[430px] rounded-2xl bg-[#fbfaf6] text-slate-900 border border-black/10 shadow-2xl p-6 sm:p-8 text-center space-y-4">
        <div className="flex justify-center">
          <GreenNotebookEmblem className="w-10 h-10" />
        </div>

        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            NotaViva
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-xs mx-auto">
            Desbloqueie com PIN ou biometria para abrir seus cadernos. O Google fica dentro do aplicativo, só para sincronizar na nuvem.
          </p>
        </div>

        <div className="space-y-2.5 pt-1">
          {pinConfigured ? (
            <form
              onSubmit={handlePinSubmit}
              className="p-3 rounded-xl bg-slate-100/90 border border-slate-300/90 space-y-2 text-left"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Entrar com PIN deste aparelho</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Ativo</span>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={8}
                    autoComplete="current-password"
                    disabled={lockoutSeconds > 0}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder={lockoutSeconds > 0 ? `Aguarde ${lockoutSeconds}s` : 'PIN (4 a 8 dígitos)'}
                    className="w-full min-h-[40px] pl-3 pr-9 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-mono tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 disabled:opacity-60 focus:outline-none focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={busyAction !== null || lockoutSeconds > 0 || !pinInput.trim()}
                  className="min-h-[40px] px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  {lockoutSeconds > 0
                    ? `${lockoutSeconds}s`
                    : busyAction === 'pin'
                    ? 'Abrindo...'
                    : 'Entrar'}
                </button>
              </div>
            </form>
          ) : !showCreatePinForm ? (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => {
                setShowCreatePinForm(true);
                setLocalError(null);
                setLocalInfo(null);
              }}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 border border-slate-300 text-slate-800 text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Criar PIN para entrar neste aparelho</span>
            </button>
          ) : (
            <form
              onSubmit={handlePinSubmit}
              className="p-3 rounded-xl bg-slate-100/90 border border-slate-300 space-y-2 text-left"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Definir PIN de entrada (Web & Android)</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreatePinForm(false);
                    setPinInput('');
                    setPinConfirmInput('');
                    setLocalError(null);
                  }}
                  className="text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={8}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Crie um PIN (4 a 8 dígitos)"
                  className="w-full min-h-[40px] pl-3 pr-9 py-1.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <input
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                maxLength={8}
                value={pinConfirmInput}
                onChange={(e) => setPinConfirmInput(e.target.value)}
                placeholder="Confirmar PIN"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
              />
              <button
                type="submit"
                disabled={busyAction !== null}
                className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {busyAction === 'pin' ? 'Salvando PIN...' : 'Salvar PIN e entrar no caderno'}
              </button>
            </form>
          )}

          {bioSupported ? (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleBiometricClick}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100/90 active:bg-emerald-100 border border-emerald-300 text-emerald-900 text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Fingerprint className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                {busyAction === 'bio'
                  ? 'Validando biometria...'
                  : bioEnrolled
                  ? bioHasCloudCreds
                    ? 'Entrar com digital / biometria (nuvem)'
                    : 'Entrar com digital / biometria'
                  : 'Ativar e entrar com digital / biometria'}
              </span>
            </button>
          ) : (
            <div className="px-3 py-2 rounded-xl bg-slate-100/90 border border-slate-200 text-[11px] text-slate-500 flex items-center justify-center gap-1.5">
              <Fingerprint className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>Biometria disponível em celulares, app instalado e navegadores compatíveis.</span>
            </div>
          )}
        </div>

        <div className="pt-1">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => {
              setShowAccountPanel((v) => !v);
              setLocalError(null);
              setLocalInfo(null);
            }}
            className="text-xs text-slate-500 hover:text-emerald-700 hover:underline underline-offset-4 py-1 cursor-pointer"
          >
            {showAccountPanel
              ? 'Fechar'
              : pinConfigured
              ? 'Esqueci o PIN'
              : 'Já tenho conta: conectar com e-mail'}
          </button>
        </div>

        {showAccountPanel && (
          <>
        <div className="relative flex items-center py-0.5">
          <div className="flex-grow border-t border-slate-200" />
          <span className="shrink-0 mx-3 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            {pinConfigured ? 'prove que é você para criar um PIN novo' : 'conectar conta com e-mail e senha'}
          </span>
          <div className="flex-grow border-t border-slate-200" />
        </div>

        <form onSubmit={handleEmailSubmit} className="space-y-2.5 text-left">
          {!pinConfigured && (
          <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-200/70 border border-slate-200 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setLocalError(null);
                setLocalInfo(null);
              }}
              className={`py-1.5 rounded-lg transition-colors cursor-pointer ${
                authMode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Já tenho conta
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setLocalError(null);
                setLocalInfo(null);
              }}
              className={`py-1.5 rounded-lg transition-colors cursor-pointer ${
                authMode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Criar conta
            </button>
          </div>
          )}

          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Seu e-mail"
              className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="relative">
            <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={authMode === 'login' ? 'Sua senha' : 'Crie uma senha (mín. 6 caracteres)'}
              className="w-full min-h-[42px] pl-9 pr-10 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {bioSupported && (
            <label className="flex items-center gap-2 text-xs text-slate-600 select-none cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={rememberBio}
                onChange={(e) => setRememberBio(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 rounded"
              />
              <span>Usar digital / biometria nos próximos acessos</span>
            </label>
          )}

          <button
            type="submit"
            disabled={busyAction !== null}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
          >
            {busyAction === 'email'
              ? authMode === 'login'
                ? 'Entrando...'
                : 'Criando conta...'
              : pinConfigured
              ? 'Confirmar identidade e criar PIN novo'
              : authMode === 'login'
              ? 'Entrar com e-mail e senha'
              : 'Criar conta com e-mail'}
          </button>

          {authMode === 'login' && (
            <div className="text-right">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleForgotPassword}
                className="text-xs text-slate-500 hover:text-emerald-700 hover:underline cursor-pointer"
              >
                {busyAction === 'reset' ? 'Enviando...' : 'Esqueci minha senha'}
              </button>
            </div>
          )}
        </form>

        {pinConfigured && (
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleRecoverGoogleClick}
            className="text-xs text-slate-500 hover:text-emerald-700 hover:underline underline-offset-4 py-1 cursor-pointer"
          >
            {busyAction === 'google'
              ? 'Confirmando...'
              : 'Provar identidade com a minha conta Google'}
          </button>
        )}
          </>
        )}

        {localInfo && (
          <p
            role="status"
            aria-live="polite"
            className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-left leading-relaxed"
          >
            {localInfo}
          </p>
        )}

        {displayedError && (
          <p
            role="alert"
            className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-left leading-relaxed"
          >
            {displayedError}
          </p>
        )}

        <p className="text-[11px] text-emerald-800 font-medium pt-0.5">
          {pinConfigured
            ? 'PIN ativo neste aparelho: digite seu PIN acima ou use sua biometria.'
            : 'Primeira vez neste aparelho: crie um PIN para entrar. Depois de desbloquear, conecte o Google dentro do aplicativo para sincronizar.'}
        </p>

        <div className="pt-2.5 border-t border-slate-200/80 text-[11px] text-slate-500">
          Somente seu PIN ou sua biometria abre as suas anotações neste aparelho.
        </div>
      </div>
    </div>
  );
};

interface EmailVerificationScreenProps {
  email: string;
  onCheckVerified: () => Promise<boolean>;
  onResendEmail: () => Promise<void>;
  onContinueLocal: () => void;
  onSignOut: () => Promise<void>;
}

export const EmailVerificationScreen: React.FC<EmailVerificationScreenProps> = ({
  email,
  onCheckVerified,
  onResendEmail,
  onContinueLocal,
  onSignOut,
}) => {
  const [busy, setBusy] = useState<'check' | 'resend' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleCheck() {
    setBusy('check');
    setFeedback(null);
    try {
      const ok = await onCheckVerified();
      if (!ok) {
        setFeedback('Ainda não detectamos a confirmação. Abra o link enviado para o seu e-mail e tente novamente.');
      }
    } catch {
      setFeedback('Não foi possível verificar agora. Tente novamente em instantes.');
    } finally {
      setBusy(null);
    }
  }

  async function handleResend() {
    setBusy('resend');
    setFeedback(null);
    try {
      await onResendEmail();
      setFeedback('Novo e-mail de confirmação enviado! Confira sua caixa de entrada e o spam.');
    } catch {
      setFeedback('Aguarde alguns instantes antes de pedir um novo envio.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="min-h-[100dvh] w-full flex items-center justify-center p-4 bg-[#0d3320] bg-[radial-gradient(circle_at_top,_rgba(16,185,129,0.18),_transparent_62%)]">
      <div className="w-full max-w-[420px] rounded-2xl bg-[#fbfaf6] text-slate-900 border border-black/10 shadow-2xl p-7 text-center space-y-4">
        <div className="flex justify-center">
          <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <Mail className="w-6 h-6" />
          </div>
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Confirme seu e-mail
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Enviamos um link de confirmação para <strong>{email}</strong>. Confirme o e-mail para liberar a sincronização na nuvem.
          </p>
        </div>

        {feedback && (
          <p className="text-xs text-slate-700 bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 text-left">
            {feedback}
          </p>
        )}

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleCheck}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${busy === 'check' ? 'animate-spin' : ''}`} />
            <span>{busy === 'check' ? 'Verificando...' : 'Já confirmei meu e-mail'}</span>
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={handleResend}
            className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
          >
            {busy === 'resend' ? 'Reenviando...' : 'Reenviar link de confirmação'}
          </button>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-xs">
          <button
            type="button"
            onClick={onContinueLocal}
            className="text-emerald-700 hover:underline font-semibold cursor-pointer"
          >
            Usar modo local agora
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
          >
            Voltar ao login
          </button>
        </div>
      </div>
    </div>
  );
};

interface WelcomeOnboardingModalProps {
  isOpen: boolean;
  onCreateSampleNote: () => void;
  onStartEmpty: () => void;
  onClose: () => void;
}

export const WelcomeOnboardingModal: React.FC<WelcomeOnboardingModalProps> = ({
  isOpen,
  onCreateSampleNote,
  onStartEmpty,
  onClose,
}) => {
  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Bem-vindo ao NotaViva"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-[#fbfaf6] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 sm:p-7 space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <GreenNotebookEmblem className="w-7 h-7 shrink-0" />
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate">
              Bem-vindo ao NotaViva
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ol className="space-y-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <li className="flex items-start gap-3">
            <span className="w-7 h-7 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
              1
            </span>
            <p>
              <strong className="text-slate-900 dark:text-white">Crie notas</strong> com o botão
              verde “+ Nova Nota” ou use modelos prontos. Tudo salva sozinho.
            </p>
          </li>

          <li className="flex items-start gap-3">
            <span className="w-7 h-7 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
              2
            </span>
            <p>
              <strong className="text-slate-900 dark:text-white">Organize</strong> em cadernos e
              etiquetas, e ache tudo pela busca — com filtros rápidos por palavra, prazo, imagem ou
              prioridade.
            </p>
          </li>

          <li className="flex items-start gap-3">
            <span className="w-7 h-7 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
              3
            </span>
            <p>
              <strong className="text-slate-900 dark:text-white">Suas notas sincronizam</strong>{' '}
              entre celular e computador com seu login Google ou e-mail e senha. Só você abre este
              caderno.
            </p>
          </li>
        </ol>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCreateSampleNote}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Criar uma nota de exemplo
          </button>
          <button
            type="button"
            onClick={onStartEmpty}
            className="min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-medium transition-colors cursor-pointer"
          >
            Começar sem exemplo
          </button>
        </div>
      </div>
    </div>
  );
};
