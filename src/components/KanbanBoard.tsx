import { Columns3, LayoutGrid, List, Menu, Pin, Plus, Star } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type { Note, Notebook, NotePriority } from '../types';
import { formatShortDate } from '../utils/noteHelpers';
import type { ListViewLayout } from '../utils/userPrefs';
import { getNoteCoverTheme } from './EditorToolsModals';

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

  const notebookMap = useMemo(
    () => new Map(notebooks.map((nb) => [nb.id, nb])),
    [notebooks]
  );

  const columns = useMemo(() => {
    if (groupMode === 'priority') {
      return [
        {
          key: 'high',
          title: 'Alta Prioridade',
          dotColor: 'bg-red-500',
          items: notes.filter((n) => n.priority === 'high'),
        },
        {
          key: 'medium',
          title: 'Média Prioridade',
          dotColor: 'bg-amber-500',
          items: notes.filter((n) => n.priority === 'medium'),
        },
        {
          key: 'low',
          title: 'Baixa Prioridade',
          dotColor: 'bg-sky-500',
          items: notes.filter((n) => n.priority === 'low'),
        },
        {
          key: 'none',
          title: 'Sem Prioridade',
          dotColor: 'bg-slate-400',
          items: notes.filter((n) => !n.priority),
        },
      ];
    }

    return [
      {
        key: 'kanban/todo',
        title: 'A Fazer',
        dotColor: 'bg-slate-400',
        items: notes.filter((n) => {
          const st = getNoteKanbanStatus(n);
          return st === 'kanban/todo' || st === null;
        }),
      },
      {
        key: 'kanban/doing',
        title: 'Em Andamento',
        dotColor: 'bg-amber-500',
        items: notes.filter((n) => getNoteKanbanStatus(n) === 'kanban/doing'),
      },
      {
        key: 'kanban/done',
        title: 'Concluído',
        dotColor: 'bg-emerald-500',
        items: notes.filter((n) => getNoteKanbanStatus(n) === 'kanban/done'),
      },
    ];
  }, [groupMode, notes]);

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
            {notes.length}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setGroupMode('priority')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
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
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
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
          {columns.map((col) => {
            const isDropTarget = dropColKey === col.key;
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
                    : 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2 px-3.5 py-3 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${col.dotColor}`} />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 truncate">
                      {col.title}
                    </h2>
                    <span className="text-xs font-mono text-slate-400">
                      {col.items.length}
                    </span>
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
                            <div className="flex items-center gap-1 shrink-0">
                              {note.isPinned && (
                                <Pin className="w-3 h-3 text-emerald-500 fill-emerald-500" />
                              )}
                              {note.isFavorite && (
                                <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                              )}
                            </div>
                          </div>

                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mb-2.5">
                            {note.contentText.trim() || 'Nota em branco'}
                          </p>

                          <div
                            className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-900"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="text-[11px] text-slate-400 truncate max-w-[110px]">
                              {nb?.icon ? `${nb.icon} ` : ''}
                              {nb?.name || 'Geral'} · {formatShortDate(note.updatedAt)}
                            </span>

                            <select
                              value={col.key}
                              onChange={(e) => moveNoteToColumn(note, e.target.value)}
                              aria-label="Mover cartão de coluna"
                              className="text-[11px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                            >
                              {columns.map((c) => (
                                <option key={c.key} value={c.key}>
                                  {c.title}
                                </option>
                              ))}
                            </select>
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
