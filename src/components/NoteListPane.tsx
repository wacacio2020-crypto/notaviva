import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  GripVertical,
  Menu,
  Pin,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import type { ActiveView, Note, Notebook, SortOption } from '../types';
import { countWords, formatShortDate } from '../utils/noteHelpers';

interface NoteListPaneProps {
  notes: Note[];
  notebooks: Notebook[];
  activeView: ActiveView;
  selectedNoteId: string | null;
  searchQuery: string;
  sortBy: SortOption;
  onSearchChange: (q: string) => void;
  onSortChange: (sort: SortOption) => void;
  onSelectNote: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onTogglePin: (id: string) => void;
  onReorderNotes: (orderedIds: string[]) => void;
  onCreateNote: () => void;
  onOpenMobileSidebar: () => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}

export const NoteListPane: React.FC<NoteListPaneProps> = ({
  notes,
  notebooks,
  activeView,
  selectedNoteId,
  searchQuery,
  sortBy,
  onSearchChange,
  onSortChange,
  onSelectNote,
  onToggleFavorite,
  onTogglePin,
  onReorderNotes,
  onCreateNote,
  onOpenMobileSidebar,
  searchInputRef,
}) => {
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dragOverNoteId, setDragOverNoteId] = useState<string | null>(null);
  const [touchReorderMode, setTouchReorderMode] = useState(false);

  const notebookMap = new Map(notebooks.map((nb) => [nb.id, nb]));
  const canReorder = activeView.type !== 'trash' && !searchQuery.trim() && notes.length > 1;

  let viewTitle = 'Todas as Notas';
  if (activeView.type === 'favorites') viewTitle = 'Favoritas';
  else if (activeView.type === 'tasks') viewTitle = 'Com Tarefas';
  else if (activeView.type === 'trash') viewTitle = 'Lixeira';
  else if (activeView.type === 'tag') viewTitle = `#${activeView.tag}`;
  else if (activeView.type === 'notebook') {
    viewTitle = notebookMap.get(activeView.notebookId)?.name || 'Caderno';
  }

  function cycleSort() {
    if (sortBy === 'manual') onSortChange('updated_desc');
    else if (sortBy === 'updated_desc') onSortChange('updated_asc');
    else if (sortBy === 'updated_asc') onSortChange('title_asc');
    else onSortChange('manual');
  }

  const sortLabel =
    sortBy === 'manual'
      ? 'Ordem manual'
      : sortBy === 'updated_desc'
      ? 'Mais recentes'
      : sortBy === 'updated_asc'
      ? 'Mais antigas'
      : 'Título A–Z';

  function moveNoteByOffset(index: number, offset: -1 | 1) {
    const targetIndex = index + offset;
    if (targetIndex < 0 || targetIndex >= notes.length) return;
    if (Boolean(notes[index].isPinned) !== Boolean(notes[targetIndex].isPinned)) return;
    const ids = notes.map((n) => n.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIndex, 0, moved);
    if (sortBy !== 'manual') {
      onSortChange('manual');
    }
    onReorderNotes(ids);
  }

  function handleDropOnNote(targetId: string) {
    if (!draggedNoteId || draggedNoteId === targetId) {
      setDraggedNoteId(null);
      setDragOverNoteId(null);
      return;
    }
    const fromIdx = notes.findIndex((n) => n.id === draggedNoteId);
    const toIdx = notes.findIndex((n) => n.id === targetId);
    if (
      fromIdx === -1 ||
      toIdx === -1 ||
      Boolean(notes[fromIdx].isPinned) !== Boolean(notes[toIdx].isPinned)
    ) {
      setDraggedNoteId(null);
      setDragOverNoteId(null);
      return;
    }
    const ids = notes.map((n) => n.id);
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    if (sortBy !== 'manual') {
      onSortChange('manual');
    }
    onReorderNotes(ids);
    setDraggedNoteId(null);
    setDragOverNoteId(null);
  }

  return (
    <section className="flex flex-col h-full w-full md:w-80 lg:w-84 shrink-0 bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800">
      {/* Pane Header */}
      <div className="flex items-center justify-between gap-2 px-4 h-14 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Abrir cadernos"
            className="p-1.5 -ml-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 md:hidden"
          >
            <Menu className="w-5 h-5" />
          </button>
          <h1 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
            {viewTitle}
          </h1>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
          {notes.length} {notes.length === 1 ? 'nota' : 'notas'}
        </span>
      </div>

      {/* Search & Sort Controls */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar notas (Ctrl+K)..."
            className="w-full pl-9 pr-8 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Limpar busca"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <button
            type="button"
            onClick={cycleSort}
            className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>{sortLabel}</span>
          </button>

          <div className="flex items-center gap-2">
            {canReorder && (
              <button
                type="button"
                onClick={() => {
                  const next = !touchReorderMode;
                  setTouchReorderMode(next);
                  if (next && sortBy !== 'manual') {
                    onSortChange('manual');
                  }
                }}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${
                  touchReorderMode
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <GripVertical className="w-3 h-3" />
                <span>{touchReorderMode ? 'Concluir' : 'Reordenar'}</span>
              </button>
            )}

            {activeView.type !== 'trash' && (
              <button
                type="button"
                onClick={onCreateNote}
                className="md:hidden inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nova</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Notes List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-900">
        {notes.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center px-6 py-16">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              {searchQuery
                ? 'Nenhuma nota encontrada para esta busca.'
                : activeView.type === 'trash'
                ? 'A lixeira está vazia.'
                : 'Nenhuma nota por aqui ainda.'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 max-w-[220px]">
              {searchQuery
                ? 'Tente outro termo ou limpe os filtros.'
                : activeView.type === 'trash'
                ? 'Notas excluídas aparecem aqui antes da remoção definitiva.'
                : 'Crie uma nota para começar a registrar suas ideias.'}
            </p>
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900"
              >
                Limpar busca
              </button>
            ) : activeView.type !== 'trash' ? (
              <button
                type="button"
                onClick={onCreateNote}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Criar primeira nota</span>
              </button>
            ) : null}
          </div>
        ) : (
          notes.map((note, index) => {
            const isSelected = note.id === selectedNoteId;
            const nbName = notebookMap.get(note.notebookId)?.name || 'Geral';
            const snippet = note.contentText.trim() || 'Nota em branco';
            const words = countWords(note.contentText);
            const draggedNote = draggedNoteId ? notes.find((n) => n.id === draggedNoteId) : null;
            const samePinGroup = draggedNote ? Boolean(draggedNote.isPinned) === Boolean(note.isPinned) : false;
            const isDragOver = dragOverNoteId === note.id && draggedNoteId !== note.id && samePinGroup;
            const hasPinnedNotes = activeView.type !== 'trash' && notes.some((n) => n.isPinned);
            const hasUnpinnedNotes = activeView.type !== 'trash' && notes.some((n) => !n.isPinned);
            const isFirstPinned = hasPinnedNotes && index === 0 && Boolean(note.isPinned);
            const isFirstUnpinned =
              hasPinnedNotes &&
              hasUnpinnedNotes &&
              !note.isPinned &&
              (index === 0 || Boolean(notes[index - 1]?.isPinned));
            const canMoveUp = index > 0 && Boolean(notes[index - 1]?.isPinned) === Boolean(note.isPinned);
            const canMoveDown =
              index < notes.length - 1 && Boolean(notes[index + 1]?.isPinned) === Boolean(note.isPinned);

            return (
              <React.Fragment key={note.id}>
                {isFirstPinned && (
                  <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-900/70 text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <Pin className="w-3 h-3" />
                    <span>Fixadas</span>
                  </div>
                )}
                {isFirstUnpinned && (
                  <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-900/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Outras notas
                  </div>
                )}
                <div
                  draggable={canReorder}
                  onDragStart={(e) => {
                    setDraggedNoteId(note.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', note.id);
                  }}
                  onDragOver={(e) => {
                    if (!canReorder || !draggedNoteId || !samePinGroup) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverNoteId !== note.id) {
                      setDragOverNoteId(note.id);
                    }
                  }}
                  onDrop={(e) => {
                    if (!canReorder) return;
                    e.preventDefault();
                    handleDropOnNote(note.id);
                  }}
                  onDragEnd={() => {
                    setDraggedNoteId(null);
                    setDragOverNoteId(null);
                  }}
                  onClick={() => onSelectNote(note.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectNote(note.id);
                    }
                  }}
                  className={`group flex items-stretch gap-2 px-2.5 py-3.5 cursor-pointer transition-colors ${
                    isDragOver ? 'border-t-2 border-t-emerald-500' : ''
                  } ${draggedNoteId === note.id ? 'opacity-45' : ''} ${
                    isSelected
                      ? 'bg-emerald-50/80 dark:bg-emerald-950/35'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                  }`}
                >
                  {/* Left Edge Drag Handle / Touch Move Controls */}
                  {canReorder && (
                    <div
                      className="flex flex-col items-center justify-center shrink-0 w-5 text-slate-400"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {touchReorderMode ? (
                        <div className="flex flex-col gap-1">
                          <button
                            type="button"
                            disabled={!canMoveUp}
                            onClick={() => moveNoteByOffset(index, -1)}
                            aria-label="Mover nota para cima"
                            className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-25 text-slate-600 dark:text-slate-300"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={!canMoveDown}
                            onClick={() => moveNoteByOffset(index, 1)}
                            aria-label="Mover nota para baixo"
                            className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-25 text-slate-600 dark:text-slate-300"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span
                          title="Arraste para reordenar"
                          className="opacity-35 group-hover:opacity-90 cursor-grab active:cursor-grabbing py-1"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>
                      )}
                    </div>
                  )}

                  {/* Card Content */}
                  <div className="flex-1 min-w-0 pr-1.5">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <h2
                        className={`text-sm font-semibold leading-snug line-clamp-1 ${
                          isSelected
                            ? 'text-emerald-950 dark:text-emerald-200'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {note.title.trim() || 'Nota sem título'}
                      </h2>
                      <div className="flex items-center gap-1 shrink-0">
                        {activeView.type !== 'trash' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onTogglePin(note.id);
                            }}
                            title={note.isPinned ? 'Desafixar nota' : 'Fixar nota no topo'}
                            aria-label={note.isPinned ? 'Desafixar nota' : 'Fixar nota no topo'}
                            className={`shrink-0 p-0.5 rounded transition-opacity ${
                              note.isPinned
                                ? 'text-emerald-600 dark:text-emerald-400 opacity-100'
                                : 'text-slate-400 opacity-60 md:opacity-0 md:group-hover:opacity-100 hover:text-emerald-600 dark:hover:text-emerald-400'
                            }`}
                          >
                            <Pin
                              className={`w-3.5 h-3.5 ${
                                note.isPinned ? 'fill-emerald-600 dark:fill-emerald-400' : ''
                              }`}
                            />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(note.id);
                          }}
                          aria-label={note.isFavorite ? 'Remover dos favoritos' : 'Marcar como favorita'}
                          className={`shrink-0 p-0.5 rounded transition-opacity ${
                            note.isFavorite
                              ? 'text-amber-500 opacity-100'
                              : 'text-slate-400 opacity-60 md:opacity-0 md:group-hover:opacity-100 hover:text-amber-500'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${note.isFavorite ? 'fill-amber-500' : ''}`} />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed mb-2">
                      {snippet}
                    </p>

                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-500 truncate">
                      <span className="truncate">{nbName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums shrink-0">
                        {formatShortDate(note.updatedAt)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums shrink-0">{words} pal.</span>
                    </div>
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}
      </div>
    </section>
  );
};
