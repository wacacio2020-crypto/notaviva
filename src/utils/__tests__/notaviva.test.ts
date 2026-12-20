import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Note } from '../../types';
import {
  cleanMessyPdfWebText,
  safeEvaluateMathExpression,
  tryEvaluateTrailingEquation,
} from '../editorPowerTools';
import {
  getNoteBgSurfaceClass,
  getNoteBgSwatch,
  getNoteCoverTheme,
  NOTE_BG_THEMES,
  NOTE_COVER_THEMES,
  NOTE_ICON_PRESETS,
} from '../noteAppearance';
import { clearNoteVersions, loadNoteVersions, recordNoteVersion, shiftDueDate } from '../noteExtras';
import {
  countWords,
  extractNoteHeadings,
  getChecklistProgress,
  getDueDateStatus,
  readingTimeMinutes,
} from '../noteHelpers';
import {
  buildNoteIcsContent,
  clearNoteReminderMeta,
  computeNextDueDateStr,
  computeNextRecurrenceIso,
  computeSnoozeTarget,
  DEFAULT_REMINDER_SETTINGS,
  findConflictingReminders,
  formatCountdownShort,
  formatMorningDigest,
  getNoteReminderMeta,
  isWithinQuietHours,
  parseNaturalReminderPtBr,
  toFirestoreCompatRecurrence,
  updateNoteReminderMeta,
} from '../reminders';
import { noteMatchesParsedSearch, parseSearchQuery } from '../searchParser';
import { DEFAULT_PREFS, extractSyncedPreferences } from '../userPrefs';
import {
  clearEmergencyDraft,
  computeSm2Next,
  isBackupOverdue,
  loadAllEmergencyDrafts,
  loadEmergencyDraft,
  markBackupCompleted,
  saveEmergencyDraft,
} from '../workspacePowerTools';

function installMemoryStorage(): void {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
}

function makeSampleNote(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-1',
    notebookId: 'nb-1',
    title: 'Planejamento Semanal Q3',
    contentHtml: '<p>Revisar orçamento e metas.</p><img src="data:image/png;base64,abc" />',
    contentText: 'Revisar orçamento e metas.',
    tags: ['trabalho', 'metas'],
    isFavorite: true,
    isPinned: false,
    isArchived: false,
    isLocked: false,
    isTrashed: false,
    hasChecklist: false,
    dueDate: '2026-05-15',
    reminderAt: '2026-05-15T09:00',
    recurrence: 'weekly',
    priority: 'high',
    createdAt: '2026-05-01T10:00:00.000Z',
    updatedAt: '2026-05-10T10:00:00.000Z',
    ...overrides,
  };
}

