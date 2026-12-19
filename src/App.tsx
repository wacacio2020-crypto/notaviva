import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { Bell } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CommandPaletteModal,
  EncryptNoteModal,
  KnowledgeGraphModal,
  PresentationModal,
  type QuickCommandItem,
} from './components/AdvancedWorkspaceModals';
import { DesktopAndSyncModal } from './components/DesktopAndSyncModal';
import { FloatingNoteWindow } from './components/EditorToolsModals';
import {
  EmailVerificationScreen,
  EntryGateScreen,
  WelcomeOnboardingModal,
} from './components/EntryAndWelcomeScreens';
import { KanbanBoard, type KanbanStatusKey } from './components/KanbanBoard';
import { NoteListPane, type QuickSearchFilter } from './components/NoteListPane';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  PinConfigModal,
  PinLockScreen,
  ShortcutsModal,
} from './components/PrivacyAndShortcutsModals';
import {
  AllTasksPane,
  FlashcardsModal,
  toggleChecklistItemInHtml,
} from './components/ProductivityToolsModal';
import { PontePanel } from './components/PontePanel';
import { RichEditor } from './components/RichEditor';
import { Sidebar } from './components/Sidebar';
import {
  AppearanceAndPrintModal,
  EditNotebookModal,
  InsightsAndCalendarModal,
  ScratchpadModal,
  TagManagerModal,
  WhatsNewModal,
} from './components/WorkspaceExtrasModals';
import { auth, googleProvider } from './firebase';
import {
  batchUpdateFirestoreNotes,
  batchUpdateFirestoreTags,
  createFirestoreNote,
  createFirestoreNotebook,
  deleteFirestoreNoteForever,
  deleteFirestoreNotebook,
  deleteFirestoreSecurityPin,
  emptyTrashFirestoreNotes,
  fetchAllUserVault,
  migrateLocalVaultToFirestore,
  reorderFirestoreNotes,
  saveFirestoreSecurityPin,
  subscribeToFirestoreSecurityPin,
  subscribeToUserVault,
  updateFirestoreNote,
  updateFirestoreNotebook,
} from './services/firestoreVault';
import { Ponte } from './ponte';
import { applyNotaVivaTheme, getNotaVivaTheme } from './utils/themes';
import { APP_VERSION } from './version';
import type { ActiveView, Note, Notebook, NotePriority, SortOption, VaultData } from './types';
import {
  clearBiometricNotePassword,
  enrollBiometrics,
  hasBiometricEnrollment,
  hasBiometricLoginCredentials,
  saveBiometricLoginCredentials,
  saveBiometricNotePassword,
  unlockBiometricLoginCredentials,
  verifyBiometrics,
} from './utils/biometrics';
import {
  type EmailBackupSchedule,
  getLocalDateKey,
  isEmailBackupDue,
  loadEmailBackupSchedule,
  saveEmailBackupSchedule,
  sendFullBackupByEmail,
} from './utils/emailExport';
import {
  decryptNoteHtml,
  encryptNoteHtml,
} from './utils/noteCrypto';
import {
  parseUniversalImportFiles,
} from './utils/importers';
import {
  clearPrivacyPin,
  getDaysSince,
  getStoredPinHash,
  hasPrivacyPin,
  importedHtmlToCleanBody,
  isValidPinHash,
  savePrivacyPin,
  setStoredPinHash,
  verifyPrivacyPin,
} from './utils/noteExtras';
import {
  createDefaultLocalVault,
  getDueDateStatus,
  htmlToPlainText,
  importedTextToHtml,
  loadLocalVault,
  loadSyncServerUrl,
  sanitizeHtml,
  saveLocalVault,
  saveSyncServerUrl,
} from './utils/noteHelpers';
import {
  applyTemplateVariables,
  getNoteTemplate,
  type NoteTemplateId,
} from './utils/noteTemplates';
import {
  type CustomUserTemplate,
  deleteCustomTemplate,
  deleteSavedSearch,
  hasSeenWelcomeModal,
  loadCustomTemplates,
  loadLastSession,
  loadRecentNoteIds,
  loadSavedSearches,
  loadUserPreferences,
  markWelcomeModalSeen,
  pushRecentNoteId,
  saveCustomTemplate,
  saveLastSession,
  type SavedSearchItem,
  saveSavedSearch,
  saveUserPreferences,
  type UserPreferences,
} from './utils/userPrefs';

const LOCAL_ENTRY_KEY = 'notaviva_local_entry_v1';

function getInboxNotebookId(notebooks: Notebook[]): string | null {
  const roots = notebooks.filter((nb) => !nb.parentId);
  const preferred =
    roots.find((nb) => /\b(inbox|entrada|pessoal|geral)\b/i.test(nb.name)) ||
    roots[0] ||
    notebooks[0];
  return preferred?.id || null;
}

