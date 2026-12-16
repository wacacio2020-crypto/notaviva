import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  FilePlus2,
  Hash,
  Info,
  Lock,
  NotebookPen,
  Palette,
  Pause,
  Pin,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import type { Note, Notebook, VaultData } from '../types';
import { computeVaultStats, hasPrivacyPin } from '../utils/noteExtras';
import { formatShortDate } from '../utils/noteHelpers';
import {
  getReminderNotificationPermission,
  type ReminderNotificationPermission,
  requestReminderNotificationPermission,
} from '../utils/notifications';
import {
  ACCENT_PALETTES,
  AUTO_LOCK_OPTIONS,
  type AccentColorId,
  type AppThemeMode,
  type AutoLockMinutes,
  type EditorFontFamily,
  type EditorLineHeight,
  loadScratchpad,
  saveScratchpad,
  TRASH_AUTO_EMPTY_OPTIONS,
  type TrashAutoEmptyDays,
  type UserPreferences,
} from '../utils/userPrefs';
import { getAppThemeById } from '../utils/themes';
import {
  getQuickReminderPresets,
  parseNaturalReminderPtBr,
  playReminderChime,
  setPomodoroRunningFlag,
} from '../utils/reminders';
import {
  type AmbientSoundType,
  startAmbientSound,
  stopAmbientSound,
} from '../utils/workspacePowerTools';

const NOTEBOOK_COLORS = ['#16a34a', '#0284c7', '#d97706', '#dc2626', '#7c3aed', '#475569'];
const NOTEBOOK_ICONS = ['', '📒', '💼', '🏠', '💡', '📚', '🎯', '✈️', '🧪', '🛒', '💰', '❤️'];