describe('NotaViva Recurrence & Reminders Engine', () => {
  it('preserves all 6 NoteRecurrence values across Firestore compatibility helpers', () => {
    const all = ['daily', 'weekdays', 'weekly', 'monthly', 'annual', 'after_completion'] as const;
    for (const r of all) {
      expect(toFirestoreCompatRecurrence(r)).toBe(r);
    }
    expect(toFirestoreCompatRecurrence(null)).toBeNull();
    expect(toFirestoreCompatRecurrence(undefined)).toBeNull();
  });

  it('computes dueDate shifts accurately for all 6 recurrence modes', () => {
    expect(shiftDueDate('2026-05-15', 'daily')).toBe('2026-05-16');
    // 2026-05-15 is a Friday -> next weekday is Monday 2026-05-18
    expect(shiftDueDate('2026-05-15', 'weekdays')).toBe('2026-05-18');
    expect(shiftDueDate('2026-05-15', 'weekly')).toBe('2026-05-22');
    expect(shiftDueDate('2026-05-15', 'monthly')).toBe('2026-06-15');
    expect(shiftDueDate('2026-05-15', 'annual')).toBe('2027-05-15');
  });

  it('computes next reminder timestamp and skips weekends when requested', () => {
    const nextWeekday = computeNextRecurrenceIso('2026-05-15T09:30', 'weekdays', false);
    expect(nextWeekday).toBe('2026-05-18T09:30');

    const skipWknd = computeNextRecurrenceIso('2026-05-15T09:30', 'daily', true);
    expect(skipWknd).toBe('2026-05-18T09:30');

    expect(computeNextDueDateStr('2026-05-15', 'weekdays', true)).toBe('2026-05-18');
  });

  it('parses natural-language PT-BR reminder expressions', () => {
    const ref = new Date(2026, 4, 15, 10, 0, 0);
    const in30 = parseNaturalReminderPtBr('em 30 min', ref);
    expect(in30?.localIso).toBe('2026-05-15T10:30');

    const tomorrow = parseNaturalReminderPtBr('amanhã 14:15', ref);
    expect(tomorrow?.localIso).toBe('2026-05-16T14:15');
  });

  it('computes snooze targets, countdown labels, quiet hours, conflicts, digest, and ICS export', () => {
    const ref = new Date(2026, 4, 15, 22, 30, 0);
    expect(computeSnoozeTarget('15m', ref)).toBe('2026-05-15T22:45');
    expect(computeSnoozeTarget('tomorrow9', ref)).toBe('2026-05-16T09:00');

    const plus10MinIso = new Date(ref.getTime() + 10 * 60_000).toISOString();
    expect(formatCountdownShort(plus10MinIso, ref.getTime())).toBe('em 10 min');
    const minus2HrIso = new Date(ref.getTime() - 120 * 60_000).toISOString();
    expect(formatCountdownShort(minus2HrIso, ref.getTime())).toBe('há 2h');

    expect(
      isWithinQuietHours(
        { ...DEFAULT_REMINDER_SETTINGS, quietHoursEnabled: true, quietStart: '22:00', quietEnd: '07:00' },
        ref
      )
    ).toBe(true);
    expect(
      isWithinQuietHours(
        { ...DEFAULT_REMINDER_SETTINGS, quietHoursEnabled: true, quietStart: '22:00', quietEnd: '07:00' },
        new Date(2026, 4, 15, 14, 0, 0)
      )
    ).toBe(false);

    const n1 = makeSampleNote({ id: 'n1', reminderAt: '2026-05-15T09:00' });
    const n2 = makeSampleNote({ id: 'n2', reminderAt: '2026-05-15T09:20' });
    const n3 = makeSampleNote({ id: 'n3', reminderAt: '2026-05-15T14:00', isTrashed: false });
    expect(findConflictingReminders('2026-05-15T09:10', [n1, n2, n3], 'n1').map((n) => n.id)).toEqual(['n2']);

    const ics = buildNoteIcsContent([n1]);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:Planejamento Semanal Q3');
    expect(ics).toContain('END:VCALENDAR');

    const digest = formatMorningDigest([n1], new Map([['nb-1', 'Trabalho']]), new Date(2026, 4, 15, 8, 0, 0));
    expect(digest).toContain('Para Hoje (1)');
    expect(digest).toContain('Planejamento Semanal Q3 [Trabalho]');
  });
});

