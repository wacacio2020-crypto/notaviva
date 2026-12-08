import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarClock,
  Check,
  CheckSquare,
  GripVertical,
  ListChecks,
  Menu,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import type { ActiveView, Note, Notebook, SortOption } from '../types';
import {
  countWords,
  formatShortDate,
  getChecklistProgress,
  getDueDateStatus,
} from '../utils/noteHelpers';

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
  onEmptyTrash: () => void;
  onRestoreAllTrash: () => void;
  onBatchMoveNotebook: (ids: string[], notebookId: string) => void;
  onBatchFavorite: (ids: string[]) => void;
  onBatchTrash: (ids: string[]) => void;
  onBatchRestore: (ids: string[]) => void;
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
  onEmptyTrash,
  onRestoreAllTrash,
  onBatchMoveNotebook,
  onBatchFavorite,
  onBatchTrash,
  onBatchRestore,
  onOpenMobileSidebar,
  searchInputRef,
}) => {
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dragOverNoteId, setDragOverNoteId] = useState<string | null>(null);
  const [touchReorderMode, setTouchReorderMode] = useState(false);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const notebookMap = new Map(notebooks.map((nb) => [nb.id, nb]));
  const canReorder = activeView.type !== 'trash' && activeView.type !== 'due' && !searchQuery.trim() && notes.length > 1;
  const visibleSelectedIds = selectedIds.filter((id) => notes.some((n) => n.id === id));

  let viewTitle = 'Todas as Notas';
  if (activeView.type === 'favorites') viewTitle = 'Favoritas';
  else if (activeView.type === 'tasks') viewTitle = 'Com Tarefas';
  else if (activeView.type === 'due') viewTitle = 'Prazos';
  else if (activeView.type === 'trash') viewTitle = 'Lixeira';
  else if (activeView.type === 'tag') viewTitle = `#${activeView.tag}`;
  else if (activeView.type === 'notebook') {
    viewTitle = notebookMap.get(activeView.notebookId)?.name || 'Caderno';
  }

  function toggleSelectId(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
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

          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            {notes.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectMode((v) => !v);
                  setSelectedIds([]);
                }}
                title="Selecionar várias notas para ações em lote"
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${
                  selectMode
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <ListChecks className="w-3 h-3" />
                <span>{selectMode ? 'Sair' : 'Selecionar'}</span>
              </button>
            )}

            {canReorder && !selectMode && (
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

            {activeView.type === 'trash' && notes.length > 0 && !selectMode && (
              <>
                <button
                  type="button"
                  onClick={onRestoreAllTrash}
                  title="Restaurar todas as notas da lixeira"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-300 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-[11px] font-medium transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Restaurar tudo</span>
                </button>
                {!confirmEmptyTrash ? (
                  <button
                    type="button"
                    onClick={() => setConfirmEmptyTrash(true)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-[11px] font-medium transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Esvaziar</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onEmptyTrash();
                        setConfirmEmptyTrash(false);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold whitespace-nowrap"
                    >
                      <Check className="w-3 h-3" />
                      <span>Confirmar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmEmptyTrash(false)}
                      className="px-1.5 py-0.5 text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 whitespace-nowrap"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </>
            )}

            {activeView.type !== 'trash' && !selectMode && (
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

        {/* Batch Actions Bar */}
        {selectMode && (
          <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {visibleSelectedIds.length} selecionada(s)
              </span>
              <button
                type="button"
                onClick={() => {
                  if (visibleSelectedIds.length === notes.length) {
                    setSelectedIds([]);
                  } else {
                    setSelectedIds(notes.map((n) => n.id));
                  }
                }}
                className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
              >
                {visibleSelectedIds.length === notes.length ? 'Desmarcar todas' : 'Marcar todas'}
              </button>
            </div>
            {visibleSelectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {activeView.type !== 'trash' ? (
                  <>
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (!e.target.value) return;
                        onBatchMoveNotebook(visibleSelectedIds, e.target.value);
                        setSelectMode(false);
                        setSelectedIds([]);
                      }}
                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 max-w-[140px]"
                    >
                      <option value="" disabled>
                        Mover p/ caderno...
                      </option>
                      {notebooks.map((nb) => (
                        <option key={nb.id} value={nb.id}>
                          {nb.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        onBatchFavorite(visibleSelectedIds);
                        setSelectMode(false);
                        setSelectedIds([]);
                      }}
                      className="px-2 py-1 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 font-medium"
                    >
                      Favoritar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onBatchTrash(visibleSelectedIds);
                        setSelectMode(false);
                        setSelectedIds([]);
                      }}
                      className="px-2 py-1 rounded border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 font-medium"
                    >
                      Lixeira
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onBatchRestore(visibleSelectedIds);
                      setSelectMode(false);
                      setSelectedIds([]);
                    }}
                    className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold"
                  >
                    Restaurar selecionadas
                  </button>
                )}
              </div>
            )}
          </div>
        )}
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
            const taskProgress = note.hasChecklist ? getChecklistProgress(note.contentHtml) : null;
            const dueBadge = getDueDateStatus(note.dueDate);
            const isCheckedBatch = visibleSelectedIds.includes(note.id);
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
                  draggable={canReorder && !selectMode}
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
                  onClick={() => {
                    if (selectMode) {
                      toggleSelectId(note.id);
                    } else {
                      onSelectNote(note.id);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (selectMode) toggleSelectId(note.id);
                      else onSelectNote(note.id);
                    }
                  }}
                  className={`group flex items-stretch gap-2 px-2.5 py-3.5 cursor-pointer transition-colors ${
                    isDragOver ? 'border-t-2 border-t-emerald-500' : ''
                  } ${draggedNoteId === note.id ? 'opacity-45' : ''} ${
                    isCheckedBatch
                      ? 'bg-emerald-50 dark:bg-emerald-950/50'
                      : isSelected
                      ? 'bg-emerald-50/80 dark:bg-emerald-950/35'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                  }`}
                >
                  {selectMode && (
                    <div
                      className="flex items-center justify-center shrink-0 pl-1"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelectId(note.id);
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isCheckedBatch}
                        onChange={() => {}}
                        aria-label={`Selecionar ${note.title || 'nota'}`}
                        className="w-4 h-4 accent-emerald-600 cursor-pointer"
                      />
                    </div>
                  )}

                  {/* Left Edge Drag Handle / Touch Move Controls */}
                  {canReorder && !selectMode && (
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

                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-500">
                      <span className="truncate max-w-[95px]">{nbName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums shrink-0">
                        {formatShortDate(note.updatedAt)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums shrink-0">{words} pal.</span>
                      {taskProgress && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`inline-flex items-center gap-0.5 font-mono tabular-nums shrink-0 ${
                              taskProgress.done === taskProgress.total
                                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                : ''
                            }`}
                          >
                            <CheckSquare className="w-3 h-3" />
                            <span>
                              {taskProgress.done}/{taskProgress.total}
                            </span>
                          </span>
                        </>
                      )}
                      {dueBadge && (
                        <span
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                            dueBadge.tone === 'overdue'
                              ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                              : dueBadge.tone === 'today'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : dueBadge.tone === 'soon'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          <CalendarClock className="w-2.5 h-2.5" />
                          <span>{dueBadge.label}</span>
                        </span>
                      )}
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
