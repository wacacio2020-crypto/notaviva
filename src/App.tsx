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
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Clock,
  EyeOff,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type QuickCommandItem } from './components/AdvancedWorkspaceModals';
import {
  EmailVerificationScreen,
  EntryGateScreen,
  WelcomeOnboardingModal,
} from './components/EntryAndWelcomeScreens';
import { type KanbanStatusKey } from './components/KanbanBoard';
import { type MiniMediaPlayerTarget } from './components/MediaAndImageToolsModal';
import { NoteListPane, type QuickSearchFilter } from './components/NoteListPane';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PontePanel } from './components/PontePanel';
import type { CompleteReminderOptions } from './components/RemindersHubModal';
import { Sidebar } from './components/Sidebar';
import { Ponte } from './ponte';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { toggleChecklistItemInHtml } from './utils/checklistHelpers';
import { getNoteCoverTheme } from './utils/noteAppearance';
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
  listFirestoreNoteVersions,
  migrateLocalVaultToFirestore,
  reorderFirestoreNotes,
  saveFirestoreNoteVersion,
  saveFirestoreSecurityPin,
  saveFirestoreUserSettings,
  saveFirestoreWorkspaceState,
  subscribeToFirestoreSecurityPin,
  subscribeToFirestoreUserSettings,
  subscribeToFirestoreWorkspaceState,
  subscribeToUserVault,
  updateFirestoreNote,
  updateFirestoreNotebook,
  type SyncedWorkspaceState,
} from './services/firestoreVault';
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
import { partitionDeleteAllNotes } from './utils/deleteAllNotes';
import type { MediaReaderTarget } from './utils/documentReader';
import {
  buildBackupZipBlob,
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
  isNoteEncryptedHtml,
} from './utils/noteCrypto';
import {
  clearNoteVersions,
  clearPrivacyPin,
  getDaysSince,
  getStoredPinHash,
  hasPrivacyPin,
  importedHtmlToCleanBody,
  isValidPinHash,
  savePrivacyPin,
  setStoredPinHash,
  verifyPrivacyPinWithGuard,
} from './utils/noteExtras';
import {
  countWords,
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
  dispatchReminderNotification,
  getReminderNotificationPermission,
  loadNotifiedReminderKeys,
  markReminderKeyNotified,
  requestReminderNotificationPermission,
} from './utils/notifications';
import {
  loadSnippets,
  saveSnippets,
  type SnippetItem,
} from './utils/editorPowerTools';
import {
  clearNoteReminderMeta,
  computeNextDueDateStr,
  computeNextRecurrenceIso,
  formatCountdownShort,
  formatLocalDateTimeIso,
  isPomodoroRunningFlag,
  isWithinQuietHours,
  loadChecklistReminders,
  loadCompletedRemindersHistory,
  loadReminderMetaMap,
  loadReminderSettings,
  playReminderChime,
  recordCompletedReminder,
  saveChecklistReminders,
  saveCompletedRemindersHistory,
  saveReminderSettings,
  speakReminderAlert,
  toFirestoreCompatRecurrence,
  updateNoteReminderMeta,
  type ChecklistReminderItem,
  type CompletedReminderEntry,
  type ReminderMeta,
  type ReminderSettings,
} from './utils/reminders';
import { noteMatchesParsedSearch, parseSearchQuery } from './utils/searchParser';
import {
  applyNotaVivaTheme,
  clearNotaVivaTheme,
  getAppThemeById,
  getNotaVivaTheme,
  type AppThemeDefinition,
} from './utils/themes';
import {
  ACCENT_PALETTES,
  type CustomUserTemplate,
  deleteCustomTemplate,
  deleteSavedSearch,
  extractSyncedPreferences,
  hasSeenWelcomeModal,
  loadCustomTemplates,
  loadLastSession,
  loadRecentNoteIds,
  loadSavedSearches,
  loadUserPreferences,
  markWelcomeModalSeen,
  pushRecentNoteId,
  replaceCustomTemplates,
  saveCustomTemplate,
  saveLastSession,
  type SavedSearchItem,
  saveSavedSearch,
  saveUserPreferences,
  type UserPreferences,
} from './utils/userPrefs';
import {
  buildNotebookExecutiveIndexHtml,
  clearEmergencyDraft,
  incrementNoteTimeSeconds,
  isBackupOverdue,
  loadCustomShortcuts,
  loadEmergencyDraft,
  loadNoteTimeMap,
  loadPinnedMiniTabs,
  loadSmartFolders,
  loadSnoozedNotesMap,
  loadUiLocale,
  markBackupCompleted,
  matchesShortcutEvent,
  recordWordsWrittenDelta,
  saveEmergencyDraft,
  savePinnedMiniTabs,
  saveSmartFolders,
  saveUiLocale,
  snoozeNoteUntil,
  type EmergencyDraft,
  type SmartFolder,
  type UiLocale,
} from './utils/workspacePowerTools';

const CommandPaletteModal = lazy(() =>
  import('./components/AdvancedWorkspaceModals').then((m) => ({ default: m.CommandPaletteModal }))
);
const EncryptNoteModal = lazy(() =>
  import('./components/AdvancedWorkspaceModals').then((m) => ({ default: m.EncryptNoteModal }))
);
const KnowledgeGraphModal = lazy(() =>
  import('./components/AdvancedWorkspaceModals').then((m) => ({ default: m.KnowledgeGraphModal }))
);
const PresentationModal = lazy(() =>
  import('./components/AdvancedWorkspaceModals').then((m) => ({ default: m.PresentationModal }))
);
const DesktopAndSyncModal = lazy(() =>
  import('./components/DesktopAndSyncModal').then((m) => ({ default: m.DesktopAndSyncModal }))
);
const FloatingNoteWindow = lazy(() =>
  import('./components/EditorToolsModals').then((m) => ({ default: m.FloatingNoteWindow }))
);
const KanbanBoard = lazy(() =>
  import('./components/KanbanBoard').then((m) => ({ default: m.KanbanBoard }))
);
const FloatingAudioVideoPlayer = lazy(() =>
  import('./components/MediaAndImageToolsModal').then((m) => ({
    default: m.FloatingAudioVideoPlayer,
  }))
);
const MediaGalleryModal = lazy(() =>
  import('./components/MediaGalleryModal').then((m) => ({ default: m.MediaGalleryModal }))
);
const MediaReaderModal = lazy(() =>
  import('./components/MediaReaderModal').then((m) => ({ default: m.MediaReaderModal }))
);
const AllTasksPane = lazy(() =>
  import('./components/ProductivityToolsModal').then((m) => ({ default: m.AllTasksPane }))
);
const FlashcardsModal = lazy(() =>
  import('./components/ProductivityToolsModal').then((m) => ({ default: m.FlashcardsModal }))
);
const CriticalReminderModal = lazy(() =>
  import('./components/RemindersHubModal').then((m) => ({ default: m.CriticalReminderModal }))
);
const RemindersHubModal = lazy(() =>
  import('./components/RemindersHubModal').then((m) => ({ default: m.RemindersHubModal }))
);
const HeaderRemindersPopover = lazy(() =>
  import('./components/RemindersHubModal').then((m) => ({ default: m.HeaderRemindersPopover }))
);
const ThemePickerModal = lazy(() =>
  import('./components/ThemePickerModal').then((m) => ({ default: m.ThemePickerModal }))
);
const AppearanceAndPrintModal = lazy(() =>
  import('./components/WorkspaceExtrasModals').then((m) => ({
    default: m.AppearanceAndPrintModal,
  }))
);
const EditNotebookModal = lazy(() =>
  import('./components/WorkspaceExtrasModals').then((m) => ({ default: m.EditNotebookModal }))
);
const InsightsAndCalendarModal = lazy(() =>
  import('./components/WorkspaceExtrasModals').then((m) => ({
    default: m.InsightsAndCalendarModal,
  }))
);
const QuickCaptureModal = lazy(() =>
  import('./components/WorkspaceExtrasModals').then((m) => ({ default: m.QuickCaptureModal }))
);
const ScratchpadModal = lazy(() =>
  import('./components/WorkspaceExtrasModals').then((m) => ({ default: m.ScratchpadModal }))
);
const TagManagerModal = lazy(() =>
  import('./components/WorkspaceExtrasModals').then((m) => ({ default: m.TagManagerModal }))
);
const WhatsNewModal = lazy(() =>
  import('./components/WorkspaceExtrasModals').then((m) => ({ default: m.WhatsNewModal }))
);
const DuplicateNotesModal = lazy(() =>
  import('./components/WorkspacePowerModals').then((m) => ({ default: m.DuplicateNotesModal }))
);
const SnippetsAndShortcutsModal = lazy(() =>
  import('./components/WorkspacePowerModals').then((m) => ({
    default: m.SnippetsAndShortcutsModal,
  }))
);
const TeleprompterModal = lazy(() =>
  import('./components/WorkspacePowerModals').then((m) => ({ default: m.TeleprompterModal }))
);
const TimelineAndStreakModal = lazy(() =>
  import('./components/WorkspacePowerModals').then((m) => ({ default: m.TimelineAndStreakModal }))
);
const VaultSecurityAuditModal = lazy(() =>
  import('./components/WorkspacePowerModals').then((m) => ({ default: m.VaultSecurityAuditModal }))
);
const PinLockScreen = lazy(() =>
  import('./components/PrivacyAndShortcutsModals').then((m) => ({ default: m.PinLockScreen }))
);
const PinConfigModal = lazy(() =>
  import('./components/PrivacyAndShortcutsModals').then((m) => ({ default: m.PinConfigModal }))
);
const PinChallengeModal = lazy(() =>
  import('./components/PrivacyAndShortcutsModals').then((m) => ({ default: m.PinChallengeModal }))
);
const ShortcutsModal = lazy(() =>
  import('./components/PrivacyAndShortcutsModals').then((m) => ({ default: m.ShortcutsModal }))
);
const RichEditor = lazy(() =>
  import('./components/RichEditor').then((m) => ({ default: m.RichEditor }))
);

const LOCAL_ENTRY_KEY = 'notaviva_local_entry_v1';

function getInboxNotebookId(notebooks: Notebook[]): string | null {
  const roots = notebooks.filter((nb) => !nb.parentId);
  const preferred =
    roots.find((nb) => /\b(inbox|entrada|pessoal|geral)\b/i.test(nb.name)) ||
    roots[0] ||
    notebooks[0];
  return preferred?.id || null;
}

function formatCaptureBodyToHtml(
  body: string,
  asChecklist: boolean
): { html: string; hasChecklist: boolean } {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const formatLineWithLinks = (line: string) =>
    esc(line).replace(
      /(https?:\/\/[^\s<]+)/gi,
      '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
    );
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const blocks: string[] = [];
  let hasChecklist = false;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (asChecklist) {
      hasChecklist = true;
      blocks.push(
        `<div class="nv-todo" data-checked="false"><label><input type="checkbox" /> <span>${formatLineWithLinks(
          trimmed
        )}</span></label></div>`
      );
    } else {
      blocks.push(`<p>${formatLineWithLinks(trimmed)}</p>`);
    }
  }
  return {
    html: sanitizeHtml(blocks.join('') || '<p></p>'),
    hasChecklist,
  };
}

