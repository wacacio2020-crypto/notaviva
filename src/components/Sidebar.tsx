import {
  Archive,
  BarChart3,
  Bell,
  Bookmark,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CheckSquare,
  ChevronDown,
  ClipboardPaste,
  Cloud,
  Command,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  FolderSearch,
  Hash,
  History,
  Images,
  Inbox,
  Keyboard,
  Layers,
  ListChecks,
  Lock,
  LogIn,
  LogOut,
  MonitorDown,
  Moon,
  Network,
  NotebookPen,
  Palette,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import React, { useMemo, useRef, useState } from 'react';
import type { ActiveView, Note, Notebook } from '../types';
import { exportNotebookZip, hasPrivacyPin } from '../utils/noteExtras';
import { getChecklistProgress } from '../utils/noteHelpers';
import { NOTE_TEMPLATES, type NoteTemplateId } from '../utils/noteTemplates';
import type { CustomUserTemplate, SavedSearchItem } from '../utils/userPrefs';
import { PWAInstallButton } from './PWAInstallButton';
import { APP_VERSION } from '../version';

interface SidebarProps {
  widthPx?: number;
  notebooks: Notebook[];
  notes: Note[];
  recentIds: string[];
  customTemplates: CustomUserTemplate[];
  activeView: ActiveView;
  user: User | null;
  authReady: boolean;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  onSelectView: (view: ActiveView) => void;
  onCreateNote: (templateId?: NoteTemplateId | string) => void;
  onDeleteCustomTemplate: (id: string) => void;
  onCreateFromClipboard: () => void;
  onImportTextFiles: (files: FileList) => void;
  onCreateNotebook: (name: string, color: string, parentId?: string | null) => void;
  onEditNotebookModal: (nb: Notebook) => void;
  onDeleteNotebook: (id: string) => void;
  onOpenDesktopModal: (tab?: 'android' | 'desktop' | 'selfhost' | 'backup' | 'import') => void;
  onOpenShortcutsModal: () => void;
  onLockOrConfigPin: () => void;
  onOpenTagManager: () => void;
  onOpenInsightsModal: (tab: 'stats' | 'calendar') => void;
  onOpenScratchpad: () => void;
  onOpenAppearanceModal: () => void;
  onOpenWhatsNewModal: () => void;
  onOpenDailyNote: () => void;
  onOpenQuickCapture?: () => void;
  onOpenCommandPalette: () => void;
  onOpenKnowledgeGraph: () => void;
  onOpenFlashcards: () => void;
  onOpenPonte?: () => void;
  savedSearches: SavedSearchItem[];
  onApplySavedSearch: (item: SavedSearchItem) => void;
  onDeleteSavedSearch: (id: string) => void;
  onSyncNow: () => void;
  isSyncing: boolean;
  isDark: boolean;
  simpleMode?: boolean;
  onToggleSimpleMode: () => void;
  onToggleTheme: () => void;
  onOpenThemePicker?: () => void;
  onOpenMediaGallery?: () => void;
  selectedTags?: string[];
  onToggleMultiTag?: (tag: string) => void;
  onClearSelectedTags?: () => void;
  activeColorThemeName?: string | null;
  onDropMoveNoteToNotebook?: (noteId: string, notebookId: string) => void;
  onDropFavoriteNote?: (noteId: string) => void;
  onDropArchiveNote?: (noteId: string) => void;
  onDropTrashNote?: (noteId: string) => void;
  uiLocale?: string;
  dueRemindersCount?: number;
  backupOverdue?: boolean;
  pinnedMiniTabs?: string[];
  onOpenNoteById?: (id: string) => void;
  onUnpinMiniTab?: (id: string) => void;
  smartFolders?: Array<{ id: string; name: string; query: string }>;
  onApplySmartFolder?: (folder: { id: string; name: string; query: string }) => void;
  onDeleteSmartFolder?: (id: string) => void;
  onCreateSmartFolder?: (name: string, query: string) => void;
  onOpenRemindersHub?: () => void;
  onOpenAuditModal?: () => void;
  onOpenDuplicatesModal?: () => void;
  onOpenTimelineModal?: () => void;
  onOpenSnippetsShortcuts?: () => void;
  onStartTriage?: () => void;
  onOpenRandomOldNote?: () => void;
  presenterPrivacyMode?: boolean;
  onTogglePresenterPrivacy?: () => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

const NOTEBOOK_COLORS = ['#16a34a', '#0284c7', '#d97706', '#dc2626', '#7c3aed', '#475569'];

export const Sidebar: React.FC<SidebarProps> = ({
  widthPx = 256,
  notebooks,
  notes,
  recentIds,
  customTemplates,
  activeView,
  user,
  authReady,
  onSignInGoogle,
  onSignOut,
  onSelectView,
  onCreateNote,
  onDeleteCustomTemplate,
  onCreateFromClipboard,
  onImportTextFiles,
  onCreateNotebook,
  onEditNotebookModal,
  onDeleteNotebook,
  onOpenDesktopModal,
  onOpenShortcutsModal,
  onLockOrConfigPin,
  onOpenTagManager,
  onOpenInsightsModal,
  onOpenScratchpad,
  onOpenAppearanceModal,
  onOpenWhatsNewModal,
  onOpenDailyNote,
  onOpenQuickCapture,
  onOpenCommandPalette,
  onOpenKnowledgeGraph,
  onOpenFlashcards,
  onOpenPonte,
  savedSearches,
  onApplySavedSearch,
  onDeleteSavedSearch,
  onSyncNow,
  isSyncing,
  isDark,
  simpleMode = false,
  onToggleSimpleMode,
  onToggleTheme,
  onOpenThemePicker,
  onOpenMediaGallery,
  selectedTags = [],
  onToggleMultiTag,
  onClearSelectedTags,
  activeColorThemeName = null,
  dueRemindersCount = 0,
  backupOverdue = false,
  pinnedMiniTabs = [],
  onOpenNoteById,
  onUnpinMiniTab,
  smartFolders = [],
  onApplySmartFolder,
  onDeleteSmartFolder,
  onCreateSmartFolder,
  onOpenRemindersHub,
  onOpenAuditModal,
  onOpenDuplicatesModal,
  onOpenTimelineModal,
  onOpenSnippetsShortcuts,
  onStartTriage,
  onOpenRandomOldNote,
  presenterPrivacyMode = false,
  onTogglePresenterPrivacy,
  isOpenMobile,
  onCloseMobile,
}) => {
  const [creatingNb, setCreatingNb] = useState(false);
  const [newNbName, setNewNbName] = useState('');
  const [newNbColor, setNewNbColor] = useState(NOTEBOOK_COLORS[0]);
  const [newNbParentId, setNewNbParentId] = useState<string>('');
  const [confirmDeleteNbId, setConfirmDeleteNbId] = useState<string | null>(null);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [showTemplatesMenu, setShowTemplatesMenu] = useState(false);
  const [showMoreTools, setShowMoreTools] = useState(false);
  const [creatingSmartFolder, setCreatingSmartFolder] = useState(false);
  const [smartFolderName, setSmartFolderName] = useState('');
  const [smartFolderQuery, setSmartFolderQuery] = useState('');
  const textImportInputRef = useRef<HTMLInputElement>(null);

  const activeNotes = notes.filter((n) => !n.isTrashed && !n.isArchived);
  const allCount = activeNotes.length;
  const favCount = activeNotes.filter((n) => n.isFavorite).length;
  const tasksCount = activeNotes.filter((n) => n.hasChecklist).length;
  const pendingTasksCount = useMemo(() => {
    let pending = 0;
    for (const n of activeNotes) {
      if (!n.hasChecklist) continue;
      const p = getChecklistProgress(n.contentHtml);
      if (p) pending += Math.max(0, p.total - p.done);
    }
    return pending;
  }, [activeNotes]);
  const dueCount = activeNotes.filter((n) => Boolean(n.dueDate)).length;
  const remindersCount = activeNotes.filter((n) => Boolean(n.reminderAt)).length;
  const recentCount = recentIds.filter((id) => activeNotes.some((n) => n.id === id)).length;
  const archivedCount = notes.filter((n) => !n.isTrashed && n.isArchived).length;
  const trashCount = notes.filter((n) => n.isTrashed).length;

  const sortedNotebooks = useMemo(() => {
    return [...notebooks].sort((a, b) => {
      const aPin = Boolean(a.isPinned);
      const bPin = Boolean(b.isPinned);
      if (aPin !== bPin) return aPin ? -1 : 1;
      return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
    });
  }, [notebooks]);

  const inboxNotebookId = useMemo(() => {
    const roots = sortedNotebooks.filter((nb) => !nb.parentId);
    const preferred =
      roots.find((nb) => /\b(inbox|entrada|pessoal|geral)\b/i.test(nb.name)) ||
      roots[0] ||
      sortedNotebooks[0];
    return preferred?.id || null;
  }, [sortedNotebooks]);

  const inboxCount = useMemo(
    () =>
      activeNotes.filter(
        (n) => (inboxNotebookId && n.notebookId === inboxNotebookId) || n.tags.includes('inbox')
      ).length,
    [activeNotes, inboxNotebookId]
  );

  // Build hierarchical display list (depth-bounded to avoid any unexpected cycle)
  const hierarchicalNotebooks = useMemo(() => {
    const validIds = new Set(sortedNotebooks.map((nb) => nb.id));
    const childrenByParent = new Map<string, Notebook[]>();
    const roots: Notebook[] = [];
    for (const nb of sortedNotebooks) {
      if (nb.parentId && validIds.has(nb.parentId) && nb.parentId !== nb.id) {
        const arr = childrenByParent.get(nb.parentId) || [];
        arr.push(nb);
        childrenByParent.set(nb.parentId, arr);
      } else {
        roots.push(nb);
      }
    }
    const ordered: Array<{ nb: Notebook; depth: number }> = [];
    const visited = new Set<string>();
    function visit(nb: Notebook, depth: number) {
      if (visited.has(nb.id)) return;
      visited.add(nb.id);
      ordered.push({ nb, depth });
      const kids = childrenByParent.get(nb.id) || [];
      for (const child of kids) {
        visit(child, Math.min(depth + 1, 3));
      }
    }
    for (const root of roots) visit(root, 0);
    for (const nb of sortedNotebooks) visit(nb, 0);
    return ordered;
  }, [sortedNotebooks]);

  // Nested tag structure (#parent/child)
  const tagTree = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const note of activeNotes) {
      for (const tag of note.tags) {
        counts[tag] = (counts[tag] || 0) + 1;
      }
    }
    const entries = Object.entries(counts).sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
    return entries;
  }, [activeNotes]);

  const pinnedMiniTabNotes = useMemo(() => {
    if (!pinnedMiniTabs.length) return [];
    const byId = new Map(notes.map((n) => [n.id, n]));
    return pinnedMiniTabs
      .map((id) => byId.get(id))
      .filter((n): n is Note => Boolean(n && !n.isTrashed));
  }, [notes, pinnedMiniTabs]);

  function handleCreateSmartFolderSubmit(e: React.FormEvent) {
    e.preventDefault();
    const name = smartFolderName.trim();
    const query = smartFolderQuery.trim();
    if (!name || !query || !onCreateSmartFolder) return;
    onCreateSmartFolder(name, query);
    setSmartFolderName('');
    setSmartFolderQuery('');
    setCreatingSmartFolder(false);
  }

  function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newNbName.trim();
    if (!trimmed) return;
    onCreateNotebook(trimmed, newNbColor, newNbParentId || null);
    setNewNbName('');
    setNewNbColor(NOTEBOOK_COLORS[0]);
    setNewNbParentId('');
    setCreatingNb(false);
  }

  function selectAndClose(view: ActiveView) {
    onSelectView(view);
    onCloseMobile();
  }

  const sidebarContent = (
    <aside
      style={{ '--nv-sidebar-w': `${widthPx}px` } as React.CSSProperties}
      className="nv-sidebar nv-responsive-sidebar flex flex-col h-full shrink-0 bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 select-none max-w-[85vw]"
    >
      {/* Top Brand & Utility Row */}
      <div className="flex items-center justify-between px-4 h-14 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          NotaViva
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onLockOrConfigPin}
            title={hasPrivacyPin() ? 'Trancar ou configurar PIN' : 'Configurar PIN de privacidade'}
            aria-label="Trava de privacidade"
            className={`p-1.5 rounded-lg transition-colors ${
              hasPrivacyPin()
                ? 'text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/50'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800'
            }`}
          >
            <Lock className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenShortcutsModal}
            title="Guia de atalhos"
            aria-label="Guia de atalhos"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
          >
            <Keyboard className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onSyncNow}
            title="Sincronizar notas com o servidor"
            aria-label="Sincronizar notas"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin text-emerald-600' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            title={isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
            aria-label="Alternar tema"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Fechar menu"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 md:hidden"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Primary Action + Templates Split Button */}
      <div className="p-3 shrink-0 relative">
        <div className="flex items-stretch rounded-lg overflow-hidden bg-emerald-600">
          <button
            type="button"
            onClick={() => {
              setShowTemplatesMenu(false);
              onCreateNote('blank');
              onCloseMobile();
            }}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 pl-4 pr-2 hover:bg-emerald-700 active:bg-emerald-800 text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Nova Nota</span>
          </button>
          <button
            type="button"
            onClick={() => setShowTemplatesMenu((v) => !v)}
            title="Criar a partir de um modelo pronto"
            aria-label="Modelos de nota"
            className="px-2.5 border-l border-emerald-500/50 hover:bg-emerald-700 active:bg-emerald-800 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>

        {!simpleMode && (
          <div className="space-y-1.5 mt-2">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onOpenDailyNote();
                  onCloseMobile();
                }}
                title="Abrir ou criar automaticamente a nota diária de hoje"
                className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-emerald-500 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors"
              >
                <CalendarPlus className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="truncate">Nota de Hoje</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onOpenCommandPalette();
                }}
                title="Paleta de comandos (Ctrl+Shift+P)"
                className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-emerald-500 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors"
              >
                <Command className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="truncate">Comandos</span>
              </button>
            </div>
            {onOpenQuickCapture && (
              <button
                type="button"
                onClick={() => {
                  onOpenQuickCapture();
                  onCloseMobile();
                }}
                title="Captura rápida de ideia ou tarefa"
                className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-emerald-500 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors"
              >
                <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="truncate">Captura rápida</span>
              </button>
            )}
          </div>
        )}

        {showTemplatesMenu && (
          <div className="absolute left-3 right-3 mt-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg py-1 z-30 max-h-80 overflow-y-auto">
            <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
              Modelos prontos
            </div>
            {NOTE_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  setShowTemplatesMenu(false);
                  onCreateNote(tpl.id);
                  onCloseMobile();
                }}
                className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {tpl.label}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {tpl.description}
                </div>
              </button>
            ))}

            {customTemplates.length > 0 && (
              <div className="border-t border-slate-100 dark:border-slate-800 mt-1 pt-1">
                <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                  Seus modelos
                </div>
                {customTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex items-center justify-between gap-1 px-3 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowTemplatesMenu(false);
                        onCreateNote(tpl.id);
                        onCloseMobile();
                      }}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {tpl.label}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCustomTemplate(tpl.id)}
                      title="Excluir modelo"
                      className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="border-t border-slate-100 dark:border-slate-800 mt-1 pt-1 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setShowTemplatesMenu(false);
                  onCreateFromClipboard();
                  onCloseMobile();
                }}
                className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <ClipboardPaste className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                <span>Nova da área de transferência</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTemplatesMenu(false);
                  textImportInputRef.current?.click();
                }}
                className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
              >
                <FileUp className="w-3.5 h-3.5 shrink-0" />
                <span>Importar arquivo (Keep / WhatsApp / .md...)</span>
              </button>
            </div>
          </div>
        )}
        <input
          ref={textImportInputRef}
          type="file"
          multiple
          accept=".txt,.md,.markdown,.html,.htm,.json,.enex,.zip,.csv,text/plain,text/markdown,text/html,application/json,application/zip"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onImportTextFiles(e.target.files);
              onCloseMobile();
            }
            e.target.value = '';
          }}
          className="hidden"
        />
      </div>

      {/* Scrollable Navigation */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-5">
        {/* Core Views */}
        <nav className="space-y-0.5" aria-label="Visualizações principais">
          <button
            type="button"
            onClick={() => selectAndClose({ type: 'inbox' })}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
              activeView.type === 'inbox'
                ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <Inbox className="w-4 h-4 shrink-0 opacity-80" />
              <span className="truncate">Caixa de entrada</span>
            </span>
            <span className="text-xs font-mono tabular-nums opacity-70">{inboxCount}</span>
          </button>

          <button
            type="button"
            onClick={() => selectAndClose({ type: 'all' })}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
              activeView.type === 'all'
                ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <FileText className="w-4 h-4 shrink-0 opacity-80" />
              <span className="truncate">Todas as Notas</span>
            </span>
            <span className="text-xs font-mono tabular-nums opacity-70">{allCount}</span>
          </button>

          {!simpleMode && recentCount > 0 && (
            <button
              type="button"
              onClick={() => selectAndClose({ type: 'recent' })}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
                activeView.type === 'recent'
                  ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <History className="w-4 h-4 shrink-0 opacity-80" />
                <span className="truncate">Recentes</span>
              </span>
              <span className="text-xs font-mono tabular-nums opacity-70">{recentCount}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => selectAndClose({ type: 'favorites' })}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
              activeView.type === 'favorites'
                ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <Star className="w-4 h-4 shrink-0 opacity-80" />
              <span className="truncate">Favoritas</span>
            </span>
            <span className="text-xs font-mono tabular-nums opacity-70">{favCount}</span>
          </button>

          <button
            type="button"
            onClick={() => selectAndClose({ type: 'tasks' })}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
              activeView.type === 'tasks'
                ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <CheckSquare className="w-4 h-4 shrink-0 opacity-80" />
              <span className="truncate">Com Tarefas</span>
            </span>
            <span className="text-xs font-mono tabular-nums opacity-70">{tasksCount}</span>
          </button>

          {!simpleMode && (
            <>
              <button
                type="button"
                onClick={() => selectAndClose({ type: 'alltasks' })}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
                  activeView.type === 'alltasks'
                    ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <ListChecks className="w-4 h-4 shrink-0 opacity-80" />
                  <span className="truncate">Todas as Tarefas</span>
                </span>
                <span className="text-xs font-mono tabular-nums opacity-70">
                  {pendingTasksCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => selectAndClose({ type: 'due' })}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
                  activeView.type === 'due'
                    ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <CalendarClock className="w-4 h-4 shrink-0 opacity-80" />
                  <span className="truncate">Prazos</span>
                </span>
                <span className="text-xs font-mono tabular-nums opacity-70">{dueCount}</span>
              </button>

              <button
                type="button"
                onClick={() => selectAndClose({ type: 'reminders' })}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
                  activeView.type === 'reminders'
                    ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Bell className="w-4 h-4 shrink-0 opacity-80" />
                  <span className="truncate">Lembretes</span>
                </span>
                <span className="flex items-center gap-1 shrink-0">
                  {dueRemindersCount > 0 && (
                    <span
                      title={`${dueRemindersCount} lembrete(s) vencendo`}
                      className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold font-mono tabular-nums leading-none"
                    >
                      {dueRemindersCount}
                    </span>
                  )}
                  <span className="text-xs font-mono tabular-nums opacity-70">{remindersCount}</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => selectAndClose({ type: 'archived' })}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
                  activeView.type === 'archived'
                    ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Archive className="w-4 h-4 shrink-0 opacity-80" />
                  <span className="truncate">Arquivo</span>
                </span>
                <span className="text-xs font-mono tabular-nums opacity-70">{archivedCount}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => selectAndClose({ type: 'trash' })}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
              activeView.type === 'trash'
                ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <Trash2 className="w-4 h-4 shrink-0 opacity-80" />
              <span className="truncate">Lixeira</span>
            </span>
            <span className="text-xs font-mono tabular-nums opacity-70">{trashCount}</span>
          </button>
        </nav>

        {/* Pinned Mini Tabs */}
        {!simpleMode && pinnedMiniTabNotes.length > 0 && onOpenNoteById && (
          <div>
            <div className="flex items-center justify-between px-3 mb-1.5">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Fixadas
              </span>
            </div>
            <div className="space-y-0.5">
              {pinnedMiniTabNotes.map((note) => (
                <div
                  key={note.id}
                  className="group flex items-center justify-between px-3 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onOpenNoteById(note.id);
                      onCloseMobile();
                    }}
                    className="flex items-center gap-2 flex-1 min-w-0 text-left"
                  >
                    <Pin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate font-medium">
                      {note.title.trim() || 'Sem título'}
                    </span>
                  </button>
                  {onUnpinMiniTab && (
                    <button
                      type="button"
                      onClick={() => onUnpinMiniTab(note.id)}
                      title="Desafixar nota"
                      aria-label="Desafixar nota"
                      className="opacity-60 md:opacity-0 md:group-hover:opacity-100 p-1 rounded text-slate-400 hover:text-red-600 shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Saved Searches Section */}
        {!simpleMode && savedSearches.length > 0 && (
          <div>
            <div className="flex items-center justify-between px-3 mb-1.5">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Buscas salvas
              </span>
            </div>
            <div className="space-y-0.5">
              {savedSearches.map((item) => (
                <div
                  key={item.id}
                  className="group flex items-center justify-between px-3 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onApplySavedSearch(item);
                      onCloseMobile();
                    }}
                    className="flex items-center gap-2 flex-1 min-w-0 text-left"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span className="truncate font-medium">{item.label}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSavedSearch(item.id)}
                    title="Remover busca salva"
                    aria-label="Remover busca salva"
                    className="opacity-60 md:opacity-0 md:group-hover:opacity-100 p-1 rounded text-slate-400 hover:text-red-600 shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Smart Folders Section */}
        {!simpleMode && (smartFolders.length > 0 || onCreateSmartFolder) && (
          <div>
            <div className="flex items-center justify-between px-3 mb-1.5">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Pastas inteligentes
              </span>
              {onCreateSmartFolder && (
                <button
                  type="button"
                  onClick={() => setCreatingSmartFolder((v) => !v)}
                  title="Nova pasta inteligente"
                  aria-label="Criar pasta inteligente"
                  className="p-1 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {creatingSmartFolder && onCreateSmartFolder && (
              <form
                onSubmit={handleCreateSmartFolderSubmit}
                className="mx-1 mb-2 p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5"
              >
                <input
                  type="text"
                  value={smartFolderName}
                  onChange={(e) => setSmartFolderName(e.target.value)}
                  placeholder="Nome da pasta..."
                  autoFocus
                  className="w-full px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                />
                <input
                  type="text"
                  value={smartFolderQuery}
                  onChange={(e) => setSmartFolderQuery(e.target.value)}
                  placeholder="Busca (ex: #trabalho)"
                  className="w-full px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                />
                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => setCreatingSmartFolder(false)}
                    className="px-2 py-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-2.5 py-1 text-xs font-medium rounded bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    Criar
                  </button>
                </div>
              </form>
            )}
            <div className="space-y-0.5">
              {smartFolders.map((folder) => (
                <div
                  key={folder.id}
                  className="group flex items-center justify-between px-3 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onApplySmartFolder?.(folder);
                      onCloseMobile();
                    }}
                    title={`Filtrar: ${folder.query}`}
                    className="flex items-center gap-2 flex-1 min-w-0 text-left"
                  >
                    <FolderSearch className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    <span className="truncate font-medium">{folder.name}</span>
                  </button>
                  {onDeleteSmartFolder && (
                    <button
                      type="button"
                      onClick={() => onDeleteSmartFolder(folder.id)}
                      title="Remover pasta inteligente"
                      aria-label="Remover pasta inteligente"
                      className="opacity-60 md:opacity-0 md:group-hover:opacity-100 p-1 rounded text-slate-400 hover:text-red-600 shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Notebooks Section */}
        <div>
          <div className="flex items-center justify-between px-3 mb-1.5">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Cadernos
            </span>
            <button
              type="button"
              onClick={() => setCreatingNb((v) => !v)}
              title="Novo caderno"
              aria-label="Criar novo caderno"
              className="p-1 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {creatingNb && (
            <form
              onSubmit={handleCreateSubmit}
              className="mx-1 mb-2 p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
            >
              <input
                type="text"
                value={newNbName}
                onChange={(e) => setNewNbName(e.target.value)}
                placeholder="Nome do caderno..."
                autoFocus
                className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
              {sortedNotebooks.length > 0 && (
                <select
                  value={newNbParentId}
                  onChange={(e) => setNewNbParentId(e.target.value)}
                  className="w-full px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-emerald-600"
                >
                  <option value="">Caderno principal (raiz)</option>
                  {sortedNotebooks.map((p) => (
                    <option key={p.id} value={p.id}>
                      Subcaderno de: {p.name}
                    </option>
                  ))}
                </select>
              )}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  {NOTEBOOK_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setNewNbColor(color)}
                      aria-label={`Cor ${color}`}
                      className={`w-4 h-4 rounded-full transition-transform ${
                        newNbColor === color
                          ? 'scale-125 ring-2 ring-offset-1 ring-slate-400 dark:ring-offset-slate-950'
                          : ''
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingNb(false);
                      setNewNbParentId('');
                    }}
                    className="px-2 py-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-2.5 py-1 text-xs font-medium rounded bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    Criar
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="space-y-0.5">
            {hierarchicalNotebooks.map(({ nb, depth }) => {
              const count = activeNotes.filter((n) => n.notebookId === nb.id).length;
              const isSelected = activeView.type === 'notebook' && activeView.notebookId === nb.id;

              if (confirmDeleteNbId === nb.id) {
                return (
                  <div
                    key={nb.id}
                    className="mx-1 px-2.5 py-2 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs space-y-1.5"
                  >
                    <p className="text-red-800 dark:text-red-300 font-medium truncate">
                      Excluir "{nb.name}"?
                    </p>
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteNbId(null)}
                        className="px-2 py-0.5 rounded text-slate-600 dark:text-slate-300 hover:bg-white/60"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteNotebook(nb.id);
                          setConfirmDeleteNbId(null);
                        }}
                        className="px-2 py-0.5 rounded bg-red-600 text-white hover:bg-red-700"
                      >
                        Excluir
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={nb.id}
                  style={depth > 0 ? { marginLeft: `${depth * 14}px` } : undefined}
                  className={`group flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors ${
                    depth > 0 ? 'border-l border-slate-200 dark:border-slate-800 rounded-l-none' : ''
                  } ${
                    isSelected
                      ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectAndClose({ type: 'notebook', notebookId: nb.id })}
                    className="flex items-center gap-2 flex-1 min-w-0 text-left"
                  >
                    {nb.icon ? (
                      <span className="text-sm shrink-0" aria-hidden="true">
                        {nb.icon}
                      </span>
                    ) : (
                      <BookOpen className="w-4 h-4 shrink-0" style={{ color: nb.color }} />
                    )}
                    <span className="truncate">{nb.name}</span>
                    {nb.isPinned && (
                      <Pin className="w-3 h-3 shrink-0 opacity-60 text-emerald-600 dark:text-emerald-400" />
                    )}
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => exportNotebookZip(nb, notes)}
                      title="Exportar apenas este caderno (.zip)"
                      className="hidden group-hover:inline-flex p-1 rounded text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400"
                    >
                      <Download className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditNotebookModal(nb)}
                      title="Editar cor, ícone, subcaderno ou duplicar"
                      className="hidden group-hover:inline-flex p-1 rounded text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    {notebooks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteNbId(nb.id)}
                        title="Excluir caderno"
                        className="hidden group-hover:inline-flex p-1 rounded text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                    <span className="text-xs font-mono tabular-nums opacity-70 ml-1 group-hover:hidden">
                      {count}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Tags Section (Nested & Manageable) */}
        {tagTree.length > 0 && (
          <div>
            <div className="flex items-center justify-between px-3 mb-1.5">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Etiquetas
              </span>
              <div className="flex items-center gap-1">
                {selectedTags.length > 0 && onClearSelectedTags && (
                  <button
                    type="button"
                    onClick={onClearSelectedTags}
                    title="Limpar filtro de etiquetas combinadas"
                    className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300"
                  >
                    Limpar ({selectedTags.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenTagManager}
                  title="Renomear ou limpar etiquetas em massa"
                  className="p-1 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 px-1.5">
              {tagTree.map(([tag, count]) => {
                const isSelected =
                  (activeView.type === 'tag' && activeView.tag === tag) ||
                  selectedTags.includes(tag);
                const isNested = tag.includes('/');
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={(e) => {
                      if (onToggleMultiTag && (e.ctrlKey || e.metaKey || e.shiftKey)) {
                        onToggleMultiTag(tag);
                        return;
                      }
                      selectAndClose({ type: 'tag', tag });
                    }}
                    title={
                      onToggleMultiTag
                        ? 'Clique para filtrar · Ctrl+clique para combinar etiquetas'
                        : `Filtrar por #${tag}`
                    }
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-xs transition-colors max-w-full ${
                      isNested ? 'ml-2' : ''
                    } ${
                      isSelected
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-semibold dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300'
                        : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 hover:border-slate-300 dark:text-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <Hash className="w-3 h-3 shrink-0 opacity-60" />
                    <span className="truncate max-w-[125px]">{tag}</span>
                    <span className="text-[11px] font-mono tabular-nums opacity-60">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Workspace Tools, Account & Desktop */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
        {simpleMode ? (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                onOpenAppearanceModal();
                onCloseMobile();
              }}
              className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 text-xs font-medium hover:border-emerald-500"
            >
              <Palette className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Aparência</span>
            </button>
            <button
              type="button"
              onClick={onToggleSimpleMode}
              className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-emerald-500/50 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-semibold"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Modo Completo</span>
            </button>
          </div>
        ) : (
          <div>
            <button
              type="button"
              aria-expanded={showMoreTools}
              onClick={() => setShowMoreTools((v) => !v)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:border-emerald-500"
            >
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                Mais ferramentas
              </span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showMoreTools ? 'rotate-180' : ''}`} />
            </button>
            {showMoreTools && (
              <div className="grid grid-cols-2 gap-1.5 mt-1.5 max-h-60 overflow-y-auto pr-0.5">
                {[
                  { label: 'Rascunho', icon: NotebookPen, run: onOpenScratchpad },
                  { label: 'Flashcards', icon: Layers, run: onOpenFlashcards },
                  { label: 'Grafo', icon: Network, run: onOpenKnowledgeGraph },
                  { label: 'Estatísticas', icon: BarChart3, run: () => onOpenInsightsModal('stats') },
                  { label: 'Calendário', icon: CalendarDays, run: () => onOpenInsightsModal('calendar') },
                  { label: 'Aparência', icon: Palette, run: onOpenAppearanceModal },
                  ...(onOpenThemePicker
                    ? [{ label: 'Temas', icon: Palette, run: onOpenThemePicker, title: activeColorThemeName ? `Tema ativo: ${activeColorThemeName}` : 'Escolher paleta de tema' }]
                    : []),
                  ...(onOpenMediaGallery
                    ? [{ label: 'Mídia', icon: Images, run: onOpenMediaGallery }]
                    : []),
                  ...(onOpenRemindersHub
                    ? [{ label: 'Lembretes Hub', icon: Bell, run: onOpenRemindersHub, badge: dueRemindersCount }]
                    : []),
                  ...(onStartTriage
                    ? [{ label: 'Triagem', icon: ListChecks, run: onStartTriage }]
                    : []),
                  ...(onOpenAuditModal
                    ? [{ label: 'Auditoria', icon: ShieldCheck, run: onOpenAuditModal }]
                    : []),
                  ...(onOpenDuplicatesModal
                    ? [{ label: 'Duplicadas', icon: Copy, run: onOpenDuplicatesModal }]
                    : []),
                  ...(onOpenTimelineModal
                    ? [{ label: 'Linha tempo', icon: History, run: onOpenTimelineModal }]
                    : []),
                  ...(onOpenSnippetsShortcuts
                    ? [{ label: 'Snippets', icon: Command, run: onOpenSnippetsShortcuts }]
                    : []),
                  ...(onOpenRandomOldNote
                    ? [{ label: 'Nota antiga', icon: Shuffle, run: onOpenRandomOldNote }]
                    : []),
                  ...(onTogglePresenterPrivacy
                    ? [{ label: presenterPrivacyMode ? 'Mostrar tela' : 'Privacidade', icon: presenterPrivacyMode ? Eye : EyeOff, run: onTogglePresenterPrivacy, active: presenterPrivacyMode }]
                    : []),
                  { label: 'Novidades', icon: Sparkles, run: onOpenWhatsNewModal },
                ].map(({ label, icon: Icon, run, title, badge, active }) => (
                  <button
                    key={label}
                    type="button"
                    title={title}
                    onClick={() => {
                      run();
                      onCloseMobile();
                    }}
                    className={`flex items-center justify-between gap-1 px-2 py-2 rounded-lg border text-xs font-medium ${
                      active
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <Icon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate">{label}</span>
                    </span>
                    {badge && badge > 0 ? (
                      <span className="px-1 py-0.5 rounded bg-amber-500 text-white text-[9px] font-bold leading-none shrink-0">
                        {badge}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {authReady && (
          user ? (
            <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                {user.photoURL && !avatarLoadError ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Foto do perfil'}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarLoadError(true)}
                    className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <Cloud className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {user.displayName || 'Conta Google'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {user.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                title="Sair da conta Google"
                aria-label="Sair da conta"
                className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignInGoogle}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              <span>Conectar Google para sincronizar</span>
            </button>
          )
        )}

        {onOpenPonte && (
          <button
            type="button"
            onClick={() => {
              onOpenPonte();
              onCloseMobile();
            }}
            title="Ponte entre cadernos: editou num, muda nos outros"
            className="w-full flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-emerald-600 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <span aria-hidden="true">🌉</span>
            <span className="truncate">Ponte entre cadernos</span>
          </button>
        )}

        <PWAInstallButton compact />

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              onOpenDesktopModal('import');
              onCloseMobile();
            }}
            className="flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-emerald-600 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <FileUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="truncate">Importar</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenDesktopModal('android');
              onCloseMobile();
            }}
            title={backupOverdue ? 'Backup em atraso — toque para fazer backup' : 'Apps e Backup'}
            className={`relative flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg border bg-white dark:bg-slate-950 hover:border-emerald-600 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap ${
              backupOverdue
                ? 'border-amber-400 dark:border-amber-600'
                : 'border-slate-200 dark:border-slate-700'
            }`}
          >
            <MonitorDown className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="truncate">Apps & Backup</span>
            {backupOverdue && (
              <span
                aria-label="Backup em atraso"
                className="w-2 h-2 rounded-full bg-amber-500 shrink-0"
              />
            )}
          </button>
        </div>
        <div className="pt-0.5 text-center text-[10px] text-slate-500 dark:text-slate-400">
          NotaViva {APP_VERSION}
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden md:flex h-full print:hidden">{sidebarContent}</div>
      {isOpenMobile && (
        <div className="fixed inset-0 z-40 flex md:hidden print:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
