import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowUp,
  Bold,
  CalendarClock,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  Download,
  Heading1,
  Heading2,
  Highlighter,
  History,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTree,
  ListX,
  Lock,
  Mail,
  Maximize2,
  Minimize2,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  Plus,
  Printer,
  Quote,
  Redo2,
  RemoveFormatting,
  RotateCcw,
  Search,
  Star,
  Strikethrough,
  Table2,
  Trash2,
  Type,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Note, Notebook } from '../types';
import { sendNoteByEmail } from '../utils/emailExport';
import {
  loadNoteVersions,
  type NoteVersionSnapshot,
  recordNoteVersion,
} from '../utils/noteExtras';
import {
  countWords,
  extractNoteHeadings,
  formatFullDate,
  getDueDateStatus,
  htmlToMarkdown,
  htmlToPlainText,
  readingTimeMinutes,
  sanitizeHtml,
} from '../utils/noteHelpers';

interface RichEditorProps {
  note: Note | null;
  allNotes: Note[];
  notebooks: Notebook[];
  userEmail?: string | null;
  saveState: 'saved' | 'saving' | 'offline';
  isEditing: boolean;
  isFocusMode: boolean;
  onToggleFocusMode: () => void;
  onSetEditing: (editing: boolean) => void;
  onSelectNote: (id: string) => void;
  onUpdateNote: (id: string, patch: Partial<Note>) => void;
  onMoveToTrash: (id: string) => void;
  onRestoreFromTrash: (id: string) => void;
  onDeleteForever: (id: string) => void;
  onCreateNote: () => void;
  onDuplicateNote: (id: string) => void;
  onMobileBack: () => void;
}

type EditorFontSize = 'sm' | 'md' | 'lg';

interface TextMatch {
  node: Text;
  start: number;
  end: number;
}

const HIGHLIGHT_OPTIONS = [
  { label: 'Amarelo', bg: '#fef08a', swatch: 'bg-yellow-300' },
  { label: 'Verde', bg: '#bbf7d0', swatch: 'bg-emerald-300' },
  { label: 'Azul', bg: '#bae6fd', swatch: 'bg-sky-300' },
  { label: 'Rosa', bg: '#fbcfe8', swatch: 'bg-pink-300' },
];

