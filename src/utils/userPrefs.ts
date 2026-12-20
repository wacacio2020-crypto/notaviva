import type { ActiveView, SortOption } from '../types';
import type { NoteTemplate } from './noteTemplates';

export type AppThemeMode = 'light' | 'dark' | 'sepia' | 'contrast';
export type AccentColorId = 'emerald' | 'blue' | 'violet' | 'amber' | 'slate';
export type EditorFontFamily = 'sans' | 'serif' | 'mono';
export type EditorLineHeight = 'compact' | 'normal' | 'relaxed';
export type ListDensity = 'detailed' | 'compact';
export type ListViewLayout = 'list' | 'grid' | 'kanban';
export type AutoLockMinutes = 0 | 1 | 5 | 15 | 30;

export type TrashAutoEmptyDays = 0 | 7 | 15 | 30;

export const AUTO_LOCK_OPTIONS: Array<{ value: AutoLockMinutes; label: string }> = [
  { value: 0, label: 'Desativado' },
  { value: 1, label: '1 minuto' },
  { value: 5, label: '5 minutos' },
  { value: 15, label: '15 minutos' },
  { value: 30, label: '30 minutos' },
];

export const TRASH_AUTO_EMPTY_OPTIONS: Array<{ value: TrashAutoEmptyDays; label: string }> = [
  { value: 0, label: 'Desativada' },
  { value: 7, label: '7 dias' },
  { value: 15, label: '15 dias' },
  { value: 30, label: '30 dias' },
];

export interface UserPreferences {
  themeId: string;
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
  // true só quando o tempo de bloqueio foi escolhido na tela de
  // configurações (ou inferido: 5/15/30 nunca foram padrão de fábrica).
  // Sem essa marca, 0/ausente é o padrão antigo de fábrica e migra
  // para 1 minuto; com a marca, até "Desativado" é respeitado.
  autoLockExplicit?: boolean;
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

export type SyncedUserPreferences = Omit<
  UserPreferences,
  'sidebarWidth' | 'listWidth' | 'themeId' | 'autoLockExplicit'
>;

export interface LastSessionState {
  activeView: ActiveView;
  selectedNoteId: string | null;
  sortBy: SortOption;
}

const PREFS_KEY = 'notaviva_prefs_v2';
const SESSION_KEY = 'notaviva_last_session_v1';
const RECENT_KEY = 'notaviva_recent_notes_v1';
const SCRATCHPAD_KEY = 'notaviva_scratchpad_v1';
const CUSTOM_TEMPLATES_KEY = 'notaviva_custom_templates_v1';

export const DEFAULT_PREFS: UserPreferences = {
  themeId: 'escuro-verde',
  themeMode: 'dark',
  accentColor: 'emerald',
  colorTheme: null,
  listDensity: 'detailed',
  privacyBlur: false,
  autoPrivacyCurtain: false,
  viewLayout: 'list',
  simpleMode: false,
  compactToolbar: false,
  autoLockMinutes: 1,
  trashAutoEmptyDays: 0,
  protectTrashWithPin: false,
  autoLockExplicit: false,
  sidebarWidth: 256,
  listWidth: 336,
  editorFontFamily: 'sans',
  editorLineHeight: 'normal',
  spellcheck: true,
  typewriterScroll: false,
  printIncludeMeta: true,
  printHideDoneChecklist: false,
  notificationsEnabled: false,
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
      // Bloqueio por inatividade: padrão novo de 1 minuto.
      // - Escolha marcada (autoLockExplicit) é respeitada, inclusive
      //   "Desativado" (0) e 1 minuto.
      // - 5/15/30 sem marca só podem ter vindo de escolha dele, porque
      //   o padrão antigo de fábrica era 0: respeita e passa a marcar.
      // - 0, ausente ou inválido sem marca é o padrão antigo de
      //   fábrica: migra para 1 minuto. (Um "Desativado" escolhido
      //   antes desta versão não tinha marca e é igualzinho ao padrão
      //   antigo gravado junto das outras preferências, então migra
      //   uma vez; se ele escolher "Desativado" de novo, a marca
      //   guarda a escolha para sempre.)
      if (!parsed.themeId) {
        // Migração dos 4 temas + 5 cores antigos para a grade de 50 temas.
        if (parsed.themeMode === 'sepia') merged.themeId = 'sepia-papel';
        else if (parsed.themeMode === 'contrast') merged.themeId = 'alto-contraste';
        else if (parsed.accentColor === 'blue') merged.themeId = parsed.themeMode === 'light' ? 'ceu-azul' : 'marinho';
        else if (parsed.accentColor === 'violet') merged.themeId = parsed.themeMode === 'light' ? 'lavanda' : 'violeta';
        else if (parsed.accentColor === 'amber') merged.themeId = parsed.themeMode === 'light' ? 'ambar' : 'cafe';
        else if (parsed.accentColor === 'slate') merged.themeId = parsed.themeMode === 'light' ? 'prata' : 'grafite';
        else merged.themeId = parsed.themeMode === 'light' ? 'claro-quente' : 'escuro-verde';
      }
      const savedAutoLock = parsed.autoLockMinutes;
      if (parsed.autoLockExplicit && [0, 1, 5, 15, 30].includes(savedAutoLock as number)) {
        merged.autoLockMinutes = savedAutoLock as AutoLockMinutes;
        merged.autoLockExplicit = true;
      } else if (savedAutoLock === 5 || savedAutoLock === 15 || savedAutoLock === 30) {
        merged.autoLockMinutes = savedAutoLock;
        merged.autoLockExplicit = true;
      } else {
        merged.autoLockMinutes = 1;
        merged.autoLockExplicit = false;
      }
      return merged;
    }
    const legacyTheme = localStorage.getItem('notaviva_theme_v1');
    if (legacyTheme === 'light') {
      return { ...DEFAULT_PREFS, themeId: 'claro-quente', themeMode: 'light' };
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

export function extractSyncedPreferences(prefs: UserPreferences): SyncedUserPreferences {
  return {
    themeMode: prefs.themeMode,
    accentColor: prefs.accentColor,
    colorTheme: prefs.colorTheme ?? null,
    listDensity: prefs.listDensity,
    privacyBlur: Boolean(prefs.privacyBlur),
    autoPrivacyCurtain: Boolean(prefs.autoPrivacyCurtain),
    viewLayout: prefs.viewLayout,
    simpleMode: Boolean(prefs.simpleMode),
    compactToolbar: Boolean(prefs.compactToolbar),
    autoLockMinutes: prefs.autoLockMinutes,
    trashAutoEmptyDays: prefs.trashAutoEmptyDays ?? 0,
    protectTrashWithPin: Boolean(prefs.protectTrashWithPin),
    editorFontFamily: prefs.editorFontFamily,
    editorLineHeight: prefs.editorLineHeight,
    spellcheck: Boolean(prefs.spellcheck),
    typewriterScroll: Boolean(prefs.typewriterScroll),
    printIncludeMeta: Boolean(prefs.printIncludeMeta),
    printHideDoneChecklist: Boolean(prefs.printHideDoneChecklist),
    notificationsEnabled: Boolean(prefs.notificationsEnabled),
  };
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

export function replaceCustomTemplates(templates: CustomUserTemplate[]): CustomUserTemplate[] {
  const next = Array.isArray(templates) ? templates.slice(0, 15) : [];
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

