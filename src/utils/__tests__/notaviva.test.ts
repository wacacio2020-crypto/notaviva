import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Note } from '../../types';
import {
  cleanMessyPdfWebText,
  safeEvaluateMathExpression,
  tryEvaluateTrailingEquation,
} from '../editorPowerTools';
import { shiftDueDate } from '../noteExtras';
import {
  computeNextDueDateStr,
  computeNextRecurrenceIso,
  parseNaturalReminderPtBr,
  toFirestoreCompatRecurrence,
} from '../reminders';
import { noteMatchesParsedSearch, parseSearchQuery } from '../searchParser';
import {
  clearEmergencyDraft,
  computeSm2Next,
  loadAllEmergencyDrafts,
  loadEmergencyDraft,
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
});
