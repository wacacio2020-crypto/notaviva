import type { ActiveView, SortOption } from '../types';
import type { NoteTemplate } from './noteTemplates';

export type AppThemeMode = 'light' | 'dark' | 'sepia' | 'contrast';
export type AccentColorId = 'emerald' | 'blue' | 'violet' | 'amber' | 'slate';
export type EditorFontFamily = 'sans' | 'serif' | 'mono';
export type EditorLineHeight = 'compact' | 'normal' | 'relaxed';
export type ListDensity = 'detailed' | 'compact';
export type ListViewLayout = 'list' | 'grid' | 'kanban';
export type AutoLockMinutes = 0 | 1 | 2 | 5 | 10 | 15 | 30 | 60;
export type TrashAutoEmptyDays = 0 | 7 | 15 | 30;

export const AUTO_LOCK_OPTIONS: Array<{ value: AutoLockMinutes; label: string }> = [
  { value: 0, label: 'Desativado' },
  { value: 1, label: 'Após 1 minuto' },
  { value: 2, label: 'Após 2 minutos' },
  { value: 5, label: 'Após 5 minutos' },
  { value: 10, label: 'Após 10 minutos' },
  { value: 15, label: 'Após 15 minutos' },
  { value: 30, label: 'Após 30 minutos' },
  { value: 60, label: 'Após 1 hora' },
];

export const TRASH_AUTO_EMPTY_OPTIONS: Array<{ value: TrashAutoEmptyDays; label: string }> = [
  { value: 0, label: 'Desativada (manual)' },
  { value: 7, label: 'Após 7 dias' },
  { value: 15, label: 'Após 15 dias' },
  { value: 30, label: 'Após 30 dias' },
];

export interface UserPreferences {
  themeMode: AppThemeMode;
  accentColor: AccentColorId;
  colorTheme: string | null;
  listDensity: ListDensity;
  privacyBlur: boolean;
  autoPrivacyCurtain: boolean;
  viewLayout: ListViewLayout;
  simpleMode: boolean;
  compactToolbar: boolean;
  autoLockMinutes: AutoLockMinutes;
  trashAutoEmptyDays: TrashAutoEmptyDays;
  protectTrashWithPin: boolean;
  sidebarWidth: number;
  listWidth: number;
  editorFontFamily: EditorFontFamily;
  editorLineHeight: EditorLineHeight;
  spellcheck: boolean;
  typewriterScroll: boolean;
  printIncludeMeta: boolean;
  printHideDoneChecklist: boolean;
  notificationsEnabled: boolean;
}

export type SyncedUserPreferences = Omit<UserPreferences, 'sidebarWidth' | 'listWidth'>;

export function extractSyncedPreferences(prefs: UserPreferences): SyncedUserPreferences {
  return {
    themeMode: prefs.themeMode,
    accentColor: prefs.accentColor,
    colorTheme: prefs.colorTheme ?? null,
    listDensity: prefs.listDensity,
    privacyBlur: prefs.privacyBlur,
    autoPrivacyCurtain: prefs.autoPrivacyCurtain,
    viewLayout: prefs.viewLayout,
    simpleMode: prefs.simpleMode,
    compactToolbar: prefs.compactToolbar,
    autoLockMinutes: prefs.autoLockMinutes,
    trashAutoEmptyDays: prefs.trashAutoEmptyDays,
    protectTrashWithPin: prefs.protectTrashWithPin,
    editorFontFamily: prefs.editorFontFamily,
    editorLineHeight: prefs.editorLineHeight,
    spellcheck: prefs.spellcheck,
    typewriterScroll: prefs.typewriterScroll,
    printIncludeMeta: prefs.printIncludeMeta,
    printHideDoneChecklist: prefs.printHideDoneChecklist,
    notificationsEnabled: prefs.notificationsEnabled,
  };
}

export interface LastSessionState {
  activeView: ActiveView;
  selectedNoteId: string | null;
  sortBy: SortOption;
}

const PREFS_KEY = 'notaviva_prefs_v2';
const AUTOLOCK_DEFAULT_MIGRATED_KEY = 'notaviva_autolock_v1';
const SESSION_KEY = 'notaviva_last_session_v1';
const RECENT_KEY = 'notaviva_recent_notes_v1';
const SCRATCHPAD_KEY = 'notaviva_scratchpad_v1';
const CUSTOM_TEMPLATES_KEY = 'notaviva_custom_templates_v1';

export const DEFAULT_PREFS: UserPreferences = {
  themeMode: 'dark',
  accentColor: 'emerald',
  colorTheme: null,
  listDensity: 'detailed',
  privacyBlur: false,
  autoPrivacyCurtain: true,
  viewLayout: 'list',
  simpleMode: false,
  compactToolbar: false,
  autoLockMinutes: 5,
  trashAutoEmptyDays: 0,
  protectTrashWithPin: false,
  sidebarWidth: 256,
  listWidth: 336,
  editorFontFamily: 'sans',
  editorLineHeight: 'normal',
  spellcheck: true,
  typewriterScroll: false,
  printIncludeMeta: true,
  printHideDoneChecklist: false,
  notificationsEnabled: true,
};

