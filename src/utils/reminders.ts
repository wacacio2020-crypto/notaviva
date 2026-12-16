import type { Note, NoteRecurrence } from '../types';

export type ExtendedRecurrence =
  | 'daily'
  | 'weekdays'
  | 'weekly'
  | 'monthly'
  | 'annual'
  | 'after_completion';

export interface ReminderMeta {
  recurrence?: ExtendedRecurrence | null;
  skipWeekends?: boolean;
  preAlertMinutes?: 0 | 10 | 30 | 1440;
  isCritical?: boolean;
  logOnComplete?: boolean;
  snoozeCount?: number;
  followUpMinutes?: number | null;
}

export interface ReminderSettings {
  soundEnabled: boolean;
  soundTone: 'chime' | 'bell' | 'soft';
  speakAlert: boolean;
  quietHoursEnabled: boolean;
  quietStart: string; // HH:mm
  quietEnd: string;   // HH:mm
  pauseNonCriticalDuringPomodoro: boolean;
  clearOnArchive: boolean;
  morningDigestEnabled: boolean;
}

export interface ChecklistReminderItem {
  id: string;
  noteId: string;
  noteTitle: string;
  taskText: string;
  reminderAt: string; // YYYY-MM-DDTHH:mm
  done?: boolean;
}

export interface CompletedReminderEntry {
  id: string;
  noteId: string;
  noteTitle: string;
  completedAt: string;
  reminderAt: string;
  snoozeCount: number;
}

const META_KEY = 'notaviva_reminders_meta_v1';
const SETTINGS_KEY = 'notaviva_reminders_settings_v1';
const CHECKLIST_REMINDERS_KEY = 'notaviva_checklist_reminders_v1';
const HISTORY_KEY = 'notaviva_reminders_history_v1';
const POMODORO_ACTIVE_KEY = 'notaviva_pomodoro_running_v1';

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  soundEnabled: true,
  soundTone: 'chime',
  speakAlert: false,
  quietHoursEnabled: false,
  quietStart: '22:00',
  quietEnd: '07:00',
  pauseNonCriticalDuringPomodoro: true,
  clearOnArchive: false,
  morningDigestEnabled: true,
};

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocalDateTimeIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(
    date.getHours()
  )}:${pad2(date.getMinutes())}`;
}

export function formatLocalDateStr(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function loadReminderMetaMap(): Record<string, ReminderMeta> {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, ReminderMeta>) : {};
  } catch {
    return {};
  }
}

export function saveReminderMetaMap(map: Record<string, ReminderMeta>): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function getNoteReminderMeta(noteId: string, noteRecurrence?: NoteRecurrence | null): ReminderMeta {
  const map = loadReminderMetaMap();
  const stored = map[noteId] || {};
  return {
    recurrence: stored.recurrence ?? (noteRecurrence || null),
    skipWeekends: Boolean(stored.skipWeekends),
    preAlertMinutes: stored.preAlertMinutes ?? 0,
    isCritical: Boolean(stored.isCritical),
    logOnComplete: Boolean(stored.logOnComplete),
    snoozeCount: typeof stored.snoozeCount === 'number' ? stored.snoozeCount : 0,
    followUpMinutes: stored.followUpMinutes ?? null,
  };
}

export function updateNoteReminderMeta(noteId: string, patch: Partial<ReminderMeta>): Record<string, ReminderMeta> {
  const map = loadReminderMetaMap();
  const current = map[noteId] || {};
  const next: Record<string, ReminderMeta> = {
    ...map,
    [noteId]: { ...current, ...patch },
  };
  saveReminderMetaMap(next);
  return next;
}

export function clearNoteReminderMeta(noteId: string): Record<string, ReminderMeta> {
  const map = loadReminderMetaMap();
  if (!(noteId in map)) return map;
  const next = { ...map };
  delete next[noteId];
  saveReminderMetaMap(next);
  return next;
}

export function loadReminderSettings(): ReminderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_REMINDER_SETTINGS;
    return { ...DEFAULT_REMINDER_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_REMINDER_SETTINGS;
  }
}

export function saveReminderSettings(settings: ReminderSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function loadChecklistReminders(): ChecklistReminderItem[] {
  try {
    const raw = localStorage.getItem(CHECKLIST_REMINDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChecklistReminderItem[]) : [];
  } catch {
    return [];
  }
}

export function saveChecklistReminders(items: ChecklistReminderItem[]): void {
  try {
    localStorage.setItem(CHECKLIST_REMINDERS_KEY, JSON.stringify(items.slice(0, 120)));
  } catch {
    // Ignore storage errors
  }
}

export function loadCompletedRemindersHistory(): CompletedReminderEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CompletedReminderEntry[]) : [];
  } catch {
    return [];
  }
}

export function recordCompletedReminder(entry: Omit<CompletedReminderEntry, 'id' | 'completedAt'>): CompletedReminderEntry[] {
  const prev = loadCompletedRemindersHistory();
  const next: CompletedReminderEntry[] = [
    {
      ...entry,
      id: `rem-log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      completedAt: new Date().toISOString(),
    },
    ...prev,
  ].slice(0, 150);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function clearCompletedRemindersHistory(): void {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // Ignore
  }
}

