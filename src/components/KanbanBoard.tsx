import {
  Bell,
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Columns3,
  LayoutGrid,
  List,
  Menu,
  Pin,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type { Note, Notebook, NotePriority } from '../types';
import { formatShortDate } from '../utils/noteHelpers';
import { formatLocalDateStr } from '../utils/reminders';
import type { ListViewLayout } from '../utils/userPrefs';
import { getNoteCoverTheme } from '../utils/noteAppearance';
import { extractChecklistItems } from '../utils/checklistHelpers';

export type KanbanGroupMode = 'priority' | 'status';

export type KanbanStatusKey = 'kanban/todo' | 'kanban/doing' | 'kanban/done';

interface KanbanBoardProps {
  notes: Note[];
  notebooks: Notebook[];
  selectedNoteId: string | null;
  onSelectNote: (id: string) => void;
  onUpdateNote: (id: string, patch: Partial<Note>) => void;
  onCreateInColumn: (patch: { priority?: NotePriority | null; statusTag?: KanbanStatusKey }) => void;
  onChangeLayout: (layout: ListViewLayout) => void;
  onOpenMobileSidebar: () => void;
}

const KANBAN_WIP_STORAGE_KEY = 'notaviva_kanban_wip_limit_v1';

function loadWipLimit(): number {
  try {
    const raw = Number(localStorage.getItem(KANBAN_WIP_STORAGE_KEY) || 5);
    return Number.isFinite(raw) && raw >= 1 && raw <= 30 ? Math.round(raw) : 5;
  } catch {
    return 5;
  }
}

function getNoteKanbanStatus(note: Note): KanbanStatusKey | null {
  if (note.tags.includes('kanban/done')) return 'kanban/done';
  if (note.tags.includes('kanban/doing')) return 'kanban/doing';
  if (note.tags.includes('kanban/todo')) return 'kanban/todo';
  return null;
}

export const KanbanBoard: React.FC<KanbanBoardProps> = ({
  notes,
  notebooks,
  selectedNoteId,
  onSelectNote,
  onUpdateNote,
  onCreateInColumn,
  onChangeLayout,
  onOpenMobileSidebar,
}) => {
  const [groupMode, setGroupMode] = useState<KanbanGroupMode>('priority');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropColKey, setDropColKey] = useState<string | null>(null);
  const [cardSearch, setCardSearch] = useState('');
  const [notebookFilterId, setNotebookFilterId] = useState<string>('all');
  const [wipLimit, setWipLimit] = useState<number>(loadWipLimit);

  const notebookMap = useMemo(
    () => new Map(notebooks.map((nb) => [nb.id, nb])),
    [notebooks]
  );

  const filteredKanbanNotes = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    return notes.filter((n) => {
      if (notebookFilterId !== 'all' && n.notebookId !== notebookFilterId) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.contentText.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [cardSearch, notebookFilterId, notes]);

  const checklistStatsByNote = useMemo(() => {
    const map = new Map<string, { done: number; total: number }>();
    for (const n of filteredKanbanNotes) {
      if (!n.hasChecklist) continue;
      const items = extractChecklistItems(n.contentHtml);
      if (items.length > 0) {
        const done = items.filter((i) => i.checked).length;
        map.set(n.id, { done, total: items.length });
      }
    }
    return map;
  }, [filteredKanbanNotes]);

  const columns = useMemo(() => {
    if (groupMode === 'priority') {
      return [
        {
          key: 'high',
          title: 'Alta Prioridade',
          dotColor: 'bg-red-500',
          items: filteredKanbanNotes.filter((n) => n.priority === 'high'),
        },
        {
          key: 'medium',
          title: 'Média Prioridade',
          dotColor: 'bg-amber-500',
          items: filteredKanbanNotes.filter((n) => n.priority === 'medium'),
        },
        {
          key: 'low',
          title: 'Baixa Prioridade',
          dotColor: 'bg-sky-500',
          items: filteredKanbanNotes.filter((n) => n.priority === 'low'),
        },
        {
          key: 'none',
          title: 'Sem Prioridade',
          dotColor: 'bg-slate-400',
          items: filteredKanbanNotes.filter((n) => !n.priority),
        },
      ];
    }

    return [
      {
        key: 'kanban/todo',
        title: 'A Fazer',
        dotColor: 'bg-slate-400',
        items: filteredKanbanNotes.filter((n) => {
          const st = getNoteKanbanStatus(n);
          return st === 'kanban/todo' || st === null;
        }),
      },
      {
        key: 'kanban/doing',
        title: 'Em Andamento',
        dotColor: 'bg-amber-500',
        items: filteredKanbanNotes.filter((n) => getNoteKanbanStatus(n) === 'kanban/doing'),
      },
      {
        key: 'kanban/done',
        title: 'Concluído',
        dotColor: 'bg-emerald-500',
        items: filteredKanbanNotes.filter((n) => getNoteKanbanStatus(n) === 'kanban/done'),
      },
    ];
  }, [filteredKanbanNotes, groupMode]);

  function moveNoteToColumn(note: Note, colKey: string) {
    if (groupMode === 'priority') {
      const nextPriority: NotePriority | null =
        colKey === 'high' || colKey === 'medium' || colKey === 'low' ? colKey : null;
      if ((note.priority ?? null) !== nextPriority) {
        onUpdateNote(note.id, { priority: nextPriority });
      }
      return;
    }

    const cleanedTags = note.tags.filter(
      (t) => t !== 'kanban/todo' && t !== 'kanban/doing' && t !== 'kanban/done'
    );
    const nextTags = [...cleanedTags, colKey];
    onUpdateNote(note.id, { tags: nextTags });
  }

  function handleChangeWipLimit(next: number) {
    const clamped = Math.max(1, Math.min(30, next));
    setWipLimit(clamped);
    try {
      localStorage.setItem(KANBAN_WIP_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage failures
    }
  }

  const todayKey = formatLocalDateStr(new Date());

  return (
    <section className="flex-1 flex flex-col h-full min-w-0 bg-slate-50 dark:bg-slate-950">
      {/* Kanban Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 h-auto min-h-14 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Abrir menu lateral"
            className="p-2 -ml-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 md:hidden"
          >
            <Menu className="w-5 h-5" />
          </button>
          <Columns3 className="w-4 h-4 text-emerald-600 shrink-0" />
          <h1 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
            Quadro Kanban
          </h1>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {filteredKanbanNotes.length}
            {filteredKanbanNotes.length !== notes.length ? `/${notes.length}` : ''}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={cardSearch}
              onChange={(e) => setCardSearch(e.target.value)}
              placeholder="Filtrar cartões..."
              className="pl-7 pr-6 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 w-36 sm:w-44 focus:outline-none focus:border-emerald-600"
            />
            {cardSearch && (
              <button
                type="button"
                onClick={() => setCardSearch('')}
                aria-label="Limpar filtro do Kanban"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <select
            value={notebookFilterId}
            onChange={(e) => setNotebookFilterId(e.target.value)}
            aria-label="Filtrar por caderno no Kanban"
            className="text-xs px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 max-w-[150px] truncate"
          >
            <option value="all">Todos os cadernos</option>
            {notebooks.map((nb) => (
              <option key={nb.id} value={nb.id}>
                {nb.icon ? `${nb.icon} ` : ''}
                {nb.name}
              </option>
            ))}
          </select>

          {groupMode === 'status' && (
            <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 whitespace-nowrap">
              <span>WIP máx:</span>
              <input
                type="number"
                min={1}
                max={30}
                value={wipLimit}
                onChange={(e) => handleChangeWipLimit(Number(e.target.value) || 5)}
                aria-label="Limite WIP da coluna Em Andamento"
                className="w-10 text-center font-mono tabular-nums bg-transparent text-slate-900 dark:text-white focus:outline-none"
              />
            </label>
          )}

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setGroupMode('priority')}
              className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                groupMode === 'priority'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Por Prioridade
            </button>
            <button
              type="button"
              onClick={() => setGroupMode('status')}
              className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                groupMode === 'status'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Por Fluxo
            </button>
          </div>

          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => onChangeLayout('list')}
              title="Visualização em Lista"
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeLayout('grid')}
              title="Visualização em Grade"
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeLayout('kanban')}
              title="Quadro Kanban ativo"
              className="p-1.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <Columns3 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Horizontal Columns Container */}
      <div className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden p-4">
        <div className="flex gap-3.5 h-full min-w-max">
          {columns.map((col, colIndex) => {
            const isDropTarget = dropColKey === col.key;
            const isDoingCol = groupMode === 'status' && col.key === 'kanban/doing';
            const overWip = isDoingCol && col.items.length > wipLimit;
            const prevCol = colIndex > 0 ? columns[colIndex - 1] : null;
            const nextCol = colIndex < columns.length - 1 ? columns[colIndex + 1] : null;

            return (
              <div
                key={col.key}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dropColKey !== col.key) setDropColKey(col.key);
                }}
                onDragLeave={() => {
                  if (dropColKey === col.key) setDropColKey(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropColKey(null);
                  const id = e.dataTransfer.getData('text/plain') || draggedId;
                  const note = notes.find((n) => n.id === id);
                  if (note) moveNoteToColumn(note, col.key);
                  setDraggedId(null);
                }}
                className={`w-72 sm:w-80 flex flex-col h-full rounded-xl border transition-colors ${
                  isDropTarget
                    ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20'
                    : overWip
                    ? 'border-amber-400/80 dark:border-amber-700 bg-amber-50/30 dark:bg-amber-950/15'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2 px-3.5 py-3 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${col.dotColor}`} />
                    <h2 className="text-xs font-bold tracking-wide text-slate-700 dark:text-slate-200 truncate">
                      {col.title}
                    </h2>
                    <span
                      className={`text-xs font-mono tabular-nums ${
                        overWip
                          ? 'text-amber-700 dark:text-amber-300 font-semibold'
                          : 'text-slate-400'
                      }`}
                    >
                      {isDoingCol ? `${col.items.length}/${wipLimit}` : col.items.length}
                    </span>
                    {overWip && (
                      <span className="text-[10px] font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
                        · limite WIP
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (groupMode === 'priority') {
                        onCreateInColumn({
                          priority:
                            col.key === 'high' || col.key === 'medium' || col.key === 'low'
                              ? col.key
                              : null,
                        });
                      } else {
                        onCreateInColumn({ statusTag: col.key as KanbanStatusKey });
                      }
                    }}
                    title={`Criar nota em ${col.title}`}
                    className="p-1.5 rounded-md text-slate-500 hover:text-emerald-600 hover:bg-white dark:hover:bg-slate-800 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
                  {col.items.length === 0 ? (
                    <div className="text-center py-8 px-3 text-xs text-slate-400 border border-dashed border-slate-300 dark:border-slate-800 rounded-lg">
                      Arraste uma nota para cá ou clique em +
                    </div>
                  ) : (
                    col.items.map((note) => {
                      const nb = notebookMap.get(note.notebookId);
                      const isSel = note.id === selectedNoteId;
                      const coverTheme = getNoteCoverTheme(note.coverColor);
                      const chk = checklistStatsByNote.get(note.id);
                      const isOverdue = Boolean(
                        (note.dueDate && note.dueDate < todayKey) ||
                          (note.reminderAt && new Date(note.reminderAt).getTime() < Date.now())
                      );
                      return (
                        <div
                          key={note.id}
                          draggable
                          onDragStart={(e) => {
                            setDraggedId(note.id);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('application/x-notaviva-note', note.id);
                            e.dataTransfer.setData('text/plain', note.id);
                          }}
                          onDragEnd={() => {
                            setDraggedId(null);
                            setDropColKey(null);
                          }}
                          onClick={() => onSelectNote(note.id)}
                          className={`group relative overflow-hidden rounded-lg border p-3 cursor-pointer transition-all shadow-xs ${
                            coverTheme ? 'pt-3.5' : ''
                          } ${
                            isSel
                              ? 'bg-emerald-100 dark:bg-emerald-900/75 border-emerald-500 dark:border-emerald-400 ring-1 ring-emerald-500/65 dark:ring-emerald-400/75'
                              : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-700'
                          } ${draggedId === note.id ? 'opacity-50' : ''}`}
                        >
                          {coverTheme && (
                            <div
                              aria-hidden="true"
                              className={`absolute top-0 inset-x-0 h-1 ${coverTheme.barClass}`}
                            />
                          )}
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <h3
                              className={`text-sm font-semibold line-clamp-2 flex items-start gap-1.5 ${
                                isSel
                                  ? 'text-emerald-950 dark:text-white'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {note.icon && (
                                <span className="shrink-0 leading-snug" aria-hidden="true">
                                  {note.icon}
                                </span>
                              )}
                              <span>{note.title.trim() || 'Nota sem título'}</span>
                            </h3>
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {note.isPinned && (
                                <Pin className="w-3 h-3 text-emerald-500 fill-emerald-500" />
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateNote(note.id, { isFavorite: !note.isFavorite })
                                }
                                title={
                                  note.isFavorite
                                    ? 'Remover dos favoritos'
                                    : 'Favoritar nota'
                                }
                                className="p-0.5 rounded text-slate-400 hover:text-amber-500"
                              >
                                <Star
                                  className={`w-3.5 h-3.5 ${
                                    note.isFavorite ? 'text-amber-500 fill-amber-500' : ''
                                  }`}
                                />
                              </button>
                            </div>
                          </div>

                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mb-2">
                            {note.contentText.trim() || 'Nota em branco'}
                          </p>

                          {(chk || note.dueDate || note.reminderAt) && (
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mb-2">
                              {chk && (
                                <span
                                  className={`inline-flex items-center gap-1 ${
                                    chk.done === chk.total
                                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                      : ''
                                  }`}
                                >
                                  <CheckSquare className="w-3 h-3" />
                                  {chk.done}/{chk.total} tarefas
                                </span>
                              )}
                              {note.dueDate && (
                                <span
                                  className={`inline-flex items-center gap-1 ${
                                    isOverdue
                                      ? 'text-red-600 dark:text-red-400 font-semibold'
                                      : ''
                                  }`}
                                >
                                  <Calendar className="w-3 h-3" />
                                  {note.dueDate < todayKey
                                    ? `Atrasada ${note.dueDate.slice(5).split('-').reverse().join('/')}`
                                    : note.dueDate === todayKey
                                    ? 'Vence hoje'
                                    : `Prazo ${note.dueDate.slice(5).split('-').reverse().join('/')}`}
                                </span>
                              )}
                              {note.reminderAt && (
                                <span
                                  className={`inline-flex items-center gap-1 ${
                                    new Date(note.reminderAt).getTime() < Date.now()
                                      ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                  }`}
                                >
                                  <Bell className="w-3 h-3" />
                                  Lembrete
                                </span>
                              )}
                            </div>
                          )}

                          <div
                            className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-900"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="text-[11px] text-slate-400 truncate max-w-[100px]">
                              {nb?.icon ? `${nb.icon} ` : ''}
                              {nb?.name || 'Geral'} · {formatShortDate(note.updatedAt)}
                            </span>

                            <div className="flex items-center gap-1 shrink-0">
                              {prevCol && (
                                <button
                                  type="button"
                                  onClick={() => moveNoteToColumn(note, prevCol.key)}
                                  title={`Mover para ${prevCol.title}`}
                                  aria-label={`Mover para ${prevCol.title}`}
                                  className="p-1 rounded border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white bg-slate-50 dark:bg-slate-900"
                                >
                                  <ChevronLeft className="w-3 h-3" />
                                </button>
                              )}
                              <select
                                value={col.key}
                                onChange={(e) => moveNoteToColumn(note, e.target.value)}
                                aria-label="Mover cartão de coluna"
                                className="text-[11px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 max-w-[96px] truncate"
                              >
                                {columns.map((c) => (
                                  <option key={c.key} value={c.key}>
                                    {c.title}
                                  </option>
                                ))}
                              </select>
                              {nextCol && (
                                <button
                                  type="button"
                                  onClick={() => moveNoteToColumn(note, nextCol.key)}
                                  title={`Mover para ${nextCol.title}`}
                                  aria-label={`Mover para ${nextCol.title}`}
                                  className="p-1 rounded border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white bg-slate-50 dark:bg-slate-900"
                                >
                                  <ChevronRight className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
