import { Eye, EyeOff, Fingerprint, KeyRound, Keyboard, Lock, ShieldCheck, Trash2, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  enrollBiometrics,
  hasBiometricEnrollment,
  isBiometricsSupported,
  removeBiometrics,
  verifyBiometrics,
} from '../utils/biometrics';
import { clearPrivacyPin, hasPrivacyPin, savePrivacyPin, verifyPrivacyPin } from '../utils/noteExtras';
import { GreenNotebookEmblem } from './EntryAndWelcomeScreens';

export const PinLockScreen: React.FC<{
  onUnlock: () => void;
  userEmail?: string | null;
  onSignOut?: () => Promise<void> | void;
  canResetPin?: boolean;
  onResetPin?: (pin: string) => Promise<void>;
}> = ({ onUnlock, userEmail, onSignOut, canResetPin = false, onResetPin }) => {
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [bioReady, setBioReady] = useState(false);
  const [newPinInput, setNewPinInput] = useState('');
  const [newPinConfirm, setNewPinConfirm] = useState('');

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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pinInput.trim()) return;
    setChecking(true);
    setErrorMsg(null);
    const ok = await verifyPrivacyPin(pinInput);
    setChecking(false);
    if (ok) {
      setPinInput('');
      onUnlock();
    } else {
      setErrorMsg('PIN incorreto. Tente novamente.');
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
    <div className="nv-entry-bg fixed inset-0 z-50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="nv-entry-card w-full max-w-[430px] p-6 sm:p-8 rounded-2xl border shadow-2xl space-y-4 text-center"
      >
        <div className="flex justify-center">
          <GreenNotebookEmblem className="w-10 h-10" />
        </div>
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">NotaViva</h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
            {bioReady
              ? 'Use sua biometria ou digite seu PIN para entrar no caderno.'
              : 'Digite seu PIN para entrar e visualizar seu caderno.'}
          </p>
        </div>
        <div className="relative">
          <input
            type={showPin ? 'text' : 'password'}
            inputMode="numeric"
            autoFocus={!bioReady}
            maxLength={8}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="••••"
            className="w-full pl-10 pr-10 py-2.5 text-center text-lg font-mono tracking-[0.4em] rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="button"
            onClick={() => setShowPin((v) => !v)}
            aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {errorMsg && <p className="nv-entry-error text-xs border rounded-lg px-3 py-2">{errorMsg}</p>}
        <button
          type="submit"
          disabled={checking || !pinInput.trim()}
          className="w-full min-h-[44px] py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          {checking ? 'Verificando...' : 'Entrar com PIN'}
        </button>
        {bioReady && (
          <button
            type="button"
            disabled={checking}
            onClick={handleBiometricUnlock}
            className="w-full min-h-[44px] py-2.5 rounded-lg nv-entry-soft border text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Fingerprint className="w-4 h-4 shrink-0" />
            <span>Desbloquear com biometria</span>
          </button>
        )}
        {canResetPin && onResetPin ? (
          <div className="pt-2 border-t border-slate-200 space-y-2 text-left">
            <p className="text-xs text-emerald-800 font-medium text-center">
              Identidade confirmada. Crie um PIN novo para entrar:
            </p>
            <input
              type={showPin ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={8}
              value={newPinInput}
              onChange={(e) => setNewPinInput(e.target.value)}
              placeholder="PIN novo (4 a 8 dígitos)"
              className="w-full px-3 py-2.5 text-center text-base font-mono tracking-[0.3em] rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
            />
            <input
              type={showPin ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={8}
              value={newPinConfirm}
              onChange={(e) => setNewPinConfirm(e.target.value)}
              placeholder="Confirmar PIN novo"
              className="w-full px-3 py-2.5 text-center text-base font-mono tracking-[0.3em] rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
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
          <p className="text-[11px] text-slate-500 pt-1 leading-relaxed">
            Esqueceu o PIN? Saia da conta e use “Esqueci o PIN” na tela de entrada para provar
            que é você e criar um PIN novo.
          </p>
        )}
        {userEmail && onSignOut && (
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="text-[11px] text-slate-500 hover:text-slate-800 underline underline-offset-4 pt-1 cursor-pointer"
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
  autoLockMinutes: 0 | 1 | 5 | 15 | 30;
  onChangeAutoLockMinutes: (mins: 0 | 1 | 5 | 15 | 30) => void;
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
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [bioSupported, setBioSupported] = useState(false);
  const [bioEnrolled, setBioEnrolled] = useState(() => hasBiometricEnrollment());
  const [bioBusy, setBioBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setPinConfigured(hasPrivacyPin());
    setBioEnrolled(hasBiometricEnrollment());
    setFeedback(null);
    isBiometricsSupported().then(setBioSupported);
  }, [isOpen]);

  if (!isOpen) return null;

  async function handleSavePin(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newPin.trim();
    if (cleaned.length < 4 || cleaned.length > 8) {
      setFeedback('Escolha um PIN de 4 a 8 dígitos ou caracteres.');
      return;
    }
    if (cleaned !== confirmPin.trim()) {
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
      setNewPin('');
      setConfirmPin('');
      setFeedback(
        cloudSynced
          ? 'PIN sincronizado na sua conta Google! Ele será pedido em todos os aparelhos (Web e Android), inclusive neste aparelho.'
          : 'PIN configurado! Ele será pedido ao entrar neste caderno na web e no app Android.'
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Não foi possível salvar o PIN.');
    } finally {
      setPinBusy(false);
    }
  }

  async function handleRemovePin() {
    setPinBusy(true);
    setFeedback(null);
    try {
      if (onRemovePin) {
        await onRemovePin();
      } else {
        clearPrivacyPin();
      }
      setPinConfigured(false);
      setFeedback(
        cloudSynced
          ? 'PIN removido deste aparelho e da sua conta Google.'
          : 'PIN removido.'
      );
    } catch (err) {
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        role="dialog"
        aria-modal="true"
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
              ? 'Seu PIN fica protegido e sincronizado na sua conta Google: qualquer navegador ou app Android vai exigir este PIN antes de abrir suas notas, antes de abrir suas notas.'
              : 'Proteja a abertura do caderno na web e no app Android com PIN e ative a biometria (digital ou rosto) para destravar a tela e notas criptografadas rapidamente neste aparelho.'}
          </p>

          {pinConfigured && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex items-center justify-between gap-2">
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
                  onClick={() => void handleRemovePin()}
                  title="Remover PIN"
                  className="p-1.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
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
            <div>
              <label className="block font-medium mb-1">
                {pinConfigured ? 'Alterar PIN (4 a 8 dígitos)' : 'Criar PIN (4 a 8 dígitos)'}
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
              <label className="block font-medium mb-1">Confirmar PIN</label>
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
            {feedback && <p className="text-emerald-700 dark:text-emerald-400 font-medium">{feedback}</p>}
            <button
              type="submit"
              disabled={pinBusy}
              className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 text-white font-semibold transition-colors"
            >
              {pinBusy ? 'Salvando PIN...' : pinConfigured ? 'Atualizar PIN' : 'Ativar PIN'}
            </button>
          </form>

          {pinConfigured && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Trancar automaticamente por inatividade:
              </span>
              <select
                value={autoLockMinutes}
                onChange={(e) =>
                  onChangeAutoLockMinutes(Number(e.target.value) as 0 | 1 | 5 | 15 | 30)
                }
                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              >
                <option value={1}>Após 1 min (padrão)</option>
                <option value={5}>Após 5 min</option>
                <option value={15}>Após 15 min</option>
                <option value={30}>Após 30 min</option>
                <option value={0}>Desativado</option>
              </select>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const ShortcutsModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const keyboardList = [
    { keys: 'Ctrl + Shift + P', desc: 'Abrir Paleta de Comandos global' },
    { keys: 'Ctrl + K', desc: 'Buscar em todas as notas' },
    { keys: 'Ctrl + F', desc: 'Buscar e substituir dentro da nota aberta' },
    { keys: 'Ctrl + ;', desc: 'Inserir data e hora atual no cursor' },
    { keys: 'Ctrl + B / I / U', desc: 'Negrito, itálico e sublinhado' },
    { keys: 'Tab / Shift + Tab', desc: 'Recuar ou avançar nível dentro de listas' },
    { keys: 'Ctrl + S', desc: 'Bloqueia o diálogo do navegador (auto-salvamento ativo)' },
  ];

  const typingList = [
    { keys: '/ (linha vazia)', desc: 'Abre menu rápido de blocos (Slash Commands)' },
    { keys: '# + Espaço', desc: 'Título grande (H1) · use ## ou ### para subtítulos' },
    { keys: '- + Espaço', desc: 'Lista com marcadores · use 1. + Espaço para numerada' },
    { keys: '[] + Espaço', desc: 'Cria caixa de tarefa (Checklist) interativa' },
    { keys: '`código` + Espaço', desc: 'Destaca trecho como código inline' },
    { keys: '> + Espaço', desc: 'Bloco de citação' },
    { keys: '--- + Espaço', desc: 'Linha divisória horizontal' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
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

        <div className="p-5 space-y-4 text-xs">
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
