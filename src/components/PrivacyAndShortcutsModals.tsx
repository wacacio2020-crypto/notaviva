import { Eye, EyeOff, Fingerprint, KeyRound, Keyboard, Lock, ShieldCheck, Trash2, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  enrollBiometrics,
  hasBiometricEnrollment,
  isBiometricsSupported,
  removeBiometrics,
  verifyBiometrics,
} from '../utils/biometrics';
import {
  clearPrivacyPin,
  getPinLockoutState,
  hasPrivacyPin,
  resetPinLockout,
  savePrivacyPin,
  verifyPrivacyPinWithGuard,
} from '../utils/noteExtras';
import { AUTO_LOCK_OPTIONS, type AutoLockMinutes } from '../utils/userPrefs';

export const PinLockScreen: React.FC<{
  onUnlock: () => void;
  userEmail?: string | null;
  cloudSynced?: boolean;
  onSignOut?: () => Promise<void> | void;
  canResetPin?: boolean;
  onResetPin?: (pin: string) => Promise<void>;
}> = ({ onUnlock, userEmail, cloudSynced = false, onSignOut, canResetPin = false, onResetPin }) => {
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [bioReady, setBioReady] = useState(false);
  const [newPinInput, setNewPinInput] = useState('');
  const [newPinConfirm, setNewPinConfirm] = useState('');
  const [lockoutSeconds, setLockoutSeconds] = useState(() => getPinLockoutState().remainingSeconds);

  useEffect(() => {
    let mounted = true;
    if (hasBiometricEnrollment()) {
      isBiometricsSupported().then((supported) => {
        if (mounted) setBioReady(supported);
      });
    }
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const id = setInterval(() => {
      const next = getPinLockoutState().remainingSeconds;
      setLockoutSeconds(next);
      if (next <= 0) {
        setErrorMsg((prev) => (prev && prev.includes('Aguarde') ? null : prev));
      }
    }, 1000);
    return () => clearInterval(id);
  }, [lockoutSeconds]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pinInput.trim()) return;
    const currentLock = getPinLockoutState();
    if (currentLock.remainingSeconds > 0) {
      setLockoutSeconds(currentLock.remainingSeconds);
      setErrorMsg(`Muitas tentativas incorretas. Aguarde ${currentLock.remainingSeconds}s para tentar novamente.`);
      return;
    }
    setChecking(true);
    setErrorMsg(null);
    const res = await verifyPrivacyPinWithGuard(pinInput);
    setChecking(false);
    if (res.ok) {
      setPinInput('');
      setLockoutSeconds(0);
      onUnlock();
    } else if (res.remainingSeconds > 0) {
      setLockoutSeconds(res.remainingSeconds);
      setErrorMsg(`Muitas tentativas incorretas. Aguarde ${res.remainingSeconds}s para tentar novamente.`);
      setPinInput('');
    } else {
      setErrorMsg(
        `PIN incorreto. Restam ${res.remainingAttempts} tentativa${res.remainingAttempts === 1 ? '' : 's'} antes da pausa de segurança.`
      );
      setPinInput('');
    }
  }

  async function handleResetPin(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newPinInput.trim();
    if (cleaned.length < 4 || cleaned.length > 8) {
      setErrorMsg('Escolha um PIN de 4 a 8 dígitos ou caracteres.');
      return;
    }
    if (cleaned !== newPinConfirm.trim()) {
      setErrorMsg('Os dois campos do PIN não coincidem.');
      return;
    }
    if (!onResetPin) return;
    setChecking(true);
    setErrorMsg(null);
    try {
      await onResetPin(cleaned);
      resetPinLockout();
      setLockoutSeconds(0);
      setNewPinInput('');
      setNewPinConfirm('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível salvar o PIN novo.');
    } finally {
      setChecking(false);
    }
  }

  async function handleBiometricUnlock() {
    setChecking(true);
    setErrorMsg(null);
    try {
      const ok = await verifyBiometrics();
      if (ok) {
        resetPinLockout();
        setLockoutSeconds(0);
        setPinInput('');
        onUnlock();
      } else {
        setErrorMsg('Biometria não reconhecida ou cancelada. Use seu PIN.');
      }
    } catch {
      setErrorMsg('Falha na biometria. Digite seu PIN.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950 text-white">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xs p-6 rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl space-y-4 text-center"
      >
        <div className="w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto text-emerald-400">
          <Lock className="w-6 h-6" />
        </div>
        <div>
          <h2 className="font-display text-lg font-bold text-white">NotaViva Protegido</h2>
          <p className="text-xs text-slate-400 mt-1">
            {bioReady
              ? 'Use sua biometria ou digite seu PIN para entrar no caderno.'
              : 'Digite seu PIN para entrar e visualizar seu caderno.'}
          </p>
          {cloudSynced && (
            <p className="text-[11px] text-emerald-400 mt-1.5 font-medium">
              PIN sincronizado na sua conta (Web e Android)
            </p>
          )}
        </div>
        <div className="relative">
          <input
            type={showPin ? 'text' : 'password'}
            inputMode="numeric"
            autoFocus={!bioReady}
            maxLength={8}
            disabled={lockoutSeconds > 0}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder={lockoutSeconds > 0 ? `Aguarde ${lockoutSeconds}s` : '••••'}
            className="w-full pl-10 pr-10 py-2.5 text-center text-lg font-mono tracking-[0.4em] rounded-lg border border-slate-700 bg-slate-950 text-white disabled:opacity-60 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="button"
            onClick={() => setShowPin((v) => !v)}
            aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
        <button
          type="submit"
          disabled={checking || lockoutSeconds > 0 || !pinInput.trim()}
          className="w-full min-h-[44px] py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          {lockoutSeconds > 0
            ? `Bloqueado (${lockoutSeconds}s)`
            : checking
            ? 'Verificando...'
            : 'Entrar com PIN'}
        </button>
        {bioReady && (
          <button
            type="button"
            disabled={checking}
            onClick={handleBiometricUnlock}
            className="w-full min-h-[44px] py-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Fingerprint className="w-4 h-4 shrink-0" />
            <span>Desbloquear com biometria</span>
          </button>
        )}
        {canResetPin && onResetPin ? (
          <div className="pt-2 border-t border-slate-800 space-y-2 text-left">
            <p className="text-xs text-emerald-300 font-medium text-center">
              Identidade confirmada. Crie um PIN novo para entrar:
            </p>
            <input
              type={showPin ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={8}
              value={newPinInput}
              onChange={(e) => setNewPinInput(e.target.value)}
              placeholder="PIN novo (4 a 8 dígitos)"
              className="w-full px-3 py-2.5 text-center text-base font-mono tracking-[0.3em] rounded-lg border border-slate-700 bg-slate-950 text-white placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <input
              type={showPin ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={8}
              value={newPinConfirm}
              onChange={(e) => setNewPinConfirm(e.target.value)}
              placeholder="Confirmar PIN novo"
              className="w-full px-3 py-2.5 text-center text-base font-mono tracking-[0.3em] rounded-lg border border-slate-700 bg-slate-950 text-white placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              disabled={checking || !newPinInput.trim()}
              onClick={(e) => void handleResetPin(e)}
              className="w-full min-h-[44px] py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {checking ? 'Salvando...' : 'Salvar PIN novo e entrar'}
            </button>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 pt-1">
            Esqueceu o PIN? Saia da conta e use “Esqueci o PIN” na tela de entrada para provar
            que é você e criar um PIN novo.
          </p>
        )}
        {userEmail && onSignOut && (
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="text-[11px] text-slate-400 hover:text-slate-200 underline underline-offset-4 pt-1 cursor-pointer"
          >
            Sair da conta ({userEmail})
          </button>
        )}
      </form>
    </div>
  );
};

export const PinConfigModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onLockNow: () => void;
  userLabel?: string;
  cloudSynced?: boolean;
  onSavePin?: (pin: string) => Promise<void>;
  onRemovePin?: () => Promise<void>;
  autoLockMinutes: AutoLockMinutes;
  onChangeAutoLockMinutes: (mins: AutoLockMinutes) => void;
}> = ({
  isOpen,
  onClose,
  onLockNow,
  userLabel,
  cloudSynced = false,
  onSavePin,
  onRemovePin,
  autoLockMinutes,
  onChangeAutoLockMinutes,
}) => {
  const [pinConfigured, setPinConfigured] = useState(() => hasPrivacyPin());
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [removeCurrentPin, setRemoveCurrentPin] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [bioSupported, setBioSupported] = useState(false);
  const [bioEnrolled, setBioEnrolled] = useState(() => hasBiometricEnrollment());
  const [bioBusy, setBioBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setPinConfigured(hasPrivacyPin());
    setBioEnrolled(hasBiometricEnrollment());
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setConfirmingRemove(false);
    setRemoveCurrentPin('');
    setFeedback(null);
    setFeedbackError(false);
    isBiometricsSupported().then(setBioSupported);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  async function handleSavePin(e: React.FormEvent) {
    e.preventDefault();
    setFeedbackError(false);
    if (pinConfigured) {
      const check = await verifyPrivacyPinWithGuard(currentPin);
      if (!check.ok) {
        setFeedbackError(true);
        setFeedback(
          check.remainingSeconds > 0
            ? `Muitas tentativas incorretas. Aguarde ${check.remainingSeconds}s.`
            : `PIN atual incorreto. Restam ${check.remainingAttempts} tentativa(s).`
        );
        return;
      }
    }
    const cleaned = newPin.trim();
    if (cleaned.length < 4 || cleaned.length > 8) {
      setFeedbackError(true);
      setFeedback('Escolha um PIN de 4 a 8 dígitos ou caracteres.');
      return;
    }
    if (cleaned !== confirmPin.trim()) {
      setFeedbackError(true);
      setFeedback('Os dois campos do PIN não coincidem.');
      return;
    }
    setPinBusy(true);
    setFeedback(null);
    try {
      if (onSavePin) {
        await onSavePin(cleaned);
      } else {
        await savePrivacyPin(cleaned);
      }
      setPinConfigured(true);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setConfirmingRemove(false);
      setRemoveCurrentPin('');
      setFeedback(
        cloudSynced
          ? 'PIN sincronizado na sua conta Google! Ele será pedido em todos os aparelhos (Web e Android), inclusive neste aparelho.'
          : 'PIN configurado! Ele será pedido ao entrar neste caderno na web e no app Android.'
      );
    } catch (err) {
      setFeedbackError(true);
      setFeedback(err instanceof Error ? err.message : 'Não foi possível salvar o PIN.');
    } finally {
      setPinBusy(false);
    }
  }

  async function handleConfirmRemovePin() {
    setFeedbackError(false);
    const check = await verifyPrivacyPinWithGuard(removeCurrentPin);
    if (!check.ok) {
      setFeedbackError(true);
      setFeedback(
        check.remainingSeconds > 0
          ? `Muitas tentativas incorretas. Aguarde ${check.remainingSeconds}s.`
          : `PIN atual incorreto. Restam ${check.remainingAttempts} tentativa(s).`
      );
      return;
    }
    setPinBusy(true);
    setFeedback(null);
    try {
      if (onRemovePin) {
        await onRemovePin();
      } else {
        clearPrivacyPin();
      }
      setPinConfigured(false);
      setConfirmingRemove(false);
      setRemoveCurrentPin('');
      setCurrentPin('');
      setFeedback(
        cloudSynced
          ? 'PIN removido deste aparelho e da sua conta Google.'
          : 'PIN removido.'
      );
    } catch (err) {
      setFeedbackError(true);
      setFeedback(err instanceof Error ? err.message : 'Não foi possível remover o PIN.');
    } finally {
      setPinBusy(false);
    }
  }

  async function handleEnableBiometrics() {
    setBioBusy(true);
    setFeedback(null);
    try {
      await enrollBiometrics(userLabel || 'Usuário NotaViva');
      setBioEnrolled(true);
      setFeedback('Biometria ativada neste aparelho para desbloqueio rápido!');
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : 'Não foi possível ativar a biometria neste aparelho.'
      );
    } finally {
      setBioBusy(false);
    }
  }

  async function handleDisableBiometrics() {
    await removeBiometrics();
    setBioEnrolled(false);
    setFeedback('Biometria removida deste dispositivo.');
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <KeyRound className="w-4 h-4 text-emerald-600" />
            <span>Privacidade, PIN & Biometria</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs text-slate-600 dark:text-slate-300 overflow-y-auto">
          <p className="leading-relaxed">
            {cloudSynced
              ? 'Seu PIN fica protegido e sincronizado na sua conta Google: qualquer navegador ou app Android vai exigir este mesmo PIN antes de abrir suas notas.'
              : 'Proteja a abertura do caderno na web e no app Android com PIN e ative a biometria (digital ou rosto) para destravar a tela e notas criptografadas rapidamente neste aparelho.'}
          </p>

          {pinConfigured && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{cloudSynced ? 'PIN ativo (nuvem + aparelho)' : 'PIN ativo'}</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={pinBusy}
                    onClick={() => {
                      onClose();
                      onLockNow();
                    }}
                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold"
                  >
                    Trancar agora
                  </button>
                  <button
                    type="button"
                    disabled={pinBusy}
                    onClick={() => {
                      setConfirmingRemove((v) => !v);
                      setRemoveCurrentPin('');
                      setFeedback(null);
                      setFeedbackError(false);
                    }}
                    title="Remover PIN"
                    className="p-1.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {confirmingRemove && (
                <div className="pt-2 border-t border-emerald-200 dark:border-emerald-900/70 space-y-2">
                  <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-200">
                    Digite seu PIN atual para remover a proteção:
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={8}
                      value={removeCurrentPin}
                      onChange={(e) => setRemoveCurrentPin(e.target.value)}
                      placeholder="PIN atual"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-red-500"
                    />
                    <button
                      type="button"
                      disabled={pinBusy || !removeCurrentPin.trim()}
                      onClick={() => void handleConfirmRemovePin()}
                      className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold"
                    >
                      Remover
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmingRemove(false);
                        setRemoveCurrentPin('');
                      }}
                      className="px-2 py-1.5 text-slate-500 hover:underline"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Biometrics Card */}
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                <Fingerprint className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Biometria do aparelho</span>
              </span>
              {bioEnrolled ? (
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  Ativada
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">
                  {bioSupported ? 'Disponível' : 'Indisponível'}
                </span>
              )}
            </div>
            {bioEnrolled ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Digital/rosto pronto para PIN e notas AES-256.
                </span>
                <button
                  type="button"
                  onClick={handleDisableBiometrics}
                  className="px-2.5 py-1 rounded border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 font-medium shrink-0"
                >
                  Remover
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!bioSupported || bioBusy}
                onClick={handleEnableBiometrics}
                className="w-full py-2 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-45 font-semibold transition-colors"
              >
                {bioBusy
                  ? 'Confirmando biometria...'
                  : bioSupported
                  ? 'Ativar desbloqueio por digital / rosto'
                  : 'Biometria não suportada neste navegador'}
              </button>
            )}
          </div>

          <form onSubmit={handleSavePin} className="space-y-2.5">
            {pinConfigured && (
              <div>
                <label className="block font-medium mb-1">PIN atual (obrigatório para alterar)</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value)}
                  placeholder="Digite o PIN atual"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                />
              </div>
            )}
            <div>
              <label className="block font-medium mb-1">
                {pinConfigured ? 'Novo PIN (4 a 8 dígitos)' : 'Criar PIN (4 a 8 dígitos)'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="Digite o PIN"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Confirmar novo PIN</label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                placeholder="Repita o PIN"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
            </div>
            {feedback && (
              <p
                className={`font-medium ${
                  feedbackError
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {feedback}
              </p>
            )}
            <button
              type="submit"
              disabled={pinBusy}
              className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 text-white font-semibold transition-colors"
            >
              {pinBusy ? 'Salvando PIN...' : pinConfigured ? 'Atualizar PIN' : 'Ativar PIN'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Bloquear por inatividade:
              </span>
              <select
                value={autoLockMinutes}
                onChange={(e) =>
                  onChangeAutoLockMinutes(Number(e.target.value) as AutoLockMinutes)
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              >
                {AUTO_LOCK_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            {!pinConfigured && autoLockMinutes > 0 && (
              <p className="text-[11px] text-amber-700 dark:text-amber-400">
                Defina um PIN acima para que o bloqueio por inatividade tranque a tela automaticamente.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const ShortcutsModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const keyboardList = [
    { keys: 'Alt + N', desc: 'Abrir Captura Rápida flutuante sem sair da nota' },
    { keys: 'Ctrl + Shift + T', desc: 'Reabrir última aba fechada' },
    { keys: 'Alt + ← / →', desc: 'Voltar ou avançar no histórico de notas' },
    { keys: 'Alt + Clique no link', desc: 'Editar texto e URL de um link no modo edição' },
    { keys: 'Ctrl + Shift + L', desc: 'Trancar o NotaViva imediatamente (exige PIN)' },
    { keys: 'Ctrl + Shift + P', desc: 'Abrir Paleta de Comandos global' },
    { keys: 'Ctrl + K', desc: 'Buscar notas (aceita tag:, -excluir, "frase exata")' },
    { keys: 'Ctrl + F', desc: 'Buscar e substituir dentro da nota aberta' },
    { keys: 'Ctrl + ;', desc: 'Inserir data e hora atual no cursor' },
    { keys: 'Ctrl + B / I / U', desc: 'Negrito, itálico e sublinhado' },
    { keys: 'Tab / Shift + Tab', desc: 'Recuar ou avançar nível dentro de listas' },
    { keys: 'Ctrl + S', desc: 'Bloqueia o diálogo do navegador (auto-salvamento ativo)' },
  ];

  const typingList = [
    { keys: '/ ou /palavra', desc: 'Abre e filtra o menu rápido de blocos perto do cursor' },
    { keys: '[[ + nome', desc: 'Cria vínculo direto para outra nota com autocompletar' },
    { keys: '@hoje / @amanhã', desc: 'Insere datas rápidas (@hoje, @amanhã, @agora...)' },
    { keys: '# + Espaço', desc: 'Título grande (H1) · use ## ou ### para subtítulos' },
    { keys: '- + Espaço', desc: 'Lista com marcadores · use 1. + Espaço para numerada' },
    { keys: '[] + Espaço', desc: 'Cria caixa de tarefa (Checklist) interativa' },
    { keys: '`código` + Espaço', desc: 'Destaca trecho como código inline' },
    { keys: '> + Espaço', desc: 'Bloco de citação' },
    { keys: '--- + Espaço', desc: 'Linha divisória horizontal' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[85vh] flex flex-col bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <Keyboard className="w-4 h-4 text-emerald-600" />
            <span>Guia Rápido de Atalhos</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs overflow-y-auto">
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white mb-2">Atalhos de Teclado</h3>
            <div className="space-y-1.5">
              {keyboardList.map((item) => (
                <div key={item.keys} className="flex items-center justify-between gap-3 py-1 border-b border-slate-100 dark:border-slate-900">
                  <span className="text-slate-600 dark:text-slate-400">{item.desc}</span>
                  <kbd className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0">
                    {item.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white mb-2">
              Atalhos de Digitação (no modo edição)
            </h3>
            <div className="space-y-1.5">
              {typingList.map((item) => (
                <div key={item.keys} className="flex items-center justify-between gap-3 py-1 border-b border-slate-100 dark:border-slate-900">
                  <span className="text-slate-600 dark:text-slate-400">{item.desc}</span>
                  <kbd className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 font-mono text-[11px] text-emerald-800 dark:text-emerald-300 whitespace-nowrap shrink-0">
                    {item.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const PinChallengeModal: React.FC<{
  isOpen: boolean;
  title: string;
  description: string;
  onSuccess: () => void;
  onClose: () => void;
}> = ({ isOpen, title, description, onSuccess, onClose }) => {
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [bioReady, setBioReady] = useState(false);
  const [lockoutSeconds, setLockoutSeconds] = useState(() => getPinLockoutState().remainingSeconds);

  useEffect(() => {
    if (!isOpen) return;
    setPinInput('');
    setErrorMsg(null);
    setLockoutSeconds(getPinLockoutState().remainingSeconds);
    let mounted = true;
    if (hasBiometricEnrollment()) {
      isBiometricsSupported().then((supported) => {
        if (mounted) setBioReady(supported);
      });
    } else {
      setBioReady(false);
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      mounted = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || lockoutSeconds <= 0) return;
    const id = setInterval(() => {
      const next = getPinLockoutState().remainingSeconds;
      setLockoutSeconds(next);
      if (next <= 0) {
        setErrorMsg((prev) => (prev && prev.includes('Aguarde') ? null : prev));
      }
    }, 1000);
    return () => clearInterval(id);
  }, [isOpen, lockoutSeconds]);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pinInput.trim()) return;
    const lock = getPinLockoutState();
    if (lock.remainingSeconds > 0) {
      setLockoutSeconds(lock.remainingSeconds);
      setErrorMsg(`Muitas tentativas incorretas. Aguarde ${lock.remainingSeconds}s.`);
      return;
    }
    setChecking(true);
    setErrorMsg(null);
    const res = await verifyPrivacyPinWithGuard(pinInput);
    setChecking(false);
    if (res.ok) {
      setPinInput('');
      onSuccess();
    } else if (res.remainingSeconds > 0) {
      setLockoutSeconds(res.remainingSeconds);
      setErrorMsg(`Muitas tentativas incorretas. Aguarde ${res.remainingSeconds}s.`);
      setPinInput('');
    } else {
      setErrorMsg(`PIN incorreto. Restam ${res.remainingAttempts} tentativa(s).`);
      setPinInput('');
    }
  }

  async function handleBio() {
    setChecking(true);
    setErrorMsg(null);
    try {
      const ok = await verifyBiometrics();
      if (ok) {
        resetPinLockout();
        onSuccess();
      } else {
        setErrorMsg('Biometria não reconhecida. Digite seu PIN.');
      }
    } catch {
      setErrorMsg('Falha na biometria. Digite seu PIN.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xs p-5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-3.5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <Lock className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400">{description}</p>
        <div className="relative">
          <input
            type={showPin ? 'text' : 'password'}
            inputMode="numeric"
            autoFocus={!bioReady}
            maxLength={8}
            disabled={lockoutSeconds > 0}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder={lockoutSeconds > 0 ? `Aguarde ${lockoutSeconds}s` : 'Digite o PIN'}
            className="w-full pl-9 pr-9 py-2 text-center text-base font-mono tracking-[0.35em] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:border-emerald-600"
          />
          <button
            type="button"
            onClick={() => setShowPin((v) => !v)}
            aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {errorMsg && <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>}
        <button
          type="submit"
          disabled={checking || lockoutSeconds > 0 || !pinInput.trim()}
          className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
        >
          {lockoutSeconds > 0 ? `Bloqueado (${lockoutSeconds}s)` : checking ? 'Verificando...' : 'Confirmar PIN'}
        </button>
        {bioReady && (
          <button
            type="button"
            disabled={checking}
            onClick={handleBio}
            className="w-full py-2 rounded-lg border border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Fingerprint className="w-3.5 h-3.5" />
            <span>Desbloquear com biometria</span>
          </button>
        )}
      </form>
    </div>
  );
};

