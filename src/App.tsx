import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DesktopAndSyncModal } from './components/DesktopAndSyncModal';
import { NoteListPane } from './components/NoteListPane';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  PinConfigModal,
  PinLockScreen,
  ShortcutsModal,
} from './components/PrivacyAndShortcutsModals';
import { RichEditor } from './components/RichEditor';
import { Sidebar } from './components/Sidebar';
import { auth, googleProvider } from './firebase';
import {
  batchUpdateFirestoreNotes,
  createFirestoreNote,
  createFirestoreNotebook,
  deleteFirestoreNoteForever,
  deleteFirestoreNotebook,
  emptyTrashFirestoreNotes,
  migrateLocalVaultToFirestore,
  reorderFirestoreNotes,
  subscribeToUserVault,
  updateFirestoreNote,
  updateFirestoreNotebook,
} from './services/firestoreVault';
import type { ActiveView, Note, Notebook, SortOption, VaultData } from './types';
import {
  type EmailBackupSchedule,
  getLocalDateKey,
  isEmailBackupDue,
  loadEmailBackupSchedule,
  saveEmailBackupSchedule,
  sendFullBackupByEmail,
} from './utils/emailExport';
import { hasPrivacyPin } from './utils/noteExtras';
import {
  createDefaultLocalVault,
  htmlToPlainText,
  importedTextToHtml,
  loadLocalVault,
  loadSyncServerUrl,
  sanitizeHtml,
  saveLocalVault,
  saveSyncServerUrl,
} from './utils/noteHelpers';
import { getNoteTemplate, type NoteTemplateId } from './utils/noteTemplates';

