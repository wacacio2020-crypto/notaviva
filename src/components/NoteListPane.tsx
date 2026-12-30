import {
  AlarmClock,
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bell,
  Bookmark,
  CalendarClock,
  Check,
  CheckSquare,
  ChevronRight,
  Clock,
  Columns3,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderInput,
  GripVertical,
  HelpCircle,
  LayoutGrid,
  List,
  ListChecks,
  Lock,
  Menu,
  Merge,
  Pin,
  Plus,
  RotateCcw,
  Rows3,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ActiveView, Note, Notebook, NotePriority, SortOption } from '../types';
import { exportSelectedNotesZip, getDaysSince } from '../utils/noteExtras';
import {
  countWords,
  formatShortDate,
  getChecklistProgress,
  getDueDateStatus,
} from '../utils/noteHelpers';
import {
  computeSnoozeTarget,
  formatCountdownShort,
  type ReminderMeta,
} from '../utils/reminders';
import type { ListDensity, ListViewLayout } from '../utils/userPrefs';
import { getNoteBgSwatch, getNoteCoverTheme } from '../utils/noteAppearance';

export type QuickSearchFilter = 'none' | 'image' | 'link' | 'untagged' | 'today' | 'overdue' | 'priority';

interface NoteListPaneProps {
  widthPx?: number;
  notes: Note[];
  notebooks: Notebook[];
  activeView: ActiveView;
  selectedNoteId: string | null;
  searchQuery: string;
  quickFilter: QuickSearchFilter;
  sortBy: SortOption;
  listDensity: ListDensity;
  privacyBlur: boolean;
  viewLayout: ListViewLayout;
  simpleMode?: boolean;
  onToggleDensity: () => void;
  onTogglePrivacyBlur: () => void;
  onChangeViewLayout: (layout: ListViewLayout) => void;
  onQuickFilterChange: (f: QuickSearchFilter) => void;
  onSearchChange: (q: string) => void;
  onSortChange: (sort: SortOption) => void;
  onSelectNote: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onTogglePin: (id: string) => void;
  onSwipeTrash: (id: string) => void;
  onSwipeRestore: (id: string) => void;
  onReorderNotes: (orderedIds: string[]) => void;
  onCreateNote: () => void;
  onEmptyTrash: () => void;
  onEmptyOldTrash: () => void;
  onRestoreAllTrash: () => void;
  onBatchMoveNotebook: (ids: string[], notebookId: string) => void;
  onBatchFavorite: (ids: string[]) => void;
  onBatchArchive: (ids: string[], archive: boolean) => void;
  onBatchMerge: (ids: string[]) => void;
  onBatchTrash: (ids: string[]) => void;
  onBatchRestore: (ids: string[]) => void;
  deleteAllCounts?: { deletable: number; protectedKept: number; alreadyTrashed: number };
  onDeleteAllNotes?: () => Promise<{ deleted: number; protectedKept: number }>;
  onExportBackupBeforeDelete?: () => Promise<void>;
  onDropImportFiles: (files: FileList) => void;
  onOpenMobileSidebar: () => void;
  onSaveCurrentSearch?: () => void;
  isCurrentSearchSaved?: boolean;
  hasPin?: boolean;
  onQuickLock?: () => void;
  onOpenInNewTab?: (id: string) => void;
  onDuplicateNote?: (id: string) => void;
  onMoveNoteToNotebook?: (id: string, notebookId: string) => void;
  onArchiveNote?: (id: string, archive: boolean) => void;
  onDeleteForever?: (id: string) => void;
  selectedTags?: string[];
  onToggleMultiTag?: (tag: string) => void;
  onClearSelectedTags?: () => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  snoozedNotesMap?: Record<string, string>;
  showSnoozed?: boolean;
  onToggleShowSnoozed?: () => void;
  onSnoozeNoteUntil?: (noteId: string, untilIso: string | null) => void;
  pinnedMiniTabs?: string[];
  onTogglePinMiniTab?: (noteId: string) => void;
  onBatchReminder?: (ids: string[], reminderAt: string) => void;
  onBatchPin?: (ids: string[]) => void;
  onBatchPriority?: (ids: string[], priority: NotePriority | null) => void;
  onBatchAddTag?: (ids: string[], tag: string) => void;
  triageMode?: boolean;
  onTriageAction?: (noteId: string, action: 'keep' | 'archive' | 'trash' | 'snooze1d') => void;
  onExitTriage?: () => void;
  reminderMetaMap?: Record<string, ReminderMeta>;
}