export function saveCompletedRemindersHistory(entries: CompletedReminderEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 150)));
  } catch {
    // Ignore
  }
}

export function setPomodoroRunningFlag(running: boolean): void {
  try {
    if (running) {
      localStorage.setItem(POMODORO_ACTIVE_KEY, '1');
    } else {
      localStorage.removeItem(POMODORO_ACTIVE_KEY);
    }
  } catch {
    // Ignore
  }
}

export function isPomodoroRunningFlag(): boolean {
  try {
    return localStorage.getItem(POMODORO_ACTIVE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Parses PT-BR & EN natural-language reminder expressions:
 * "amanhã 14h", "hoje 18:30", "em 45 min", "em 2h", "+30m", "segunda 9h", "sexta 10:30", "15/05 14:00"
 */
export function parseNaturalReminderPtBr(
  rawInput: string,
  refNow = new Date()
): { localIso: string; label: string } | null {
  const text = rawInput
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!text) return null;

  // Relative minutes / hours / days: "em 30 min", "+45m", "daqui 2h", "em 3 dias"
  const relMatch = text.match(/^(?:em|daqui(?:\s+a)?|\+)?\s*(\d{1,4})\s*(m|min|mins|minutos?|h|hr|hrs|horas?|d|dias?)$/i);
  if (relMatch) {
    const qty = Number(relMatch[1]);
    const unit = relMatch[2][0];
    if (!Number.isFinite(qty) || qty <= 0) return null;
    const d = new Date(refNow.getTime());
    if (unit === 'm') d.setMinutes(d.getMinutes() + qty);
    else if (unit === 'h') d.setHours(d.getHours() + qty);
    else d.setDate(d.getDate() + qty);
    return {
      localIso: formatLocalDateTimeIso(d),
      label: d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
    };
  }

  // Extract time component (e.g., "14h30", "14h", "14:30", "as 9h")
  let targetHour = 9;
  let targetMin = 0;
  let hasExplicitTime = false;
  const timeMatch = text.match(/(?:\b(?:as|at)\s+)?(\d{1,2})(?::(\d{2})|h(\d{2})?)\b/);
  if (timeMatch) {
    const h = Number(timeMatch[1]);
    const m = Number(timeMatch[2] || timeMatch[3] || 0);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      targetHour = h;
      targetMin = m;
      hasExplicitTime = true;
    }
  }

  const base = new Date(refNow.getFullYear(), refNow.getMonth(), refNow.getDate(), targetHour, targetMin, 0, 0);

  if (text.includes('hoje') || text.includes('today')) {
    if (!hasExplicitTime) {
      const soon = new Date(refNow.getTime() + 60 * 60 * 1000);
      return {
        localIso: formatLocalDateTimeIso(soon),
        label: soon.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
      };
    }
    return {
      localIso: formatLocalDateTimeIso(base),
      label: base.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
    };
  }

  if (text.includes('amanha') || text.includes('tomorrow')) {
    base.setDate(base.getDate() + 1);
    return {
      localIso: formatLocalDateTimeIso(base),
      label: base.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
    };
  }

  if (text.includes('depois de amanha')) {
    base.setDate(base.getDate() + 2);
    return {
      localIso: formatLocalDateTimeIso(base),
      label: base.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
    };
  }

  // Weekdays
  const weekdays: Array<[string, number]> = [
    ['domingo', 0],
    ['segunda', 1],
    ['terca', 2],
    ['quarta', 3],
    ['quinta', 4],
    ['sexta', 5],
    ['sabado', 6],
    ['sunday', 0],
    ['monday', 1],
    ['tuesday', 2],
    ['wednesday', 3],
    ['thursday', 4],
    ['friday', 5],
    ['saturday', 6],
  ];
  for (const [name, dayNum] of weekdays) {
    if (text.includes(name)) {
      const curDay = refNow.getDay();
      let delta = (dayNum - curDay + 7) % 7;
      if (delta === 0) delta = 7;
      base.setDate(base.getDate() + delta);
      return {
        localIso: formatLocalDateTimeIso(base),
        label: base.toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
      };
    }
  }

  // DD/MM or DD/MM/YYYY
  const brDateMatch = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (brDateMatch) {
    const day = Number(brDateMatch[1]);
    const month = Number(brDateMatch[2]) - 1;
    let year = brDateMatch[3] ? Number(brDateMatch[3]) : refNow.getFullYear();
    if (year < 100) year += 2000;
    const candidate = new Date(year, month, day, targetHour, targetMin, 0, 0);
    if (!Number.isNaN(candidate.getTime())) {
      return {
        localIso: formatLocalDateTimeIso(candidate),
        label: candidate.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
      };
    }
  }

  // Standalone time e.g. "18h" or "16:45" -> today if still future, else tomorrow
  if (hasExplicitTime) {
    if (base.getTime() <= refNow.getTime()) {
      base.setDate(base.getDate() + 1);
    }
    return {
      localIso: formatLocalDateTimeIso(base),
      label: base.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
    };
  }

  return null;
}

export function getQuickReminderPresets(refNow = new Date()): Array<{
  id: string;
  label: string;
  localIso: string;
}> {
  const plus30 = new Date(refNow.getTime() + 30 * 60 * 1000);
  const todayEvening = new Date(refNow.getFullYear(), refNow.getMonth(), refNow.getDate(), refNow.getHours() >= 18 ? 21 : 18, 0, 0, 0);
  const eveningFinal =
    todayEvening.getTime() <= refNow.getTime()
      ? new Date(refNow.getTime() + 2 * 60 * 60 * 1000)
      : todayEvening;
  const tomorrowMorning = new Date(refNow.getFullYear(), refNow.getMonth(), refNow.getDate() + 1, 9, 0, 0, 0);

  const daysUntilMonday = ((1 - refNow.getDay() + 7) % 7) || 7;
  const nextMonday = new Date(refNow.getFullYear(), refNow.getMonth(), refNow.getDate() + daysUntilMonday, 9, 0, 0, 0);
  const in3Days = new Date(refNow.getFullYear(), refNow.getMonth(), refNow.getDate() + 3, 9, 0, 0, 0);

  return [
    { id: '+30m', label: '+30 min', localIso: formatLocalDateTimeIso(plus30) },
    {
      id: 'today-evening',
      label: eveningFinal.getHours() === 18 ? 'Hoje 18h' : 'Daqui 2h',
      localIso: formatLocalDateTimeIso(eveningFinal),
    },
    { id: 'tomorrow-9', label: 'Amanhã 09h', localIso: formatLocalDateTimeIso(tomorrowMorning) },
    { id: 'next-mon', label: 'Próx. segunda 09h', localIso: formatLocalDateTimeIso(nextMonday) },
    { id: 'in-3d', label: 'Em 3 dias', localIso: formatLocalDateTimeIso(in3Days) },
  ];
}

export function computeSnoozeTarget(
  preset: '15m' | '1h' | '3h' | 'tomorrow9' | Date,
  refNow = new Date()
): string {
  if (preset instanceof Date) {
    return formatLocalDateTimeIso(preset);
  }
  if (preset === '15m') {
    return formatLocalDateTimeIso(new Date(refNow.getTime() + 15 * 60 * 1000));
  }
  if (preset === '1h') {
    return formatLocalDateTimeIso(new Date(refNow.getTime() + 60 * 60 * 1000));
  }
  if (preset === '3h') {
    return formatLocalDateTimeIso(new Date(refNow.getTime() + 3 * 60 * 60 * 1000));
  }
  const d = new Date(refNow.getFullYear(), refNow.getMonth(), refNow.getDate() + 1, 9, 0, 0, 0);
  return formatLocalDateTimeIso(d);
}

export function skipToMondayIfWeekend(date: Date): Date {
  const d = new Date(date.getTime());
  if (d.getDay() === 6) d.setDate(d.getDate() + 2);
  else if (d.getDay() === 0) d.setDate(d.getDate() + 1);
  return d;
}

export function computeNextRecurrenceIso(
  currentIso: string,
  recurrence: ExtendedRecurrence,
  skipWeekends = false,
  refNow = new Date()
): string {
  const baseSource = recurrence === 'after_completion' ? refNow : new Date(currentIso);
  let next = Number.isNaN(baseSource.getTime()) ? new Date(refNow.getTime()) : new Date(baseSource.getTime());

  // Preserve original clock hour/minute when using after_completion
  const orig = new Date(currentIso);
  if (recurrence === 'after_completion' && !Number.isNaN(orig.getTime())) {
    next.setHours(orig.getHours(), orig.getMinutes(), 0, 0);
    next.setDate(next.getDate() + 1);
  } else if (recurrence === 'daily') {
    next.setDate(next.getDate() + 1);
  } else if (recurrence === 'weekdays') {
    next.setDate(next.getDate() + 1);
    next = skipToMondayIfWeekend(next);
  } else if (recurrence === 'weekly') {
    next.setDate(next.getDate() + 7);
  } else if (recurrence === 'monthly') {
    next.setMonth(next.getMonth() + 1);
  } else if (recurrence === 'annual') {
    next.setFullYear(next.getFullYear() + 1);
  }

  if (skipWeekends) {
    next = skipToMondayIfWeekend(next);
  }
  return formatLocalDateTimeIso(next);
}

export function computeNextDueDateStr(
  currentDue: string | null | undefined,
  recurrence: ExtendedRecurrence,
  skipWeekends = false
): string | null {
  if (!currentDue || !/^\d{4}-\d{2}-\d{2}$/.test(currentDue)) return null;
  const [y, m, d] = currentDue.split('-').map(Number);
  let next = new Date(y, m - 1, d, 9, 0, 0, 0);
  if (recurrence === 'daily' || recurrence === 'after_completion') next.setDate(next.getDate() + 1);
  else if (recurrence === 'weekdays') {
    next.setDate(next.getDate() + 1);
    next = skipToMondayIfWeekend(next);
  } else if (recurrence === 'weekly') next.setDate(next.getDate() + 7);
  else if (recurrence === 'monthly') next.setMonth(next.getMonth() + 1);
  else if (recurrence === 'annual') next.setFullYear(next.getFullYear() + 1);

  if (skipWeekends) next = skipToMondayIfWeekend(next);
  return formatLocalDateStr(next);
}

export function toFirestoreCompatRecurrence(ext: ExtendedRecurrence | null | undefined): NoteRecurrence | null {
  if (
    ext === 'daily' ||
    ext === 'weekdays' ||
    ext === 'weekly' ||
    ext === 'monthly' ||
    ext === 'annual' ||
    ext === 'after_completion'
  ) {
    return ext;
  }
  return null;
}

export function formatRecurrenceLabel(ext: ExtendedRecurrence | null | undefined): string {
  switch (ext) {
    case 'daily':
      return 'Diário';
    case 'weekdays':
      return 'Dias úteis';
    case 'weekly':
      return 'Semanal';
    case 'monthly':
      return 'Mensal';
    case 'annual':
      return 'Anual';
    case 'after_completion':
      return 'Após concluir';
    default:
      return 'Não repete';
  }
}

export function findConflictingReminders(
  candidateIso: string,
  notes: Note[],
  excludeNoteId?: string
): Note[] {
  const targetMs = new Date(candidateIso).getTime();
  if (Number.isNaN(targetMs)) return [];
  const windowMs = 30 * 60 * 1000;
  return notes.filter((n) => {
    if (n.isTrashed || n.isArchived || !n.reminderAt) return false;
    if (excludeNoteId && n.id === excludeNoteId) return false;
    const ms = new Date(n.reminderAt).getTime();
    return !Number.isNaN(ms) && Math.abs(ms - targetMs) <= windowMs;
  });
}

export function isWithinQuietHours(settings: ReminderSettings, now = new Date()): boolean {
  if (!settings.quietHoursEnabled) return false;
  const parseMins = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
  };
  const start = parseMins(settings.quietStart || '22:00');
  const end = parseMins(settings.quietEnd || '07:00');
  const cur = now.getHours() * 60 + now.getMinutes();
  if (start === end) return false;
  if (start < end) {
    return cur >= start && cur < end;
  }
  return cur >= start || cur < end;
}

