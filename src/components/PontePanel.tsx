import React, { useEffect, useState } from 'react';
import { Ponte, type PonteSnapshot } from '../ponte';
import { buildBackupZipBlob } from '../utils/emailExport';

interface PontePanelProps {
  open: boolean;
  onClose: () => void;
  toast: (msg: string) => void;
}

const btnClass =
  'w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 text-sm font-medium hover:border-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed disabled:saturate-50 disabled:cursor-not-allowed transition-colors';
const primaryClass =
  'w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed disabled:saturate-50 disabled:cursor-not-allowed transition-colors';

export const PontePanel: React.FC<PontePanelProps> = ({ open, onClose, toast }) => {
  const [snap, setSnap] = useState<PonteSnapshot>(() => Ponte.snapshot());

  useEffect(() => {
    if (!open) return;
    setSnap(Ponte.snapshot());
    return Ponte.subscribe(() => setSnap(Ponte.snapshot()));
  }, [open ]);

  if (!open) return null;

  const doBackup = async () => {
    const ok = window.confirm(
      'O backup é um arquivo comum, sem senha: quem tiver o arquivo lê suas notas. Guarde em lugar seguro. Baixar mesmo assim?'
    );
    if (!ok) return;
    const { blob, filename } = await buildBackupZipBlob(await Ponte.backupVault());
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    Ponte.markBackupDone();
  };

  const doDryRun = async () => {
    const r = await Ponte.dryRun();
    toast(
      `Ensaio: ${r.viajam} nota(s) viajam, ${r.protegida} com senha fora, ` +
        `${r.grande} grande(s) fora, ${r.cadernos} caderno(s). Nada foi gravado.`
    );
  };

  const r = snap.dryRun;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
      aria-label="Ponte entre cadernos"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-5 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          🌉 Ponte entre cadernos
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Editou uma nota num caderno, muda nos outros. A ponte usa uma &quot;casa comum&quot;
          gratuita no Firebase, só com a sua conta Google. Nota com senha não viaja. Desligar
          não apaga nada.
        </p>
        <p className="text-sm rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200 px-3 py-2">
          {snap.status}
        </p>

        {!snap.userEmail ? (
          <button type="button" className={primaryClass} onClick={() => void Ponte.connect()}>
            🌉 Conectar ponte com o meu Google
          </button>
        ) : (
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Conectado na casa comum como {snap.userEmail}.
          </p>
        )}

        {!snap.enabled ? (
          <>
            <div className="text-sm text-slate-700 dark:text-slate-200 space-y-1">
              <p>
                <strong>Antes de ligar:</strong>
              </p>
              <p>
                1) Backup —{' '}
                {snap.backupAt
                  ? `feito pelo painel em ${Ponte.fmtDateTime(snap.backupAt)} ✓`
                  : 'ainda não feito pelo painel.'}
              </p>
              <p>
                2) Ensaio sem gravar —{' '}
                {snap.dryRunAt
                  ? `feito em ${Ponte.fmtDateTime(snap.dryRunAt)} ✓`
                  : 'ainda não feito.'}
              </p>
            </div>
            <button type="button" className={btnClass} onClick={() => void doBackup()}>
              💾 Fazer backup agora
            </button>
            <button type="button" className={btnClass} onClick={() => void doDryRun()}>
              🔎 Ensaiar sem gravar nada
            </button>
            {r && (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Ensaio: {r.total} nota(s) no total · {r.viajam} viajam · {r.protegida} com
                senha ficam fora · {r.grande} grande(s) demais ficam fora · {r.cadernos}{' '}
                caderno(s) · {r.anexos} nota(s) com anexo do Drive (viajam com aviso no lugar
                do anexo, por enquanto)
                {r.titulosRepetidos
                  ? ` · ${r.titulosRepetidos} título(s) repetido(s) — nota parecida não é fundida sozinha.`
                  : '.'}
              </p>
            )}
            <button
              type="button"
              className={primaryClass}
              disabled={!snap.userEmail || !snap.backupAt || !snap.dryRunAt}
              title={
                !snap.userEmail || !snap.backupAt || !snap.dryRunAt
                  ? 'Conecte a ponte, faça o backup e o ensaio primeiro.'
                  : undefined
              }
              onClick={() => void Ponte.enable()}
            >
              🌉 Ligar a ponte neste aparelho
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={primaryClass}
              onClick={() => void Ponte.syncNowManual()}
            >
              ☁ Sincronizar a ponte agora
            </button>
            {snap.pendingDeletes > 0 && (
              <button
                type="button"
                className={btnClass}
                onClick={() => void Ponte.confirmPendingDeletes()}
              >
                🗑️ Confirmar as {snap.pendingDeletes} exclusões pendentes
              </button>
            )}
            <button
              type="button"
              className={btnClass}
              onClick={() => void Ponte.toggleGeneralPause()}
            >
              {snap.configEnabled
                ? '⏸️ Pausar a ponte em todos os cadernos'
                : '▶️ Retomar a ponte em todos os cadernos'}
            </button>
            <button type="button" className={btnClass} onClick={() => Ponte.disable()}>
              Desligar a ponte neste aparelho
            </button>
          </>
        )}

        {snap.userEmail && (
          <button type="button" className={btnClass} onClick={() => void Ponte.disconnect()}>
            Desconectar a ponte neste aparelho
          </button>
        )}
        <div className="flex justify-end pt-1">
          <button
            type="button"
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500"
            onClick={onClose}
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