export const EditNotebookModal: React.FC<{
  notebook: Notebook | null;
  allNotebooks?: Notebook[];
  onClose: () => void;
  onSave: (
    id: string,
    name: string,
    color: string,
    icon: string,
    isPinned: boolean,
    parentId?: string | null,
    isPrivate?: boolean
  ) => void;
  onDuplicate: (id: string) => void;
}> = ({ notebook, allNotebooks = [], onClose, onSave, onDuplicate }) => {
  const [name, setName] = useState(notebook?.name || '');
  const [color, setColor] = useState(notebook?.color || '#16a34a');
  const [icon, setIcon] = useState(notebook?.icon || '');
  const [isPinned, setIsPinned] = useState(Boolean(notebook?.isPinned));
  const [isPrivate, setIsPrivate] = useState(Boolean(notebook?.isPrivate));
  const [parentId, setParentId] = useState<string>(notebook?.parentId || '');

  useEffect(() => {
    if (notebook) {
      setName(notebook.name);
      setColor(notebook.color);
      setIcon(notebook.icon || '');
      setIsPinned(Boolean(notebook.isPinned));
      setIsPrivate(Boolean(notebook.isPrivate));
      setParentId(notebook.parentId || '');
    }
  }, [notebook]);

  const validParentOptions = useMemo(() => {
    if (!notebook) return [];
    const descendants = new Set<string>([notebook.id]);
    let added = true;
    while (added) {
      added = false;
      for (const nb of allNotebooks) {
        if (nb.parentId && descendants.has(nb.parentId) && !descendants.has(nb.id)) {
          descendants.add(nb.id);
          added = true;
        }
      }
    }
    return allNotebooks
      .filter((nb) => !descendants.has(nb.id))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));
  }, [notebook, allNotebooks]);

  if (!notebook) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!notebook) return;
    onSave(
      notebook.id,
      name.trim() || notebook.name,
      color,
      icon,
      isPinned,
      parentId.trim() || null,
      isPrivate
    );
    onClose();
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
            <BookOpen className="w-4 h-4 text-emerald-600" />
            <span>Configurar Caderno</span>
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nome do caderno
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              required
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
            />
          </div>

          {validParentOptions.length > 0 && (
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Caderno pai (opcional, cria subcaderno)
              </label>
              <select
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              >
                <option value="">Nenhum (caderno principal)</option>
                {validParentOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.icon ? `${opt.icon} ` : ''}
                    {opt.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Cor do caderno
            </label>
            <div className="flex items-center gap-2">
              {NOTEBOOK_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Cor ${c}`}
                  className={`w-6 h-6 rounded-full transition-transform ${
                    color === c
                      ? 'scale-115 ring-2 ring-offset-2 ring-slate-500 dark:ring-offset-slate-950'
                      : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Ícone opcional
            </label>
            <div className="flex flex-wrap gap-1.5">
              {NOTEBOOK_ICONS.map((ic) => (
                <button
                  key={ic || 'none'}
                  type="button"
                  onClick={() => setIcon(ic)}
                  className={`px-2 py-1 rounded-md border text-sm transition-colors ${
                    icon === ic
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {ic || 'Padrão'}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
            <span className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
              <Pin className="w-3.5 h-3.5 text-emerald-600" />
              <span>Fixar caderno no topo da barra lateral</span>
            </span>
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
          </label>

          <label className="flex items-start justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
            <span className="flex items-start gap-2">
              <Lock className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
              <span>
                <span className="block font-medium text-slate-800 dark:text-slate-200">
                  Caderno privado (oculto e protegido)
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  Oculta estas notas de “Todas as Notas” e exige PIN ao abrir o caderno.
                </span>
              </span>
            </span>
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => setIsPrivate(e.target.checked)}
              className="w-4 h-4 mt-0.5 accent-emerald-600 shrink-0"
            />
          </label>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                onDuplicate(notebook.id);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Duplicar caderno</span>
            </button>

            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              Salvar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const TagManagerModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  notes: Note[];
  onRenameTagGlobal: (oldTag: string, newTag: string) => void;
  onDeleteTagGlobal: (tag: string) => void;
}> = ({ isOpen, onClose, notes, onRenameTagGlobal, onDeleteTagGlobal }) => {
  const [editingTag, setEditingTag] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const tagEntries = useMemo(() => {
    const map: Record<string, number> = {};
    for (const n of notes) {
      if (n.isTrashed) continue;
      for (const t of n.tags) {
        map[t] = (map[t] || 0) + 1;
      }
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [notes]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <Hash className="w-4 h-4 text-emerald-600" />
            <span>Gerenciar Etiquetas ({tagEntries.length})</span>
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

        <div className="p-4 overflow-y-auto space-y-2 text-xs">
          {tagEntries.length === 0 ? (
            <p className="text-slate-500 text-center py-8">
              Nenhuma etiqueta cadastrada ainda nas notas ativas.
            </p>
          ) : (
            tagEntries.map(([tag, count]) => (
              <div
                key={tag}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50"
              >
                {editingTag === tag ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean = draftName.trim().toLowerCase().replace(/^#/, '');
                      if (clean && clean !== tag) {
                        onRenameTagGlobal(tag, clean);
                      }
                      setEditingTag(null);
                    }}
                    className="flex items-center gap-2 flex-1"
                  >
                    <input
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      autoFocus
                      className="flex-1 px-2 py-1 rounded border border-emerald-600 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold"
                    >
                      Aplicar
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTag(null)}
                      className="text-slate-500"
                    >
                      Cancelar
                    </button>
                  </form>
                ) : (
                  <>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                        #{tag}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {count} {count === 1 ? 'nota' : 'notas'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTag(tag);
                          setDraftName(tag);
                        }}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 font-medium"
                      >
                        Renomear
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTagGlobal(tag)}
                        title="Remover esta etiqueta de todas as notas"
                        className="p-1.5 rounded text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const InsightsAndCalendarModal: React.FC<{
  isOpen: boolean;
  initialTab?: 'stats' | 'calendar';
  onClose: () => void;
  vault: VaultData;
  onSelectNote: (id: string) => void;
}> = ({ isOpen, initialTab = 'stats', onClose, vault, onSelectNote }) => {
  const [tab, setTab] = useState<'stats' | 'calendar'>(initialTab);
  const [monthOffset, setMonthOffset] = useState(0);
  const [selectedDayStr, setSelectedDayStr] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  });

  useEffect(() => {
    if (isOpen) setTab(initialTab);
  }, [isOpen, initialTab]);

  const stats = useMemo(() => computeVaultStats(vault), [vault]);

  const viewDate = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  }, [monthOffset]);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const notesByDay = useMemo(() => {
    const map: Record<string, { due: Note[]; activity: Note[] }> = {};
    for (const n of vault.notes) {
      if (n.isTrashed) continue;
      if (n.dueDate) {
        if (!map[n.dueDate]) map[n.dueDate] = { due: [], activity: [] };
        map[n.dueDate].due.push(n);
      }
      const upd = n.updatedAt.slice(0, 10);
      if (upd) {
        if (!map[upd]) map[upd] = { due: [], activity: [] };
        if (!map[upd].due.some((d) => d.id === n.id)) {
          map[upd].activity.push(n);
        }
      }
    }
    return map;
  }, [vault.notes]);

  if (!isOpen) return null;

  const selectedDayData = notesByDay[selectedDayStr] || { due: [], activity: [] };
  const maxNbCount = Math.max(1, ...stats.byNotebook.map((b) => b.count));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('stats')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'stats'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Estatísticas</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'calendar'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Calendário</span>
            </button>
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

        <div className="p-5 overflow-y-auto text-xs space-y-5">
          {tab === 'stats' ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Notas ativas</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {stats.totalActive}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Total de palavras</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {stats.totalWords.toLocaleString('pt-BR')}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Checklists</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {stats.checklistDone}/{stats.checklistTotal}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Arquivo / Lixeira</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-700 dark:text-slate-300 mt-0.5">
                    {stats.archivedCount} / {stats.trashedCount}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="font-semibold text-slate-800 dark:text-slate-200">
                  Distribuição por caderno
                </h3>
                {stats.byNotebook.map((b) => (
                  <div key={b.id} className="space-y-1">
                    <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                      <span className="truncate font-medium">
                        {b.icon ? `${b.icon} ` : ''}
                        {b.name}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {b.count} notas · {b.words} pal.
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-900 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(4, Math.round((b.count / maxNbCount) * 100))}%`,
                          backgroundColor: b.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setMonthOffset((m) => m - 1)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-display font-bold text-sm text-slate-900 dark:text-white capitalize">
                  {viewDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
                </span>
                <button
                  type="button"
                  onClick={() => setMonthOffset((m) => m + 1)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center font-semibold text-slate-400 pb-1">
                {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((w) => (
                  <div key={w}>{w}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: firstWeekday }).map((_, idx) => (
                  <div key={`empty-${idx}`} className="h-10" />
                ))}
                {Array.from({ length: daysInMonth }).map((_, idx) => {
                  const dayNum = idx + 1;
                  const dayKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(
                    dayNum
                  ).padStart(2, '0')}`;
                  const info = notesByDay[dayKey];
                  const hasDue = Boolean(info?.due.length);
                  const hasActivity = Boolean(info?.activity.length);
                  const isSel = selectedDayStr === dayKey;
                  return (
                    <button
                      key={dayKey}
                      type="button"
                      onClick={() => setSelectedDayStr(dayKey)}
                      className={`h-11 rounded-lg border flex flex-col items-center justify-center transition-colors ${
                        isSel
                          ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 font-bold text-emerald-800 dark:text-emerald-200'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900'
                      }`}
                    >
                      <span className="font-mono tabular-nums">{dayNum}</span>
                      {(hasDue || hasActivity) && (
                        <span className="text-[10px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                          {hasDue ? `${info.due.length}p` : `${info.activity.length}n`}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-semibold text-slate-700 dark:text-slate-300">
                  Dia {selectedDayStr.split('-').reverse().join('/')}
                </div>
                {selectedDayData.due.length === 0 && selectedDayData.activity.length === 0 ? (
                  <p className="text-slate-500">Nenhuma nota com prazo ou edição nesta data.</p>
                ) : (
                  <div className="space-y-1.5">
                    {selectedDayData.due.map((n) => (
                      <button
                        key={`due-${n.id}`}
                        type="button"
                        onClick={() => {
                          onSelectNote(n.id);
                          onClose();
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 flex items-center justify-between gap-2"
                      >
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          Prazo: {n.title || 'Nota sem título'}
                        </span>
                        <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                          Abrir
                        </span>
                      </button>
                    ))}
                    {selectedDayData.activity.map((n) => (
                      <button
                        key={`act-${n.id}`}
                        type="button"
                        onClick={() => {
                          onSelectNote(n.id);
                          onClose();
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 flex items-center justify-between gap-2"
                      >
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {n.title || 'Nota sem título'}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {formatShortDate(n.updatedAt)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const ScratchpadModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onConvertToNote: (text: string) => void;
}> = ({ isOpen, onClose, onConvertToNote }) => {
  const [text, setText] = useState(() => loadScratchpad());

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <NotebookPen className="w-4 h-4 text-emerald-600" />
            <span>Rascunho Rápido</span>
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

        <div className="p-4 space-y-3 text-xs">
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              saveScratchpad(e.target.value);
            }}
            rows={10}
            autoFocus
            placeholder="Anote telefones, ideias rápidas ou lembretes temporários aqui..."
            className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-emerald-600 resize-y"
          />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setText('');
                saveScratchpad('');
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-red-600"
            >
              Limpar
            </button>
            <button
              type="button"
              disabled={!text.trim()}
              onClick={() => {
                onConvertToNote(text);
                setText('');
                saveScratchpad('');
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Converter em Nota</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const QuickCaptureModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  notebooks: Notebook[];
  defaultNotebookId: string;
  activeNoteTitle?: string | null;
  onSaveNewNote: (payload: {
    title: string;
    body: string;
    tags: string[];
    notebookId: string;
    asChecklist: boolean;
    openAfterSave: boolean;
    reminderAt?: string | null;
  }) => void;
  onAppendToCurrentNote?: (payload: {
    title: string;
    body: string;
    asChecklist: boolean;
  }) => void;
}> = ({
  isOpen,
  onClose,
  notebooks,
  defaultNotebookId,
  activeNoteTitle,
  onSaveNewNote,
  onAppendToCurrentNote,
}) => {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [targetNotebookId, setTargetNotebookId] = useState(defaultNotebookId);
  const [targetMode, setTargetMode] = useState<'new' | 'append'>('new');
  const [asChecklist, setAsChecklist] = useState(false);
  const [quickReminderNlp, setQuickReminderNlp] = useState('');
  const [quickReminderAt, setQuickReminderAt] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTargetNotebookId(defaultNotebookId || notebooks[0]?.id || '');
      if (!activeNoteTitle) {
        setTargetMode('new');
      }
    }
  }, [isOpen, defaultNotebookId, notebooks, activeNoteTitle]);

  if (!isOpen) return null;

  const canSubmit = Boolean(title.trim() || body.trim());
  const quickPresets = getQuickReminderPresets().slice(0, 4);

  function parsedTagsList(): string[] {
    return Array.from(
      new Set(
        tagsRaw
          .split(/[\s,]+/)
          .map((t) => t.replace(/^#/, '').trim().toLowerCase())
          .filter(Boolean)
      )
    ).slice(0, 10);
  }

  function resetAndClose() {
    setTitle('');
    setBody('');
    setTagsRaw('');
    setAsChecklist(false);
    setQuickReminderNlp('');
    setQuickReminderAt(null);
    setTargetMode('new');
    onClose();
  }

  function handleSave(openAfterSave: boolean) {
    if (!canSubmit) return;
    if (targetMode === 'append' && onAppendToCurrentNote) {
      onAppendToCurrentNote({ title: title.trim(), body, asChecklist });
      resetAndClose();
      return;
    }
    const parsedNlp = !quickReminderAt && quickReminderNlp.trim()
      ? parseNaturalReminderPtBr(quickReminderNlp)
      : null;
    onSaveNewNote({
      title: title.trim(),
      body,
      tags: parsedTagsList(),
      notebookId: targetNotebookId || defaultNotebookId || notebooks[0]?.id || '',
      asChecklist,
      openAfterSave,
      reminderAt: quickReminderAt || parsedNlp?.localIso || null,
    });
    resetAndClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Captura Rápida"
        className="w-full max-w-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <Zap className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Captura Rápida</span>
            <kbd className="hidden sm:inline px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-[10px] text-slate-500">
              Alt+N
            </kbd>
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

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSave(false);
          }}
          className="p-5 space-y-3 text-xs"
        >
          {activeNoteTitle && onAppendToCurrentNote && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setTargetMode('new')}
                className={`py-1.5 px-2.5 rounded-md font-semibold transition-colors ${
                  targetMode === 'new'
                    ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Nova nota sem sair daqui
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('append')}
                className={`py-1.5 px-2.5 rounded-md font-semibold truncate transition-colors ${
                  targetMode === 'append'
                    ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Anexar em: {activeNoteTitle.trim() || 'Nota atual'}
              </button>
            </div>
          )}

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Título curto (opcional)..."
            autoFocus
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm font-medium focus:outline-none focus:border-emerald-600"
          />

          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && canSubmit) {
                e.preventDefault();
                handleSave(false);
              }
            }}
            rows={5}
            placeholder="Escreva uma ideia, link, lembrete ou lista de tarefas (Ctrl+Enter para salvar rápido)..."
            className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-emerald-600 resize-y"
          />

          <div className="flex flex-wrap items-center gap-2">
            {targetMode === 'new' && (
              <select
                value={targetNotebookId}
                onChange={(e) => setTargetNotebookId(e.target.value)}
                aria-label="Caderno de destino"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
              >
                {notebooks.map((nb) => (
                  <option key={nb.id} value={nb.id}>
                    {nb.icon ? `${nb.icon} ` : ''}
                    {nb.name}
                    {nb.isPrivate ? ' (Privado)' : ''}
                  </option>
                ))}
              </select>
            )}

            {targetMode === 'new' && (
              <input
                type="text"
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder="#tags (ex: ideia trabalho)"
                className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
            )}

            <label className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={asChecklist}
                onChange={(e) => setAsChecklist(e.target.checked)}
                className="w-3.5 h-3.5 accent-emerald-600"
              />
              <span>Transformar linhas em checklist</span>
            </label>
          </div>

          {targetMode === 'new' && (
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1">
                <Bell className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="font-medium text-slate-700 dark:text-slate-300 mr-1">Lembrete rápido:</span>
                {quickPresets.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setQuickReminderAt(quickReminderAt === p.localIso ? null : p.localIso);
                      setQuickReminderNlp('');
                    }}
                    className={`px-2 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap ${
                      quickReminderAt === p.localIso
                        ? 'border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
                {quickReminderAt && (
                  <button
                    type="button"
                    onClick={() => setQuickReminderAt(null)}
                    className="ml-auto text-[11px] text-slate-400 hover:text-red-600"
                  >
                    Limpar
                  </button>
                )}
              </div>
              <input
                type="text"
                value={quickReminderNlp}
                onChange={(e) => {
                  setQuickReminderNlp(e.target.value);
                  if (e.target.value.trim()) {
                    const m = parseNaturalReminderPtBr(e.target.value);
                    if (m) setQuickReminderAt(m.localIso);
                  }
                }}
                placeholder="Ou digite: 'amanhã 14h', 'em 45min', 'segunda 9h'..."
                className="w-full px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={resetAndClose}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900"
            >
              Cancelar
            </button>
            <div className="flex items-center gap-2">
              {targetMode === 'new' && (
                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={() => handleSave(true)}
                  className="px-3 py-1.5 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-45 font-semibold"
                >
                  Salvar e abrir
                </button>
              )}
              <button
                type="submit"
                disabled={!canSubmit}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white font-semibold"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{targetMode === 'append' ? 'Anexar agora' : 'Salvar sem sair daqui'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export const AppearanceAndPrintModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  prefs: UserPreferences;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onOpenPinConfig?: () => void;
  onOpenThemePicker?: () => void;
  cloudSynced?: boolean;
}> = ({
  isOpen,
  onClose,
  prefs,
  onUpdatePrefs,
  onOpenPinConfig,
  onOpenThemePicker,
  cloudSynced = false,
}) => {
  const [notifPermission, setNotifPermission] = useState<ReminderNotificationPermission>(() =>
    getReminderNotificationPermission()
  );
  const [notifBusy, setNotifBusy] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setNotifPermission(getReminderNotificationPermission());
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const pinReady = hasPrivacyPin();

  async function handleEnableNotifications() {
    setNotifBusy(true);
    try {
      const next = await requestReminderNotificationPermission();
      setNotifPermission(next);
      if (next === 'granted') {
        onUpdatePrefs({ notificationsEnabled: true });
      }
    } finally {
      setNotifBusy(false);
    }
  }

  const themes: Array<{ id: AppThemeMode; label: string }> = [
    { id: 'dark', label: 'Escuro' },
    { id: 'light', label: 'Claro' },
    { id: 'sepia', label: 'Sépia' },
    { id: 'contrast', label: 'Alto Contraste' },
  ];

  const fonts: Array<{ id: EditorFontFamily; label: string }> = [
    { id: 'sans', label: 'Moderna (Sans)' },
    { id: 'serif', label: 'Livro (Serif)' },
    { id: 'mono', label: 'Técnica (Mono)' },
  ];

  const leadings: Array<{ id: EditorLineHeight; label: string }> = [
    { id: 'compact', label: 'Compacto' },
    { id: 'normal', label: 'Normal' },
    { id: 'relaxed', label: 'Amplo' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <Palette className="w-4 h-4 text-emerald-600" />
            <span>Configurações, Aparência & Segurança</span>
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

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {cloudSynced && (
            <div className="px-3 py-2 rounded-lg bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/70 flex items-center gap-2 text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
              <Cloud className="w-3.5 h-3.5 shrink-0" />
              <span>Preferências sincronizadas automaticamente entre Web e Android na sua conta.</span>
            </div>
          )}

          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Segurança & Bloqueio por Inatividade</span>
              </div>
              {onOpenPinConfig && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPinConfig();
                  }}
                  className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline shrink-0"
                >
                  {pinReady ? 'Gerenciar PIN' : 'Criar PIN'}
                </button>
              )}
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-600 dark:text-slate-300">
                Tempo sem uso para trancar:
              </span>
              <select
                value={prefs.autoLockMinutes}
                onChange={(e) =>
                  onUpdatePrefs({
                    autoLockMinutes: Number(e.target.value) as AutoLockMinutes,
                  })
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
              >
                {AUTO_LOCK_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/80 dark:border-slate-800 cursor-pointer">
              <span className="text-slate-700 dark:text-slate-300">
                Ocultar notas ao minimizar ou trocar de janela
              </span>
              <input
                type="checkbox"
                checked={prefs.autoPrivacyCurtain}
                onChange={(e) => onUpdatePrefs({ autoPrivacyCurtain: e.target.checked })}
                className="w-4 h-4 accent-emerald-600 shrink-0"
              />
            </label>
            <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-200/80 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-300">
                Limpeza automática da Lixeira:
              </span>
              <select
                value={prefs.trashAutoEmptyDays}
                onChange={(e) =>
                  onUpdatePrefs({
                    trashAutoEmptyDays: Number(e.target.value) as TrashAutoEmptyDays,
                  })
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
              >
                {TRASH_AUTO_EMPTY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/80 dark:border-slate-800 cursor-pointer">
              <span className="text-slate-700 dark:text-slate-300">
                Exigir PIN para abrir ou esvaziar a Lixeira
              </span>
              <input
                type="checkbox"
                checked={prefs.protectTrashWithPin}
                onChange={(e) => onUpdatePrefs({ protectTrashWithPin: e.target.checked })}
                className="w-4 h-4 accent-emerald-600 shrink-0"
              />
            </label>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {pinReady
                ? prefs.autoLockMinutes > 0
                  ? `Ativo: seu caderno será bloqueado automaticamente após ${prefs.autoLockMinutes} min de inatividade (inclusive ao minimizar ou suspender a tela).`
                  : 'Bloqueio por inatividade desativado no momento.'
                : 'Crie um PIN de entrada para que o bloqueio automático proteja suas notas.'}
            </p>
          </div>

          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                <Bell className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Notificações de Lembretes</span>
              </div>
              {notifPermission === 'granted' && (
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  Permitidas
                </span>
              )}
            </div>
            {notifPermission === 'unsupported' ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Este navegador não suporta notificações do sistema; os avisos aparecerão dentro do NotaViva.
              </p>
            ) : notifPermission === 'denied' ? (
              <p className="text-[11px] text-amber-700 dark:text-amber-400">
                As notificações foram bloqueadas no navegador/aparelho. Libere a permissão nas configurações do site para receber alertas fora da aba.
              </p>
            ) : notifPermission === 'default' ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-600 dark:text-slate-300">
                  Receba alertas no celular e computador quando um lembrete vencer.
                </span>
                <button
                  type="button"
                  disabled={notifBusy}
                  onClick={() => void handleEnableNotifications()}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold shrink-0"
                >
                  {notifBusy ? 'Ativando...' : 'Ativar alertas'}
                </button>
              </div>
            ) : (
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-slate-700 dark:text-slate-300">
                  Enviar notificação do aparelho nos horários programados
                </span>
                <input
                  type="checkbox"
                  checked={prefs.notificationsEnabled}
                  onChange={(e) => onUpdatePrefs({ notificationsEnabled: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600 shrink-0"
                />
              </label>
            )}
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="font-semibold text-slate-700 dark:text-slate-200">Tema visual</div>
              {onOpenThemePicker && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenThemePicker();
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>Escolher entre 50 temas</span>
                </button>
              )}
            </div>
            {prefs.colorTheme && (() => {
              const activeCurated = getAppThemeById(prefs.colorTheme);
              if (!activeCurated) return null;
              return (
                <div className="mb-2 px-3 py-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/40 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-emerald-800 dark:text-emerald-300 truncate">
                      Tema harmonioso ativo: {activeCurated.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {activeCurated.subtitle}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdatePrefs({ colorTheme: null })}
                    className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:underline shrink-0"
                  >
                    Usar padrão
                  </button>
                </div>
              );
            })()}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {themes.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onUpdatePrefs({ themeMode: t.id, colorTheme: null })}
                  className={`py-2 px-2 rounded-lg border font-medium transition-colors ${
                    !prefs.colorTheme && prefs.themeMode === t.id
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Cor de destaque dos links e checklists
            </div>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(ACCENT_PALETTES) as AccentColorId[]).map((id) => {
                const pal = ACCENT_PALETTES[id];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onUpdatePrefs({ accentColor: id })}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-medium ${
                      prefs.accentColor === id
                        ? 'border-slate-900 dark:border-white bg-slate-100 dark:bg-slate-800'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: pal.hex }}
                    />
                    <span>{pal.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Fonte da nota
              </div>
              <select
                value={prefs.editorFontFamily}
                onChange={(e) =>
                  onUpdatePrefs({ editorFontFamily: e.target.value as EditorFontFamily })
                }
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              >
                {fonts.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Espaçamento de linha
              </div>
              <select
                value={prefs.editorLineHeight}
                onChange={(e) =>
                  onUpdatePrefs({ editorLineHeight: e.target.value as EditorLineHeight })
                }
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              >
                {leadings.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="flex items-start justify-between gap-3 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/25 cursor-pointer">
              <div>
                <div className="font-semibold text-emerald-900 dark:text-emerald-300">
                  Modo Simples (Limpeza visual)
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  Esconde Kanban, Grafo, Apresentação, Fórmulas e botões extras para foco total no essencial.
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.simpleMode}
                onChange={(e) =>
                  onUpdatePrefs({
                    simpleMode: e.target.checked,
                    ...(e.target.checked && prefs.viewLayout === 'kanban'
                      ? { viewLayout: 'list' }
                      : {}),
                  })
                }
                className="w-4 h-4 mt-0.5 accent-emerald-600 shrink-0"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span>Barra de formatação compacta</span>
              <input
                type="checkbox"
                checked={prefs.compactToolbar}
                onChange={(e) => onUpdatePrefs({ compactToolbar: e.target.checked })}
                className="w-4 h-4 accent-emerald-600"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span>Verificação ortográfica nas notas</span>
              <input
                type="checkbox"
                checked={prefs.spellcheck}
                onChange={(e) => onUpdatePrefs({ spellcheck: e.target.checked })}
                className="w-4 h-4 accent-emerald-600"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span>Modo Máquina de Escrever (centralizar linha digitada)</span>
              <input
                type="checkbox"
                checked={prefs.typewriterScroll}
                onChange={(e) => onUpdatePrefs({ typewriterScroll: e.target.checked })}
                className="w-4 h-4 accent-emerald-600"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span>Impressão/PDF: incluir etiquetas e data no topo</span>
              <input
                type="checkbox"
                checked={prefs.printIncludeMeta}
                onChange={(e) => onUpdatePrefs({ printIncludeMeta: e.target.checked })}
                className="w-4 h-4 accent-emerald-600"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span>Impressão/PDF: ocultar tarefas já concluídas</span>
              <input
                type="checkbox"
                checked={prefs.printHideDoneChecklist}
                onChange={(e) => onUpdatePrefs({ printHideDoneChecklist: e.target.checked })}
                className="w-4 h-4 accent-emerald-600"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};

export const WhatsNewModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const highlights = [
    {
      title: 'Editor Completo & Slash Commands',
      desc: 'Digite / em uma linha vazia para inserir títulos, callouts, blocos expansíveis, tabelas, checklists ou códigos.',
    },
    {
      title: 'Mídia, Voz e Leitura',
      desc: 'Redimensione imagens coladas, ouça a nota em voz alta ou dite texto pelo microfone direto no editor.',
    },
    {
      title: 'Organização & Backlinks',
      desc: 'Veja automaticamente notas que apontam para a atual, compare 2 notas lado a lado e alterne lista/grade.',
    },
    {
      title: 'Produtividade, Prazos & Estatísticas',
      desc: 'Acompanhe prazos recorrentes no Calendário, use o timer Pomodoro no Modo Foco e defina metas de palavras.',
    },
    {
      title: 'Privacidade & Backup Total',
      desc: 'PIN com bloqueio por inatividade, modo privacidade que ofusca prévias e exportação em PNG, HTML, Markdown e .zip.',
    },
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
            <Sparkles className="w-4 h-4 text-emerald-600" />
            <span>Recursos do NotaViva</span>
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

        <div className="p-5 space-y-3 text-xs">
          {highlights.map((h) => (
            <div
              key={h.title}
              className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1"
            >
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{h.title}</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{h.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const PomodoroWidget: React.FC = () => {
  const [mode, setMode] = useState<'work' | 'break'>('work');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [ambient, setAmbient] = useState<AmbientSoundType>('none');
  const [pauseAlerts, setPauseAlerts] = useState(true);

  useEffect(() => {
    setPomodoroRunningFlag(running && pauseAlerts && mode === 'work');
    return () => setPomodoroRunningFlag(false);
  }, [running, pauseAlerts, mode]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          const nextMode = mode === 'work' ? 'break' : 'work';
          setMode(nextMode);
          setRunning(false);
          playReminderChime('soft');
          return nextMode === 'work' ? 25 * 60 : 5 * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, mode]);

  useEffect(() => {
    return () => {
      stopAmbientSound();
    };
  }, []);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs">
      <button
        type="button"
        onClick={() => {
          const next = mode === 'work' ? 'break' : 'work';
          setMode(next);
          setRunning(false);
          setSecondsLeft(next === 'work' ? 25 * 60 : 5 * 60);
        }}
        title="Alternar Foco (25m) / Pausa (5m)"
        className="font-semibold text-emerald-700 dark:text-emerald-400"
      >
        {mode === 'work' ? 'Foco' : 'Pausa'}
      </button>
      <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
        {mins}:{secs}
      </span>
      <button
        type="button"
        onClick={() => setRunning((r) => !r)}
        title={running ? 'Pausar cronômetro' : 'Iniciar cronômetro'}
        className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
      >
        {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
      </button>
      <button
        type="button"
        onClick={() => {
          setRunning(false);
          setSecondsLeft(mode === 'work' ? 25 * 60 : 5 * 60);
        }}
        title="Reiniciar cronômetro"
        className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
      >
        <RotateCcw className="w-3 h-3" />
      </button>
      <select
        value={ambient}
        onChange={(e) => {
          const next = e.target.value as AmbientSoundType;
          setAmbient(next);
          if (next === 'none') stopAmbientSound();
          else startAmbientSound(next);
        }}
        aria-label="Som ambiente para foco"
        title="Som ambiente offline para concentração"
        className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
      >
        <option value="none">Som: Mudo</option>
        <option value="rain">Chuva</option>
        <option value="brown">Ruído Marrom</option>
        <option value="white">Ruído Branco</option>
        <option value="wind">Vento</option>
      </select>
      <label
        title="Pausar alertas não críticos enquanto estiver em foco"
        className="inline-flex items-center gap-1 text-[10px] text-slate-500 cursor-pointer"
      >
        <input
          type="checkbox"
          checked={pauseAlerts}
          onChange={(e) => setPauseAlerts(e.target.checked)}
          className="w-3 h-3 accent-emerald-600"
        />
        <span>Foco DND</span>
      </label>
    </div>
  );
};
