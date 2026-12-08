import {
  BookOpen,
  CalendarClock,
  Check,
  CheckSquare,
  ChevronDown,
  Cloud,
  Download,
  FileText,
  FileUp,
  Hash,
  Keyboard,
  Lock,
  LogIn,
  LogOut,
  MonitorDown,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import React, { useRef, useState } from 'react';
import type { ActiveView, Note, Notebook } from '../types';
import { exportNotebookZip, hasPrivacyPin } from '../utils/noteExtras';
import { NOTE_TEMPLATES, type NoteTemplateId } from '../utils/noteTemplates';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  notebooks: Notebook[];
  notes: Note[];
  activeView: ActiveView;
  user: User | null;
  authReady: boolean;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  onSelectView: (view: ActiveView) => void;
  onCreateNote: (templateId?: NoteTemplateId) => void;
  onImportTextFiles: (files: FileList) => void;
  onCreateNotebook: (name: string, color: string) => void;
  onRenameNotebook: (id: string, name: string) => void;
  onDeleteNotebook: (id: string) => void;
  onOpenDesktopModal: () => void;
  onOpenShortcutsModal: () => void;
  onLockOrConfigPin: () => void;
  onSyncNow: () => void;
  isSyncing: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

const NOTEBOOK_COLORS = ['#16a34a', '#0284c7', '#d97706', '#dc2626', '#7c3aed', '#475569'];

export const Sidebar: React.FC<SidebarProps> = ({
  notebooks,
  notes,
  activeView,
  user,
  authReady,
  onSignInGoogle,
  onSignOut,
  onSelectView,
  onCreateNote,
  onImportTextFiles,
  onCreateNotebook,
  onRenameNotebook,
  onDeleteNotebook,
  onOpenDesktopModal,
  onOpenShortcutsModal,
  onLockOrConfigPin,
  onSyncNow,
  isSyncing,
  isDark,
  onToggleTheme,
  isOpenMobile,
  onCloseMobile,
}) => {
  const [creatingNb, setCreatingNb] = useState(false);
  const [newNbName, setNewNbName] = useState('');
  const [newNbColor, setNewNbColor] = useState(NOTEBOOK_COLORS[0]);
  const [editingNbId, setEditingNbId] = useState<string | null>(null);
  const [editingNbName, setEditingNbName] = useState('');
  const [confirmDeleteNbId, setConfirmDeleteNbId] = useState<string | null>(null);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [showTemplatesMenu, setShowTemplatesMenu] = useState(false);
  const textImportInputRef = useRef<HTMLInputElement>(null);

  const activeNotes = notes.filter((n) => !n.isTrashed);
  const allCount = activeNotes.length;
  const favCount = activeNotes.filter((n) => n.isFavorite).length;
  const tasksCount = activeNotes.filter((n) => n.hasChecklist).length;
  const dueCount = activeNotes.filter((n) => Boolean(n.dueDate)).length;
  const trashCount = notes.filter((n) => n.isTrashed).length;

  const tagCounts = activeNotes.reduce<Record<string, number>>((acc, note) => {
    for (const tag of note.tags) {
      acc[tag] = (acc[tag] || 0) + 1;
    }
    return acc;
  }, {});
  const sortedTags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]);

  function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newNbName.trim();
    if (!trimmed) return;
    onCreateNotebook(trimmed, newNbColor);
    setNewNbName('');
    setNewNbColor(NOTEBOOK_COLORS[0]);
    setCreatingNb(false);
  }

  function handleRenameSubmit(e: React.FormEvent, id: string) {
    e.preventDefault();
    const trimmed = editingNbName.trim();
    if (trimmed) {
      onRenameNotebook(id, trimmed);
    }
    setEditingNbId(null);
  }

  function selectAndClose(view: ActiveView) {
    onSelectView(view);
    onCloseMobile();
  }

  const sidebarContent = (
    <aside className="flex flex-col h-full w-64 shrink-0 bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 select-none">
      {/* Top Brand & Utility Row */}
      <div className="flex items-center justify-between px-4 h-14 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          NotaViva
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onLockOrConfigPin}
            title={hasPrivacyPin() ? 'Trancar tela agora (PIN ativo)' : 'Configurar PIN de privacidade'}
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

        {showTemplatesMenu && (
          <div className="absolute left-3 right-3 mt-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg py-1 z-30">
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
            <div className="border-t border-slate-100 dark:border-slate-800 mt-1 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowTemplatesMenu(false);
                  textImportInputRef.current?.click();
                }}
                className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
              >
                <FileUp className="w-3.5 h-3.5 shrink-0" />
                <span>Importar .txt / .md...</span>
              </button>
            </div>
          </div>
        )}
        <input
          ref={textImportInputRef}
          type="file"
          multiple
          accept=".txt,.md,text/plain,text/markdown"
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
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  {NOTEBOOK_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setNewNbColor(color)}
                      aria-label={`Cor ${color}`}
                      className={`w-4 h-4 rounded-full transition-transform ${
                        newNbColor === color ? 'scale-125 ring-2 ring-offset-1 ring-slate-400 dark:ring-offset-slate-950' : ''
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCreatingNb(false)}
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
            {notebooks.map((nb) => {
              const count = activeNotes.filter((n) => n.notebookId === nb.id).length;
              const isSelected = activeView.type === 'notebook' && activeView.notebookId === nb.id;

              if (editingNbId === nb.id) {
                return (
                  <form
                    key={nb.id}
                    onSubmit={(e) => handleRenameSubmit(e, nb.id)}
                    className="flex items-center gap-1 px-2 py-1"
                  >
                    <input
                      type="text"
                      value={editingNbName}
                      onChange={(e) => setEditingNbName(e.target.value)}
                      autoFocus
                      onBlur={() => setEditingNbId(null)}
                      className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-emerald-600 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                    <button
                      type="submit"
                      onMouseDown={(e) => e.preventDefault()}
                      className="p-1 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950 rounded"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </form>
                );
              }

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
                  className={`group flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors ${
                    isSelected
                      ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectAndClose({ type: 'notebook', notebookId: nb.id })}
                    className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                  >
                    <BookOpen className="w-4 h-4 shrink-0" style={{ color: nb.color }} />
                    <span className="truncate">{nb.name}</span>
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
                      onClick={() => {
                        setEditingNbId(nb.id);
                        setEditingNbName(nb.name);
                      }}
                      title="Renomear caderno"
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

        {/* Tags Section (Compact Grid) */}
        {sortedTags.length > 0 && (
          <div>
            <div className="px-3 mb-1.5">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Etiquetas
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 px-1.5">
              {sortedTags.map(([tag, count]) => {
                const isSelected = activeView.type === 'tag' && activeView.tag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => selectAndClose({ type: 'tag', tag })}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-xs transition-colors max-w-full ${
                      isSelected
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-semibold dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300'
                        : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 hover:border-slate-300 dark:text-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <Hash className="w-3 h-3 shrink-0 opacity-60" />
                    <span className="truncate max-w-[115px]">{tag}</span>
                    <span className="text-[11px] font-mono tabular-nums opacity-60">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Account (Firestore) + Desktop & Backup Trigger */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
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
              <span>Entrar com Google (Nuvem)</span>
            </button>
          )
        )}

        <PWAInstallButton compact />

        <button
          type="button"
          onClick={() => {
            onOpenDesktopModal();
            onCloseMobile();
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-emerald-600 dark:hover:border-emerald-500 text-slate-800 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap"
        >
          <MonitorDown className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="truncate">Android (APK), Desktop & Backup</span>
        </button>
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
