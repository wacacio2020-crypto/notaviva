import { ArrowUpDown, Menu, Plus, Search, Star, X } from 'lucide-react';
import React from 'react';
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
  onCreateNote,
  onOpenMobileSidebar,
  searchInputRef,
}) => {
  const notebookMap = new Map(notebooks.map((nb) => [nb.id, nb]));

  let viewTitle = 'Todas as Notas';
  if (activeView.type === 'favorites') viewTitle = 'Favoritas';
  else if (activeView.type === 'tasks') viewTitle = 'Com Tarefas';
  else if (activeView.type === 'trash') viewTitle = 'Lixeira';
  else if (activeView.type === 'tag') viewTitle = `#${activeView.tag}`;
  else if (activeView.type === 'notebook') {
    viewTitle = notebookMap.get(activeView.notebookId)?.name || 'Caderno';
  }

  function cycleSort() {
    if (sortBy === 'updated_desc') onSortChange('updated_asc');
    else if (sortBy === 'updated_asc') onSortChange('title_asc');
    else onSortChange('updated_desc');
  }

  const sortLabel =
    sortBy === 'updated_desc'
      ? 'Mais recentes'
      : sortBy === 'updated_asc'
      ? 'Mais antigas'
      : 'Título A–Z';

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

        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <button
            type="button"
            onClick={cycleSort}
            className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>Ordenar: {sortLabel}</span>
          </button>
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
          notes.map((note) => {
            const isSelected = note.id === selectedNoteId;
            const nbName = notebookMap.get(note.notebookId)?.name || 'Geral';
            const snippet = note.contentText.trim() || 'Nota em branco';
            const words = countWords(note.contentText);

            return (
              <div
                key={note.id}
                onClick={() => onSelectNote(note.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectNote(note.id);
                  }
                }}
                className={`group px-4 py-3.5 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/35'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                }`}
              >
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
                        : 'text-slate-400 opacity-0 group-hover:opacity-100 hover:text-amber-500'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${note.isFavorite ? 'fill-amber-500' : ''}`} />
                  </button>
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
            );
          })
        )}
      </div>
    </section>
  );
};