export function playReminderChime(tone: 'chime' | 'bell' | 'soft' = 'chime'): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const seq =
      tone === 'bell'
        ? [880, 1318.5]
        : tone === 'soft'
        ? [523.25, 659.25]
        : [587.33, 880, 1174.66];

    seq.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tone === 'soft' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.13);
      gain.gain.setValueAtTime(0.001, now + idx * 0.13);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.13 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.13 + 0.52);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.13);
      osc.stop(now + idx * 0.13 + 0.55);
    });

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // Ignore audio context autoplay errors
  }
}

export function speakReminderAlert(title: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const utter = new SpeechSynthesisUtterance(`Lembrete NotaViva: ${title}`);
    utter.lang = 'pt-BR';
    utter.rate = 1.05;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore TTS failures
  }
}

export function buildNoteIcsContent(notes: Note[]): string {
  const formatIcsUtc = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');
  const escapeIcs = (s: string) =>
    s
      .replace(/\\/g, '\\\\')
      .replace(/\r?\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');

  const events: string[] = [];
  for (const n of notes) {
    if (!n.reminderAt && !n.dueDate) continue;
    let start: Date;
    if (n.reminderAt) {
      start = new Date(n.reminderAt);
    } else {
      const [y, m, d] = (n.dueDate || '').split('-').map(Number);
      start = new Date(y, (m || 1) - 1, d || 1, 9, 0, 0, 0);
    }
    if (Number.isNaN(start.getTime())) continue;
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const title = escapeIcs(n.title.trim() || 'Lembrete NotaViva');
    const desc = escapeIcs((n.contentText || '').slice(0, 600));
    events.push(
      [
        'BEGIN:VEVENT',
        `UID:${n.id}@notaviva`,
        `DTSTAMP:${formatIcsUtc(new Date())}`,
        `DTSTART:${formatIcsUtc(start)}`,
        `DTEND:${formatIcsUtc(end)}`,
        `SUMMARY:${title}`,
        `DESCRIPTION:${desc}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT10M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${title}`,
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NotaViva//Super Lembretes//PT-BR',
    'CALSCALE:GREGORIAN',
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export function downloadIcsForNotes(notes: Note[], filename = 'lembretes-notaviva.ics'): void {
  const ics = buildNoteIcsContent(notes);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function formatMorningDigest(notes: Note[], notebookMap: Map<string, string>, now = new Date()): string {
  const active = notes.filter((n) => !n.isTrashed && !n.isArchived && (n.reminderAt || n.dueDate));
  const todayStr = formatLocalDateStr(now);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowStr = formatLocalDateStr(tomorrow);

  const overdue: Note[] = [];
  const today: Note[] = [];
  const tom: Note[] = [];

  for (const n of active) {
    const key = n.reminderAt ? n.reminderAt.slice(0, 10) : n.dueDate || '';
    if (!key) continue;
    if (key < todayStr || (n.reminderAt && new Date(n.reminderAt).getTime() < now.getTime() && key === todayStr)) {
      overdue.push(n);
    } else if (key === todayStr) {
      today.push(n);
    } else if (key === tomorrowStr) {
      tom.push(n);
    }
  }

  const fmtLine = (n: Note) => {
    const nb = notebookMap.get(n.notebookId) || 'Caderno';
    const time = n.reminderAt
      ? new Date(n.reminderAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
      : n.dueDate || '';
    return `• ${n.title.trim() || 'Nota sem título'} [${nb}] — ${time}`;
  };

  return [
    `Resumo Matinal NotaViva (${now.toLocaleDateString('pt-BR')})`,
    '',
    `⚠️ Atrasados (${overdue.length}):`,
    ...(overdue.length ? overdue.map(fmtLine) : ['Nenhum atrasado!']),
    '',
    `🔔 Para Hoje (${today.length}):`,
    ...(today.length ? today.map(fmtLine) : ['Nenhum lembrete restante para hoje.']),
    '',
    `📅 Amanhã (${tom.length}):`,
    ...(tom.length ? tom.map(fmtLine) : ['Agenda livre amanhã.']),
  ].join('\n');
}

export function formatCountdownShort(targetIso: string, nowMs = Date.now()): string {
  const ts = new Date(targetIso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffMs = ts - nowMs;
  if (diffMs <= 0) {
    const lateMins = Math.max(1, Math.round(Math.abs(diffMs) / 60_000));
    if (lateMins < 60) return `há ${lateMins}min`;
    const lateHrs = Math.round(lateMins / 60);
    if (lateHrs < 24) return `há ${lateHrs}h`;
    return `há ${Math.round(lateHrs / 24)}d`;
  }
  const mins = Math.max(1, Math.round(diffMs / 60_000));
  if (mins < 60) return `em ${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `em ${hrs}h`;
  return `em ${Math.round(hrs / 24)}d`;
}