export const ACCENT_PALETTES: Record<
  AccentColorId,
  { label: string; hex: string; hoverHex: string; softBg: string }
> = {
  emerald: { label: 'Esmeralda', hex: '#059669', hoverHex: '#047857', softBg: 'rgba(16,185,129,0.12)' },
  blue: { label: 'Azul', hex: '#2563eb', hoverHex: '#1d4ed8', softBg: 'rgba(37,99,235,0.12)' },
  violet: { label: 'Roxo', hex: '#7c3aed', hoverHex: '#6d28d9', softBg: 'rgba(124,58,237,0.12)' },
  amber: { label: 'Âmbar', hex: '#d97706', hoverHex: '#b45309', softBg: 'rgba(217,119,6,0.12)' },
  slate: { label: 'Grafite', hex: '#475569', hoverHex: '#334155', softBg: 'rgba(71,85,105,0.14)' },
};

export function loadUserPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserPreferences>;
      const merged = { ...DEFAULT_PREFS, ...parsed };
      if (localStorage.getItem(AUTOLOCK_DEFAULT_MIGRATED_KEY) !== '1') {
        localStorage.setItem(AUTOLOCK_DEFAULT_MIGRATED_KEY, '1');
        if (!parsed.autoLockMinutes) {
          merged.autoLockMinutes = 5;
          saveUserPreferences(merged);
        }
      }
      return merged;
    }
    localStorage.setItem(AUTOLOCK_DEFAULT_MIGRATED_KEY, '1');
    const legacyTheme = localStorage.getItem('notaviva_theme_v1');
    if (legacyTheme === 'light') {
      return { ...DEFAULT_PREFS, themeMode: 'light' };
    }
    return DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveUserPreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadLastSession(): LastSessionState | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LastSessionState;
    if (!parsed || !parsed.activeView) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLastSession(session: LastSessionState): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadRecentNoteIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function pushRecentNoteId(noteId: string): string[] {
  const prev = loadRecentNoteIds().filter((id) => id !== noteId);
  const next = [noteId, ...prev].slice(0, 8);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function loadScratchpad(): string {
  try {
    return localStorage.getItem(SCRATCHPAD_KEY) || '';
  } catch {
    return '';
  }
}

export function saveScratchpad(text: string): void {
  try {
    localStorage.setItem(SCRATCHPAD_KEY, text);
  } catch {
    // Ignore storage errors
  }
}

export interface CustomUserTemplate extends Omit<NoteTemplate, 'id'> {
  id: string;
}

export function loadCustomTemplates(): CustomUserTemplate[] {
  try {
    const raw = localStorage.getItem(CUSTOM_TEMPLATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomUserTemplate[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomTemplate(tpl: CustomUserTemplate): CustomUserTemplate[] {
  const prev = loadCustomTemplates().filter((t) => t.id !== tpl.id);
  const next = [tpl, ...prev].slice(0, 15);
  try {
    localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function deleteCustomTemplate(id: string): CustomUserTemplate[] {
  const next = loadCustomTemplates().filter((t) => t.id !== id);
  try {
    localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function replaceCustomTemplates(items: CustomUserTemplate[]): CustomUserTemplate[] {
  const next = items.slice(0, 15);
  try {
    localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

const WELCOME_SEEN_KEY = 'notaviva_welcome_seen_v1';

export function hasSeenWelcomeModal(): boolean {
  try {
    return localStorage.getItem(WELCOME_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markWelcomeModalSeen(): void {
  try {
    localStorage.setItem(WELCOME_SEEN_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

export interface SavedSearchItem {
  id: string;
  label: string;
  query: string;
  quickFilter: string;
  view?: ActiveView;
}

const SAVED_SEARCHES_KEY = 'notaviva_saved_searches_v1';

export function loadSavedSearches(): SavedSearchItem[] {
  try {
    const raw = localStorage.getItem(SAVED_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedSearchItem[]) : [];
  } catch {
    return [];
  }
}

export function saveSavedSearch(item: SavedSearchItem): SavedSearchItem[] {
  const itemViewJson = JSON.stringify(item.view || { type: 'all' });
  const prev = loadSavedSearches().filter(
    (s) =>
      !(
        s.query === item.query &&
        s.quickFilter === item.quickFilter &&
        JSON.stringify(s.view || { type: 'all' }) === itemViewJson
      )
  );
  const next = [item, ...prev].slice(0, 12);
  try {
    localStorage.setItem(SAVED_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function deleteSavedSearch(id: string): SavedSearchItem[] {
  const next = loadSavedSearches().filter((s) => s.id !== id);
  try {
    localStorage.setItem(SAVED_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

