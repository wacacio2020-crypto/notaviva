import {
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Copy,
  FilePlus2,
  Hash,
  Info,
  NotebookPen,
  Palette,
  Pause,
  Pin,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import type { Note, Notebook, VaultData } from '../types';
import { computeVaultStats } from '../utils/noteExtras';
import { formatShortDate } from '../utils/noteHelpers';
import {
  type EditorFontFamily,
  type EditorLineHeight,
  loadScratchpad,
  saveScratchpad,
  type UserPreferences,
} from '../utils/userPrefs';
import { NOTAVIVA_THEMES } from '../utils/themes';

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
    parentId?: string | null
  ) => void;
  onDuplicate: (id: string) => void;
}> = ({ notebook, allNotebooks = [], onClose, onSave, onDuplicate }) => {
  const [name, setName] = useState(notebook?.name || '');
  const [color, setColor] = useState(notebook?.color || '#16a34a');
  const [icon, setIcon] = useState(notebook?.icon || '');
  const [isPinned, setIsPinned] = useState(Boolean(notebook?.isPinned));
  const [parentId, setParentId] = useState<string>(notebook?.parentId || '');

  useEffect(() => {
    if (notebook) {
      setName(notebook.name);
      setColor(notebook.color);
      setIcon(notebook.icon || '');
      setIsPinned(Boolean(notebook.isPinned));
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
      parentId.trim() || null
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

export const AppearanceAndPrintModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  prefs: UserPreferences;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
}> = ({ isOpen, onClose, prefs, onUpdatePrefs }) => {
  if (!isOpen) return null;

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
        className="w-full max-w-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <Palette className="w-4 h-4 text-emerald-600" />
            <span>Aparência, Leitura & Impressão</span>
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
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <div className="font-semibold text-slate-700 dark:text-slate-200">
                Tema visual — 50 temas harmoniosos
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {NOTAVIVA_THEMES.find((t) => t.id === prefs.themeId)?.name || 'Escuro Verde'}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 max-h-[46vh] overflow-y-auto pr-1 pb-1">
              {NOTAVIVA_THEMES.map((theme) => {
                const selected = prefs.themeId === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() =>
                      onUpdatePrefs({
                        themeId: theme.id,
                        themeMode:
                          theme.id === 'sepia-papel'
                            ? 'sepia'
                            : theme.id === 'alto-contraste'
                            ? 'contrast'
                            : theme.mode,
                      })
                    }
                    className="text-left rounded-xl border-2 overflow-hidden transition-transform hover:-translate-y-0.5"
                    style={{
                      borderColor: selected ? theme.accent : theme.line,
                      backgroundColor: theme.paper,
                      color: theme.text,
                    }}
                  >
                    <span className="flex h-14" aria-hidden="true">
                      <span className="w-1/4 p-1.5 space-y-1" style={{ backgroundColor: theme.side }}>
                        <span className="block h-1.5 rounded" style={{ backgroundColor: theme.sideText }} />
                        <span className="block h-1.5 w-2/3 rounded" style={{ backgroundColor: theme.sideMuted }} />
                        <span className="block h-3 rounded" style={{ backgroundColor: theme.accent }} />
                      </span>
                      <span className="w-1/4 p-1.5 space-y-1" style={{ backgroundColor: theme.list }}>
                        <span className="block h-3 rounded" style={{ backgroundColor: theme.card }} />
                        <span className="block h-3 rounded" style={{ backgroundColor: theme.accentSoft }} />
                      </span>
                      <span className="flex-1 p-1.5 space-y-1" style={{ backgroundColor: theme.paper }}>
                        <span className="block h-2 w-3/4 rounded" style={{ backgroundColor: theme.text }} />
                        <span className="block h-1.5 rounded" style={{ backgroundColor: theme.muted }} />
                        <span className="block h-1.5 w-5/6 rounded" style={{ backgroundColor: theme.muted }} />
                        <span
                          className="inline-block px-1 rounded text-[8px] font-bold"
                          style={{ backgroundColor: theme.tagBg, color: theme.tagText }}
                        >
                          etiqueta
                        </span>
                      </span>
                    </span>
                    <span className="flex items-center justify-between gap-1 px-2 py-1.5">
                      <span className="font-semibold truncate">{theme.name}</span>
                      <span style={{ color: theme.muted }}>{theme.mode === 'dark' ? 'escuro' : 'claro'}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              Cada tema muda o aplicativo inteiro — lateral, lista, nota, botões, avisos e tela de bloqueio.
            </p>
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

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          const nextMode = mode === 'work' ? 'break' : 'work';
          setMode(nextMode);
          setRunning(false);
          return nextMode === 'work' ? 25 * 60 : 5 * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, mode]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs">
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
    </div>
  );
};