export const NoteListPane: React.FC<NoteListPaneProps> = ({
  widthPx = 336,
  notes,
  notebooks,
  activeView,
  selectedNoteId,
  searchQuery,
  quickFilter,
  sortBy,
  listDensity,
  privacyBlur,
  viewLayout,
  simpleMode = false,
  onToggleDensity,
  onTogglePrivacyBlur,
  onChangeViewLayout,
  onQuickFilterChange,
  onSearchChange,
  onSortChange,
  onSelectNote,
  onToggleFavorite,
  onTogglePin,
  onSwipeTrash,
  onSwipeRestore,
  onReorderNotes,
  onCreateNote,
  onEmptyTrash,
  onEmptyOldTrash,
  onRestoreAllTrash,
  onBatchMoveNotebook,
  onBatchFavorite,
  onBatchArchive,
  onBatchMerge,
  onBatchTrash,
  onBatchRestore,
  deleteAllCounts,
  onDeleteAllNotes,
  onExportBackupBeforeDelete,
  onDropImportFiles,
  onOpenMobileSidebar,
  onSaveCurrentSearch,
  isCurrentSearchSaved = false,
  hasPin = false,
  onQuickLock,
  onOpenInNewTab,
  onDuplicateNote,
  onMoveNoteToNotebook,
  onArchiveNote,
  onDeleteForever,
  selectedTags = [],
  onToggleMultiTag,
  onClearSelectedTags,
  searchInputRef,
  snoozedNotesMap = {},
  showSnoozed = false,
  onToggleShowSnoozed,
  onSnoozeNoteUntil,
  pinnedMiniTabs = [],
  onTogglePinMiniTab,
  onBatchReminder,
  onBatchPin,
  onBatchPriority,
  onBatchAddTag,
  triageMode = false,
  onTriageAction,
  onExitTriage,
  reminderMetaMap = {},
}) => {
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dragOverNoteId, setDragOverNoteId] = useState<string | null>(null);
  const [touchReorderMode, setTouchReorderMode] = useState(false);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [showDeleteAll, setShowDeleteAll] = useState(false);
  const [deleteAllWord, setDeleteAllWord] = useState('');
  const [deleteAllBusy, setDeleteAllBusy] = useState(false);
  const [deleteAllBackupDone, setDeleteAllBackupDone] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchTagDraft, setBatchTagDraft] = useState('');
  const [fileDropActive, setFileDropActive] = useState(false);
  const [showSearchTips, setShowSearchTips] = useState(false);
  const [swipeUi, setSwipeUi] = useState<{ noteId: string; offsetX: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    noteId: string;
    x: number;
    y: number;
  } | null>(null);
  const [showMoveMenu, setShowMoveMenu] = useState(false);

  const [visibleLimit, setVisibleLimit] = useState(80);

  const contextMenuRef = useRef<HTMLDivElement>(null);
  const snoozedCount = Object.keys(snoozedNotesMap).length;

  useEffect(() => {
    setVisibleLimit(80);
  }, [activeView, searchQuery, quickFilter]);

  useEffect(() => {
    if (!selectedNoteId) return;
    const selectedIdx = notes.findIndex((n) => n.id === selectedNoteId);
    if (selectedIdx >= visibleLimit) {
      setVisibleLimit(selectedIdx + 20);
    }
  }, [selectedNoteId, notes, visibleLimit]);

  const visibleNotes = useMemo(
    () => (notes.length > visibleLimit ? notes.slice(0, visibleLimit) : notes),
    [notes, visibleLimit]
  );

  useEffect(() => {
    const triageHandler = onTriageAction;
    if (!triageMode || !triageHandler || notes.length === 0) return;
    const currentTriageNote = notes.find((n) => n.id === selectedNoteId) || notes[0];
    if (!currentTriageNote) return;
    const triageNoteId = currentTriageNote.id;

    function handleTriageKey(ev: KeyboardEvent) {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const k = ev.key.toLowerCase();
      if (k === 'k' || k === 'arrowright') {
        ev.preventDefault();
        triageHandler?.(triageNoteId, 'keep');
      } else if (k === 'a') {
        ev.preventDefault();
        triageHandler?.(triageNoteId, 'archive');
      } else if (k === 's') {
        ev.preventDefault();
        triageHandler?.(triageNoteId, 'snooze1d');
      } else if (k === 'l') {
        ev.preventDefault();
        triageHandler?.(triageNoteId, 'trash');
      }
    }

    window.addEventListener('keydown', handleTriageKey);
    return () => window.removeEventListener('keydown', handleTriageKey);
  }, [notes, onTriageAction, selectedNoteId, triageMode]);

  useEffect(() => {
    if (!contextMenu) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(ev.target as Node)) {
        setContextMenu(null);
        setShowMoveMenu(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setContextMenu(null);
        setShowMoveMenu(false);
      }
    };
    const handleScroll = (ev: Event) => {
      if (contextMenuRef.current && contextMenuRef.current.contains(ev.target as Node)) {
        return;
      }
      setContextMenu(null);
      setShowMoveMenu(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [contextMenu]);

  const swipeTouchRef = useRef<{
    noteId: string;
    startX: number;
    startY: number;
    axis: 'none' | 'x' | 'y';
    offsetX: number;
  } | null>(null);
  const suppressSwipeClickRef = useRef(false);

  useEffect(() => {
    setConfirmEmptyTrash(false);
    setSelectMode(false);
    setSelectedIds([]);
  }, [activeView]);

  useEffect(() => {
    if (!selectMode && !showSearchTips) return;
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      if (showSearchTips) {
        setShowSearchTips(false);
        return;
      }
      if (selectMode) {
        setSelectMode(false);
        setSelectedIds([]);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectMode, showSearchTips]);

  const contextTargetNote = contextMenu
    ? notes.find((n) => n.id === contextMenu.noteId) ?? null
    : null;

  const notebookMap = useMemo(() => new Map(notebooks.map((nb) => [nb.id, nb])), [notebooks]);
  const canReorder =
    activeView.type !== 'trash' &&
    activeView.type !== 'due' &&
    activeView.type !== 'archived' &&
    activeView.type !== 'recent' &&
    !searchQuery.trim() &&
    quickFilter === 'none' &&
    viewLayout === 'list' &&
    notes.length > 1;
  const visibleSelectedIds = selectedIds.filter((id) => notes.some((n) => n.id === id));

  const globalTasksStats = useMemo(() => {
    if (activeView.type === 'trash') return null;
    let done = 0;
    let total = 0;
    for (const n of notes) {
      if (!n.hasChecklist) continue;
      const p = getChecklistProgress(n.contentHtml);
      if (p) {
        done += p.done;
        total += p.total;
      }
    }
    return total > 0 ? { done, total } : null;
  }, [activeView.type, notes]);

  const oldTrashCount = useMemo(() => {
    if (activeView.type !== 'trash') return 0;
    return notes.filter((n) => getDaysSince(n.updatedAt) >= 30).length;
  }, [activeView.type, notes]);

  let viewTitle = 'Todas as Notas';
  if (activeView.type === 'inbox') viewTitle = 'Caixa de entrada';
  else if (activeView.type === 'favorites') viewTitle = 'Favoritas';
  else if (activeView.type === 'tasks') viewTitle = 'Com Tarefas';
  else if (activeView.type === 'alltasks') viewTitle = 'Todas as Tarefas';
  else if (activeView.type === 'due') viewTitle = 'Prazos';
  else if (activeView.type === 'reminders') viewTitle = 'Lembretes';
  else if (activeView.type === 'recent') viewTitle = 'Recentes';
  else if (activeView.type === 'archived') viewTitle = 'Arquivo';
  else if (activeView.type === 'trash') viewTitle = 'Lixeira';
  else if (selectedTags.length > 0) viewTitle = selectedTags.map((t) => `#${t}`).join(' + ');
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
    const order: SortOption[] = [
      'manual',
      'updated_desc',
      'updated_asc',
      'created_desc',
      'length_desc',
      'title_asc',
    ];
    const nextIdx = (order.indexOf(sortBy) + 1) % order.length;
    onSortChange(order[nextIdx]);
  }

  const sortLabel =
    sortBy === 'manual'
      ? 'Manual'
      : sortBy === 'updated_desc'
      ? 'Recentes'
      : sortBy === 'updated_asc'
      ? 'Antigas'
      : sortBy === 'created_desc'
      ? 'Criação'
      : sortBy === 'length_desc'
      ? 'Mais longas'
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

  const filterChips: Array<{ id: QuickSearchFilter; label: string }> = [
    { id: 'priority', label: 'Prioridade' },
    { id: 'image', label: 'Imagem' },
    { id: 'link', label: 'Link' },
    { id: 'untagged', label: 'Sem tag' },
    { id: 'today', label: 'Hoje' },
    { id: 'overdue', label: 'Atrasada' },
  ];

  const isGridMode = viewLayout === 'grid';

  return (
    <section
      style={!isGridMode ? ({ '--nv-list-w': `${widthPx}px` } as React.CSSProperties) : undefined}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setFileDropActive(true);
        }
      }}
      onDragLeave={() => setFileDropActive(false)}
      onDrop={(e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          setFileDropActive(false);
          onDropImportFiles(e.dataTransfer.files);
        } else {
          setFileDropActive(false);
        }
      }}
      className={`nv-pane-list relative flex flex-col h-full shrink-0 bg-white dark:bg-slate-950 border-r-0 md:border-r border-slate-200 dark:border-slate-800 ${
        isGridMode ? 'w-full md:w-[460px] lg:w-[540px]' : 'nv-responsive-list'
      }`}
    >
      {fileDropActive && (
        <div className="absolute inset-0 z-30 bg-emerald-600/15 border-2 border-dashed border-emerald-600 flex items-center justify-center p-6 pointer-events-none">
          <div className="px-4 py-2.5 rounded-lg bg-white dark:bg-slate-900 shadow-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            Solte arquivos (Keep .json, WhatsApp .txt, .md, .html, .enex ou .zip) para importar
          </div>
        </div>
      )}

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
        <div className="flex items-center gap-1 shrink-0">
          {!simpleMode && (
            <>
              <button
                type="button"
                onClick={() => onChangeViewLayout(isGridMode ? 'list' : 'grid')}
                title={isGridMode ? 'Alternar para lista vertical' : 'Alternar para grade de cartões'}
                aria-label={isGridMode ? 'Alternar para lista vertical' : 'Alternar para grade de cartões'}
                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {isGridMode ? <List className="w-3.5 h-3.5" /> : <LayoutGrid className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => onChangeViewLayout('kanban')}
                title="Abrir Quadro Kanban"
                aria-label="Abrir Quadro Kanban"
                className="p-1.5 rounded-md text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Columns3 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleDensity}
                title={listDensity === 'compact' ? 'Modo detalhado (com prévia)' : 'Modo compacto (apenas títulos)'}
                aria-label={listDensity === 'compact' ? 'Alternar para modo detalhado' : 'Alternar para modo compacto'}
                className={`p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 ${
                  listDensity === 'compact'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Rows3 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onTogglePrivacyBlur}
                title={privacyBlur ? 'Mostrar prévias normalmente' : 'Ofuscar prévias (Modo Privacidade)'}
                aria-label={privacyBlur ? 'Mostrar prévias normalmente' : 'Ofuscar prévias das notas'}
                className={`p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 ${
                  privacyBlur
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {privacyBlur ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </>
          )}
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 ml-1">
            {notes.length}
          </span>
          {onQuickLock && (
            <button
              type="button"
              onClick={onQuickLock}
              title={hasPin ? 'Trancar agora (Ctrl+Shift+L)' : 'Configurar PIN para trancar rápido'}
              aria-label={hasPin ? 'Trancar agora' : 'Configurar PIN'}
              className={`ml-0.5 inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                hasPin
                  ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800/70'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Lock className="w-3 h-3 shrink-0" />
              <span className="hidden sm:inline">{hasPin ? 'Trancar' : 'PIN'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Search, Quick Filter Chips & Sort Controls */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  if (searchQuery) {
                    e.preventDefault();
                    onSearchChange('');
                  } else if (showSearchTips) {
                    e.preventDefault();
                    setShowSearchTips(false);
                  }
                  return;
                }
                if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && notes.length > 0) {
                  e.preventDefault();
                  const curIdx = selectedNoteId
                    ? notes.findIndex((n) => n.id === selectedNoteId)
                    : -1;
                  const nextIdx =
                    e.key === 'ArrowDown'
                      ? curIdx < 0 || curIdx >= notes.length - 1
                        ? 0
                        : curIdx + 1
                      : curIdx <= 0
                      ? notes.length - 1
                      : curIdx - 1;
                  const nextNote = notes[nextIdx];
                  if (nextNote) {
                    onSelectNote(nextNote.id);
                    requestAnimationFrame(() => {
                      document
                        .querySelector<HTMLElement>(`[data-note-card-id="${nextNote.id}"]`)
                        ?.scrollIntoView({ block: 'nearest' });
                    });
                  }
                }
              }}
              placeholder='Buscar notas (ex: tag:trabalho "frase" -rascunho)...'
              className="w-full pl-9 pr-20 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 transition-colors"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
              {(searchQuery.trim() || quickFilter !== 'none') && onSaveCurrentSearch && !simpleMode && (
                <button
                  type="button"
                  onClick={onSaveCurrentSearch}
                  title={
                    isCurrentSearchSaved
                      ? 'Busca salva na barra lateral'
                      : 'Salvar esta busca na barra lateral'
                  }
                  aria-label="Salvar busca na barra lateral"
                  className={`p-1 rounded transition-colors ${
                    isCurrentSearchSaved
                      ? 'text-amber-500'
                      : 'text-slate-400 hover:text-amber-500'
                  }`}
                >
                  <Bookmark className={`w-3.5 h-3.5 ${isCurrentSearchSaved ? 'fill-amber-500' : ''}`} />
                </button>
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Limpar busca"
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              {!simpleMode && (
                <button
                  type="button"
                  onClick={() => setShowSearchTips((v) => !v)}
                  title="Operadores de busca avançada"
                  aria-label="Dicas de busca avançada"
                  className={`p-1 rounded transition-colors ${
                    showSearchTips
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {showSearchTips && !simpleMode && (
            <div className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 text-[11px] space-y-1.5">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 font-semibold">
                <span>Filtros rápidos na busca (clique para testar):</span>
                <button
                  type="button"
                  onClick={() => setShowSearchTips(false)}
                  aria-label="Fechar dicas de busca"
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {[
                  { token: 'tag:', hint: 'Por etiqueta' },
                  { token: 'caderno:', hint: 'Por caderno' },
                  { token: '"frase exata"', hint: 'Frase exata' },
                  { token: '-palavra', hint: 'Excluir palavra' },
                  { token: 'sem:tag', hint: 'Sem etiquetas' },
                  { token: 'has:checklist', hint: 'Com tarefas' },
                  { token: 'prioridade:alta', hint: 'Prioridade alta (alta/media/baixa)' },
                  { token: 'favorita', hint: 'Notas favoritas' },
                  { token: 'atrasada', hint: 'Prazo ou lembrete vencido' },
                  { token: 'prazo:hoje', hint: 'Vencem hoje' },
                  { token: 'atualizada:7d', hint: 'Editadas nos últimos 7 dias' },
                  { token: 'has:audio', hint: 'Com áudio gravado' },
                  { token: 'has:table', hint: 'Com tabela' },
                  { token: 'cifrada', hint: 'Notas criptografadas' },
                ].map((op) => (
                  <button
                    key={op.token}
                    type="button"
                    title={op.hint}
                    onClick={() => {
                      const prefix = searchQuery.trim() ? `${searchQuery.trim()} ` : '';
                      onSearchChange(`${prefix}${op.token}`);
                      searchInputRef.current?.focus();
                    }}
                    className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-200 hover:border-emerald-500 whitespace-nowrap"
                  >
                    {op.token}
                  </button>
                ))}
              </div>
            </div>
          )}

        {/* Multi-Tag Combined AND Filter Bar */}
        {selectedTags.length > 0 && activeView.type !== 'trash' && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-500 dark:text-slate-400 font-semibold">Tags (E):</span>
            {selectedTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onToggleMultiTag?.(tag)}
                title={`Remover #${tag}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-400 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-700 dark:text-emerald-300 font-semibold"
              >
                <span>#{tag}</span>
                <X className="w-3 h-3" />
              </button>
            ))}
            {onClearSelectedTags && (
              <button
                type="button"
                onClick={onClearSelectedTags}
                className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline ml-1"
              >
                Limpar
              </button>
            )}
          </div>
        )}

        {/* Quick Search Filter Chips */}
        {activeView.type !== 'trash' && !simpleMode && (
          <div className="flex flex-wrap items-center gap-1">
            {filterChips.map((chip) => {
              const active = quickFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => onQuickFilterChange(active ? 'none' : chip.id)}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
            {snoozedCount > 0 && onToggleShowSnoozed && (
              <button
                type="button"
                onClick={onToggleShowSnoozed}
                title="Mostrar ou ocultar notas adiadas (Soneca)"
                className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors whitespace-nowrap ${
                  showSnoozed
                    ? 'bg-amber-50 border-amber-400 text-amber-800 dark:bg-amber-950/50 dark:border-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                Adiadas ({snoozedCount})
              </button>
            )}
          </div>
        )}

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
            {notes.length > 0 && !simpleMode && (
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

            {canReorder && !selectMode && !simpleMode && (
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
                {oldTrashCount > 0 && (
                  <button
                    type="button"
                    onClick={onEmptyOldTrash}
                    title="Apagar definitivamente notas com mais de 30 dias na lixeira"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-300 dark:border-amber-900 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-[11px] font-medium whitespace-nowrap"
                  >
                    <span>Limpar +30d ({oldTrashCount})</span>
                  </button>
                )}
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

        {onDeleteAllNotes && activeView.type !== 'trash' && (
          <button
            type="button"
            onClick={() => {
              setDeleteAllWord('');
              setDeleteAllBackupDone(false);
              setShowDeleteAll(true);
            }}
            title="Excluir todas as notas (vão para a lixeira)"
            className="w-full inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-[11px] font-semibold transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Excluir todas as notas</span>
          </button>
        )}

        {/* Global Tasks Progress Summary Bar */}
        {globalTasksStats && (
          <div className="pt-1 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
              <span>Tarefas desta lista</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                {globalTasksStats.done}/{globalTasksStats.total} (
                {Math.round((globalTasksStats.done / globalTasksStats.total) * 100)}%)
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all"
                style={{
                  width: `${Math.round((globalTasksStats.done / globalTasksStats.total) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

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
                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 max-w-[135px]"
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
                        onBatchArchive(visibleSelectedIds, activeView.type !== 'archived');
                        setSelectMode(false);
                        setSelectedIds([]);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 font-medium"
                    >
                      {activeView.type === 'archived' ? (
                        <>
                          <ArchiveRestore className="w-3 h-3" />
                          <span>Desarquivar</span>
                        </>
                      ) : (
                        <>
                          <Archive className="w-3 h-3" />
                          <span>Arquivar</span>
                        </>
                      )}
                    </button>
                    {visibleSelectedIds.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          onBatchMerge(visibleSelectedIds);
                          setSelectMode(false);
                          setSelectedIds([]);
                        }}
                        title="Juntar notas selecionadas em uma nova nota"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-400 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-medium"
                      >
                        <Merge className="w-3 h-3" />
                        <span>Mesclar</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        const chosen = notes.filter((n) => visibleSelectedIds.includes(n.id));
                        await exportSelectedNotesZip(chosen, notebooks);
                        setSelectMode(false);
                        setSelectedIds([]);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 font-medium"
                    >
                      <Download className="w-3 h-3" />
                      <span>.zip</span>
                    </button>
                    {onBatchReminder && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onBatchReminder(visibleSelectedIds, computeSnoozeTarget('1h'));
                            setSelectMode(false);
                            setSelectedIds([]);
                          }}
                          title="Agendar lembrete em +1 hora para selecionadas"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 font-medium whitespace-nowrap"
                        >
                          <Bell className="w-3 h-3" />
                          <span>Lemb. +1h</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onBatchReminder(visibleSelectedIds, computeSnoozeTarget('tomorrow9'));
                            setSelectMode(false);
                            setSelectedIds([]);
                          }}
                          title="Agendar lembrete para Amanhã 09h para selecionadas"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 font-medium whitespace-nowrap"
                        >
                          <Clock className="w-3 h-3" />
                          <span>Amanhã 09h</span>
                        </button>
                      </>
                    )}
                    {onBatchPin && (
                      <button
                        type="button"
                        onClick={() => {
                          onBatchPin(visibleSelectedIds);
                          setSelectMode(false);
                          setSelectedIds([]);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-medium whitespace-nowrap"
                      >
                        <Pin className="w-3 h-3" />
                        <span>Fixar</span>
                      </button>
                    )}
                    {onBatchPriority && (
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          const val = e.target.value;
                          if (!val) return;
                          onBatchPriority(
                            visibleSelectedIds,
                            val === 'none' ? null : (val as NotePriority)
                          );
                          setSelectMode(false);
                          setSelectedIds([]);
                        }}
                        aria-label="Definir prioridade em lote"
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 max-w-[125px]"
                      >
                        <option value="" disabled>
                          Prioridade...
                        </option>
                        <option value="high">Alta</option>
                        <option value="medium">Média</option>
                        <option value="low">Baixa</option>
                        <option value="none">Remover</option>
                      </select>
                    )}
                    {onBatchAddTag && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const clean = batchTagDraft.trim().replace(/^#/, '');
                          if (!clean) return;
                          onBatchAddTag(visibleSelectedIds, clean);
                          setBatchTagDraft('');
                          setSelectMode(false);
                          setSelectedIds([]);
                        }}
                        className="inline-flex items-center gap-1"
                      >
                        <input
                          type="text"
                          value={batchTagDraft}
                          onChange={(e) => setBatchTagDraft(e.target.value)}
                          placeholder="+ #etiqueta"
                          className="w-24 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 text-[11px] focus:outline-none focus:border-emerald-600"
                        />
                        <button
                          type="submit"
                          disabled={!batchTagDraft.trim()}
                          className="px-2 py-1 rounded bg-emerald-600 disabled:opacity-40 text-white font-semibold whitespace-nowrap"
                        >
                          Tag
                        </button>
                      </form>
                    )}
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
        {/* Inbox Zero Triage Banner */}
        {triageMode && onTriageAction && notes.length > 0 && (() => {
          const currentIndex = Math.max(0, notes.findIndex((n) => n.id === selectedNoteId));
          const currentTriageNote = notes[currentIndex] || notes[0];
          const progressPct = Math.round(((currentIndex + 1) / notes.length) * 100);
          return (
            <div className="p-2.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 space-y-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-emerald-800 dark:text-emerald-200 truncate font-mono tabular-nums">
                  Triagem Inbox Zero · {currentIndex + 1}/{notes.length}
                </span>
                {onExitTriage && (
                  <button
                    type="button"
                    onClick={onExitTriage}
                    className="text-slate-500 hover:text-slate-800 dark:hover:text-white font-semibold"
                  >
                    Sair
                  </button>
                )}
              </div>
              <div className="w-full h-1 rounded-full bg-emerald-200/70 dark:bg-emerald-900 overflow-hidden">
                <div className="h-full bg-emerald-600 transition-all" style={{ width: `${progressPct}%` }} />
              </div>
              <p className="text-slate-700 dark:text-slate-200 font-medium truncate">
                {currentTriageNote.title.trim() || 'Nota sem título'}
              </p>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => onTriageAction(currentTriageNote.id, 'keep')}
                  title="Atalho: K"
                  className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold whitespace-nowrap"
                >
                  Manter (K)
                </button>
                <button
                  type="button"
                  onClick={() => onTriageAction(currentTriageNote.id, 'archive')}
                  title="Atalho: A"
                  className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold whitespace-nowrap"
                >
                  Arquivar (A)
                </button>
                <button
                  type="button"
                  onClick={() => onTriageAction(currentTriageNote.id, 'snooze1d')}
                  title="Atalho: S"
                  className="px-2 py-1 rounded bg-amber-600 text-white font-semibold whitespace-nowrap"
                >
                  Adiar 24h (S)
                </button>
                <button
                  type="button"
                  onClick={() => onTriageAction(currentTriageNote.id, 'trash')}
                  title="Atalho: L"
                  className="px-2 py-1 rounded bg-red-600 text-white font-semibold whitespace-nowrap"
                >
                  Lixeira (L)
                </button>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Notes List / Grid */}
      <div
        onScroll={(e) => {
          if (visibleLimit >= notes.length) return;
          const el = e.currentTarget;
          if (el.scrollHeight - el.scrollTop - el.clientHeight < 180) {
            setVisibleLimit((prev) => Math.min(notes.length, prev + 60));
          }
        }}
        className={`flex-1 overflow-y-auto ${
          isGridMode
            ? 'p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 content-start'
            : 'divide-y divide-slate-100 dark:divide-slate-900'
        }`}
      >
        {notes.length === 0 ? (
          <div className="col-span-full flex flex-col items-center justify-center text-center px-6 py-16">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              {searchQuery || quickFilter !== 'none'
                ? 'Nenhuma nota encontrada para este filtro.'
                : activeView.type === 'trash'
                ? 'A lixeira está vazia.'
                : activeView.type === 'archived'
                ? 'Nenhuma nota arquivada.'
                : 'Nenhuma nota por aqui ainda.'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 max-w-[220px]">
              {searchQuery || quickFilter !== 'none'
                ? 'Tente outro termo ou limpe os filtros.'
                : activeView.type === 'trash'
                ? 'Notas excluídas aparecem aqui antes da remoção definitiva.'
                : activeView.type === 'archived'
                ? 'Arquive notas antigas para limpar sua lista principal sem perder nada.'
                : 'Crie uma nota ou arraste arquivos (.json Keep, .txt WhatsApp, .md, .html, .enex, .zip) para começar.'}
            </p>
            {searchQuery || quickFilter !== 'none' ? (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  onQuickFilterChange('none');
                }}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900"
              >
                Limpar filtros
              </button>
            ) : activeView.type !== 'trash' && activeView.type !== 'archived' ? (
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
          visibleNotes.map((note, index) => {
            const isSelected = note.id === selectedNoteId;
            const nbName = notebookMap.get(note.notebookId)?.name || 'Geral';
            const snippet = note.contentText.trim() || 'Nota em branco';
            const words = countWords(note.contentText);
            const taskProgress = note.hasChecklist ? getChecklistProgress(note.contentHtml) : null;
            const dueBadge = getDueDateStatus(note.dueDate);
            const trashDays = activeView.type === 'trash' ? getDaysSince(note.updatedAt) : null;
            const isCheckedBatch = visibleSelectedIds.includes(note.id);
            const coverTheme = getNoteCoverTheme(note.coverColor);
            const canDragCard = !selectMode && activeView.type !== 'trash';
            const draggedNote = draggedNoteId ? notes.find((n) => n.id === draggedNoteId) : null;
            const samePinGroup = draggedNote
              ? Boolean(draggedNote.isPinned) === Boolean(note.isPinned)
              : false;
            const isDragOver =
              canReorder && dragOverNoteId === note.id && draggedNoteId !== note.id && samePinGroup;
            const hasPinnedNotes =
              !isGridMode && activeView.type !== 'trash' && notes.some((n) => n.isPinned);
            const hasUnpinnedNotes =
              !isGridMode && activeView.type !== 'trash' && notes.some((n) => !n.isPinned);
            const isFirstPinned = hasPinnedNotes && index === 0 && Boolean(note.isPinned);
            const isFirstUnpinned =
              hasPinnedNotes &&
              hasUnpinnedNotes &&
              !note.isPinned &&
              (index === 0 || Boolean(notes[index - 1]?.isPinned));
            const canMoveUp =
              index > 0 && Boolean(notes[index - 1]?.isPinned) === Boolean(note.isPinned);
            const canMoveDown =
              index < notes.length - 1 &&
              Boolean(notes[index + 1]?.isPinned) === Boolean(note.isPinned);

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
                <div className="relative overflow-hidden">
                  {!isGridMode && swipeUi?.noteId === note.id && Math.abs(swipeUi.offsetX) > 4 && (
                    <div
                      aria-hidden="true"
                      className={`absolute inset-0 flex items-center justify-between px-4 text-xs font-semibold text-white ${
                        swipeUi.offsetX > 0 ? 'bg-emerald-600' : 'bg-red-600'
                      }`}
                    >
                      {swipeUi.offsetX > 0 ? (
                        <span className="inline-flex items-center gap-1.5">
                          {activeView.type === 'trash' ? (
                            <>
                              <RotateCcw className="w-4 h-4" />
                              <span>{swipeUi.offsetX >= 72 ? 'Solte para restaurar' : 'Restaurar'}</span>
                            </>
                          ) : (
                            <>
                              <Pin className="w-4 h-4" />
                              <span>
                                {swipeUi.offsetX >= 72
                                  ? note.isPinned
                                    ? 'Solte para desafixar'
                                    : 'Solte para fixar'
                                  : note.isPinned
                                  ? 'Desafixar'
                                  : 'Fixar'}
                              </span>
                            </>
                          )}
                        </span>
                      ) : (
                        <span className="ml-auto inline-flex items-center gap-1.5">
                          <span>{swipeUi.offsetX <= -72 ? 'Solte para excluir' : 'Lixeira'}</span>
                          <Trash2 className="w-4 h-4" />
                        </span>
                      )}
                    </div>
                  )}
                  <div
                    style={
                      !isGridMode && swipeUi?.noteId === note.id && swipeUi.offsetX !== 0
                        ? { transform: `translateX(${swipeUi.offsetX}px)` }
                        : undefined
                    }
                    onTouchStart={(e) => {
                      if (isGridMode || selectMode || touchReorderMode || e.touches.length !== 1) return;
                      const t = e.touches[0];
                      swipeTouchRef.current = {
                        noteId: note.id,
                        startX: t.clientX,
                        startY: t.clientY,
                        axis: 'none',
                        offsetX: 0,
                      };
                    }}
                    onTouchMove={(e) => {
                      const st = swipeTouchRef.current;
                      if (!st || st.noteId !== note.id || e.touches.length !== 1) return;
                      const t = e.touches[0];
                      const dx = t.clientX - st.startX;
                      const dy = t.clientY - st.startY;
                      if (st.axis === 'none') {
                        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
                          st.axis = 'y';
                          return;
                        }
                        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.2) {
                          st.axis = 'x';
                        }
                      }
                      if (st.axis === 'x') {
                        const minSwipe = activeView.type === 'trash' ? 0 : -110;
                        const clamped = Math.max(minSwipe, Math.min(110, dx));
                        st.offsetX = clamped;
                        setSwipeUi({ noteId: note.id, offsetX: clamped });
                      }
                    }}
                    onTouchEnd={() => {
                      const st = swipeTouchRef.current;
                      swipeTouchRef.current = null;
                      if (!st || st.noteId !== note.id) return;
                      if (st.axis === 'x') {
                        suppressSwipeClickRef.current = true;
                        setTimeout(() => {
                          suppressSwipeClickRef.current = false;
                        }, 240);
                        if (st.offsetX >= 72) {
                          if (activeView.type === 'trash') {
                            onSwipeRestore(note.id);
                          } else {
                            onTogglePin(note.id);
                          }
                        } else if (st.offsetX <= -72 && activeView.type !== 'trash') {
                          onSwipeTrash(note.id);
                        }
                      }
                      setSwipeUi(null);
                    }}
                    onTouchCancel={() => {
                      swipeTouchRef.current = null;
                      setSwipeUi(null);
                    }}
                    draggable={canDragCard}
                    onDragStart={(e) => {
                      if (!canDragCard) return;
                      setDraggedNoteId(note.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('application/x-notaviva-note', note.id);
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
                    onContextMenu={(e) => {
                      if (selectMode) return;
                      e.preventDefault();
                      e.stopPropagation();
                      const menuWidth = 228;
                      const menuHeight = 330;
                      setShowMoveMenu(false);
                      setContextMenu({
                        noteId: note.id,
                        x: Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth)),
                        y: Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight)),
                      });
                    }}
                    onClick={() => {
                      if (suppressSwipeClickRef.current) return;
                      if (selectMode) {
                        toggleSelectId(note.id);
                      } else {
                        onSelectNote(note.id);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    data-note-card-id={note.id}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (selectMode) toggleSelectId(note.id);
                        else onSelectNote(note.id);
                      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && notes.length > 1) {
                        e.preventDefault();
                        const nextIdx =
                          e.key === 'ArrowDown'
                            ? Math.min(notes.length - 1, index + 1)
                            : Math.max(0, index - 1);
                        const nextNote = notes[nextIdx];
                        if (nextNote && nextNote.id !== note.id) {
                          if (nextIdx >= visibleLimit) {
                            setVisibleLimit(nextIdx + 20);
                          }
                          if (!selectMode) onSelectNote(nextNote.id);
                          requestAnimationFrame(() => {
                            const nextEl = document.querySelector<HTMLElement>(
                              `[data-note-card-id="${nextNote.id}"]`
                            );
                            nextEl?.focus();
                            nextEl?.scrollIntoView({ block: 'nearest' });
                          });
                        }
                      }
                    }}
                    className={`group relative flex items-stretch gap-2 cursor-pointer transition-[background-color,transform] duration-150 ${
                      isGridMode
                        ? `rounded-xl border overflow-hidden p-3 ${coverTheme ? 'pt-3.5' : ''}`
                        : listDensity === 'compact'
                        ? 'px-2.5 py-2'
                        : 'px-2.5 py-3.5'
                    } ${isDragOver ? 'border-t-2 border-t-emerald-500' : ''} ${
                      draggedNoteId === note.id ? 'opacity-45' : ''
                    } ${
                      isCheckedBatch
                        ? isGridMode
                          ? 'border-sky-500 dark:border-sky-400 bg-sky-50 dark:bg-sky-950/60'
                          : 'bg-sky-50 dark:bg-sky-950/55 ring-1 ring-inset ring-sky-500/60 dark:ring-sky-400/60'
                        : isSelected
                        ? isGridMode
                          ? 'border-emerald-500 dark:border-emerald-400 ring-1 ring-emerald-500/60 dark:ring-emerald-400/75 bg-emerald-100 dark:bg-emerald-900/75 shadow-sm'
                          : 'bg-emerald-100 dark:bg-emerald-900/75 ring-1 ring-inset ring-emerald-500/80 dark:ring-emerald-400/85'
                        : isGridMode
                        ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-900/60'
                        : 'bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-900/60'
                    }`}
                  >
                  {isGridMode && coverTheme && (
                    <div
                      aria-hidden="true"
                      className={`absolute top-0 inset-x-0 h-1 ${coverTheme.barClass}`}
                    />
                  )}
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

                  <div className="flex-1 min-w-0 pr-1.5">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <h2
                        className={`text-sm font-semibold leading-snug line-clamp-1 flex items-center gap-1.5 ${
                          isSelected
                            ? 'text-emerald-950 dark:text-white'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {!isGridMode && coverTheme && (
                          <span
                            aria-hidden="true"
                            className={`w-2 h-2 rounded-full shrink-0 ${coverTheme.barClass}`}
                          />
                        )}
                        {note.bgColor && (
                          <span
                            title="Cor personalizada da nota"
                            className="w-2.5 h-2.5 rounded-full border border-black/15 dark:border-white/25 shrink-0"
                            style={{ backgroundColor: getNoteBgSwatch(note.bgColor) || undefined }}
                          />
                        )}
                        {note.icon && (
                          <span className="text-sm leading-none shrink-0" aria-hidden="true">
                            {note.icon}
                          </span>
                        )}
                        {note.isLocked && (
                          <Lock className="w-3 h-3 text-amber-500 shrink-0" />
                        )}
                        <span className="truncate">{note.title.trim() || 'Nota sem título'}</span>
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
                          aria-label={
                            note.isFavorite ? 'Remover dos favoritos' : 'Marcar como favorita'
                          }
                          className={`shrink-0 p-0.5 rounded transition-opacity ${
                            note.isFavorite
                              ? 'text-amber-500 opacity-100'
                              : 'text-slate-400 opacity-60 md:opacity-0 md:group-hover:opacity-100 hover:text-amber-500'
                          }`}
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${note.isFavorite ? 'fill-amber-500' : ''}`}
                          />
                        </button>
                      </div>
                    </div>

                    {listDensity !== 'compact' && (
                      <p
                        className={`text-xs line-clamp-2 leading-relaxed mb-2 transition-all ${
                          isSelected
                            ? 'text-emerald-900/85 dark:text-emerald-100/90'
                            : 'text-slate-600 dark:text-slate-400'
                        } ${privacyBlur ? 'blur-[4px] group-hover:blur-none select-none' : ''}`}
                      >
                        {snippet}
                      </p>
                    )}

                    <div
                      className={`flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] ${
                        isSelected
                          ? 'text-emerald-800/85 dark:text-emerald-200/85'
                          : 'text-slate-500 dark:text-slate-500'
                      }`}
                    >
                      <span className="truncate max-w-[95px]">{nbName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums shrink-0">
                        {formatShortDate(note.updatedAt)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums shrink-0">{words} pal.</span>
                      {trashDays !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-red-500/80 shrink-0">
                            {trashDays === 0 ? 'Hoje na lixeira' : `Há ${trashDays}d`}
                          </span>
                        </>
                      )}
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
                      {note.priority && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                            note.priority === 'high'
                              ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                              : note.priority === 'medium'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                          }`}
                        >
                          {note.priority === 'high' ? 'Alta' : note.priority === 'medium' ? 'Média' : 'Baixa'}
                        </span>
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
                      {note.reminderAt && (() => {
                        const remMeta = reminderMetaMap[note.id];
                        const isOverdue = new Date(note.reminderAt).getTime() <= Date.now();
                        const cd = formatCountdownShort(note.reminderAt);
                        return (
                          <>
                            <span
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 font-mono tabular-nums ${
                                isOverdue
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                  : 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                              }`}
                            >
                              <Bell className="w-2.5 h-2.5" />
                              <span>
                                {new Date(note.reminderAt).toLocaleString('pt-BR', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                                {cd ? ` · ${cd}` : ''}
                              </span>
                            </span>
                            {remMeta?.snoozeCount ? (
                              <span
                                className={`px-1 py-0.5 rounded text-[10px] font-semibold shrink-0 tabular-nums ${
                                  remMeta.snoozeCount >= 3
                                    ? 'bg-amber-200 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                Adiado {remMeta.snoozeCount}x
                              </span>
                            ) : null}
                          </>
                        );
                      })()}
                      {snoozedNotesMap[note.id] && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 shrink-0">
                          <AlarmClock className="w-2.5 h-2.5" />
                          <span>Oculta</span>
                        </span>
                      )}
                    </div>
                  </div>
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}
        {visibleNotes.length < notes.length && (
          <div
            className={`${
              isGridMode ? 'col-span-full' : ''
            } p-3 flex flex-col items-center gap-1.5 border-t border-slate-100 dark:border-slate-900`}
          >
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Exibindo {visibleNotes.length} de {notes.length} notas
            </span>
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => Math.min(notes.length, prev + 60))}
              className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors"
            >
              Mostrar mais {Math.min(60, notes.length - visibleNotes.length)} notas (
              {notes.length - visibleNotes.length} restantes)
            </button>
          </div>
        )}
      </div>

      {contextMenu && contextTargetNote && (
        <div
          ref={contextMenuRef}
          role="menu"
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          className="fixed z-50 w-56 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl py-1.5 text-xs text-slate-700 dark:text-slate-200"
        >
          {!contextTargetNote.isTrashed ? (
            <>
              {onOpenInNewTab && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpenInNewTab(contextTargetNote.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Abrir em nova aba</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onTogglePin(contextTargetNote.id);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Pin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>{contextTargetNote.isPinned ? 'Desafixar nota' : 'Fixar no topo'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onToggleFavorite(contextTargetNote.id);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Star
                  className={`w-3.5 h-3.5 shrink-0 ${
                    contextTargetNote.isFavorite ? 'text-amber-500 fill-amber-500' : 'text-slate-500'
                  }`}
                />
                <span>
                  {contextTargetNote.isFavorite ? 'Remover dos favoritos' : 'Favoritar nota'}
                </span>
              </button>
              {onDuplicateNote && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onDuplicateNote(contextTargetNote.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Duplicar nota</span>
                </button>
              )}
              {onMoveNoteToNotebook && notebooks.length > 0 && (
                <div className="border-y border-slate-100 dark:border-slate-800 my-1 py-0.5">
                  <button
                    type="button"
                    onClick={() => setShowMoveMenu((v) => !v)}
                    className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2">
                      <FolderInput className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>Mover para caderno</span>
                    </span>
                    <ChevronRight
                      className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                        showMoveMenu ? 'rotate-90' : ''
                      }`}
                    />
                  </button>
                  {showMoveMenu && (
                    <div className="max-h-40 overflow-y-auto pl-4 pr-1 py-0.5 space-y-0.5 bg-slate-50/70 dark:bg-slate-950/50">
                      {notebooks.map((nb) => {
                        const isCurrent = nb.id === contextTargetNote.notebookId;
                        return (
                          <button
                            key={nb.id}
                            type="button"
                            disabled={isCurrent}
                            onClick={() => {
                              onMoveNoteToNotebook(contextTargetNote.id, nb.id);
                              setContextMenu(null);
                              setShowMoveMenu(false);
                            }}
                            className={`w-full px-2.5 py-1 text-left rounded flex items-center justify-between gap-2 ${
                              isCurrent
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold opacity-80'
                                : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="truncate">
                              {nb.icon ? `${nb.icon} ` : ''}
                              {nb.name}
                            </span>
                            {isCurrent && <Check className="w-3 h-3 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              {onArchiveNote && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onArchiveNote(contextTargetNote.id, !contextTargetNote.isArchived);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  {contextTargetNote.isArchived ? (
                    <>
                      <ArchiveRestore className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>Desarquivar</span>
                    </>
                  ) : (
                    <>
                      <Archive className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>Arquivar nota</span>
                    </>
                  )}
                </button>
              )}
              {onTogglePinMiniTab && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onTogglePinMiniTab(contextTargetNote.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  <Pin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>
                    {pinnedMiniTabs.includes(contextTargetNote.id)
                      ? 'Remover atalho fixo'
                      : 'Fixar atalho na barra (até 3)'}
                  </span>
                </button>
              )}
              {onSnoozeNoteUntil && (
                <div className="border-t border-slate-100 dark:border-slate-800 my-1 pt-1">
                  <div className="px-3 py-0.5 text-[10px] font-semibold uppercase text-slate-400">
                    Ocultar nota (Soneca)
                  </div>
                  <div className="flex items-center gap-1 px-2.5 py-1">
                    <button
                      type="button"
                      onClick={() => {
                        onSnoozeNoteUntil(contextTargetNote.id, new Date(Date.now() + 3 * 3600_000).toISOString());
                        setContextMenu(null);
                      }}
                      className="flex-1 px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-[11px] font-medium"
                    >
                      +3h
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSnoozeNoteUntil(contextTargetNote.id, new Date(Date.now() + 24 * 3600_000).toISOString());
                        setContextMenu(null);
                      }}
                      className="flex-1 px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-[11px] font-medium"
                    >
                      +1 dia
                    </button>
                    {snoozedNotesMap[contextTargetNote.id] && (
                      <button
                        type="button"
                        onClick={() => {
                          onSnoozeNoteUntil(contextTargetNote.id, null);
                          setContextMenu(null);
                        }}
                        className="px-1.5 py-1 rounded border border-amber-300 text-amber-700 text-[11px] font-medium"
                      >
                        Reexibir
                      </button>
                    )}
                  </div>
                </div>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onSwipeTrash(contextTargetNote.id);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center gap-2 font-medium"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Mover para Lixeira</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onSwipeRestore(contextTargetNote.id);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex items-center gap-2 font-medium"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Restaurar nota</span>
              </button>
              {onDeleteForever && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onDeleteForever(contextTargetNote.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center gap-2 font-medium"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Excluir definitivamente</span>
                </button>
              )}
            </>
          )}
        </div>
      )}
      {showDeleteAll && onDeleteAllNotes && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Excluir todas as notas"
          onClick={() => {
            if (!deleteAllBusy) setShowDeleteAll(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-red-300 dark:border-red-900 shadow-2xl p-5 space-y-3 text-sm text-slate-800 dark:text-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-bold text-red-700 dark:text-red-400 flex items-center gap-2">
              <Trash2 className="w-5 h-5" /> Excluir todas as notas
            </h2>
            {(deleteAllCounts?.deletable ?? 0) === 0 ? (
              <p>
                Não há notas para excluir
                {(deleteAllCounts?.protectedKept ?? 0) > 0
                  ? `: ${deleteAllCounts?.protectedKept} nota(s) protegida(s) ficam fora sem desbloquear.`
                  : '.'}
              </p>
            ) : (
              <>
                <p>
                  <strong>{deleteAllCounts?.deletable} nota(s)</strong> vão para a{' '}
                  <strong>lixeira</strong> (dá para restaurar de lá, até esvaziar a lixeira).
                  {(deleteAllCounts?.protectedKept ?? 0) > 0 && (
                    <>
                      {' '}
                      <strong>{deleteAllCounts?.protectedKept} nota(s) protegida(s)</strong>{' '}
                      (trancada, com senha ou em caderno privado não desbloqueado){' '}
                      <strong>não</strong> serão excluídas.
                    </>
                  )}
                  {(deleteAllCounts?.alreadyTrashed ?? 0) > 0 && (
                    <> As {deleteAllCounts?.alreadyTrashed} que já estão na lixeira ficam como estão.</>
                  )}
                </p>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Atenção: com a sincronização e a ponte ligadas, essa exclusão pode se espalhar
                  para os outros aparelhos e cadernos ligados. Faça um backup antes se quiser
                  guardar uma cópia.
                </p>
                {onExportBackupBeforeDelete && (
                  <button
                    type="button"
                    disabled={deleteAllBusy}
                    onClick={async () => {
                      await onExportBackupBeforeDelete();
                      setDeleteAllBackupDone(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {deleteAllBackupDone ? 'Backup baixado ✓' : 'Baixar backup antes'}
                  </button>
                )}
                <label className="block text-xs font-semibold">
                  Para confirmar, digite EXCLUIR:
                  <input
                    type="text"
                    autoFocus
                    value={deleteAllWord}
                    onChange={(e) => setDeleteAllWord(e.target.value)}
                    placeholder="EXCLUIR"
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:border-red-500"
                  />
                </label>
              </>
            )}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleteAllBusy}
                onClick={() => setShowDeleteAll(false)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold disabled:opacity-50"
              >
                Cancelar
              </button>
              {(deleteAllCounts?.deletable ?? 0) > 0 && (
                <button
                  type="button"
                  disabled={deleteAllBusy || deleteAllWord.trim() !== 'EXCLUIR'}
                  onClick={async () => {
                    setDeleteAllBusy(true);
                    try {
                      await onDeleteAllNotes();
                      setShowDeleteAll(false);
                      setSelectMode(false);
                      setSelectedIds([]);
                    } finally {
                      setDeleteAllBusy(false);
                    }
                  }}
                  className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-bold"
                >
                  {deleteAllBusy
                    ? 'Excluindo...'
                    : `Excluir ${deleteAllCounts?.deletable} nota(s)`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