export default function App() {
  const isOnline = useOnlineStatus();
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
  const [openTabIds, setOpenTabIds] = useState<string[]>(() =>
    initialSession?.selectedNoteId ? [initialSession.selectedNoteId] : []
  );
  const [closedTabIds, setClosedTabIds] = useState<string[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [navHistory, setNavHistory] = useState<string[]>(() =>
    initialSession?.selectedNoteId ? [initialSession.selectedNoteId] : []
  );
  const [navIndex, setNavIndex] = useState<number>(() =>
    initialSession?.selectedNoteId ? 0 : -1
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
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
  const [isThemePickerOpen, setIsThemePickerOpen] = useState(false);
  const [isMediaGalleryOpen, setIsMediaGalleryOpen] = useState(false);
  const [mediaReaderState, setMediaReaderState] = useState<{
    isOpen: boolean;
    target: MediaReaderTarget | null;
  }>({ isOpen: false, target: null });
  const [isWhatsNewOpen, setIsWhatsNewOpen] = useState(false);
  const [isFlashcardsOpen, setIsFlashcardsOpen] = useState(false);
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
  const [isPrivacyCurtainVisible, setIsPrivacyCurtainVisible] = useState(false);
  const [notifPermission, setNotifPermission] = useState(() => getReminderNotificationPermission());
  const [unlockedPrivateNotebooks, setUnlockedPrivateNotebooks] = useState<string[]>([]);
  const [isTrashUnlocked, setIsTrashUnlocked] = useState(false);
  const [pinChallenge, setPinChallenge] = useState<{
    title: string;
    description: string;
    onVerified: () => void;
  } | null>(null);
  const [e2eeLockSignal, setE2eeLockSignal] = useState(0);
  const [isQuickCaptureOpen, setIsQuickCaptureOpen] = useState(false);
  const [showPontePanel, setShowPontePanel] = useState(false);

  // Super Reminders & Workspace Power Tools states
  const [reminderMetaMap, setReminderMetaMap] = useState<Record<string, ReminderMeta>>(() =>
    loadReminderMetaMap()
  );
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>(() =>
    loadReminderSettings()
  );
  const [checklistReminders, setChecklistReminders] = useState<ChecklistReminderItem[]>(() =>
    loadChecklistReminders()
  );
  const [completedHistory, setCompletedHistory] = useState<CompletedReminderEntry[]>(() =>
    loadCompletedRemindersHistory()
  );
  const [showRemindersHub, setShowRemindersHub] = useState(false);
  const [showHeaderRemindersPopover, setShowHeaderRemindersPopover] = useState(false);
  const [criticalReminderNote, setCriticalReminderNote] = useState<Note | null>(null);
  const [trashGuardNoteId, setTrashGuardNoteId] = useState<string | null>(null);
  const [showDuplicatesModal, setShowDuplicatesModal] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [showSnippetsModal, setShowSnippetsModal] = useState(false);
  const [showTimelineModal, setShowTimelineModal] = useState(false);
  const [teleprompterNote, setTeleprompterNote] = useState<Note | null>(null);
  const [miniPlayerTarget, setMiniPlayerTarget] = useState<MiniMediaPlayerTarget | null>(null);
  const [triageMode, setTriageMode] = useState(false);
  const [presenterPrivacyMode, setPresenterPrivacyMode] = useState(false);
  const [showSnoozedNotes, setShowSnoozedNotes] = useState(false);
  const [snoozedNotesMap, setSnoozedNotesMap] = useState<Record<string, string>>(() =>
    loadSnoozedNotesMap()
  );
  const [pinnedMiniTabs, setPinnedMiniTabs] = useState<string[]>(() => loadPinnedMiniTabs());
  const [smartFolders, setSmartFolders] = useState<SmartFolder[]>(() => loadSmartFolders());
  const [snippets, setSnippets] = useState<SnippetItem[]>(() => loadSnippets());
  const [noteTimeMap, setNoteTimeMap] = useState<Record<string, number>>(() => loadNoteTimeMap());
  const [uiLocale, setUiLocale] = useState<UiLocale>(() => loadUiLocale());
  const [emergencyDraft, setEmergencyDraft] = useState<EmergencyDraft | null>(() => {
    const draft = loadEmergencyDraft();
    return draft;
  });
  const [findReplaceSignal, setFindReplaceSignal] = useState(0);
  const [reminderSignal, setReminderSignal] = useState(0);
  const [insertTimestampSignal, setInsertTimestampSignal] = useState<{
    ts: string;
    nonce: number;
  } | null>(null);
  const [backupAuditTick, setBackupAuditTick] = useState(0);

  const [pendingUrlIntent, setPendingUrlIntent] = useState<{
    action?: string | null;
    shareTitle?: string;
    shareText?: string;
    shareUrl?: string;
  } | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const action = params.get('action');
      const shareTitle = params.get('share_title')?.trim() || '';
      const shareText = params.get('share_text')?.trim() || '';
      const shareUrl = params.get('share_url')?.trim() || '';
      if (action || shareTitle || shareText || shareUrl) {
        return { action, shareTitle, shareText, shareUrl };
      }
    } catch {
      // ignore URL parse error
    }
    return null;
  });

  const searchInputRef = useRef<HTMLInputElement>(null);
  const pendingSaveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const pendingRemoteNotesRef = useRef<Map<string, Note>>(new Map());
  const localWriteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingEmergencyDraftRef = useRef<EmergencyDraft | null>(null);
  const pendingLocalVaultRef = useRef<VaultData | null>(null);
  const pendingDirtyQueueFlushRef = useRef(false);
  const pendingWordDeltaRef = useRef(0);
  const persistNoteRemoteRef = useRef<(noteToSave: Note) => Promise<void>>(async () => {});
  const vaultRef = useRef(vault);
  vaultRef.current = vault;
  const lastSavedHashRef = useRef<Map<string, string>>(new Map());
  const dirtyNotesRef = useRef<Map<string, { note: Note; baseUpdatedAt: string }>>(
    (() => {
      try {
        const raw = localStorage.getItem('notaviva_dirty_notes_v1');
        if (!raw) return new Map();
        const entries = JSON.parse(raw) as Array<[string, { note: Note; baseUpdatedAt: string }]>;
        return Array.isArray(entries) ? new Map(entries) : new Map();
      } catch {
        return new Map();
      }
    })()
  );
  const conflictHandledKeysRef = useRef<Set<string>>(new Set());
  const autoTrashRanKeyRef = useRef<string | null>(null);
  const unlockedViaBiometricsRef = useRef(false);
  const lastSyncedCloudHashRef = useRef<string | null>(null);
  const lastSyncedPrefsHashRef = useRef<string | null>(null);
  const cloudPrefsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPrefsSyncRef = useRef<{
    uid: string;
    synced: ReturnType<typeof extractSyncedPreferences>;
    hash: string;
  } | null>(null);
  const lastSyncedWorkspaceHashRef = useRef<string | null>(null);
  const cloudWorkspaceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingWorkspaceSyncRef = useRef<{
    uid: string;
    payload: SyncedWorkspaceState;
    hash: string;
  } | null>(null);
  const workspaceInitializedRef = useRef(false);
  const currentUidRef = useRef<string | null>(null);
  currentUidRef.current = user?.uid ?? null;
  const notifiedReminderKeysRef = useRef<Set<string>>(loadNotifiedReminderKeys());
  const triggeredCriticalKeysRef = useRef<Set<string>>(new Set());
  const triggeredPreAlertKeysRef = useRef<Set<string>>(new Set());
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const customShortcutsRef = useRef(loadCustomShortcuts());
  const lastActivityAtRef = useRef<number>(Date.now());
  const shortcutActionsRef = useRef<{
    reopenClosedTab: () => void;
    goBack: () => void;
    goForward: () => void;
    createNewNote: () => void;
  }>({ reopenClosedTab: () => {}, goBack: () => {}, goForward: () => {}, createNewNote: () => {} });
  const commandActionsRef = useRef<{
    createNewNote: () => void;
    openDailyNote: () => void;
    updatePrefs: (patch: Partial<UserPreferences>) => void;
    quickLock: () => void;
    openMediaReader: () => void;
    openRandomOldNote: () => void;
  }>({
    createNewNote: () => {},
    openDailyNote: () => {},
    updatePrefs: () => {},
    quickLock: () => {},
    openMediaReader: () => {},
    openRandomOldNote: () => {},
  });

  if (fatalFirestoreError) {
    throw fatalFirestoreError;
  }

  const updatePrefs = useCallback((patch: Partial<UserPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveUserPreferences(next);
      const uid = currentUidRef.current;
      if (uid) {
        const synced = extractSyncedPreferences(next);
        const hash = JSON.stringify(synced);
        if (hash !== lastSyncedPrefsHashRef.current) {
          if (cloudPrefsTimerRef.current) clearTimeout(cloudPrefsTimerRef.current);
          pendingPrefsSyncRef.current = { uid, synced, hash };
          cloudPrefsTimerRef.current = setTimeout(() => {
            cloudPrefsTimerRef.current = null;
            pendingPrefsSyncRef.current = null;
            lastSyncedPrefsHashRef.current = hash;
            void saveFirestoreUserSettings(uid, synced).catch(() => {});
          }, 1100);
        }
      }
      return next;
    });
  }, []);

  const persistDirtyQueue = useCallback(() => {
    try {
      const entries = Array.from(dirtyNotesRef.current.entries()).slice(-30);
      if (entries.length === 0) {
        localStorage.removeItem('notaviva_dirty_notes_v1');
      } else {
        localStorage.setItem('notaviva_dirty_notes_v1', JSON.stringify(entries));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const flushLocalDraftWrites = useCallback(() => {
    if (localWriteTimerRef.current) {
      clearTimeout(localWriteTimerRef.current);
      localWriteTimerRef.current = null;
    }
    if (pendingEmergencyDraftRef.current) {
      const draftToWrite = pendingEmergencyDraftRef.current;
      pendingEmergencyDraftRef.current = null;
      saveEmergencyDraft(draftToWrite);
    }
    if (pendingDirtyQueueFlushRef.current) {
      pendingDirtyQueueFlushRef.current = false;
      persistDirtyQueue();
    }
    if (pendingLocalVaultRef.current) {
      const vaultToWrite = pendingLocalVaultRef.current;
      pendingLocalVaultRef.current = null;
      saveLocalVault(vaultToWrite);
    }
    if (pendingWordDeltaRef.current > 0) {
      const delta = pendingWordDeltaRef.current;
      pendingWordDeltaRef.current = 0;
      recordWordsWrittenDelta(delta);
    }
  }, [persistDirtyQueue]);

  const scheduleLocalDraftWrites = useCallback(() => {
    if (localWriteTimerRef.current) clearTimeout(localWriteTimerRef.current);
    localWriteTimerRef.current = setTimeout(() => {
      flushLocalDraftWrites();
    }, 350);
  }, [flushLocalDraftWrites]);

  const handleQuickLock = useCallback(() => {
    if (hasPrivacyPin()) {
      setIsPinLocked(true);
      setIsTrashUnlocked(false);
      setUnlockedPrivateNotebooks([]);
      setE2eeLockSignal((s) => s + 1);
    } else {
      setIsPinConfigOpen(true);
      setActionToast('Crie um PIN para ativar o bloqueio instantâneo.');
    }
  }, []);

  useEffect(() => {
    if (isPinLocked || isPrivacyCurtainVisible) {
      setE2eeLockSignal((s) => s + 1);
    }
    if (isPinLocked) {
      setIsTrashUnlocked(false);
      setUnlockedPrivateNotebooks([]);
    }
  }, [isPinLocked, isPrivacyCurtainVisible]);

  // Apply themeMode, curated colorTheme (full 50-theme palette) & custom accent palette to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'theme-sepia', 'theme-contrast');

    const curated = getAppThemeById(prefs.colorTheme);
    if (curated) {
      root.setAttribute('data-nv-custom-theme', 'true');
      applyNotaVivaTheme(getNotaVivaTheme(curated.id));
      return;
    }

    root.removeAttribute('data-nv-custom-theme');
    clearNotaVivaTheme();

    if (prefs.themeMode === 'dark') {
      root.classList.add('dark');
    } else if (prefs.themeMode === 'sepia') {
      root.classList.add('theme-sepia');
    } else if (prefs.themeMode === 'contrast') {
      root.classList.add('theme-contrast');
    }

    const palette = ACCENT_PALETTES[prefs.accentColor] || ACCENT_PALETTES.emerald;
    root.style.setProperty('--nv-accent', palette.hex);
    root.style.setProperty('--nv-accent-hover', palette.hoverHex);
    root.style.setProperty('--nv-accent-soft', palette.softBg);
  }, [prefs.themeMode, prefs.accentColor, prefs.colorTheme]);

  // Ponte entre cadernos: refs live + inicialização única
  const ponteUserRef = useRef(user);
  ponteUserRef.current = user;
  const ponteLocalAllowedRef = useRef(localSessionAllowed);
  ponteLocalAllowedRef.current = localSessionAllowed;
  const ponteIsPinLockedRef = useRef(isPinLocked);
  ponteIsPinLockedRef.current = isPinLocked;
  const ponteSelectedNoteIdRef = useRef(selectedNoteId);
  ponteSelectedNoteIdRef.current = selectedNoteId;
  const ponteIsEditingRef = useRef(isEditing);
  ponteIsEditingRef.current = isEditing;
  const ponteInitializedRef = useRef(false);

  useEffect(() => {
    if (ponteInitializedRef.current) return;
    ponteInitializedRef.current = true;
    Ponte.init({
      getVault: () => vaultRef.current,
      isUnlocked: () =>
        !ponteIsPinLockedRef.current &&
        (Boolean(ponteUserRef.current) || ponteLocalAllowedRef.current),
      toast: (msg) => setActionToast(msg),
      selectedNoteId: () => ponteSelectedNoteIdRef.current,
      isEditing: () => ponteIsEditingRef.current,
      ownEmail: () => ponteUserRef.current?.email ?? null,
      fetchInventory: async () => {
        const currentUser = ponteUserRef.current;
        if (!currentUser) return null;
        return fetchAllUserVault(currentUser.uid);
      },
      upsertNote: async (note) => {
        const currentUser = ponteUserRef.current;
        const exists = vaultRef.current.notes.some((n) => n.id === note.id);
        setVault((prev) => {
          const idx = prev.notes.findIndex((n) => n.id === note.id);
          const nextNotes =
            idx >= 0
              ? prev.notes.map((n, i) => (i === idx ? note : n))
              : [note, ...prev.notes];
          const nextVault: VaultData = {
            ...prev,
            notes: nextNotes,
            lastSyncedAt: new Date().toISOString(),
          };
          if (!currentUser) saveLocalVault(nextVault);
          return nextVault;
        });
        if (currentUser) {
          if (exists) {
            await updateFirestoreNote(currentUser.uid, note);
          } else {
            await createFirestoreNote(currentUser.uid, note);
          }
        }
      },
      removeNote: async (id) => {
        const currentUser = ponteUserRef.current;
        setVault((prev) => {
          const nextVault: VaultData = {
            ...prev,
            notes: prev.notes.filter((n) => n.id !== id),
            lastSyncedAt: new Date().toISOString(),
          };
          if (!currentUser) saveLocalVault(nextVault);
          return nextVault;
        });
        if (currentUser) {
          await deleteFirestoreNoteForever(currentUser.uid, id);
        }
      },
      upsertNotebook: async (nb) => {
        const currentUser = ponteUserRef.current;
        const exists = vaultRef.current.notebooks.some((b) => b.id === nb.id);
        setVault((prev) => {
          const idx = prev.notebooks.findIndex((b) => b.id === nb.id);
          const nextBooks =
            idx >= 0
              ? prev.notebooks.map((b, i) => (i === idx ? nb : b))
              : [...prev.notebooks, nb];
          const nextVault: VaultData = {
            ...prev,
            notebooks: nextBooks,
            lastSyncedAt: new Date().toISOString(),
          };
          if (!currentUser) saveLocalVault(nextVault);
          return nextVault;
        });
        if (currentUser) {
          if (exists) {
            await updateFirestoreNotebook(
              currentUser.uid,
              nb.id,
              nb.name,
              nb.color,
              nb.icon ?? '',
              Boolean(nb.isPinned),
              nb.parentId ?? null,
              nb.isPrivate
            );
          } else {
            await createFirestoreNotebook(currentUser.uid, nb);
          }
        }
      },
      removeNotebook: async (id, fallbackId) => {
        const currentUser = ponteUserRef.current;
        const now = new Date().toISOString();
        const affectedNotes = vaultRef.current.notes.filter((n) => n.notebookId === id);
        const childNotebookIds = vaultRef.current.notebooks
          .filter((nb) => nb.parentId === id)
          .map((nb) => nb.id);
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
          if (!currentUser) saveLocalVault(nextVault);
          return nextVault;
        });
        if (currentUser) {
          await deleteFirestoreNotebook(
            currentUser.uid,
            id,
            affectedNotes,
            fallbackId,
            childNotebookIds
          );
        }
      },
    });
  }, []);

  useEffect(() => {
    Ponte.notifyLockChange();
  }, [isPinLocked, user, localSessionAllowed]);

  useEffect(() => {
    Ponte.notifyVaultChanged();
  }, [vault]);

  // Persist last active session (view, note, sort)
  useEffect(() => {
    saveLastSession({ activeView, selectedNoteId, sortBy });
  }, [activeView, selectedNoteId, sortBy]);

  // Track recently opened notes & keep open tabs synchronized
  const selectedNoteRecord = useMemo(
    () => (selectedNoteId ? vault.notes.find((n) => n.id === selectedNoteId) ?? null : null),
    [vault.notes, selectedNoteId]
  );
  const activeTabSignature = useMemo(
    () =>
      vault.notes
        .filter((n) => !n.isTrashed)
        .map((n) => n.id)
        .join('\0'),
    [vault.notes]
  );

  useEffect(() => {
    if (!selectedNoteId || !selectedNoteRecord) return;
    if (!selectedNoteRecord.isTrashed) {
      setRecentIds((prev) =>
        prev[0] === selectedNoteId ? prev : pushRecentNoteId(selectedNoteId)
      );
    }
    setOpenTabIds((prev) => {
      if (prev.includes(selectedNoteId)) return prev;
      const next = [...prev, selectedNoteId];
      if (next.length > 8) {
        return next.slice(next.length - 8);
      }
      return next;
    });
    setNavHistory((prev) => {
      if (prev.length > 0) return prev;
      setNavIndex(0);
      return [selectedNoteId];
    });
  }, [selectedNoteId, selectedNoteRecord?.id, selectedNoteRecord?.isTrashed]);

  useEffect(() => {
    const activeIds = new Set(activeTabSignature ? activeTabSignature.split('\0') : []);
    setOpenTabIds((prev) => {
      const filtered = prev.filter((id) => activeIds.has(id) || id === selectedNoteId);
      return filtered.length === prev.length ? prev : filtered;
    });
    setClosedTabIds((prev) => {
      const filtered = prev.filter((id) => activeIds.has(id));
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [activeTabSignature, selectedNoteId]);

  // Auto-dismiss transient action toast
  useEffect(() => {
    if (!actionToast) return;
    const t = setTimeout(() => setActionToast(null), 3200);
    return () => clearTimeout(t);
  }, [actionToast]);

  // Poll every 15s so scheduled exact-time reminders & snooze timers update accurately
  useEffect(() => {
    const id = setInterval(() => {
      setNowTick(Date.now());
      setSnoozedNotesMap(loadSnoozedNotesMap());
    }, 15000);
    return () => clearInterval(id);
  }, []);

  // Active note focus time tracker (increments every 10s while reading/editing an active note)
  useEffect(() => {
    const inWorkspace = Boolean(user) || localSessionAllowed;
    if (!inWorkspace || isPinLocked || !selectedNoteId) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      const active = vaultRef.current.notes.find((n) => n.id === selectedNoteId);
      if (!active || active.isTrashed || isNoteEncryptedHtml(active.contentHtml)) return;
      setNoteTimeMap(incrementNoteTimeSeconds(selectedNoteId, 10));
    }, 10000);
    return () => clearInterval(timer);
  }, [user, localSessionAllowed, isPinLocked, selectedNoteId]);

  // Flush queued note edits, local drafts/vault, preferences, and workspace state when hiding/closing tab
  const flushPendingSaves = useCallback(() => {
    flushLocalDraftWrites();

    if (cloudPrefsTimerRef.current) {
      clearTimeout(cloudPrefsTimerRef.current);
      cloudPrefsTimerRef.current = null;
    }
    if (pendingPrefsSyncRef.current) {
      const { uid, synced, hash } = pendingPrefsSyncRef.current;
      pendingPrefsSyncRef.current = null;
      lastSyncedPrefsHashRef.current = hash;
      void saveFirestoreUserSettings(uid, synced).catch(() => {});
    }

    if (cloudWorkspaceTimerRef.current) {
      clearTimeout(cloudWorkspaceTimerRef.current);
      cloudWorkspaceTimerRef.current = null;
    }
    if (pendingWorkspaceSyncRef.current) {
      const { uid, payload, hash } = pendingWorkspaceSyncRef.current;
      pendingWorkspaceSyncRef.current = null;
      lastSyncedWorkspaceHashRef.current = hash;
      void saveFirestoreWorkspaceState(uid, payload).catch(() => {});
    }

    if (pendingSaveTimersRef.current.size === 0 && pendingRemoteNotesRef.current.size === 0) {
      return;
    }
    for (const [id, timer] of pendingSaveTimersRef.current.entries()) {
      clearTimeout(timer);
      pendingSaveTimersRef.current.delete(id);
    }
    for (const [id, noteToSave] of pendingRemoteNotesRef.current.entries()) {
      pendingRemoteNotesRef.current.delete(id);
      void persistNoteRemoteRef.current(noteToSave);
    }
  }, [flushLocalDraftWrites]);

  // Warn before closing tab while remote saves are queued and flush on pagehide/hidden
  useEffect(() => {
    const onPageHide = () => flushPendingSaves();
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushPendingSaves();
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisChange);
      flushPendingSaves();
    };
  }, [flushPendingSaves]);

  useEffect(() => {
    if (saveState !== 'saving') return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      flushPendingSaves();
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [saveState, flushPendingSaves]);

  // Inactivity PIN auto-lock (wall-clock aware so sleep/backgrounding cannot bypass elapsed idle time)
  useEffect(() => {
    const inWorkspace = Boolean(user) || localSessionAllowed;
    if (!inWorkspace || prefs.autoLockMinutes <= 0 || isPinLocked || !hasPrivacyPin()) return;

    const limitMs = prefs.autoLockMinutes * 60_000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    lastActivityAtRef.current = Date.now();

    const checkIdleNow = () => {
      if (!hasPrivacyPin()) return false;
      if (Date.now() - lastActivityAtRef.current >= limitMs) {
        setIsPinLocked(true);
        return true;
      }
      return false;
    };

    const scheduleTimer = () => {
      if (timer) clearTimeout(timer);
      const remaining = Math.max(250, limitMs - (Date.now() - lastActivityAtRef.current));
      timer = setTimeout(() => {
        checkIdleNow();
      }, remaining);
    };

    let lastBumpAt = Date.now();
    const recordActivity = () => {
      const now = Date.now();
      if (now - lastActivityAtRef.current >= limitMs) {
        if (checkIdleNow()) return;
      }
      if (now - lastBumpAt < 1000) return;
      lastBumpAt = now;
      lastActivityAtRef.current = now;
      scheduleTimer();
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      if (!checkIdleNow()) {
        scheduleTimer();
      }
    };

    scheduleTimer();
    const pollInterval = setInterval(checkIdleNow, 10_000);

    const events = ['pointerdown', 'keydown', 'mousemove', 'touchstart', 'scroll', 'wheel'] as const;
    for (const ev of events) {
      window.addEventListener(ev, recordActivity, { passive: true, capture: true });
    }
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(pollInterval);
      for (const ev of events) {
        window.removeEventListener(ev, recordActivity, { capture: true });
      }
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
    };
  }, [user, localSessionAllowed, prefs.autoLockMinutes, isPinLocked, hasCloudPin, isPinConfigOpen]);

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
        let mergedNotes = cloudNotes;

        if (dirtyNotesRef.current.size > 0) {
          const noteMap = new Map(cloudNotes.map((n) => [n.id, n]));
          for (const [noteId, dirty] of Array.from(dirtyNotesRef.current.entries())) {
            const remoteNote = noteMap.get(noteId);
            if (!remoteNote) continue;
            const localDiffers =
              remoteNote.contentHtml !== dirty.note.contentHtml ||
              remoteNote.title !== dirty.note.title;
            if (remoteNote.updatedAt !== dirty.baseUpdatedAt && localDiffers) {
              const conflictKey = `${noteId}:${remoteNote.updatedAt}:${dirty.note.updatedAt}`;
              if (!conflictHandledKeysRef.current.has(conflictKey)) {
                conflictHandledKeysRef.current.add(conflictKey);
                const conflictNote: Note = {
                  ...dirty.note,
                  id: `note-${crypto.randomUUID()}`,
                  title: `${dirty.note.title.trim() || 'Nota sem título'} (Conflito)`,
                  tags: Array.from(new Set([...dirty.note.tags, 'conflito'])).slice(0, 20),
                  isPinned: false,
                  createdAt: now,
                  updatedAt: now,
                };
                dirtyNotesRef.current.delete(noteId);
                persistDirtyQueue();
                void createFirestoreNote(user.uid, conflictNote).catch(() => {});
                setActionToast(
                  `Conflito em "${dirty.note.title || 'Nota'}": cópia de segurança salva!`
                );
              }
            } else if (remoteNote.updatedAt === dirty.baseUpdatedAt && localDiffers) {
              noteMap.set(noteId, dirty.note);
              void updateFirestoreNote(user.uid, dirty.note)
                .then(() => {
                  dirtyNotesRef.current.delete(noteId);
                  persistDirtyQueue();
                })
                .catch(() => {});
            } else {
              dirtyNotesRef.current.delete(noteId);
              persistDirtyQueue();
            }
          }
          mergedNotes = Array.from(noteMap.values());
        }

        const nextVault: VaultData = {
          notebooks: cloudNotebooks,
          notes: mergedNotes,
          lastSyncedAt: now,
        };
        setVault(nextVault);
        setSaveState('saved');
        setIsLoading(false);

        const localCached = loadLocalVault();
        if (
          cloudNotebooks.length === 0 &&
          mergedNotes.length === 0 &&
          localCached &&
          localCached.notes.length > 0
        ) {
          setOfferLocalMigration(true);
        } else {
          setOfferLocalMigration(false);
        }

        const privSet = new Set(cloudNotebooks.filter((nb) => nb.isPrivate).map((nb) => nb.id));
        setSelectedNoteId((prev) => {
          if (prev && mergedNotes.some((n) => n.id === prev)) return prev;
          return (
            mergedNotes.find(
              (n) => !n.isTrashed && !n.isArchived && !privSet.has(n.notebookId)
            )?.id ?? null
          );
        });
      },
      (err) => {
        setIsLoading(false);
        setFatalFirestoreError(err);
      },
      (limitCount) => {
        setActionToast(
          `Limite de visualização em nuvem (${limitCount} notas) atingido — arquive ou limpe notas antigas.`
        );
      }
    );

    return unsubscribe;
  }, [authReady, user, syncWithLocalOrSelfHostedServer, persistDirtyQueue]);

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

  // Sync user preferences (theme, fonts, Simple Mode, auto-lock, privacy curtain, notifications) with Firestore
  useEffect(() => {
    if (!authReady || !currentUid) {
      lastSyncedPrefsHashRef.current = null;
      return;
    }

    let initialized = false;
    const unsubSettings = subscribeToFirestoreUserSettings(
      currentUid,
      (remote) => {
        if (!remote) {
          if (!initialized) {
            initialized = true;
            const localSynced = extractSyncedPreferences(prefsRef.current);
            const hash = JSON.stringify(localSynced);
            lastSyncedPrefsHashRef.current = hash;
            void saveFirestoreUserSettings(currentUid, localSynced).catch(() => {});
          }
          return;
        }
        initialized = true;
        const remoteHash = JSON.stringify(remote);
        if (remoteHash !== lastSyncedPrefsHashRef.current) {
          lastSyncedPrefsHashRef.current = remoteHash;
          setPrefs((prev) => {
            const merged = { ...prev, ...remote };
            saveUserPreferences(merged);
            return merged;
          });
        }
      },
      (err) => {
        setFatalFirestoreError(err);
      }
    );

    return () => {
      unsubSettings();
      if (cloudPrefsTimerRef.current) {
        clearTimeout(cloudPrefsTimerRef.current);
        cloudPrefsTimerRef.current = null;
      }
      pendingPrefsSyncRef.current = null;
    };
  }, [authReady, currentUid]);

  const workspaceExtrasPayload = useMemo<SyncedWorkspaceState>(
    () => ({
      reminderSettings,
      smartFolders,
      checklistReminders,
      completedHistory,
      snippets,
      customTemplates,
    }),
    [reminderSettings, smartFolders, checklistReminders, completedHistory, snippets, customTemplates]
  );
  const workspaceExtrasRef = useRef(workspaceExtrasPayload);
  workspaceExtrasRef.current = workspaceExtrasPayload;

  // Sync Workspace Extras (reminder settings, smart folders, checklist reminders, completed history, snippets, templates)
  useEffect(() => {
    if (!authReady || !currentUid) {
      lastSyncedWorkspaceHashRef.current = null;
      workspaceInitializedRef.current = false;
      return;
    }

    const unsubWorkspace = subscribeToFirestoreWorkspaceState(
      currentUid,
      (remote) => {
        if (!remote) {
          if (!workspaceInitializedRef.current) {
            workspaceInitializedRef.current = true;
            const localState = workspaceExtrasRef.current;
            const hash = JSON.stringify(localState);
            lastSyncedWorkspaceHashRef.current = hash;
            void saveFirestoreWorkspaceState(currentUid, localState).catch(() => {});
          }
          return;
        }
        workspaceInitializedRef.current = true;
        const remoteHash = JSON.stringify(remote);
        if (remoteHash !== lastSyncedWorkspaceHashRef.current) {
          lastSyncedWorkspaceHashRef.current = remoteHash;
          setReminderSettings(remote.reminderSettings);
          saveReminderSettings(remote.reminderSettings);
          setSmartFolders(remote.smartFolders);
          saveSmartFolders(remote.smartFolders);
          setChecklistReminders(remote.checklistReminders);
          saveChecklistReminders(remote.checklistReminders);
          setCompletedHistory(remote.completedHistory);
          saveCompletedRemindersHistory(remote.completedHistory);
          if (remote.snippets.length > 0) {
            setSnippets(remote.snippets);
            saveSnippets(remote.snippets);
          }
          setCustomTemplates(replaceCustomTemplates(remote.customTemplates));
        }
      },
      (err) => {
        setFatalFirestoreError(err);
      }
    );

    return () => {
      unsubWorkspace();
      if (cloudWorkspaceTimerRef.current) {
        clearTimeout(cloudWorkspaceTimerRef.current);
        cloudWorkspaceTimerRef.current = null;
      }
      pendingWorkspaceSyncRef.current = null;
    };
  }, [authReady, currentUid]);

  useEffect(() => {
    if (!authReady || !currentUid || !workspaceInitializedRef.current) return;
    const hash = JSON.stringify(workspaceExtrasPayload);
    if (hash === lastSyncedWorkspaceHashRef.current) return;
    if (cloudWorkspaceTimerRef.current) clearTimeout(cloudWorkspaceTimerRef.current);
    pendingWorkspaceSyncRef.current = { uid: currentUid, payload: workspaceExtrasPayload, hash };
    cloudWorkspaceTimerRef.current = setTimeout(() => {
      cloudWorkspaceTimerRef.current = null;
      pendingWorkspaceSyncRef.current = null;
      lastSyncedWorkspaceHashRef.current = hash;
      void saveFirestoreWorkspaceState(currentUid, workspaceExtrasPayload).catch(() => {});
    }, 1000);
  }, [authReady, currentUid, workspaceExtrasPayload]);

  // Privacy curtain: hide notes immediately when switching tabs, minimizing, or losing window focus
  useEffect(() => {
    const inWorkspace = Boolean(user) || localSessionAllowed;
    if (!inWorkspace || !prefs.autoPrivacyCurtain || isPinLocked) {
      setIsPrivacyCurtainVisible(false);
      return;
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        setIsPrivacyCurtainVisible(true);
      } else {
        setIsPrivacyCurtainVisible(false);
      }
    };
    const onBlur = () => setIsPrivacyCurtainVisible(true);
    const onFocus = () => setIsPrivacyCurtainVisible(false);

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, [user, localSessionAllowed, prefs.autoPrivacyCurtain, isPinLocked]);

  // Clear PWA shortcut / share_target query parameters from address bar once captured
  useEffect(() => {
    if (!pendingUrlIntent) return;
    try {
      if (window.location.search) {
        window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
      }
    } catch {
      // ignore
    }
  }, [pendingUrlIntent]);

  useEffect(() => {
    customShortcutsRef.current = loadCustomShortcuts();
  }, [showSnippetsModal]);

  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || ev.key === 'notaviva_custom_shortcuts_v1') {
        customShortcutsRef.current = loadCustomShortcuts();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Global shortcuts + user-customizable shortcuts
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const custom = customShortcutsRef.current;
      const unlocked = !isPinLocked && (Boolean(user) || localSessionAllowed);

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        handleQuickLock();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setIsCommandPaletteOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 't') {
        if (unlocked) {
          e.preventDefault();
          shortcutActionsRef.current.reopenClosedTab();
        }
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === 'ArrowLeft') {
        if (unlocked) {
          e.preventDefault();
          shortcutActionsRef.current.goBack();
        }
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === 'ArrowRight') {
        if (unlocked) {
          e.preventDefault();
          shortcutActionsRef.current.goForward();
        }
      } else if (unlocked && matchesShortcutEvent(e, custom.remindersHub)) {
        e.preventDefault();
        setShowRemindersHub((v) => !v);
      } else if (unlocked && matchesShortcutEvent(e, custom.newNote)) {
        e.preventDefault();
        shortcutActionsRef.current.createNewNote();
      } else if (unlocked && matchesShortcutEvent(e, custom.findReplace)) {
        e.preventDefault();
        setFindReplaceSignal((s) => s + 1);
      } else if (
        unlocked &&
        (matchesShortcutEvent(e, custom.quickCapture) ||
          (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'n'))
      ) {
        e.preventDefault();
        setIsQuickCaptureOpen((v) => !v);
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
  }, [handleQuickLock, isPinLocked, user, localSessionAllowed]);

  // Auto-dismiss Undo Trash toast after 7 seconds
  useEffect(() => {
    if (!undoTrashToast) return;
    const timer = setTimeout(() => setUndoTrashToast(null), 7000);
    return () => clearTimeout(timer);
  }, [undoTrashToast]);

  const backupOverdue = useMemo(
    () => isBackupOverdue(),
    [backupAuditTick]
  );

  const inboxNotebookId = useMemo(
    () => getInboxNotebookId(vault.notebooks),
    [vault.notebooks]
  );

  const privateNotebookIds = useMemo(
    () => new Set(vault.notebooks.filter((nb) => nb.isPrivate).map((nb) => nb.id)),
    [vault.notebooks]
  );

  const safeVisibleVaultNotes = useMemo(() => {
    const pinActive = hasPrivacyPin();
    return vault.notes.filter((note) => {
      if (!privateNotebookIds.has(note.notebookId)) return true;
      return !pinActive || unlockedPrivateNotebooks.includes(note.notebookId);
    });
  }, [vault.notes, privateNotebookIds, unlockedPrivateNotebooks]);

  useEffect(() => {
    if (!searchQuery) {
      setDebouncedSearchQuery('');
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 120);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const filteredNotes = useMemo(() => {
    const parsedSearch = parseSearchQuery(debouncedSearchQuery);
    const notebookNameMap = new Map(vault.notebooks.map((nb) => [nb.id, nb.name]));
    const todayIso = getLocalDateKey();
    const recentOrder = new Map(recentIds.map((id, idx) => [id, idx]));
    const pinActive = hasPrivacyPin();

    const list = vault.notes.filter((note) => {
      const inPrivateNb = privateNotebookIds.has(note.notebookId);
      if (activeView.type === 'trash') {
        if (prefs.protectTrashWithPin && pinActive && !isTrashUnlocked) return false;
        if (!note.isTrashed) return false;
      } else if (activeView.type === 'archived') {
        if (note.isTrashed || !note.isArchived) return false;
        if (inPrivateNb && pinActive && !unlockedPrivateNotebooks.includes(note.notebookId)) {
          return false;
        }
      } else if (activeView.type === 'notebook') {
        if (note.isTrashed || note.isArchived) return false;
        if (note.notebookId !== activeView.notebookId) return false;
        if (inPrivateNb && pinActive && !unlockedPrivateNotebooks.includes(note.notebookId)) {
          return false;
        }
      } else {
        if (note.isTrashed || note.isArchived || inPrivateNb) return false;
        if (!showSnoozedNotes && snoozedNotesMap[note.id]) return false;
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
        if (activeView.type === 'tag' && !note.tags.includes(activeView.tag)) return false;
      }

      if (
        selectedTags.length > 0 &&
        activeView.type !== 'trash' &&
        activeView.type !== 'archived' &&
        !selectedTags.every((t) => note.tags.includes(t))
      ) {
        return false;
      }

      if (quickFilter === 'priority' && !note.priority) return false;
      if (quickFilter === 'image' && !note.contentHtml.includes('<img')) return false;
      if (quickFilter === 'link' && !note.contentHtml.includes('<a ')) return false;
      if (quickFilter === 'untagged' && note.tags.length > 0) return false;
      if (quickFilter === 'today' && note.updatedAt.slice(0, 10) !== todayIso) return false;
      if (quickFilter === 'overdue' && getDueDateStatus(note.dueDate)?.tone !== 'overdue') return false;

      if (!parsedSearch.raw) return true;
      return noteMatchesParsedSearch(
        note,
        notebookNameMap.get(note.notebookId) || '',
        parsedSearch
      );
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
  }, [
    vault.notes,
    vault.notebooks,
    activeView,
    selectedTags,
    inboxNotebookId,
    privateNotebookIds,
    unlockedPrivateNotebooks,
    isTrashUnlocked,
    prefs.protectTrashWithPin,
    debouncedSearchQuery,
    quickFilter,
    sortBy,
    recentIds,
    showSnoozedNotes,
    snoozedNotesMap,
  ]);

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
    const res = await verifyPrivacyPinWithGuard(pin);
    if (!res.ok) {
      if (res.remainingSeconds > 0) {
        throw new Error(
          `Muitas tentativas incorretas. Aguarde ${res.remainingSeconds}s para tentar novamente.`
        );
      }
      throw new Error(
        `PIN incorreto. Restam ${res.remainingAttempts} tentativa${res.remainingAttempts === 1 ? '' : 's'} antes da pausa de segurança.`
      );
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
    flushLocalDraftWrites();
    pendingLocalVaultRef.current = null;
    pendingEmergencyDraftRef.current = null;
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
        icon: noteToSave.icon ?? null,
        coverColor: noteToSave.coverColor ?? null,
      });
      if (lastSavedHashRef.current.get(noteToSave.id) === hash) {
        setSaveState('saved');
        return;
      }

      if (user) {
        try {
          await updateFirestoreNote(user.uid, {
            ...noteToSave,
            recurrence: toFirestoreCompatRecurrence(noteToSave.recurrence as never),
          });
          lastSavedHashRef.current.set(noteToSave.id, hash);
          dirtyNotesRef.current.delete(noteToSave.id);
          pendingDirtyQueueFlushRef.current = false;
          persistDirtyQueue();
          if (pendingEmergencyDraftRef.current?.noteId === noteToSave.id) {
            pendingEmergencyDraftRef.current = null;
          }
          if (loadEmergencyDraft(noteToSave.id)) {
            clearEmergencyDraft(noteToSave.id);
            setEmergencyDraft(loadEmergencyDraft());
          }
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
        if (pendingEmergencyDraftRef.current?.noteId === noteToSave.id) {
          pendingEmergencyDraftRef.current = null;
        }
        if (loadEmergencyDraft(noteToSave.id)) {
          clearEmergencyDraft(noteToSave.id);
          setEmergencyDraft(loadEmergencyDraft());
        }
        setSaveState('saved');
      } catch {
        setSaveState('offline');
      }
    },
    [getApiBase, user, persistDirtyQueue]
  );
  persistNoteRemoteRef.current = persistNoteRemote;

  function handleUpdateNote(id: string, patch: Partial<Note>) {
    const existing = vaultRef.current.notes.find((n) => n.id === id);
    if (!existing) return;

    const now = new Date().toISOString();
    const baseUpdatedAt = dirtyNotesRef.current.get(id)?.baseUpdatedAt ?? existing.updatedAt;
    const wordDelta =
      patch.contentText !== undefined
        ? Math.max(0, countWords(patch.contentText || '') - countWords(existing.contentText || ''))
        : 0;

    const sanitizedPatchRecurrence =
      patch.recurrence !== undefined
        ? toFirestoreCompatRecurrence(patch.recurrence as never)
        : existing.recurrence;

    const merged: Note = {
      ...existing,
      ...patch,
      recurrence: sanitizedPatchRecurrence,
      contentHtml:
        patch.contentHtml !== undefined ? sanitizeHtml(patch.contentHtml) : existing.contentHtml,
      updatedAt: now,
    };

    let queuedLocalWrite = false;
    if (
      (patch.contentHtml !== undefined || patch.title !== undefined) &&
      !merged.isTrashed &&
      !isNoteEncryptedHtml(merged.contentHtml)
    ) {
      pendingEmergencyDraftRef.current = {
        noteId: id,
        title: merged.title,
        contentHtml: merged.contentHtml,
        savedAt: now,
      };
      queuedLocalWrite = true;
    }

    if (user) {
      dirtyNotesRef.current.set(id, { note: merged, baseUpdatedAt });
      pendingDirtyQueueFlushRef.current = true;
      queuedLocalWrite = true;
    }
    pendingRemoteNotesRef.current.set(id, merged);

    setVault((prev) => {
      const nextNotes = prev.notes.map((n) => (n.id === id ? merged : n));
      const nextVault: VaultData = { ...prev, notes: nextNotes, lastSyncedAt: now };
      if (!user) {
        pendingLocalVaultRef.current = nextVault;
      }
      return nextVault;
    });

    if (wordDelta > 0 && wordDelta < 400) {
      pendingWordDeltaRef.current += wordDelta;
      queuedLocalWrite = true;
    }

    if (queuedLocalWrite || !user) {
      scheduleLocalDraftWrites();
    }

    setSaveState('saving');
    const prevTimer = pendingSaveTimersRef.current.get(id);
    if (prevTimer) clearTimeout(prevTimer);

    const delayMs = user ? 1100 : 450;
    const timer = setTimeout(() => {
      pendingSaveTimersRef.current.delete(id);
      const pending = pendingRemoteNotesRef.current.get(id) ?? merged;
      pendingRemoteNotesRef.current.delete(id);
      void persistNoteRemoteRef.current(pending);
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

  async function handleQuickCaptureNewNote(payload: {
    title: string;
    body: string;
    tags: string[];
    notebookId: string;
    asChecklist: boolean;
    openAfterSave: boolean;
    reminderAt?: string | null;
  }) {
    const now = new Date().toISOString();
    const targetNotebookId = payload.notebookId || (await ensureTargetNotebookId(now));
    if (!targetNotebookId) return;

    const { html: cleanHtml, hasChecklist } = formatCaptureBodyToHtml(
      payload.body,
      payload.asChecklist
    );
    const firstLine = payload.body.trim().split(/\r?\n/)[0]?.trim() || '';
    const finalTitle =
      payload.title.trim() ||
      (firstLine ? firstLine.slice(0, 64) : 'Captura rápida');

    const newNote: Note = {
      id: `note-${crypto.randomUUID()}`,
      notebookId: targetNotebookId,
      title: finalTitle,
      contentHtml: cleanHtml,
      contentText: htmlToPlainText(cleanHtml),
      tags: payload.tags,
      reminderAt: payload.reminderAt ?? null,
      isFavorite: false,
      isTrashed: false,
      hasChecklist,
      orderIndex: getMinOrderIndex() - 10,
      createdAt: now,
      updatedAt: now,
    };

    if (payload.openAfterSave) {
      await createAndPersistNote(newNote, true);
      setActionToast('Nota salva e aberta!');
      return;
    }

    setSaveState('saving');
    if (user) {
      try {
        await createFirestoreNote(user.uid, newNote);
        setSaveState('saved');
        setActionToast('Captura salva sem sair da nota atual!');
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
    setActionToast('Captura salva sem sair da nota atual!');
  }

  function handleQuickCaptureAppendToCurrent(payload: {
    title: string;
    body: string;
    asChecklist: boolean;
  }) {
    if (!selectedNote || isNoteEncryptedHtml(selectedNote.contentHtml)) return;
    const { html: capturedHtml, hasChecklist } = formatCaptureBodyToHtml(
      payload.body,
      payload.asChecklist
    );
    const safeEscTitle = payload.title
      .trim()
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const headingHtml = safeEscTitle ? `<h3>${safeEscTitle}</h3>` : '';
    const baseHtml = selectedNote.contentHtml?.trim() || '<p></p>';
    const appendedHtml = sanitizeHtml(`${baseHtml}<hr />${headingHtml}${capturedHtml}`);
    handleUpdateNote(selectedNote.id, {
      contentHtml: appendedHtml,
      contentText: htmlToPlainText(appendedHtml),
      hasChecklist: Boolean(selectedNote.hasChecklist || hasChecklist),
    });
    setActionToast('Captura anexada à nota atual!');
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
      setIsEditing(true);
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
    parentId: string | null = null,
    isPrivate = false
  ) {
    const now = new Date().toISOString();
    const cleanParentId = parentId && parentId !== id ? parentId : null;

    if (isPrivate) {
      setUnlockedPrivateNotebooks((prev) => (prev.includes(id) ? prev : [...prev, id]));
      if (!hasPrivacyPin()) {
        setActionToast('Caderno marcado como privado! Defina um PIN para protegê-lo.');
      }
    } else {
      setUnlockedPrivateNotebooks((prev) => prev.filter((x) => x !== id));
    }

    if (user) {
      try {
        await updateFirestoreNotebook(
          user.uid,
          id,
          name,
          color,
          icon,
          isPinned,
          cleanParentId,
          isPrivate
        );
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
            ? {
                ...nb,
                name,
                color,
                icon,
                isPinned,
                isPrivate,
                parentId: cleanParentId,
                updatedAt: now,
              }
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
        body: JSON.stringify({ name, color, icon, isPinned, isPrivate, parentId: cleanParentId }),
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

    // Prevent any debounced/dirty note saves from writing back the deleted notebookId
    let touchedDirtyQueue = false;
    for (const [noteId, queuedNote] of pendingRemoteNotesRef.current.entries()) {
      if (queuedNote.notebookId === id) {
        pendingRemoteNotesRef.current.set(noteId, {
          ...queuedNote,
          notebookId: fallbackId,
          updatedAt: now,
        });
      }
    }
    for (const [noteId, dirty] of dirtyNotesRef.current.entries()) {
      if (dirty.note.notebookId === id) {
        dirtyNotesRef.current.set(noteId, {
          ...dirty,
          note: { ...dirty.note, notebookId: fallbackId, updatedAt: now },
        });
        touchedDirtyQueue = true;
      }
    }
    if (touchedDirtyQueue) {
      persistDirtyQueue();
    }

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

  function executeMoveToTrash(id: string, clearReminder = false) {
    const existing = vault.notes.find((n) => n.id === id);
    handleUpdateNote(id, {
      isTrashed: true,
      isFavorite: false,
      isPinned: false,
      ...(clearReminder ? { reminderAt: null, recurrence: null } : {}),
    });
    if (clearReminder) {
      setReminderMetaMap(updateNoteReminderMeta(id, { recurrence: null, isCritical: false, snoozeCount: 0 }));
    }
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

  function handleMoveToTrash(id: string) {
    const existing = vault.notes.find((n) => n.id === id);
    if (
      existing?.reminderAt &&
      !Number.isNaN(new Date(existing.reminderAt).getTime()) &&
      new Date(existing.reminderAt).getTime() > Date.now()
    ) {
      setTrashGuardNoteId(id);
      return;
    }
    executeMoveToTrash(id, false);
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
    setActionToast(`${ids.length} nota(s) fixada(s)!`);
  }

  async function handleBatchPriority(ids: string[], priority: NotePriority | null) {
    await applyBatchPatch(ids, { priority });
    setActionToast(`Prioridade atualizada em ${ids.length} nota(s)!`);
  }

  async function handleBatchAddTag(ids: string[], rawTag: string) {
    const cleanTag = rawTag.trim().replace(/^#/, '').slice(0, 40).toLowerCase();
    if (!cleanTag || ids.length === 0) return;

    const now = new Date().toISOString();
    const idSet = new Set(ids);
    const updates: Array<{ id: string; tags: string[] }> = [];
    const updatedNotesForApi: Note[] = [];

    for (const n of vaultRef.current.notes) {
      if (!idSet.has(n.id) || n.tags.includes(cleanTag)) continue;
      const nextTags = [...n.tags, cleanTag].slice(0, 20);
      updates.push({ id: n.id, tags: nextTags });
      updatedNotesForApi.push({ ...n, tags: nextTags, updatedAt: now });
    }
    if (updates.length === 0) {
      setActionToast(`Etiqueta #${cleanTag} já está presente nas notas selecionadas.`);
      return;
    }

    const tagsById = new Map(updates.map((u) => [u.id, u.tags]));
    setVault((prev) => {
      const nextVault: VaultData = {
        ...prev,
        notes: prev.notes.map((n) => {
          const nextTags = tagsById.get(n.id);
          return nextTags ? { ...n, tags: nextTags, updatedAt: now } : n;
        }),
        lastSyncedAt: now,
      };
      if (!user) saveLocalVault(nextVault);
      return nextVault;
    });

    setActionToast(`Etiqueta #${cleanTag} adicionada a ${updates.length} nota(s)!`);
    setSaveState('saving');

    if (user) {
      try {
        await batchUpdateFirestoreTags(user.uid, updates);
        setSaveState('saved');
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
      setSaveState('saved');
    } catch {
      setSaveState('offline');
    }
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

  // "Excluir todas as notas": manda para a lixeira (mesma exclusão de sempre,
  // com sincronização e ponte) todas as notas fora da lixeira, menos as
  // protegidas não desbloqueadas. Recalcula na hora, nunca confia em contagem
  // antiga da tela.
  async function handleDeleteAllNotes(): Promise<{ deleted: number; protectedKept: number }> {
    const partition = partitionDeleteAllNotes(
      vaultRef.current.notes,
      privateNotebookIds,
      unlockedPrivateNotebooks
    );
    if (partition.deletableIds.length === 0) {
      return { deleted: 0, protectedKept: partition.protectedIds.length };
    }
    if (selectedNoteId && partition.deletableIds.includes(selectedNoteId)) {
      setIsEditing(false);
      setMobileShowEditor(false);
      setSelectedNoteId(null);
    }
    await applyBatchPatch(partition.deletableIds, {
      isTrashed: true,
      isFavorite: false,
      isPinned: false,
    });
    setActionToast(
      partition.protectedIds.length > 0
        ? `${partition.deletableIds.length} nota(s) movida(s) para a lixeira. ${partition.protectedIds.length} protegida(s) ficaram.`
        : `${partition.deletableIds.length} nota(s) movida(s) para a lixeira.`
    );
    return {
      deleted: partition.deletableIds.length,
      protectedKept: partition.protectedIds.length,
    };
  }

  function cleanupDeletedNotesLocalArtifacts(deletedIds: string[]) {
    if (deletedIds.length === 0) return;
    const deletedSet = new Set(deletedIds);
    let latestMetaMap: Record<string, ReminderMeta> | null = null;
    let touchedDirtyQueue = false;
    for (const deletedId of deletedIds) {
      const pendingTimer = pendingSaveTimersRef.current.get(deletedId);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingSaveTimersRef.current.delete(deletedId);
      }
      pendingRemoteNotesRef.current.delete(deletedId);
      lastSavedHashRef.current.delete(deletedId);
      if (dirtyNotesRef.current.delete(deletedId)) {
        touchedDirtyQueue = true;
      }
      if (pendingEmergencyDraftRef.current?.noteId === deletedId) {
        pendingEmergencyDraftRef.current = null;
      }
      clearEmergencyDraft(deletedId);
      clearBiometricNotePassword(deletedId);
      clearNoteVersions(deletedId);
      latestMetaMap = clearNoteReminderMeta(deletedId);
    }
    if (pendingLocalVaultRef.current) {
      pendingLocalVaultRef.current = {
        ...pendingLocalVaultRef.current,
        notes: pendingLocalVaultRef.current.notes.filter((n) => !deletedSet.has(n.id)),
      };
    }
    if (touchedDirtyQueue) {
      pendingDirtyQueueFlushRef.current = false;
      persistDirtyQueue();
    }
    if (latestMetaMap) {
      setReminderMetaMap(latestMetaMap);
    }
    setChecklistReminders((prev) => {
      const next = prev.filter((item) => !deletedSet.has(item.noteId));
      if (next.length !== prev.length) {
        saveChecklistReminders(next);
        return next;
      }
      return prev;
    });
    setPinnedMiniTabs((prev) => {
      const next = prev.filter((id) => !deletedSet.has(id));
      if (next.length !== prev.length) {
        savePinnedMiniTabs(next);
        return next;
      }
      return prev;
    });
    if (floatingNoteId && deletedSet.has(floatingNoteId)) {
      setFloatingNoteId(null);
    }
    if (teleprompterNote && deletedSet.has(teleprompterNote.id)) {
      setTeleprompterNote(null);
    }
  }

  async function executeDeleteForever(id: string) {
    const now = new Date().toISOString();
    setSelectedNoteId(null);
    setIsEditing(false);
    setMobileShowEditor(false);
    cleanupDeletedNotesLocalArtifacts([id]);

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

  async function handleDeleteForever(id: string) {
    if (prefs.protectTrashWithPin && hasPrivacyPin() && !isTrashUnlocked) {
      setPinChallenge({
        title: 'Excluir Permanentemente',
        description: 'Digite seu PIN para confirmar a exclusão permanente desta nota.',
        onVerified: () => {
          setIsTrashUnlocked(true);
          void executeDeleteForever(id);
        },
      });
      return;
    }
    await executeDeleteForever(id);
  }

  async function deleteTrashIds(trashedIds: string[]) {
    if (trashedIds.length === 0) return;
    const now = new Date().toISOString();

    if (selectedNoteId && trashedIds.includes(selectedNoteId)) {
      setSelectedNoteId(null);
      setIsEditing(false);
      setMobileShowEditor(false);
    }
    cleanupDeletedNotesLocalArtifacts(trashedIds);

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
    if (trashedIds.length === 0) return;
    if (prefs.protectTrashWithPin && hasPrivacyPin() && !isTrashUnlocked) {
      setPinChallenge({
        title: 'Esvaziar Lixeira',
        description: 'Digite seu PIN para esvaziar a Lixeira permanentemente.',
        onVerified: () => {
          setIsTrashUnlocked(true);
          void deleteTrashIds(trashedIds);
        },
      });
      return;
    }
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
    if (prefs.protectTrashWithPin && hasPrivacyPin() && !isTrashUnlocked) {
      setPinChallenge({
        title: 'Limpar Lixeira Antiga',
        description: 'Digite seu PIN para excluir notas antigas permanentemente.',
        onVerified: async () => {
          setIsTrashUnlocked(true);
          await deleteTrashIds(oldIds);
          setActionToast(`${oldIds.length} notas antigas removidas permanentemente.`);
        },
      });
      return;
    }
    await deleteTrashIds(oldIds);
    setActionToast(`${oldIds.length} notas antigas removidas permanentemente.`);
  }

  async function handleSaveConflictCopy(sourceNote: Note, localPlainHtml: string) {
    const now = new Date().toISOString();
    const cleanHtml = sanitizeHtml(localPlainHtml || '<p></p>');
    const copyNote: Note = {
      ...sourceNote,
      id: `note-${crypto.randomUUID()}`,
      title: `${sourceNote.title.trim() || 'Nota sem título'} (Minha cópia)`,
      contentHtml: cleanHtml,
      contentText: htmlToPlainText(cleanHtml),
      tags: Array.from(new Set([...sourceNote.tags, 'conflito'])).slice(0, 20),
      isPinned: false,
      isFavorite: false,
      isTrashed: false,
      orderIndex: getMinOrderIndex() - 10,
      createdAt: now,
      updatedAt: now,
    };
    await createAndPersistNote(copyNote, false);
    setActionToast('Sua versão foi salva em uma nota separada!');
  }

  function requestSelectView(view: ActiveView) {
    const pinActive = hasPrivacyPin();
    if (view.type === 'trash' && prefs.protectTrashWithPin && pinActive && !isTrashUnlocked) {
      setPinChallenge({
        title: 'Lixeira Protegida',
        description: 'Digite seu PIN para abrir a Lixeira.',
        onVerified: () => {
          setIsTrashUnlocked(true);
          setSelectedTags([]);
          setActiveView(view);
          setIsEditing(false);
          setMobileShowEditor(false);
          setKanbanShowEditor(false);
        },
      });
      return;
    }
    if (view.type === 'notebook' && privateNotebookIds.has(view.notebookId) && pinActive && !unlockedPrivateNotebooks.includes(view.notebookId)) {
      const nb = vault.notebooks.find((b) => b.id === view.notebookId);
      setPinChallenge({
        title: nb ? `Caderno Privado: ${nb.name}` : 'Caderno Privado',
        description: 'Digite seu PIN para visualizar as notas deste caderno privado.',
        onVerified: () => {
          setUnlockedPrivateNotebooks((prev) =>
            prev.includes(view.notebookId) ? prev : [...prev, view.notebookId]
          );
          setSelectedTags([]);
          setActiveView(view);
          setIsEditing(false);
          setMobileShowEditor(false);
          setKanbanShowEditor(false);
        },
      });
      return;
    }
    setSelectedTags([]);
    setActiveView(view);
    setIsEditing(false);
    setMobileShowEditor(false);
    setKanbanShowEditor(false);
  }

  function handleToggleMultiTag(tag: string) {
    if (activeView.type === 'trash' || activeView.type === 'archived') {
      setActiveView({ type: 'all' });
    }
    setSelectedTags((prev) => {
      if (prev.includes(tag)) {
        return prev.filter((t) => t !== tag);
      }
      if (activeView.type === 'tag' && activeView.tag !== tag) {
        const merged = prev.includes(activeView.tag)
          ? [...prev, tag]
          : [activeView.tag, ...prev, tag];
        setActiveView({ type: 'all' });
        return Array.from(new Set(merged));
      }
      return [...prev, tag];
    });
  }

  function handleSelectCuratedTheme(theme: AppThemeDefinition) {
    updatePrefs({
      colorTheme: theme.id,
      themeMode: theme.isDark ? 'dark' : 'light',
    });
    setActionToast(`Tema "${theme.name}" aplicado.`);
  }

  function handleOpenMediaReader(target: MediaReaderTarget | null) {
    setMediaReaderState({ isOpen: true, target });
  }

  function handleCloseMediaReader() {
    setMediaReaderState((prev) => {
      if (prev.target?.src.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(prev.target.src);
        } catch {
          // ignore
        }
      }
      return { isOpen: false, target: null };
    });
  }

  async function handleCreateNoteFromDocument(payload: {
    title: string;
    contentHtml: string;
    contentText: string;
  }) {
    const now = new Date().toISOString();
    const targetNotebookId = await ensureTargetNotebookId(now);
    if (!targetNotebookId) return;
    const cleanHtml = sanitizeHtml(payload.contentHtml).slice(0, 235000);
    const cleanText = (payload.contentText || htmlToPlainText(cleanHtml)).slice(0, 140000);

    await createAndPersistNote(
      {
        id: `note-${crypto.randomUUID()}`,
        notebookId: targetNotebookId,
        title: payload.title.slice(0, 240) || 'Documento importado',
        contentHtml: cleanHtml || '<p></p>',
        contentText: cleanText,
        tags: ['documento'],
        isFavorite: false,
        isTrashed: false,
        hasChecklist: false,
        orderIndex: getMinOrderIndex() - 10,
        createdAt: now,
        updatedAt: now,
      },
      true
    );
    setActionToast('Nota criada a partir do documento no leitor!');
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
      bgColor: source.bgColor ?? null,
      icon: source.icon ?? null,
      coverColor: source.coverColor ?? null,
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
    pushNavHistory(duplicated.id);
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

  function handleMoveNoteToNotebook(noteId: string, notebookId: string) {
    const note = vault.notes.find((n) => n.id === noteId);
    const nb = vault.notebooks.find((b) => b.id === notebookId);
    if (!note || !nb) return;
    if (note.notebookId === notebookId && !note.isTrashed && !note.isArchived) return;
    handleUpdateNote(noteId, { notebookId, isTrashed: false, isArchived: false });
    setActionToast(`Nota movida para "${nb.name}".`);
  }

  function handleArchiveNote(noteId: string, archive: boolean) {
    const note = vault.notes.find((n) => n.id === noteId);
    if (!note) return;
    const clearRem = archive && reminderSettings.clearOnArchive;
    handleUpdateNote(noteId, {
      isArchived: archive,
      isTrashed: false,
      ...(archive ? { isPinned: false } : {}),
      ...(clearRem ? { reminderAt: null, recurrence: null } : {}),
    });
    if (clearRem) {
      setReminderMetaMap(updateNoteReminderMeta(noteId, { recurrence: null, isCritical: false, snoozeCount: 0 }));
    }
    setActionToast(
      archive
        ? clearRem
          ? 'Nota arquivada e lembrete limpo.'
          : 'Nota arquivada.'
        : 'Nota restaurada do arquivo.'
    );
  }

  function handleDropFavoriteNote(noteId: string) {
    const note = vault.notes.find((n) => n.id === noteId);
    if (!note) return;
    if (note.isFavorite && !note.isTrashed) return;
    handleUpdateNote(noteId, { isFavorite: true, isTrashed: false });
    setActionToast('Nota adicionada às Favoritas!');
  }

  function handleDropArchiveNote(noteId: string) {
    handleArchiveNote(noteId, true);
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
    const { parseUniversalImportFiles } = await import('./utils/importers');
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

  function pushNavHistory(noteId: string) {
    setNavHistory((prev) => {
      const currentAtIdx = navIndex >= 0 && navIndex < prev.length ? prev[navIndex] : null;
      if (currentAtIdx === noteId) return prev;
      const base = navIndex >= 0 ? prev.slice(0, navIndex + 1) : prev;
      const appended = [...base, noteId];
      const trimmed = appended.length > 40 ? appended.slice(appended.length - 40) : appended;
      setNavIndex(trimmed.length - 1);
      return trimmed;
    });
  }

  function handleOpenInNewTab(noteId: string) {
    setOpenTabIds((prev) => {
      if (prev.includes(noteId)) return prev;
      const next = [...prev, noteId];
      return next.length > 8 ? next.slice(next.length - 8) : next;
    });
    handleSelectInternalNote(noteId);
  }

  function handleCloseTab(tabId: string) {
    setClosedTabIds((prev) => [tabId, ...prev.filter((id) => id !== tabId)].slice(0, 12));
    const remaining = openTabIds.filter((id) => id !== tabId);
    setOpenTabIds(remaining);
    if (selectedNoteId !== tabId) return;
    const closedIdx = openTabIds.indexOf(tabId);
    const fallbackTabId =
      remaining[Math.min(closedIdx, remaining.length - 1)] ||
      filteredNotes.find((n) => n.id !== tabId)?.id ||
      null;
    if (fallbackTabId) {
      handleSelectInternalNote(fallbackTabId);
    } else {
      setSelectedNoteId(null);
      setIsEditing(false);
    }
  }

  function handleReopenClosedTab() {
    const activeIds = new Set(vault.notes.filter((n) => !n.isTrashed).map((n) => n.id));
    const idx = closedTabIds.findIndex((id) => activeIds.has(id));
    if (idx === -1) return;
    const targetId = closedTabIds[idx];
    setClosedTabIds((prev) => prev.filter((_, i) => i > idx));
    handleOpenInNewTab(targetId);
  }

  const canGoBack = useMemo(() => {
    for (let i = navIndex - 1; i >= 0; i--) {
      if (vault.notes.some((n) => n.id === navHistory[i])) return true;
    }
    return false;
  }, [navHistory, navIndex, vault.notes]);

  const canGoForward = useMemo(() => {
    for (let i = navIndex + 1; i < navHistory.length; i++) {
      if (vault.notes.some((n) => n.id === navHistory[i])) return true;
    }
    return false;
  }, [navHistory, navIndex, vault.notes]);

  function handleGoBack() {
    for (let i = navIndex - 1; i >= 0; i--) {
      const candidate = navHistory[i];
      if (vault.notes.some((n) => n.id === candidate)) {
        setNavIndex(i);
        handleSelectInternalNote(candidate, { skipHistory: true });
        return;
      }
    }
  }

  function handleGoForward() {
    for (let i = navIndex + 1; i < navHistory.length; i++) {
      const candidate = navHistory[i];
      if (vault.notes.some((n) => n.id === candidate)) {
        setNavIndex(i);
        handleSelectInternalNote(candidate, { skipHistory: true });
        return;
      }
    }
  }

  shortcutActionsRef.current = {
    reopenClosedTab: handleReopenClosedTab,
    goBack: handleGoBack,
    goForward: handleGoForward,
    createNewNote: () => void handleCreateNote('blank'),
  };

  function handleSelectInternalNote(targetId: string, opts?: { skipHistory?: boolean }) {
    const target = vault.notes.find((n) => n.id === targetId);
    if (!target) return;

    const openTarget = () => {
      if (target.isTrashed) {
        setActiveView({ type: 'trash' });
      } else if (target.isArchived) {
        setActiveView({ type: 'archived' });
      } else if (target.notebookId && privateNotebookIds.has(target.notebookId)) {
        setActiveView({ type: 'notebook', notebookId: target.notebookId });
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
      if (targetId !== selectedNoteId) {
        setIsEditing(false);
      }
      setSelectedNoteId(targetId);
      if (!opts?.skipHistory) {
        pushNavHistory(targetId);
      }
      setMobileShowEditor(true);
    };

    const pinActive = hasPrivacyPin();
    if (target.isTrashed && prefs.protectTrashWithPin && pinActive && !isTrashUnlocked) {
      setPinChallenge({
        title: 'Lixeira Protegida',
        description: 'Digite seu PIN para abrir esta nota na Lixeira.',
        onVerified: () => {
          setIsTrashUnlocked(true);
          openTarget();
        },
      });
      return;
    }

    if (
      !target.isTrashed &&
      target.notebookId &&
      privateNotebookIds.has(target.notebookId) &&
      pinActive &&
      !unlockedPrivateNotebooks.includes(target.notebookId)
    ) {
      const nb = vault.notebooks.find((b) => b.id === target.notebookId);
      setPinChallenge({
        title: nb ? `Caderno Privado: ${nb.name}` : 'Caderno Privado',
        description: 'Digite seu PIN para abrir esta nota privada.',
        onVerified: () => {
          setUnlockedPrivateNotebooks((prev) =>
            prev.includes(target.notebookId!) ? prev : [...prev, target.notebookId!]
          );
          openTarget();
        },
      });
      return;
    }

    openTarget();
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

  const getMaskedNoteForNotification = useCallback(
    (note: Note): Note => {
      const shouldMask =
        presenterPrivacyMode || Boolean(note.isLocked) || privateNotebookIds.has(note.notebookId);
      if (!shouldMask) return note;
      return { ...note, title: '🔒 Lembrete privado' };
    },
    [presenterPrivacyMode, privateNotebookIds]
  );

  const dueReminders = useMemo(() => {
    return safeVisibleVaultNotes
      .filter((n) => {
        if (n.isTrashed || n.isArchived || !n.reminderAt) return false;
        const ts = new Date(n.reminderAt).getTime();
        if (Number.isNaN(ts) || ts > nowTick) return false;
        const key = `${n.id}:${n.reminderAt}`;
        return !dismissedReminderKeys.includes(key);
      })
      .sort((a, b) => (a.reminderAt || '').localeCompare(b.reminderAt || ''));
  }, [safeVisibleVaultNotes, nowTick, dismissedReminderKeys]);

  const upcomingReminders = useMemo(() => {
    return safeVisibleVaultNotes
      .filter((n) => {
        if (n.isTrashed || n.isArchived || !n.reminderAt) return false;
        const ts = new Date(n.reminderAt).getTime();
        return !Number.isNaN(ts) && ts > nowTick;
      })
      .sort((a, b) => (a.reminderAt || '').localeCompare(b.reminderAt || ''));
  }, [safeVisibleVaultNotes, nowTick]);

  const dueChecklistReminders = useMemo(() => {
    return checklistReminders.filter((item) => {
      if (item.done) return false;
      const ts = new Date(item.reminderAt).getTime();
      return !Number.isNaN(ts) && ts <= nowTick;
    });
  }, [checklistReminders, nowTick]);

  // Tab title live due badge
  useEffect(() => {
    const totalDue = dueReminders.length + dueChecklistReminders.length;
    document.title = totalDue > 0 ? `(${totalDue}) Lembrete! · NotaViva` : 'NotaViva';
    return () => {
      document.title = 'NotaViva';
    };
  }, [dueReminders.length, dueChecklistReminders.length]);

  // Auto-clean expired Trash notes according to prefs.trashAutoEmptyDays
  useEffect(() => {
    function handleExternalNoteLinkClick(e: MouseEvent) {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (!target || typeof target.closest !== 'function') return;
      const anchor = target.closest('a');
      if (!anchor || !anchor.closest('.notaviva-editor')) return;
      if (anchor.classList.contains('nv-attachment') || anchor.hasAttribute('download')) return;

      const href = (anchor.getAttribute('href') || '').trim();
      if (!href || href.startsWith('#') || anchor.hasAttribute('data-note-id')) return;

      anchor.setAttribute('target', '_blank');
      anchor.setAttribute('rel', 'noopener noreferrer');

      if (e.altKey && anchor.closest('[contenteditable="true"]')) {
        return;
      }

      const normalizedHref = href.startsWith('//')
        ? `https:${href}`
        : !/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith('/') && href.includes('.')
        ? `https://${href}`
        : href;

      try {
        const parsed = new URL(normalizedHref);
        if (['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol)) {
          e.preventDefault();
          const externalLink = document.createElement('a');
          externalLink.href = parsed.href;
          externalLink.target = '_blank';
          externalLink.rel = 'noopener noreferrer';
          document.body.appendChild(externalLink);
          externalLink.click();
          externalLink.remove();
          return;
        }
      } catch {
        // Ignore malformed external URL
      }
      e.preventDefault();
    }

    document.addEventListener('click', handleExternalNoteLinkClick);
    return () => document.removeEventListener('click', handleExternalNoteLinkClick);
  }, []);

  useEffect(() => {
    const inWorkspace = Boolean(user) || localSessionAllowed;
    if (!inWorkspace || isLoading || isPinLocked || prefs.trashAutoEmptyDays <= 0) return;
    const expiredIds = vault.notes
      .filter((n) => n.isTrashed && getDaysSince(n.updatedAt) >= prefs.trashAutoEmptyDays)
      .map((n) => n.id);
    if (expiredIds.length === 0) return;
    const runKey = `${prefs.trashAutoEmptyDays}:${expiredIds.join(',')}`;
    if (autoTrashRanKeyRef.current === runKey) return;
    autoTrashRanKeyRef.current = runKey;
    void deleteTrashIds(expiredIds).then(() => {
      setActionToast(
        `${expiredIds.length} nota(s) com mais de ${prefs.trashAutoEmptyDays} dias removida(s) da lixeira.`
      );
    });
  }, [user, localSessionAllowed, isLoading, isPinLocked, prefs.trashAutoEmptyDays, vault.notes]);

  // Super Reminders engine: Pre-alerts, Quiet Hours, Pomodoro DND, Offline Sound, TTS & Critical Modal
  useEffect(() => {
    const inWorkspace = Boolean(user) || localSessionAllowed;
    if (!inWorkspace || isPinLocked) return;

    const inQuiet = isWithinQuietHours(reminderSettings);
    const pomoPaused = reminderSettings.pauseNonCriticalDuringPomodoro && isPomodoroRunningFlag();
    const canNotify =
      prefs.notificationsEnabled && getReminderNotificationPermission() === 'granted';

    // Pre-alerts before due time
    for (const note of upcomingReminders) {
      if (!note.reminderAt) continue;
      const meta = reminderMetaMap[note.id];
      const preMins = meta?.preAlertMinutes || 0;
      if (!preMins) continue;
      const targetMs = new Date(note.reminderAt).getTime();
      const preMs = targetMs - preMins * 60_000;
      if (nowTick < preMs || nowTick >= targetMs) continue;
      const preKey = `pre:${note.id}:${note.reminderAt}:${preMins}`;
      if (triggeredPreAlertKeysRef.current.has(preKey)) continue;
      if (inQuiet || (pomoPaused && !meta?.isCritical)) continue;
      triggeredPreAlertKeysRef.current.add(preKey);
      if (canNotify) {
        const masked = getMaskedNoteForNotification(note);
        void dispatchReminderNotification(
          { ...masked, title: `⏳ Em ${preMins} min: ${masked.title}` },
          (targetId) => handleSelectInternalNote(targetId)
        );
      }
      if (reminderSettings.soundEnabled) {
        playReminderChime('soft');
      }
    }

    // Due note reminders
    for (const note of dueReminders) {
      if (!note.reminderAt) continue;
      const key = `${note.id}:${note.reminderAt}`;
      const meta = reminderMetaMap[note.id];

      if (meta?.isCritical && !triggeredCriticalKeysRef.current.has(key) && !inQuiet) {
        triggeredCriticalKeysRef.current.add(key);
        setCriticalReminderNote(note);
      }

      if (notifiedReminderKeysRef.current.has(key)) continue;
      if (inQuiet || (pomoPaused && !meta?.isCritical)) continue;

      notifiedReminderKeysRef.current.add(key);
      markReminderKeyNotified(key);

      if (canNotify) {
        void dispatchReminderNotification(getMaskedNoteForNotification(note), (targetId) => {
          handleSelectInternalNote(targetId);
        });
      }
      if (reminderSettings.soundEnabled) {
        playReminderChime(reminderSettings.soundTone);
      }
      if (reminderSettings.speakAlert) {
        const spoken =
          presenterPrivacyMode || note.isLocked
            ? 'Lembrete privado'
            : note.title.trim() || 'Nota sem título';
        speakReminderAlert(spoken);
      }
    }

    // Checklist reminders
    for (const item of dueChecklistReminders) {
      const cKey = `chk:${item.id}:${item.reminderAt}`;
      if (notifiedReminderKeysRef.current.has(cKey)) continue;
      if (inQuiet || pomoPaused) continue;
      notifiedReminderKeysRef.current.add(cKey);
      markReminderKeyNotified(cKey);
      if (canNotify) {
        void dispatchReminderNotification(
          {
            id: item.noteId,
            title: presenterPrivacyMode ? '🔒 Tarefa privada' : `☑️ Tarefa: ${item.taskText}`,
            reminderAt: item.reminderAt,
          },
          (targetId) => handleSelectInternalNote(targetId)
        );
      }
      if (reminderSettings.soundEnabled) {
        playReminderChime(reminderSettings.soundTone);
      }
    }
  }, [
    dueReminders,
    upcomingReminders,
    dueChecklistReminders,
    nowTick,
    prefs.notificationsEnabled,
    isPinLocked,
    user,
    localSessionAllowed,
    reminderMetaMap,
    reminderSettings,
    presenterPrivacyMode,
    getMaskedNoteForNotification,
  ]);

  // Execute queued PWA shortcut (?action=...) or Android Share Target payload (?share_title/text/url)
  useEffect(() => {
    if (!pendingUrlIntent) return;
    const inWorkspace = Boolean(user) || localSessionAllowed;
    if (!inWorkspace || isLoading || isPinLocked) return;

    const intent = pendingUrlIntent;
    setPendingUrlIntent(null);

    if (intent.shareTitle || intent.shareText || intent.shareUrl) {
      const now = new Date().toISOString();
      void (async () => {
        const targetNotebookId = inboxNotebookId || (await ensureTargetNotebookId(now));
        if (!targetNotebookId) return;
        const combinedBody = [intent.shareText, intent.shareUrl].filter(Boolean).join('\n\n');
        const { html: cleanHtml, hasChecklist } = formatCaptureBodyToHtml(combinedBody, false);
        const sharedNote: Note = {
          id: `note-${crypto.randomUUID()}`,
          notebookId: targetNotebookId,
          title:
            intent.shareTitle ||
            (intent.shareUrl ? 'Link compartilhado' : 'Conteúdo compartilhado'),
          contentHtml: cleanHtml,
          contentText: htmlToPlainText(cleanHtml),
          tags: ['compartilhado'],
          isFavorite: false,
          isTrashed: false,
          hasChecklist,
          orderIndex: getMinOrderIndex() - 10,
          createdAt: now,
          updatedAt: now,
        };
        await createAndPersistNote(sharedNote, true);
        setActionToast('Conteúdo compartilhado salvo na Caixa de Entrada!');
      })();
      return;
    }

    if (intent.action === 'new-note') {
      void handleCreateNote('blank');
    } else if (intent.action === 'quick-capture') {
      setIsQuickCaptureOpen(true);
    } else if (intent.action === 'daily-note') {
      void handleOpenDailyNote();
    } else if (intent.action === 'tasks') {
      setActiveView({ type: 'alltasks' });
      setMobileShowEditor(false);
    }
  }, [pendingUrlIntent, user, localSessionAllowed, isLoading, isPinLocked, inboxNotebookId]);

  function handleUpdateNoteReminderMeta(
    noteId: string,
    reminderAt: string | null,
    patch?: Partial<ReminderMeta>
  ) {
    const nextMap = updateNoteReminderMeta(noteId, patch || {});
    setReminderMetaMap(nextMap);
    const meta = nextMap[noteId] || {};
    const compatRecurrence = toFirestoreCompatRecurrence(meta.recurrence);
    handleUpdateNote(noteId, { reminderAt, recurrence: compatRecurrence });
  }

  function handleSnoozeReminderCustom(noteId: string, nextIso: string) {
    const meta = reminderMetaMap[noteId] || {};
    const nextMap = updateNoteReminderMeta(noteId, { snoozeCount: (meta.snoozeCount || 0) + 1 });
    setReminderMetaMap(nextMap);
    handleUpdateNote(noteId, { reminderAt: nextIso });
    setActionToast('Lembrete reagendado.');
  }

  function handleSnoozeReminder(note: Note) {
    const next = new Date(Date.now() + 60 * 60 * 1000);
    handleSnoozeReminderCustom(note.id, formatLocalDateTimeIso(next));
  }

  async function handleCompleteNoteReminder(opts: CompleteReminderOptions) {
    const note = vault.notes.find((n) => n.id === opts.noteId);
    if (!note) return;
    const meta = reminderMetaMap[note.id] || {};
    const effRecurrence = meta.recurrence ?? note.recurrence ?? null;

    setCompletedHistory(
      recordCompletedReminder({
        noteId: note.id,
        noteTitle: note.title.trim() || 'Nota sem título',
        reminderAt: note.reminderAt || new Date().toISOString(),
        snoozeCount: meta.snoozeCount || 0,
      })
    );

    const nextReminderAt = effRecurrence
      ? computeNextRecurrenceIso(
          note.reminderAt || formatLocalDateTimeIso(new Date()),
          effRecurrence,
          Boolean(meta.skipWeekends)
        )
      : null;
    const nextDueDate = effRecurrence
      ? computeNextDueDateStr(note.dueDate, effRecurrence, Boolean(meta.skipWeekends))
      : note.dueDate ?? null;

    const shouldLog = Boolean(opts.withLog || meta.logOnComplete);
    let nextHtml = note.contentHtml;
    let nextText = note.contentText;
    if (shouldLog && !isNoteEncryptedHtml(note.contentHtml)) {
      const logLine = `<p><em>✅ Lembrete concluído em ${new Date().toLocaleString('pt-BR')}</em></p>`;
      nextHtml = sanitizeHtml(`${note.contentHtml || ''}${logLine}`);
      nextText = htmlToPlainText(nextHtml);
    }

    setReminderMetaMap(updateNoteReminderMeta(note.id, { snoozeCount: 0 }));
    handleUpdateNote(note.id, {
      reminderAt: nextReminderAt,
      dueDate: nextDueDate,
      recurrence: toFirestoreCompatRecurrence(effRecurrence),
      ...(shouldLog ? { contentHtml: nextHtml, contentText: nextText } : {}),
    });

    const followMins = opts.createFollowUpMinutes ?? meta.followUpMinutes ?? null;
    if (followMins && followMins > 0) {
      const now = new Date().toISOString();
      const followIso = formatLocalDateTimeIso(new Date(Date.now() + followMins * 60_000));
      const followNote: Note = {
        id: `note-${crypto.randomUUID()}`,
        notebookId: note.notebookId,
        title: `Follow-up: ${note.title.trim() || 'Tarefa anterior'}`,
        contentHtml: `<p>Continuação automática do lembrete anterior.</p>`,
        contentText: 'Continuação automática do lembrete anterior.',
        tags: note.tags.slice(0, 6),
        reminderAt: followIso,
        isFavorite: false,
        isTrashed: false,
        hasChecklist: false,
        orderIndex: getMinOrderIndex() - 10,
        createdAt: now,
        updatedAt: now,
      };
      await createAndPersistNote(followNote, false);
      setActionToast(`Concluído + follow-up criado para ${followIso.replace('T', ' ')}!`);
    } else if (nextReminderAt) {
      setActionToast(`Concluído! Próxima recorrência: ${new Date(nextReminderAt).toLocaleString('pt-BR')}`);
    } else {
      setActionToast('Lembrete concluído!');
    }
  }

  function handleClearOverdueOlderThanDays(days: number) {
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const targets = safeVisibleVaultNotes.filter((n) => {
      if (n.isTrashed || n.isArchived || !n.reminderAt) return false;
      const ts = new Date(n.reminderAt).getTime();
      return !Number.isNaN(ts) && ts < cutoff;
    });
    targets.forEach((n) => {
      handleUpdateNoteReminderMeta(n.id, null, { recurrence: null, isCritical: false, snoozeCount: 0 });
    });
    setActionToast(`${targets.length} lembrete(s) antigos limpo(s).`);
  }

  function handleToggleChecklistReminderDone(id: string) {
    const next = checklistReminders.map((c) => (c.id === id ? { ...c, done: !c.done } : c));
    setChecklistReminders(next);
    saveChecklistReminders(next);
  }

  function handleRemoveChecklistReminder(id: string) {
    const next = checklistReminders.filter((c) => c.id !== id);
    setChecklistReminders(next);
    saveChecklistReminders(next);
  }

  function handleAddChecklistReminder(item: Omit<ChecklistReminderItem, 'id'>) {
    const next: ChecklistReminderItem[] = [
      { ...item, id: `chk-${crypto.randomUUID().slice(0, 8)}` },
      ...checklistReminders,
    ];
    setChecklistReminders(next);
    saveChecklistReminders(next);
    setActionToast('Lembrete de tarefa adicionado!');
  }

  function handleTogglePinMiniTab(noteId: string) {
    setPinnedMiniTabs((prev) => {
      let next: string[];
      if (prev.includes(noteId)) {
        next = prev.filter((id) => id !== noteId);
        setActionToast('Atalho desafixado da barra.');
      } else {
        next = [...prev.slice(-2), noteId];
        setActionToast('Nota fixada nos atalhos rápidos (até 3)!');
      }
      savePinnedMiniTabs(next);
      return next;
    });
  }

  function handleSnoozeNoteUntil(noteId: string, untilIso: string | null) {
    const next = snoozeNoteUntil(noteId, untilIso);
    setSnoozedNotesMap(next);
    setActionToast(untilIso ? 'Nota ocultada temporariamente (Soneca)!' : 'Nota reexibida na lista.');
  }

  async function handleBatchReminder(ids: string[], reminderAt: string) {
    if (ids.length === 0) return;
    const now = new Date().toISOString();
    const idSet = new Set(ids);
    const updatedNotesForApi: Note[] = [];

    setVault((prev) => {
      const nextNotes = prev.notes.map((n) => {
        if (!idSet.has(n.id)) return n;
        const merged = { ...n, reminderAt, updatedAt: now };
        updatedNotesForApi.push(merged);
        return merged;
      });
      const nextVault: VaultData = { ...prev, notes: nextNotes, lastSyncedAt: now };
      if (!user) saveLocalVault(nextVault);
      return nextVault;
    });

    setActionToast(`Lembrete definido em ${ids.length} nota(s)!`);
    setSaveState('saving');

    if (user) {
      try {
        await batchUpdateFirestoreNotes(user.uid, ids, { reminderAt });
        setSaveState('saved');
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
      setSaveState('saved');
    } catch {
      setSaveState('offline');
    }
  }

  function handleTriageAction(
    noteId: string,
    action: 'keep' | 'archive' | 'trash' | 'snooze1d'
  ) {
    const idx = filteredNotes.findIndex((n) => n.id === noteId);
    const nextId = filteredNotes[idx + 1]?.id || filteredNotes[idx - 1]?.id || null;
    if (action === 'archive') {
      handleArchiveNote(noteId, true);
    } else if (action === 'trash') {
      handleMoveToTrash(noteId);
    } else if (action === 'snooze1d') {
      handleSnoozeNoteUntil(noteId, new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString());
    }
    if (nextId) {
      setSelectedNoteId(nextId);
    } else {
      setTriageMode(false);
      setActionToast('Triagem concluída — Caixa em dia!');
    }
  }

  function handleOpenRandomOldNote() {
    const now = Date.now();
    const candidates = safeVisibleVaultNotes.filter(
      (n) => !n.isTrashed && !n.isArchived && !isNoteEncryptedHtml(n.contentHtml)
    );
    const old = candidates.filter((n) => now - new Date(n.updatedAt).getTime() > 7 * 86400000);
    const pool = old.length > 0 ? old : candidates;
    if (pool.length === 0) {
      setActionToast('Nenhuma nota elegível encontrada.');
      return;
    }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    handleSelectInternalNote(pick.id);
    setActionToast(`Redescobrindo: "${pick.title.trim() || 'Sem título'}"`);
  }

  function handleMergeDuplicateCluster(primaryId: string, mergedHtml: string, removeIds: string[]) {
    const clean = sanitizeHtml(mergedHtml);
    handleUpdateNote(primaryId, {
      contentHtml: clean,
      contentText: htmlToPlainText(clean),
      hasChecklist: clean.includes('type="checkbox"') || clean.includes("type='checkbox'"),
    });
    if (removeIds.length > 0) {
      void applyBatchPatch(removeIds, { isTrashed: true, isFavorite: false, isPinned: false });
    }
    setActionToast('Notas mescladas e duplicadas movidas para a Lixeira!');
  }

  async function handleCreateExecutiveIndex(notebookId: string) {
    const nb = vault.notebooks.find((b) => b.id === notebookId);
    if (!nb) return;
    const now = new Date().toISOString();
    const html = sanitizeHtml(buildNotebookExecutiveIndexHtml(nb, safeVisibleVaultNotes));
    await createAndPersistNote(
      {
        id: `note-${crypto.randomUUID()}`,
        notebookId: nb.id,
        title: `📚 Índice Executivo — ${nb.name}`,
        contentHtml: html,
        contentText: htmlToPlainText(html),
        tags: ['indice'],
        isFavorite: false,
        isPinned: true,
        isTrashed: false,
        hasChecklist: false,
        orderIndex: getMinOrderIndex() - 10,
        createdAt: now,
        updatedAt: now,
      },
      false
    );
    setActionToast(`Índice de "${nb.name}" criado!`);
  }

  async function handleExportAuditBackup() {
    const { blob, filename } = await buildBackupZipBlob(vault);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    markBackupCompleted();
    setBackupAuditTick((t) => t + 1);
    setActionToast('Backup completo exportado!');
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

  commandActionsRef.current = {
    createNewNote: () => void handleCreateNote('blank'),
    openDailyNote: () => void handleOpenDailyNote(),
    updatePrefs,
    quickLock: handleQuickLock,
    openMediaReader: () => handleOpenMediaReader(null),
    openRandomOldNote: handleOpenRandomOldNote,
  };

  useEffect(() => {
    if (!trashGuardNoteId) return;
    function onTrashGuardKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setTrashGuardNoteId(null);
      }
    }
    window.addEventListener('keydown', onTrashGuardKeyDown);
    return () => window.removeEventListener('keydown', onTrashGuardKeyDown);
  }, [trashGuardNoteId]);

  const quickCommands = useMemo<QuickCommandItem[]>(
    () => [
      {
        id: 'quick-capture',
        label: 'Captura Rápida sem sair da nota (Alt+N)',
        hint: 'Alt+N',
        run: () => setIsQuickCaptureOpen(true),
      },
      {
        id: 'new-note',
        label: 'Nova nota em branco',
        hint: 'Criar nota',
        run: () => commandActionsRef.current.createNewNote(),
      },
      {
        id: 'daily-note',
        label: 'Abrir / Criar Nota de Hoje',
        hint: 'Diário automático',
        run: () => commandActionsRef.current.openDailyNote(),
      },
      {
        id: 'kanban-view',
        label:
          prefs.viewLayout === 'kanban' ? 'Voltar para Lista de Notas' : 'Abrir Quadro Kanban',
        hint: 'Visualização',
        run: () => {
          setKanbanShowEditor(false);
          commandActionsRef.current.updatePrefs({
            viewLayout: prefs.viewLayout === 'kanban' ? 'list' : 'kanban',
          });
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
        id: 'quick-lock',
        label: 'Trancar caderno agora (Ctrl+Shift+L)',
        hint: 'Segurança',
        run: () => commandActionsRef.current.quickLock(),
      },
      {
        id: 'theme-picker',
        label: 'Escolher entre 50 Temas Harmoniosos',
        hint: 'Paletas',
        run: () => setIsThemePickerOpen(true),
      },
      {
        id: 'media-gallery',
        label: 'Abrir Galeria Central de Mídias & Anexos',
        hint: 'Imagens, áudios, vídeos e anexos',
        run: () => setIsMediaGalleryOpen(true),
      },
      {
        id: 'media-reader',
        label: 'Abrir Leitor Embutido (ODF, PDF, DOCX, Áudio, Vídeo)',
        hint: '.odt / .ods / .odp / .pdf',
        run: () => commandActionsRef.current.openMediaReader(),
      },
      {
        id: 'toggle-theme',
        label: prefs.themeMode === 'dark' ? 'Mudar para Tema Claro' : 'Mudar para Tema Escuro',
        hint: 'Aparência',
        run: () =>
          commandActionsRef.current.updatePrefs({
            themeMode: prefs.themeMode === 'dark' ? 'light' : 'dark',
            colorTheme: null,
          }),
      },
      {
        id: 'toggle-simple-mode',
        label: prefs.simpleMode
          ? 'Ativar Modo Completo'
          : 'Ativar Modo Simples (Limpeza visual)',
        hint: 'Interface',
        run: () =>
          commandActionsRef.current.updatePrefs({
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
        id: 'reminders-hub',
        label: 'Abrir Central de Super Lembretes',
        hint: 'Ctrl+Shift+R',
        run: () => setShowRemindersHub(true),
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
        id: 'triage-inbox',
        label: triageMode ? 'Sair da Triagem Inbox Zero' : 'Iniciar Triagem Rápida (Inbox Zero)',
        hint: 'Organização',
        run: () => {
          setTriageMode((v) => !v);
          setMobileShowEditor(false);
        },
      },
      {
        id: 'rediscover-old',
        label: 'Redescobrir Nota Antiga Aleatória',
        hint: 'Memória do cofre',
        run: () => commandActionsRef.current.openRandomOldNote(),
      },
      {
        id: 'duplicates-detector',
        label: 'Detectar e Mesclar Notas Duplicadas',
        hint: 'Limpeza',
        run: () => setShowDuplicatesModal(true),
      },
      {
        id: 'vault-audit',
        label: 'Abrir Auditoria, Links Quebrados & Backup',
        hint: 'Saúde do cofre',
        run: () => setShowAuditModal(true),
      },
      {
        id: 'timeline-goal',
        label: 'Abrir Linha do Tempo & Meta Diária',
        hint: 'Escrita diária',
        run: () => setShowTimelineModal(true),
      },
      {
        id: 'snippets-language',
        label: 'Configurar Atalhos de Texto, Snippets & Idioma',
        hint: 'Produtividade',
        run: () => setShowSnippetsModal(true),
      },
      {
        id: 'presenter-privacy',
        label: presenterPrivacyMode
          ? 'Desativar Modo Privacidade de Apresentador'
          : 'Ativar Modo Privacidade de Apresentador',
        hint: 'Ofuscar lista',
        run: () => setPresenterPrivacyMode((v) => !v),
      },
      {
        id: 'flashcards',
        label: 'Abrir Revisão em Flashcards (SM-2)',
        hint: 'Estudo ativo',
        run: () => setIsFlashcardsOpen(true),
      },
      {
        id: 'open-welcome',
        label: 'Abrir guia de boas-vindas',
        hint: 'Ajuda',
        run: () => setShowWelcomeModal(true),
      },
    ],
    [
      prefs.viewLayout,
      prefs.themeMode,
      prefs.simpleMode,
      selectedNote,
      triageMode,
      presenterPrivacyMode,
    ]
  );

  const isCheckingCloudPin = Boolean(user && cloudPinCheckedForUid !== user.uid);

  if (!authReady) {
    return (
      <div className="h-[100dvh] w-full max-w-full overflow-x-hidden flex items-center justify-center bg-[#0d3320] text-emerald-100">
        <div className="text-sm font-medium">Carregando NotaViva...</div>
      </div>
    );
  }

  if (!rawUser && !localSessionAllowed) {
    return (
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
    );
  }

  if (isPinLocked) {
    return (
      <Suspense
        fallback={
          <div className="h-[100dvh] w-full flex items-center justify-center bg-[#0d3320] text-emerald-100 text-sm font-medium">
            Carregando bloqueio por PIN...
          </div>
        }
      >
        <PinLockScreen
          onUnlock={() => {
            setPinRecoveryVerified(false);
            setIsPinLocked(false);
          }}
          userEmail={rawUser?.email}
          cloudSynced={hasCloudPin || Boolean(rawUser)}
          onSignOut={rawUser ? handleSignOut : undefined}
          canResetPin={pinRecoveryVerified}
          onResetPin={handleResetPinAfterRecovery}
        />
      </Suspense>
    );
  }

  if (isCheckingCloudPin) {
    return (
      <div className="h-[100dvh] w-full max-w-full overflow-x-hidden flex items-center justify-center bg-[#0d3320] text-emerald-100">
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

      {emergencyDraft && (
        <div className="px-4 py-2 bg-sky-50 dark:bg-sky-950/45 border-b border-sky-200 dark:border-sky-900 text-xs text-sky-950 dark:text-sky-100 flex flex-wrap items-center justify-between gap-2 shrink-0 print:hidden">
          <div className="flex items-center gap-2 min-w-0">
            <Save className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <span className="truncate">
              Rascunho de emergência encontrado: <strong>{emergencyDraft.title || 'Sem título'}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const target = vault.notes.find((n) => n.id === emergencyDraft.noteId);
                if (target && !target.isTrashed && !isNoteEncryptedHtml(target.contentHtml)) {
                  const clean = sanitizeHtml(emergencyDraft.contentHtml);
                  handleUpdateNote(target.id, {
                    title: emergencyDraft.title,
                    contentHtml: clean,
                    contentText: htmlToPlainText(clean),
                  });
                  handleSelectInternalNote(target.id);
                  setActionToast('Rascunho restaurado!');
                }
                  clearEmergencyDraft(emergencyDraft.noteId);
                  setEmergencyDraft(loadEmergencyDraft());
                }}
                className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-700 text-white font-semibold"
              >
                Restaurar rascunho
              </button>
              <button
                type="button"
                onClick={() => {
                  clearEmergencyDraft(emergencyDraft.noteId);
                  setEmergencyDraft(loadEmergencyDraft());
                }}
              className="px-2 py-1 text-sky-700 dark:text-sky-300 hover:underline"
            >
              Descartar
            </button>
          </div>
        </div>
      )}

      {dueReminders.length > 0 && (
        <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/45 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-2 shrink-0 print:hidden">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="truncate">
              <strong>Lembrete:</strong>{' '}
              {presenterPrivacyMode && dueReminders[0].isLocked
                ? '🔒 Lembrete privado'
                : dueReminders[0].title.trim() || 'Nota sem título'}
              {dueReminders.length > 1 ? ` (+${dueReminders.length - 1} pendente(s))` : ''}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {notifPermission === 'default' && (
              <button
                type="button"
                onClick={async () => {
                  const res = await requestReminderNotificationPermission();
                  setNotifPermission(res);
                  if (res === 'granted') {
                    updatePrefs({ notificationsEnabled: true });
                    setActionToast('Notificações de lembretes ativadas neste aparelho.');
                  }
                }}
                className="px-2.5 py-1 rounded border border-amber-400 dark:border-amber-700 bg-amber-100/70 dark:bg-amber-900/40 hover:bg-amber-200/80 font-semibold"
              >
                Ativar alertas
              </button>
            )}
            <button
              type="button"
              onClick={() => handleCompleteNoteReminder({ noteId: dueReminders[0].id })}
              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              Concluir
            </button>
            <button
              type="button"
              onClick={() => handleSelectInternalNote(dueReminders[0].id)}
              className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold"
            >
              Abrir nota
            </button>
            <button
              type="button"
              onClick={() => handleSnoozeReminder(dueReminders[0])}
              className="px-2.5 py-1 rounded border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 font-medium"
            >
              Adiar 1h
            </button>
            <button
              type="button"
              onClick={() => setShowRemindersHub(true)}
              className="px-2.5 py-1 rounded border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 font-medium"
            >
              Central
            </button>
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
              onSelectView={requestSelectView}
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
              onOpenQuickCapture={() => setIsQuickCaptureOpen(true)}
              onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
              onOpenKnowledgeGraph={() => setIsKnowledgeGraphOpen(true)}
              onOpenFlashcards={() => setIsFlashcardsOpen(true)}
              onOpenPonte={() => setShowPontePanel(true)}
              savedSearches={savedSearches}
              onApplySavedSearch={handleApplySavedSearch}
              onDeleteSavedSearch={handleDeleteSavedSearch}
              onSyncNow={() => {
                if (!user) syncWithLocalOrSelfHostedServer();
              }}
              isSyncing={isSyncing}
              isDark={prefs.themeMode === 'dark'}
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
                updatePrefs({
                  themeMode: prefs.themeMode === 'dark' ? 'light' : 'dark',
                  colorTheme: null,
                })
              }
              onOpenThemePicker={() => setIsThemePickerOpen(true)}
              onOpenMediaGallery={() => setIsMediaGalleryOpen(true)}
              selectedTags={selectedTags}
              onToggleMultiTag={handleToggleMultiTag}
              onClearSelectedTags={() => setSelectedTags([])}
              activeColorThemeName={getAppThemeById(prefs.colorTheme)?.name ?? null}
              isOpenMobile={isMobileSidebarOpen}
              onCloseMobile={() => setIsMobileSidebarOpen(false)}
              onDropMoveNoteToNotebook={handleMoveNoteToNotebook}
              onDropFavoriteNote={handleDropFavoriteNote}
              onDropArchiveNote={handleDropArchiveNote}
              onDropTrashNote={handleMoveToTrash}
              uiLocale={uiLocale}
              dueRemindersCount={dueReminders.length + dueChecklistReminders.length}
              backupOverdue={backupOverdue}
              pinnedMiniTabs={pinnedMiniTabs}
              onOpenNoteById={(id) => handleSelectInternalNote(id)}
              onUnpinMiniTab={(id) => handleTogglePinMiniTab(id)}
              smartFolders={smartFolders}
              onApplySmartFolder={(folder) => {
                setActiveView({ type: 'all' });
                setSearchQuery(folder.query);
                setMobileShowEditor(false);
              }}
              onDeleteSmartFolder={(id) => {
                const next = smartFolders.filter((f) => f.id !== id);
                setSmartFolders(next);
                saveSmartFolders(next);
              }}
              onCreateSmartFolder={(name, query) => {
                const next: SmartFolder[] = [
                  ...smartFolders,
                  { id: `sf-${crypto.randomUUID().slice(0, 8)}`, name, query },
                ];
                setSmartFolders(next);
                saveSmartFolders(next);
                setActionToast(`Pasta inteligente "${name}" criada!`);
              }}
              onOpenRemindersHub={() => setShowRemindersHub(true)}
              onOpenAuditModal={() => setShowAuditModal(true)}
              onOpenDuplicatesModal={() => setShowDuplicatesModal(true)}
              onOpenTimelineModal={() => setShowTimelineModal(true)}
              onOpenSnippetsShortcuts={() => setShowSnippetsModal(true)}
              onStartTriage={() => {
                setTriageMode((v) => !v);
                setMobileShowEditor(false);
              }}
              onOpenRandomOldNote={handleOpenRandomOldNote}
              presenterPrivacyMode={presenterPrivacyMode}
              onTogglePresenterPrivacy={() => setPresenterPrivacyMode((v) => !v)}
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
          <Suspense fallback={null}>
            <AllTasksPane
              notes={safeVisibleVaultNotes}
              notebooks={vault.notebooks}
              onToggleTask={handleToggleTaskInNote}
              onOpenNote={(id) => {
                setActiveView({ type: 'tasks' });
                setSelectedNoteId(id);
                pushNavHistory(id);
                setIsEditing(false);
                setMobileShowEditor(true);
              }}
              onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
              onScheduleTaskReminder={(noteId, noteTitle, taskText) => {
                const target = new Date(Date.now() + 60 * 60 * 1000);
                handleAddChecklistReminder({
                  noteId,
                  noteTitle,
                  taskText,
                  reminderAt: formatLocalDateTimeIso(target),
                });
              }}
            />
          </Suspense>
        ) : prefs.viewLayout === 'kanban' && !prefs.simpleMode && !kanbanShowEditor && !isFocusMode ? (
          <Suspense fallback={null}>
            <KanbanBoard
              notes={filteredNotes}
              notebooks={vault.notebooks}
              selectedNoteId={selectedNoteId}
              onSelectNote={(id) => {
                if (id !== selectedNoteId) setIsEditing(false);
                setSelectedNoteId(id);
                pushNavHistory(id);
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
          </Suspense>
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
                    privacyBlur={prefs.privacyBlur || presenterPrivacyMode}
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
                      pushNavHistory(id);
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
                    onBatchArchive={handleBatchArchive}
                    onBatchMerge={handleBatchMerge}
                    onBatchTrash={handleBatchTrash}
                    onBatchRestore={handleBatchRestore}
                    deleteAllCounts={(() => {
                      const p = partitionDeleteAllNotes(
                        vault.notes,
                        privateNotebookIds,
                        unlockedPrivateNotebooks
                      );
                      return {
                        deletable: p.deletableIds.length,
                        protectedKept: p.protectedIds.length,
                        alreadyTrashed: p.alreadyTrashedCount,
                      };
                    })()}
                    onDeleteAllNotes={handleDeleteAllNotes}
                    onExportBackupBeforeDelete={handleExportAuditBackup}
                    onDropImportFiles={handleImportTextFiles}
                    onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
                    onSaveCurrentSearch={handleSaveCurrentSearch}
                    isCurrentSearchSaved={isCurrentSearchSaved}
                    hasPin={hasPrivacyPin()}
                    onQuickLock={handleQuickLock}
                    onOpenInNewTab={handleOpenInNewTab}
                    onDuplicateNote={handleDuplicateNote}
                    onMoveNoteToNotebook={handleMoveNoteToNotebook}
                    onArchiveNote={handleArchiveNote}
                    onDeleteForever={handleDeleteForever}
                    selectedTags={selectedTags}
                    onToggleMultiTag={handleToggleMultiTag}
                    onClearSelectedTags={() => setSelectedTags([])}
                    searchInputRef={searchInputRef}
                    snoozedNotesMap={snoozedNotesMap}
                    showSnoozed={showSnoozedNotes}
                    onToggleShowSnoozed={() => setShowSnoozedNotes((v) => !v)}
                    onSnoozeNoteUntil={handleSnoozeNoteUntil}
                    pinnedMiniTabs={pinnedMiniTabs}
                    onTogglePinMiniTab={handleTogglePinMiniTab}
                    onBatchReminder={handleBatchReminder}
                    onBatchPin={handleBatchPin}
                    onBatchPriority={handleBatchPriority}
                    onBatchAddTag={handleBatchAddTag}
                    triageMode={triageMode}
                    onTriageAction={handleTriageAction}
                    onExitTriage={() => setTriageMode(false)}
                    reminderMetaMap={reminderMetaMap}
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

              {!isFocusMode && (
                <div
                  data-nv-tab-strip="true"
                  className="hidden sm:flex items-center gap-1.5 px-2.5 h-9 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/75 shrink-0 print:hidden relative"
                >
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={!canGoBack}
                      onClick={handleGoBack}
                      title="Nota anterior no histórico (Alt+←)"
                      aria-label="Voltar nota anterior"
                      className="p-1 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!canGoForward}
                      onClick={handleGoForward}
                      title="Próxima nota no histórico (Alt+→)"
                      aria-label="Avançar nota"
                      className="p-1 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <span
                    aria-hidden="true"
                    className="h-4 w-px bg-slate-200 dark:bg-slate-800 shrink-0"
                  />

                  <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto">
                    {openTabIds.map((tabId) => {
                      const tabNote = vault.notes.find((n) => n.id === tabId);
                      if (!tabNote) return null;
                      const isActiveTab = tabId === selectedNoteId;
                      const tabCover = getNoteCoverTheme(tabNote.coverColor);
                      return (
                        <div
                          key={tabId}
                          onAuxClick={(e) => {
                            if (e.button === 1) {
                              e.preventDefault();
                              handleCloseTab(tabId);
                            }
                          }}
                          className={`group flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-md border text-xs max-w-[185px] min-w-[84px] shrink-0 whitespace-nowrap transition-colors ${
                            isActiveTab
                              ? 'bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold shadow-2xs'
                              : 'bg-transparent border-transparent text-slate-600 dark:text-slate-400 hover:bg-white/70 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectInternalNote(tabId)}
                            className="flex items-center gap-1.5 flex-1 min-w-0 text-left"
                          >
                            {tabNote.icon ? (
                              <span className="text-xs leading-none shrink-0" aria-hidden="true">
                                {tabNote.icon}
                              </span>
                            ) : tabCover ? (
                              <span
                                aria-hidden="true"
                                className={`w-2 h-2 rounded-full shrink-0 ${tabCover.barClass}`}
                              />
                            ) : null}
                            <span className="truncate">
                              {presenterPrivacyMode && tabNote.isLocked
                                ? '🔒 Nota privada'
                                : tabNote.title.trim() || 'Nota sem título'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCloseTab(tabId);
                            }}
                            title="Fechar aba"
                            aria-label={`Fechar aba ${tabNote.title.trim() || 'Nota'}`}
                            className={`p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-800 dark:hover:text-white shrink-0 transition-opacity ${
                              isActiveTab ? 'opacity-80' : 'opacity-0 group-hover:opacity-90'
                            }`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {closedTabIds.some((id) =>
                    vault.notes.some((n) => n.id === id && !n.isTrashed)
                  ) && (
                    <button
                      type="button"
                      onClick={handleReopenClosedTab}
                      title="Reabrir última aba fechada (Ctrl+Shift+T)"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 shrink-0 whitespace-nowrap transition-colors"
                    >
                      <RotateCcw className="w-3 h-3 shrink-0" />
                      <span>Reabrir aba</span>
                    </button>
                  )}

                  {presenterPrivacyMode && (
                    <button
                      type="button"
                      onClick={() => setPresenterPrivacyMode(false)}
                      title="Modo Privacidade de Apresentação ativo — clique para desativar"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-600/15 text-rose-700 dark:text-rose-300 text-[11px] font-semibold shrink-0 whitespace-nowrap"
                    >
                      <EyeOff className="w-3 h-3" />
                      <span>Apresentador</span>
                    </button>
                  )}

                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowHeaderRemindersPopover((v) => !v)}
                      title="Próximos lembretes & Central"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap transition-colors ${
                        dueReminders.length + dueChecklistReminders.length > 0
                          ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
                      }`}
                    >
                      <Bell className="w-3.5 h-3.5 shrink-0" />
                      {dueReminders.length + dueChecklistReminders.length > 0 ? (
                        <span className="font-mono tabular-nums">
                          {dueReminders.length + dueChecklistReminders.length} vencido(s)
                        </span>
                      ) : upcomingReminders[0]?.reminderAt ? (
                        <span className="font-mono tabular-nums">
                          <Clock className="w-3 h-3 inline mr-0.5" />
                          {formatCountdownShort(upcomingReminders[0].reminderAt, nowTick)}
                        </span>
                      ) : (
                        <span>Lembretes</span>
                      )}
                    </button>
                    {showHeaderRemindersPopover && (
                      <Suspense fallback={null}>
                        <HeaderRemindersPopover
                          isOpen={showHeaderRemindersPopover}
                          dueNotes={dueReminders}
                          upcomingNotes={upcomingReminders}
                          presenterPrivacy={presenterPrivacyMode}
                          onClose={() => setShowHeaderRemindersPopover(false)}
                          onOpenHub={() => setShowRemindersHub(true)}
                          onSelectNote={(id) => handleSelectInternalNote(id)}
                          onComplete={(noteId) => handleCompleteNoteReminder({ noteId })}
                          onSnooze={(noteId, nextIso) => handleSnoozeReminderCustom(noteId, nextIso)}
                        />
                      </Suspense>
                    )}
                  </div>
                </div>
              )}

              <Suspense
                fallback={
                  <div className="flex-1 flex items-center justify-center p-8 text-xs text-slate-400 dark:text-slate-500">
                    Carregando editor...
                  </div>
                }
              >
                <RichEditor
                  note={selectedNote}
                  allNotes={vault.notes}
                  notebooks={vault.notebooks}
                  userEmail={emailSchedule.recipientEmail || user?.email}
                  searchQuery={debouncedSearchQuery}
                  saveState={!isOnline ? 'offline' : user && saveState === 'offline' ? 'saved' : saveState}
                  isEditing={isEditing}
                  isFocusMode={isFocusMode}
                  editorFontFamily={prefs.editorFontFamily}
                  editorLineHeight={prefs.editorLineHeight}
                  compactToolbar={prefs.compactToolbar}
                  spellcheck={prefs.spellcheck}
                  typewriterScroll={prefs.typewriterScroll}
                  simpleMode={prefs.simpleMode}
                  onToggleFocusMode={() => setIsFocusMode((v) => !v)}
                  onSetEditing={setIsEditing}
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
                  onOpenMediaReader={(target) => handleOpenMediaReader(target)}
                  onOpenMiniPlayer={(target) => setMiniPlayerTarget(target)}
                  onOpenTeleprompter={(targetNote) => setTeleprompterNote(targetNote)}
                  onUpdateReminderMeta={handleUpdateNoteReminderMeta}
                  reminderMeta={selectedNote ? reminderMetaMap[selectedNote.id] : undefined}
                  noteTimeSeconds={selectedNote ? noteTimeMap[selectedNote.id] || 0 : 0}
                  openFindReplaceSignal={findReplaceSignal}
                  openReminderSignal={reminderSignal}
                  insertTimestampSignal={insertTimestampSignal}
                  onMobileBack={() => {
                    setIsFocusMode(false);
                    setMobileShowEditor(false);
                    setKanbanShowEditor(false);
                  }}
                  hasPin={hasPrivacyPin()}
                  onQuickLock={handleQuickLock}
                  lockSignal={e2eeLockSignal}
                  onSaveConflictCopy={handleSaveConflictCopy}
                  cloudVersionsEnabled={Boolean(user)}
                  onLoadCloudVersions={(noteId) =>
                    user ? listFirestoreNoteVersions(user.uid, noteId) : Promise.resolve([])
                  }
                  onSaveCloudVersionSnapshot={async (targetNote, snap) => {
                    if (user) {
                      await saveFirestoreNoteVersion(user.uid, targetNote, snap);
                    }
                  }}
                />
              </Suspense>
            </div>
          </>
        )}
      </div>

      {undoTrashToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-40 flex items-center gap-3 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs shadow-xl border border-slate-700 print:hidden"
        >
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
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium shadow-xl border border-slate-700 print:hidden"
        >
          {actionToast}
        </div>
      )}

      <Suspense fallback={null}>
        {isDesktopModalOpen && (
          <DesktopAndSyncModal
            isOpen={isDesktopModalOpen}
            initialTab={desktopModalTab}
            onClose={() => {
              setIsDesktopModalOpen(false);
              setBackupAuditTick((t) => t + 1);
            }}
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
        )}

        {isPinConfigOpen && (
          <Suspense fallback={null}>
            <PinConfigModal
              isOpen={isPinConfigOpen}
              onClose={() => setIsPinConfigOpen(false)}
              onLockNow={() => setIsPinLocked(true)}
              userLabel={user?.email || user?.displayName || undefined}
              cloudSynced={Boolean(user)}
              onSavePin={handleSavePinConfig}
              onRemovePin={handleRemovePinConfig}
              autoLockMinutes={prefs.autoLockMinutes}
              onChangeAutoLockMinutes={(mins) => updatePrefs({ autoLockMinutes: mins })}
            />
          </Suspense>
        )}

        {isShortcutsOpen && (
          <Suspense fallback={null}>
            <ShortcutsModal
              isOpen={isShortcutsOpen}
              onClose={() => setIsShortcutsOpen(false)}
            />
          </Suspense>
        )}

        {editingNotebook && (
          <EditNotebookModal
            notebook={editingNotebook}
            allNotebooks={vault.notebooks}
            onClose={() => setEditingNotebook(null)}
            onSave={handleUpdateNotebookFull}
            onDuplicate={handleDuplicateNotebook}
          />
        )}

        {isTagManagerOpen && (
          <TagManagerModal
            isOpen={isTagManagerOpen}
            onClose={() => setIsTagManagerOpen(false)}
            notes={safeVisibleVaultNotes}
            onRenameTagGlobal={handleRenameTagGlobal}
            onDeleteTagGlobal={handleDeleteTagGlobal}
          />
        )}

        {isInsightsOpen && (
          <InsightsAndCalendarModal
            isOpen={isInsightsOpen}
            initialTab={insightsTab}
            onClose={() => setIsInsightsOpen(false)}
            vault={{ ...vault, notes: safeVisibleVaultNotes }}
            onSelectNote={handleSelectInternalNote}
          />
        )}

        {isScratchpadOpen && (
          <ScratchpadModal
            isOpen={isScratchpadOpen}
            onClose={() => setIsScratchpadOpen(false)}
            onConvertToNote={handleConvertScratchpadToNote}
          />
        )}

        {isAppearanceOpen && (
          <AppearanceAndPrintModal
            isOpen={isAppearanceOpen}
            onClose={() => setIsAppearanceOpen(false)}
            prefs={prefs}
            onUpdatePrefs={updatePrefs}
            onOpenPinConfig={() => setIsPinConfigOpen(true)}
            onOpenThemePicker={() => setIsThemePickerOpen(true)}
            cloudSynced={Boolean(user)}
          />
        )}

        {isThemePickerOpen && (
          <ThemePickerModal
            isOpen={isThemePickerOpen}
            onClose={() => setIsThemePickerOpen(false)}
            activeColorThemeId={prefs.colorTheme ?? null}
            onSelectTheme={handleSelectCuratedTheme}
            onResetDefaultTheme={() => updatePrefs({ colorTheme: null })}
          />
        )}

        {isMediaGalleryOpen && (
          <MediaGalleryModal
            isOpen={isMediaGalleryOpen}
            onClose={() => setIsMediaGalleryOpen(false)}
            notes={safeVisibleVaultNotes}
            onSelectNote={(id) => {
              handleSelectInternalNote(id);
              if (prefs.viewLayout === 'kanban') {
                setKanbanShowEditor(true);
              }
            }}
            onOpenReader={(target) => handleOpenMediaReader(target)}
            onOpenStandaloneReader={() => handleOpenMediaReader(null)}
          />
        )}

        {mediaReaderState.isOpen && (
          <MediaReaderModal
            isOpen={mediaReaderState.isOpen}
            target={mediaReaderState.target}
            activeNoteTitle={
              selectedNote && !selectedNote.isTrashed && !isNoteEncryptedHtml(selectedNote.contentHtml)
                ? selectedNote.title || 'Sem título'
                : null
            }
            onClose={handleCloseMediaReader}
            onChangeTarget={(nextTarget) =>
              setMediaReaderState({ isOpen: true, target: nextTarget })
            }
            onSelectNote={(id) => {
              setIsMediaGalleryOpen(false);
              handleSelectInternalNote(id);
              if (prefs.viewLayout === 'kanban') {
                setKanbanShowEditor(true);
              }
            }}
            onCreateNoteFromDocument={handleCreateNoteFromDocument}
            onInsertIntoCurrentNote={({ contentHtml, contentText }) => {
              if (!selectedNote || selectedNote.isTrashed || isNoteEncryptedHtml(selectedNote.contentHtml)) {
                return;
              }
              const combinedHtml = sanitizeHtml(`${selectedNote.contentHtml || ''}${contentHtml}`);
              const combinedText = `${selectedNote.contentText || ''}\n${contentText}`.trim();
              handleUpdateNote(selectedNote.id, {
                contentHtml: combinedHtml,
                contentText: combinedText,
              });
              handleCloseMediaReader();
              setActionToast('Trecho inserido na nota atual!');
            }}
          />
        )}

        {isWhatsNewOpen && (
          <WhatsNewModal
            isOpen={isWhatsNewOpen}
            onClose={() => setIsWhatsNewOpen(false)}
          />
        )}

        {isQuickCaptureOpen && (
          <QuickCaptureModal
            isOpen={isQuickCaptureOpen}
            onClose={() => setIsQuickCaptureOpen(false)}
            notebooks={vault.notebooks}
            defaultNotebookId={inboxNotebookId || vault.notebooks[0]?.id || ''}
            activeNoteTitle={
              selectedNote &&
              !selectedNote.isTrashed &&
              !isNoteEncryptedHtml(selectedNote.contentHtml)
                ? selectedNote.title
                : null
            }
            onSaveNewNote={handleQuickCaptureNewNote}
            onAppendToCurrentNote={handleQuickCaptureAppendToCurrent}
          />
        )}

        {isCommandPaletteOpen && (
          <CommandPaletteModal
            isOpen={isCommandPaletteOpen}
            onClose={() => setIsCommandPaletteOpen(false)}
            notes={safeVisibleVaultNotes}
            notebooks={vault.notebooks}
            commands={quickCommands}
            onSelectNote={(id) => {
              handleSelectInternalNote(id);
              if (prefs.viewLayout === 'kanban') {
                setKanbanShowEditor(true);
              }
            }}
            onSelectView={requestSelectView}
          />
        )}

        {isPresentationOpen && selectedNote && (
          <PresentationModal
            note={selectedNote}
            onClose={() => setIsPresentationOpen(false)}
          />
        )}

        {isKnowledgeGraphOpen && (
          <KnowledgeGraphModal
            isOpen={isKnowledgeGraphOpen}
            onClose={() => setIsKnowledgeGraphOpen(false)}
            notes={safeVisibleVaultNotes}
            notebooks={vault.notebooks}
            selectedNoteId={selectedNoteId}
            onSelectNote={(id) => {
              handleSelectInternalNote(id);
              if (prefs.viewLayout === 'kanban') {
                setKanbanShowEditor(true);
              }
            }}
          />
        )}

        {isFlashcardsOpen && (
          <FlashcardsModal
            isOpen={isFlashcardsOpen}
            onClose={() => setIsFlashcardsOpen(false)}
            notes={safeVisibleVaultNotes}
            notebooks={vault.notebooks}
            selectedNote={selectedNote}
            onOpenNote={(id) => {
              handleSelectInternalNote(id);
              if (prefs.viewLayout === 'kanban') {
                setKanbanShowEditor(true);
              }
            }}
          />
        )}

        {encryptModalTarget && (
          <EncryptNoteModal
            isOpen={Boolean(encryptModalTarget)}
            mode={encryptModalTarget.mode}
            noteTitle={encryptModalTarget.note.title || ''}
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
        )}

        <WelcomeOnboardingModal
          isOpen={showWelcomeModal}
          onCreateSampleNote={handleCreateWelcomeSampleNote}
          onStartEmpty={handleDismissWelcomeModal}
          onClose={handleDismissWelcomeModal}
        />

        {floatingNoteId && (
          <FloatingNoteWindow
            note={vault.notes.find((n) => n.id === floatingNoteId && !n.isTrashed) ?? null}
            onClose={() => setFloatingNoteId(null)}
            onOpenNote={(id) => {
              handleSelectInternalNote(id);
              if (prefs.viewLayout === 'kanban') {
                setKanbanShowEditor(true);
              }
            }}
          />
        )}

        {prefs.autoPrivacyCurtain && isPrivacyCurtainVisible && !isPinLocked && (
          <div
            onClick={() => setIsPrivacyCurtainVisible(false)}
            className="fixed inset-0 z-[60] flex flex-col items-center justify-center p-6 bg-slate-950/95 backdrop-blur-md text-white text-center select-none print:hidden"
          >
            <div className="w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 mb-3">
              <EyeOff className="w-6 h-6" />
            </div>
            <h2 className="font-display text-lg font-bold">Conteúdo protegido</h2>
            <p className="text-xs text-slate-300 mt-1 max-w-xs">
              Suas notas ficam ocultas enquanto a janela está minimizada ou em segundo plano.
            </p>
            <button
              type="button"
              onClick={() => setIsPrivacyCurtainVisible(false)}
              className="mt-4 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Mostrar notas
            </button>
          </div>
        )}

        {pinChallenge && (
          <Suspense fallback={null}>
            <PinChallengeModal
              isOpen={Boolean(pinChallenge)}
              title={pinChallenge.title || 'Protegido por PIN'}
              description={pinChallenge.description || 'Digite seu PIN para continuar.'}
              onSuccess={() => {
                const cb = pinChallenge.onVerified;
                setPinChallenge(null);
                cb?.();
              }}
              onClose={() => setPinChallenge(null)}
            />
          </Suspense>
        )}

        {isPinLocked && (
          <Suspense
            fallback={
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d3320]/95 text-emerald-100 text-sm font-medium">
                Carregando bloqueio por PIN...
              </div>
            }
          >
            <PinLockScreen
              onUnlock={() => {
                setPinRecoveryVerified(false);
                setIsPinLocked(false);
              }}
              userEmail={user?.email}
              cloudSynced={hasCloudPin || Boolean(user)}
              onSignOut={user ? handleSignOut : undefined}
              canResetPin={pinRecoveryVerified}
              onResetPin={handleResetPinAfterRecovery}
            />
          </Suspense>
        )}

        {showRemindersHub && (
          <RemindersHubModal
            isOpen={showRemindersHub}
            notes={safeVisibleVaultNotes}
            notebooks={vault.notebooks}
            metaMap={reminderMetaMap}
            settings={reminderSettings}
            checklistReminders={checklistReminders}
            completedHistory={completedHistory}
            presenterPrivacy={presenterPrivacyMode}
            onClose={() => setShowRemindersHub(false)}
            onSelectNote={(id) => handleSelectInternalNote(id)}
            onCompleteNoteReminder={handleCompleteNoteReminder}
            onSnoozeNoteReminder={handleSnoozeReminderCustom}
            onScheduleNoteReminder={handleUpdateNoteReminderMeta}
            onClearOverdueOlderThanDays={handleClearOverdueOlderThanDays}
            onToggleChecklistReminderDone={handleToggleChecklistReminderDone}
            onRemoveChecklistReminder={handleRemoveChecklistReminder}
            onAddChecklistReminder={handleAddChecklistReminder}
            onUpdateSettings={(next) => {
              setReminderSettings(next);
              saveReminderSettings(next);
            }}
            onRefreshHistory={() => setCompletedHistory(loadCompletedRemindersHistory())}
          />
        )}

        {criticalReminderNote && (
          <CriticalReminderModal
            note={criticalReminderNote}
            notebookName={
              vault.notebooks.find((nb) => nb.id === criticalReminderNote.notebookId)?.name
            }
            presenterPrivacy={presenterPrivacyMode}
            onComplete={(withLog) => {
              const targetId = criticalReminderNote.id;
              setCriticalReminderNote(null);
              void handleCompleteNoteReminder({ noteId: targetId, withLog });
            }}
            onSnooze={(iso) => {
              const targetId = criticalReminderNote.id;
              setCriticalReminderNote(null);
              handleSnoozeReminderCustom(targetId, iso);
            }}
            onOpenNote={() => {
              const targetId = criticalReminderNote.id;
              setCriticalReminderNote(null);
              handleSelectInternalNote(targetId);
            }}
            onDismiss={() => setCriticalReminderNote(null)}
          />
        )}

        {trashGuardNoteId && (
          <div
            className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-slate-950/70"
            onClick={() => setTrashGuardNoteId(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                    Esta nota possui um lembrete futuro
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    Deseja limpar o lembrete ao mover para a Lixeira ou manter o agendamento salvo?
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setTrashGuardNoteId(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = trashGuardNoteId;
                    setTrashGuardNoteId(null);
                    executeMoveToTrash(id, false);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 font-semibold text-amber-800 dark:text-amber-200"
                >
                  Mover e manter lembrete
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = trashGuardNoteId;
                    setTrashGuardNoteId(null);
                    executeMoveToTrash(id, true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                >
                  Limpar lembrete e mover
                </button>
              </div>
            </div>
          </div>
        )}

        {teleprompterNote && (
          <TeleprompterModal
            isOpen={Boolean(teleprompterNote)}
            onClose={() => setTeleprompterNote(null)}
            note={teleprompterNote}
          />
        )}

        {showDuplicatesModal && (
          <DuplicateNotesModal
            isOpen={showDuplicatesModal}
            onClose={() => setShowDuplicatesModal(false)}
            notes={safeVisibleVaultNotes}
            onMergeCluster={handleMergeDuplicateCluster}
            onTrashNote={handleMoveToTrash}
            onSelectNote={(id) => handleSelectInternalNote(id)}
          />
        )}

        {showAuditModal && (
          <VaultSecurityAuditModal
            isOpen={showAuditModal}
            onClose={() => setShowAuditModal(false)}
            notes={vault.notes}
            notebooks={vault.notebooks}
            onExportBackup={() => void handleExportAuditBackup()}
            onOpenNote={(id) => handleSelectInternalNote(id)}
            onOpenPinConfig={() => setIsPinConfigOpen(true)}
            onTrashNote={handleMoveToTrash}
          />
        )}

        {showSnippetsModal && (
          <SnippetsAndShortcutsModal
            isOpen={showSnippetsModal}
            onClose={() => setShowSnippetsModal(false)}
            locale={uiLocale}
            onChangeLocale={(loc) => {
              setUiLocale(loc);
              saveUiLocale(loc);
            }}
            onSnippetsChanged={(items) => setSnippets(items)}
            onInsertSnippet={
              selectedNote &&
              !selectedNote.isTrashed &&
              !selectedNote.isLocked &&
              !isNoteEncryptedHtml(selectedNote.contentHtml)
                ? (snippetHtml) => {
                    const nextHtml = sanitizeHtml(`${selectedNote.contentHtml || ''}${snippetHtml}`);
                    handleUpdateNote(selectedNote.id, {
                      contentHtml: nextHtml,
                      contentText: htmlToPlainText(nextHtml),
                      hasChecklist:
                        nextHtml.includes('type="checkbox"') || nextHtml.includes("type='checkbox'"),
                    });
                    setActionToast('Snippet inserido na nota atual!');
                  }
                : undefined
            }
          />
        )}

        {showTimelineModal && (
          <TimelineAndStreakModal
            isOpen={showTimelineModal}
            onClose={() => setShowTimelineModal(false)}
            notes={safeVisibleVaultNotes}
            notebooks={vault.notebooks}
            onSelectNote={(id) => handleSelectInternalNote(id)}
            onCreateExecutiveIndex={(nbId) => void handleCreateExecutiveIndex(nbId)}
          />
        )}

        {miniPlayerTarget && (
          <FloatingAudioVideoPlayer
            target={miniPlayerTarget}
            canInsertTimestamp={Boolean(
              selectedNote && isEditing && !selectedNote.isLocked && !isNoteEncryptedHtml(selectedNote.contentHtml)
            )}
            onInsertTimestamp={(mmss) =>
              setInsertTimestampSignal({ ts: mmss, nonce: Date.now() })
            }
            onSelectNote={(id) => handleSelectInternalNote(id)}
            onClose={() => setMiniPlayerTarget(null)}
          />
        )}
      </Suspense>

      <PontePanel
        open={showPontePanel}
        onClose={() => setShowPontePanel(false)}
        toast={setActionToast}
      />

      <OfflineIndicator />
    </div>
  );
}