const THEME_KEY = 'notaviva_theme_v1';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [vault, setVault] = useState<VaultData>(() => {
    return (
      loadLocalVault() || {
        notebooks: [],
        notes: [],
        lastSyncedAt: new Date().toISOString(),
      }
    );
  });
  const [isLoading, setIsLoading] = useState<boolean>(() => !loadLocalVault());
  const [activeView, setActiveView] = useState<ActiveView>({ type: 'all' });
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('manual');
  const [isEditing, setIsEditing] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'offline'>('saved');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isDesktopModalOpen, setIsDesktopModalOpen] = useState(false);
  const [desktopModalTab, setDesktopModalTab] = useState<'android' | 'desktop' | 'selfhost' | 'backup'>('android');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [mobileShowEditor, setMobileShowEditor] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isPinLocked, setIsPinLocked] = useState<boolean>(() => hasPrivacyPin());
  const [isPinConfigOpen, setIsPinConfigOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [undoTrashToast, setUndoTrashToast] = useState<{
    items: Array<{ id: string; wasFavorite: boolean; wasPinned: boolean }>;
  } | null>(null);
  const [syncServerUrl, setSyncServerUrl] = useState<string>(() => loadSyncServerUrl());
  const [emailSchedule, setEmailSchedule] = useState<EmailBackupSchedule>(() =>
    loadEmailBackupSchedule('')
  );
  const [isSendingEmailBackup, setIsSendingEmailBackup] = useState(false);
  const [cloudBannerError, setCloudBannerError] = useState<string | null>(null);
  const [offerLocalMigration, setOfferLocalMigration] = useState(false);
  const [isMigrating, setIsMigrating] = useState(false);
  const [fatalFirestoreError, setFatalFirestoreError] = useState<Error | null>(null);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light') return false;
      return true;
    } catch {
      return true;
    }
  });

  const searchInputRef = useRef<HTMLInputElement>(null);
  const pendingSaveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const lastSavedHashRef = useRef<Map<string, string>>(new Map());

  if (fatalFirestoreError) {
    throw fatalFirestoreError;
  }

  // Apply dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage failures
    }
  }, [isDark]);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser?.email) {
        setEmailSchedule((prev) => {
          if (prev.recipientEmail) return prev;
          const updated = { ...prev, recipientEmail: firebaseUser.email || '' };
          saveEmailBackupSchedule(updated);
          return updated;
        });
      }
      if (!firebaseUser) {
        setOfferLocalMigration(false);
      }
    });
    return unsubscribe;
  }, []);

  // Helper to resolve API base URL when running in local/self-hosted Node mode
  const getApiBase = useCallback(() => {
    return syncServerUrl ? syncServerUrl.replace(/\/+$/, '') : '';
  }, [syncServerUrl]);

  // Sync with local Node server (when signed out) or fallback to localStorage
  const syncWithLocalOrSelfHostedServer = useCallback(
    async (localOverride?: VaultData) => {
      if (user) return;
      setIsSyncing(true);
      try {
        const base = getApiBase();
        const currentLocal = localOverride ?? loadLocalVault();

        let data: VaultData;
        if (currentLocal && (currentLocal.notes.length > 0 || currentLocal.notebooks.length > 0)) {
          const res = await fetch(`${base}/api/sync`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(currentLocal),
          });
          if (!res.ok) throw new Error('Sync endpoint unavailable');
          data = (await res.json()) as VaultData;
        } else {
          const res = await fetch(`${base}/api/vault`);
          if (!res.ok) throw new Error('Vault endpoint unavailable');
          data = (await res.json()) as VaultData;
        }

        setVault(data);
        saveLocalVault(data);
        setSaveState('saved');
        setSelectedNoteId((prev) => {
          if (prev && data.notes.some((n) => n.id === prev)) return prev;
          return data.notes.find((n) => !n.isTrashed)?.id ?? null;
        });
      } catch {
        // Static hosting (e.g. Netlify before login) uses localStorage seamlessly
        const local = localOverride ?? loadLocalVault() ?? createDefaultLocalVault();
        setVault(local);
        saveLocalVault(local);
        setSaveState('offline');
        setSelectedNoteId((prev) => {
          if (prev && local.notes.some((n) => n.id === prev)) return prev;
          return local.notes.find((n) => !n.isTrashed)?.id ?? null;
        });
      } finally {
        setIsSyncing(false);
        setIsLoading(false);
      }
    },
    [getApiBase, user]
  );

  // Mode 1: Signed in -> Live Firestore subscription (bounded queries, auth-gated)
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      syncWithLocalOrSelfHostedServer();
      return;
    }

    setIsLoading(true);
    setCloudBannerError(null);

    const unsubscribe = subscribeToUserVault(
      user.uid,
      (cloudNotebooks, cloudNotes) => {
        const now = new Date().toISOString();
        const nextVault: VaultData = {
          notebooks: cloudNotebooks,
          notes: cloudNotes,
          lastSyncedAt: now,
        };
        setVault(nextVault);
        setSaveState('saved');
        setIsLoading(false);

        const localCached = loadLocalVault();
        if (
          cloudNotebooks.length === 0 &&
          cloudNotes.length === 0 &&
          localCached &&
          localCached.notes.length > 0
        ) {
          setOfferLocalMigration(true);
        } else {
          setOfferLocalMigration(false);
        }

        setSelectedNoteId((prev) => {
          if (prev && cloudNotes.some((n) => n.id === prev)) return prev;
          return cloudNotes.find((n) => !n.isTrashed)?.id ?? null;
        });
      },
      (err) => {
        setIsLoading(false);
        setFatalFirestoreError(err);
      }
    );

    return unsubscribe;
  }, [authReady, user, syncWithLocalOrSelfHostedServer]);

  // Global Ctrl+K / Cmd+K search shortcut & Ctrl+S / Cmd+S immediate save
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsFocusMode(false);
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auto-dismiss Undo Trash toast after 7 seconds
  useEffect(() => {
    if (!undoTrashToast) return;
    const timer = setTimeout(() => setUndoTrashToast(null), 7000);
    return () => clearTimeout(timer);
  }, [undoTrashToast]);

  const filteredNotes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = vault.notes.filter((note) => {
      if (activeView.type === 'trash') {
        if (!note.isTrashed) return false;
      } else {
        if (note.isTrashed) return false;
        if (activeView.type === 'favorites' && !note.isFavorite) return false;
        if (activeView.type === 'tasks' && !note.hasChecklist) return false;
        if (activeView.type === 'due' && !note.dueDate) return false;
        if (activeView.type === 'notebook' && note.notebookId !== activeView.notebookId) return false;
        if (activeView.type === 'tag' && !note.tags.includes(activeView.tag)) return false;
      }

      if (!query) return true;
      const inTitle = note.title.toLowerCase().includes(query);
      const inText = note.contentText.toLowerCase().includes(query);
      const inTags = note.tags.some(
        (t) => `#${t.toLowerCase()}`.includes(query) || t.toLowerCase().includes(query)
      );
      return inTitle || inText || inTags;
    });

    return [...list].sort((a, b) => {
      if (activeView.type === 'due') {
        const dueCmp = (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
        if (dueCmp !== 0) return dueCmp;
      }
      if (activeView.type !== 'trash') {
        const aPin = Boolean(a.isPinned);
        const bPin = Boolean(b.isPinned);
        if (aPin !== bPin) return aPin ? -1 : 1;
      }
      if (sortBy === 'manual') {
        const aOrder = typeof a.orderIndex === 'number' ? a.orderIndex : Number.MAX_SAFE_INTEGER;
        const bOrder = typeof b.orderIndex === 'number' ? b.orderIndex : Number.MAX_SAFE_INTEGER;
        if (aOrder !== bOrder) return aOrder - bOrder;
        return b.updatedAt.localeCompare(a.updatedAt);
      }
      if (sortBy === 'updated_desc') return b.updatedAt.localeCompare(a.updatedAt);
      if (sortBy === 'updated_asc') return a.updatedAt.localeCompare(b.updatedAt);
      return a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' });
    });
  }, [vault.notes, activeView, searchQuery, sortBy]);

  useEffect(() => {
    if (filteredNotes.length === 0) return;
    if (!selectedNoteId || !filteredNotes.some((n) => n.id === selectedNoteId)) {
      setSelectedNoteId(filteredNotes[0].id);
    }
  }, [filteredNotes, selectedNoteId]);

  const selectedNote = useMemo(
    () => vault.notes.find((n) => n.id === selectedNoteId) ?? null,
    [vault.notes, selectedNoteId]
  );

  async function handleSignInGoogle() {
    setCloudBannerError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Falha no login Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setCloudBannerError(
          'Não foi possível entrar com Google. Verifique se os popups estão permitidos e se o domínio está autorizado no Firebase.'
        );
      }
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    const local = loadLocalVault() || createDefaultLocalVault();
    setVault(local);
    setSelectedNoteId(local.notes[0]?.id ?? null);
    setIsEditing(false);
    setSaveState('offline');
  }

  async function handleMigrateLocalToCloud() {
    if (!user) return;
    const local = loadLocalVault();
    if (!local) return;
    setIsMigrating(true);
    try {
      await migrateLocalVaultToFirestore(user.uid, local);
      setOfferLocalMigration(false);
    } catch (err) {
      setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setIsMigrating(false);
    }
  }

  const persistNoteRemote = useCallback(
    async (noteToSave: Note) => {
      const hash = JSON.stringify({
        notebookId: noteToSave.notebookId,
        title: noteToSave.title,
        contentHtml: noteToSave.contentHtml,
        tags: noteToSave.tags,
        isFavorite: noteToSave.isFavorite,
        isPinned: Boolean(noteToSave.isPinned),
        isTrashed: noteToSave.isTrashed,
        dueDate: noteToSave.dueDate ?? null,
      });
      if (lastSavedHashRef.current.get(noteToSave.id) === hash) {
        setSaveState('saved');
        return;
      }

      if (user) {
        try {
          await updateFirestoreNote(user.uid, noteToSave);
          lastSavedHashRef.current.set(noteToSave.id, hash);
          setSaveState('saved');
        } catch (err) {
          setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      try {
        const res = await fetch(`${getApiBase()}/api/notes/${encodeURIComponent(noteToSave.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(noteToSave),
        });
        if (!res.ok) throw new Error('Save failed');
        lastSavedHashRef.current.set(noteToSave.id, hash);
        setSaveState('saved');
      } catch {
        setSaveState('offline');
      }
    },
    [getApiBase, user]
  );

  function handleUpdateNote(id: string, patch: Partial<Note>) {
    const now = new Date().toISOString();
    let updatedNoteRef: Note | null = null;

    setVault((prev) => {
      const nextNotes = prev.notes.map((n) => {
        if (n.id !== id) return n;
        const merged: Note = {
          ...n,
          ...patch,
          contentHtml:
            patch.contentHtml !== undefined ? sanitizeHtml(patch.contentHtml) : n.contentHtml,
          updatedAt: now,
        };
        updatedNoteRef = merged;
        return merged;
      });
      const nextVault: VaultData = { ...prev, notes: nextNotes, lastSyncedAt: now };
      if (!user) {
        saveLocalVault(nextVault);
      }
      return nextVault;
    });

    setSaveState('saving');
    const prevTimer = pendingSaveTimersRef.current.get(id);
    if (prevTimer) clearTimeout(prevTimer);

    const delayMs = user ? 1100 : 450;
    const timer = setTimeout(() => {
      if (updatedNoteRef) {
        persistNoteRemote(updatedNoteRef);
      }
      pendingSaveTimersRef.current.delete(id);
    }, delayMs);
    pendingSaveTimersRef.current.set(id, timer);
  }

  async function handleCreateNote(templateId: NoteTemplateId = 'blank') {
    const now = new Date().toISOString();
    const tpl = getNoteTemplate(templateId);
    const cleanHtml = sanitizeHtml(tpl.contentHtml);
    const plainText = htmlToPlainText(cleanHtml);
    let targetNotebookId =
      activeView.type === 'notebook' ? activeView.notebookId : vault.notebooks[0]?.id;

    if (!targetNotebookId) {
      const fallbackNb: Notebook = {
        id: `nb-${crypto.randomUUID().slice(0, 8)}`,
        name: 'Pessoal',
        color: '#16a34a',
        createdAt: now,
        updatedAt: now,
      };
      targetNotebookId = fallbackNb.id;

      if (user) {
        try {
          await createFirestoreNotebook(user.uid, fallbackNb);
        } catch (err) {
          setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
          return;
        }
      } else {
        setVault((prev) => {
          const next = { ...prev, notebooks: [fallbackNb, ...prev.notebooks] };
          saveLocalVault(next);
          return next;
        });
      }
    }

    const orderValues = vault.notes
      .map((n) => n.orderIndex)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const minOrder = orderValues.length > 0 ? Math.min(...orderValues) : 10;

    const mergedTags =
      activeView.type === 'tag'
        ? Array.from(new Set([...tpl.tags, activeView.tag]))
        : [...tpl.tags];

    const newNote: Note = {
      id: `note-${crypto.randomUUID()}`,
      notebookId: targetNotebookId,
      title: tpl.defaultTitle,
      contentHtml: cleanHtml,
      contentText: plainText,
      tags: mergedTags,
      isFavorite: activeView.type === 'favorites',
      isTrashed: false,
      hasChecklist: tpl.hasChecklist,
      orderIndex: minOrder - 10,
      createdAt: now,
      updatedAt: now,
    };

    if (activeView.type === 'trash') {
      setActiveView({ type: 'all' });
    }

    setSelectedNoteId(newNote.id);
    setIsEditing(true);
    setMobileShowEditor(true);
    setSaveState('saving');

    if (user) {
      try {
        await createFirestoreNote(user.uid, newNote);
        setSaveState('saved');
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    setVault((prev) => {
      const nextVault: VaultData = {
        ...prev,
        notes: [newNote, ...prev.notes],
        lastSyncedAt: now,
      };
      saveLocalVault(nextVault);
      return nextVault;
    });

    try {
      const res = await fetch(`${getApiBase()}/api/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newNote),
      });
      if (!res.ok) throw new Error('Create note failed');
      setSaveState('saved');
    } catch {
      setSaveState('offline');
    }
  }

  async function handleCreateNotebook(name: string, color: string) {
    const now = new Date().toISOString();
    const newNb: Notebook = {
      id: `nb-${crypto.randomUUID().slice(0, 8)}`,
      name,
      color,
      createdAt: now,
      updatedAt: now,
    };

    setActiveView({ type: 'notebook', notebookId: newNb.id });

    if (user) {
      try {
        await createFirestoreNotebook(user.uid, newNb);
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    setVault((prev) => {
      const nextVault: VaultData = {
        ...prev,
        notebooks: [...prev.notebooks, newNb],
        lastSyncedAt: now,
      };
      saveLocalVault(nextVault);
      return nextVault;
    });

    try {
      await fetch(`${getApiBase()}/api/notebooks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newNb),
      });
    } catch {
      setSaveState('offline');
    }
  }

  async function handleRenameNotebook(id: string, name: string) {
    const now = new Date().toISOString();
    const existingNb = vault.notebooks.find((nb) => nb.id === id);

    if (user) {
      try {
        await updateFirestoreNotebook(user.uid, id, name, existingNb?.color || '#16a34a');
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    setVault((prev) => {
      const nextVault: VaultData = {
        ...prev,
        notebooks: prev.notebooks.map((nb) =>
          nb.id === id ? { ...nb, name, updatedAt: now } : nb
        ),
        lastSyncedAt: now,
      };
      saveLocalVault(nextVault);
      return nextVault;
    });

    try {
      await fetch(`${getApiBase()}/api/notebooks/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
    } catch {
      setSaveState('offline');
    }
  }

  async function handleDeleteNotebook(id: string) {
    if (vault.notebooks.length <= 1) return;
    const now = new Date().toISOString();
    const remaining = vault.notebooks.filter((nb) => nb.id !== id);
    const fallbackId = remaining[0].id;
    const affectedNotes = vault.notes.filter((n) => n.notebookId === id);

    if (activeView.type === 'notebook' && activeView.notebookId === id) {
      setActiveView({ type: 'all' });
    }

    if (user) {
      try {
        await deleteFirestoreNotebook(user.uid, id, affectedNotes, fallbackId);
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    setVault((prev) => {
      const nextVault: VaultData = {
        ...prev,
        notebooks: remaining,
        notes: prev.notes.map((n) =>
          n.notebookId === id ? { ...n, notebookId: fallbackId, updatedAt: now } : n
        ),
        lastSyncedAt: now,
      };
      saveLocalVault(nextVault);
      return nextVault;
    });

    try {
      await fetch(`${getApiBase()}/api/notebooks/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
    } catch {
      setSaveState('offline');
    }
  }

  async function applyBatchPatch(
    ids: string[],
    patch: Partial<Pick<Note, 'notebookId' | 'isFavorite' | 'isPinned' | 'isTrashed'>>
  ) {
    if (ids.length === 0) return;
    const now = new Date().toISOString();
    const idSet = new Set(ids);
    const updatedForRemote: Note[] = [];

    setVault((prev) => {
      const nextNotes = prev.notes.map((n) => {
        if (!idSet.has(n.id)) return n;
        const next: Note = { ...n, ...patch, updatedAt: now };
        updatedForRemote.push(next);
        return next;
      });
      const nextVault: VaultData = { ...prev, notes: nextNotes, lastSyncedAt: now };
      if (!user) {
        saveLocalVault(nextVault);
      }
      return nextVault;
    });

    setSaveState('saving');

    if (user) {
      try {
        await batchUpdateFirestoreNotes(user.uid, ids, patch);
        setSaveState('saved');
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    try {
      await Promise.all(
        updatedForRemote.map((n) =>
          fetch(`${getApiBase()}/api/notes/${encodeURIComponent(n.id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(n),
          })
        )
      );
      setSaveState('saved');
    } catch {
      setSaveState('offline');
    }
  }

  function handleMoveToTrash(id: string) {
    const existing = vault.notes.find((n) => n.id === id);
    handleUpdateNote(id, { isTrashed: true, isFavorite: false, isPinned: false });
    setUndoTrashToast({
      items: [
        {
          id,
          wasFavorite: Boolean(existing?.isFavorite),
          wasPinned: Boolean(existing?.isPinned),
        },
      ],
    });
    setIsEditing(false);
    setMobileShowEditor(false);
  }

  function handleRestoreFromTrash(id: string) {
    handleUpdateNote(id, { isTrashed: false });
  }

  async function handleUndoTrash() {
    if (!undoTrashToast) return;
    const items = undoTrashToast.items;
    setUndoTrashToast(null);
    if (items.length === 1) {
      const [item] = items;
      handleUpdateNote(item.id, {
        isTrashed: false,
        isFavorite: item.wasFavorite,
        isPinned: item.wasPinned,
      });
      setSelectedNoteId(item.id);
      return;
    }
    const ids = items.map((it) => it.id);
    await applyBatchPatch(ids, { isTrashed: false });
    const favIds = items.filter((it) => it.wasFavorite).map((it) => it.id);
    if (favIds.length > 0) await applyBatchPatch(favIds, { isFavorite: true });
    const pinIds = items.filter((it) => it.wasPinned).map((it) => it.id);
    if (pinIds.length > 0) await applyBatchPatch(pinIds, { isPinned: true });
  }

  async function handleRestoreAllTrash() {
    const trashedIds = vault.notes.filter((n) => n.isTrashed).map((n) => n.id);
    if (trashedIds.length === 0) return;
    await applyBatchPatch(trashedIds, { isTrashed: false });
  }

  async function handleBatchMoveNotebook(ids: string[], notebookId: string) {
    await applyBatchPatch(ids, { notebookId });
  }

  async function handleBatchFavorite(ids: string[]) {
    await applyBatchPatch(ids, { isFavorite: true });
  }

  async function handleBatchTrash(ids: string[]) {
    const items = ids.map((id) => {
      const found = vault.notes.find((n) => n.id === id);
      return {
        id,
        wasFavorite: Boolean(found?.isFavorite),
        wasPinned: Boolean(found?.isPinned),
      };
    });
    if (selectedNoteId && ids.includes(selectedNoteId)) {
      setIsEditing(false);
      setMobileShowEditor(false);
    }
    await applyBatchPatch(ids, { isTrashed: true, isFavorite: false, isPinned: false });
    setUndoTrashToast({ items });
  }

  async function handleBatchRestore(ids: string[]) {
    await applyBatchPatch(ids, { isTrashed: false });
  }

  async function handleDeleteForever(id: string) {
    const now = new Date().toISOString();
    setSelectedNoteId(null);
    setIsEditing(false);
    setMobileShowEditor(false);

    if (user) {
      try {
        await deleteFirestoreNoteForever(user.uid, id);
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    setVault((prev) => {
      const nextVault: VaultData = {
        ...prev,
        notes: prev.notes.filter((n) => n.id !== id),
        lastSyncedAt: now,
      };
      saveLocalVault(nextVault);
      return nextVault;
    });

    try {
      await fetch(`${getApiBase()}/api/notes/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
    } catch {
      setSaveState('offline');
    }
  }

  async function handleEmptyTrash() {
    const trashedIds = vault.notes.filter((n) => n.isTrashed).map((n) => n.id);
    if (trashedIds.length === 0) return;
    const now = new Date().toISOString();

    if (selectedNoteId && trashedIds.includes(selectedNoteId)) {
      setSelectedNoteId(null);
      setIsEditing(false);
      setMobileShowEditor(false);
    }

    if (user) {
      try {
        await emptyTrashFirestoreNotes(user.uid, trashedIds);
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    const trashedSet = new Set(trashedIds);
    setVault((prev) => {
      const nextVault: VaultData = {
        ...prev,
        notes: prev.notes.filter((n) => !trashedSet.has(n.id)),
        lastSyncedAt: now,
      };
      saveLocalVault(nextVault);
      return nextVault;
    });

    try {
      await Promise.all(
        trashedIds.map((id) =>
          fetch(`${getApiBase()}/api/notes/${encodeURIComponent(id)}`, { method: 'DELETE' })
        )
      );
    } catch {
      setSaveState('offline');
    }
  }

  async function handleDuplicateNote(sourceId: string) {
    const source = vault.notes.find((n) => n.id === sourceId);
    if (!source) return;
    const now = new Date().toISOString();
    const orderValues = vault.notes
      .map((n) => n.orderIndex)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const minOrder = orderValues.length > 0 ? Math.min(...orderValues) : 10;

    const duplicated: Note = {
      id: `note-${crypto.randomUUID()}`,
      notebookId: source.notebookId,
      title: `${source.title.trim() || 'Nota sem título'} (cópia)`,
      contentHtml: source.contentHtml,
      contentText: source.contentText,
      tags: [...source.tags],
      isFavorite: false,
      isPinned: false,
      isTrashed: false,
      hasChecklist: source.hasChecklist,
      orderIndex: minOrder - 10,
      createdAt: now,
      updatedAt: now,
    };

    if (activeView.type === 'trash') {
      setActiveView({ type: 'all' });
    }
    setSelectedNoteId(duplicated.id);
    setIsEditing(true);
    setMobileShowEditor(true);
    setSaveState('saving');

    if (user) {
      try {
        await createFirestoreNote(user.uid, duplicated);
        setSaveState('saved');
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    setVault((prev) => {
      const nextVault: VaultData = {
        ...prev,
        notes: [duplicated, ...prev.notes],
        lastSyncedAt: now,
      };
      saveLocalVault(nextVault);
      return nextVault;
    });

    try {
      const res = await fetch(`${getApiBase()}/api/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(duplicated),
      });
      if (!res.ok) throw new Error('Duplicate note failed');
      setSaveState('saved');
    } catch {
      setSaveState('offline');
    }
  }

  function handleToggleFavorite(id: string) {
    const note = vault.notes.find((n) => n.id === id);
    if (!note) return;
    handleUpdateNote(id, { isFavorite: !note.isFavorite });
  }

  function handleTogglePin(id: string) {
    const note = vault.notes.find((n) => n.id === id);
    if (!note || note.isTrashed) return;
    handleUpdateNote(id, { isPinned: !note.isPinned });
  }

  async function handleReorderNotes(orderedIds: string[]) {
    if (orderedIds.length < 2) return;
    const now = new Date().toISOString();
    const subsetSet = new Set(orderedIds);

    const currentManualAll = vault.notes
      .filter((n) => !n.isTrashed)
      .sort((a, b) => {
        const aOrd = typeof a.orderIndex === 'number' ? a.orderIndex : Number.MAX_SAFE_INTEGER;
        const bOrd = typeof b.orderIndex === 'number' ? b.orderIndex : Number.MAX_SAFE_INTEGER;
        if (aOrd !== bOrd) return aOrd - bOrd;
        return b.updatedAt.localeCompare(a.updatedAt);
      });

    const byId = new Map(currentManualAll.map((n) => [n.id, n]));
    let queueIdx = 0;
    const reorderedAll = currentManualAll.map((n) => {
      if (!subsetSet.has(n.id)) return n;
      const nextId = orderedIds[queueIdx++];
      return (nextId ? byId.get(nextId) : undefined) || n;
    });

    const newOrderMap = new Map<string, number>();
    const changedUpdates: Array<{ id: string; orderIndex: number }> = [];
    reorderedAll.forEach((n, idx) => {
      const nextOrder = idx * 10;
      newOrderMap.set(n.id, nextOrder);
      if (n.orderIndex !== nextOrder) {
        changedUpdates.push({ id: n.id, orderIndex: nextOrder });
      }
    });

    if (changedUpdates.length === 0) return;

    setVault((prev) => {
      const nextVault: VaultData = {
        ...prev,
        notes: prev.notes.map((n) => {
          const nextOrder = newOrderMap.get(n.id);
          return nextOrder !== undefined ? { ...n, orderIndex: nextOrder } : n;
        }),
        lastSyncedAt: now,
      };
      if (!user) {
        saveLocalVault(nextVault);
      }
      return nextVault;
    });

    setSaveState('saving');

    if (user) {
      try {
        await reorderFirestoreNotes(user.uid, changedUpdates);
        setSaveState('saved');
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    try {
      await fetch(`${getApiBase()}/api/notes/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates: changedUpdates }),
      });
      setSaveState('saved');
    } catch {
      setSaveState('offline');
    }
  }

  async function handleImportVault(imported: VaultData) {
    const now = new Date().toISOString();
    const cleanImported: VaultData = {
      notebooks: imported.notebooks,
      notes: imported.notes.map((n) => ({ ...n, contentHtml: sanitizeHtml(n.contentHtml) })),
      lastSyncedAt: now,
    };

    if (user) {
      try {
        await migrateLocalVaultToFirestore(user.uid, cleanImported);
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    const nbMap = new Map(vault.notebooks.map((nb) => [nb.id, nb]));
    for (const nb of cleanImported.notebooks) {
      nbMap.set(nb.id, nb);
    }
    const noteMap = new Map(vault.notes.map((n) => [n.id, n]));
    for (const n of cleanImported.notes) {
      noteMap.set(n.id, n);
    }
    const merged: VaultData = {
      notebooks: Array.from(nbMap.values()),
      notes: Array.from(noteMap.values()),
      lastSyncedAt: now,
    };
    setVault(merged);
    saveLocalVault(merged);
    syncWithLocalOrSelfHostedServer(merged);
  }

  async function handleImportTextFiles(files: FileList) {
    const fileArray = Array.from(files).slice(0, 50);
    if (fileArray.length === 0) return;

    const now = new Date().toISOString();
    let targetNotebookId =
      activeView.type === 'notebook' ? activeView.notebookId : vault.notebooks[0]?.id;

    if (!targetNotebookId) {
      const fallbackNb: Notebook = {
        id: `nb-${crypto.randomUUID().slice(0, 8)}`,
        name: 'Pessoal',
        color: '#16a34a',
        createdAt: now,
        updatedAt: now,
      };
      targetNotebookId = fallbackNb.id;
      if (user) {
        try {
          await createFirestoreNotebook(user.uid, fallbackNb);
        } catch (err) {
          setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
          return;
        }
      } else {
        setVault((prev) => {
          const next = { ...prev, notebooks: [fallbackNb, ...prev.notebooks] };
          saveLocalVault(next);
          return next;
        });
      }
    }

    const orderValues = vault.notes
      .map((n) => n.orderIndex)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const minOrder = orderValues.length > 0 ? Math.min(...orderValues) : 10;

    const createdNotes: Note[] = [];
    for (let i = 0; i < fileArray.length; i++) {
      const file = fileArray[i];
      const raw = await file.text();
      const isMd = /\.(md|markdown)$/i.test(file.name);
      const { html, hasChecklist } = importedTextToHtml(raw, isMd);
      const cleanHtml = sanitizeHtml(html);
      const title = file.name.replace(/\.(txt|md|markdown)$/i, '').trim() || 'Nota importada';

      createdNotes.push({
        id: `note-${crypto.randomUUID()}`,
        notebookId: targetNotebookId,
        title,
        contentHtml: cleanHtml,
        contentText: htmlToPlainText(cleanHtml),
        tags: isMd ? ['importada', 'markdown'] : ['importada'],
        isFavorite: false,
        isTrashed: false,
        hasChecklist,
        orderIndex: minOrder - (i + 1) * 10,
        createdAt: now,
        updatedAt: now,
      });
    }

    if (createdNotes.length === 0) return;

    if (activeView.type === 'trash') {
      setActiveView({ type: 'all' });
    }
    setSelectedNoteId(createdNotes[0].id);
    setIsEditing(false);
    setMobileShowEditor(true);
    setSaveState('saving');

    if (user) {
      try {
        await Promise.all(createdNotes.map((n) => createFirestoreNote(user.uid, n)));
        setSaveState('saved');
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    setVault((prev) => {
      const nextVault: VaultData = {
        ...prev,
        notes: [...createdNotes, ...prev.notes],
        lastSyncedAt: now,
      };
      saveLocalVault(nextVault);
      return nextVault;
    });

    try {
      await Promise.all(
        createdNotes.map((n) =>
          fetch(`${getApiBase()}/api/notes`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(n),
          })
        )
      );
      setSaveState('saved');
    } catch {
      setSaveState('offline');
    }
  }

  function handleSelectInternalNote(targetId: string) {
    const target = vault.notes.find((n) => n.id === targetId);
    if (!target) return;
    if (target.isTrashed) {
      setActiveView({ type: 'trash' });
    } else if (activeView.type !== 'all') {
      const hiddenInCurrentView =
        activeView.type === 'trash' ||
        (activeView.type === 'notebook' && target.notebookId !== activeView.notebookId) ||
        (activeView.type === 'favorites' && !target.isFavorite) ||
        (activeView.type === 'tasks' && !target.hasChecklist) ||
        (activeView.type === 'due' && !target.dueDate) ||
        (activeView.type === 'tag' && !target.tags.includes(activeView.tag));
      if (hiddenInCurrentView) {
        setActiveView({ type: 'all' });
      }
    }
    if (searchQuery) setSearchQuery('');
    setSelectedNoteId(targetId);
    setIsEditing(false);
    setMobileShowEditor(true);
  }

  function handleUpdateEmailSchedule(next: EmailBackupSchedule) {
    setEmailSchedule(next);
    saveEmailBackupSchedule(next);
  }

  async function handleSendEmailBackupNow() {
    setIsSendingEmailBackup(true);
    try {
      const targetEmail = emailSchedule.recipientEmail.trim() || user?.email || '';
      const result = await sendFullBackupByEmail(vault, targetEmail);
      if (result !== 'cancelled') {
        const next: EmailBackupSchedule = {
          ...emailSchedule,
          recipientEmail: targetEmail,
          lastSentAt: new Date().toISOString(),
          dismissedForDate: getLocalDateKey(),
        };
        handleUpdateEmailSchedule(next);
      }
      return result;
    } finally {
      setIsSendingEmailBackup(false);
    }
  }

  const emailBackupDue = isEmailBackupDue(emailSchedule);

  if (isLoading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400">
        <div className="text-sm font-medium">Carregando seus cadernos...</div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 print:h-auto print:w-full print:overflow-visible print:bg-white print:text-slate-900">
      {cloudBannerError && (
        <div className="px-4 py-2 bg-red-50 dark:bg-red-950/50 border-b border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-3 shrink-0 print:hidden">
          <span>{cloudBannerError}</span>
          <button
            type="button"
            onClick={() => setCloudBannerError(null)}
            className="font-semibold hover:underline shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {offerLocalMigration && user && (
        <div className="px-4 py-2 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <span>
            Sua conta Firestore está vazia, mas há notas salvas localmente neste navegador. Deseja enviá-las para a nuvem?
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isMigrating}
              onClick={handleMigrateLocalToCloud}
              className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-60"
            >
              {isMigrating ? 'Enviando...' : 'Enviar para o Firestore'}
            </button>
            <button
              type="button"
              onClick={() => setOfferLocalMigration(false)}
              className="px-2 py-1 text-slate-600 dark:text-slate-300 hover:underline"
            >
              Dispensar
            </button>
          </div>
        </div>
      )}

      {emailBackupDue && (
        <div className="px-4 py-2 bg-emerald-50 dark:bg-emerald-950/35 border-b border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <span>
            Backup semanal programado: envie uma cópia das suas notas para{' '}
            <strong>{emailSchedule.recipientEmail || user?.email || 'seu e-mail'}</strong>.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isSendingEmailBackup}
              onClick={handleSendEmailBackupNow}
              className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-60"
            >
              {isSendingEmailBackup ? 'Preparando...' : 'Enviar backup por e-mail'}
            </button>
            <button
              type="button"
              onClick={() => {
                setDesktopModalTab('backup');
                setIsDesktopModalOpen(true);
              }}
              className="px-2 py-1 text-slate-700 dark:text-slate-300 hover:underline"
            >
              Configurar
            </button>
            <button
              type="button"
              onClick={() =>
                handleUpdateEmailSchedule({
                  ...emailSchedule,
                  dismissedForDate: getLocalDateKey(),
                })
              }
              className="px-2 py-1 text-slate-500 dark:text-slate-400 hover:underline"
            >
              Hoje não
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 flex overflow-hidden print:block print:overflow-visible">
        {!isFocusMode && (
          <Sidebar
            notebooks={vault.notebooks}
            notes={vault.notes}
            activeView={activeView}
            user={user}
            authReady={authReady}
            onSignInGoogle={handleSignInGoogle}
            onSignOut={handleSignOut}
            onSelectView={(view) => {
              setActiveView(view);
              setIsEditing(false);
              setMobileShowEditor(false);
            }}
            onCreateNote={handleCreateNote}
            onImportTextFiles={handleImportTextFiles}
            onCreateNotebook={handleCreateNotebook}
            onRenameNotebook={handleRenameNotebook}
            onDeleteNotebook={handleDeleteNotebook}
            onOpenDesktopModal={() => {
              setDesktopModalTab('android');
              setIsDesktopModalOpen(true);
            }}
            onOpenShortcutsModal={() => setIsShortcutsOpen(true)}
            onLockOrConfigPin={() => setIsPinConfigOpen(true)}
            onSyncNow={() => {
              if (!user) syncWithLocalOrSelfHostedServer();
            }}
            isSyncing={isSyncing}
            isDark={isDark}
            onToggleTheme={() => setIsDark((d) => !d)}
            isOpenMobile={isMobileSidebarOpen}
            onCloseMobile={() => setIsMobileSidebarOpen(false)}
          />
        )}

        {!isFocusMode && (
          <div className={`${mobileShowEditor ? 'hidden md:flex' : 'flex'} w-full md:w-auto h-full print:hidden`}>
            <NoteListPane
              notes={filteredNotes}
              notebooks={vault.notebooks}
              activeView={activeView}
              selectedNoteId={selectedNoteId}
              searchQuery={searchQuery}
              sortBy={sortBy}
              onSearchChange={setSearchQuery}
              onSortChange={setSortBy}
              onSelectNote={(id) => {
                if (id !== selectedNoteId) {
                  setIsEditing(false);
                }
                setSelectedNoteId(id);
                setMobileShowEditor(true);
              }}
              onToggleFavorite={handleToggleFavorite}
              onTogglePin={handleTogglePin}
              onReorderNotes={handleReorderNotes}
              onCreateNote={() => handleCreateNote('blank')}
              onEmptyTrash={handleEmptyTrash}
              onRestoreAllTrash={handleRestoreAllTrash}
              onBatchMoveNotebook={handleBatchMoveNotebook}
              onBatchFavorite={handleBatchFavorite}
              onBatchTrash={handleBatchTrash}
              onBatchRestore={handleBatchRestore}
              onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
              searchInputRef={searchInputRef}
            />
          </div>
        )}

        <div className={`${mobileShowEditor || isFocusMode ? 'flex' : 'hidden md:flex'} flex-1 h-full min-w-0 print:flex print:w-full print:h-auto print:overflow-visible`}>
          <RichEditor
            note={selectedNote}
            allNotes={vault.notes}
            notebooks={vault.notebooks}
            userEmail={emailSchedule.recipientEmail || user?.email}
            saveState={user && saveState === 'offline' ? 'saved' : saveState}
            isEditing={isEditing}
            isFocusMode={isFocusMode}
            onToggleFocusMode={() => setIsFocusMode((v) => !v)}
            onSetEditing={setIsEditing}
            onSelectNote={handleSelectInternalNote}
            onUpdateNote={handleUpdateNote}
            onMoveToTrash={handleMoveToTrash}
            onRestoreFromTrash={handleRestoreFromTrash}
            onDeleteForever={handleDeleteForever}
            onCreateNote={() => handleCreateNote('blank')}
            onDuplicateNote={handleDuplicateNote}
            onMobileBack={() => {
              setIsFocusMode(false);
              setMobileShowEditor(false);
            }}
          />
        </div>
      </div>

      {undoTrashToast && (
        <div className="fixed bottom-4 right-4 z-40 flex items-center gap-3 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs shadow-xl border border-slate-700 print:hidden">
          <span>
            {undoTrashToast.items.length === 1
              ? 'Nota movida para a lixeira.'
              : `${undoTrashToast.items.length} notas movidas para a lixeira.`}
          </span>
          <button
            type="button"
            onClick={handleUndoTrash}
            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
          >
            Desfazer
          </button>
          <button
            type="button"
            onClick={() => setUndoTrashToast(null)}
            className="text-slate-400 hover:text-white font-medium"
          >
            Fechar
          </button>
        </div>
      )}

      <DesktopAndSyncModal
        isOpen={isDesktopModalOpen}
        initialTab={desktopModalTab}
        onClose={() => setIsDesktopModalOpen(false)}
        vault={vault}
        userEmail={user?.email}
        emailSchedule={emailSchedule}
        onUpdateEmailSchedule={handleUpdateEmailSchedule}
        onSendEmailBackupNow={handleSendEmailBackupNow}
        syncServerUrl={syncServerUrl}
        onSaveSyncServerUrl={(url) => {
          saveSyncServerUrl(url);
          setSyncServerUrl(url.trim().replace(/\/+$/, ''));
        }}
        onSyncNow={async () => {
          if (!user) await syncWithLocalOrSelfHostedServer();
        }}
        onImportVault={handleImportVault}
        onImportTextFiles={handleImportTextFiles}
      />

      <PinConfigModal
        isOpen={isPinConfigOpen}
        onClose={() => setIsPinConfigOpen(false)}
        onLockNow={() => setIsPinLocked(true)}
      />

      <ShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {isPinLocked && <PinLockScreen onUnlock={() => setIsPinLocked(false)} />}

      <OfflineIndicator />
    </div>
  );
}