export const RichEditor: React.FC<RichEditorProps> = ({
  note,
  allNotes,
  notebooks,
  userEmail,
  saveState,
  isEditing,
  isFocusMode,
  onToggleFocusMode,
  onSetEditing,
  onSelectNote,
  onUpdateNote,
  onMoveToTrash,
  onRestoreFromTrash,
  onDeleteForever,
  onCreateNote,
  onDuplicateNote,
  onMobileBack,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const lastLoadedNoteIdRef = useRef<string | null>(null);
  const lastLoadedUpdatedAtRef = useRef<string | null>(null);

  const [newTag, setNewTag] = useState('');
  const [showLinkPopover, setShowLinkPopover] = useState(false);
  const [linkNoteId, setLinkNoteId] = useState('');
  const [showHighlightBar, setShowHighlightBar] = useState(false);
  const [showTableBar, setShowTableBar] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [showFindBar, setShowFindBar] = useState(false);
  const [showTocMenu, setShowTocMenu] = useState(false);
  const [showVersionsBar, setShowVersionsBar] = useState(false);
  const [versionsList, setVersionsList] = useState<NoteVersionSnapshot[]>([]);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [selectionStats, setSelectionStats] = useState<{ words: number; chars: number } | null>(null);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findTotal, setFindTotal] = useState(0);
  const [findIndex, setFindIndex] = useState(0);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [pageWidth, setPageWidth] = useState<'full' | 'centered'>(() => {
    try {
      return localStorage.getItem('notaviva_editor_width_v1') === 'centered' ? 'centered' : 'full';
    } catch {
      return 'full';
    }
  });
  const [fontSize, setFontSize] = useState<EditorFontSize>(() => {
    try {
      const saved = localStorage.getItem('notaviva_editor_font_v1');
      if (saved === 'sm' || saved === 'lg') return saved;
      return 'md';
    } catch {
      return 'md';
    }
  });

  function togglePageWidth() {
    setPageWidth((prev) => {
      const next = prev === 'full' ? 'centered' : 'full';
      try {
        localStorage.setItem('notaviva_editor_width_v1', next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function cycleFontSize() {
    setFontSize((prev) => {
      const next: EditorFontSize = prev === 'sm' ? 'md' : prev === 'md' ? 'lg' : 'sm';
      try {
        localStorage.setItem('notaviva_editor_font_v1', next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  const clearFindHighlights = useCallback(() => {
    const g = globalThis as unknown as {
      CSS?: { highlights?: { delete: (k: string) => void } };
    };
    g.CSS?.highlights?.delete('nv-find-all');
    g.CSS?.highlights?.delete('nv-find-active');
  }, []);

  const collectFindMatches = useCallback((query: string): TextMatch[] => {
    const el = editorRef.current;
    const trimmed = query.trim();
    if (!el || !trimmed) return [];
    const needle = trimmed.toLowerCase();
    const matches: TextMatch[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let current = walker.nextNode();
    while (current) {
      const textNode = current as Text;
      const hay = (textNode.nodeValue || '').toLowerCase();
      let pos = 0;
      while (pos < hay.length) {
        const idx = hay.indexOf(needle, pos);
        if (idx === -1) break;
        matches.push({ node: textNode, start: idx, end: idx + needle.length });
        pos = idx + needle.length;
      }
      current = walker.nextNode();
    }
    return matches;
  }, []);

  const refreshFindHighlights = useCallback(
    (targetIndex?: number, shouldScroll = false) => {
      clearFindHighlights();
      if (!showFindBar || !findQuery.trim()) {
        setFindTotal(0);
        setFindIndex(0);
        return;
      }
      const matches = collectFindMatches(findQuery);
      setFindTotal(matches.length);
      if (matches.length === 0) {
        setFindIndex(0);
        return;
      }
      const safeIdx = ((targetIndex ?? findIndex) % matches.length + matches.length) % matches.length;
      setFindIndex(safeIdx);

      const g = globalThis as unknown as {
        CSS?: { highlights?: { set: (k: string, h: unknown) => void } };
        Highlight?: new (...ranges: Range[]) => unknown;
      };
      if (g.CSS?.highlights && g.Highlight) {
        const allRanges = matches.map((m) => {
          const r = document.createRange();
          r.setStart(m.node, m.start);
          r.setEnd(m.node, m.end);
          return r;
        });
        g.CSS.highlights.set('nv-find-all', new g.Highlight(...allRanges));
        g.CSS.highlights.set('nv-find-active', new g.Highlight(allRanges[safeIdx]));
      }
      if (shouldScroll) {
        matches[safeIdx].node.parentElement?.scrollIntoView({
          block: 'center',
          behavior: 'smooth',
        });
      }
    },
    [clearFindHighlights, collectFindMatches, findIndex, findQuery, showFindBar]
  );

  useEffect(() => {
    refreshFindHighlights(0, Boolean(findQuery.trim()));
    return () => {
      clearFindHighlights();
    };
  }, [findQuery, showFindBar, note?.id, clearFindHighlights]);

  useEffect(() => {
    if (!note) return;
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowFindBar(true);
        requestAnimationFrame(() => {
          findInputRef.current?.focus();
          findInputRef.current?.select();
        });
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [note]);

  // Track text selection stats inside the active editor
  useEffect(() => {
    function onSelectionChange() {
      const el = editorRef.current;
      const sel = window.getSelection();
      if (!el || !sel || sel.isCollapsed || !sel.rangeCount) {
        setSelectionStats(null);
        return;
      }
      const anchor = sel.anchorNode;
      if (!anchor || !el.contains(anchor)) {
        setSelectionStats(null);
        return;
      }
      const text = sel.toString().trim();
      if (!text) {
        setSelectionStats(null);
        return;
      }
      setSelectionStats({ words: countWords(text), chars: text.length });
    }
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [note?.id]);

  // Sync editor DOM when switching note or receiving external sync update
  useEffect(() => {
    const el = editorRef.current;
    if (!el || !note) {
      lastLoadedNoteIdRef.current = null;
      lastLoadedUpdatedAtRef.current = null;
      return;
    }

    const isDifferentNote = lastLoadedNoteIdRef.current !== note.id;
    const isExternalUpdate =
      lastLoadedUpdatedAtRef.current !== note.updatedAt && document.activeElement !== el;

    if (isDifferentNote || isExternalUpdate) {
      el.innerHTML = sanitizeHtml(note.contentHtml || '<p></p>');
      lastLoadedNoteIdRef.current = note.id;
      lastLoadedUpdatedAtRef.current = note.updatedAt;
      setConfirmPermanentDelete(false);
      setShowExportMenu(false);
      setShowLinkPopover(false);
      setShowHighlightBar(false);
      setShowTableBar(false);
      setShowTocMenu(false);
      setShowVersionsBar(false);
      setEditorError(null);
      if (isDifferentNote && scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
        setShowBackToTop(false);
      }
    }
  }, [note]);

  const headings = useMemo(
    () => (note ? extractNoteHeadings(note.contentHtml) : []),
    [note?.id, note?.contentHtml]
  );

  const linkableNotes = useMemo(
    () =>
      allNotes
        .filter((n) => !n.isTrashed && n.id !== note?.id)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [allNotes, note?.id]
  );

  if (!note) {
    return (
      <main className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-white dark:bg-slate-950">
        <div className="max-w-sm space-y-3">
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
            Selecione ou crie uma nota
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Suas anotações ficam disponíveis offline no navegador, sincronizadas no servidor local e compatíveis com o aplicativo desktop nativo.
          </p>
          <button
            type="button"
            onClick={onCreateNote}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Nova Nota</span>
          </button>
        </div>
      </main>
    );
  }

  const canEdit = isEditing && !note.isTrashed;
  const currentNotebook = notebooks.find((nb) => nb.id === note.notebookId);
  const words = countWords(note.contentText);
  const chars = note.contentText.length;
  const readMins = readingTimeMinutes(words);

  function emitContentChange() {
    const el = editorRef.current;
    if (!el || !note || !canEdit) return;

    // Ensure checkbox DOM attributes match live checked property so innerHTML persists state
    const checkboxes = el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    checkboxes.forEach((cb) => {
      if (cb.checked) {
        cb.setAttribute('checked', 'checked');
      } else {
        cb.removeAttribute('checked');
      }
      const row = cb.closest('.nv-todo');
      if (row) {
        row.setAttribute('data-checked', cb.checked ? 'true' : 'false');
      }
    });

    const cleanHtml = sanitizeHtml(el.innerHTML);
    const plain = htmlToPlainText(cleanHtml);
    const hasChecklist = cleanHtml.includes('type="checkbox"') || cleanHtml.includes("type='checkbox'");
    const updatedIso = new Date().toISOString();
    lastLoadedUpdatedAtRef.current = updatedIso;

    recordNoteVersion({
      ...note,
      contentHtml: cleanHtml,
      contentText: plain,
      updatedAt: updatedIso,
    });

    onUpdateNote(note.id, {
      contentHtml: cleanHtml,
      contentText: plain,
      hasChecklist,
    });
  }

  function runCommand(command: string, value?: string) {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    el.focus();
    document.execCommand(command, false, value);
    emitContentChange();
  }

  function insertChecklistItem() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    el.focus();
    const html =
      '<div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Nova tarefa</span></div><p><br></p>';
    document.execCommand('insertHTML', false, html);
    emitContentChange();
  }

  function insertCodeBlock() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    el.focus();
    const html = '<pre><code>// bloco de código</code></pre><p><br></p>';
    document.execCommand('insertHTML', false, html);
    emitContentChange();
  }

  function insertTimestamp() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    el.focus();
    const stamp = new Date().toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    document.execCommand('insertText', false, stamp);
    emitContentChange();
  }

  function clearFormatting() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    el.focus();
    document.execCommand('removeFormat');
    emitContentChange();
  }

  function applyHighlight(bgColor: string | null) {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    el.focus();
    if (bgColor) {
      document.execCommand('hiliteColor', false, bgColor);
      document.execCommand('foreColor', false, '#0f172a');
    } else {
      document.execCommand('removeFormat');
    }
    emitContentChange();
    setShowHighlightBar(false);
  }

  function insertTable(rowsCount: number, colsCount: number) {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    const safeRows = Math.max(1, Math.min(12, rowsCount));
    const safeCols = Math.max(1, Math.min(8, colsCount));
    const headerCells = Array.from({ length: safeCols }, (_, i) => `<th>Coluna ${i + 1}</th>`).join('');
    const bodyRows = Array.from({ length: Math.max(1, safeRows - 1) }, () => {
      const tds = Array.from({ length: safeCols }, () => '<td><br></td>').join('');
      return `<tr>${tds}</tr>`;
    }).join('');
    const tableHtml = `<table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table><p><br></p>`;
    el.focus();
    document.execCommand('insertHTML', false, tableHtml);
    emitContentChange();
    setShowTableBar(false);
  }

  function addRowToCurrentTable() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    const sel = window.getSelection();
    const anchor = sel?.anchorNode;
    const nodeEl = anchor instanceof HTMLElement ? anchor : anchor?.parentElement;
    const table = nodeEl?.closest('table');
    if (!table) {
      setEditorError('Clique dentro de uma tabela existente para adicionar uma linha.');
      return;
    }
    const firstRow = table.querySelector('tr');
    const colCount = firstRow ? firstRow.children.length : 2;
    const tbody = table.querySelector('tbody') || table;
    const newRow = document.createElement('tr');
    for (let i = 0; i < colCount; i += 1) {
      const td = document.createElement('td');
      td.innerHTML = '<br>';
      newRow.appendChild(td);
    }
    tbody.appendChild(newRow);
    emitContentChange();
  }

  function addColumnToCurrentTable() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    const sel = window.getSelection();
    const anchor = sel?.anchorNode;
    const nodeEl = anchor instanceof HTMLElement ? anchor : anchor?.parentElement;
    const table = nodeEl?.closest('table');
    if (!table) {
      setEditorError('Clique dentro de uma tabela existente para adicionar uma coluna.');
      return;
    }
    const rows = Array.from(table.querySelectorAll('tr'));
    rows.forEach((tr) => {
      const isHeader = Boolean(tr.querySelector('th')) || tr.parentElement?.tagName === 'THEAD';
      const cell = document.createElement(isHeader ? 'th' : 'td');
      cell.innerHTML = isHeader ? `Coluna ${tr.children.length + 1}` : '<br>';
      tr.appendChild(cell);
    });
    emitContentChange();
  }

  function removeLastRowFromCurrentTable() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    const sel = window.getSelection();
    const anchor = sel?.anchorNode;
    const nodeEl = anchor instanceof HTMLElement ? anchor : anchor?.parentElement;
    const table = nodeEl?.closest('table');
    if (!table) {
      setEditorError('Clique dentro de uma tabela existente para remover a última linha.');
      return;
    }
    const tbody = table.querySelector('tbody');
    const targetRows = tbody ? Array.from(tbody.querySelectorAll('tr')) : Array.from(table.querySelectorAll('tr'));
    if (targetRows.length <= 1 && !tbody) {
      setEditorError('A tabela precisa manter ao menos uma linha.');
      return;
    }
    const lastRow = targetRows[targetRows.length - 1];
    if (lastRow) {
      lastRow.remove();
      emitContentChange();
    }
  }

  function sortChecklistCompletedToBottom() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    const todos = Array.from(el.querySelectorAll<HTMLElement>('.nv-todo'));
    if (todos.length < 2) return;
    // Group contiguous .nv-todo siblings so each checklist block stays in place
    let i = 0;
    while (i < todos.length) {
      const group: HTMLElement[] = [todos[i]];
      while (
        i + 1 < todos.length &&
        todos[i].nextElementSibling === todos[i + 1]
      ) {
        i += 1;
        group.push(todos[i]);
      }
      if (group.length > 1) {
        const parent = group[0].parentElement;
        const anchorAfter = group[group.length - 1].nextSibling;
        const unchecked = group.filter((row) => {
          const cb = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
          return !(cb?.checked || row.getAttribute('data-checked') === 'true');
        });
        const checked = group.filter((row) => {
          const cb = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
          return Boolean(cb?.checked || row.getAttribute('data-checked') === 'true');
        });
        if (parent) {
          for (const row of [...unchecked, ...checked]) {
            parent.insertBefore(row, anchorAfter);
          }
        }
      }
      i += 1;
    }
    emitContentChange();
  }

  function clearCompletedChecklistItems() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    const todos = Array.from(el.querySelectorAll<HTMLElement>('.nv-todo'));
    let removed = 0;
    for (const row of todos) {
      const cb = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (cb?.checked || row.getAttribute('data-checked') === 'true') {
        row.remove();
        removed += 1;
      }
    }
    if (removed > 0) {
      emitContentChange();
    }
  }

  function jumpToHeading(occurrence: number) {
    const el = editorRef.current;
    if (!el) return;
    const headingEls = el.querySelectorAll('h1, h2, h3');
    const target = headingEls[occurrence];
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setShowTocMenu(false);
  }

  function handleInsertNoteLink(targetId: string) {
    const target = linkableNotes.find((n) => n.id === targetId);
    const el = editorRef.current;
    if (!target || !el || !canEdit) return;
    const safeTitle = (target.title.trim() || 'Nota sem título')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    el.focus();
    document.execCommand(
      'insertHTML',
      false,
      `<a href="#nv-note:${target.id}" data-note-id="${target.id}">📄 ${safeTitle}</a>&nbsp;`
    );
    emitContentChange();
    setLinkNoteId('');
    setShowLinkPopover(false);
  }

  function handleRestoreSnapshot(snapshot: NoteVersionSnapshot) {
    if (!note) return;
    if (!isEditing) {
      onSetEditing(true);
    }
    const clean = sanitizeHtml(snapshot.contentHtml || '<p></p>');
    if (editorRef.current) {
      editorRef.current.innerHTML = clean;
    }
    const hasChecklist = clean.includes('type="checkbox"') || clean.includes("type='checkbox'");
    onUpdateNote(note.id, {
      title: snapshot.title,
      contentHtml: clean,
      contentText: htmlToPlainText(clean),
      hasChecklist,
    });
    setShowVersionsBar(false);
  }

  function handleReplaceCurrent() {
    if (!canEdit || !findQuery.trim()) return;
    const matches = collectFindMatches(findQuery);
    if (matches.length === 0) return;
    const safeIdx = ((findIndex % matches.length) + matches.length) % matches.length;
    const match = matches[safeIdx];
    const value = match.node.nodeValue || '';
    match.node.nodeValue = value.slice(0, match.start) + replaceQuery + value.slice(match.end);
    emitContentChange();
    requestAnimationFrame(() => refreshFindHighlights(safeIdx, true));
  }

  function handleReplaceAll() {
    if (!canEdit || !findQuery.trim()) return;
    const el = editorRef.current;
    if (!el) return;
    const needle = findQuery.trim().toLowerCase();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    let cur = walker.nextNode();
    while (cur) {
      nodes.push(cur as Text);
      cur = walker.nextNode();
    }
    let replaced = 0;
    for (const textNode of nodes) {
      const orig = textNode.nodeValue || '';
      const lower = orig.toLowerCase();
      if (!lower.includes(needle)) continue;
      let out = '';
      let pos = 0;
      while (pos < orig.length) {
        const idx = lower.indexOf(needle, pos);
        if (idx === -1) {
          out += orig.slice(pos);
          break;
        }
        out += orig.slice(pos, idx) + replaceQuery;
        pos = idx + needle.length;
        replaced += 1;
      }
      textNode.nodeValue = out;
    }
    if (replaced > 0) {
      emitContentChange();
      requestAnimationFrame(() => refreshFindHighlights(0, false));
    }
  }

  function handleEditorClick(e: React.MouseEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement;
    const anchorEl = target.closest('a');
    if (anchorEl) {
      const dataNoteId = anchorEl.getAttribute('data-note-id');
      const href = anchorEl.getAttribute('href') || '';
      const linkedId = dataNoteId || (href.startsWith('#nv-note:') ? href.slice(9) : '');
      if (linkedId) {
        e.preventDefault();
        onSelectNote(linkedId);
        return;
      }
    }
    if (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'checkbox') {
      if (!canEdit) {
        e.preventDefault();
        return;
      }
      // Let browser toggle checked state, then persist attribute & save
      requestAnimationFrame(() => emitContentChange());
    }
  }

  function handleEditorKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    // Markdown-like quick typing shortcuts on Space
    if (e.key === ' ' && canEdit && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const sel = window.getSelection();
      if (sel && sel.isCollapsed && sel.rangeCount) {
        const range = sel.getRangeAt(0);
        if (range.startContainer.nodeType === Node.TEXT_NODE) {
          const textNode = range.startContainer as Text;
          const parentEl = textNode.parentElement;
          const blockEl = parentEl?.closest('p, div, h1, h2, h3, li');
          if (blockEl && !blockEl.classList.contains('nv-todo') && !blockEl.closest('pre, table')) {
            const fullBefore = textNode.nodeValue?.slice(0, range.startOffset) || '';
            const trimmed = fullBefore.trim();
            const isAtBlockStart =
              blockEl.textContent?.trimStart().startsWith(trimmed) &&
              fullBefore === fullBefore.trimStart();

            if (isAtBlockStart && ['---', '#', '##', '###', '-', '*', '1.', '>', '[]', '[ ]'].includes(trimmed)) {
              if (trimmed === '---') {
                e.preventDefault();
                textNode.nodeValue = (textNode.nodeValue || '').slice(range.startOffset);
                document.execCommand('insertHorizontalRule');
                emitContentChange();
                return;
              }
              if (trimmed === '#' || trimmed === '##' || trimmed === '###') {
                e.preventDefault();
                textNode.nodeValue = (textNode.nodeValue || '').slice(range.startOffset);
                document.execCommand('formatBlock', false, trimmed === '#' ? 'H1' : trimmed === '##' ? 'H2' : 'H3');
                emitContentChange();
                return;
              }
              if (trimmed === '-' || trimmed === '*') {
                e.preventDefault();
                textNode.nodeValue = (textNode.nodeValue || '').slice(range.startOffset);
                document.execCommand('insertUnorderedList');
                emitContentChange();
                return;
              }
              if (trimmed === '1.') {
                e.preventDefault();
                textNode.nodeValue = (textNode.nodeValue || '').slice(range.startOffset);
                document.execCommand('insertOrderedList');
                emitContentChange();
                return;
              }
              if (trimmed === '>') {
                e.preventDefault();
                textNode.nodeValue = (textNode.nodeValue || '').slice(range.startOffset);
                document.execCommand('formatBlock', false, 'BLOCKQUOTE');
                emitContentChange();
                return;
              }
              if (trimmed === '[]' || trimmed === '[ ]') {
                e.preventDefault();
                const todo = document.createElement('div');
                todo.className = 'nv-todo';
                todo.setAttribute('data-checked', 'false');
                const restText = (textNode.nodeValue || '').slice(range.startOffset);
                todo.innerHTML = '<input type="checkbox" /> <span class="nv-todo-text"></span>';
                const span = todo.querySelector('.nv-todo-text')!;
                if (restText) {
                  span.textContent = restText;
                } else {
                  span.innerHTML = '<br>';
                }
                blockEl.replaceWith(todo);
                const nextRange = document.createRange();
                nextRange.setStart(span, 0);
                nextRange.collapse(true);
                sel.removeAllRanges();
                sel.addRange(nextRange);
                emitContentChange();
                return;
              }
            }
          }
        }
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const anchor = sel.anchorNode;
      const el = anchor instanceof HTMLElement ? anchor : anchor?.parentElement;
      const todoRow = el?.closest('.nv-todo');
      if (todoRow) {
        e.preventDefault();
        const textSpan = todoRow.querySelector('.nv-todo-text');
        const currentText = textSpan?.textContent?.trim() || '';
        if (!currentText) {
          // Exit checklist on empty line
          const p = document.createElement('p');
          p.innerHTML = '<br>';
          todoRow.replaceWith(p);
          const range = document.createRange();
          range.setStart(p, 0);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        } else {
          const nextTodo = document.createElement('div');
          nextTodo.className = 'nv-todo';
          nextTodo.setAttribute('data-checked', 'false');
          nextTodo.innerHTML = '<input type="checkbox" /> <span class="nv-todo-text"><br></span>';
          todoRow.after(nextTodo);
          const nextSpan = nextTodo.querySelector('.nv-todo-text');
          if (nextSpan) {
            const range = document.createRange();
            range.setStart(nextSpan, 0);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
        emitContentChange();
      }
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLDivElement>) {
    const html = e.clipboardData.getData('text/html');
    if (html) {
      e.preventDefault();
      const safe = sanitizeHtml(html);
      document.execCommand('insertHTML', false, safe);
      emitContentChange();
    }
  }

  function handleAddLink(e: React.FormEvent) {
    e.preventDefault();
    const rawUrl = linkUrl.trim();
    if (!rawUrl) return;
    let validUrl = rawUrl;
    if (!/^https?:\/\//i.test(validUrl) && !/^mailto:/i.test(validUrl)) {
      validUrl = `https://${validUrl}`;
    }
    try {
      const parsed = new URL(validUrl);
      if (!['http:', 'https:', 'mailto:'].includes(parsed.protocol)) {
        setEditorError('Use apenas links http://, https:// ou mailto:.');
        return;
      }
      const label = (linkText.trim() || parsed.href)
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const safeHref = parsed.href.replace(/"/g, '&quot;');
      editorRef.current?.focus();
      document.execCommand(
        'insertHTML',
        false,
        `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${label}</a>`
      );
      emitContentChange();
      setLinkUrl('');
      setLinkText('');
      setShowLinkPopover(false);
      setEditorError(null);
    } catch {
      setEditorError('URL inválida.');
    }
  }

  function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setEditorError('Selecione um arquivo de imagem válido.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setEditorError('Imagem muito grande. Máximo de 5 MB antes da compressão.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string' || !reader.result.startsWith('data:image/')) return;
      const img = new Image();
      img.onload = () => {
        const maxW = 1000;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/jpeg', 0.78);
        if (compressed.length > 180_000) {
          setEditorError('Imagem ainda excede o limite de armazenamento da nota após compressão.');
          return;
        }
        editorRef.current?.focus();
        const safeAlt = file.name.replace(/"/g, '');
        document.execCommand('insertHTML', false, `<img src="${compressed}" alt="${safeAlt}" />`);
        emitContentChange();
        setEditorError(null);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function handleAddTag(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newTag.trim().replace(/^#/, '').slice(0, 40);
    if (!cleaned || !note) return;
    if (!note.tags.includes(cleaned)) {
      onUpdateNote(note.id, { tags: [...note.tags, cleaned] });
    }
    setNewTag('');
  }

  function handleRemoveTag(tagToRemove: string) {
    if (!note) return;
    onUpdateNote(note.id, { tags: note.tags.filter((t) => t !== tagToRemove) });
  }

  function triggerDownload(filename: string, content: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setShowExportMenu(false);
  }

  function handleExportMarkdown() {
    if (!note) return;
    const safeTitle = (note.title || 'nota').replace(/[^a-z0-9\-_]+/gi, '-').toLowerCase();
    const md = htmlToMarkdown(
      note.title || 'Nota sem título',
      note.contentHtml,
      note.tags,
      currentNotebook?.name || 'Geral'
    );
    triggerDownload(`${safeTitle}.md`, md, 'text/markdown;charset=utf-8');
  }

  function handleExportHtml() {
    if (!note) return;
    const safeTitle = (note.title || 'nota').replace(/[^a-z0-9\-_]+/gi, '-').toLowerCase();
    const escapedTitle = (note.title || 'Nota sem título').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const docHtml = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>${escapedTitle}</title>
<style>body{font-family:system-ui,sans-serif;max-width:760px;margin:3rem auto;padding:0 1.5rem;line-height:1.7;color:#0f172a}h1,h2,h3{line-height:1.25}blockquote{border-left:3px solid #cbd5e1;padding-left:1rem;color:#475569}pre{background:#0f172a;color:#e2e8f0;padding:1rem;border-radius:8px;overflow:auto}</style>
</head>
<body>
<h1>${escapedTitle}</h1>
${sanitizeHtml(note.contentHtml)}
</body>
</html>`;
    triggerDownload(`${safeTitle}.html`, docHtml, 'text/html;charset=utf-8');
  }

  async function handleCopyPlainText() {
    if (!note) return;
    try {
      await navigator.clipboard.writeText(`${note.title}\n\n${note.contentText}`);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      setEditorError('Não foi possível copiar para a área de transferência.');
    }
    setShowExportMenu(false);
  }

  async function handleCopyRichHtml() {
    if (!note) return;
    const escapedTitle = (note.title || 'Nota sem título')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const htmlPayload = `<h1>${escapedTitle}</h1>${sanitizeHtml(note.contentHtml)}`;
    const plainPayload = `${note.title}\n\n${note.contentText}`;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const item = new ClipboardItem({
          'text/html': new Blob([htmlPayload], { type: 'text/html' }),
          'text/plain': new Blob([plainPayload], { type: 'text/plain' }),
        });
        await navigator.clipboard.write([item]);
      } else {
        await navigator.clipboard.writeText(plainPayload);
      }
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      setEditorError('Não foi possível copiar com formatação neste navegador.');
    }
    setShowExportMenu(false);
  }

  async function handleSendByEmail() {
    if (!note) return;
    setShowExportMenu(false);
    const result = await sendNoteByEmail(
      note,
      currentNotebook?.name || 'Geral',
      userEmail || ''
    );
    if (result.usedClipboardFallback) {
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 3500);
    }
  }

  const saveLabel =
    saveState === 'saving'
      ? 'Salvando...'
      : saveState === 'offline'
      ? 'Salvo localmente (offline)'
      : 'Salvo';

  const dueBadge = getDueDateStatus(note.dueDate);

  return (
    <main className="relative flex-1 flex flex-col h-full min-w-0 bg-white dark:bg-slate-950 print:h-auto print:overflow-visible print:bg-white print:text-slate-900">
      {/* Top Breadcrumb & Actions Bar */}
      <header className="flex items-center justify-between gap-4 px-4 sm:px-6 h-14 border-b border-slate-200 dark:border-slate-800 shrink-0 print:hidden">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onMobileBack}
            aria-label="Voltar para lista de notas"
            className="p-1.5 -ml-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 md:hidden shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <select
            value={note.notebookId}
            disabled={!canEdit}
            onChange={(e) => onUpdateNote(note.id, { notebookId: e.target.value })}
            aria-label="Caderno da nota"
            className="text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-emerald-600 max-w-[180px] truncate disabled:opacity-80"
          >
            {notebooks.map((nb) => (
              <option key={nb.id} value={nb.id}>
                {nb.name}
              </option>
            ))}
          </select>

          <span className="hidden sm:inline text-xs text-slate-400" aria-hidden="true">
            /
          </span>
          <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
            {!canEdit && !note.isTrashed ? 'Protegida (somente leitura)' : saveLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 relative">
          {!note.isTrashed && (
            <button
              type="button"
              onClick={() => {
                const next = !isEditing;
                onSetEditing(next);
                if (!next) {
                  setShowLinkPopover(false);
                } else {
                  requestAnimationFrame(() => editorRef.current?.focus());
                }
              }}
              title={isEditing ? 'Bloquear edição para proteger a nota' : 'Desbloquear para editar'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                isEditing
                  ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white'
                  : 'border-emerald-600/60 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/60 dark:text-emerald-300 dark:hover:bg-emerald-950/40'
              }`}
            >
              {isEditing ? (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Bloquear</span>
                </>
              ) : (
                <>
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </>
              )}
            </button>
          )}

          {!note.isTrashed && (
            <button
              type="button"
              onClick={() => onUpdateNote(note.id, { isPinned: !note.isPinned })}
              title={note.isPinned ? 'Desafixar nota do topo' : 'Fixar nota no topo'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                note.isPinned
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
              }`}
            >
              <Pin
                className={`w-3.5 h-3.5 ${
                  note.isPinned ? 'fill-emerald-600 text-emerald-600 dark:fill-emerald-400 dark:text-emerald-400' : ''
                }`}
              />
              <span className="hidden lg:inline">{note.isPinned ? 'Fixada' : 'Fixar'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleFocusMode}
            title={isFocusMode ? 'Mostrar painéis laterais' : 'Modo Foco (tela inteira)'}
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              isFocusMode
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
            }`}
          >
            {isFocusMode ? (
              <PanelLeftOpen className="w-3.5 h-3.5" />
            ) : (
              <PanelLeftClose className="w-3.5 h-3.5" />
            )}
            <span className="hidden xl:inline">{isFocusMode ? 'Painéis' : 'Foco'}</span>
          </button>

          <button
            type="button"
            onClick={togglePageWidth}
            title={pageWidth === 'full' ? 'Centralizar coluna de leitura' : 'Ajustar texto à largura total'}
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              pageWidth === 'centered'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
            }`}
          >
            {pageWidth === 'centered' ? (
              <Maximize2 className="w-3.5 h-3.5" />
            ) : (
              <Minimize2 className="w-3.5 h-3.5" />
            )}
            <span className="hidden xl:inline">{pageWidth === 'centered' ? 'Ajustar' : 'Centralizar'}</span>
          </button>

          <button
            type="button"
            onClick={cycleFontSize}
            title={`Tamanho da fonte: ${fontSize === 'sm' ? 'Pequena' : fontSize === 'md' ? 'Média' : 'Grande'} (clique para alternar)`}
            aria-label="Alternar tamanho da fonte"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            <Type className="w-3.5 h-3.5" />
            <span className="font-mono text-[11px]">
              {fontSize === 'sm' ? 'P' : fontSize === 'md' ? 'M' : 'G'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowFindBar((v) => {
                const next = !v;
                if (next) {
                  requestAnimationFrame(() => {
                    findInputRef.current?.focus();
                    findInputRef.current?.select();
                  });
                }
                return next;
              });
            }}
            title="Buscar e substituir na nota (Ctrl+F)"
            aria-label="Buscar na nota"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              showFindBar
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          {headings.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowTocMenu((v) => !v)}
                title="Índice rápido dos títulos da nota"
                aria-label="Índice da nota"
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  showTocMenu
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                }`}
              >
                <ListTree className="w-3.5 h-3.5" />
              </button>
              {showTocMenu && (
                <div className="absolute right-0 mt-1.5 w-60 max-h-72 overflow-y-auto rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg py-1.5 z-30">
                  <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Índice da nota
                  </div>
                  {headings.map((h) => (
                    <button
                      key={`${h.occurrence}-${h.text}`}
                      type="button"
                      onClick={() => jumpToHeading(h.occurrence)}
                      className={`w-full text-left py-1.5 pr-3 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 truncate ${
                        h.level === 1 ? 'pl-3 font-semibold' : h.level === 2 ? 'pl-5' : 'pl-7 text-slate-500'
                      }`}
                    >
                      {h.text}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => onUpdateNote(note.id, { isFavorite: !note.isFavorite })}
            title={note.isFavorite ? 'Remover dos favoritos' : 'Favoritar nota'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              note.isFavorite
                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${note.isFavorite ? 'fill-amber-500 text-amber-500' : ''}`} />
            <span className="hidden lg:inline">{note.isFavorite ? 'Favorita' : 'Favoritar'}</span>
          </button>

          <button
            type="button"
            onClick={handleSendByEmail}
            title="Enviar nota por e-mail"
            aria-label="Enviar nota por e-mail"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            <Mail className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">E-mail</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            title="Imprimir ou salvar em PDF"
            aria-label="Imprimir ou salvar em PDF"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Imprimir</span>
          </button>

          {/* Export Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowExportMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{copiedNotice ? 'Copiado!' : 'Exportar'}</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
            {showExportMenu && (
              <div className="absolute right-0 mt-1.5 w-56 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg py-1 z-30">
                <button
                  type="button"
                  onClick={handleSendByEmail}
                  className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                >
                  <Mail className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Enviar por e-mail</span>
                </button>
                {!note.isTrashed && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      onDuplicateNote(note.id);
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                  >
                    <Copy className="w-3.5 h-3.5 opacity-70 shrink-0" />
                    <span>Duplicar nota</span>
                  </button>
                )}
                {!note.isTrashed && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      setVersionsList(loadNoteVersions(note.id));
                      setShowVersionsBar((v) => !v);
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                  >
                    <History className="w-3.5 h-3.5 opacity-70 shrink-0" />
                    <span>Histórico de versões</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Baixar Markdown (.md)
                </button>
                <button
                  type="button"
                  onClick={handleExportHtml}
                  className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Baixar HTML (.html)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    window.print();
                  }}
                  className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Imprimir / Salvar em PDF
                </button>
                <button
                  type="button"
                  onClick={handleCopyRichHtml}
                  className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Copiar com formatação
                </button>
                <button
                  type="button"
                  onClick={handleCopyPlainText}
                  className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Copiar texto simples
                </button>
              </div>
            )}
          </div>

          {!note.isTrashed ? (
            canEdit && (
              <button
                type="button"
                onClick={() => onMoveToTrash(note.id)}
                title="Mover para lixeira"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-red-600 hover:border-red-200 dark:hover:border-red-900 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Excluir</span>
              </button>
            )
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onRestoreFromTrash(note.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar</span>
              </button>
              {!confirmPermanentDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmPermanentDelete(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-red-300 text-red-700 dark:border-red-900 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 whitespace-nowrap shrink-0"
                >
                  <span>Apagar de vez</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onDeleteForever(note.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-red-600 text-white hover:bg-red-700 whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Confirmar</span>
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Read-Only Protection Banner */}
      {!note.isTrashed && !isEditing && (
        <div className="px-4 sm:px-6 py-2 bg-amber-50/80 dark:bg-amber-950/25 border-b border-amber-200/80 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-3 shrink-0 print:hidden">
          <span className="flex items-center gap-2 truncate">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Modo leitura ativado — texto protegido contra toques acidentais.</span>
          </span>
          <button
            type="button"
            onClick={() => {
              onSetEditing(true);
              requestAnimationFrame(() => editorRef.current?.focus());
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            <Pencil className="w-3 h-3" />
            <span>Habilitar edição</span>
          </button>
        </div>
      )}

      {/* Trash Banner */}
      {note.isTrashed && (
        <div className="px-6 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2 shrink-0 print:hidden">
          <span>Esta nota está na Lixeira. Restaure-a para voltar a editar.</span>
        </div>
      )}

      {/* Formatting Toolbar (only visible when unlocked for editing) */}
      {canEdit && (
        <div className="relative flex items-center gap-1 px-4 sm:px-6 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 overflow-x-auto shrink-0 print:hidden">
          <ToolbarBtn onClick={() => runCommand('undo')} title="Desfazer">
            <Undo2 className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => runCommand('redo')} title="Refazer">
            <Redo2 className="w-4 h-4" />
          </ToolbarBtn>

          <Divider />

          <ToolbarBtn onClick={() => runCommand('formatBlock', 'H1')} title="Título 1">
            <Heading1 className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => runCommand('formatBlock', 'H2')} title="Título 2">
            <Heading2 className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => runCommand('formatBlock', 'P')} title="Parágrafo normal">
            <span className="text-xs font-semibold px-0.5">P</span>
          </ToolbarBtn>

          <Divider />

          <ToolbarBtn onClick={() => runCommand('bold')} title="Negrito (Ctrl+B)">
            <Bold className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => runCommand('italic')} title="Itálico (Ctrl+I)">
            <Italic className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => runCommand('underline')} title="Sublinhado (Ctrl+U)">
            <Underline className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => runCommand('strikeThrough')} title="Tachado">
            <Strikethrough className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn
            onClick={() => setShowHighlightBar((v) => !v)}
            title="Marca-texto (destacar texto)"
          >
            <Highlighter className="w-4 h-4" />
          </ToolbarBtn>

          <Divider />

          <ToolbarBtn onClick={() => runCommand('justifyLeft')} title="Alinhar à esquerda">
            <AlignLeft className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => runCommand('justifyCenter')} title="Centralizar texto">
            <AlignCenter className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => runCommand('justifyRight')} title="Alinhar à direita">
            <AlignRight className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => runCommand('justifyFull')} title="Justificar texto">
            <AlignJustify className="w-4 h-4" />
          </ToolbarBtn>

          <Divider />

          <ToolbarBtn onClick={() => runCommand('insertUnorderedList')} title="Lista com marcadores">
            <List className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => runCommand('insertOrderedList')} title="Lista numerada">
            <ListOrdered className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={insertChecklistItem} title="Lista de tarefas (Checklist)">
            <CheckSquare className="w-4 h-4" />
          </ToolbarBtn>
          {note.hasChecklist && (
            <>
              <ToolbarBtn
                onClick={sortChecklistCompletedToBottom}
                title="Mover tarefas concluídas para o final"
              >
                <ArrowDownWideNarrow className="w-4 h-4" />
              </ToolbarBtn>
              <ToolbarBtn
                onClick={clearCompletedChecklistItems}
                title="Remover tarefas concluídas"
              >
                <ListX className="w-4 h-4" />
              </ToolbarBtn>
            </>
          )}

          <Divider />

          <ToolbarBtn onClick={() => runCommand('formatBlock', 'BLOCKQUOTE')} title="Citação">
            <Quote className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={insertCodeBlock} title="Bloco de código">
            <Code2 className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => runCommand('insertHorizontalRule')} title="Linha divisória">
            <Minus className="w-4 h-4" />
          </ToolbarBtn>

          <Divider />

          <ToolbarBtn
            onClick={() => setShowTableBar((v) => !v)}
            title="Inserir tabela"
          >
            <Table2 className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn
            onClick={() => setShowLinkPopover((v) => !v)}
            title="Inserir link"
          >
            <Link2 className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn
            onClick={() => fileInputRef.current?.click()}
            title="Inserir imagem do dispositivo"
          >
            <ImagePlus className="w-4 h-4" />
          </ToolbarBtn>

          <Divider />

          <ToolbarBtn onClick={insertTimestamp} title="Inserir data e hora atual">
            <Clock className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={clearFormatting} title="Limpar formatação do texto selecionado">
            <RemoveFormatting className="w-4 h-4" />
          </ToolbarBtn>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            className="hidden"
          />
        </div>
      )}

      {/* Inline In-Note Find & Replace Bar */}
      {showFindBar && (
        <div className="flex flex-wrap items-center gap-2 px-4 sm:px-6 py-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs shrink-0 print:hidden">
          <div className="flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              ref={findInputRef}
              type="text"
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  refreshFindHighlights(findIndex + (e.shiftKey ? -1 : 1), true);
                } else if (e.key === 'Escape') {
                  setShowFindBar(false);
                }
              }}
              placeholder="Localizar na nota..."
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-44 focus:outline-none focus:border-emerald-600"
            />
            <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 min-w-[40px] text-center">
              {findTotal > 0 ? `${findIndex + 1}/${findTotal}` : '0/0'}
            </span>
            <button
              type="button"
              disabled={findTotal === 0}
              onClick={() => refreshFindHighlights(findIndex - 1, true)}
              title="Anterior"
              className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={findTotal === 0}
              onClick={() => refreshFindHighlights(findIndex + 1, true)}
              title="Próximo"
              className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>

          {canEdit && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                value={replaceQuery}
                onChange={(e) => setReplaceQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setShowFindBar(false);
                }}
                placeholder="Substituir por..."
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-40 focus:outline-none focus:border-emerald-600"
              />
              <button
                type="button"
                disabled={findTotal === 0}
                onClick={handleReplaceCurrent}
                className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-800 font-medium disabled:opacity-40"
              >
                Substituir
              </button>
              <button
                type="button"
                disabled={findTotal === 0}
                onClick={handleReplaceAll}
                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-40"
              >
                Tudo
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowFindBar(false)}
            aria-label="Fechar busca"
            className="ml-auto p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline Table Picker Bar */}
      {canEdit && showTableBar && (
        <div className="flex flex-wrap items-center gap-2 px-4 sm:px-6 py-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs shrink-0 print:hidden">
          <span className="text-slate-500 dark:text-slate-400 font-medium">Tabela:</span>
          {[
            { r: 3, c: 2, label: '3×2' },
            { r: 4, c: 3, label: '4×3' },
            { r: 4, c: 4, label: '4×4' },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                insertTable(preset.r, preset.c);
              }}
              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-emerald-500 font-medium"
            >
              {preset.label}
            </button>
          ))}
          <span className="text-slate-400">|</span>
          <label className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
            <span>Linhas</span>
            <input
              type="number"
              min={2}
              max={12}
              value={tableRows}
              onChange={(e) => setTableRows(Number(e.target.value) || 2)}
              className="w-12 px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-center"
            />
          </label>
          <label className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
            <span>Cols</span>
            <input
              type="number"
              min={1}
              max={8}
              value={tableCols}
              onChange={(e) => setTableCols(Number(e.target.value) || 2)}
              className="w-12 px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-center"
            />
          </label>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              insertTable(tableRows, tableCols);
            }}
            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
          >
            Inserir tabela
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              addRowToCurrentTable();
            }}
            className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            + Linha
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              addColumnToCurrentTable();
            }}
            className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            + Coluna
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              removeLastRowFromCurrentTable();
            }}
            className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 text-red-600 dark:text-red-400"
          >
            - Última linha
          </button>
        </div>
      )}

      {/* Inline Highlight Color Picker */}
      {canEdit && showHighlightBar && (
        <div className="flex flex-wrap items-center gap-2 px-4 sm:px-6 py-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs shrink-0 print:hidden">
          <span className="text-slate-500 dark:text-slate-400 font-medium">Marca-texto:</span>
          {HIGHLIGHT_OPTIONS.map((opt) => (
            <button
              key={opt.bg}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                applyHighlight(opt.bg);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-emerald-500"
            >
              <span className={`w-3 h-3 rounded-sm border border-black/15 ${opt.swatch}`} />
              <span>{opt.label}</span>
            </button>
          ))}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyHighlight(null);
            }}
            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            Remover destaque
          </button>
        </div>
      )}

      {/* Inline Link & Internal Note Link Popover */}
      {showLinkPopover && (
        <div className="flex flex-col gap-2 px-4 sm:px-6 py-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs shrink-0 print:hidden">
          <form onSubmit={handleAddLink} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://exemplo.com"
              autoFocus
              className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-56 focus:outline-none focus:border-emerald-600"
            />
            <input
              type="text"
              value={linkText}
              onChange={(e) => setLinkText(e.target.value)}
              placeholder="Texto do link (opcional)"
              className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-44 focus:outline-none focus:border-emerald-600"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded bg-emerald-600 text-white font-medium hover:bg-emerald-700"
            >
              Inserir URL
            </button>
            <button
              type="button"
              onClick={() => {
                setShowLinkPopover(false);
                setEditorError(null);
              }}
              className="px-2 py-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Cancelar
            </button>
          </form>

          {linkableNotes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">Ou vincular outra nota:</span>
              <select
                value={linkNoteId}
                onChange={(e) => setLinkNoteId(e.target.value)}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 max-w-xs"
              >
                <option value="">Escolha uma nota...</option>
                {linkableNotes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title.trim() || 'Nota sem título'}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!linkNoteId}
                onClick={() => linkNoteId && handleInsertNoteLink(linkNoteId)}
                className="px-2.5 py-1 rounded border border-emerald-600 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold disabled:opacity-40"
              >
                Vincular nota
              </button>
            </div>
          )}
        </div>
      )}

      {/* Local Version History Drawer */}
      {showVersionsBar && (
        <div className="px-4 sm:px-6 py-3 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs shrink-0 space-y-2 max-h-60 overflow-y-auto print:hidden">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-emerald-600" />
              <span>Histórico recente desta nota neste dispositivo</span>
            </span>
            <button
              type="button"
              onClick={() => setShowVersionsBar(false)}
              className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {versionsList.length === 0 ? (
            <p className="text-slate-500 dark:text-slate-400">
              Nenhuma versão anterior salva ainda. Conforme você edita a nota, cópias automáticas ficam guardadas aqui.
            </p>
          ) : (
            <div className="space-y-1.5">
              {versionsList.map((ver) => (
                <div
                  key={ver.id}
                  className="flex items-center justify-between gap-3 p-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {ver.title.trim() || 'Nota sem título'}{' '}
                      <span className="font-mono font-normal text-[11px] text-slate-400 ml-1">
                        {formatFullDate(ver.savedAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {ver.contentText || 'Sem texto'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestoreSnapshot(ver)}
                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold whitespace-nowrap shrink-0"
                  >
                    Restaurar
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {editorError && (
        <div className="px-6 py-2 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between shrink-0 print:hidden">
          <span>{editorError}</span>
          <button type="button" onClick={() => setEditorError(null)} className="p-0.5">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Editable Document Area */}
      <div
        ref={scrollContainerRef}
        onScroll={(e) => {
          const top = e.currentTarget.scrollTop;
          setShowBackToTop(top > 240);
        }}
        className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 print:overflow-visible print:p-0"
      >
        <div className={pageWidth === 'centered' ? 'max-w-3xl mx-auto print:max-w-none' : 'w-full'}>
          <input
            type="text"
            value={note.title}
            readOnly={!canEdit}
            disabled={note.isTrashed}
            onChange={(e) => onUpdateNote(note.id, { title: e.target.value })}
            placeholder="Título da nota"
            className="w-full font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white print:text-slate-900 bg-transparent border-none focus:outline-none placeholder:text-slate-300 dark:placeholder:text-slate-700 mb-3"
          />

          {/* Interactive Tags & Due Date Bar */}
          <div className="flex flex-wrap items-center gap-2 pb-5 mb-6 border-b border-slate-200 dark:border-slate-800 print:border-slate-300">
            {note.tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 print:text-slate-700 bg-slate-100 dark:bg-slate-900 print:bg-slate-100 border border-slate-200 dark:border-slate-800 rounded-md px-2 py-0.5"
              >
                <span>#{tag}</span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    aria-label={`Remover etiqueta ${tag}`}
                    className="text-slate-400 hover:text-red-600 print:hidden"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}

            {canEdit && (
              <form onSubmit={handleAddTag} className="inline-flex items-center print:hidden">
                <input
                  type="text"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  placeholder="+ etiqueta"
                  className="text-xs text-slate-700 dark:text-slate-300 bg-transparent placeholder:text-slate-400 focus:outline-none w-24 focus:w-32 transition-all"
                />
              </form>
            )}

            {/* Due Date Reminder Control */}
            {!note.isTrashed && (canEdit || note.dueDate) && (
              <div className="ml-auto flex items-center gap-1.5 text-xs print:hidden">
                <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                {canEdit ? (
                  <>
                    <input
                      type="date"
                      value={note.dueDate || ''}
                      onChange={(e) =>
                        onUpdateNote(note.id, {
                          dueDate: e.target.value ? e.target.value : null,
                        })
                      }
                      aria-label="Data de prazo ou lembrete"
                      className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] focus:outline-none focus:border-emerald-600"
                    />
                    {note.dueDate && (
                      <button
                        type="button"
                        onClick={() => onUpdateNote(note.id, { dueDate: null })}
                        title="Remover prazo"
                        aria-label="Remover prazo"
                        className="p-0.5 text-slate-400 hover:text-red-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </>
                ) : (
                  dueBadge && (
                    <span
                      className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                        dueBadge.tone === 'overdue'
                          ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                          : dueBadge.tone === 'today'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}
                    >
                      Prazo: {dueBadge.label}
                    </span>
                  )
                )}
              </div>
            )}
          </div>

          {/* Rich ContentEditable Surface */}
          <div
            ref={editorRef}
            contentEditable={canEdit}
            suppressContentEditableWarning
            onInput={emitContentChange}
            onClick={handleEditorClick}
            onKeyDown={handleEditorKeyDown}
            onPaste={handlePaste}
            className={`notaviva-editor nv-font-${fontSize} min-h-[380px] text-slate-800 dark:text-slate-200 print:text-slate-900`}
          />
        </div>
      </div>

      {/* Floating Back-to-Top Button for Long Notes */}
      {showBackToTop && (
        <button
          type="button"
          onClick={() => scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          title="Voltar ao topo da nota"
          className="absolute bottom-14 right-6 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-900/90 hover:bg-slate-900 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold shadow-lg transition-all print:hidden"
        >
          <ArrowUp className="w-3.5 h-3.5" />
          <span>Topo</span>
        </button>
      )}

      {/* Bottom Quiet Metadata Line */}
      <footer className="px-6 py-2.5 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2 shrink-0 print:hidden">
        <div className="flex items-center gap-2 font-mono tabular-nums">
          <span>Atualizada: {formatFullDate(note.updatedAt)}</span>
          <span aria-hidden="true">·</span>
          <span className="hidden sm:inline">Criada: {formatFullDate(note.createdAt)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
          {selectionStats && (
            <>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                Seleção: {selectionStats.words} pal. ({selectionStats.chars} car.)
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>{words} palavras</span>
          <span aria-hidden="true">·</span>
          <span>{chars} caracteres</span>
          <span aria-hidden="true">·</span>
          <span>{readMins} min leitura</span>
        </div>
      </footer>
    </main>
  );
};

function ToolbarBtn({
  onClick,
  title,
  children,
}: {
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onMouseDown={(e) => {
        e.preventDefault();
        onClick();
      }}
      title={title}
      aria-label={title}
      className="p-1.5 rounded-md text-slate-600 hover:text-slate-950 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 transition-colors shrink-0"
    >
      {children}
    </button>
  );
}

function Divider() {
  return <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1 shrink-0" />;
}
