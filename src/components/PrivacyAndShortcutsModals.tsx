import { KeyRound, Keyboard, Lock, ShieldCheck, Trash2, X } from 'lucide-react';
import React, { useState } from 'react';
import { clearPrivacyPin, hasPrivacyPin, savePrivacyPin, verifyPrivacyPin } from '../utils/noteExtras';

export const PinLockScreen: React.FC<{
  onUnlock: () => void;
}> = ({ onUnlock }) => {
  const [pinInput, setPinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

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
            Digite seu PIN de privacidade para visualizar suas notas.
          </p>
        </div>
        <input
          type="password"
          inputMode="numeric"
          autoFocus
          maxLength={8}
          value={pinInput}
          onChange={(e) => setPinInput(e.target.value)}
          placeholder="••••"
          className="w-full px-4 py-2.5 text-center text-lg font-mono tracking-[0.4em] rounded-lg border border-slate-700 bg-slate-950 text-white focus:outline-none focus:border-emerald-500"
        />
        {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
        <button
          type="submit"
          disabled={checking || !pinInput.trim()}
          className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
        >
          {checking ? 'Verificando...' : 'Desbloquear'}
        </button>
      </form>
    </div>
  );
};

export const PinConfigModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onLockNow: () => void;
  autoLockMinutes: 0 | 5 | 15 | 30;
  onChangeAutoLockMinutes: (mins: 0 | 5 | 15 | 30) => void;
}> = ({ isOpen, onClose, onLockNow, autoLockMinutes, onChangeAutoLockMinutes }) => {
  const [pinConfigured, setPinConfigured] = useState(() => hasPrivacyPin());
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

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
    await savePrivacyPin(cleaned);
    setPinConfigured(true);
    setNewPin('');
    setConfirmPin('');
    setFeedback('PIN configurado! Agora você pode trancar a tela com 1 clique.');
  }

  function handleRemovePin() {
    clearPrivacyPin();
    setPinConfigured(false);
    setFeedback('PIN removido.');
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <KeyRound className="w-4 h-4 text-emerald-600" />
            <span>Trava de Privacidade (PIN)</span>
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

        <div className="p-5 space-y-4 text-xs text-slate-600 dark:text-slate-300">
          <p className="leading-relaxed">
            Proteja a visualização das suas notas neste dispositivo sempre que se afastar do computador ou celular.
          </p>

          {pinConfigured && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                <ShieldCheck className="w-4 h-4" />
                <span>PIN ativo neste dispositivo</span>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLockNow();
                  }}
                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  Trancar agora
                </button>
                <button
                  type="button"
                  onClick={handleRemovePin}
                  title="Remover PIN"
                  className="p-1.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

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
              className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 text-white font-semibold transition-colors"
            >
              {pinConfigured ? 'Atualizar PIN' : 'Ativar PIN'}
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
                  onChangeAutoLockMinutes(Number(e.target.value) as 0 | 5 | 15 | 30)
                }
                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              >
                <option value={0}>Desativado</option>
                <option value={5}>Após 5 min</option>
                <option value={15}>Após 15 min</option>
                <option value={30}>Após 30 min</option>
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
