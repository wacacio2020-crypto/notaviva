import {
  AlertTriangle,
  AlarmClock,
  Bell,
  BellRing,
  Calendar,
  CalendarPlus,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Flame,
  History,
  Kanban,
  Mail,
  Plus,
  Repeat,
  Search,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import type { Notebook, Note } from '../types';
import {
  clearCompletedRemindersHistory,
  computeSnoozeTarget,
  downloadIcsForNotes,
  formatCountdownShort,
  formatLocalDateStr,
  formatLocalDateTimeIso,
  formatMorningDigest,
  formatRecurrenceLabel,
  findConflictingReminders,
  getNoteReminderMeta,
  getQuickReminderPresets,
  parseNaturalReminderPtBr,
  playReminderChime,
  type ChecklistReminderItem,
  type CompletedReminderEntry,
  type ExtendedRecurrence,
  type ReminderMeta,
  type ReminderSettings,
} from '../utils/reminders';
import {
  dispatchReminderNotification,
  requestReminderNotificationPermission,
} from '../utils/notifications';

export interface CompleteReminderOptions {
  noteId: string;
  withLog?: boolean;
  createFollowUpMinutes?: number | null;
}

interface RemindersHubModalProps {
  isOpen: boolean;
  notes: Note[];
  notebooks: Notebook[];
  metaMap: Record<string, ReminderMeta>;
  settings: ReminderSettings;
  checklistReminders: ChecklistReminderItem[];
  completedHistory: CompletedReminderEntry[];
  presenterPrivacy: boolean;
  onClose: () => void;
  onSelectNote: (noteId: string) => void;
  onCompleteNoteReminder: (opts: CompleteReminderOptions) => void;
  onSnoozeNoteReminder: (noteId: string, nextIso: string) => void;
  onScheduleNoteReminder: (noteId: string, reminderAt: string | null, patch?: Partial<ReminderMeta>) => void;
  onClearOverdueOlderThanDays: (days: number) => void;
  onToggleChecklistReminderDone: (id: string) => void;
  onRemoveChecklistReminder: (id: string) => void;
  onAddChecklistReminder: (item: Omit<ChecklistReminderItem, 'id'>) => void;
  onUpdateSettings: (next: ReminderSettings) => void;
  onRefreshHistory: () => void;
}

type HubTab = 'agenda' | 'weekly' | 'checklist' | 'digest' | 'history' | 'settings';

function buildGoogleCalendarUrl(note: Note, maskTitle: boolean): string {
  const title = maskTitle ? 'Compromisso Privado · NotaViva' : note.title.trim() || 'Lembrete NotaViva';
  let start: Date;
  if (note.reminderAt) {
    start = new Date(note.reminderAt);
  } else if (note.dueDate) {
    const [y, m, d] = note.dueDate.split('-').map(Number);
    start = new Date(y, (m || 1) - 1, d || 1, 9, 0, 0, 0);
  } else {
    start = new Date(Date.now() + 3600_000);
  }
  if (Number.isNaN(start.getTime())) start = new Date();
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const fmt = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');
  const details = maskTitle ? '' : (note.contentText || '').slice(0, 400);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${fmt(start)}/${fmt(end)}`,
    details,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function getDisplayTitle(note: Note, notebookMap: Map<string, Notebook>, presenterPrivacy: boolean): string {
  const nb = notebookMap.get(note.notebookId);
  const isSecret = presenterPrivacy || Boolean(nb?.isPrivate) || Boolean(note.isLocked);
  if (presenterPrivacy && isSecret) {
    return '🔒 Lembrete em caderno privado';
  }
  return note.title.trim() || 'Nota sem título';
}

export const RemindersHubModal: React.FC<RemindersHubModalProps> = ({
  isOpen,
  notes,
  notebooks,
  metaMap,
  settings,
  checklistReminders,
  completedHistory,
  presenterPrivacy,
  onClose,
  onSelectNote,
  onCompleteNoteReminder,
  onSnoozeNoteReminder,
  onScheduleNoteReminder,
  onClearOverdueOlderThanDays,
  onToggleChecklistReminderDone,
  onRemoveChecklistReminder,
  onAddChecklistReminder,
  onUpdateSettings,
  onRefreshHistory,
}) => {
  const [tab, setTab] = useState<HubTab>('agenda');
  const [search, setSearch] = useState('');
  const [notebookFilter, setNotebookFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [quickInput, setQuickInput] = useState('');
  const [quickTargetNoteId, setQuickTargetNoteId] = useState<string>('');
  const [snoozePickerNoteId, setSnoozePickerNoteId] = useState<string | null>(null);
  const [customSnoozeValue, setCustomSnoozeValue] = useState('');
  const [digestCopied, setDigestCopied] = useState(false);
  const [testNotice, setTestNotice] = useState<string | null>(null);
  const [dragNoteId, setDragNoteId] = useState<string | null>(null);

  useEscapeKey(isOpen, onClose);

  // Quick checklist reminder creator state
  const [newTaskText, setNewTaskText] = useState('');
  const [newTaskNoteId, setNewTaskNoteId] = useState('');
  const [newTaskWhen, setNewTaskWhen] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    return formatLocalDateTimeIso(d);
  });

  const notebookMap = useMemo(() => {
    const m = new Map<string, Notebook>();
    notebooks.forEach((nb) => m.set(nb.id, nb));
    return m;
  }, [notebooks]);

  const notebookNameMap = useMemo(() => {
    const m = new Map<string, string>();
    notebooks.forEach((nb) => m.set(nb.id, nb.name));
    return m;
  }, [notebooks]);

  const activeNotes = useMemo(
    () => notes.filter((n) => !n.isTrashed && !n.isArchived),
    [notes]
  );

  const reminderNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeNotes
      .filter((n) => Boolean(n.reminderAt || n.dueDate))
      .filter((n) => (notebookFilter === 'all' ? true : n.notebookId === notebookFilter))
      .filter((n) => (tagFilter === 'all' ? true : n.tags.includes(tagFilter)))
      .filter((n) => {
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) ||
          n.contentText.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const ta = a.reminderAt ? new Date(a.reminderAt).getTime() : new Date(a.dueDate + 'T23:59').getTime();
        const tb = b.reminderAt ? new Date(b.reminderAt).getTime() : new Date(b.dueDate + 'T23:59').getTime();
        return ta - tb;
      });
  }, [activeNotes, search, notebookFilter, tagFilter]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    notes.forEach((n) => {
      if (!n.isTrashed && (n.reminderAt || n.dueDate)) {
        n.tags.forEach((t) => set.add(t));
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [notes]);

  const grouped = useMemo(() => {
    const now = new Date();
    const nowMs = now.getTime();
    const todayStr = formatLocalDateStr(now);
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const tomorrowStr = formatLocalDateStr(tomorrow);
    const plus7 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
    const plus7Str = formatLocalDateStr(plus7);

    const overdue: Note[] = [];
    const today: Note[] = [];
    const tom: Note[] = [];
    const next7: Note[] = [];
    const future: Note[] = [];

    for (const n of reminderNotes) {
      const dateStr = n.reminderAt ? n.reminderAt.slice(0, 10) : n.dueDate || '';
      const ts = n.reminderAt ? new Date(n.reminderAt).getTime() : NaN;
      if (dateStr < todayStr || (!Number.isNaN(ts) && ts <= nowMs && dateStr === todayStr)) {
        overdue.push(n);
      } else if (dateStr === todayStr) {
        today.push(n);
      } else if (dateStr === tomorrowStr) {
        tom.push(n);
      } else if (dateStr <= plus7Str) {
        next7.push(n);
      } else {
        future.push(n);
      }
    }

    return { overdue, today, tom, next7, future };
  }, [reminderNotes]);

  const weeklyDays = useMemo(() => {
    const base = new Date();
    const day = base.getDay(); // 0 Sun..6 Sat
    const mondayOffset = day === 0 ? -6 : 1 - day;
    const monday = new Date(base.getFullYear(), base.getMonth(), base.getDate() + mondayOffset);
    const cols: Array<{ dateStr: string; label: string; shortDay: string; isToday: boolean }> = [];
    const todayStr = formatLocalDateStr(base);
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const ds = formatLocalDateStr(d);
      cols.push({
        dateStr: ds,
        shortDay: d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''),
        label: d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
        isToday: ds === todayStr,
      });
    }
    return cols;
  }, []);

  const digestText = useMemo(
    () => formatMorningDigest(notes, notebookNameMap),
    [notes, notebookNameMap]
  );

  if (!isOpen) return null;

  const parsedQuick = quickInput.trim() ? parseNaturalReminderPtBr(quickInput) : null;

  function applyQuickBarSchedule() {
    if (!parsedQuick) return;
    const targetId = quickTargetNoteId || activeNotes[0]?.id;
    if (!targetId) return;
    onScheduleNoteReminder(targetId, parsedQuick.localIso);
    setQuickInput('');
  }

  function renderNoteCard(note: Note, accentTone: 'overdue' | 'today' | 'tomorrow' | 'week' | 'future') {
    const meta = metaMap[note.id] || getNoteReminderMeta(note.id, note.recurrence);
    const nb = notebookMap.get(note.notebookId);
    const displayTitle = getDisplayTitle(note, notebookMap, presenterPrivacy);
    const snoozeCount = meta.snoozeCount || 0;
    const isProcrastinated = snoozeCount >= 3;
    const recurrence = meta.recurrence || note.recurrence || null;
    const dateLabel = note.reminderAt
      ? new Date(note.reminderAt).toLocaleString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : note.dueDate
        ? new Date(note.dueDate + 'T09:00').toLocaleDateString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
          })
        : '';

    const countdown = note.reminderAt ? formatCountdownShort(note.reminderAt) : '';

    return (
      <div
        key={note.id}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3.5 flex flex-col gap-2.5 transition-colors hover:border-emerald-500/50"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onSelectNote(note.id);
              onClose();
            }}
            className="text-left min-w-0 flex-1 group"
          >
            <div className="flex items-center gap-1.5">
              {meta.isCritical && (
                <ShieldAlert className="w-3.5 h-3.5 text-rose-500 shrink-0" aria-label="Lembrete crítico" />
              )}
              <span className="text-sm font-semibold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 truncate">
                {displayTitle}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {nb && (
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: nb.color }} />
                  <span className="truncate max-w-[140px]">{nb.name}</span>
                </span>
              )}
              <span
                className={`font-mono tabular-nums font-medium ${
                  accentTone === 'overdue'
                    ? 'text-rose-600 dark:text-rose-400'
                    : accentTone === 'today'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {dateLabel}
                {countdown ? ` (${countdown})` : ''}
              </span>
              {recurrence && (
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                  <Repeat className="w-3 h-3" />
                  <span>{formatRecurrenceLabel(recurrence)}</span>
                </span>
              )}
              {isProcrastinated && (
                <span
                  title="Nota adiada 3 ou mais vezes — considere dividir em etapas menores."
                  className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-semibold tabular-nums"
                >
                  <Flame className="w-3 h-3" />
                  <span>Adiado {snoozeCount}x</span>
                </span>
              )}
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onCompleteNoteReminder({ noteId: note.id, withLog: meta.logOnComplete })}
              title="Concluir lembrete (avança automaticamente se for recorrente)"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Concluir</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onCompleteNoteReminder({ noteId: note.id, withLog: true })
              }
              title="Concluir e registrar data/hora da conclusão dentro do corpo da nota"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-slate-700 dark:text-slate-200 text-xs whitespace-nowrap"
            >
              <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>+ Registro</span>
            </button>

            <button
              type="button"
              onClick={() => setSnoozePickerNoteId((prev) => (prev === note.id ? null : note.id))}
              title="Adiar / Soneca"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-amber-500 text-slate-700 dark:text-slate-200 text-xs font-medium whitespace-nowrap"
            >
              <AlarmClock className="w-3.5 h-3.5 text-amber-500" />
              <span>Soneca</span>
            </button>

            <a
              href={buildGoogleCalendarUrl(note, presenterPrivacy)}
              target="_blank"
              rel="noopener noreferrer"
              title="Enviar para Google Agenda"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-slate-600 dark:text-slate-300"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>

            <button
              type="button"
              onClick={() =>
                downloadIcsForNotes(
                  [note],
                  `${(note.title || 'lembrete').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`
                )
              }
              title="Exportar arquivo de calendário (.ics)"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-slate-600 dark:text-slate-300"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {snoozePickerNoteId === note.id && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
              Adiar para:
            </span>
            {(
              [
                ['15m', '+15 min'],
                ['1h', '+1 hora'],
                ['3h', '+3 horas'],
                ['tomorrow9', 'Amanhã 09h'],
              ] as const
            ).map(([preset, lbl]) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  onSnoozeNoteReminder(note.id, computeSnoozeTarget(preset));
                  setSnoozePickerNoteId(null);
                }}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-emerald-500 text-[11px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                {lbl}
              </button>
            ))}
            <div className="flex items-center gap-1 ml-auto">
              <input
                type="datetime-local"
                value={customSnoozeValue}
                onChange={(e) => setCustomSnoozeValue(e.target.value)}
                className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] text-slate-800 dark:text-slate-100"
              />
              {customSnoozeValue && (
                <button
                  type="button"
                  onClick={() => {
                    onSnoozeNoteReminder(note.id, customSnoozeValue);
                    setCustomSnoozeValue('');
                    setSnoozePickerNoteId(null);
                  }}
                  className="px-2 py-1 rounded-md bg-emerald-600 text-white text-[11px] font-semibold"
                >
                  OK
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-2 sm:p-5 bg-slate-950/75 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Central de Lembretes"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl h-[90vh] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600/12 text-emerald-600 flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Central de Super Lembretes
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {grouped.overdue.length} atrasado(s) · {grouped.today.length} para hoje ·{' '}
                {reminderNotes.length} ativo(s)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {reminderNotes.length > 0 && (
              <button
                type="button"
                onClick={() => downloadIcsForNotes(reminderNotes)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" />
                <span>Exportar agenda (.ics)</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar Central de Lembretes"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-4 sm:px-6 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/45 overflow-x-auto shrink-0">
          {(
            [
              { id: 'agenda', label: 'Agenda', icon: Bell },
              { id: 'weekly', label: 'Quadro Semanal', icon: Kanban },
              { id: 'checklist', label: `Checklist (${checklistReminders.filter((c) => !c.done).length})`, icon: CheckCheck },
              { id: 'digest', label: 'Resumo Matinal', icon: Sparkles },
              { id: 'history', label: `Histórico (${completedHistory.length})`, icon: History },
              { id: 'settings', label: 'Som & Regras', icon: Settings2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                tab === id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* NLP Quick Scheduler Strip */}
        {(tab === 'agenda' || tab === 'weekly') && (
          <div className="px-4 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={quickTargetNoteId || activeNotes[0]?.id || ''}
              onChange={(e) => setQuickTargetNoteId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 max-w-[200px]"
            >
              {activeNotes.slice(0, 60).map((n) => (
                <option key={n.id} value={n.id}>
                  {(n.title.trim() || 'Sem título').slice(0, 40)}
                </option>
              ))}
            </select>
            <div className="flex-1 min-w-[200px] flex items-center gap-1.5">
              <input
                type="text"
                value={quickInput}
                onChange={(e) => setQuickInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && parsedQuick) applyQuickBarSchedule();
                }}
                placeholder='Agendar rápido: "amanhã 14h", "em 45 min", "sexta 10:30", "25/05 09h"'
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                disabled={!parsedQuick || activeNotes.length === 0}
                onClick={applyQuickBarSchedule}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{parsedQuick ? parsedQuick.label : 'Agendar'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-slate-50/70 dark:bg-slate-900/35">
          {tab === 'agenda' && (
            <div className="space-y-5 max-w-4xl mx-auto">
              {/* Filters + Batch overdue cleaner */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filtrar lembretes..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100"
                  />
                </div>
                <select
                  value={notebookFilter}
                  onChange={(e) => setNotebookFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100"
                >
                  <option value="all">Todos os cadernos</option>
                  {notebooks.map((nb) => (
                    <option key={nb.id} value={nb.id}>
                      {nb.name}
                    </option>
                  ))}
                </select>
                {allTags.length > 0 && (
                  <select
                    value={tagFilter}
                    onChange={(e) => setTagFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100"
                  >
                    <option value="all">Todas as tags</option>
                    {allTags.map((t) => (
                      <option key={t} value={t}>
                        #{t}
                      </option>
                    ))}
                  </select>
                )}
                {grouped.overdue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onClearOverdueOlderThanDays(15)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-medium whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Limpar atrasados (+15d)</span>
                  </button>
                )}
              </div>

              {reminderNotes.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <Bell className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Nenhum lembrete agendado neste filtro
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Use a barra acima (ex: &quot;amanhã 14h&quot;) ou abra o sino em qualquer nota.
                  </p>
                </div>
              ) : (
                <>
                  {(
                    [
                      { key: 'overdue', title: 'Atrasados', list: grouped.overdue, tone: 'overdue' },
                      { key: 'today', title: 'Hoje', list: grouped.today, tone: 'today' },
                      { key: 'tom', title: 'Amanhã', list: grouped.tom, tone: 'tomorrow' },
                      { key: 'next7', title: 'Próximos 7 dias', list: grouped.next7, tone: 'week' },
                      { key: 'future', title: 'Futuros', list: grouped.future, tone: 'future' },
                    ] as const
                  )
                    .filter((grp) => grp.list.length > 0)
                    .map((grp) => (
                      <section key={grp.key} className="space-y-2">
                        <div className="flex items-center justify-between">
                          <h3
                            className={`text-xs font-bold uppercase tracking-wider ${
                              grp.tone === 'overdue'
                                ? 'text-rose-600 dark:text-rose-400'
                                : grp.tone === 'today'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {grp.title} ({grp.list.length})
                          </h3>
                        </div>
                        <div className="space-y-2">
                          {grp.list.map((n) => renderNoteCard(n, grp.tone))}
                        </div>
                      </section>
                    ))}
                </>
              )}
            </div>
          )}

          {tab === 'weekly' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Arraste qualquer cartão entre os dias da semana para reagendar o lembrete automaticamente mantendo o horário.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-7 gap-2.5">
                {weeklyDays.map((col) => {
                  const dayNotes = reminderNotes.filter((n) => {
                    const key = n.reminderAt ? n.reminderAt.slice(0, 10) : n.dueDate || '';
                    return key === col.dateStr;
                  });
                  return (
                    <div
                      key={col.dateStr}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const droppedId = e.dataTransfer.getData('text/plain') || dragNoteId;
                        if (!droppedId) return;
                        const existing = notes.find((n) => n.id === droppedId);
                        const timePart =
                          existing?.reminderAt && existing.reminderAt.includes('T')
                            ? existing.reminderAt.slice(11, 16)
                            : '09:00';
                        onScheduleNoteReminder(droppedId, `${col.dateStr}T${timePart}`);
                        setDragNoteId(null);
                      }}
                      className={`min-h-[300px] rounded-xl border p-2.5 flex flex-col gap-2 transition-colors ${
                        col.isToday
                          ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950'
                      }`}
                    >
                      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-1.5">
                        <span className="text-xs font-bold uppercase text-slate-800 dark:text-slate-100">
                          {col.shortDay}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {col.label}
                        </span>
                      </div>

                      <div className="space-y-1.5 flex-1">
                        {dayNotes.map((n) => {
                          const timeStr = n.reminderAt?.slice(11, 16) || '09:00';
                          return (
                            <div
                              key={n.id}
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.setData('text/plain', n.id);
                                setDragNoteId(n.id);
                              }}
                              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-2 cursor-grab active:cursor-grabbing hover:border-emerald-500 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                                <span>{timeStr}</span>
                                <button
                                  type="button"
                                  onClick={() => onCompleteNoteReminder({ noteId: n.id })}
                                  title="Concluir"
                                  className="hover:text-emerald-500"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectNote(n.id);
                                  onClose();
                                }}
                                className="text-left text-xs font-medium text-slate-800 dark:text-slate-100 line-clamp-2 hover:text-emerald-600"
                              >
                                {getDisplayTitle(n, notebookMap, presenterPrivacy)}
                              </button>
                            </div>
                          );
                        })}
                        {dayNotes.length === 0 && (
                          <div className="h-20 flex items-center justify-center text-[11px] text-slate-400 dark:text-slate-600 text-center">
                            Solte aqui
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'checklist' && (
            <div className="max-w-3xl mx-auto space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Novo lembrete por item de checklist
                </h3>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newTaskText}
                    onChange={(e) => setNewTaskText(e.target.value)}
                    placeholder="Ex: Enviar comprovante para contabilidade"
                    className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <select
                    value={newTaskNoteId || activeNotes[0]?.id || ''}
                    onChange={(e) => setNewTaskNoteId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 max-w-[180px]"
                  >
                    {activeNotes.slice(0, 50).map((n) => (
                      <option key={n.id} value={n.id}>
                        {(n.title.trim() || 'Sem título').slice(0, 32)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="datetime-local"
                    value={newTaskWhen}
                    onChange={(e) => setNewTaskWhen(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={!newTaskText.trim() || !newTaskWhen}
                    onClick={() => {
                      const targetId = newTaskNoteId || activeNotes[0]?.id || '';
                      const targetNote = activeNotes.find((n) => n.id === targetId);
                      onAddChecklistReminder({
                        noteId: targetId,
                        noteTitle: targetNote?.title || 'Nota',
                        taskText: newTaskText.trim(),
                        reminderAt: newTaskWhen,
                        done: false,
                      });
                      setNewTaskText('');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {checklistReminders.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    Nenhum item individual de checklist agendado ainda.
                  </p>
                ) : (
                  checklistReminders.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-3"
                    >
                      <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(item.done)}
                          onChange={() => onToggleChecklistReminderDone(item.id)}
                          className="rounded border-slate-300 text-emerald-600"
                        />
                        <div className="min-w-0">
                          <div
                            className={`text-xs font-medium truncate ${
                              item.done
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {item.taskText}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {item.noteTitle} ·{' '}
                            {new Date(item.reminderAt).toLocaleString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                      </label>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.noteId && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectNote(item.noteId);
                              onClose();
                            }}
                            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300"
                          >
                            Abrir nota
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveChecklistReminder(item.id)}
                          aria-label="Remover item"
                          className="p-1.5 rounded text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'digest' && (
            <div className="max-w-3xl mx-auto space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Resumo Matinal Consolidado
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Copie ou envie por e-mail todos os compromissos atrasados, de hoje e amanhã em texto limpo.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(digestText);
                        setDigestCopied(true);
                        setTimeout(() => setDigestCopied(false), 2000);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{digestCopied ? 'Copiado!' : 'Copiar resumo'}</span>
                    </button>
                    <a
                      href={`mailto:?subject=${encodeURIComponent(
                        'Resumo Matinal de Lembretes · NotaViva'
                      )}&body=${encodeURIComponent(digestText)}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Abrir no e-mail</span>
                    </a>
                  </div>
                </div>
                <pre className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs whitespace-pre-wrap font-sans leading-relaxed text-slate-800 dark:text-slate-200">
                  {digestText}
                </pre>
              </div>
            </div>
          )}

          {tab === 'history' && (
            <div className="max-w-3xl mx-auto space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Histórico de lembretes concluídos
                </h3>
                {completedHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearCompletedRemindersHistory();
                      onRefreshHistory();
                    }}
                    className="text-xs text-rose-600 dark:text-rose-400 hover:underline"
                  >
                    Limpar histórico
                  </button>
                )}
              </div>
              {completedHistory.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  Nenhum lembrete concluído registrado ainda.
                </p>
              ) : (
                <div className="space-y-2">
                  {completedHistory.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {item.noteTitle}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          Concluído em{' '}
                          {new Date(item.completedAt).toLocaleString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {item.snoozeCount > 0 ? ` · Adiado ${item.snoozeCount}x antes de concluir` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectNote(item.noteId);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap"
                      >
                        Abrir nota
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'settings' && (
            <div className="max-w-2xl mx-auto space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Alertas, Som & Horário Silencioso
                  </h3>
                  <button
                    type="button"
                    onClick={async () => {
                      playReminderChime(settings.soundTone);
                      const perm = await requestReminderNotificationPermission();
                      if (perm === 'granted') {
                        await dispatchReminderNotification({
                          id: 'test-reminder',
                          title: 'Teste NotaViva · Som e notificações funcionando!',
                          reminderAt: new Date().toISOString(),
                        });
                        setTestNotice('Som reproduzido e notificação enviada.');
                      } else {
                        setTestNotice(
                          'Som reproduzido! Permita notificações nas configurações do navegador para pop-ups do sistema.'
                        );
                      }
                      setTimeout(() => setTestNotice(null), 4000);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Testar som e notificação</span>
                  </button>
                </div>

                {testNotice && (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 rounded-lg">
                    {testNotice}
                  </p>
                )}

                <label className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-700 dark:text-slate-200 font-medium">
                    Tocar som sintetizado offline ao disparar lembrete
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.soundEnabled}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, soundEnabled: e.target.checked })
                    }
                  />
                </label>

                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-700 dark:text-slate-200 font-medium">
                    Timbre do alarme
                  </span>
                  <select
                    value={settings.soundTone}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        soundTone: e.target.value as ReminderSettings['soundTone'],
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                  >
                    <option value="chime">Harmônico (Padrão)</option>
                    <option value="bell">Sino Cristalino</option>
                    <option value="soft">Suave</option>
                  </select>
                </div>

                <label className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-700 dark:text-slate-200 font-medium">
                    Ler título do lembrete em voz alta (TTS)
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.speakAlert}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, speakAlert: e.target.checked })
                    }
                  />
                </label>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <label className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-slate-700 dark:text-slate-200 font-medium">
                      Ativar Horário Silencioso (Não Perturbe alertas não críticos)
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.quietHoursEnabled}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, quietHoursEnabled: e.target.checked })
                      }
                    />
                  </label>
                  {settings.quietHoursEnabled && (
                    <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <span>Das</span>
                      <input
                        type="time"
                        value={settings.quietStart}
                        onChange={(e) =>
                          onUpdateSettings({ ...settings, quietStart: e.target.value })
                        }
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <span>às</span>
                      <input
                        type="time"
                        value={settings.quietEnd}
                        onChange={(e) =>
                          onUpdateSettings({ ...settings, quietEnd: e.target.value })
                        }
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                  )}
                </div>

                <label className="flex items-center justify-between gap-3 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-slate-700 dark:text-slate-200 font-medium">
                    Pausar notificações não críticas durante ciclo Pomodoro ativo
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.pauseNonCriticalDuringPomodoro}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        pauseNonCriticalDuringPomodoro: e.target.checked,
                      })
                    }
                  />
                </label>

                <label className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-700 dark:text-slate-200 font-medium">
                    Remover lembrete automaticamente ao arquivar uma nota
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.clearOnArchive}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, clearOnArchive: e.target.checked })
                    }
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface CriticalReminderModalProps {
  note: Note | null;
  notebookName?: string;
  presenterPrivacy: boolean;
  onComplete: (withLog: boolean) => void;
  onSnooze: (iso: string) => void;
  onOpenNote: () => void;
  onDismiss: () => void;
}

export const CriticalReminderModal: React.FC<CriticalReminderModalProps> = ({
  note,
  notebookName,
  presenterPrivacy,
  onComplete,
  onSnooze,
  onOpenNote,
  onDismiss,
}) => {
  useEscapeKey(Boolean(note), onDismiss);

  if (!note) return null;
  const title = presenterPrivacy ? '🔒 Lembrete Crítico Privado' : note.title.trim() || 'Lembrete Crítico';
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
      <div
        role="alertdialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl border-2 border-rose-500 bg-white dark:bg-slate-950 p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400">
            <ShieldAlert className="w-6 h-6 shrink-0" />
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Lembrete Crítico Disparado
              </h3>
              {notebookName && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{notebookName}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Minimizar aviso crítico"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">{title}</p>
          {note.reminderAt && (
            <p className="text-xs font-mono tabular-nums text-rose-700 dark:text-rose-300 mt-1">
              {new Date(note.reminderAt).toLocaleString('pt-BR')}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onComplete(false)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            <Check className="w-4 h-4" />
            <span>Concluir</span>
          </button>
          <button
            type="button"
            onClick={() => onComplete(true)}
            className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold whitespace-nowrap"
          >
            <CheckCheck className="w-4 h-4" />
            <span>+ Registrar na nota</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">Soneca:</span>
          <button
            type="button"
            onClick={() => onSnooze(computeSnoozeTarget('15m'))}
            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            +15 min
          </button>
          <button
            type="button"
            onClick={() => onSnooze(computeSnoozeTarget('1h'))}
            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            +1 hora
          </button>
          <button
            type="button"
            onClick={() => onSnooze(computeSnoozeTarget('tomorrow9'))}
            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            Amanhã 09h
          </button>
          <button
            type="button"
            onClick={onOpenNote}
            className="ml-auto text-xs font-semibold text-emerald-600 hover:underline"
          >
            Abrir nota →
          </button>
        </div>
      </div>
    </div>
  );
};

interface HeaderRemindersPopoverProps {
  isOpen: boolean;
  dueNotes: Note[];
  upcomingNotes: Note[];
  presenterPrivacy: boolean;
  onClose: () => void;
  onOpenHub: () => void;
  onSelectNote: (noteId: string) => void;
  onComplete: (noteId: string) => void;
  onSnooze: (noteId: string, nextIso: string) => void;
}

export const HeaderRemindersPopover: React.FC<HeaderRemindersPopoverProps> = ({
  isOpen,
  dueNotes,
  upcomingNotes,
  presenterPrivacy,
  onClose,
  onOpenHub,
  onSelectNote,
  onComplete,
  onSnooze,
}) => {
  if (!isOpen) return null;
  const combined = [...dueNotes, ...upcomingNotes].slice(0, 6);

  return (
    <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-xl z-[70] p-3 space-y-2.5">
      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
        <span className="text-xs font-bold text-slate-900 dark:text-white">
          Próximos Lembretes ({dueNotes.length} vencido(s))
        </span>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenHub();
          }}
          className="text-[11px] font-semibold text-emerald-600 hover:underline"
        >
          Abrir Central →
        </button>
      </div>

      {combined.length === 0 ? (
        <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
          Nenhum lembrete próximo agendado.
        </p>
      ) : (
        <div className="space-y-1.5 max-h-72 overflow-y-auto">
          {combined.map((n) => {
            const isOverdue = dueNotes.some((d) => d.id === n.id);
            const title = presenterPrivacy && n.isLocked ? '🔒 Lembrete privado' : n.title || 'Sem título';
            const countdown = n.reminderAt ? formatCountdownShort(n.reminderAt) : '';
            return (
              <div
                key={n.id}
                className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900"
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectNote(n.id);
                    onClose();
                  }}
                  className="text-left min-w-0 flex-1"
                >
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {title}
                  </div>
                  <div
                    className={`text-[11px] font-mono tabular-nums ${
                      isOverdue
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {n.reminderAt
                      ? `${new Date(n.reminderAt).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })} (${countdown})`
                      : n.dueDate}
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSnooze(n.id, computeSnoozeTarget('1h'))}
                    title="Adiar +1 hora"
                    className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-medium text-slate-600 dark:text-slate-300"
                  >
                    +1h
                  </button>
                  <button
                    type="button"
                    onClick={() => onComplete(n.id)}
                    title="Concluir"
                    className="p-1 rounded bg-emerald-600 text-white"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface ReminderQuickPopoverProps {
  noteId: string;
  reminderAt?: string | null;
  meta: ReminderMeta;
  allNotes: Note[];
  onApply: (reminderAt: string | null, nextMeta: Partial<ReminderMeta>) => void;
  onClose: () => void;
}

export const ReminderQuickPopover: React.FC<ReminderQuickPopoverProps> = ({
  noteId,
  reminderAt,
  meta,
  allNotes,
  onApply,
  onClose,
}) => {
  const [dateTimeValue, setDateTimeValue] = useState(reminderAt || '');
  const [nlpInput, setNlpInput] = useState('');
  const [recurrence, setRecurrence] = useState<ExtendedRecurrence | ''>(meta.recurrence || '');
  const [skipWeekends, setSkipWeekends] = useState(Boolean(meta.skipWeekends));
  const [preAlertMinutes, setPreAlertMinutes] = useState<0 | 10 | 30 | 1440>(meta.preAlertMinutes || 0);
  const [isCritical, setIsCritical] = useState(Boolean(meta.isCritical));
  const [logOnComplete, setLogOnComplete] = useState(Boolean(meta.logOnComplete));
  const [followUpMinutes, setFollowUpMinutes] = useState<string>(
    meta.followUpMinutes ? String(meta.followUpMinutes) : ''
  );

  const presets = useMemo(() => getQuickReminderPresets(), []);
  const parsedNlp = nlpInput.trim() ? parseNaturalReminderPtBr(nlpInput) : null;
  const conflicts = useMemo(
    () => (dateTimeValue ? findConflictingReminders(dateTimeValue, allNotes, noteId) : []),
    [dateTimeValue, allNotes, noteId]
  );

  function save(targetIso: string | null) {
    const fMin = followUpMinutes ? Number(followUpMinutes) : null;
    onApply(targetIso, {
      recurrence: recurrence ? (recurrence as ExtendedRecurrence) : null,
      skipWeekends,
      preAlertMinutes,
      isCritical,
      logOnComplete,
      followUpMinutes: fMin && fMin > 0 ? fMin : null,
    });
    onClose();
  }

  return (
    <div
      className="w-80 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-2xl p-3.5 space-y-3 z-[80]"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-emerald-600" />
          <span>Super Lembrete</span>
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar"
          className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quick Presets */}
      <div className="flex flex-wrap gap-1">
        {presets.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setDateTimeValue(p.localIso)}
            className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-emerald-500 text-[11px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* NLP Input */}
      <div className="space-y-1">
        <div className="flex items-center gap-1">
          <input
            type="text"
            value={nlpInput}
            onChange={(e) => {
              const val = e.target.value;
              setNlpInput(val);
              const parsed = parseNaturalReminderPtBr(val);
              if (parsed) setDateTimeValue(parsed.localIso);
            }}
            placeholder='Texto natural: "amanhã 14h", "em 45m"...'
            className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
          />
        </div>
        {parsedNlp && (
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
            Interpretado: {parsedNlp.label}
          </p>
        )}
      </div>

      {/* Exact Datetime */}
      <div className="space-y-1">
        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Data e hora exata
        </label>
        <input
          type="datetime-local"
          value={dateTimeValue}
          onChange={(e) => setDateTimeValue(e.target.value)}
          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
        />
      </div>

      {conflicts.length > 0 && (
        <div className="flex items-start gap-1.5 p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>
            Conflito próximo (±30 min): {conflicts.map((c) => c.title || 'Nota').slice(0, 2).join(', ')}
          </span>
        </div>
      )}

      {/* Extended Recurrence */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
            Repetição
          </label>
          <select
            value={recurrence}
            onChange={(e) => setRecurrence(e.target.value as ExtendedRecurrence | '')}
            className="w-full px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-slate-800 dark:text-slate-100"
          >
            <option value="">Não repete</option>
            <option value="daily">Diário</option>
            <option value="weekdays">Dias úteis (Seg–Sex)</option>
            <option value="weekly">Semanal</option>
            <option value="monthly">Mensal</option>
            <option value="annual">Anual</option>
            <option value="after_completion">Após concluir</option>
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
            Pré-alerta antecipado
          </label>
          <select
            value={preAlertMinutes}
            onChange={(e) => setPreAlertMinutes(Number(e.target.value) as 0 | 10 | 30 | 1440)}
            className="w-full px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-slate-800 dark:text-slate-100"
          >
            <option value={0}>No horário</option>
            <option value={10}>10 min antes</option>
            <option value={30}>30 min antes</option>
            <option value={1440}>1 dia antes</option>
          </select>
        </div>
      </div>

      {/* Options checkboxes */}
      <div className="space-y-1.5 pt-1 text-[11px] text-slate-700 dark:text-slate-200">
        {recurrence && (
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={skipWeekends}
              onChange={(e) => setSkipWeekends(e.target.checked)}
            />
            <span>Pular fins de semana ao repetir</span>
          </label>
        )}
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={isCritical}
            onChange={(e) => setIsCritical(e.target.checked)}
          />
          <span>Crítico (exigir confirmação na tela)</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={logOnComplete}
            onChange={(e) => setLogOnComplete(e.target.checked)}
          />
          <span>Registrar conclusão no corpo da nota</span>
        </label>
        <div className="flex items-center justify-between gap-2">
          <span>Follow-up pós-conclusão:</span>
          <select
            value={followUpMinutes}
            onChange={(e) => setFollowUpMinutes(e.target.value)}
            className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
          >
            <option value="">Sem follow-up</option>
            <option value="120">+2 horas</option>
            <option value="1440">+1 dia</option>
            <option value="2880">+2 dias</option>
            <option value="10080">+7 dias</option>
          </select>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
        {reminderAt ? (
          <button
            type="button"
            onClick={() => save(null)}
            className="text-[11px] text-rose-600 dark:text-rose-400 hover:underline"
          >
            Remover lembrete
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => save(dateTimeValue || null)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Salvar lembrete</span>
        </button>
      </div>
    </div>
  );
};