describe('Note Appearance & Pure Note Helpers', () => {
  it('resolves note background surface classes, swatches, and cover themes safely', () => {
    expect(NOTE_BG_THEMES.length).toBeGreaterThanOrEqual(7);
    expect(NOTE_COVER_THEMES.length).toBeGreaterThanOrEqual(7);
    expect(NOTE_ICON_PRESETS.length).toBeGreaterThanOrEqual(10);

    expect(getNoteBgSurfaceClass(null)).toContain('bg-white');
    expect(getNoteBgSurfaceClass('mint')).toContain('#effaf3');
    expect(getNoteBgSwatch('sky')).toBe('#bae6fd');
    expect(getNoteBgSwatch(undefined)).toBeNull();

    expect(getNoteCoverTheme(null)).toBeNull();
    expect(getNoteCoverTheme('emerald')?.barClass).toBe('bg-emerald-500');
  });

  it('counts checklist progress, words, reading time, and due date badges', () => {
    const html = '<input type="checkbox" checked /> A <input type="checkbox" /> B <input type="checkbox" checked="checked" /> C';
    expect(getChecklistProgress(html)).toEqual({ done: 2, total: 3 });
    expect(getChecklistProgress('<p>Sem tarefas</p>')).toBeNull();

    expect(countWords('  um   dois tres  ')).toBe(3);
    expect(countWords('   ')).toBe(0);
    expect(readingTimeMinutes(0)).toBe(0);
    expect(readingTimeMinutes(250)).toBe(2);

    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
      today.getDate()
    ).padStart(2, '0')}`;
    expect(getDueDateStatus(todayStr)?.tone).toBe('today');
    expect(getDueDateStatus('2000-01-01')?.tone).toBe('overdue');
    expect(getDueDateStatus('invalid')).toBeNull();
  });
});

describe('Search Parser & Operators', () => {
  it('parses operators and matches notes with boolean exclusions and tags', () => {
    const note = makeSampleNote();
    const q1 = parseSearchQuery('tag:trabalho -férias is:favorite has:image');
    expect(noteMatchesParsedSearch(note, 'Trabalho', q1)).toBe(true);

    const qExcluded = parseSearchQuery('tag:trabalho -orçamento');
    expect(noteMatchesParsedSearch(note, 'Trabalho', qExcluded)).toBe(false);

    const qWrongNb = parseSearchQuery('caderno:pessoal metas');
    expect(noteMatchesParsedSearch(note, 'Trabalho', qWrongNb)).toBe(false);
  });
});

describe('Inline Math Evaluator & PDF Cleaner', () => {
  it('safely evaluates arithmetic expressions without eval', () => {
    expect(safeEvaluateMathExpression('12 * (3 + 4) - 5')).toBe(79);
    expect(safeEvaluateMathExpression('10 / 0')).toBeNull();
    expect(safeEvaluateMathExpression('alert(1)')).toBeNull();

    const trailing = tryEvaluateTrailingEquation('Total =250+150');
    expect(trailing?.formatted).toBe('400');
  });

  it('unwraps artificial line breaks while keeping paragraphs and bullets intact', () => {
    const messy = 'Primeira linha quebrada\nno meio da frase.\n\n- Item de lista\n- Outro item';
    expect(cleanMessyPdfWebText(messy)).toBe(
      'Primeira linha quebrada no meio da frase.\n\n- Item de lista\n- Outro item'
    );
  });
});

describe('Spaced Repetition (SM-2) & Multi-Note Emergency Drafts', () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  it('advances intervals for good/easy ratings and resets on miss', () => {
    const base = {
      intervalDays: 0,
      repetitions: 0,
      easeFactor: 2.5,
      nextReviewAt: new Date(0).toISOString(),
    };
    const r1 = computeSm2Next(base, 4);
    expect(r1.repetitions).toBe(1);
    expect(r1.intervalDays).toBe(1);

    const r2 = computeSm2Next(r1, 5);
    expect(r2.repetitions).toBe(2);
    expect(r2.intervalDays).toBeGreaterThanOrEqual(6);

    const missed = computeSm2Next(r2, 1);
    expect(missed.repetitions).toBe(0);
    expect(missed.intervalDays).toBe(0);
  });

  it('isolates emergency drafts per noteId without overwriting concurrent drafts', () => {
    saveEmergencyDraft({
      noteId: 'note-a',
      title: 'Nota A',
      contentHtml: '<p>A</p>',
      savedAt: '2026-05-15T10:00:00.000Z',
    });
    saveEmergencyDraft({
      noteId: 'note-b',
      title: 'Nota B',
      contentHtml: '<p>B</p>',
      savedAt: '2026-05-15T10:05:00.000Z',
    });

    expect(loadAllEmergencyDrafts()).toHaveLength(2);
    expect(loadEmergencyDraft('note-a')?.title).toBe('Nota A');
    expect(loadEmergencyDraft('note-b')?.title).toBe('Nota B');
    expect(loadEmergencyDraft()?.noteId).toBe('note-b');

    clearEmergencyDraft('note-b');
    expect(loadEmergencyDraft('note-b')).toBeNull();
    expect(loadEmergencyDraft()?.noteId).toBe('note-a');
  });

  it('cleans up local version snapshots and reminder metadata when a note is deleted', () => {
    const sample = makeSampleNote({ id: 'note-cleanup-1', isTrashed: false });
    const snap = recordNoteVersion(sample, true);
    expect(snap).not.toBeNull();
    expect(loadNoteVersions('note-cleanup-1')).toHaveLength(1);

    updateNoteReminderMeta('note-cleanup-1', { isCritical: true, snoozeCount: 3 });
    expect(getNoteReminderMeta('note-cleanup-1').isCritical).toBe(true);

    clearNoteVersions('note-cleanup-1');
    clearNoteReminderMeta('note-cleanup-1');

    expect(loadNoteVersions('note-cleanup-1')).toEqual([]);
    expect(getNoteReminderMeta('note-cleanup-1').isCritical).toBe(false);
    expect(getNoteReminderMeta('note-cleanup-1').snoozeCount).toBe(0);
  });
});

describe('Security Rules & Schema Alignment Invariants', () => {
  it('firestore.rules and firebase-blueprint.json support workspace state and all 6 recurrences', () => {
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
    const blueprint = readFileSync(resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8');

    expect(rules).toContain('match /users/{userId}/workspace/{docId}');
    expect(rules).toContain("'after_completion'");
    expect(rules).toContain("'weekdays'");
    expect(rules).toContain("'annual'");
    expect(rules).toContain('isValidTags');

    expect(blueprint).toContain('WorkspaceState');
    expect(blueprint).toContain('/users/{userId}/workspace/{docId}');
    expect(blueprint).toContain('after_completion');
  });

  it('extractSyncedPreferences strips device-local pane widths while keeping cloud settings', () => {
    const synced = extractSyncedPreferences({
      ...DEFAULT_PREFS,
      sidebarWidth: 320,
      listWidth: 440,
      themeMode: 'sepia',
      protectTrashWithPin: true,
    });
    expect('sidebarWidth' in synced).toBe(false);
    expect('listWidth' in synced).toBe(false);
    expect(synced.themeMode).toBe('sepia');
    expect(synced.protectTrashWithPin).toBe(true);
  });

  it('firestoreVault singleton writes avoid redundant getDoc reads and emptyTrash cleans /versions', () => {
    const vaultSrc = readFileSync(resolve(process.cwd(), 'src/services/firestoreVault.ts'), 'utf8');
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');

    expect(vaultSrc).not.toContain('getDoc(');
    expect(vaultSrc).toContain('upsertSingletonDoc');
    expect(vaultSrc).toContain('emptyTrashFirestoreNotes');
    expect(vaultSrc).toContain('/versions');

    expect(appSrc).toContain('pendingPrefsSyncRef');
    expect(appSrc).toContain('pendingWorkspaceSyncRef');
  });

  it('caches shortcuts across keystrokes, cleans pinned mini tabs, reflects offline status, and lazy-loads emailExport', () => {
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const editorSrc = readFileSync(resolve(process.cwd(), 'src/components/RichEditor.tsx'), 'utf8');

    expect(appSrc).toContain('customShortcutsRef');
    expect(appSrc).toContain('useOnlineStatus');
    expect(appSrc).toContain("!isOnline ? 'offline'");
    expect(appSrc).toContain('savePinnedMiniTabs(next)');

    expect(editorSrc).not.toMatch(/^import\s+\{[^}]*sendNoteByEmail[^}]*\}\s+from\s+['"]\.\.\/utils\/emailExport['"]/m);
    expect(editorSrc).toContain("import('../utils/emailExport')");
    expect(editorSrc).toContain('exportMenuRef');
  });

  it('skips DOM parsing on plain notes, clamps HTML safely, and binds Escape across modals', () => {
    expect(extractNoteHeadings('<p>Texto simples sem cabeçalhos</p>')).toEqual([]);

    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const editorSrc = readFileSync(resolve(process.cwd(), 'src/components/RichEditor.tsx'), 'utf8');
    const vaultSrc = readFileSync(resolve(process.cwd(), 'src/services/firestoreVault.ts'), 'utf8');
    const viewerSrc = readFileSync(resolve(process.cwd(), 'src/components/RichBlocksViewer.tsx'), 'utf8');

    expect(appSrc).toContain('activeTabSignature');
    expect(appSrc).toContain('prev[0] === selectedNoteId ? prev : pushRecentNoteId(selectedNoteId)');
    expect(editorSrc).toContain('htmlToLoad === lastEmittedHtmlRef.current');
    expect(vaultSrc).toContain('clampSafeHtml');
    expect(viewerSrc).toContain('USE_PROFILES: { svg: true, svgFilters: true }');
    expect(viewerSrc).toContain("contentHtml.includes('nv-mermaid')");

    for (const modalFile of [
      'src/components/EntryAndWelcomeScreens.tsx',
      'src/components/ThemePickerModal.tsx',
      'src/components/DesktopAndSyncModal.tsx',
      'src/components/MediaGalleryModal.tsx',
      'src/components/ProductivityToolsModal.tsx',
      'src/components/Category3Modals.tsx',
      'src/components/MediaAndImageToolsModal.tsx',
      'src/components/RemindersHubModal.tsx',
    ]) {
      const src = readFileSync(resolve(process.cwd(), modalFile), 'utf8');
      expect(src).toContain('useEscapeKey');
    }
  });

  it('checks backup overdue status without scanning the vault and caches related-note tokens', () => {
    installMemoryStorage();
    expect(isBackupOverdue()).toBe(true);
    markBackupCompleted();
    expect(isBackupOverdue()).toBe(false);

    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const editorSrc = readFileSync(resolve(process.cwd(), 'src/components/RichEditor.tsx'), 'utf8');

    expect(appSrc).toContain('() => isBackupOverdue()');
    expect(appSrc).not.toContain('buildVaultAuditReport(');
    expect(editorSrc).toContain('relatedKeywordsCacheRef');
  });

  it('debounces local draft/vault writes, smooths search, paginates note list, and binds Escape to remaining modals', () => {
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const listSrc = readFileSync(resolve(process.cwd(), 'src/components/NoteListPane.tsx'), 'utf8');

    expect(appSrc).toContain('flushLocalDraftWrites');
    expect(appSrc).toContain('scheduleLocalDraftWrites');
    expect(appSrc).toContain('debouncedSearchQuery');

    expect(listSrc).toContain('visibleLimit');
    expect(listSrc).toContain('visibleNotes.map');

    for (const modalFile of [
      'src/components/EditorToolsModals.tsx',
      'src/components/WorkspaceExtrasModals.tsx',
      'src/components/WorkspacePowerModals.tsx',
    ]) {
      const src = readFileSync(resolve(process.cwd(), modalFile), 'utf8');
      expect(src).toContain('useEscapeKey');
    }
  });

  it('keeps focus timer stable while typing, pauses when hidden, and caches sanitized HTML in editor tools', () => {
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const advSrc = readFileSync(resolve(process.cwd(), 'src/components/AdvancedWorkspaceModals.tsx'), 'utf8');
    const editorSrc = readFileSync(resolve(process.cwd(), 'src/components/RichEditor.tsx'), 'utf8');
    const toolsSrc = readFileSync(resolve(process.cwd(), 'src/components/EditorToolsModals.tsx'), 'utf8');

    expect(appSrc).toContain('if (document.hidden) return;');
    expect(appSrc).toContain('vaultRef.current.notes.find((n) => n.id === selectedNoteId)');
    expect(appSrc).not.toContain('[user, localSessionAllowed, isPinLocked, selectedNoteId, vault.notes]');

    expect(advSrc).toContain('useEscapeKey(isOpen, onClose)');
    expect(advSrc).toContain('const tagSets = visible.map((n) => new Set(n.tags));');

    expect(editorSrc).toContain('splitReferenceNoteHtml');
    expect(toolsSrc).toContain('safeFloatingHtml');
    expect(toolsSrc).toContain('leftSafeHtml');
  });
});
