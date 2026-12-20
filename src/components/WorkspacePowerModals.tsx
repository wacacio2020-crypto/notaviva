import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Check,
  Clock,
  Copy,
  FileText,
  Flame,
  Gauge,
  GitMerge,
  Globe,
  Keyboard,
  Maximize2,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlink,
  Wand2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import type { Note, Notebook } from '../types';
import { loadSnippets, saveSnippets, type SnippetItem } from '../utils/editorPowerTools';
import { htmlToPlainText, sanitizeHtml } from '../utils/noteHelpers';
import { formatLocalDateStr } from '../utils/reminders';
import {
  buildVaultAuditReport,
  findDuplicateNoteClusters,
  loadCustomShortcuts,
  loadDailyWritingTracker,
  loadNoteTimeMap,
  saveCustomShortcuts,
  saveDailyWritingTracker,
  type CustomShortcutMap,
  type DuplicateCluster,
  type UiLocale,
} from '../utils/workspacePowerTools';

// ---------- 1. Teleprompter Fullscreen Modal ----------

export const TeleprompterModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  note: Note | null;
}> = ({ isOpen, onClose, note }) => {
  const [scrolling, setScrolling] = useState(false);
  const [speed, setSpeed] = useState(2); // 1..6
  const [fontPx, setFontPx] = useState(32);
  const [mirrored, setMirrored] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen || !scrolling) return;
    let rafId = 0;
    const step = () => {
      if (bodyRef.current) {
        bodyRef.current.scrollTop += speed * 0.55;
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, scrolling, speed]);

  useEscapeKey(Boolean(isOpen && note), onClose);

  if (!isOpen || !note) return null;

  const plain = htmlToPlainText(note.contentHtml || '') || note.contentText || '';

  return (
    <div className="fixed inset-0 z-[65] flex flex-col bg-slate-950 text-white">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 border-b border-slate-800 bg-slate-900/90 text-xs shrink-0">
        <div className="flex items-center gap-2 font-display font-bold text-sm">
          <Gauge className="w-4 h-4 text-emerald-400" />
          <span className="truncate max-w-[240px]">Teleprompter · {note.title || 'Sem título'}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setScrolling((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 font-semibold whitespace-nowrap"
          >
            {scrolling ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{scrolling ? 'Pausar' : 'Iniciar rolagem'}</span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-800">
            <span>Vel:</span>
            <input
              type="range"
              min={1}
              max={6}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-20 accent-emerald-500"
            />
            <span className="font-mono tabular-nums">{speed}x</span>
          </label>

          <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-800">
            <span>Fonte:</span>
            <input
              type="range"
              min={20}
              max={54}
              step={2}
              value={fontPx}
              onChange={(e) => setFontPx(Number(e.target.value))}
              className="w-20 accent-emerald-500"
            />
            <span className="font-mono tabular-nums">{fontPx}px</span>
          </label>

          <button
            type="button"
            onClick={() => setMirrored((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border font-medium whitespace-nowrap ${
              mirrored ? 'border-emerald-500 bg-emerald-950 text-emerald-300' : 'border-slate-700 bg-slate-800'
            }`}
          >
            Espelhar
          </button>

          <button
            type="button"
            onClick={() => {
              if (bodyRef.current) bodyRef.current.scrollTop = 0;
            }}
            title="Voltar ao topo"
            className="p-1.5 rounded-lg border border-slate-700 hover:bg-slate-800"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Sair do teleprompter"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-semibold"
          >
            <X className="w-4 h-4" />
            <span>Sair</span>
          </button>
        </div>
      </div>

      <div
        ref={bodyRef}
        className="flex-1 overflow-y-auto px-6 sm:px-16 py-16 flex justify-center"
      >
        <div
          style={{
            fontSize: `${fontPx}px`,
            lineHeight: 1.55,
            transform: mirrored ? 'scaleX(-1)' : undefined,
          }}
          className="max-w-4xl w-full font-display font-semibold text-slate-100 whitespace-pre-wrap pb-[60vh]"
        >
          {plain || 'Nota vazia.'}
        </div>
      </div>
    </div>
  );
};

// ---------- 2. Duplicate & Similar Notes Finder / Merger Modal ----------

export const DuplicateNotesModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  notes: Note[];
  onMergeCluster: (primaryId: string, mergedHtml: string, removeIds: string[]) => void;
  onTrashNote: (id: string) => void;
  onSelectNote: (id: string) => void;
}> = ({ isOpen, onClose, notes, onMergeCluster, onTrashNote, onSelectNote }) => {
  const clusters: DuplicateCluster[] = useMemo(
    () => (isOpen ? findDuplicateNoteClusters(notes) : []),
    [isOpen, notes]
  );

  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <GitMerge className="w-4 h-4 text-emerald-600" />
            <span>Localizador de Notas Duplicadas ou Semelhantes ({clusters.length})</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {clusters.length === 0 ? (
            <div className="text-center py-12 space-y-2">
              <ShieldCheck className="w-8 h-8 text-emerald-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Nenhuma duplicata encontrada no seu cofre!
              </p>
              <p className="text-slate-500">Todas as notas têm títulos e textos distintos.</p>
            </div>
          ) : (
            clusters.map((cl) => (
              <div key={cl.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-semibold font-mono tabular-nums">
                      ~{cl.similarityPct}% igual
                    </span>
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{cl.reason}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const primary = cl.notes[0];
                      const extras = cl.notes.slice(1);
                      const combinedHtml = [
                        primary.contentHtml,
                        ...extras.map(
                          (ex) =>
                            `<hr><p><strong>Mesclado de: ${ex.title || 'Sem título'}</strong></p>${ex.contentHtml}`
                        ),
                      ].join('');
                      onMergeCluster(
                        primary.id,
                        sanitizeHtml(combinedHtml),
                        extras.map((e) => e.id)
                      );
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold whitespace-nowrap"
                  >
                    <GitMerge className="w-3.5 h-3.5" />
                    <span>Mesclar tudo na 1ª e mover extras p/ Lixeira</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {cl.notes.map((n, idx) => (
                    <div key={n.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white truncate">
                          {idx === 0 ? '★ Principal: ' : ''}
                          {n.title || 'Sem título'}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectNote(n.id);
                              onClose();
                            }}
                            className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                          >
                            Abrir
                          </button>
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => onTrashNote(n.id)}
                              title="Enviar esta cópia para a Lixeira"
                              className="p-1 rounded text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-2">{n.contentText || 'Vazia'}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

// ---------- 3. Vault Security Audit & 30-day Backup Modal ----------

export const VaultSecurityAuditModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  notes: Note[];
  notebooks: Notebook[];
  onExportBackup: () => void;
  onOpenNote: (id: string) => void;
  onOpenPinConfig: () => void;
  onTrashNote?: (id: string) => void;
}> = ({ isOpen, onClose, notes, notebooks, onExportBackup, onOpenNote, onOpenPinConfig, onTrashNote }) => {
  const report = useMemo(() => (isOpen ? buildVaultAuditReport(notes, notebooks) : null), [isOpen, notes, notebooks]);

  useEscapeKey(Boolean(isOpen && report), onClose);

  if (!isOpen || !report) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Auditoria de Segurança, Links & Saúde do Cofre</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between gap-3">
            <div>
              <div className="text-slate-500">Saúde de proteção do cofre</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {report.score}/100
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onExportBackup();
                onClose();
              }}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold whitespace-nowrap"
            >
              Fazer Backup Completo agora
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <span>PIN de bloqueio do app</span>
              {report.hasPin ? (
                <span className="font-semibold text-emerald-600">Ativo {report.hasBiometric ? '+ Biometria' : ''}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPinConfig();
                  }}
                  className="text-amber-600 font-semibold hover:underline"
                >
                  Não configurado (Configurar)
                </button>
              )}
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <span>Último backup local (meta: até 30 dias)</span>
              <span className={`font-semibold ${report.backupOverdue ? 'text-amber-600' : 'text-emerald-600'}`}>
                {report.daysSinceBackup === null
                  ? 'Nunca exportado'
                  : report.daysSinceBackup === 0
                  ? 'Hoje'
                  : `Há ${report.daysSinceBackup} dia(s)`}
              </span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <span>Notas criptografadas (AES-256) / Cadernos privados</span>
              <span className="font-mono font-semibold tabular-nums">
                {report.encryptedNotesCount} / {report.privateNotebooksCount}
              </span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <span>Notas ativas sem nenhuma #etiqueta</span>
              <span className="font-mono font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                {report.untaggedCount}
              </span>
            </div>
          </div>

          {report.brokenLinks.length > 0 && (
            <div className="p-3 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-rose-800 dark:text-rose-300">
                <Unlink className="w-4 h-4 shrink-0" />
                <span>
                  {report.brokenLinks.length} link(s) interno(s) apontando para nota apagada:
                </span>
              </div>
              <div className="space-y-1">
                {report.brokenLinks.map((item, i) => (
                  <button
                    key={`${item.sourceNote.id}-${item.missingTargetId}-${i}`}
                    type="button"
                    onClick={() => {
                      onOpenNote(item.sourceNote.id);
                      onClose();
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 hover:border-emerald-500 flex items-center justify-between gap-2"
                  >
                    <span className="truncate font-medium">
                      {item.sourceNote.title || 'Sem título'}
                    </span>
                    <span className="text-emerald-600 font-semibold shrink-0 whitespace-nowrap">
                      Corrigir →
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {report.emptyNotes.length > 0 && (
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                <span>{report.emptyNotes.length} nota(s) totalmente vazia(s):</span>
              </div>
              <div className="space-y-1">
                {report.emptyNotes.map((n) => (
                  <div
                    key={n.id}
                    className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onOpenNote(n.id);
                        onClose();
                      }}
                      className="truncate font-medium text-left hover:text-emerald-600 flex-1 min-w-0"
                    >
                      {n.title.trim() || 'Nota sem título'}
                    </button>
                    {onTrashNote && (
                      <button
                        type="button"
                        onClick={() => onTrashNote(n.id)}
                        title="Mover nota vazia para Lixeira"
                        className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {report.unencryptedSensitiveNotes.length > 0 && (
            <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>
                  {report.unencryptedSensitiveNotes.length} nota(s) mencionam termos sensíveis sem criptografia AES-256:
                </span>
              </div>
              <div className="space-y-1">
                {report.unencryptedSensitiveNotes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      onOpenNote(n.id);
                      onClose();
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900 hover:border-emerald-500 flex items-center justify-between"
                  >
                    <span className="truncate font-medium">{n.title || 'Sem título'}</span>
                    <span className="text-emerald-600 font-semibold shrink-0">Proteger →</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ---------- 4. Snippets, Shortcuts & Language Modal ----------

export const SnippetsAndShortcutsModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  locale: UiLocale;
  onChangeLocale: (loc: UiLocale) => void;
  onInsertSnippet?: (html: string) => void;
  onSnippetsChanged?: (items: SnippetItem[]) => void;
}> = ({ isOpen, onClose, locale, onChangeLocale, onInsertSnippet, onSnippetsChanged }) => {
  const [snippets, setSnippets] = useState<SnippetItem[]>(() => loadSnippets());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newHtml, setNewHtml] = useState('');
  const [shortcuts, setShortcuts] = useState<CustomShortcutMap>(() => loadCustomShortcuts());
  const [savedNotice, setSavedNotice] = useState(false);

  React.useEffect(() => {
    if (isOpen) {
      setSnippets(loadSnippets());
    }
  }, [isOpen]);

  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <Wand2 className="w-4 h-4 text-emerald-600" />
            <span>Snippets, Atalhos & Idioma</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* Language Switcher */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
              <Globe className="w-4 h-4 text-emerald-600" />
              <span>Idioma da Interface (Interface Language)</span>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => onChangeLocale('pt-BR')}
                className={`px-2.5 py-1 rounded font-semibold ${locale === 'pt-BR' ? 'bg-emerald-600 text-white' : ''}`}
              >
                Português (BR)
              </button>
              <button
                type="button"
                onClick={() => onChangeLocale('en')}
                className={`px-2.5 py-1 rounded font-semibold ${locale === 'en' ? 'bg-emerald-600 text-white' : ''}`}
              >
                English
              </button>
            </div>
          </div>

          {/* Custom Shortcuts */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Keyboard className="w-4 h-4 text-emerald-600" />
                <span>Atalhos de Teclado Personalizáveis</span>
              </span>
              {savedNotice && <span className="text-emerald-600 font-semibold">Salvo!</span>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  { k: 'quickCapture', label: 'Captura Rápida' },
                  { k: 'remindersHub', label: 'Central de Lembretes' },
                  { k: 'newNote', label: 'Nova Nota' },
                  { k: 'findReplace', label: 'Localizar/Substituir na Nota' },
                ] as const
              ).map(({ k, label }) => (
                <label key={k} className="block space-y-1 p-2 rounded-lg border border-slate-200 dark:border-slate-800">
                  <span className="text-[11px] text-slate-500">{label}</span>
                  <input
                    type="text"
                    value={shortcuts[k]}
                    onChange={(e) => {
                      const next = { ...shortcuts, [k]: e.target.value };
                      setShortcuts(next);
                      saveCustomShortcuts(next);
                      setSavedNotice(true);
                      setTimeout(() => setSavedNotice(false), 1800);
                    }}
                    className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Custom Snippets */}
          <div className="space-y-2.5">
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              Blocos Reutilizáveis (Snippets — use o botão Varinha no editor)
            </div>
            <div className="space-y-1.5">
              {snippets.map((sn) => (
                <div key={sn.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium truncate">{sn.name}</span>
                      <span className="font-mono text-[10px] text-slate-400">/{sn.shortcut}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">{htmlToPlainText(sn.html)}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {onInsertSnippet && (
                      <button
                        type="button"
                        onClick={() => {
                          onInsertSnippet(sn.html);
                          onClose();
                        }}
                        className="px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold whitespace-nowrap"
                      >
                        Inserir na nota
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(sn.id);
                        setNewTitle(sn.name);
                        setNewHtml(htmlToPlainText(sn.html));
                      }}
                      title="Editar snippet"
                      className="text-slate-400 hover:text-emerald-600 p-1"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = snippets.filter((s) => s.id !== sn.id);
                        setSnippets(next);
                        saveSnippets(next);
                        onSnippetsChanged?.(next);
                        if (editingId === sn.id) {
                          setEditingId(null);
                          setNewTitle('');
                          setNewHtml('');
                        }
                      }}
                      title="Remover snippet"
                      className="text-slate-400 hover:text-red-600 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTitle.trim() || !newHtml.trim()) return;
                const esc = newHtml
                  .trim()
                  .split(/\r?\n/)
                  .map((l) => `<p>${l.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
                  .join('');
                const shortcutSlug =
                  newTitle.trim().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'snip';
                const next: SnippetItem[] = editingId
                  ? snippets.map((s) =>
                      s.id === editingId
                        ? { ...s, name: newTitle.trim(), shortcut: shortcutSlug, html: esc }
                        : s
                    )
                  : [
                      ...snippets,
                      {
                        id: `sn-${Date.now()}`,
                        name: newTitle.trim(),
                        shortcut: shortcutSlug,
                        html: esc,
                      },
                    ];
                setSnippets(next);
                saveSnippets(next);
                onSnippetsChanged?.(next);
                setEditingId(null);
                setNewTitle('');
                setNewHtml('');
              }}
              className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 space-y-2"
            >
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Nome do novo snippet (ex: Resumo de Call)..."
                className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <textarea
                value={newHtml}
                onChange={(e) => setNewHtml(e.target.value)}
                rows={3}
                placeholder="Texto padrão que será inserido ao clicar neste snippet..."
                className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{editingId ? 'Atualizar Snippet' : 'Salvar Snippet'}</span>
                </button>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setNewTitle('');
                      setNewHtml('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                  >
                    Cancelar edição
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------- 5. Activity Timeline, Writing Streak, Time Tracker & Executive Index ----------

export const TimelineAndStreakModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  notes: Note[];
  notebooks: Notebook[];
  onSelectNote: (id: string) => void;
  onCreateExecutiveIndex: (notebookId: string) => void;
}> = ({ isOpen, onClose, notes, notebooks, onSelectNote, onCreateExecutiveIndex }) => {
  const [tracker, setTracker] = useState(() => loadDailyWritingTracker());
  const timeMap = useMemo(() => (isOpen ? loadNoteTimeMap() : {}), [isOpen]);
  const [indexNbId, setIndexNbId] = useState(notebooks[0]?.id || '');
  const [copiedDigest, setCopiedDigest] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setTracker(loadDailyWritingTracker());
      if (!indexNbId && notebooks[0]) setIndexNbId(notebooks[0].id);
    }
  }, [isOpen, notebooks, indexNbId]);

  const todayNotes = useMemo(() => {
    const todayPrefix = formatLocalDateStr(new Date());
    return notes
      .filter(
        (n) =>
          !n.isTrashed &&
          (formatLocalDateStr(new Date(n.updatedAt)) === todayPrefix ||
            formatLocalDateStr(new Date(n.createdAt)) === todayPrefix)
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [notes]);

  const weeklySummary = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const weekCount = notes.filter(
      (n) => !n.isTrashed && new Date(n.updatedAt).getTime() >= sevenDaysAgo
    ).length;
    const totalSec = Object.values(timeMap).reduce((acc, s) => acc + (Number(s) || 0), 0);
    return { weekCount, totalSec };
  }, [notes, timeMap]);

  const topTimeNotes = useMemo(() => {
    return Object.entries(timeMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([id, sec]) => ({
        note: notes.find((n) => n.id === id),
        sec,
      }))
      .filter((x): x is { note: Note; sec: number } => Boolean(x.note));
  }, [timeMap, notes]);

  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  const pct = Math.min(100, Math.round((tracker.todayWordsAdded / Math.max(1, tracker.dailyGoal)) * 100));

  async function handleCopyTodayDigest() {
    const todayFormatted = new Date().toLocaleDateString('pt-BR');
    const lines = [
      `## Resumo do Dia — ${todayFormatted}`,
      `- Palavras escritas hoje: ${tracker.todayWordsAdded}/${tracker.dailyGoal} (${pct}%)`,
      `- Sequência diária: ${tracker.streakDays} dia(s)`,
      '',
      `### Notas trabalhadas hoje (${todayNotes.length})`,
      ...todayNotes.map((n) => `- **${n.title.trim() || 'Nota sem título'}**`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedDigest(true);
      window.setTimeout(() => setCopiedDigest(false), 2000);
    } catch {
      // Ignore clipboard error
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <Flame className="w-4 h-4 text-amber-500" />
            <span>Linha do Tempo, Meta Diária & Tempo em Notas</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* Writing Streak Card */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                <Flame className="w-4 h-4 text-amber-500" />
                <span>Ofensiva diária: {tracker.streakDays} dia(s) seguido(s)</span>
              </div>
              <label className="inline-flex items-center gap-1.5">
                <span className="text-slate-500">Meta diária:</span>
                <input
                  type="number"
                  min={50}
                  max={10000}
                  step={50}
                  value={tracker.dailyGoal}
                  onChange={(e) => {
                    const next = { ...tracker, dailyGoal: Math.max(50, Number(e.target.value) || 300) };
                    setTracker(next);
                    saveDailyWritingTracker(next);
                  }}
                  className="w-20 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-center"
                />
                <span>palavras</span>
              </label>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div className="h-full bg-emerald-600 transition-all" style={{ width: `${pct}%` }} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600 dark:text-slate-300 font-mono tabular-nums">
              <span>Hoje: {tracker.todayWordsAdded} / {tracker.dailyGoal} palavras ({pct}%)</span>
              <span>
                Últimos 7 dias: {weeklySummary.weekCount} notas · Foco acumulado:{' '}
                {Math.floor(weeklySummary.totalSec / 60)}m
              </span>
            </div>
          </div>

          {/* Executive Index Generator */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-semibold">Gerar Índice Executivo automático de um caderno:</span>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={indexNbId}
                onChange={(e) => setIndexNbId(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                {notebooks.map((nb) => (
                  <option key={nb.id} value={nb.id}>{nb.name}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={!indexNbId}
                onClick={() => {
                  onCreateExecutiveIndex(indexNbId);
                  onClose();
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold whitespace-nowrap"
              >
                Criar Nota-Índice
              </button>
            </div>
          </div>

          {/* Time Tracked per Note */}
          {topTimeNotes.length > 0 && (
            <div className="space-y-2">
              <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-emerald-600" />
                <span>Notas com mais tempo de foco dedicado</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {topTimeNotes.map(({ note, sec }) => (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => {
                      onSelectNote(note.id);
                      onClose();
                    }}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500 flex items-center justify-between gap-2 text-left"
                  >
                    <span className="truncate font-medium">{note.title || 'Sem título'}</span>
                    <span className="font-mono tabular-nums text-emerald-600 font-semibold shrink-0">
                      {Math.floor(sec / 60)}m {sec % 60}s
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Today Timeline */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-emerald-600" />
                <span>Linha do tempo de hoje ({todayNotes.length} notas alteradas)</span>
              </div>
              <button
                type="button"
                onClick={handleCopyTodayDigest}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 font-medium whitespace-nowrap"
              >
                {copiedDigest ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>{copiedDigest ? 'Copiado!' : 'Copiar resumo (.md)'}</span>
              </button>
            </div>
            {todayNotes.length === 0 ? (
              <p className="text-slate-500">Nenhuma edição registrada hoje ainda.</p>
            ) : (
              <div className="space-y-1.5">
                {todayNotes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      onSelectNote(n.id);
                      onClose();
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500 flex items-center justify-between gap-2"
                  >
                    <span className="truncate font-medium">{n.title || 'Sem título'}</span>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                      {new Date(n.updatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
