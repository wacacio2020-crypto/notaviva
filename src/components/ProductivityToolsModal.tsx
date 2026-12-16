import {
  BellPlus,
  Check,
  CheckCircle2,
  CheckSquare,
  Copy,
  ExternalLink,
  Layers,
  ListChecks,
  Menu,
  RotateCcw,
  Search,
  Shuffle,
  Square,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import type { Note, Notebook } from '../types';
import { htmlToPlainText, sanitizeHtml } from '../utils/noteHelpers';
import {
  computeSm2Next,
  formatSm2IntervalLabel,
  getFlashcardSm2,
  reviewFlashcardSm2,
} from '../utils/workspacePowerTools';

export interface ExtractedTaskItem {
  index: number;
  text: string;
  checked: boolean;
}

export function extractChecklistItems(contentHtml: string): ExtractedTaskItem[] {
  if (!contentHtml) return [];
  const doc = new DOMParser().parseFromString(contentHtml, 'text/html');
  const checkboxes = Array.from(doc.querySelectorAll('input[type="checkbox"]'));
  const items: ExtractedTaskItem[] = [];

  checkboxes.forEach((cb, index) => {
    const htmlCb = cb as HTMLInputElement;
    const todoRow = cb.closest('.nv-todo');
    const checked =
      htmlCb.hasAttribute('checked') ||
      htmlCb.checked ||
      todoRow?.getAttribute('data-checked') === 'true';

    let labelText = '';
    if (todoRow) {
      const span = todoRow.querySelector('.nv-todo-text') || todoRow.querySelector('span');
      if (span) {
        labelText = (span.textContent || '').trim();
      } else {
        labelText = (todoRow.textContent || '').trim();
      }
    } else if (cb.parentElement) {
      labelText = (cb.parentElement.textContent || '').trim();
    }

    items.push({
      index,
      text: labelText || `Tarefa ${index + 1}`,
      checked,
    });
  });

  return items;
}

export function toggleChecklistItemInHtml(
  contentHtml: string,
  checkboxIndex: number,
  nextChecked: boolean
): string {
  const doc = new DOMParser().parseFromString(contentHtml || '<p></p>', 'text/html');
  const checkboxes = Array.from(doc.querySelectorAll('input[type="checkbox"]'));
  const target = checkboxes[checkboxIndex];
  if (!target) return contentHtml;

  if (nextChecked) {
    target.setAttribute('checked', 'checked');
  } else {
    target.removeAttribute('checked');
  }

  const todoRow = target.closest('.nv-todo');
  if (todoRow) {
    todoRow.setAttribute('data-checked', nextChecked ? 'true' : 'false');
  }

  return sanitizeHtml(doc.body.innerHTML || '<p></p>');
}

interface AllTasksPaneProps {
  notes: Note[];
  notebooks: Notebook[];
  onToggleTask: (noteId: string, checkboxIndex: number, nextChecked: boolean) => void;
  onOpenNote: (noteId: string) => void;
  onOpenMobileSidebar: () => void;
  onScheduleTaskReminder?: (noteId: string, noteTitle: string, taskText: string) => void;
}

export const AllTasksPane: React.FC<AllTasksPaneProps> = ({
  notes,
  notebooks,
  onToggleTask,
  onOpenNote,
  onOpenMobileSidebar,
  onScheduleTaskReminder,
}) => {
  const [filterMode, setFilterMode] = useState<'pending' | 'all'>('pending');
  const [taskSearch, setTaskSearch] = useState('');
  const [notebookFilterId, setNotebookFilterId] = useState<string>('all');
  const [copiedMd, setCopiedMd] = useState(false);

  const notebookMap = useMemo(() => new Map(notebooks.map((nb) => [nb.id, nb])), [notebooks]);

  const noteGroups = useMemo(() => {
    const active = notes.filter((n) => !n.isTrashed && !n.isArchived && n.hasChecklist);
    return active
      .map((note) => {
        const items = extractChecklistItems(note.contentHtml);
        return {
          note,
          notebook: notebookMap.get(note.notebookId),
          items,
        };
      })
      .filter((g) => g.items.length > 0);
  }, [notes, notebookMap]);

  const stats = useMemo(() => {
    let total = 0;
    let done = 0;
    for (const g of noteGroups) {
      for (const item of g.items) {
        total += 1;
        if (item.checked) done += 1;
      }
    }
    return { total, done, pending: total - done };
  }, [noteGroups]);

  const visibleGroups = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    return noteGroups
      .filter((g) => notebookFilterId === 'all' || g.note.notebookId === notebookFilterId)
      .map((g) => {
        const titleMatches = q ? g.note.title.toLowerCase().includes(q) : false;
        const visibleItems = g.items.filter((item) => {
          if (filterMode === 'pending' && item.checked) return false;
          if (!q) return true;
          return titleMatches || item.text.toLowerCase().includes(q);
        });
        return {
          ...g,
          doneCount: g.items.filter((i) => i.checked).length,
          totalCount: g.items.length,
          visibleItems,
        };
      })
      .filter((g) => g.visibleItems.length > 0);
  }, [filterMode, noteGroups, notebookFilterId, taskSearch]);

  const pct = stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0;

  async function handleCopyPendingMarkdown() {
    const lines: string[] = [];
    for (const g of visibleGroups) {
      const pendingOrShown = g.visibleItems.filter((i) => !i.checked);
      const list = pendingOrShown.length > 0 ? pendingOrShown : g.visibleItems;
      if (list.length === 0) continue;
      lines.push(`### ${g.note.title.trim() || 'Nota sem título'}`);
      for (const item of list) {
        lines.push(`- [${item.checked ? 'x' : ' '}] ${item.text}`);
      }
      lines.push('');
    }
    const payload = lines.join('\n').trim();
    if (!payload) return;
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedMd(true);
      window.setTimeout(() => setCopiedMd(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <main className="flex-1 flex flex-col h-full min-w-0 bg-white dark:bg-slate-950">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 min-h-14 py-2 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Abrir cadernos"
            className="p-1.5 -ml-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 md:hidden"
          >
            <Menu className="w-5 h-5" />
          </button>
          <ListChecks className="w-5 h-5 text-emerald-600 shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
              Todas as Tarefas
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={taskSearch}
              onChange={(e) => setTaskSearch(e.target.value)}
              placeholder="Filtrar tarefa ou nota..."
              className="pl-7 pr-6 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 w-40 sm:w-48 focus:outline-none focus:border-emerald-600"
            />
            {taskSearch && (
              <button
                type="button"
                onClick={() => setTaskSearch('')}
                aria-label="Limpar busca de tarefas"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <select
            value={notebookFilterId}
            onChange={(e) => setNotebookFilterId(e.target.value)}
            aria-label="Filtrar tarefas por caderno"
            className="text-xs px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 max-w-[150px] truncate"
          >
            <option value="all">Todos os cadernos</option>
            {notebooks.map((nb) => (
              <option key={nb.id} value={nb.id}>
                {nb.icon ? `${nb.icon} ` : ''}
                {nb.name}
              </option>
            ))}
          </select>

          {visibleGroups.length > 0 && (
            <button
              type="button"
              onClick={handleCopyPendingMarkdown}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 whitespace-nowrap"
            >
              {copiedMd ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>{copiedMd ? 'Copiado!' : 'Copiar Markdown'}</span>
            </button>
          )}

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setFilterMode('pending')}
              className={`px-2.5 py-1 rounded-md whitespace-nowrap tabular-nums transition-colors ${
                filterMode === 'pending'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Pendentes ({stats.pending})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-2.5 py-1 rounded-md whitespace-nowrap tabular-nums transition-colors ${
                filterMode === 'all'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Todas ({stats.total})
            </button>
          </div>
        </div>
      </header>

      {stats.total > 0 && (
        <div className="px-4 sm:px-6 py-3 border-b border-slate-100 dark:border-slate-900 bg-slate-50/70 dark:bg-slate-900/40 shrink-0">
          <div className="max-w-3xl mx-auto space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>Progresso consolidado das suas checklists</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                {stats.done}/{stats.total} concluídas ({pct}%)
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-3xl mx-auto space-y-4">
          {visibleGroups.length === 0 ? (
            <div className="text-center py-16 px-4 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto opacity-80" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {stats.total === 0
                  ? 'Nenhuma tarefa encontrada nas suas notas.'
                  : taskSearch.trim() || notebookFilterId !== 'all'
                  ? 'Nenhuma tarefa corresponde ao filtro atual.'
                  : 'Todas as tarefas pendentes foram concluídas!'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Use o botão de checklist no editor (ou digite [] + Espaço) para adicionar tarefas em qualquer nota.
              </p>
            </div>
          ) : (
            visibleGroups.map(({ note, notebook, doneCount, totalCount, visibleItems }) => (
              <section
                key={note.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: notebook?.color || '#16a34a' }}
                    />
                    <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {note.title.trim() || 'Nota sem título'}
                    </span>
                    {notebook && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
                        · {notebook.name}
                      </span>
                    )}
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      · {doneCount}/{totalCount}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenNote(note.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 shrink-0 whitespace-nowrap"
                  >
                    <span>Abrir nota</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>

                <ul className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {visibleItems.map((item) => (
                    <li
                      key={`${note.id}-${item.index}`}
                      className="flex items-center justify-between gap-2 pr-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onToggleTask(note.id, item.index, !item.checked)}
                        className="flex-1 flex items-start gap-3 px-4 py-2.5 text-left cursor-pointer min-w-0"
                      >
                        {item.checked ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        )}
                        <span
                          className={`text-sm leading-snug ${
                            item.checked
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {item.text}
                        </span>
                      </button>
                      {!item.checked && onScheduleTaskReminder && (
                        <button
                          type="button"
                          onClick={() =>
                            onScheduleTaskReminder(
                              note.id,
                              note.title.trim() || 'Nota sem título',
                              item.text
                            )
                          }
                          title="Criar lembrete rápido (+1h) na Central de Lembretes"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-300 whitespace-nowrap shrink-0"
                        >
                          <BellPlus className="w-3 h-3" />
                          <span>Lembrar +1h</span>
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </div>
    </main>
  );
};

export interface FlashcardItem {
  id: string;
  noteId: string;
  noteTitle: string;
  question: string;
  answer: string;
}

function extractFlashcardsFromNotes(notes: Note[]): FlashcardItem[] {
  const cards: FlashcardItem[] = [];
  const seen = new Set<string>();

  const pushCard = (note: Note, q: string, a: string, suffix: string) => {
    const question = q.trim();
    const answer = a.trim();
    if (!question || !answer || question.length < 2 || answer.length < 1) return;
    const dedup = `${question.toLowerCase()}::${answer.toLowerCase()}`;
    if (seen.has(dedup)) return;
    seen.add(dedup);
    cards.push({
      id: `${note.id}-${suffix}`,
      noteId: note.id,
      noteTitle: note.title.trim() || 'Nota sem título',
      question,
      answer,
    });
  };

  for (const note of notes) {
    if (note.isTrashed || note.isLocked) continue;

    // 1. Parse line-based Q::A, P:/R:, and Termo: Definição patterns
    const plain = htmlToPlainText(note.contentHtml || '');
    const lines = plain
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line.includes('::')) {
        const idx = line.indexOf('::');
        pushCard(note, line.slice(0, idx), line.slice(idx + 2), `cc-${i}`);
        continue;
      }

      const qMatch = line.match(/^(?:P|Q|Pergunta)\s*:\s*(.+)$/i);
      if (qMatch && i + 1 < lines.length) {
        const aMatch = lines[i + 1].match(/^(?:R|A|Resposta)\s*:\s*(.+)$/i);
        if (aMatch) {
          pushCard(note, qMatch[1], aMatch[1], `pr-${i}`);
          i += 1;
          continue;
        }
      }

      const sepMatch = line.match(/^([^:–—]{3,80})(?::|—|–)\s+(.{3,260})$/);
      if (sepMatch && !line.startsWith('http')) {
        pushCard(note, sepMatch[1], sepMatch[2], `sep-${i}`);
      }
    }

    // 2. Parse H2/H3 heading -> following paragraph/list content
    const doc = new DOMParser().parseFromString(note.contentHtml || '', 'text/html');
    const headings = Array.from(doc.querySelectorAll('h2, h3'));
    headings.forEach((heading, idx) => {
      const q = (heading.textContent || '').trim();
      if (!q) return;
      const parts: string[] = [];
      let cursor = heading.nextElementSibling;
      while (cursor && !/^H[1-3]$/.test(cursor.tagName)) {
        const txt = (cursor.textContent || '').trim();
        if (txt) parts.push(txt);
        cursor = cursor.nextElementSibling;
        if (parts.join(' ').length > 350) break;
      }
      if (parts.length > 0) {
        pushCard(note, q, parts.join('\n'), `hd-${idx}`);
      }
    });
  }

  return cards.slice(0, 120);
}

interface FlashcardsModalProps {
  isOpen: boolean;
  onClose: () => void;
  notes: Note[];
  notebooks: Notebook[];
  selectedNote: Note | null;
  onOpenNote: (noteId: string) => void;
}

export const FlashcardsModal: React.FC<FlashcardsModalProps> = ({
  isOpen,
  onClose,
  notes,
  notebooks,
  selectedNote,
  onOpenNote,
}) => {
  const [scope, setScope] = useState<string>('all');
  const [dueOnly, setDueOnly] = useState<boolean>(false);
  const [queue, setQueue] = useState<FlashcardItem[]>([]);
  const [masteredCount, setMasteredCount] = useState(0);
  const [initialTotal, setInitialTotal] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const n of notes) {
      if (n.isTrashed) continue;
      for (const t of n.tags) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [notes]);

  const scopedNotes = useMemo(() => {
    const active = notes.filter((n) => !n.isTrashed && !n.isArchived);
    if (scope === 'current' && selectedNote) return [selectedNote];
    if (scope.startsWith('nb:')) {
      const nbId = scope.slice(3);
      return active.filter((n) => n.notebookId === nbId);
    }
    if (scope.startsWith('tag:')) {
      const tag = scope.slice(4);
      return active.filter((n) => n.tags.includes(tag));
    }
    return active;
  }, [notes, scope, selectedNote]);

  const extractedCards = useMemo(() => {
    const base = extractFlashcardsFromNotes(scopedNotes);
    if (!dueOnly) return base;
    const nowMs = Date.now();
    return base.filter((c) => new Date(getFlashcardSm2(c.id).nextReviewAt).getTime() <= nowMs);
  }, [scopedNotes, dueOnly]);

  const resetDeck = (shuffleCards = false) => {
    const next = [...extractedCards];
    if (shuffleCards) {
      for (let i = next.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
    }
    setQueue(next);
    setInitialTotal(next.length);
    setMasteredCount(0);
    setShowAnswer(false);
  };

  useEffect(() => {
    if (!isOpen) return;
    resetDeck(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, scope, dueOnly]);

  if (!isOpen) return null;

  const currentCard = queue[0] || null;

  function handleRateSm2(quality: 1 | 3 | 4 | 5) {
    if (!currentCard) return;
    reviewFlashcardSm2(currentCard.id, quality);
    if (quality === 1) {
      setQueue((prev) => [...prev.slice(1), prev[0]]);
    } else {
      setMasteredCount((c) => c + 1);
      setQueue((prev) => prev.slice(1));
    }
    setShowAnswer(false);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Revisão em Flashcards"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <Layers className="w-4 h-4 text-emerald-600" />
            <span>Revisão em Flashcards</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-900 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900/50 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              aria-label="Origem dos cartões"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 max-w-[210px]"
            >
              <option value="all">Todas as notas</option>
              {selectedNote && <option value="current">Nota aberta atual</option>}
              {notebooks.map((nb) => (
                <option key={nb.id} value={`nb:${nb.id}`}>
                  Caderno: {nb.name}
                </option>
              ))}
              {availableTags.map((tag) => (
                <option key={tag} value={`tag:${tag}`}>
                  Etiqueta: #{tag}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer">
              <input
                type="checkbox"
                checked={dueOnly}
                onChange={(e) => setDueOnly(e.target.checked)}
                className="w-3.5 h-3.5 accent-emerald-600"
              />
              <span>Devidas hoje (SM-2)</span>
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => resetDeck(true)}
              disabled={extractedCards.length < 2}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-500 disabled:opacity-45"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Embaralhar</span>
            </button>
            <button
              type="button"
              onClick={() => resetDeck(false)}
              disabled={extractedCards.length === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-500 disabled:opacity-45"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reiniciar</span>
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
          {initialTotal === 0 ? (
            <div className="text-center py-8 space-y-3 text-xs text-slate-600 dark:text-slate-400">
              <Layers className="w-9 h-9 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Nenhum cartão encontrado neste filtro.
              </p>
              <p className="max-w-md mx-auto leading-relaxed">
                O NotaViva gera cartões automaticamente a partir de linhas com{' '}
                <code className="font-mono px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  Pergunta :: Resposta
                </code>
                , pares{' '}
                <code className="font-mono px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  Termo: Definição
                </code>{' '}
                ou subtítulos (H2/H3) com texto abaixo.
              </p>
            </div>
          ) : !currentCard ? (
            <div className="text-center py-10 space-y-3">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Sessão concluída!
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Você revisou todos os {initialTotal} cartões deste baralho.
              </p>
              <button
                type="button"
                onClick={() => resetDeck(true)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                Estudar novamente (embaralhado)
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    Dominados: <strong className="text-emerald-600">{masteredCount}</strong> de{' '}
                    {initialTotal}
                  </span>
                  <span>Restantes na fila: {queue.length}</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{
                      width: `${Math.round((masteredCount / Math.max(1, initialTotal)) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              <div
                onClick={() => setShowAnswer((v) => !v)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    setShowAnswer((v) => !v);
                  }
                }}
                className="min-h-[200px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-6 flex flex-col justify-between cursor-pointer hover:border-emerald-500 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                    {showAnswer ? 'Resposta' : 'Pergunta'}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onClose();
                      onOpenNote(currentCard.noteId);
                    }}
                    className="hover:text-emerald-600 hover:underline truncate max-w-[220px]"
                  >
                    Nota: {currentCard.noteTitle}
                  </button>
                </div>

                <div className="py-4 text-center">
                  <p className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white whitespace-pre-wrap leading-relaxed">
                    {showAnswer ? currentCard.answer : currentCard.question}
                  </p>
                </div>

                <div className="text-center text-[11px] text-slate-400">
                  {showAnswer
                    ? 'Toque no cartão para ver a pergunta novamente'
                    : 'Toque no cartão para revelar a resposta'}
                </div>
              </div>

              {!showAnswer ? (
                <button
                  type="button"
                  onClick={() => setShowAnswer(true)}
                  className="w-full min-h-[44px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  Mostrar resposta
                </button>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { q: 1 as const, label: 'Errei', cls: 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300' },
                      { q: 3 as const, label: 'Difícil', cls: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300' },
                      { q: 4 as const, label: 'Bom', cls: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300' },
                      { q: 5 as const, label: 'Fácil', cls: 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700' },
                    ]
                  ).map((opt) => {
                    const preview = computeSm2Next(getFlashcardSm2(currentCard.id), opt.q);
                    return (
                      <button
                        key={opt.q}
                        type="button"
                        onClick={() => handleRateSm2(opt.q)}
                        className={`min-h-[46px] py-2 px-2 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center transition-colors cursor-pointer ${opt.cls}`}
                      >
                        <span>{opt.label}</span>
                        <span className="text-[10px] opacity-80 font-mono">
                          {formatSm2IntervalLabel(preview.intervalDays)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