export default function App() {
  const initialSession = useMemo(() => loadLastSession(), []);

  const [rawUser, setRawUser] = useState<User | null>(null);
  const [emailVerifiedTick, setEmailVerifiedTick] = useState(0);
  const user = useMemo(
    () => (rawUser && rawUser.emailVerified ? rawUser : null),
    [rawUser, emailVerifiedTick]
  );
  const [authReady, setAuthReady] = useState(false);
  const [localSessionAllowed, setLocalSessionAllowed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(LOCAL_ENTRY_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showWelcomeModal, setShowWelcomeModal] = useState<boolean>(() => !hasSeenWelcomeModal());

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
  const [activeView, setActiveView] = useState<ActiveView>(
    () => initialSession?.activeView || { type: 'all' }
  );
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(
    () => initialSession?.selectedNoteId ?? null
  );
  const [openTabIds, setOpenTabIds] = useState<string[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('notaviva_open_tabs_v1') || '[]') as unknown;
      return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(0, 8) : [];
    } catch { return []; }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickSearchFilter>('none');
  const [sortBy, setSortBy] = useState<SortOption>(() => initialSession?.sortBy || 'manual');
  const [isEditing, setIsEditing] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'offline'>('saved');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isDesktopModalOpen, setIsDesktopModalOpen] = useState(false);
  const [desktopModalTab, setDesktopModalTab] = useState<'android' | 'desktop' | 'selfhost' | 'backup' | 'import'>('android');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [mobileShowEditor, setMobileShowEditor] = useState(false);
  const [kanbanShowEditor, setKanbanShowEditor] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isPinLocked, setIsPinLocked] = useState<boolean>(() => hasPrivacyPin());
  const [isPinConfigOpen, setIsPinConfigOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isPresentationOpen, setIsPresentationOpen] = useState(false);
  const [isKnowledgeGraphOpen, setIsKnowledgeGraphOpen] = useState(false);
  const [encryptModalTarget, setEncryptModalTarget] = useState<{
    mode: 'encrypt' | 'remove';
    note: Note;
    currentPlainHtml: string;
  } | null>(null);
  const [editingNotebook, setEditingNotebook] = useState<Notebook | null>(null);
  const [isTagManagerOpen, setIsTagManagerOpen] = useState(false);
  const [isInsightsOpen, setIsInsightsOpen] = useState(false);
  const [insightsTab, setInsightsTab] = useState<'stats' | 'calendar'>('stats');
  const [isScratchpadOpen, setIsScratchpadOpen] = useState(false);
  const [isAppearanceOpen, setIsAppearanceOpen] = useState(false);
  const [isWhatsNewOpen, setIsWhatsNewOpen] = useState(false);
  const [isFlashcardsOpen, setIsFlashcardsOpen] = useState(false);
  const [isPonteOpen, setIsPonteOpen] = useState(false);
  const [floatingNoteId, setFloatingNoteId] = useState<string | null>(null);
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentNoteIds());
  const [savedSearches, setSavedSearches] = useState<SavedSearchItem[]>(() =>
    loadSavedSearches()
  );
  const [dismissedReminderKeys, setDismissedReminderKeys] = useState<string[]>([]);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [customTemplates, setCustomTemplates] = useState<CustomUserTemplate[]>(() =>
    loadCustomTemplates()
  );
  const [prefs, setPrefs] = useState<UserPreferences>(() => loadUserPreferences());
  const [undoTrashToast, setUndoTrashToast] = useState<{
    items: Array<{ id: string; wasFavorite: boolean; wasPinned: boolean }>;
  } | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [syncServerUrl, setSyncServerUrl] = useState<string>(() => loadSyncServerUrl());
  const [emailSchedule, setEmailSchedule] = useState<EmailBackupSchedule>(() =>
    loadEmailBackupSchedule('')
  );
  const [isSendingEmailBackup, setIsSendingEmailBackup] = useState(false);
  const [cloudBannerError, setCloudBannerError] = useState<string | null>(null);
  const [offerLocalMigration, setOfferLocalMigration] = useState(false);
  const [isMigrating, setIsMigrating] = useState(false);
  const [fatalFirestoreError, setFatalFirestoreError] = useState<Error | null>(null);
  const [cloudPinCheckedForUid, setCloudPinCheckedForUid] = useState<string | null>(null);
  const [hasCloudPin, setHasCloudPin] = useState(false);
  const [pinRecoveryVerified, setPinRecoveryVerified] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const notifiedReminderKeysRef = useRef<Set<string>>(new Set());

  const searchInputRef = useRef<HTMLInputElement>(null);
  const pendingSaveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const lastSavedHashRef = useRef<Map<string, string>>(new Map());
  const unlockedViaBiometricsRef = useRef(false);
  const lastSyncedCloudHashRef = useRef<string | null>(null);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const vaultRef = useRef(vault);
  vaultRef.current = vault;
  const userRef = useRef(user);
  userRef.current = user;
  const isPinLockedRef = useRef(isPinLocked);
  isPinLockedRef.current = isPinLocked;
  const localSessionRef = useRef(localSessionAllowed);
  localSessionRef.current = localSessionAllowed;
  const selectedNoteIdRef = useRef(selectedNoteId);
  selectedNoteIdRef.current = selectedNoteId;
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;
  // Nota para a qual a edição foi habilitada. Nota existente abre
  // sempre em leitura: só a nota nova (ou o botão Habilitar edição
  // na própria nota) marca este ref; trocar/voltar de nota, bloquear
  // ou desbloquear fecha a edição.
  const editingNoteIdRef = useRef<string | null>(null);
  const handleSetEditing = useCallback((editing: boolean) => {
    editingNoteIdRef.current = editing ? selectedNoteIdRef.current : null;
    setIsEditing(editing);
  }, []);

  if (fatalFirestoreError) {
    throw fatalFirestoreError;
  }

  const updatePrefs = useCallback((patch: Partial<UserPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveUserPreferences(next);
      return next;
    });
  }, []);


  // Ponte entre cadernos (casa comum): segunda conexão, chave
  // desligada de fábrica. Aplicar o que vem da casa escreve pelo
  // caminho próprio do NotaViva, sem tela de erro fatal: falha aqui
  // pausa a ponte com aviso, nunca derruba o aplicativo.
  useEffect(() => {
    const applyVault = (next: VaultData) => {
      vaultRef.current = next;
      setVault(next);
      if (!userRef.current) saveLocalVault(next);
    };
    Ponte.init({
      getVault: () => vaultRef.current,
      isUnlocked: () =>
        !isPinLockedRef.current && (!!userRef.current || localSessionRef.current),
      toast: (msg) => setActionToast(msg),
      upsertNote: async (note) => {
        const prev = vaultRef.current;
        const exists = prev.notes.some((n) => n.id === note.id);
        applyVault({
          ...prev,
          notes: exists
            ? prev.notes.map((n) => (n.id === note.id ? note : n))
            : [note, ...prev.notes],
          lastSyncedAt: new Date().toISOString(),
        });
        const uid = userRef.current?.uid;
        if (uid) {
          try {
            if (exists) {
              try {
                await updateFirestoreNote(uid, note);
              } catch {
                await createFirestoreNote(uid, note);
              }
            } else {
              await createFirestoreNote(uid, note);
            }
          } catch (err) {
            console.error('Ponte: gravar nota no NotaViva falhou:', err);
            throw new Error('Não foi possível guardar a nota vinda da ponte no NotaViva.');
          }
        } else {
          try {
            await fetch(
              `${getApiBase()}/api/notes${exists ? `/${encodeURIComponent(note.id)}` : ''}`,
              {
                method: exists ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(note),
              }
            );
          } catch {
            setSaveState('offline');
          }
        }
      },
      removeNote: async (id) => {
        const prev = vaultRef.current;
        applyVault({
          ...prev,
          notes: prev.notes.filter((n) => n.id !== id),
          lastSyncedAt: new Date().toISOString(),
        });
        if (selectedNoteIdRef.current === id) {
          setSelectedNoteId(null);
          setIsEditing(false);
          setMobileShowEditor(false);
        }
        const uid = userRef.current?.uid;
        if (uid) {
          try {
            await deleteFirestoreNoteForever(uid, id);
          } catch (err) {
            console.error('Ponte: excluir nota no NotaViva falhou:', err);
          }
        } else {
          try {
            await fetch(`${getApiBase()}/api/notes/${encodeURIComponent(id)}`, {
              method: 'DELETE',
            });
          } catch {
            setSaveState('offline');
          }
        }
      },
      upsertNotebook: async (nb) => {
        const prev = vaultRef.current;
        const exists = prev.notebooks.some((b) => b.id === nb.id);
        applyVault({
          ...prev,
          notebooks: exists
            ? prev.notebooks.map((b) => (b.id === nb.id ? nb : b))
            : [...prev.notebooks, nb],
          lastSyncedAt: new Date().toISOString(),
        });
        const uid = userRef.current?.uid;
        if (uid) {
          try {
            if (exists) {
              await updateFirestoreNotebook(
                uid,
                nb.id,
                nb.name,
                nb.color,
                nb.icon || '',
                Boolean(nb.isPinned),
                nb.parentId || null
              );
            } else {
              await createFirestoreNotebook(uid, nb);
            }
          } catch (err) {
            console.error('Ponte: gravar caderno no NotaViva falhou:', err);
            throw new Error('Não foi possível guardar o caderno vindo da ponte no NotaViva.');
          }
        } else {
          try {
            await fetch(
              `${getApiBase()}/api/notebooks${exists ? `/${encodeURIComponent(nb.id)}` : ''}`,
              {
                method: exists ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(nb),
              }
            );
          } catch {
            setSaveState('offline');
          }
        }
      },
      removeNotebook: async (id, fallbackId) => {
        const prev = vaultRef.current;
        const affected = prev.notes.filter((n) => n.notebookId === id);
        applyVault({
          ...prev,
          notebooks: prev.notebooks.filter((b) => b.id !== id),
          notes: prev.notes.map((n) =>
            n.notebookId === id ? { ...n, notebookId: fallbackId } : n
          ),
          lastSyncedAt: new Date().toISOString(),
        });
        const uid = userRef.current?.uid;
        if (uid) {
          try {
            await deleteFirestoreNotebook(uid, id, affected, fallbackId, []);
          } catch (err) {
            console.error('Ponte: excluir caderno no NotaViva falhou:', err);
          }
        }
      },
      selectedNoteId: () => selectedNoteIdRef.current,
      isEditing: () => isEditingRef.current,
      fetchInventory: async () => {
        const uid = userRef.current?.uid;
        if (!uid) return null;
        return fetchAllUserVault(uid);
      },
      ownEmail: () => userRef.current?.email || null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    Ponte.notifyLockChange();
  }, [isPinLocked, user, localSessionAllowed]);

  useEffect(() => {
    Ponte.notifyVaultChanged();
  }, [vault]);

  const activeTheme = getNotaVivaTheme(prefs.themeId);

  // Aplica a paleta inteira do tema ativo (50 temas harmoniosos).
  useEffect(() => {
    applyNotaVivaTheme(activeTheme);
  }, [activeTheme]);

  useEffect(() => {
    const onUpdate = () => setUpdateAvailable(true);
    window.addEventListener('notaviva:update-available', onUpdate);
    return () => window.removeEventListener('notaviva:update-available', onUpdate);
  }, []);

  // Persist last active session (view, note, sort)
  useEffect(() => {
    saveLastSession({ activeView, selectedNoteId, sortBy });
  }, [activeView, selectedNoteId, sortBy]);

  // Nota existente abre sempre em leitura: ao trocar ou voltar para
  // outra nota (lista, busca, link interno, restauração, seleção
  // automática), a edição fecha. A nota nova marca editingNoteIdRef
  // antes de ser selecionada, então nasce editando sem cair aqui.
  useEffect(() => {
    if (editingNoteIdRef.current !== selectedNoteId) {
      editingNoteIdRef.current = null;
      setIsEditing(false);
    }
  }, [selectedNoteId]);

  // Bloquear o caderno (manual ou por inatividade) fecha a edição;
  // ao desbloquear, a nota está em leitura.
  useEffect(() => {
    editingNoteIdRef.current = null;
    setIsEditing(false);
  }, [isPinLocked]);

  // Track recently opened notes
  useEffect(() => {
    if (!selectedNoteId) return;
    if (!vault.notes.some((n) => n.id === selectedNoteId && !n.isTrashed)) return;
    setRecentIds(pushRecentNoteId(selectedNoteId));
  }, [selectedNoteId, vault.notes]);

  // Auto-dismiss transient action toast
  useEffect(() => {
    if (!actionToast) return;
    const t = setTimeout(() => setActionToast(null), 3200);
    return () => clearTimeout(t);
  }, [actionToast]);

  // Poll every 30s so scheduled exact-time reminders trigger automatically
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  // Warn before closing tab while remote saves are queued
  useEffect(() => {
    if (saveState !== 'saving') return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [saveState]);

  // Bloqueio por inatividade (padrão: 1 minuto; configurável).
  // Além do temporizador, confere o relógio ao voltar para a aba,
  // porque o navegador pode atrasar temporizadores em segundo plano.
  useEffect(() => {
    if (prefs.autoLockMinutes <= 0 || isPinLocked || !hasPrivacyPin()) return;
    const limitMs = prefs.autoLockMinutes * 60_000;
    let lastActivityAt = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const lockNow = () => {
      if (hasPrivacyPin()) setIsPinLocked(true);
    };
    const resetTimer = () => {
      lastActivityAt = Date.now();
      clearTimeout(timer);
      timer = setTimeout(lockNow, limitMs);
    };
    const checkElapsed = () => {
      if (Date.now() - lastActivityAt >= limitMs) lockNow();
    };
    resetTimer();
    const events = ['pointerdown', 'keydown', 'mousemove', 'touchstart'] as const;
    for (const ev of events) {
      window.addEventListener(ev, resetTimer, { passive: true });
    }
    document.addEventListener('visibilitychange', checkElapsed);
    window.addEventListener('focus', checkElapsed);
    return () => {
      clearTimeout(timer);
      for (const ev of events) {
        window.removeEventListener(ev, resetTimer);
      }
      document.removeEventListener('visibilitychange', checkElapsed);
      window.removeEventListener('focus', checkElapsed);
    };
  }, [prefs.autoLockMinutes, isPinLocked]);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setRawUser(firebaseUser);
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
          return data.notes.find((n) => !n.isTrashed && !n.isArchived)?.id ?? null;
        });
      } catch {
        const local = localOverride ?? loadLocalVault() ?? createDefaultLocalVault();
        setVault(local);
        saveLocalVault(local);
        setSaveState('offline');
        setSelectedNoteId((prev) => {
          if (prev && local.notes.some((n) => n.id === prev)) return prev;
          return local.notes.find((n) => !n.isTrashed && !n.isArchived)?.id ?? null;
        });
      } finally {
        setIsSyncing(false);
        setIsLoading(false);
      }
    },
    [getApiBase, user]
  );

  // Mode 1: Signed in -> Live Firestore subscription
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
          return cloudNotes.find((n) => !n.isTrashed && !n.isArchived)?.id ?? null;
        });
      },
      (err) => {
        setIsLoading(false);
        setFatalFirestoreError(err);
      }
    );

    return unsubscribe;
  }, [authReady, user, syncWithLocalOrSelfHostedServer]);

  // Mode 1 Security: Sync account PIN hash from Firestore & enforce lock across all devices
  const currentUid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !currentUid) {
      setCloudPinCheckedForUid(null);
      setHasCloudPin(false);
      lastSyncedCloudHashRef.current = null;
      return;
    }

    let active = true;
    let initialChecked = false;
    const offlineFallbackTimer = setTimeout(() => {
      if (active && !initialChecked) {
        initialChecked = true;
        setCloudPinCheckedForUid(currentUid);
      }
    }, 4000);

    const unsubPin = subscribeToFirestoreSecurityPin(
      currentUid,
      (cloudPinHash) => {
        if (!active) return;
        clearTimeout(offlineFallbackTimer);
        const prevCloudHash = lastSyncedCloudHashRef.current;
        lastSyncedCloudHashRef.current = cloudPinHash;
        setHasCloudPin(Boolean(cloudPinHash));

        if (!initialChecked) {
          initialChecked = true;
          if (cloudPinHash) {
            setStoredPinHash(cloudPinHash);
            if (unlockedViaBiometricsRef.current) {
              unlockedViaBiometricsRef.current = false;
              setIsPinLocked(false);
            } else {
              setIsPinLocked(true);
            }
          } else {
            unlockedViaBiometricsRef.current = false;
          }
          setCloudPinCheckedForUid(currentUid);
          return;
        }

        if (cloudPinHash) {
          const currentLocal = getStoredPinHash();
          setStoredPinHash(cloudPinHash);
          if (prevCloudHash !== cloudPinHash && currentLocal !== cloudPinHash) {
            setIsPinLocked(true);
          }
        } else if (prevCloudHash) {
          clearPrivacyPin();
          setIsPinLocked(false);
        }
      },
      (err) => {
        clearTimeout(offlineFallbackTimer);
        if (!active) return;
        if (!initialChecked) {
          initialChecked = true;
          setCloudPinCheckedForUid(currentUid);
        }
        setFatalFirestoreError(err);
      }
    );

    return () => {
      active = false;
      clearTimeout(offlineFallbackTimer);
      unsubPin();
    };
  }, [authReady, currentUid]);

  // Automatically back up an already-unlocked local PIN to the user's Firestore account if cloud has none yet
  useEffect(() => {
    if (!authReady || !currentUid || cloudPinCheckedForUid !== currentUid || isPinLocked || hasCloudPin) {
      return;
    }
    const localHash = getStoredPinHash();
    if (!isValidPinHash(localHash)) return;
    lastSyncedCloudHashRef.current = localHash;
    setHasCloudPin(true);
    void saveFirestoreSecurityPin(currentUid, localHash).catch(() => {});
  }, [authReady, currentUid, cloudPinCheckedForUid, isPinLocked, hasCloudPin]);

  // Global Ctrl+Shift+P (Command Palette) & Ctrl+K / Cmd+K (Search) shortcuts
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setIsCommandPaletteOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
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

  const inboxNotebookId = useMemo(
    () => getInboxNotebookId(vault.notebooks),
    [vault.notebooks]
  );

  // Abas de notas abertas (novidade aproveitada do código do AI Studio):
  // trocar de nota abre em leitura, como manda o padrão dele.
  useEffect(() => {
    if (!selectedNoteId) return;
    const note = vault.notes.find((n) => n.id === selectedNoteId);
    if (!note || note.isTrashed) return;
    setOpenTabIds((prev) => {
      const alive = prev.filter((id) => vault.notes.some((n) => n.id === id && !n.isTrashed));
      const next = alive.includes(selectedNoteId) ? alive : [...alive, selectedNoteId].slice(-8);
      try { localStorage.setItem('notaviva_open_tabs_v1', JSON.stringify(next)); } catch {}
      return next.length === prev.length && next.every((id, i) => id === prev[i]) ? prev : next;
    });
  }, [selectedNoteId, vault.notes]);

  const filteredNotes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const todayIso = getLocalDateKey();
    const recentOrder = new Map(recentIds.map((id, idx) => [id, idx]));

    const list = vault.notes.filter((note) => {
      if (activeView.type === 'trash') {
        if (!note.isTrashed) return false;
      } else if (activeView.type === 'archived') {
        if (note.isTrashed || !note.isArchived) return false;
      } else {
        if (note.isTrashed || note.isArchived) return false;
        if (
          activeView.type === 'inbox' &&
          !((inboxNotebookId && note.notebookId === inboxNotebookId) || note.tags.includes('inbox'))
        ) {
          return false;
        }
        if (activeView.type === 'favorites' && !note.isFavorite) return false;
        if (activeView.type === 'tasks' && !note.hasChecklist) return false;
        if (activeView.type === 'alltasks' && !note.hasChecklist) return false;
        if (activeView.type === 'due' && !note.dueDate) return false;
        if (activeView.type === 'reminders' && !note.reminderAt) return false;
        if (activeView.type === 'recent' && !recentOrder.has(note.id)) return false;
        if (activeView.type === 'notebook' && note.notebookId !== activeView.notebookId) return false;
        if (activeView.type === 'tag' && !note.tags.includes(activeView.tag)) return false;
      }

      if (quickFilter === 'priority' && !note.priority) return false;
      if (quickFilter === 'image' && !note.contentHtml.includes('<img')) return false;
      if (quickFilter === 'link' && !note.contentHtml.includes('<a ')) return false;
      if (quickFilter === 'untagged' && note.tags.length > 0) return false;
      if (quickFilter === 'today' && note.updatedAt.slice(0, 10) !== todayIso) return false;
      if (quickFilter === 'overdue' && getDueDateStatus(note.dueDate)?.tone !== 'overdue') return false;

      if (!query) return true;
      // Busca avançada: "frase exata", -termo exclui, #etiqueta, vários
      // termos e sem acento (ex.: reuniao -cancelada #trabalho).
      const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const hay = norm(`${note.title}\n${note.contentText}`);
      const tagsNorm = note.tags.map((t) => norm(t));
      const tokens = query.match(/-?"[^"]+"|-?#?\S+/g) || [];
      return tokens.every((raw) => {
        const exclude = raw.startsWith('-');
        const term = norm(raw.replace(/^-/, '').replace(/^"|"$/g, ''));
        if (!term) return true;
        const found = term.startsWith('#')
          ? tagsNorm.some((t) => t.includes(term.slice(1)))
          : hay.includes(term) || tagsNorm.some((t) => t.includes(term));
        return exclude ? !found : found;
      });
    });

    return [...list].sort((a, b) => {
      if (activeView.type === 'recent' && sortBy === 'manual') {
        return (recentOrder.get(a.id) ?? 99) - (recentOrder.get(b.id) ?? 99);
      }
      if (activeView.type === 'due') {
        const dueCmp = (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
        if (dueCmp !== 0) return dueCmp;
      }
      if (activeView.type === 'reminders') {
        const remCmp = (a.reminderAt || '9999-99-99').localeCompare(b.reminderAt || '9999-99-99');
        if (remCmp !== 0) return remCmp;
      }
      if (activeView.type !== 'trash' && activeView.type !== 'archived') {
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
      if (sortBy === 'created_desc') return b.createdAt.localeCompare(a.createdAt);
      if (sortBy === 'length_desc') return b.contentText.length - a.contentText.length;
      return a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' });
    });
  }, [vault.notes, activeView, inboxNotebookId, searchQuery, quickFilter, sortBy, recentIds]);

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

  // Desktop draggable dividers for sidebar & list widths
  function startResize(which: 'sidebar' | 'list', startX: number) {
    const initialWidth =
      which === 'sidebar' ? prefsRef.current.sidebarWidth : prefsRef.current.listWidth;
    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientX - startX;
      if (which === 'sidebar') {
        const nextW = Math.max(200, Math.min(360, initialWidth + delta));
        setPrefs((p) => ({ ...p, sidebarWidth: nextW }));
      } else {
        const nextW = Math.max(260, Math.min(520, initialWidth + delta));
        setPrefs((p) => ({ ...p, listWidth: nextW }));
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      saveUserPreferences(prefsRef.current);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  function mapFirebaseAuthError(err: unknown): string {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'E-mail ou senha incorretos.';
      case 'auth/email-already-in-use':
        return 'Já existe uma conta cadastrada com este e-mail.';
      case 'auth/weak-password':
        return 'A senha deve ter pelo menos 6 caracteres.';
      case 'auth/invalid-email':
        return 'Endereço de e-mail inválido.';
      case 'auth/operation-not-allowed':
        return 'O login por E-mail/Senha ainda não foi ativado no Firebase Console (Authentication → Sign-in method → E-mail/senha).';
      case 'auth/too-many-requests':
        return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
      case 'auth/network-request-failed':
        return 'Sem conexão com a internet no momento.';
      default:
        return err instanceof Error ? err.message : 'Não foi possível concluir a autenticação.';
    }
  }

  async function handleSignInGoogle() {
    setCloudBannerError(null);
    unlockedViaBiometricsRef.current = false;
    try {
      await signInWithPopup(auth, googleProvider);
      if (hasPrivacyPin()) {
        setIsPinLocked(true);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Falha no login Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setCloudBannerError(
          'Não foi possível conectar o Google para sincronizar. Verifique se os popups estão permitidos e se o domínio está autorizado no Firebase.'
        );
      }
    }
  }

  // "Esqueci o PIN": provar identidade na conta dele para criar um PIN novo.
  // Não é entrada de um clique: o Google pede login de novo (senha da conta)
  // e, mesmo confirmado, só libera criar o PIN — as notas abrem depois disso.
  async function handleRecoverPinWithGoogle() {
    setCloudBannerError(null);
    unlockedViaBiometricsRef.current = false;
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'login' });
    try {
      await signInWithPopup(auth, provider);
      setPinRecoveryVerified(true);
      setIsPinLocked(true);
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg.includes('popup-closed-by-user')) {
        throw new Error('Confirmação cancelada. Seu PIN continua o mesmo.');
      }
      throw new Error(
        'Não foi possível confirmar sua identidade com o Google. Verifique se os popups estão permitidos.'
      );
    }
  }

  async function handleRecoverPinWithEmail(email: string, password: string) {
    setCloudBannerError(null);
    unlockedViaBiometricsRef.current = false;
    try {
      await signInWithEmailAndPassword(auth, email, password);
      setPinRecoveryVerified(true);
      setIsPinLocked(true);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  }

  async function handleResetPinAfterRecovery(pin: string) {
    await handleSavePinConfig(pin);
    setPinRecoveryVerified(false);
    try {
      sessionStorage.setItem(LOCAL_ENTRY_KEY, '1');
    } catch {
      // Ignore storage failures
    }
    setLocalSessionAllowed(true);
    setIsPinLocked(false);
    setActionToast('PIN novo salvo! Ele vale neste aparelho e na sua conta.');
  }

  async function handleSignInWithEmail(
    email: string,
    password: string,
    rememberBiometrics: boolean
  ) {
    setCloudBannerError(null);
    unlockedViaBiometricsRef.current = false;
    try {
      await signInWithEmailAndPassword(auth, email, password);
      if (hasPrivacyPin()) {
        setIsPinLocked(true);
      }
      if (rememberBiometrics) {
        try {
          if (!hasBiometricEnrollment()) {
            await enrollBiometrics(email);
          }
          await saveBiometricLoginCredentials(email, password);
        } catch {
          // Do not block email login if user cancels biometric enrollment
        }
      }
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  }

  async function handleRegisterWithEmail(
    email: string,
    password: string,
    rememberBiometrics: boolean
  ) {
    setCloudBannerError(null);
    unlockedViaBiometricsRef.current = false;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (hasPrivacyPin()) {
        setIsPinLocked(true);
      }
      await sendEmailVerification(cred.user).catch(() => {});
      if (rememberBiometrics) {
        try {
          if (!hasBiometricEnrollment()) {
            await enrollBiometrics(email);
          }
          await saveBiometricLoginCredentials(email, password);
        } catch {
          // Do not block registration if user cancels biometric enrollment
        }
      }
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  }

  async function handleResetPassword(email: string) {
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  }

  async function handlePinEnter(pin: string) {
    setCloudBannerError(null);
    const ok = await verifyPrivacyPin(pin);
    if (!ok) {
      throw new Error('PIN incorreto. Tente novamente.');
    }
    try {
      sessionStorage.setItem(LOCAL_ENTRY_KEY, '1');
    } catch {
      // Ignore storage failures
    }
    setIsPinLocked(false);
    setLocalSessionAllowed(true);
  }

  async function handleCreatePinAndEnter(pin: string) {
    setCloudBannerError(null);
    await savePrivacyPin(pin);
    try {
      sessionStorage.setItem(LOCAL_ENTRY_KEY, '1');
    } catch {
      // Ignore storage failures
    }
    setIsPinLocked(false);
    setLocalSessionAllowed(true);
    setActionToast('PIN salvo! Nas próximas aberturas você já pode entrar direto com ele.');
  }

  async function handleSavePinConfig(pin: string) {
    const hash = await savePrivacyPin(pin);
    if (user) {
      lastSyncedCloudHashRef.current = hash;
      await saveFirestoreSecurityPin(user.uid, hash);
      setHasCloudPin(true);
    }
  }

  async function handleRemovePinConfig() {
    clearPrivacyPin();
    if (user) {
      lastSyncedCloudHashRef.current = null;
      await deleteFirestoreSecurityPin(user.uid);
      setHasCloudPin(false);
    }
    setIsPinLocked(false);
  }

  async function handleBiometricEnter() {
    setCloudBannerError(null);
    if (hasBiometricEnrollment()) {
      const ok = await verifyBiometrics();
      if (!ok) {
        throw new Error('Verificação biométrica cancelada ou não reconhecida.');
      }
      unlockedViaBiometricsRef.current = true;
      setIsPinLocked(false);
      if (hasBiometricLoginCredentials()) {
        const creds = await unlockBiometricLoginCredentials().catch(() => null);
        if (creds) {
          try {
            await signInWithEmailAndPassword(auth, creds.email, creds.password);
            return;
          } catch (err) {
            unlockedViaBiometricsRef.current = false;
            throw new Error(mapFirebaseAuthError(err));
          }
        }
      }
      try {
        sessionStorage.setItem(LOCAL_ENTRY_KEY, '1');
      } catch {
        // Ignore storage failures
      }
      setLocalSessionAllowed(true);
      return;
    }

    await enrollBiometrics('Usuário NotaViva');
    try {
      sessionStorage.setItem(LOCAL_ENTRY_KEY, '1');
    } catch {
      // Ignore storage failures
    }
    unlockedViaBiometricsRef.current = true;
    setIsPinLocked(false);
    setLocalSessionAllowed(true);
    setActionToast('Biometria ativada neste aparelho!');
  }

  async function handleSignOut() {
    unlockedViaBiometricsRef.current = false;
    setPinRecoveryVerified(false);
    await signOut(auth);
    try {
      sessionStorage.removeItem(LOCAL_ENTRY_KEY);
    } catch {
      // Ignore storage failures
    }
    setLocalSessionAllowed(false);
    setIsPinLocked(hasPrivacyPin());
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
        isArchived: Boolean(noteToSave.isArchived),
        isLocked: Boolean(noteToSave.isLocked),
        isTrashed: noteToSave.isTrashed,
        dueDate: noteToSave.dueDate ?? null,
        reminderAt: noteToSave.reminderAt ?? null,
        recurrence: noteToSave.recurrence ?? null,
        priority: noteToSave.priority ?? null,
        wordGoal: noteToSave.wordGoal ?? null,
        bgColor: noteToSave.bgColor ?? null,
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

  async function ensureTargetNotebookId(now: string): Promise<string | null> {
    if (activeView.type === 'notebook') return activeView.notebookId;
    if (activeView.type === 'inbox' && inboxNotebookId) return inboxNotebookId;
    if (vault.notebooks[0]?.id) return vault.notebooks[0].id;

    const fallbackNb: Notebook = {
      id: `nb-${crypto.randomUUID().slice(0, 8)}`,
      name: 'Pessoal',
      color: '#16a34a',
      createdAt: now,
      updatedAt: now,
    };
    if (user) {
      try {
        await createFirestoreNotebook(user.uid, fallbackNb);
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
        return null;
      }
    } else {
      setVault((prev) => {
        const next = { ...prev, notebooks: [fallbackNb, ...prev.notebooks] };
        saveLocalVault(next);
        return next;
      });
    }
    return fallbackNb.id;
  }

  async function createAndPersistNote(noteObj: Note, startEditing = true) {
    if (activeView.type === 'trash' || activeView.type === 'archived') {
      setActiveView({ type: 'all' });
    }
    editingNoteIdRef.current = startEditing ? noteObj.id : null;
    setSelectedNoteId(noteObj.id);
    setIsEditing(startEditing);
    setMobileShowEditor(true);
    setSaveState('saving');

    if (user) {
      try {
        await createFirestoreNote(user.uid, noteObj);
        setSaveState('saved');
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    setVault((prev) => {
      const nextVault: VaultData = {
        ...prev,
        notes: [noteObj, ...prev.notes],
        lastSyncedAt: noteObj.updatedAt,
      };
      saveLocalVault(nextVault);
      return nextVault;
    });

    try {
      const res = await fetch(`${getApiBase()}/api/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(noteObj),
      });
      if (!res.ok) throw new Error('Create note failed');
      setSaveState('saved');
    } catch {
      setSaveState('offline');
    }
  }

  function getMinOrderIndex(): number {
    const orderValues = vault.notes
      .map((n) => n.orderIndex)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    return orderValues.length > 0 ? Math.min(...orderValues) : 10;
  }

  async function handleCreateNote(templateId: NoteTemplateId | string = 'blank') {
    const now = new Date().toISOString();
    const customMatch = customTemplates.find((t) => t.id === templateId);
    const tpl = customMatch || getNoteTemplate(templateId as NoteTemplateId);
    const resolvedTitle = applyTemplateVariables(tpl.defaultTitle, tpl.defaultTitle);
    const resolvedHtml = applyTemplateVariables(tpl.contentHtml, resolvedTitle, {
      escapeForHtml: true,
    });
    const cleanHtml = sanitizeHtml(resolvedHtml);
    const plainText = htmlToPlainText(cleanHtml);
    const targetNotebookId = await ensureTargetNotebookId(now);
    if (!targetNotebookId) return;

    const mergedTags =
      activeView.type === 'tag'
        ? Array.from(new Set([...tpl.tags, activeView.tag]))
        : [...tpl.tags];

    const newNote: Note = {
      id: `note-${crypto.randomUUID()}`,
      notebookId: targetNotebookId,
      title: resolvedTitle,
      contentHtml: cleanHtml,
      contentText: plainText,
      tags: mergedTags,
      isFavorite: activeView.type === 'favorites',
      isTrashed: false,
      hasChecklist: tpl.hasChecklist,
      orderIndex: getMinOrderIndex() - 10,
      createdAt: now,
      updatedAt: now,
    };

    await createAndPersistNote(newNote, true);
  }

  function handleDismissWelcomeModal() {
    markWelcomeModalSeen();
    setShowWelcomeModal(false);
  }

  async function handleCreateWelcomeSampleNote() {
    markWelcomeModalSeen();
    setShowWelcomeModal(false);

    const now = new Date().toISOString();
    const targetNotebookId = await ensureTargetNotebookId(now);
    if (!targetNotebookId) return;

    const rawHtml = `
      <h1>Guia rápido do NotaViva</h1>
      <p>Use este espaço para organizar ideias, listas, reuniões e lembretes com sincronização automática.</p>
      <ul>
        <li><strong>Criar e editar:</strong> clique em <em>+ Nova Nota</em> ou pressione <strong>Alt+N</strong>.</li>
        <li><strong>Organizar:</strong> adicione etiquetas (<code>#trabalho</code>, <code>#pessoal</code>) e fixe as notas mais importantes.</li>
        <li><strong>Buscar rápido:</strong> use a barra de pesquisa ou <strong>Ctrl+K</strong> para encontrar qualquer anotação.</li>
      </ul>
      <div class="nv-todo" data-checked="false"><label><input type="checkbox" /> <span>Personalizar meu primeiro caderno</span></label></div>
      <div class="nv-todo" data-checked="false"><label><input type="checkbox" /> <span>Testar a busca por etiquetas</span></label></div>
      <div class="nv-todo" data-checked="false"><label><input type="checkbox" /> <span>Conectar conta Google para sincronizar na nuvem</span></label></div>
    `;
    const cleanHtml = sanitizeHtml(rawHtml);

    const sampleNote: Note = {
      id: `note-${crypto.randomUUID()}`,
      notebookId: targetNotebookId,
      title: 'Nota de exemplo — Guia rápido do NotaViva',
      contentHtml: cleanHtml,
      contentText: htmlToPlainText(cleanHtml),
      tags: ['guia', 'exemplo'],
      isFavorite: false,
      isTrashed: false,
      hasChecklist: true,
      orderIndex: getMinOrderIndex() - 10,
      createdAt: now,
      updatedAt: now,
    };

    await createAndPersistNote(sampleNote, false);
    setActionToast('Nota de exemplo criada!');
  }

  async function handleOpenDailyNote() {
    const todayKey = getLocalDateKey();
    const expectedTitle = `Diário — ${todayKey}`;
    const existing = vault.notes.find(
      (n) => !n.isTrashed && n.title.trim() === expectedTitle
    );
    if (existing) {
      setActiveView({ type: 'all' });
      setSearchQuery('');
      setQuickFilter('none');
      setSelectedNoteId(existing.id);
      setIsEditing(false);
      setMobileShowEditor(true);
      setKanbanShowEditor(true);
      return;
    }

    const now = new Date().toISOString();
    const targetNotebookId = await ensureTargetNotebookId(now);
    if (!targetNotebookId) return;

    // Gather pending checklist items from the most recent prior daily note
    const previousDaily = vault.notes
      .filter(
        (n) =>
          !n.isTrashed &&
          (n.tags.includes('diario') || n.title.startsWith('Diário — ')) &&
          n.title.trim() !== expectedTitle
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

    let inheritedTodosHtml = '';
    let inheritedCount = 0;
    if (previousDaily?.contentHtml) {
      const parser = new DOMParser();
      const doc = parser.parseFromString(previousDaily.contentHtml, 'text/html');
      const uncheckedRows = Array.from(doc.querySelectorAll('.nv-todo')).filter((row) => {
        const cb = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
        return !(cb?.hasAttribute('checked') || row.getAttribute('data-checked') === 'true');
      });
      if (uncheckedRows.length > 0) {
        inheritedCount = uncheckedRows.length;
        inheritedTodosHtml = uncheckedRows.map((row) => row.outerHTML).join('');
      }
    }

    const formattedBr = new Date().toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    const rawHtml =
      `<h1>${formattedBr}</h1>` +
      `<h2>🎯 Foco de Hoje</h2><p>Escreva sua principal prioridade do dia...</p>` +
      `<h2>✅ Tarefas do Dia</h2>` +
      (inheritedTodosHtml ||
        `<div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Definir prioridades da manhã</span></div>`) +
      `<h2>📝 Anotações & Gratidão</h2><p><br></p>`;

    const cleanHtml = sanitizeHtml(rawHtml);
    const dailyNote: Note = {
      id: `note-${crypto.randomUUID()}`,
      notebookId: targetNotebookId,
      title: expectedTitle,
      contentHtml: cleanHtml,
      contentText: htmlToPlainText(cleanHtml),
      tags: ['diario'],
      isFavorite: false,
      isTrashed: false,
      hasChecklist: true,
      orderIndex: getMinOrderIndex() - 10,
      createdAt: now,
      updatedAt: now,
    };

    await createAndPersistNote(dailyNote, true);
    if (inheritedCount > 0) {
      setActionToast(
        `Nota de Hoje criada com ${inheritedCount} tarefa(s) pendente(s) herdada(s)!`
      );
    }
  }

  async function handleCreateInKanbanColumn(colPatch: {
    priority?: NotePriority | null;
    statusTag?: KanbanStatusKey;
  }) {
    const now = new Date().toISOString();
    const targetNotebookId = await ensureTargetNotebookId(now);
    if (!targetNotebookId) return;

    const tags = colPatch.statusTag ? [colPatch.statusTag] : [];
    const newNote: Note = {
      id: `note-${crypto.randomUUID()}`,
      notebookId: targetNotebookId,
      title: 'Novo cartão',
      contentHtml: '<p></p>',
      contentText: '',
      tags,
      priority: colPatch.priority ?? null,
      isFavorite: false,
      isTrashed: false,
      hasChecklist: false,
      orderIndex: getMinOrderIndex() - 10,
      createdAt: now,
      updatedAt: now,
    };
    setKanbanShowEditor(true);
    await createAndPersistNote(newNote, true);
  }

  async function handleCreateFromClipboard() {
    try {
      const raw = await navigator.clipboard.readText();
      if (!raw.trim()) {
        setActionToast('A área de transferência está vazia.');
        return;
      }
      const now = new Date().toISOString();
      const targetNotebookId = await ensureTargetNotebookId(now);
      if (!targetNotebookId) return;
      const lines = raw.trim().split(/\r?\n/);
      const title = lines[0].slice(0, 80).trim() || 'Nota da área de transferência';
      const { html, hasChecklist } = importedTextToHtml(raw, false);
      const cleanHtml = sanitizeHtml(html);

      await createAndPersistNote(
        {
          id: `note-${crypto.randomUUID()}`,
          notebookId: targetNotebookId,
          title,
          contentHtml: cleanHtml,
          contentText: htmlToPlainText(cleanHtml),
          tags: ['captura'],
          isFavorite: false,
          isTrashed: false,
          hasChecklist,
          orderIndex: getMinOrderIndex() - 10,
          createdAt: now,
          updatedAt: now,
        },
        true
      );
      setActionToast('Nota criada com o texto copiado!');
    } catch {
      setActionToast('Permita o acesso à área de transferência no navegador para capturar notas.');
    }
  }

  async function handleConvertScratchpadToNote(text: string) {
    const cleanText = text.trim();
    if (!cleanText) return;
    const now = new Date().toISOString();
    const targetNotebookId = await ensureTargetNotebookId(now);
    if (!targetNotebookId) return;
    const firstLine = cleanText.split(/\r?\n/)[0]?.slice(0, 70).trim() || 'Rascunho convertido';
    const { html, hasChecklist } = importedTextToHtml(cleanText, false);
    const cleanHtml = sanitizeHtml(html);

    await createAndPersistNote(
      {
        id: `note-${crypto.randomUUID()}`,
        notebookId: targetNotebookId,
        title: firstLine,
        contentHtml: cleanHtml,
        contentText: htmlToPlainText(cleanHtml),
        tags: ['rascunho'],
        isFavorite: false,
        isTrashed: false,
        hasChecklist,
        orderIndex: getMinOrderIndex() - 10,
        createdAt: now,
        updatedAt: now,
      },
      true
    );
  }

  function handleSaveNoteAsTemplate(sourceNote: Note) {
    const tpl: CustomUserTemplate = {
      id: `custom-${crypto.randomUUID().slice(0, 8)}`,
      label: sourceNote.title.trim().slice(0, 32) || 'Modelo pessoal',
      description: 'Modelo salvo por você',
      defaultTitle: sourceNote.title.trim() || 'Nova nota',
      tags: [...sourceNote.tags],
      hasChecklist: sourceNote.hasChecklist,
      contentHtml: sanitizeHtml(sourceNote.contentHtml),
    };
    setCustomTemplates(saveCustomTemplate(tpl));
    setActionToast(`Modelo "${tpl.label}" salvo em + Modelos!`);
  }

  async function handleCreateNotebook(
    name: string,
    color: string,
    parentId?: string | null
  ) {
    const now = new Date().toISOString();
    const newNb: Notebook = {
      id: `nb-${crypto.randomUUID().slice(0, 8)}`,
      name,
      color,
      icon: '',
      isPinned: false,
      parentId: parentId || null,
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

  async function handleUpdateNotebookFull(
    id: string,
    name: string,
    color: string,
    icon: string,
    isPinned: boolean,
    parentId: string | null = null
  ) {
    const now = new Date().toISOString();
    const cleanParentId = parentId && parentId !== id ? parentId : null;

    if (user) {
      try {
        await updateFirestoreNotebook(user.uid, id, name, color, icon, isPinned, cleanParentId);
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    setVault((prev) => {
      const nextVault: VaultData = {
        ...prev,
        notebooks: prev.notebooks.map((nb) =>
          nb.id === id
            ? { ...nb, name, color, icon, isPinned, parentId: cleanParentId, updatedAt: now }
            : nb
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
        body: JSON.stringify({ name, color, icon, isPinned, parentId: cleanParentId }),
      });
    } catch {
      setSaveState('offline');
    }
  }

  async function handleDuplicateNotebook(id: string) {
    const sourceNb = vault.notebooks.find((nb) => nb.id === id);
    if (!sourceNb) return;
    const now = new Date().toISOString();
    const copyNb: Notebook = {
      id: `nb-${crypto.randomUUID().slice(0, 8)}`,
      name: `${sourceNb.name} (cópia)`,
      color: sourceNb.color,
      icon: sourceNb.icon || '',
      isPinned: false,
      createdAt: now,
      updatedAt: now,
    };

    const sourceNotes = vault.notes.filter((n) => n.notebookId === id && !n.isTrashed);
    const minOrder = getMinOrderIndex();
    const copyNotes: Note[] = sourceNotes.map((n, idx) => ({
      ...n,
      id: `note-${crypto.randomUUID()}`,
      notebookId: copyNb.id,
      isPinned: false,
      orderIndex: minOrder - (idx + 1) * 10,
      createdAt: now,
      updatedAt: now,
    }));

    setActiveView({ type: 'notebook', notebookId: copyNb.id });

    if (user) {
      try {
        await createFirestoreNotebook(user.uid, copyNb);
        await Promise.all(copyNotes.map((cn) => createFirestoreNote(user.uid, cn)));
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    setVault((prev) => {
      const nextVault: VaultData = {
        ...prev,
        notebooks: [...prev.notebooks, copyNb],
        notes: [...copyNotes, ...prev.notes],
        lastSyncedAt: now,
      };
      saveLocalVault(nextVault);
      return nextVault;
    });

    try {
      await fetch(`${getApiBase()}/api/notebooks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(copyNb),
      });
      await Promise.all(
        copyNotes.map((cn) =>
          fetch(`${getApiBase()}/api/notes`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(cn),
          })
        )
      );
    } catch {
      setSaveState('offline');
    }
    setActionToast(`Caderno "${sourceNb.name}" duplicado!`);
  }

  async function handleDeleteNotebook(id: string) {
    if (vault.notebooks.length <= 1) return;
    const now = new Date().toISOString();
    const childNotebookIds = vault.notebooks
      .filter((nb) => nb.parentId === id)
      .map((nb) => nb.id);
    const remaining = vault.notebooks
      .filter((nb) => nb.id !== id)
      .map((nb) => (nb.parentId === id ? { ...nb, parentId: null, updatedAt: now } : nb));
    const fallbackId = remaining[0].id;
    const affectedNotes = vault.notes.filter((n) => n.notebookId === id);

    if (activeView.type === 'notebook' && activeView.notebookId === id) {
      setActiveView({ type: 'all' });
    }

    if (user) {
      try {
        await deleteFirestoreNotebook(
          user.uid,
          id,
          affectedNotes,
          fallbackId,
          childNotebookIds
        );
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    setVault((prev) => {
      const nextVault: VaultData = {
        ...prev,
        notebooks: prev.notebooks
          .filter((nb) => nb.id !== id)
          .map((nb) => (nb.parentId === id ? { ...nb, parentId: null, updatedAt: now } : nb)),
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

  async function handleRenameTagGlobal(oldTag: string, newTag: string) {
    const cleanNew = newTag.trim().replace(/^#/, '').slice(0, 40);
    if (!cleanNew || cleanNew === oldTag) return;
    const now = new Date().toISOString();
    const updates: Array<{ id: string; tags: string[] }> = [];
    const updatedNotesForApi: Note[] = [];

    setVault((prev) => {
      const nextNotes = prev.notes.map((n) => {
        if (!n.tags.includes(oldTag)) return n;
        const nextTags = Array.from(new Set(n.tags.map((t) => (t === oldTag ? cleanNew : t))));
        updates.push({ id: n.id, tags: nextTags });
        const merged = { ...n, tags: nextTags, updatedAt: now };
        updatedNotesForApi.push(merged);
        return merged;
      });
      const nextVault: VaultData = { ...prev, notes: nextNotes, lastSyncedAt: now };
      if (!user) saveLocalVault(nextVault);
      return nextVault;
    });

    if (activeView.type === 'tag' && activeView.tag === oldTag) {
      setActiveView({ type: 'tag', tag: cleanNew });
    }

    if (user) {
      try {
        await batchUpdateFirestoreTags(user.uid, updates);
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    try {
      await Promise.all(
        updatedNotesForApi.map((n) =>
          fetch(`${getApiBase()}/api/notes/${encodeURIComponent(n.id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(n),
          })
        )
      );
    } catch {
      setSaveState('offline');
    }
  }

  async function handleDeleteTagGlobal(tagToRemove: string) {
    const now = new Date().toISOString();
    const updates: Array<{ id: string; tags: string[] }> = [];
    const updatedNotesForApi: Note[] = [];

    setVault((prev) => {
      const nextNotes = prev.notes.map((n) => {
        if (!n.tags.includes(tagToRemove)) return n;
        const nextTags = n.tags.filter((t) => t !== tagToRemove);
        updates.push({ id: n.id, tags: nextTags });
        const merged = { ...n, tags: nextTags, updatedAt: now };
        updatedNotesForApi.push(merged);
        return merged;
      });
      const nextVault: VaultData = { ...prev, notes: nextNotes, lastSyncedAt: now };
      if (!user) saveLocalVault(nextVault);
      return nextVault;
    });

    if (activeView.type === 'tag' && activeView.tag === tagToRemove) {
      setActiveView({ type: 'all' });
    }

    if (user) {
      try {
        await batchUpdateFirestoreTags(user.uid, updates);
      } catch (err) {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }

    try {
      await Promise.all(
        updatedNotesForApi.map((n) =>
          fetch(`${getApiBase()}/api/notes/${encodeURIComponent(n.id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(n),
          })
        )
      );
    } catch {
      setSaveState('offline');
    }
  }

  async function applyBatchPatch(
    ids: string[],
    patch: Partial<Pick<Note, 'notebookId' | 'isFavorite' | 'isPinned' | 'isArchived' | 'isLocked' | 'isTrashed' | 'priority'>>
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

  async function handleBatchPin(ids: string[]) {
    await applyBatchPatch(ids, { isPinned: true });
    setActionToast(`${ids.length} notas fixadas no topo.`);
  }

  async function handleBatchPriority(ids: string[], priority: NotePriority | null) {
    await applyBatchPatch(ids, { priority });
    setActionToast(priority ? `Prioridade aplicada em ${ids.length} notas.` : `Prioridade removida de ${ids.length} notas.`);
  }

  async function handleBatchArchive(ids: string[], archive: boolean) {
    await applyBatchPatch(ids, { isArchived: archive, ...(archive ? { isPinned: false } : {}) });
    setActionToast(
      archive ? `${ids.length} notas arquivadas.` : `${ids.length} notas restauradas do arquivo.`
    );
  }

  async function handleBatchMerge(ids: string[]) {
    if (ids.length < 2) return;
    const idSet = new Set(ids);
    const orderedSources = filteredNotes.filter((n) => idSet.has(n.id));
    if (orderedSources.length < 2) return;

    const now = new Date().toISOString();
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const combinedHtml = orderedSources
      .map(
        (n) =>
          `<h2>${esc(n.title.trim() || 'Nota sem título')}</h2>${n.contentHtml || '<p></p>'}<hr />`
      )
      .join('');
    const cleanHtml = sanitizeHtml(combinedHtml);
    const mergedTags = Array.from(
      new Set(['mesclada', ...orderedSources.flatMap((n) => n.tags)])
    ).slice(0, 20);

    const mergedNote: Note = {
      id: `note-${crypto.randomUUID()}`,
      notebookId: orderedSources[0].notebookId,
      title: `Mescla: ${orderedSources[0].title.trim() || 'Notas combinadas'} (+${orderedSources.length - 1})`,
      contentHtml: cleanHtml,
      contentText: htmlToPlainText(cleanHtml),
      tags: mergedTags,
      isFavorite: false,
      isTrashed: false,
      hasChecklist: cleanHtml.includes('type="checkbox"') || cleanHtml.includes("type='checkbox'"),
      orderIndex: getMinOrderIndex() - 10,
      createdAt: now,
      updatedAt: now,
    };

    await createAndPersistNote(mergedNote, false);
    setActionToast(`${orderedSources.length} notas combinadas em uma nova nota!`);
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

  async function deleteTrashIds(trashedIds: string[]) {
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

  async function handleEmptyTrash() {
    const trashedIds = vault.notes.filter((n) => n.isTrashed).map((n) => n.id);
    await deleteTrashIds(trashedIds);
  }

  async function handleEmptyOldTrash() {
    const oldIds = vault.notes
      .filter((n) => n.isTrashed && getDaysSince(n.updatedAt) >= 30)
      .map((n) => n.id);
    if (oldIds.length === 0) {
      setActionToast('Nenhuma nota com mais de 30 dias na lixeira.');
      return;
    }
    await deleteTrashIds(oldIds);
    setActionToast(`${oldIds.length} notas antigas removidas permanentemente.`);
  }

  async function handleDuplicateNote(sourceId: string) {
    const source = vault.notes.find((n) => n.id === sourceId);
    if (!source) return;
    const now = new Date().toISOString();
    const duplicated: Note = {
      id: `note-${crypto.randomUUID()}`,
      notebookId: source.notebookId,
      title: `${source.title.trim() || 'Nota sem título'} (cópia)`,
      contentHtml: source.contentHtml,
      contentText: source.contentText,
      tags: [...source.tags],
      isFavorite: false,
      isPinned: false,
      isArchived: Boolean(source.isArchived),
      isLocked: false,
      isTrashed: false,
      hasChecklist: source.hasChecklist,
      orderIndex: getMinOrderIndex() - 10,
      createdAt: now,
      updatedAt: now,
    };

    await createAndPersistNote(duplicated, true);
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
    const fileArray = Array.from(files).slice(0, 100);
    if (fileArray.length === 0) return;

    const now = new Date().toISOString();
    const imported = await parseUniversalImportFiles(fileArray);
    if (imported.notes.length === 0) {
      setActionToast('Nenhuma nota compatível foi encontrada nos arquivos.');
      return;
    }

    const usesOnlySyntheticFallbackNb =
      imported.notebooks.length === 1 &&
      imported.notebooks[0].id.startsWith('nb-imp-') &&
      !imported.notes.some((n) => n.tags.includes('google-keep') || n.tags.includes('whatsapp'));

    if (usesOnlySyntheticFallbackNb) {
      const targetNotebookId = await ensureTargetNotebookId(now);
      if (!targetNotebookId) return;
      const minOrder = getMinOrderIndex();
      const createdNotes: Note[] = imported.notes.map((n, idx) => ({
        ...n,
        notebookId: targetNotebookId,
        orderIndex: minOrder - (idx + 1) * 10,
      }));

      if (activeView.type === 'trash' || activeView.type === 'archived') {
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
          setActionToast(`${createdNotes.length} nota(s) importada(s)!`);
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
      setActionToast(`${createdNotes.length} nota(s) importada(s)!`);
      return;
    }

    await handleImportVault(imported);
    setSelectedNoteId(imported.notes[0].id);
    setIsEditing(false);
    setMobileShowEditor(true);
    setActionToast(`${imported.notes.length} nota(s) importada(s)!`);
  }

  function handleSelectInternalNote(targetId: string) {
    const target = vault.notes.find((n) => n.id === targetId);
    if (!target) return;
    if (target.isTrashed) {
      setActiveView({ type: 'trash' });
    } else if (target.isArchived) {
      setActiveView({ type: 'archived' });
    } else if (activeView.type !== 'all') {
      const hiddenInCurrentView =
        activeView.type === 'trash' ||
        activeView.type === 'archived' ||
        activeView.type === 'alltasks' ||
        (activeView.type === 'inbox' &&
          !((inboxNotebookId && target.notebookId === inboxNotebookId) || target.tags.includes('inbox'))) ||
        (activeView.type === 'notebook' && target.notebookId !== activeView.notebookId) ||
        (activeView.type === 'favorites' && !target.isFavorite) ||
        (activeView.type === 'tasks' && !target.hasChecklist) ||
        (activeView.type === 'due' && !target.dueDate) ||
        (activeView.type === 'reminders' && !target.reminderAt) ||
        (activeView.type === 'tag' && !target.tags.includes(activeView.tag));
      if (hiddenInCurrentView) {
        setActiveView({ type: 'all' });
      }
    }
    if (searchQuery) setSearchQuery('');
    setQuickFilter('none');
    setSelectedNoteId(targetId);
    setIsEditing(false);
    setMobileShowEditor(true);
  }

  function handleToggleTaskInNote(noteId: string, checkboxIndex: number, nextChecked: boolean) {
    const target = vault.notes.find((n) => n.id === noteId);
    if (!target || target.isLocked) return;
    const nextHtml = toggleChecklistItemInHtml(target.contentHtml, checkboxIndex, nextChecked);
    const nextText = htmlToPlainText(nextHtml);
    handleUpdateNote(noteId, {
      contentHtml: nextHtml,
      contentText: nextText,
      hasChecklist: nextHtml.includes('type="checkbox"') || nextHtml.includes("type='checkbox'"),
    });
  }

  const isCurrentSearchSaved = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q && quickFilter === 'none') return false;
    return savedSearches.some(
      (s) =>
        s.query.trim().toLowerCase() === q &&
        (s.quickFilter || 'none') === quickFilter &&
        JSON.stringify(s.view || { type: 'all' }) === JSON.stringify(activeView)
    );
  }, [savedSearches, searchQuery, quickFilter, activeView]);

  function handleSaveCurrentSearch() {
    const q = searchQuery.trim();
    if (!q && quickFilter === 'none') return;
    const quickLabels: Record<QuickSearchFilter, string> = {
      none: '',
      priority: 'Prioridade',
      image: 'Com imagem',
      link: 'Com link',
      untagged: 'Sem tag',
      today: 'Editadas hoje',
      overdue: 'Atrasadas',
    };
    const parts: string[] = [];
    if (q) parts.push(`"${q}"`);
    if (quickFilter !== 'none') parts.push(quickLabels[quickFilter]);
    const label = parts.join(' · ') || 'Busca salva';
    const nextList = saveSavedSearch({
      id: `ss-${crypto.randomUUID().slice(0, 8)}`,
      label,
      query: q,
      quickFilter,
      view: activeView,
    });
    setSavedSearches(nextList);
    setActionToast('Busca salva na barra lateral!');
  }

  function handleApplySavedSearch(item: SavedSearchItem) {
    setActiveView(item.view || { type: 'all' });
    setSearchQuery(item.query);
    setQuickFilter((item.quickFilter as QuickSearchFilter) || 'none');
    setIsEditing(false);
    setMobileShowEditor(false);
    setKanbanShowEditor(false);
  }

  function handleDeleteSavedSearch(id: string) {
    setSavedSearches(deleteSavedSearch(id));
  }

  const dueReminders = useMemo(() => {
    return vault.notes
      .filter((n) => {
        if (n.isTrashed || n.isArchived || !n.reminderAt) return false;
        const ts = new Date(n.reminderAt).getTime();
        if (Number.isNaN(ts) || ts > nowTick) return false;
        const key = `${n.id}:${n.reminderAt}`;
        return !dismissedReminderKeys.includes(key);
      })
      .sort((a, b) => (a.reminderAt || '').localeCompare(b.reminderAt || ''));
  }, [vault.notes, nowTick, dismissedReminderKeys]);

  // Lembrete vencido também avisa pelo navegador (uma vez por lembrete).
  // Com o aplicativo bloqueado, a notificação é genérica, sem título/texto.
  useEffect(() => {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    for (const note of dueReminders) {
      if (!note.reminderAt) continue;
      const key = `${note.id}:${note.reminderAt}`;
      let already = notifiedReminderKeysRef.current.has(key);
      try {
        const stored = JSON.parse(localStorage.getItem('notaviva_notified_reminders_v1') || '[]') as string[];
        already = already || stored.includes(key);
        if (!already) {
          localStorage.setItem(
            'notaviva_notified_reminders_v1',
            JSON.stringify([...stored, key].slice(-80))
          );
        }
      } catch {
        // Sem armazenamento, a memória da sessão ainda evita repetir.
      }
      if (already) continue;
      notifiedReminderKeysRef.current.add(key);
      try {
        const notification = new Notification(
          isPinLocked ? '⏰ Você tem um lembrete' : `⏰ ${note.title.trim() || 'Lembrete do NotaViva'}`,
          {
            body: isPinLocked
              ? 'Desbloqueie o NotaViva para ver.'
              : 'Toque para abrir a nota no NotaViva.',
            tag: `notaviva-reminder-${key}`,
          }
        );
        notification.onclick = () => {
          window.focus();
          if (!isPinLocked) handleSelectInternalNote(note.id);
          notification.close();
        };
      } catch {
        // A faixa interna do lembrete continua visível.
      }
    }
    // handleSelectInternalNote é estável o bastante para este aviso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dueReminders, isPinLocked]);

  function handleSnoozeReminder(note: Note, minutes = 60) {
    const next = minutes === -1
      ? (() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d; })()
      : new Date(Date.now() + minutes * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const localIso = `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(
      next.getDate()
    )}T${pad(next.getHours())}:${pad(next.getMinutes())}`;
    handleUpdateNote(note.id, { reminderAt: localIso });
    setActionToast(minutes === -1 ? 'Lembrete adiado para amanhã às 9h.' : minutes === 10 ? 'Lembrete adiado em 10 minutos.' : 'Lembrete adiado em 1 hora.');
  }

  function handleCompleteReminder(note: Note) {
    handleUpdateNote(note.id, { reminderAt: null });
    setActionToast('Lembrete concluído.');
  }

  function handleDismissReminder(note: Note) {
    if (!note.reminderAt) return;
    const key = `${note.id}:${note.reminderAt}`;
    setDismissedReminderKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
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

  const quickCommands = useMemo<QuickCommandItem[]>(
    () => [
      {
        id: 'new-note',
        label: 'Nova nota em branco',
        hint: 'Criar nota',
        run: () => handleCreateNote('blank'),
      },
      {
        id: 'daily-note',
        label: 'Abrir / Criar Nota de Hoje',
        hint: 'Diário automático',
        run: () => handleOpenDailyNote(),
      },
      {
        id: 'kanban-view',
        label:
          prefs.viewLayout === 'kanban' ? 'Voltar para Lista de Notas' : 'Abrir Quadro Kanban',
        hint: 'Visualização',
        run: () => {
          setKanbanShowEditor(false);
          updatePrefs({ viewLayout: prefs.viewLayout === 'kanban' ? 'list' : 'kanban' });
        },
      },
      {
        id: 'knowledge-graph',
        label: 'Abrir Grafo de Conhecimento',
        hint: 'Mapa de conexões',
        run: () => setIsKnowledgeGraphOpen(true),
      },
      {
        id: 'presentation',
        label: 'Apresentar nota atual como Slides',
        hint: 'Tela cheia',
        run: () => {
          if (selectedNote) setIsPresentationOpen(true);
        },
      },
      {
        id: 'scratchpad',
        label: 'Abrir Rascunho Rápido',
        hint: 'Bloco flutuante',
        run: () => setIsScratchpadOpen(true),
      },
      {
        id: 'open-inbox',
        label: 'Ir para Caixa de entrada',
        hint: 'Notas principais',
        run: () => {
          setActiveView({ type: 'inbox' });
          setIsEditing(false);
          setMobileShowEditor(false);
          setKanbanShowEditor(false);
        },
      },
      {
        id: 'import-apps',
        label: 'Importar do Keep, WhatsApp, Evernote ou Notion',
        hint: '.json / .txt / .enex / .zip',
        run: () => {
          setDesktopModalTab('import');
          setIsDesktopModalOpen(true);
        },
      },
      {
        id: 'toggle-theme',
        label: activeTheme.mode === 'dark' ? 'Mudar para Tema Claro' : 'Mudar para Tema Escuro',
        hint: 'Aparência',
        run: () =>
          updatePrefs(
            activeTheme.mode === 'dark'
              ? { themeId: 'claro-quente', themeMode: 'light' }
              : { themeId: 'escuro-verde', themeMode: 'dark' }
          ),
      },
      {
        id: 'toggle-simple-mode',
        label: prefs.simpleMode
          ? 'Ativar Modo Completo'
          : 'Ativar Modo Simples (Limpeza visual)',
        hint: 'Interface',
        run: () =>
          updatePrefs({
            simpleMode: !prefs.simpleMode,
            ...(!prefs.simpleMode && prefs.viewLayout === 'kanban' ? { viewLayout: 'list' } : {}),
          }),
      },
      {
        id: 'all-tasks',
        label: 'Abrir Todas as Tarefas (Checklist consolidada)',
        hint: 'Produtividade',
        run: () => {
          setActiveView({ type: 'alltasks' });
          setIsEditing(false);
          setMobileShowEditor(false);
          setKanbanShowEditor(false);
        },
      },
      {
        id: 'reminders-view',
        label: 'Ver Notas com Lembretes Programados',
        hint: 'Agenda',
        run: () => {
          setActiveView({ type: 'reminders' });
          setIsEditing(false);
          setMobileShowEditor(false);
          setKanbanShowEditor(false);
        },
      },
      {
        id: 'flashcards',
        label: 'Abrir Revisão em Flashcards',
        hint: 'Estudo ativo',
        run: () => setIsFlashcardsOpen(true),
      },
      {
        id: 'random-old-note',
        label: 'Abrir uma nota antiga aleatória',
        hint: 'Revisitar',
        run: () => {
          const pool = vault.notes.filter((n) => !n.isTrashed && !n.isArchived);
          if (!pool.length) return;
          const pick = pool[Math.floor(Math.random() * pool.length)];
          handleSelectInternalNote(pick.id);
        },
      },
      {
        id: 'open-welcome',
        label: 'Abrir guia de boas-vindas',
        hint: 'Ajuda',
        run: () => setShowWelcomeModal(true),
      },
    ],
    [prefs.viewLayout, activeTheme.mode, prefs.simpleMode, selectedNote, vault.notes]
  );

  const isCheckingCloudPin = Boolean(user && cloudPinCheckedForUid !== user.uid);

  const updateBar = updateAvailable ? (
    <div className="nv-update-bar fixed top-0 left-0 right-0 z-[70] px-4 py-2 text-xs font-semibold flex flex-wrap items-center justify-center gap-2 print:hidden">
      <span>Nova versão do NotaViva disponível — {APP_VERSION}</span>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new CustomEvent('notaviva:apply-update'))}
        className="px-3 py-1 rounded-lg font-bold"
      >
        Atualizar agora
      </button>
      <button
        type="button"
        onClick={() => setUpdateAvailable(false)}
        className="px-2 py-1 rounded-lg bg-transparent underline"
        style={{ backgroundColor: 'transparent', color: 'inherit' }}
      >
        Depois
      </button>
    </div>
  ) : null;

  if (!authReady) {
    return (
      <div className="h-[100dvh] w-full max-w-full overflow-x-hidden flex items-center justify-center nv-entry-bg">
        <div className="text-sm font-medium">Carregando NotaViva...</div>
      </div>
    );
  }

  if (!rawUser && !localSessionAllowed) {
    return (
      <>
        {updateBar}
        <EntryGateScreen
        onRecoverPinWithGoogle={handleRecoverPinWithGoogle}
        onRecoverPinWithEmail={handleRecoverPinWithEmail}
        onSignInEmail={handleSignInWithEmail}
        onRegisterEmail={handleRegisterWithEmail}
        onResetPassword={handleResetPassword}
        onPinEnter={handlePinEnter}
        onCreatePinAndEnter={handleCreatePinAndEnter}
        onBiometricEnter={handleBiometricEnter}
          errorMessage={cloudBannerError}
        />
      </>
    );
  }

  if (isPinLocked) {
    return (
      <>
        {updateBar}
        <PinLockScreen
        onUnlock={() => {
          setPinRecoveryVerified(false);
          setIsPinLocked(false);
        }}
        userEmail={rawUser?.email}
        onSignOut={rawUser ? handleSignOut : undefined}
        canResetPin={pinRecoveryVerified}
          onResetPin={handleResetPinAfterRecovery}
        />
      </>
    );
  }

  if (isCheckingCloudPin) {
    return (
      <div className="h-[100dvh] w-full max-w-full overflow-x-hidden flex items-center justify-center nv-entry-bg">
        <div className="text-sm font-medium">Verificando proteção da conta...</div>
      </div>
    );
  }

  if (rawUser && !rawUser.emailVerified && !localSessionAllowed) {
    return (
      <EmailVerificationScreen
        email={rawUser.email || ''}
        onCheckVerified={async () => {
          await rawUser.reload();
          if (auth.currentUser?.emailVerified) {
            await auth.currentUser.getIdToken(true);
            setEmailVerifiedTick((t) => t + 1);
            return true;
          }
          return false;
        }}
        onResendEmail={async () => {
          await sendEmailVerification(rawUser);
        }}
        onContinueLocal={() => {
          try {
            sessionStorage.setItem(LOCAL_ENTRY_KEY, '1');
          } catch {
            // Ignore storage failures
          }
          setLocalSessionAllowed(true);
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  if (!user && !localSessionAllowed) {
    return (
      <>
        {updateBar}
        <EntryGateScreen
        onRecoverPinWithGoogle={handleRecoverPinWithGoogle}
        onRecoverPinWithEmail={handleRecoverPinWithEmail}
        onSignInEmail={handleSignInWithEmail}
        onRegisterEmail={handleRegisterWithEmail}
        onResetPassword={handleResetPassword}
        onPinEnter={handlePinEnter}
        onCreatePinAndEnter={handleCreatePinAndEnter}
        onBiometricEnter={handleBiometricEnter}
          errorMessage={cloudBannerError}
        />
      </>
    );
  }

  if (isLoading) {
    return (
      <div className="h-[100dvh] w-full max-w-full overflow-x-hidden flex items-center justify-center bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400">
        <div className="text-sm font-medium">Carregando seus cadernos...</div>
      </div>
    );
  }

  return (
    <div
      className={`h-[100dvh] w-full max-w-full overflow-hidden flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 print:h-auto print:w-full print:overflow-visible print:bg-white print:text-slate-900 ${
        !prefs.printIncludeMeta ? 'nv-print-hide-meta' : ''
      } ${prefs.printHideDoneChecklist ? 'nv-print-hide-done' : ''}`}
    >
      {updateBar}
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

      {dueReminders.length > 0 && (
        <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/45 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-2 shrink-0 print:hidden">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="truncate">
              <strong>Lembrete:</strong> {dueReminders[0].title.trim() || 'Nota sem título'}
              {dueReminders.length > 1 ? ` (+${dueReminders.length - 1} pendente(s))` : ''}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleSelectInternalNote(dueReminders[0].id)}
              className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold"
            >
              Abrir nota
            </button>
            <button type="button" onClick={() => handleSnoozeReminder(dueReminders[0], 10)} className="px-2.5 py-1 rounded border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 font-medium">Adiar 10 min</button>
            <button type="button" onClick={() => handleSnoozeReminder(dueReminders[0], 60)} className="px-2.5 py-1 rounded border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 font-medium">Adiar 1h</button>
            <button type="button" onClick={() => handleSnoozeReminder(dueReminders[0], -1)} className="px-2.5 py-1 rounded border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 font-medium">Amanhã 9h</button>
            <button type="button" onClick={() => handleCompleteReminder(dueReminders[0])} className="px-2.5 py-1 rounded border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 font-medium">✓ Concluir</button>
            <button
              type="button"
              onClick={() => handleDismissReminder(dueReminders[0])}
              className="px-2 py-1 text-amber-700 dark:text-amber-300 hover:underline"
            >
              Dispensar
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 flex overflow-hidden print:block print:overflow-visible">
        {!isFocusMode && (
          <>
            <Sidebar
              widthPx={prefs.sidebarWidth}
              notebooks={vault.notebooks}
              notes={vault.notes}
              recentIds={recentIds}
              customTemplates={customTemplates}
              activeView={activeView}
              user={user}
              authReady={authReady}
              onSignInGoogle={handleSignInGoogle}
              onSignOut={handleSignOut}
              onSelectView={(view) => {
                setActiveView(view);
                setIsEditing(false);
                setMobileShowEditor(false);
                setKanbanShowEditor(false);
              }}
              onCreateNote={handleCreateNote}
              onDeleteCustomTemplate={(id) => setCustomTemplates(deleteCustomTemplate(id))}
              onCreateFromClipboard={handleCreateFromClipboard}
              onImportTextFiles={handleImportTextFiles}
              onCreateNotebook={handleCreateNotebook}
              onEditNotebookModal={(nb) => setEditingNotebook(nb)}
              onDeleteNotebook={handleDeleteNotebook}
              onOpenDesktopModal={(tab = 'android') => {
                setDesktopModalTab(tab);
                setIsDesktopModalOpen(true);
              }}
              onOpenShortcutsModal={() => setIsShortcutsOpen(true)}
              onLockOrConfigPin={() => setIsPinConfigOpen(true)}
              onOpenTagManager={() => setIsTagManagerOpen(true)}
              onOpenInsightsModal={(tab) => {
                setInsightsTab(tab);
                setIsInsightsOpen(true);
              }}
              onOpenScratchpad={() => setIsScratchpadOpen(true)}
              onOpenAppearanceModal={() => setIsAppearanceOpen(true)}
              onOpenWhatsNewModal={() => setIsWhatsNewOpen(true)}
              onOpenDailyNote={handleOpenDailyNote}
              onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
              onOpenKnowledgeGraph={() => setIsKnowledgeGraphOpen(true)}
              onOpenFlashcards={() => setIsFlashcardsOpen(true)}
              onOpenPonte={() => setIsPonteOpen(true)}
              savedSearches={savedSearches}
              onApplySavedSearch={handleApplySavedSearch}
              onDeleteSavedSearch={handleDeleteSavedSearch}
              onSyncNow={() => {
                if (!user) syncWithLocalOrSelfHostedServer();
              }}
              isSyncing={isSyncing}
              isDark={activeTheme.mode === 'dark'}
              simpleMode={prefs.simpleMode}
              onToggleSimpleMode={() =>
                updatePrefs({
                  simpleMode: !prefs.simpleMode,
                  ...(!prefs.simpleMode && prefs.viewLayout === 'kanban'
                    ? { viewLayout: 'list' }
                    : {}),
                })
              }
              onToggleTheme={() =>
                updatePrefs(
                  activeTheme.mode === 'dark'
                    ? { themeId: 'claro-quente', themeMode: 'light' }
                    : { themeId: 'escuro-verde', themeMode: 'dark' }
                )
              }
              isOpenMobile={isMobileSidebarOpen}
              onCloseMobile={() => setIsMobileSidebarOpen(false)}
            />
            <div
              role="separator"
              aria-orientation="vertical"
              onMouseDown={(e) => startResize('sidebar', e.clientX)}
              className="hidden lg:block w-1 cursor-col-resize hover:bg-emerald-500/40 active:bg-emerald-600/60 transition-colors shrink-0 print:hidden"
            />
          </>
        )}

        {activeView.type === 'alltasks' && !isFocusMode ? (
          <AllTasksPane
            notes={vault.notes}
            notebooks={vault.notebooks}
            onToggleTask={handleToggleTaskInNote}
            onOpenNote={(id) => {
              setActiveView({ type: 'tasks' });
              setSelectedNoteId(id);
              setIsEditing(false);
              setMobileShowEditor(true);
            }}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          />
        ) : prefs.viewLayout === 'kanban' && !prefs.simpleMode && !kanbanShowEditor && !isFocusMode ? (
          <KanbanBoard
            notes={filteredNotes}
            notebooks={vault.notebooks}
            selectedNoteId={selectedNoteId}
            onSelectNote={(id) => {
              if (id !== selectedNoteId) setIsEditing(false);
              setSelectedNoteId(id);
              setMobileShowEditor(true);
              setKanbanShowEditor(true);
            }}
            onUpdateNote={handleUpdateNote}
            onCreateInColumn={handleCreateInKanbanColumn}
            onChangeLayout={(layout) => {
              setKanbanShowEditor(false);
              updatePrefs({ viewLayout: layout });
            }}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          />
        ) : (
          <>
            {!isFocusMode && !(prefs.viewLayout === 'kanban' && !prefs.simpleMode) && (
              <>
                <div
                  className={`${
                    mobileShowEditor ? 'hidden md:flex' : 'flex'
                  } w-full md:w-auto h-full min-w-0 print:hidden`}
                >
                  <NoteListPane
                    widthPx={prefs.listWidth}
                    notes={filteredNotes}
                    notebooks={vault.notebooks}
                    activeView={activeView}
                    selectedNoteId={selectedNoteId}
                    searchQuery={searchQuery}
                    quickFilter={quickFilter}
                    sortBy={sortBy}
                    listDensity={prefs.listDensity}
                    privacyBlur={prefs.privacyBlur}
                    viewLayout={prefs.viewLayout}
                    simpleMode={prefs.simpleMode}
                    onToggleDensity={() =>
                      updatePrefs({
                        listDensity: prefs.listDensity === 'detailed' ? 'compact' : 'detailed',
                      })
                    }
                    onTogglePrivacyBlur={() => updatePrefs({ privacyBlur: !prefs.privacyBlur })}
                    onChangeViewLayout={(layout) => {
                      setKanbanShowEditor(false);
                      updatePrefs({ viewLayout: layout });
                    }}
                    onQuickFilterChange={setQuickFilter}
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
                    onSwipeTrash={(id) => handleMoveToTrash(id)}
                    onSwipeRestore={handleRestoreFromTrash}
                    onReorderNotes={handleReorderNotes}
                    onCreateNote={() => handleCreateNote('blank')}
                    onEmptyTrash={handleEmptyTrash}
                    onEmptyOldTrash={handleEmptyOldTrash}
                    onRestoreAllTrash={handleRestoreAllTrash}
                    onBatchMoveNotebook={handleBatchMoveNotebook}
                    onBatchFavorite={handleBatchFavorite}
                    onBatchPin={handleBatchPin}
                    onBatchPriority={handleBatchPriority}
                    onBatchArchive={handleBatchArchive}
                    onBatchMerge={handleBatchMerge}
                    onBatchTrash={handleBatchTrash}
                    onBatchRestore={handleBatchRestore}
                    onDropImportFiles={handleImportTextFiles}
                    onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
                    onSaveCurrentSearch={handleSaveCurrentSearch}
                    isCurrentSearchSaved={isCurrentSearchSaved}
                    searchInputRef={searchInputRef}
                  />
                </div>
                <div
                  role="separator"
                  aria-orientation="vertical"
                  onMouseDown={(e) => startResize('list', e.clientX)}
                  className="hidden md:block w-1 cursor-col-resize hover:bg-emerald-500/40 active:bg-emerald-600/60 transition-colors shrink-0 print:hidden"
                />
              </>
            )}

            <div
              className={`${
                mobileShowEditor ||
                isFocusMode ||
                (prefs.viewLayout === 'kanban' && !prefs.simpleMode && kanbanShowEditor)
                  ? 'flex'
                  : 'hidden md:flex'
              } flex-1 h-full min-w-0 flex-col print:flex print:w-full print:h-auto print:overflow-visible`}
            >
              {prefs.viewLayout === 'kanban' && !prefs.simpleMode && kanbanShowEditor && !isFocusMode && (
                <div className="px-4 py-1.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs shrink-0 print:hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setKanbanShowEditor(false);
                      setMobileShowEditor(false);
                    }}
                    className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    ← Voltar para o Quadro Kanban
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setKanbanShowEditor(false);
                      updatePrefs({ viewLayout: 'list' });
                    }}
                    className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Exibir Lista Lateral
                  </button>
                </div>
              )}

              {openTabIds.length > 1 && (
                <div className="flex items-center gap-1 px-2 py-1 overflow-x-auto shrink-0 print:hidden" role="tablist" aria-label="Notas abertas">
                  {openTabIds.map((id) => {
                    const tabNote = vault.notes.find((n) => n.id === id);
                    if (!tabNote) return null;
                    const active = id === selectedNoteId;
                    return (
                      <span key={id} className={`inline-flex items-center gap-1 max-w-[180px] rounded-lg px-2 py-1 text-xs ${active ? 'nv-tab-active font-semibold' : 'opacity-75'}`}>
                        <button type="button" role="tab" aria-selected={active} onClick={() => handleSelectInternalNote(id)} className="truncate bg-transparent">
                          {tabNote.title.trim() || 'Sem título'}
                        </button>
                        <button type="button" aria-label={`Fechar aba ${tabNote.title.trim() || 'Sem título'}`} className="bg-transparent shrink-0" onClick={() => {
                          setOpenTabIds((prev) => {
                            const next = prev.filter((x) => x !== id);
                            try { localStorage.setItem('notaviva_open_tabs_v1', JSON.stringify(next)); } catch {}
                            return next;
                          });
                        }}>×</button>
                      </span>
                    );
                  })}
                </div>
              )}
              <RichEditor
                note={selectedNote}
                allNotes={vault.notes}
                notebooks={vault.notebooks}
                userEmail={emailSchedule.recipientEmail || user?.email}
                searchQuery={searchQuery}
                saveState={user && saveState === 'offline' ? 'saved' : saveState}
                isEditing={isEditing}
                isFocusMode={isFocusMode}
                editorFontFamily={prefs.editorFontFamily}
                editorLineHeight={prefs.editorLineHeight}
                compactToolbar={prefs.compactToolbar}
                spellcheck={prefs.spellcheck}
                typewriterScroll={prefs.typewriterScroll}
                simpleMode={prefs.simpleMode}
                onToggleFocusMode={() => setIsFocusMode((v) => !v)}
                onSetEditing={handleSetEditing}
                onSelectNote={handleSelectInternalNote}
                onUpdateNote={handleUpdateNote}
                onMoveToTrash={handleMoveToTrash}
                onRestoreFromTrash={handleRestoreFromTrash}
                onDeleteForever={handleDeleteForever}
                onCreateNote={() => handleCreateNote('blank')}
                onDuplicateNote={handleDuplicateNote}
                onSaveAsTemplate={handleSaveNoteAsTemplate}
                onOpenPresentation={() => {
                  if (selectedNote) setIsPresentationOpen(true);
                }}
                onOpenEncryptModal={(mode, targetNote, currentPlainHtml) =>
                  setEncryptModalTarget({ mode, note: targetNote, currentPlainHtml })
                }
                onOpenFloatingNote={(id) => setFloatingNoteId(id)}
                onMobileBack={() => {
                  setIsFocusMode(false);
                  setMobileShowEditor(false);
                  setKanbanShowEditor(false);
                }}
              />
            </div>
          </>
        )}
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

      {actionToast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium shadow-xl border border-slate-700 print:hidden">
          {actionToast}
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
        userLabel={user?.email || user?.displayName || undefined}
        cloudSynced={Boolean(user)}
        onSavePin={handleSavePinConfig}
        onRemovePin={handleRemovePinConfig}
        autoLockMinutes={prefs.autoLockMinutes}
        onChangeAutoLockMinutes={(mins) =>
          updatePrefs({ autoLockMinutes: mins, autoLockExplicit: true })
        }
      />

      <ShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      <EditNotebookModal
        notebook={editingNotebook}
        allNotebooks={vault.notebooks}
        onClose={() => setEditingNotebook(null)}
        onSave={handleUpdateNotebookFull}
        onDuplicate={handleDuplicateNotebook}
      />

      <TagManagerModal
        isOpen={isTagManagerOpen}
        onClose={() => setIsTagManagerOpen(false)}
        notes={vault.notes}
        onRenameTagGlobal={handleRenameTagGlobal}
        onDeleteTagGlobal={handleDeleteTagGlobal}
      />

      <InsightsAndCalendarModal
        isOpen={isInsightsOpen}
        initialTab={insightsTab}
        onClose={() => setIsInsightsOpen(false)}
        vault={vault}
        onSelectNote={handleSelectInternalNote}
      />

      <ScratchpadModal
        isOpen={isScratchpadOpen}
        onClose={() => setIsScratchpadOpen(false)}
        onConvertToNote={handleConvertScratchpadToNote}
      />

      <AppearanceAndPrintModal
        isOpen={isAppearanceOpen}
        onClose={() => setIsAppearanceOpen(false)}
        prefs={prefs}
        onUpdatePrefs={updatePrefs}
      />

      <WhatsNewModal
        isOpen={isWhatsNewOpen}
        onClose={() => setIsWhatsNewOpen(false)}
      />

      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        notes={vault.notes}
        notebooks={vault.notebooks}
        commands={quickCommands}
        onSelectNote={(id) => {
          handleSelectInternalNote(id);
          if (prefs.viewLayout === 'kanban') {
            setKanbanShowEditor(true);
          }
        }}
        onSelectView={(view) => {
          setActiveView(view);
          setIsEditing(false);
          setMobileShowEditor(false);
          setKanbanShowEditor(false);
        }}
      />

      <PresentationModal
        note={isPresentationOpen ? selectedNote : null}
        onClose={() => setIsPresentationOpen(false)}
      />

      <KnowledgeGraphModal
        isOpen={isKnowledgeGraphOpen}
        onClose={() => setIsKnowledgeGraphOpen(false)}
        notes={vault.notes}
        notebooks={vault.notebooks}
        selectedNoteId={selectedNoteId}
        onSelectNote={(id) => {
          handleSelectInternalNote(id);
          if (prefs.viewLayout === 'kanban') {
            setKanbanShowEditor(true);
          }
        }}
      />

      <FlashcardsModal
        isOpen={isFlashcardsOpen}
        onClose={() => setIsFlashcardsOpen(false)}
        notes={vault.notes}
        notebooks={vault.notebooks}
        selectedNote={selectedNote}
        onOpenNote={(id) => {
          handleSelectInternalNote(id);
          if (prefs.viewLayout === 'kanban') {
            setKanbanShowEditor(true);
          }
        }}
      />

      <EncryptNoteModal
        isOpen={Boolean(encryptModalTarget)}
        mode={encryptModalTarget?.mode || 'encrypt'}
        noteTitle={encryptModalTarget?.note.title || ''}
        biometricsAvailable={hasBiometricEnrollment()}
        onClose={() => setEncryptModalTarget(null)}
        onConfirm={async (password, enableBiometrics) => {
          if (!encryptModalTarget) return;
          const { mode, note: targetNote, currentPlainHtml } = encryptModalTarget;
          if (mode === 'encrypt') {
            const sealed = await encryptNoteHtml(currentPlainHtml || '<p></p>', password);
            if (enableBiometrics) {
              await saveBiometricNotePassword(targetNote.id, password).catch(() => {});
            }
            handleUpdateNote(targetNote.id, {
              contentHtml: sealed,
              contentText: '🔒 Conteúdo protegido com criptografia AES-256-GCM.',
              hasChecklist: false,
            });
            setIsEditing(false);
            setActionToast('Nota criptografada com AES-256-GCM!');
          } else {
            const validatedDecrypted = await decryptNoteHtml(targetNote.contentHtml, password);
            clearBiometricNotePassword(targetNote.id);
            const cleanPlain = sanitizeHtml(currentPlainHtml || validatedDecrypted);
            handleUpdateNote(targetNote.id, {
              contentHtml: cleanPlain,
              contentText: htmlToPlainText(cleanPlain),
              hasChecklist:
                cleanPlain.includes('type="checkbox"') || cleanPlain.includes("type='checkbox'"),
            });
            setActionToast('Criptografia removida da nota.');
          }
        }}
      />

      <WelcomeOnboardingModal
        isOpen={showWelcomeModal}
        onCreateSampleNote={handleCreateWelcomeSampleNote}
        onStartEmpty={handleDismissWelcomeModal}
        onClose={handleDismissWelcomeModal}
      />

      <FloatingNoteWindow
        note={
          floatingNoteId
            ? vault.notes.find((n) => n.id === floatingNoteId && !n.isTrashed) ?? null
            : null
        }
        onClose={() => setFloatingNoteId(null)}
        onOpenNote={(id) => {
          handleSelectInternalNote(id);
          if (prefs.viewLayout === 'kanban') {
            setKanbanShowEditor(true);
          }
        }}
      />

      {isPinLocked && (
        <PinLockScreen
          onUnlock={() => {
            setPinRecoveryVerified(false);
            setIsPinLocked(false);
          }}
          userEmail={user?.email}
          onSignOut={user ? handleSignOut : undefined}
          canResetPin={pinRecoveryVerified}
          onResetPin={handleResetPinAfterRecovery}
        />
      )}

      <PontePanel
        open={isPonteOpen}
        onClose={() => setIsPonteOpen(false)}
        toast={(msg) => setActionToast(msg)}
      />

      <OfflineIndicator />
    </div>
  );
}
