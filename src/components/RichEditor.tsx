import {
  AlertTriangle,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUp,
  AudioLines,
  Bell,
  Bold,
  BrainCircuit,
  CalendarClock,
  CalendarPlus,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Clock,
  Code,
  Code2,
  Columns2,
  Copy,
  Download,
  Fingerprint,
  GitBranch,
  Hash,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  History,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  KeyRound,
  Languages,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  ListRestart,
  ListTree,
  ListX,
  Lock,
  Mail,
  Maximize2,
  MessageSquareWarning,
  Mic,
  MicOff,
  Minimize2,
  Minus,
  MoreHorizontal,
  Paintbrush,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  PenTool,
  Pencil,
  PictureInPicture2,
  Pin,
  Plus,
  Presentation,
  Printer,
  Quote,
  Redo2,
  RemoveFormatting,
  RotateCcw,
  ScanText,
  Search,
  Share2,
  ShieldCheck,
  Sigma,
  Smile,
  Square,
  Star,
  Strikethrough,
  Subscript,
  Superscript,
  Table2,
  Target,
  Trash2,
  Type,
  Underline,
  Undo2,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Note, Notebook, NotePriority, NoteRecurrence } from '../types';
import { sendNoteByEmail } from '../utils/emailExport';
import {
  hasBiometricEnrollment,
  hasBiometricNotePassword,
  saveBiometricNotePassword,
  unlockNotePasswordWithBiometrics,
} from '../utils/biometrics';
import {
  decryptNoteHtml,
  encryptNoteHtml,
  isNoteEncryptedHtml,
} from '../utils/noteCrypto';
import {
  exportNoteAsPng,
  exportStyledNoteHtml,
  loadNoteVersions,
  type NoteVersionSnapshot,
  recordNoteVersion,
  shiftDueDate,
  suggestTagsForNote,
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
import type { EditorFontFamily, EditorLineHeight } from '../utils/userPrefs';
import {
  CompareNotesModal,
  DrawingPadModal,
  MindMapModal,
  NOTE_BG_THEMES,
  SocialCountersModal,
  TranslateNoteModal,
  getNoteBgSurfaceClass,
} from './EditorToolsModals';
import { OcrExtractModal, ShareNoteModal } from './Category3Modals';
import { NoteRichPreviews } from './RichBlocksViewer';
import { PomodoroWidget } from './WorkspaceExtrasModals';

function formatGCalUtc(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

function buildGoogleCalendarUrl(note: Note): string {
  const title = note.title.trim() || 'Nota do NotaViva';
  const details = (note.contentText || '').trim().slice(0, 650);

  let dates = '';
  if (note.reminderAt) {
    const start = new Date(note.reminderAt);
    if (!Number.isNaN(start.getTime())) {
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      dates = `${formatGCalUtc(start)}/${formatGCalUtc(end)}`;
    }
  }

  if (!dates && note.dueDate) {
    const [y, m, d] = note.dueDate.split('-').map(Number);
    if (y && m && d) {
      const startDay = new Date(Date.UTC(y, m - 1, d));
      const nextDay = new Date(Date.UTC(y, m - 1, d + 1));
      const pad = (n: number) => String(n).padStart(2, '0');
      const fmt = (dt: Date) =>
        `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}`;
      dates = `${fmt(startDay)}/${fmt(nextDay)}`;
    }
  }

  if (!dates) {
    const now = new Date();
    const start = new Date(now.getTime() + 60 * 60 * 1000);
    start.setMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    dates = `${formatGCalUtc(start)}/${formatGCalUtc(end)}`;
  }

  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
    title
  )}&dates=${encodeURIComponent(dates)}&details=${encodeURIComponent(details)}`;
}

function formatReminderChip(reminderAt: string): { label: string; isDue: boolean } | null {
  const d = new Date(reminderAt);
  if (Number.isNaN(d.getTime())) return null;
  const label = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
  return { label, isDue: d.getTime() <= Date.now() };
}

interface RichEditorProps {
  note: Note | null;
  allNotes: Note[];
  notebooks: Notebook[];
  userEmail?: string | null;
  searchQuery?: string;
  saveState: 'saved' | 'saving' | 'offline';
  isEditing: boolean;
  isFocusMode: boolean;
  editorFontFamily: EditorFontFamily;
  editorLineHeight: EditorLineHeight;
  compactToolbar: boolean;
  spellcheck: boolean;
  typewriterScroll: boolean;
  simpleMode?: boolean;
  onToggleFocusMode: () => void;
  onSetEditing: (editing: boolean) => void;
  onSelectNote: (id: string) => void;
  onUpdateNote: (id: string, patch: Partial<Note>) => void;
  onMoveToTrash: (id: string) => void;
  onRestoreFromTrash: (id: string) => void;
  onDeleteForever: (id: string) => void;
  onCreateNote: () => void;
  onDuplicateNote: (id: string) => void;
  onSaveAsTemplate: (note: Note) => void;
  onOpenPresentation: () => void;
  onOpenEncryptModal: (mode: 'encrypt' | 'remove', note: Note, currentPlainHtml: string) => void;
  onOpenFloatingNote?: (noteId: string) => void;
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

const TEXT_COLOR_OPTIONS = [
  { label: 'Padrão', color: null },
  { label: 'Cinza', color: '#475569' },
  { label: 'Verde', color: '#059669' },
  { label: 'Azul', color: '#2563eb' },
  { label: 'Roxo', color: '#7c3aed' },
  { label: 'Âmbar', color: '#d97706' },
  { label: 'Vermelho', color: '#dc2626' },
];

const QUICK_EMOJIS = [
  '✅',
  '⚠️',
  '📌',
  '💡',
  '🎯',
  '🔥',
  '📅',
  '⭐',
  '📝',
  '🚀',
  '💬',
  '❤️',
  '→',
  '•',
  'R$',
  '€',
  '±',
  '≈',
];

const SLASH_COMMANDS = [
  { id: 'h1', label: 'Título 1', hint: 'Seção principal' },
  { id: 'h2', label: 'Título 2', hint: 'Subtítulo' },
  { id: 'h3', label: 'Título 3', hint: 'Tópico menor' },
  { id: 'todo', label: 'Checklist', hint: 'Caixa de tarefa' },
  { id: 'callout-info', label: 'Callout Nota', hint: 'Caixa informativa azul' },
  { id: 'callout-tip', label: 'Callout Dica', hint: 'Caixa verde de destaque' },
  { id: 'callout-warn', label: 'Callout Alerta', hint: 'Caixa amarela de atenção' },
  { id: 'accordion', label: 'Bloco expansível', hint: 'Seção recolhível' },
  { id: 'table', label: 'Tabela 3×3', hint: 'Grade editável' },
  { id: 'code', label: 'Bloco de código', hint: 'Monoespaçado escuro' },
  { id: 'mermaid', label: 'Diagrama Mermaid', hint: 'Fluxograma automático' },
  { id: 'math', label: 'Fórmula LaTeX', hint: 'Equação matemática' },
  { id: 'draw', label: 'Desenho à mão', hint: 'Quadro para desenhar' },
  { id: 'ocr', label: 'Ler texto de imagem (OCR)', hint: 'Extrair texto de foto ou print' },
  { id: 'attach', label: 'Anexar arquivo', hint: 'PDF, documento ou texto' },
  { id: 'hr', label: 'Linha divisória', hint: 'Separador horizontal' },
] as const;

export const RichEditor: React.FC<RichEditorProps> = ({
  note,
  allNotes,
  notebooks,
  userEmail,
  searchQuery = '',
  saveState,
  isEditing,
  isFocusMode,
  editorFontFamily,
  editorLineHeight,
  compactToolbar,
  spellcheck,
  typewriterScroll,
  simpleMode = false,
  onToggleFocusMode,
  onSetEditing,
  onSelectNote,
  onUpdateNote,
  onMoveToTrash,
  onRestoreFromTrash,
  onDeleteForever,
  onCreateNote,
  onDuplicateNote,
  onSaveAsTemplate,
  onOpenPresentation,
  onOpenEncryptModal,
  onOpenFloatingNote,
  onMobileBack,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const lastLoadedNoteIdRef = useRef<string | null>(null);
  const lastLoadedUpdatedAtRef = useRef<string | null>(null);
  const lastEmittedHtmlRef = useRef<string | null>(null);
  const selectedImgRef = useRef<HTMLImageElement | null>(null);
  const activeTodoRowRef = useRef<HTMLElement | null>(null);
  const hoveredPreRef = useRef<HTMLPreElement | null>(null);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const sessionPasswordMapRef = useRef<Map<string, string>>(new Map());

  const [newTag, setNewTag] = useState('');
  const [showLinkPopover, setShowLinkPopover] = useState(false);
  const [linkNoteId, setLinkNoteId] = useState('');
  const [linkAsCard, setLinkAsCard] = useState(false);
  const [showHighlightBar, setShowHighlightBar] = useState(false);
  const [showTextColorBar, setShowTextColorBar] = useState(false);
  const [showCalloutBar, setShowCalloutBar] = useState(false);
  const [showEmojiBar, setShowEmojiBar] = useState(false);
  const [showMoreTools, setShowMoreTools] = useState(false);
  // Barra de formatação em fileira única rolável: setinhas ‹ › só aparecem
  // quando há ferramenta escondida daquele lado.
  const toolbarScrollRef = useRef<HTMLDivElement | null>(null);
  const toolbarCleanupRef = useRef<(() => void) | null>(null);
  const toolbarDragRef = useRef<{ startX: number; startScroll: number; moved: boolean } | null>(null);
  const suppressToolbarClickRef = useRef(false);
  const [toolbarCanScrollLeft, setToolbarCanScrollLeft] = useState(false);
  const [toolbarCanScrollRight, setToolbarCanScrollRight] = useState(false);
  const updateToolbarArrows = useCallback(() => {
    const el = toolbarScrollRef.current;
    if (!el) return;
    setToolbarCanScrollLeft(el.scrollLeft > 4);
    setToolbarCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
  }, []);
  const setToolbarScrollRef = useCallback(
    (el: HTMLDivElement | null) => {
      toolbarCleanupRef.current?.();
      toolbarCleanupRef.current = null;
      toolbarScrollRef.current = el;
      if (!el) return;
      const update = () => {
        setToolbarCanScrollLeft(el.scrollLeft > 4);
        setToolbarCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
      };
      update();
      requestAnimationFrame(update);
      const resizeObserver = new ResizeObserver(update);
      resizeObserver.observe(el);
      // Roda do mouse sobre a barra rola de lado (só quando há o que rolar).
      const onWheel = (event: WheelEvent) => {
        if (el.scrollWidth <= el.clientWidth + 2) return;
        const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
        if (!delta) return;
        event.preventDefault();
        el.scrollLeft += delta;
      };
      el.addEventListener('wheel', onWheel, { passive: false });
      el.addEventListener('scroll', update, { passive: true });
      toolbarCleanupRef.current = () => {
        resizeObserver.disconnect();
        el.removeEventListener('wheel', onWheel);
        el.removeEventListener('scroll', update);
      };
    },
    []
  );
  useEffect(() => {
    updateToolbarArrows();
  });
  void compactToolbar;
  const [showTableBar, setShowTableBar] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [showFindBar, setShowFindBar] = useState(false);
  const [showTocMenu, setShowTocMenu] = useState(false);
  const [showVersionsBar, setShowVersionsBar] = useState(false);
  const [versionsList, setVersionsList] = useState<NoteVersionSnapshot[]>([]);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [selectionStats, setSelectionStats] = useState<{ words: number; chars: number } | null>(null);
  const [currentBlockLabel, setCurrentBlockLabel] = useState('P');
  const [currentFontSize, setCurrentFontSize] = useState('12');
  const savedRangeRef = useRef<Range | null>(null);
  const [selectedImgWidth, setSelectedImgWidth] = useState<string | null>(null);
  const [activeTodoText, setActiveTodoText] = useState<string | null>(null);
  const [moveTodoTargetId, setMoveTodoTargetId] = useState('');
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const [splitNoteId, setSplitNoteId] = useState<string | null>(null);
  const [showWordGoalInput, setShowWordGoalInput] = useState(false);
  const [wordGoalDraft, setWordGoalDraft] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isDictating, setIsDictating] = useState(false);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [audioSeconds, setAudioSeconds] = useState(0);
  const [decryptedSessionMap, setDecryptedSessionMap] = useState<Record<string, string>>({});
  const [unlockPwInput, setUnlockPwInput] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [rememberBioOnUnlock, setRememberBioOnUnlock] = useState(false);
  const [preCopyPos, setPreCopyPos] = useState<{ top: number; right: number } | null>(null);
  const [preCopied, setPreCopied] = useState(false);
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
  const [showBgColorBar, setShowBgColorBar] = useState(false);
  const [showDrawingModal, setShowDrawingModal] = useState(false);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [showMindMapModal, setShowMindMapModal] = useState(false);
  const [showSocialModal, setShowSocialModal] = useState(false);
  const [showTranslateModal, setShowTranslateModal] = useState(false);
  const [showOcrModal, setShowOcrModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [pendingRemoteConflict, setPendingRemoteConflict] = useState<{
    contentHtml: string;
    updatedAt: string;
  } | null>(null);
  const [toolSelectionSnapshot, setToolSelectionSnapshot] = useState('');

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

  // Global search highlight inside open note via CSS Custom Highlight API
  useEffect(() => {
    const g = globalThis as unknown as {
      CSS?: {
        highlights?: {
          set: (k: string, h: unknown) => void;
          delete: (k: string) => void;
        };
      };
      Highlight?: new (...ranges: Range[]) => unknown;
    };
    g.CSS?.highlights?.delete('nv-search-match');
    const q = searchQuery.trim();
    if (!q || !note || !g.CSS?.highlights || !g.Highlight) return;
    const matches = collectFindMatches(q);
    if (matches.length === 0) return;
    const ranges = matches.slice(0, 80).map((m) => {
      const r = document.createRange();
      r.setStart(m.node, m.start);
      r.setEnd(m.node, m.end);
      return r;
    });
    g.CSS.highlights.set('nv-search-match', new g.Highlight(...ranges));
    return () => {
      g.CSS?.highlights?.delete('nv-search-match');
    };
  }, [searchQuery, note?.id, note?.contentHtml, collectFindMatches]);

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

  // Cleanup speech/dictation/audio recording on unmount or note change
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setIsSpeaking(false);
      speechRecRef.current?.stop();
      setIsDictating(false);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (audioTimerRef.current) {
        clearInterval(audioTimerRef.current);
        audioTimerRef.current = null;
      }
      setIsRecordingAudio(false);
    };
  }, [note?.id]);

  // Track text selection stats, active block format & checklist context
  useEffect(() => {
    function onSelectionChange() {
      const el = editorRef.current;
      const sel = window.getSelection();
      if (!el || !sel || !sel.rangeCount) {
        setSelectionStats(null);
        return;
      }
      const anchor = sel.anchorNode;
      if (!anchor || !el.contains(anchor)) {
        setSelectionStats(null);
        activeTodoRowRef.current = null;
        setActiveTodoText(null);
        return;
      }

      const anchorEl = anchor instanceof HTMLElement ? anchor : anchor.parentElement;
      const todoRow = anchorEl?.closest<HTMLElement>('.nv-todo') ?? null;
      if (todoRow) {
        activeTodoRowRef.current = todoRow;
        const txt = todoRow.querySelector('.nv-todo-text')?.textContent?.trim() || 'Tarefa';
        setActiveTodoText(txt);
      } else {
        activeTodoRowRef.current = null;
        setActiveTodoText(null);
      }

      const blockEl = anchorEl?.closest('h1, h2, h3, blockquote, pre, p, li, div');
      const tag = blockEl?.tagName.toUpperCase() || 'P';
      if (tag === 'H1' || tag === 'H2' || tag === 'H3') {
        setCurrentBlockLabel(tag);
      } else if (tag === 'BLOCKQUOTE') {
        setCurrentBlockLabel('Citação');
      } else if (tag === 'PRE') {
        setCurrentBlockLabel('Código');
      } else {
        setCurrentBlockLabel('P');
      }

      try {
        savedRangeRef.current = sel.getRangeAt(0).cloneRange();
      } catch {
        // Seleção transitória; mantém a anterior.
      }
      const sizeOf = (node: Node | null) => {
        const element = node instanceof HTMLElement ? node : node?.parentElement;
        if (!element) return null;
        const px = Number.parseFloat(window.getComputedStyle(element).fontSize);
        return Number.isFinite(px) ? Math.round(px * 0.75) : null;
      };
      if (sel.isCollapsed) {
        const size = sizeOf(anchor);
        if (size) setCurrentFontSize(String(size));
      } else {
        const range = sel.getRangeAt(0);
        const sizes = new Set<number>();
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let textNode = walker.nextNode();
        while (textNode) {
          if ((textNode.textContent || '').trim() && range.intersectsNode(textNode)) {
            const size = sizeOf(textNode);
            if (size) sizes.add(size);
          }
          textNode = walker.nextNode();
        }
        setCurrentFontSize(sizes.size === 1 ? String([...sizes][0]) : '');
      }

      if (sel.isCollapsed) {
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

  const isNoteEncrypted = note ? isNoteEncryptedHtml(note.contentHtml) : false;
  const sessionDecryptedHtml = note && isNoteEncrypted ? decryptedSessionMap[note.id] || null : null;
  const isSealedEncryptedView = Boolean(note && isNoteEncrypted && !sessionDecryptedHtml);
  const effectiveContentHtml = note
    ? sessionDecryptedHtml ?? (note.contentHtml || '<p></p>')
    : '<p></p>';

  // Sync editor DOM when switching note, decrypting in session, or receiving external sync update
  useEffect(() => {
    const el = editorRef.current;
    if (!el || !note) {
      lastLoadedNoteIdRef.current = null;
      lastLoadedUpdatedAtRef.current = null;
      lastEmittedHtmlRef.current = null;
      setPendingRemoteConflict(null);
      return;
    }

    if (isNoteEncryptedHtml(note.contentHtml) && !decryptedSessionMap[note.id]) {
      lastLoadedNoteIdRef.current = note.id;
      lastLoadedUpdatedAtRef.current = note.updatedAt;
      lastEmittedHtmlRef.current = null;
      setPendingRemoteConflict(null);
      setUnlockPwInput('');
      setUnlockError(null);
      return;
    }

    const htmlToLoad = decryptedSessionMap[note.id] || note.contentHtml || '<p></p>';
    const sanitizedRemoteHtml = sanitizeHtml(htmlToLoad);
    const isDifferentNote = lastLoadedNoteIdRef.current !== note.id;
    const isEditorFocused = document.activeElement === el;
    const currentDomHtml = sanitizeHtml(el.innerHTML);
    const isRemoteChange =
      !isDifferentNote &&
      lastLoadedUpdatedAtRef.current !== note.updatedAt &&
      sanitizedRemoteHtml !== lastEmittedHtmlRef.current &&
      sanitizedRemoteHtml !== currentDomHtml;

    if (!isDifferentNote && isEditorFocused && isRemoteChange) {
      setPendingRemoteConflict({
        contentHtml: sanitizedRemoteHtml,
        updatedAt: note.updatedAt,
      });
      return;
    }

    const isExternalUpdate =
      lastLoadedUpdatedAtRef.current !== note.updatedAt && !isEditorFocused;

    if (
      isDifferentNote ||
      isExternalUpdate ||
      (decryptedSessionMap[note.id] && el.innerHTML !== sanitizedRemoteHtml && !isEditorFocused)
    ) {
      el.innerHTML = sanitizedRemoteHtml;
      lastLoadedNoteIdRef.current = note.id;
      lastLoadedUpdatedAtRef.current = note.updatedAt;
      lastEmittedHtmlRef.current = sanitizedRemoteHtml;
      setPendingRemoteConflict(null);
      setConfirmPermanentDelete(false);
      setShowExportMenu(false);
      setShowLinkPopover(false);
      setShowHighlightBar(false);
      setShowTextColorBar(false);
      setShowCalloutBar(false);
      setShowEmojiBar(false);
      setShowTableBar(false);
      setShowTocMenu(false);
      setShowVersionsBar(false);
      setShowSlashMenu(false);
      setShowBgColorBar(false);
      setUnlockPwInput('');
      setUnlockError(null);
      setRememberBioOnUnlock(false);
      selectedImgRef.current = null;
      setSelectedImgWidth(null);
      setPreCopyPos(null);
      setEditorError(null);
      if (isDifferentNote && scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
        setShowBackToTop(false);
      }
    }
  }, [note, decryptedSessionMap]);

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

  const backlinkNotes = useMemo(() => {
    if (!note) return [];
    const markerHref = `nv-note:${note.id}`;
    const markerAttr = `data-note-id="${note.id}"`;
    return allNotes.filter(
      (n) =>
        !n.isTrashed &&
        n.id !== note.id &&
        (n.contentHtml.includes(markerHref) || n.contentHtml.includes(markerAttr))
    );
  }, [allNotes, note?.id]);

  const allUniqueTags = useMemo(() => {
    const set = new Set<string>();
    for (const n of allNotes) {
      if (n.isTrashed) continue;
      for (const t of n.tags) set.add(t);
    }
    return Array.from(set);
  }, [allNotes]);

  const tagSuggestions = useMemo(() => {
    if (!note) return [];
    return suggestTagsForNote(note, allUniqueTags);
  }, [note, allUniqueTags]);

  const splitReferenceNote = useMemo(
    () => (splitNoteId && !simpleMode ? allNotes.find((n) => n.id === splitNoteId) ?? null : null),
    [allNotes, splitNoteId, simpleMode]
  );

  const visibleSlashCommands = useMemo(
    () =>
      simpleMode
        ? SLASH_COMMANDS.filter((c) =>
            ['h1', 'h2', 'h3', 'todo', 'table', 'ocr', 'hr'].includes(c.id)
          )
        : SLASH_COMMANDS,
    [simpleMode]
  );

  if (!note) {
    return (
      <main className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-white dark:bg-slate-950">
        <div className="max-w-sm space-y-3">
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
            Selecione ou crie uma nota
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Suas anotações ficam disponíveis offline no navegador, sincronizadas na nuvem e com histórico local.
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

  const canEdit = isEditing && !note.isTrashed && !note.isLocked && !isSealedEncryptedView;
  const currentNotebook = notebooks.find((nb) => nb.id === note.notebookId);
  const words = countWords(note.contentText);
  const chars = note.contentText.length;
  const readMins = readingTimeMinutes(words);
  const wordGoal = note.wordGoal && note.wordGoal > 0 ? note.wordGoal : null;
  const wordGoalPct = wordGoal ? Math.min(100, Math.round((words / wordGoal) * 100)) : 0;

  function emitContentChange() {
    const el = editorRef.current;
    if (!el || !note || !canEdit) return;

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

    el.querySelectorAll<HTMLElement>('.nv-math').forEach((mathEl) => {
      const cleanedTex = (mathEl.textContent || '').replace(/^\$\$|\$\$$/g, '').trim();
      mathEl.setAttribute('data-tex', cleanedTex);
    });

    const cleanHtml = sanitizeHtml(el.innerHTML);

    // If this note is E2E encrypted and temporarily unlocked in session memory,
    // keep edits strictly in memory until the user clicks "Salvar criptografado".
    if (isNoteEncrypted) {
      setDecryptedSessionMap((prev) => ({ ...prev, [note.id]: cleanHtml }));
      return;
    }

    const plain = htmlToPlainText(cleanHtml);
    const hasChecklist = cleanHtml.includes('type="checkbox"') || cleanHtml.includes("type='checkbox'");
    const updatedIso = new Date().toISOString();
    lastLoadedUpdatedAtRef.current = updatedIso;
    lastEmittedHtmlRef.current = cleanHtml;
    if (pendingRemoteConflict) {
      setPendingRemoteConflict(null);
    }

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

    if (typewriterScroll) {
      keepCaretCentered();
    }
  }

  function keepCaretCentered() {
    const container = scrollContainerRef.current;
    const sel = window.getSelection();
    if (!container || !sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!rect || rect.height === 0) return;
    const containerRect = container.getBoundingClientRect();
    const targetY = containerRect.top + containerRect.height * 0.45;
    const delta = rect.top - targetY;
    if (Math.abs(delta) > 48) {
      container.scrollBy({ top: delta, behavior: 'smooth' });
    }
  }

  function runCommand(command: string, value?: string) {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    el.focus();
    document.execCommand(command, false, value);
    emitContentChange();
  }

  function applyFontSizePt(value: string) {
    const el = editorRef.current;
    const size = Number(value);
    if (!el || !canEdit || !Number.isFinite(size) || size < 8 || size > 72) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;
    const saved = savedRangeRef.current;
    if (saved && el.contains(saved.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(saved.cloneRange());
    }
    if (!sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    if (!el.contains(range.commonAncestorContainer)) return;

    const span = document.createElement('span');
    span.style.fontSize = `${size}pt`;
    if (range.collapsed) {
      span.textContent = '\u200b';
      range.insertNode(span);
      const caret = document.createRange();
      caret.setStart(span.firstChild as Node, 1);
      caret.collapse(true);
      sel.removeAllRanges();
      sel.addRange(caret);
      savedRangeRef.current = caret.cloneRange();
    } else {
      const fragment = range.extractContents();
      fragment.querySelectorAll<HTMLElement>('*').forEach((child) => {
        child.style.removeProperty('font-size');
        if (!child.getAttribute('style')) child.removeAttribute('style');
        if (child.tagName === 'FONT') child.removeAttribute('size');
      });
      span.appendChild(fragment);
      range.insertNode(span);
      const nextRange = document.createRange();
      nextRange.selectNodeContents(span);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      savedRangeRef.current = nextRange.cloneRange();
    }
    setCurrentFontSize(String(size));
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

  function convertSelectionLinesToChecklist() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) {
      setEditorError('Selecione duas ou mais linhas de texto para converter em checklist.');
      return;
    }
    const text = sel.toString();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = lines
      .map(
        (line) =>
          `<div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">${esc(
            line
          )}</span></div>`
      )
      .join('');
    el.focus();
    document.execCommand('insertHTML', false, `${html}<p><br></p>`);
    emitContentChange();
  }

  function handleMoveActiveTodoToNote(targetNoteId: string) {
    const row = activeTodoRowRef.current;
    const target = linkableNotes.find((n) => n.id === targetNoteId);
    if (!row || !target || !note || !canEdit) return;
    const rowHtml = row.outerHTML;
    row.remove();
    emitContentChange();

    const appendedHtml = sanitizeHtml(`${target.contentHtml || '<p></p>'}${rowHtml}`);
    onUpdateNote(target.id, {
      contentHtml: appendedHtml,
      contentText: htmlToPlainText(appendedHtml),
      hasChecklist: true,
    });
    activeTodoRowRef.current = null;
    setActiveTodoText(null);
    setMoveTodoTargetId('');
  }

  function insertCodeBlock() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    el.focus();
    const html = '<pre><code>// bloco de código</code></pre><p><br></p>';
    document.execCommand('insertHTML', false, html);
    emitContentChange();
  }

  function insertMermaidBlock() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    el.focus();
    const html =
      '<pre class="nv-mermaid" data-lang="mermaid"><code>graph TD\n  A[Ideia] --&gt; B[Rascunho]\n  B --&gt; C[Concluído]</code></pre><p><br></p>';
    document.execCommand('insertHTML', false, html);
    emitContentChange();
  }

  function insertMathBlock() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    el.focus();
    const html = '<div class="nv-math" data-tex="E = mc^2">$$E = mc^2$$</div><p><br></p>';
    document.execCommand('insertHTML', false, html);
    emitContentChange();
  }

  async function handleUnlockEncryptedNote(e: React.FormEvent) {
    e.preventDefault();
    if (!note || !unlockPwInput) return;
    setIsUnlocking(true);
    setUnlockError(null);
    try {
      const decrypted = await decryptNoteHtml(note.contentHtml, unlockPwInput);
      const cleanDecrypted = sanitizeHtml(decrypted);
      sessionPasswordMapRef.current.set(note.id, unlockPwInput);
      if (rememberBioOnUnlock && hasBiometricEnrollment()) {
        await saveBiometricNotePassword(note.id, unlockPwInput).catch(() => {});
      }
      setDecryptedSessionMap((prev) => ({ ...prev, [note.id]: cleanDecrypted }));
      setUnlockPwInput('');
      setRememberBioOnUnlock(false);
      requestAnimationFrame(() => {
        if (editorRef.current) {
          editorRef.current.innerHTML = cleanDecrypted;
        }
      });
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Senha incorreta.');
    } finally {
      setIsUnlocking(false);
    }
  }

  async function handleBiometricUnlockNote() {
    if (!note) return;
    setIsUnlocking(true);
    setUnlockError(null);
    try {
      const savedPw = await unlockNotePasswordWithBiometrics(note.id);
      if (!savedPw) {
        setUnlockError('Nenhuma senha biométrica salva para esta nota neste aparelho.');
        return;
      }
      const decrypted = await decryptNoteHtml(note.contentHtml, savedPw);
      const cleanDecrypted = sanitizeHtml(decrypted);
      sessionPasswordMapRef.current.set(note.id, savedPw);
      setDecryptedSessionMap((prev) => ({ ...prev, [note.id]: cleanDecrypted }));
      requestAnimationFrame(() => {
        if (editorRef.current) {
          editorRef.current.innerHTML = cleanDecrypted;
        }
      });
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Falha na leitura biométrica.');
    } finally {
      setIsUnlocking(false);
    }
  }

  async function handleSaveAndSealEncryptedNote() {
    if (!note) return;
    const sessionPw = sessionPasswordMapRef.current.get(note.id);
    const plainHtml =
      editorRef.current && canEdit
        ? sanitizeHtml(editorRef.current.innerHTML)
        : sessionDecryptedHtml || '<p></p>';
    if (!sessionPw) {
      onOpenEncryptModal('encrypt', note, plainHtml);
      return;
    }
    const sealed = await encryptNoteHtml(plainHtml, sessionPw);
    onUpdateNote(note.id, {
      contentHtml: sealed,
      contentText: '🔒 Conteúdo protegido com criptografia AES-256-GCM.',
      hasChecklist: false,
    });
    setDecryptedSessionMap((prev) => {
      const next = { ...prev };
      delete next[note.id];
      return next;
    });
    onSetEditing(false);
  }

  function handleHideEncryptedNoteAgain() {
    if (!note) return;
    sessionPasswordMapRef.current.delete(note.id);
    setDecryptedSessionMap((prev) => {
      const next = { ...prev };
      delete next[note.id];
      return next;
    });
    onSetEditing(false);
  }

  async function handleToggleAudioRecording() {
    if (!canEdit) return;
    if (isRecordingAudio) {
      mediaRecorderRef.current?.stop();
      setIsRecordingAudio(false);
      if (audioTimerRef.current) {
        clearInterval(audioTimerRef.current);
        audioTimerRef.current = null;
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setEditorError('Gravação de áudio não suportada neste navegador ou dispositivo.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) =>
        MediaRecorder.isTypeSupported(m)
      );
      const recorder = new MediaRecorder(
        stream,
        preferredMime ? { mimeType: preferredMime, audioBitsPerSecond: 20_000 } : { audioBitsPerSecond: 20_000 }
      );
      audioChunksRef.current = [];
      let totalBytes = 0;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          totalBytes += ev.data.size;
          audioChunksRef.current.push(ev.data);
          if (totalBytes > 95_000 && recorder.state === 'recording') {
            recorder.stop();
          }
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (audioTimerRef.current) {
          clearInterval(audioTimerRef.current);
          audioTimerRef.current = null;
        }
        setIsRecordingAudio(false);

        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size === 0) return;

        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl.startsWith('data:audio/')) {
            setEditorError('Formato de áudio inválido.');
            return;
          }
          if (dataUrl.length > 150_000) {
            setEditorError('Áudio excedeu o limite seguro de armazenamento por nota (tente gravações até 35s).');
            return;
          }
          const mins = String(Math.floor(audioSeconds / 60)).padStart(2, '0');
          const secs = String(audioSeconds % 60).padStart(2, '0');
          editorRef.current?.focus();
          document.execCommand(
            'insertHTML',
            false,
            `<div class="nv-audio-block"><p><strong>🎙️ Nota de áudio (${mins}:${secs})</strong></p><audio controls src="${dataUrl}"></audio></div><p><br></p>`
          );
          emitContentChange();
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      setAudioSeconds(0);
      setIsRecordingAudio(true);
      recorder.start(1000);
      audioTimerRef.current = setInterval(() => {
        setAudioSeconds((s) => {
          if (s + 1 >= 45 && recorder.state === 'recording') {
            recorder.stop();
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setEditorError('Permissão de microfone negada ou microfone indisponível.');
    }
  }

  function insertInlineCode() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    el.focus();
    const sel = window.getSelection();
    const selectedText = sel && !sel.isCollapsed ? sel.toString() : 'código';
    const safe = selectedText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    document.execCommand('insertHTML', false, `<code>${safe}</code>&nbsp;`);
    emitContentChange();
  }

  function insertCalloutBlock(variant: 'info' | 'tip' | 'warn' | 'important') {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    const titles = {
      info: 'Nota:',
      tip: 'Dica:',
      warn: 'Atenção:',
      important: 'Importante:',
    };
    el.focus();
    const html = `<div class="nv-callout nv-callout-${variant}"><p><strong>${titles[variant]}</strong> Escreva aqui...</p></div><p><br></p>`;
    document.execCommand('insertHTML', false, html);
    emitContentChange();
    setShowCalloutBar(false);
  }

  function insertAccordionBlock() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    el.focus();
    const html =
      '<details open><summary>Seção recolhível</summary><p>Conteúdo detalhado aqui...</p></details><p><br></p>';
    document.execCommand('insertHTML', false, html);
    emitContentChange();
  }

  function insertEmojiText(ch: string) {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    el.focus();
    document.execCommand('insertText', false, ch);
    emitContentChange();
    setShowEmojiBar(false);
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

  function applyTextColor(hexColor: string | null) {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    el.focus();
    if (hexColor) {
      document.execCommand('foreColor', false, hexColor);
    } else {
      document.execCommand('removeFormat');
    }
    emitContentChange();
    setShowTextColorBar(false);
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
    let i = 0;
    while (i < todos.length) {
      const group: HTMLElement[] = [todos[i]];
      while (i + 1 < todos.length && todos[i].nextElementSibling === todos[i + 1]) {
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

  function uncheckAllChecklistItems() {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    const todos = Array.from(el.querySelectorAll<HTMLElement>('.nv-todo'));
    let changed = 0;
    for (const row of todos) {
      const cb = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (cb && (cb.checked || row.getAttribute('data-checked') === 'true')) {
        cb.checked = false;
        cb.removeAttribute('checked');
        row.setAttribute('data-checked', 'false');
        changed += 1;
      }
    }
    if (changed > 0) {
      emitContentChange();
    }
  }

  function moveActiveTodoRow(offset: -1 | 1) {
    const row = activeTodoRowRef.current;
    if (!row || !canEdit) return;
    const sibling = offset === -1 ? row.previousElementSibling : row.nextElementSibling;
    if (!sibling || !sibling.classList.contains('nv-todo')) return;
    if (offset === -1) {
      row.parentElement?.insertBefore(row, sibling);
    } else {
      row.parentElement?.insertBefore(sibling, row);
    }
    emitContentChange();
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
    if (!note || note.isLocked || note.isTrashed) return;
    // Restaurar pelo menu não habilita a edição: se estava em
    // leitura, continua em leitura com o conteúdo restaurado.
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

  function executeSlashCommand(cmdId: (typeof SLASH_COMMANDS)[number]['id']) {
    const el = editorRef.current;
    if (!el || !canEdit) return;
    setShowSlashMenu(false);

    // Remove the trailing "/" character just typed
    const sel = window.getSelection();
    if (sel && sel.isCollapsed && sel.rangeCount) {
      const range = sel.getRangeAt(0);
      if (range.startContainer.nodeType === Node.TEXT_NODE) {
        const textNode = range.startContainer as Text;
        const val = textNode.nodeValue || '';
        const slashPos = val.lastIndexOf('/', range.startOffset);
        if (slashPos !== -1) {
          textNode.nodeValue = val.slice(0, slashPos) + val.slice(range.startOffset);
          const nextRange = document.createRange();
          nextRange.setStart(textNode, slashPos);
          nextRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        }
      }
    }

    switch (cmdId) {
      case 'h1':
        runCommand('formatBlock', 'H1');
        break;
      case 'h2':
        runCommand('formatBlock', 'H2');
        break;
      case 'h3':
        runCommand('formatBlock', 'H3');
        break;
      case 'todo':
        insertChecklistItem();
        break;
      case 'callout-info':
        insertCalloutBlock('info');
        break;
      case 'callout-tip':
        insertCalloutBlock('tip');
        break;
      case 'callout-warn':
        insertCalloutBlock('warn');
        break;
      case 'accordion':
        insertAccordionBlock();
        break;
      case 'table':
        insertTable(3, 3);
        break;
      case 'code':
        insertCodeBlock();
        break;
      case 'mermaid':
        insertMermaidBlock();
        break;
      case 'math':
        insertMathBlock();
        break;
      case 'draw':
        setShowDrawingModal(true);
        break;
      case 'ocr':
        setShowOcrModal(true);
        break;
      case 'attach':
        attachmentInputRef.current?.click();
        break;
      case 'hr':
        runCommand('insertHorizontalRule');
        break;
    }
  }

  function handleResizeSelectedImage(widthPct: string) {
    const img = selectedImgRef.current;
    if (!img || !canEdit) return;
    img.style.width = widthPct;
    img.style.height = 'auto';
    setSelectedImgWidth(widthPct);
    emitContentChange();
  }

  function handleToggleSpeak() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !note) {
      setEditorError('Leitura em voz alta não suportada neste navegador.');
      return;
    }
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const text = `${note.title || 'Nota sem título'}. ${note.contentText || ''}`.trim();
    if (!text) return;
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = 'pt-BR';
    utt.rate = 1.02;
    utt.onend = () => setIsSpeaking(false);
    utt.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utt);
  }

  function handleToggleDictation() {
    if (!canEdit) return;
    if (isDictating) {
      speechRecRef.current?.stop();
      setIsDictating(false);
      return;
    }
    const g = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const Rec = g.SpeechRecognition || g.webkitSpeechRecognition;
    if (!Rec) {
      setEditorError('Ditado por voz não disponível neste navegador.');
      return;
    }
    const rec = new Rec();
    rec.lang = 'pt-BR';
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const results = Array.from(ev.results);
      const last = results[results.length - 1];
      if (last && last.isFinal) {
        const spoken = last[0]?.transcript?.trim();
        if (spoken && editorRef.current) {
          editorRef.current.focus();
          document.execCommand('insertText', false, `${spoken} `);
          emitContentChange();
        }
      }
    };
    rec.onerror = () => setIsDictating(false);
    rec.onend = () => setIsDictating(false);
    speechRecRef.current = rec;
    setIsDictating(true);
    rec.start();
  }

  function handleEditorClick(e: React.MouseEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement;
    if (target.tagName === 'IMG' && canEdit) {
      const imgEl = target as HTMLImageElement;
      selectedImgRef.current = imgEl;
      setSelectedImgWidth(imgEl.style.width || '100%');
      return;
    }
    if (selectedImgRef.current && target.tagName !== 'IMG') {
      selectedImgRef.current = null;
      setSelectedImgWidth(null);
    }

    const anchorEl = target.closest('a');
    if (anchorEl) {
      if (anchorEl.classList.contains('nv-attachment')) {
        e.preventDefault();
        const dlUrl = anchorEl.getAttribute('href') || '';
        const dlName = anchorEl.getAttribute('download') || 'anexo';
        if (dlUrl) {
          const link = document.createElement('a');
          link.href = dlUrl;
          link.download = dlName;
          document.body.appendChild(link);
          link.click();
          link.remove();
        }
        return;
      }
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
      requestAnimationFrame(() => emitContentChange());
    }
  }

  function handleEditorMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    if (canEdit) {
      if (preCopyPos) setPreCopyPos(null);
      return;
    }
    const target = e.target as HTMLElement;
    const preEl = target.closest<HTMLPreElement>('pre');
    if (!preEl || !scrollContainerRef.current) {
      if (preCopyPos) {
        hoveredPreRef.current = null;
        setPreCopyPos(null);
      }
      return;
    }
    if (hoveredPreRef.current !== preEl) {
      hoveredPreRef.current = preEl;
      const preRect = preEl.getBoundingClientRect();
      const wrapRect = scrollContainerRef.current.getBoundingClientRect();
      setPreCopyPos({
        top: Math.max(8, preRect.top - wrapRect.top + scrollContainerRef.current.scrollTop + 8),
        right: Math.max(20, wrapRect.right - preRect.right + 8),
      });
      setPreCopied(false);
    }
  }

  function handleEditorKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    // Ctrl+; / Cmd+; inserts timestamp
    if ((e.ctrlKey || e.metaKey) && e.key === ';') {
      e.preventDefault();
      insertTimestamp();
      return;
    }

    // Slash menu navigation
    if (showSlashMenu) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowSlashMenu(false);
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((i) => (i + 1) % visibleSlashCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex((i) => (i - 1 + visibleSlashCommands.length) % visibleSlashCommands.length);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = visibleSlashCommands[slashIndex] ?? visibleSlashCommands[0];
        if (chosen) executeSlashCommand(chosen.id);
        return;
      }
    }

    // Open Slash Menu when typing "/" on empty block
    if (e.key === '/' && canEdit && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const sel = window.getSelection();
      if (sel && sel.isCollapsed && sel.rangeCount) {
        const range = sel.getRangeAt(0);
        const container = range.startContainer;
        const txtBefore =
          container.nodeType === Node.TEXT_NODE
            ? (container.nodeValue || '').slice(0, range.startOffset)
            : '';
        if (txtBefore.trim() === '') {
          setSlashIndex(0);
          setShowSlashMenu(true);
        }
      }
    }

    // Tab / Shift+Tab inside lists for Indent / Outdent
    if (e.key === 'Tab' && canEdit) {
      const sel = window.getSelection();
      const anchor = sel?.anchorNode;
      const el = anchor instanceof HTMLElement ? anchor : anchor?.parentElement;
      if (el?.closest('ul, ol')) {
        e.preventDefault();
        runCommand(e.shiftKey ? 'outdent' : 'indent');
        return;
      }
    }

    // Markdown & inline code shortcuts on Space
    if (e.key === ' ' && canEdit && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const sel = window.getSelection();
      if (sel && sel.isCollapsed && sel.rangeCount) {
        const range = sel.getRangeAt(0);
        if (range.startContainer.nodeType === Node.TEXT_NODE) {
          const textNode = range.startContainer as Text;
          const fullVal = textNode.nodeValue || '';
          const fullBefore = fullVal.slice(0, range.startOffset);

          // Inline `code` conversion
          const codeMatch = fullBefore.match(/`([^`\n]{1,60})`$/);
          if (codeMatch && !textNode.parentElement?.closest('pre, code')) {
            e.preventDefault();
            const beforeCode = fullBefore.slice(0, fullBefore.length - codeMatch[0].length);
            const afterCursor = fullVal.slice(range.startOffset);
            const safeCode = codeMatch[1]
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;');
            textNode.nodeValue = beforeCode + afterCursor;
            const insertAt = document.createRange();
            insertAt.setStart(textNode, beforeCode.length);
            insertAt.collapse(true);
            sel.removeAllRanges();
            sel.addRange(insertAt);
            document.execCommand('insertHTML', false, `<code>${safeCode}</code>&nbsp;`);
            emitContentChange();
            return;
          }

          const parentEl = textNode.parentElement;
          const blockEl = parentEl?.closest('p, div, h1, h2, h3, li');
          if (blockEl && !blockEl.classList.contains('nv-todo') && !blockEl.closest('pre, table')) {
            const trimmed = fullBefore.trim();
            const isAtBlockStart =
              blockEl.textContent?.trimStart().startsWith(trimmed) &&
              fullBefore === fullBefore.trimStart();

            if (isAtBlockStart && ['---', '#', '##', '###', '-', '*', '1.', '>', '[]', '[ ]'].includes(trimmed)) {
              if (trimmed === '---') {
                e.preventDefault();
                textNode.nodeValue = fullVal.slice(range.startOffset);
                document.execCommand('insertHorizontalRule');
                emitContentChange();
                return;
              }
              if (trimmed === '#' || trimmed === '##' || trimmed === '###') {
                e.preventDefault();
                textNode.nodeValue = fullVal.slice(range.startOffset);
                document.execCommand('formatBlock', false, trimmed === '#' ? 'H1' : trimmed === '##' ? 'H2' : 'H3');
                emitContentChange();
                return;
              }
              if (trimmed === '-' || trimmed === '*') {
                e.preventDefault();
                textNode.nodeValue = fullVal.slice(range.startOffset);
                document.execCommand('insertUnorderedList');
                emitContentChange();
                return;
              }
              if (trimmed === '1.') {
                e.preventDefault();
                textNode.nodeValue = fullVal.slice(range.startOffset);
                document.execCommand('insertOrderedList');
                emitContentChange();
                return;
              }
              if (trimmed === '>') {
                e.preventDefault();
                textNode.nodeValue = fullVal.slice(range.startOffset);
                document.execCommand('formatBlock', false, 'BLOCKQUOTE');
                emitContentChange();
                return;
              }
              if (trimmed === '[]' || trimmed === '[ ]') {
                e.preventDefault();
                const todo = document.createElement('div');
                todo.className = 'nv-todo';
                todo.setAttribute('data-checked', 'false');
                const restText = fullVal.slice(range.startOffset);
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
      const label = (linkText.trim() || parsed.hostname || parsed.href)
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const safeHref = parsed.href.replace(/"/g, '&quot;');
      editorRef.current?.focus();
      if (linkAsCard) {
        document.execCommand(
          'insertHTML',
          false,
          `<div class="nv-callout nv-callout-info"><p><strong>🔗 <a href="${safeHref}" target="_blank" rel="noopener noreferrer">${label}</a></strong><br><span>${safeHref}</span></p></div><p><br></p>`
        );
      } else {
        document.execCommand(
          'insertHTML',
          false,
          `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${label}</a>`
        );
      }
      emitContentChange();
      setLinkUrl('');
      setLinkText('');
      setLinkAsCard(false);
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

  function handleFileAttachmentUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canEdit) return;
    if (file.type === 'text/html' || file.type === 'image/svg+xml' || /\.(html?|svg)$/i.test(file.name)) {
      setEditorError('Por segurança, anexe arquivos PDF, documentos ou texto (.pdf, .txt, .csv, .md, .json, .docx).');
      return;
    }
    if (file.size > 160 * 1024) {
      setEditorError('Arquivo muito grande para anexo direto na nota (limite seguro de 160 KB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl.startsWith('data:') || dataUrl.startsWith('data:text/html') || dataUrl.startsWith('data:image/svg')) {
        setEditorError('Formato de anexo não permitido.');
        return;
      }
      const sizeLabel =
        file.size >= 1024 ? `${Math.round(file.size / 1024)} KB` : `${file.size} B`;
      const safeName = file.name
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '');
      const safeHref = dataUrl.replace(/"/g, '');
      editorRef.current?.focus();
      document.execCommand(
        'insertHTML',
        false,
        `<a class="nv-attachment" href="${safeHref}" download="${safeName}">📎 ${safeName} (${sizeLabel})</a>&nbsp;`
      );
      emitContentChange();
      setEditorError(null);
    };
    reader.readAsDataURL(file);
  }

  function handleInsertDrawing(pngDataUrl: string) {
    if (!canEdit || !pngDataUrl.startsWith('data:image/')) return;
    const insertFinalImage = (imgUrl: string) => {
      editorRef.current?.focus();
      document.execCommand(
        'insertHTML',
        false,
        `<img src="${imgUrl}" alt="Desenho à mão livre" style="width: 100%; height: auto;" /><p><br></p>`
      );
      emitContentChange();
      setEditorError(null);
    };

    if (pngDataUrl.length <= 210_000) {
      insertFinalImage(pngDataUrl);
      return;
    }

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      const jpegUrl = canvas.toDataURL('image/jpeg', 0.85);
      insertFinalImage(jpegUrl);
    };
    img.src = pngDataUrl;
  }

  function handleInsertTranslatedText(translatedText: string) {
    if (!canEdit || !translatedText.trim()) return;
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = translatedText
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map((l) => `<p>${esc(l)}</p>`)
      .join('');
    editorRef.current?.focus();
    document.execCommand('insertHTML', false, `${html}<p><br></p>`);
    emitContentChange();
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
    exportStyledNoteHtml(note, currentNotebook?.name || 'Geral');
    setShowExportMenu(false);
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
  const noteSurfaceBgClass = getNoteBgSurfaceClass(note.bgColor);

  return (
    <main
      className={`relative flex-1 flex flex-col h-full min-w-0 transition-colors print:h-auto print:overflow-visible print:bg-white print:text-slate-900 ${noteSurfaceBgClass}`}
    >
      {/* Top Breadcrumb & Actions Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-4 sm:px-6 min-h-14 py-2 border-b border-slate-200 dark:border-slate-800 shrink-0 print:hidden">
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
            className="text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-emerald-600 max-w-[155px] truncate disabled:opacity-80"
          >
            {notebooks.map((nb) => (
              <option key={nb.id} value={nb.id}>
                {nb.icon ? `${nb.icon} ` : ''}
                {nb.name}
              </option>
            ))}
          </select>

          <span className="hidden xl:inline text-xs text-slate-500 dark:text-slate-400 truncate max-w-[170px]">
            {note.isLocked
              ? 'Nota travada (somente leitura)'
              : !canEdit && !note.isTrashed
              ? 'Somente leitura'
              : saveLabel}
          </span>

          {isFocusMode && (
            <div className="hidden md:flex ml-2">
              <PomodoroWidget />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 relative">
          {!note.isTrashed && !note.isLocked && (
            <button
              type="button"
              onClick={() => {
                const next = !isEditing;
                onSetEditing(next);
                if (!next) {
                  setShowLinkPopover(false);
                  setShowSlashMenu(false);
                } else {
                  requestAnimationFrame(() => editorRef.current?.focus());
                }
              }}
              title={isEditing ? 'Concluir edição (voltar ao modo leitura)' : 'Habilitar edição desta nota'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                isEditing
                  ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white'
                  : 'border-emerald-600/60 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/60 dark:text-emerald-300 dark:hover:bg-emerald-950/40'
              }`}
            >
              {isEditing ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Concluir edição</span>
                </>
              ) : (
                <>
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Habilitar edição</span>
                </>
              )}
            </button>
          )}

          {!note.isTrashed && (
            <button
              type="button"
              onClick={() => {
                const nextLocked = !note.isLocked;
                if (nextLocked && isEditing) onSetEditing(false);
                onUpdateNote(note.id, { isLocked: nextLocked });
              }}
              title={
                note.isLocked
                  ? 'Destravar nota para permitir edições'
                  : 'Travar nota em somente leitura permanente'
              }
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                note.isLocked
                  ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
              }`}
            >
              {note.isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            </button>
          )}

          {!note.isTrashed && (
            <button
              type="button"
              onClick={() => onUpdateNote(note.id, { isPinned: !note.isPinned })}
              title={note.isPinned ? 'Desafixar nota do topo' : 'Fixar nota no topo'}
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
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
            </button>
          )}

          {!simpleMode && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (splitNoteId) {
                    setSplitNoteId(null);
                  } else if (linkableNotes.length > 0) {
                    setSplitNoteId(linkableNotes[0].id);
                  }
                }}
                disabled={linkableNotes.length === 0}
                title="Comparar com outra nota lado a lado"
                className={`hidden xl:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                  splitNoteId
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onToggleFocusMode}
                title={isFocusMode ? 'Mostrar painéis laterais' : 'Modo Foco (tela inteira + Pomodoro)'}
                className={`hidden xl:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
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
              </button>

              <button
                type="button"
                onClick={togglePageWidth}
                title={pageWidth === 'full' ? 'Centralizar coluna de leitura' : 'Ajustar texto à largura total'}
                className={`hidden xl:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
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
              </button>
            </>
          )}

          <button
            type="button"
            onClick={cycleFontSize}
            title={`Tamanho da fonte: ${fontSize === 'sm' ? 'Pequena' : fontSize === 'md' ? 'Média' : 'Grande'}`}
            aria-label="Alternar tamanho da fonte"
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0"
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
            title="Localizar e substituir na nota (Ctrl+F)"
            aria-label="Localizar na nota"
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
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
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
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

          {!note.isTrashed && (
            <button
              type="button"
              onClick={() => setShowBgColorBar((v) => !v)}
              title="Cor de fundo da nota"
              aria-label="Cor de fundo da nota"
              className={`hidden xl:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                showBgColorBar || note.bgColor
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
              }`}
            >
              <Paintbrush className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onUpdateNote(note.id, { isFavorite: !note.isFavorite })}
            title={note.isFavorite ? 'Remover dos favoritos' : 'Favoritar nota'}
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              note.isFavorite
                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${note.isFavorite ? 'fill-amber-500 text-amber-500' : ''}`} />
          </button>

          {!simpleMode && !isSealedEncryptedView && (
            <button
              type="button"
              onClick={onOpenPresentation}
              title="Apresentar nota em tela cheia (Modo Slides)"
              aria-label="Apresentar slides"
              className="hidden xl:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              <Presentation className="w-3.5 h-3.5" />
            </button>
          )}

          {!note.isTrashed && !isSealedEncryptedView && (
            <button
              type="button"
              onClick={() =>
                onOpenEncryptModal(
                  isNoteEncrypted ? 'remove' : 'encrypt',
                  note,
                  editorRef.current ? sanitizeHtml(editorRef.current.innerHTML) : effectiveContentHtml
                )
              }
              title={
                isNoteEncrypted
                  ? 'Gerenciar ou remover criptografia AES-256'
                  : 'Criptografar conteúdo com senha (AES-256)'
              }
              aria-label="Criptografia AES-256"
              className={`hidden xl:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                isNoteEncrypted
                  ? 'border-emerald-400 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
              }`}
            >
              {isNoteEncrypted ? <ShieldCheck className="w-3.5 h-3.5" /> : <KeyRound className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleSpeak}
            title={isSpeaking ? 'Parar leitura em voz alta' : 'Ouvir nota em voz alta'}
            aria-label="Ouvir nota"
            className={`hidden xl:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              isSpeaking
                ? 'border-emerald-400 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
            }`}
          >
            {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          {!note.isTrashed && (
            <button
              type="button"
              onClick={() => onUpdateNote(note.id, { isArchived: !note.isArchived })}
              title={note.isArchived ? 'Desarquivar nota' : 'Arquivar nota'}
              aria-label={note.isArchived ? 'Desarquivar nota' : 'Arquivar nota'}
              className={`hidden xl:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                note.isArchived
                  ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
              }`}
            >
              {note.isArchived ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
            </button>
          )}

          {/* Export & More Menu */}
          <div className="relative">
            {!isSealedEncryptedView && (
              <button
                type="button"
                onClick={() => setShowShareModal(true)}
                title="Compartilhar nota (WhatsApp, sistema ou cartão PNG)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                <span className="hidden lg:inline">Compartilhar</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowExportMenu((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{copiedNotice ? 'Copiado!' : 'Exportar'}</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
            {showExportMenu && (
              <div className="absolute right-0 mt-1.5 w-64 max-w-[92vw] max-h-[75dvh] overflow-y-auto rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg py-1 z-30">
                {!isSealedEncryptedView && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      setShowShareModal(true);
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                  >
                    <Share2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Compartilhar nota</span>
                  </button>
                )}
                {!simpleMode && !isSealedEncryptedView && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      onOpenPresentation();
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                  >
                    <Presentation className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Apresentar como slides</span>
                  </button>
                )}
                {!note.isTrashed && !isSealedEncryptedView && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      onOpenEncryptModal(
                        isNoteEncrypted ? 'remove' : 'encrypt',
                        note,
                        editorRef.current ? sanitizeHtml(editorRef.current.innerHTML) : effectiveContentHtml
                      );
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>{isNoteEncrypted ? 'Remover criptografia AES-256' : 'Criptografar nota (AES-256)'}</span>
                  </button>
                )}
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
                {!simpleMode && !note.isTrashed && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      onSaveAsTemplate(note);
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                  >
                    <Plus className="w-3.5 h-3.5 opacity-70 shrink-0" />
                    <span>Salvar como modelo pessoal</span>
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
                {!note.isTrashed && !isSealedEncryptedView && (
                  <>
                    <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                    <button
                      type="button"
                      onClick={() => {
                        setShowExportMenu(false);
                        setShowBgColorBar((v) => !v);
                      }}
                      className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                    >
                      <Paintbrush className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Cor de fundo da nota</span>
                    </button>
                    {onOpenFloatingNote && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowExportMenu(false);
                          onOpenFloatingNote(note.id);
                        }}
                        className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <PictureInPicture2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>Abrir em janela flutuante</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowExportMenu(false);
                        setShowCompareModal(true);
                      }}
                      className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Comparar com outra nota</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowExportMenu(false);
                        setShowMindMapModal(true);
                      }}
                      className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                    >
                      <BrainCircuit className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Mapa mental dos títulos</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const sel = window.getSelection()?.toString() || '';
                        setToolSelectionSnapshot(sel);
                        setShowExportMenu(false);
                        setShowSocialModal(true);
                      }}
                      className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                    >
                      <Hash className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Contadores p/ redes sociais</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const sel = window.getSelection()?.toString() || '';
                        setToolSelectionSnapshot(sel);
                        setShowExportMenu(false);
                        setShowTranslateModal(true);
                      }}
                      className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                    >
                      <Languages className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Traduzir trecho / nota</span>
                    </button>
                  </>
                )}
                <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                <button type="button" onClick={() => { setShowExportMenu(false); handleToggleSpeak(); }} className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2">
                  <Volume2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" /><span>{isSpeaking ? 'Parar leitura em voz alta' : 'Ouvir nota em voz alta'}</span>
                </button>
                {!note.isTrashed && (
                  <button type="button" onClick={() => { setShowExportMenu(false); onUpdateNote(note.id, { isArchived: !note.isArchived }); }} className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2">
                    <Archive className="w-3.5 h-3.5 text-emerald-600 shrink-0" /><span>{note.isArchived ? 'Desarquivar nota' : 'Arquivar nota'}</span>
                  </button>
                )}
                {!simpleMode && (
                  <>
                    <button type="button" onClick={() => { setShowExportMenu(false); onToggleFocusMode(); }} className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2">
                      <PanelLeftClose className="w-3.5 h-3.5 text-emerald-600 shrink-0" /><span>{isFocusMode ? 'Sair do Modo Foco' : 'Modo Foco'}</span>
                    </button>
                    <button type="button" onClick={() => { setShowExportMenu(false); togglePageWidth(); }} className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2">
                      <Maximize2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" /><span>{pageWidth === 'full' ? 'Centralizar coluna de leitura' : 'Largura total da nota'}</span>
                    </button>
                  </>
                )}
                <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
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
                  Baixar HTML estilizado (.html)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    exportNoteAsPng(note, currentNotebook?.name || 'Geral');
                  }}
                  className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Exportar cartão PNG (.png)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    window.print();
                  }}
                  className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  <Printer className="w-3.5 h-3.5 opacity-70 shrink-0" />
                  <span>Imprimir / Salvar em PDF</span>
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
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-red-600 hover:border-red-200 dark:hover:border-red-900 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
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

      {/* Locked / Read-Only Protection Banner */}
      {!note.isTrashed && (!isEditing || note.isLocked) && (
        <div className="px-4 sm:px-6 py-2 bg-amber-50/80 dark:bg-amber-950/25 border-b border-amber-200/80 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-3 shrink-0 print:hidden">
          <span className="flex items-center gap-2 truncate">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {note.isLocked
                ? 'Nota travada em modo somente leitura. Destrave para fazer alterações.'
                : 'Modo leitura ativado — texto protegido contra toques acidentais.'}
            </span>
          </span>
          {note.isLocked ? (
            <button
              type="button"
              onClick={() => {
                onUpdateNote(note.id, { isLocked: false });
                onSetEditing(true);
                requestAnimationFrame(() => editorRef.current?.focus());
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <Unlock className="w-3 h-3" />
              <span>Destravar e editar</span>
            </button>
          ) : (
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
          )}
        </div>
      )}

      {/* Trash Banner */}
      {note.isTrashed && (
        <div className="px-6 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2 shrink-0 print:hidden">
          <span>Esta nota está na Lixeira. Restaure-a para voltar a editar.</span>
        </div>
      )}

      {/* Multi-device Sync Conflict Banner */}
      {pendingRemoteConflict && !note.isTrashed && (
        <div className="px-4 sm:px-6 py-2.5 bg-amber-50 dark:bg-amber-950/45 border-b border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2 shrink-0 print:hidden">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Esta nota foi alterada em outro aparelho enquanto você editava.</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPendingRemoteConflict(null);
                emitContentChange();
              }}
              className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              Manter a minha versão
            </button>
            <button
              type="button"
              onClick={() => {
                const el = editorRef.current;
                if (el) {
                  el.innerHTML = pendingRemoteConflict.contentHtml;
                  lastEmittedHtmlRef.current = pendingRemoteConflict.contentHtml;
                  lastLoadedUpdatedAtRef.current = pendingRemoteConflict.updatedAt;
                }
                setPendingRemoteConflict(null);
              }}
              className="px-2.5 py-1 rounded-md border border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 font-semibold"
            >
              Carregar versão da nuvem
            </button>
          </div>
        </div>
      )}

      {/* Formatting Toolbar */}
      {canEdit && (
        <div className="nv-toolbar relative shrink-0 border-b border-slate-200 dark:border-slate-800 print:hidden">
          {toolbarCanScrollLeft && (
            <button
              type="button"
              data-nv-toolbar-arrow="left"
              aria-label="Rolar ferramentas para a esquerda"
              title="Rolar ferramentas para a esquerda"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                toolbarScrollRef.current?.scrollBy({
                  left: -Math.max(160, (toolbarScrollRef.current?.clientWidth || 320) * 0.6),
                  behavior: 'smooth',
                })
              }
              className="nv-toolbar-arrow nv-toolbar-arrow-left"
            >
              ‹
            </button>
          )}
          <div
            ref={setToolbarScrollRef}
            className="nv-toolbar-scroll flex flex-nowrap items-center gap-1 overflow-x-auto px-3 sm:px-6 py-2"
            onPointerDown={(e) => {
              if (e.pointerType !== 'mouse' || e.button !== 0) return;
              if ((e.target as HTMLElement).closest('select')) return;
              const el = toolbarScrollRef.current;
              if (!el) return;
              toolbarDragRef.current = { startX: e.clientX, startScroll: el.scrollLeft, moved: false };
            }}
            onPointerMove={(e) => {
              const drag = toolbarDragRef.current;
              const el = toolbarScrollRef.current;
              if (!drag || !el) return;
              const dx = e.clientX - drag.startX;
              if (Math.abs(dx) > 4) drag.moved = true;
              if (drag.moved) {
                e.preventDefault();
                el.scrollLeft = drag.startScroll - dx;
              }
            }}
            onPointerUp={() => {
              if (toolbarDragRef.current?.moved) suppressToolbarClickRef.current = true;
              toolbarDragRef.current = null;
            }}
            onPointerCancel={() => {
              toolbarDragRef.current = null;
            }}
            onClickCapture={(e) => {
              if (suppressToolbarClickRef.current) {
                suppressToolbarClickRef.current = false;
                e.preventDefault();
                e.stopPropagation();
              }
            }}
          >
          <select
            aria-label="Tamanho da letra"
            title="Tamanho da letra (normal: 12)"
            value={currentFontSize}
            onMouseDown={() => {
              const sel = window.getSelection();
              if (sel?.rangeCount && editorRef.current?.contains(sel.anchorNode)) {
                savedRangeRef.current = sel.getRangeAt(0).cloneRange();
              }
            }}
            onChange={(e) => applyFontSizePt(e.target.value)}
            className="h-8 w-[62px] shrink-0 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 text-sm font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
          >
            <option value="">—</option>
            {[8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48, 56, 64, 72].map(
              (size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              )
            )}
            {currentFontSize &&
              ![8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48, 56, 64, 72].includes(
                Number(currentFontSize)
              ) && <option value={currentFontSize}>{currentFontSize}</option>}
          </select>
          <span className="sr-only">Bloco atual: {currentBlockLabel}</span>

          <ToolbarBtn onClick={() => runCommand('undo')} title="Desfazer">
            <Undo2 className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => runCommand('redo')} title="Refazer">
            <Redo2 className="w-4 h-4" />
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
            onClick={() => {
              setShowHighlightBar((v) => !v);
              setShowTextColorBar(false);
            }}
            title="Marca-texto"
          >
            <Highlighter className="w-4 h-4" />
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

          <Divider />

          <ToolbarBtn onClick={() => setShowTableBar((v) => !v)} title="Tabela">
            <Table2 className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => setShowLinkPopover((v) => !v)} title="Inserir link">
            <Link2 className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => fileInputRef.current?.click()} title="Inserir imagem">
            <ImagePlus className="w-4 h-4" />
          </ToolbarBtn>
          <ToolbarBtn onClick={() => attachmentInputRef.current?.click()} title="Anexar arquivo (PDF, doc, txt)">
            <Paperclip className="w-4 h-4" />
          </ToolbarBtn>

          <button
            type="button"
            aria-expanded={showMoreTools}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setShowMoreTools((v) => !v)}
            title="Mais ferramentas de formatação"
            className="ml-auto inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-600 shrink-0"
          >
            <MoreHorizontal className="w-4 h-4" />
            <span>Mais</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            className="hidden"
          />
          <input
            ref={attachmentInputRef}
            type="file"
            accept=".pdf,.txt,.md,.csv,.json,.doc,.docx,.xls,.xlsx,.zip,application/pdf,text/plain,text/csv"
            onChange={handleFileAttachmentUpload}
            className="hidden"
          />
          </div>
          {toolbarCanScrollRight && (
            <button
              type="button"
              data-nv-toolbar-arrow="right"
              aria-label="Rolar ferramentas para a direita"
              title="Rolar ferramentas para a direita"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                toolbarScrollRef.current?.scrollBy({
                  left: Math.max(160, (toolbarScrollRef.current?.clientWidth || 320) * 0.6),
                  behavior: 'smooth',
                })
              }
              className="nv-toolbar-arrow nv-toolbar-arrow-right"
            >
              ›
            </button>
          )}
          {showMoreTools && (
            <div
              className="nv-more-menu fixed inset-x-2 bottom-2 z-40 grid max-h-[72dvh] grid-cols-2 gap-1 overflow-y-auto rounded-xl border p-2 sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-2 sm:top-full sm:mt-1 sm:max-h-[72vh] sm:w-[min(94vw,620px)] sm:grid-cols-3"
              // Fecha depois da ação do item (clique sobe do botão para cá).
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('button')) setShowMoreTools(false);
              }}
            >
              <ToolbarBtn onClick={() => runCommand('formatBlock', 'H1')} title="Título 1" label="Título 1">
                <Heading1 className="w-4 h-4" />
              </ToolbarBtn>
              <ToolbarBtn onClick={() => runCommand('formatBlock', 'H2')} title="Título 2" label="Título 2">
                <Heading2 className="w-4 h-4" />
              </ToolbarBtn>
              <ToolbarBtn onClick={() => runCommand('formatBlock', 'H3')} title="Título 3" label="Título 3">
                <Heading3 className="w-4 h-4" />
              </ToolbarBtn>
              <ToolbarBtn onClick={() => runCommand('formatBlock', 'P')} title="Parágrafo normal" label="Parágrafo">
                <span className="text-xs font-semibold px-0.5">P</span>
              </ToolbarBtn>
              {!simpleMode && (
                <ToolbarBtn onClick={insertInlineCode} title="Código em linha" label="Código em linha">
                  <Code className="w-4 h-4" />
                </ToolbarBtn>
              )}
              <ToolbarBtn onClick={() => setShowOcrModal(true)} title="Ler texto de imagem (OCR)" label="Ler imagem (OCR)">
                <ScanText className="w-4 h-4" />
              </ToolbarBtn>
              <ToolbarBtn onClick={() => setShowDrawingModal(true)} title="Desenhar à mão livre" label="Desenhar">
                <PenTool className="w-4 h-4" />
              </ToolbarBtn>
              <Divider />
              <ToolbarBtn
                onClick={() => {
                  setShowTextColorBar((v) => !v);
                  setShowHighlightBar(false);
                }}
                title="Cor do texto" label="Cor do texto"
              >
                <Palette className="w-4 h-4" />
              </ToolbarBtn>
              {!simpleMode && (
                <>
                  <ToolbarBtn onClick={() => runCommand('subscript')} title="Subscrito" label="Subscrito">
                    <Subscript className="w-4 h-4" />
                  </ToolbarBtn>
                  <ToolbarBtn onClick={() => runCommand('superscript')} title="Sobrescrito" label="Sobrescrito">
                    <Superscript className="w-4 h-4" />
                  </ToolbarBtn>
                </>
              )}

              <Divider />

              <ToolbarBtn onClick={() => runCommand('justifyLeft')} title="Alinhar à esquerda" label="Alinhar à esquerda">
                <AlignLeft className="w-4 h-4" />
              </ToolbarBtn>
              <ToolbarBtn onClick={() => runCommand('justifyCenter')} title="Centralizar texto" label="Centralizar texto">
                <AlignCenter className="w-4 h-4" />
              </ToolbarBtn>
              <ToolbarBtn onClick={() => runCommand('justifyRight')} title="Alinhar à direita" label="Alinhar à direita">
                <AlignRight className="w-4 h-4" />
              </ToolbarBtn>
              {!simpleMode && (
                <>
                  <ToolbarBtn onClick={() => runCommand('justifyFull')} title="Justificar texto" label="Justificar texto">
                    <AlignJustify className="w-4 h-4" />
                  </ToolbarBtn>
                  <ToolbarBtn onClick={() => runCommand('indent')} title="Aumentar recuo (Tab)" label="Aumentar recuo (Tab)">
                    <IndentIncrease className="w-4 h-4" />
                  </ToolbarBtn>
                  <ToolbarBtn onClick={() => runCommand('outdent')} title="Diminuir recuo (Shift+Tab)" label="Diminuir recuo (Shift+Tab)">
                    <IndentDecrease className="w-4 h-4" />
                  </ToolbarBtn>
                </>
              )}

              <Divider />

              {!simpleMode && (
                <ToolbarBtn
                  onClick={convertSelectionLinesToChecklist}
                  title="Transformar linhas selecionadas em checklist" label="Transformar linhas selecionadas em checklist"
                >
                  <Plus className="w-4 h-4" />
                </ToolbarBtn>
              )}
              {note.hasChecklist && (
                <>
                  <ToolbarBtn
                    onClick={sortChecklistCompletedToBottom}
                    title="Mover tarefas concluídas para o final" label="Mover tarefas concluídas para o final"
                  >
                    <ArrowDownWideNarrow className="w-4 h-4" />
                  </ToolbarBtn>
                  <ToolbarBtn
                    onClick={uncheckAllChecklistItems}
                    title="Desmarcar todas as tarefas da nota" label="Desmarcar todas as tarefas da nota"
                  >
                    <ListRestart className="w-4 h-4" />
                  </ToolbarBtn>
                  <ToolbarBtn
                    onClick={clearCompletedChecklistItems}
                    title="Remover tarefas concluídas" label="Remover tarefas concluídas"
                  >
                    <ListX className="w-4 h-4" />
                  </ToolbarBtn>
                </>
              )}

              <Divider />

              <ToolbarBtn onClick={() => runCommand('formatBlock', 'BLOCKQUOTE')} title="Citação" label="Citação">
                <Quote className="w-4 h-4" />
              </ToolbarBtn>
              {!simpleMode && (
                <>
                  <ToolbarBtn onClick={() => setShowCalloutBar((v) => !v)} title="Bloco Callout destacado" label="Bloco Callout destacado">
                    <MessageSquareWarning className="w-4 h-4" />
                  </ToolbarBtn>
                  <ToolbarBtn onClick={insertAccordionBlock} title="Bloco expansível (Acordeão)" label="Bloco expansível (Acordeão)">
                    <ChevronsUpDown className="w-4 h-4" />
                  </ToolbarBtn>
                  <ToolbarBtn onClick={insertCodeBlock} title="Bloco de código" label="Bloco de código">
                    <Code2 className="w-4 h-4" />
                  </ToolbarBtn>
                  <ToolbarBtn onClick={insertMermaidBlock} title="Inserir Diagrama Mermaid" label="Inserir Diagrama Mermaid">
                    <GitBranch className="w-4 h-4" />
                  </ToolbarBtn>
                  <ToolbarBtn onClick={insertMathBlock} title="Inserir Fórmula Matemática (LaTeX)" label="Inserir Fórmula Matemática (LaTeX)">
                    <Sigma className="w-4 h-4" />
                  </ToolbarBtn>
                </>
              )}
              <ToolbarBtn onClick={() => runCommand('insertHorizontalRule')} title="Linha divisória" label="Linha divisória">
                <Minus className="w-4 h-4" />
              </ToolbarBtn>
              <ToolbarBtn onClick={() => setShowEmojiBar((v) => !v)} title="Emojis e símbolos" label="Emojis e símbolos">
                <Smile className="w-4 h-4" />
              </ToolbarBtn>
              <ToolbarBtn onClick={insertTimestamp} title="Inserir data e hora (Ctrl+;)" label="Inserir data e hora (Ctrl+;)">
                <Clock className="w-4 h-4" />
              </ToolbarBtn>
              <ToolbarBtn
                onClick={handleToggleAudioRecording}
                title={isRecordingAudio ? 'Parar e inserir nota de áudio' : 'Gravar nota de áudio (até 45s)'} label={isRecordingAudio ? 'Parar áudio' : 'Gravar áudio'}
              >
                {isRecordingAudio ? (
                  <Square className="w-4 h-4 text-red-600" />
                ) : (
                  <AudioLines className="w-4 h-4" />
                )}
              </ToolbarBtn>
              <ToolbarBtn
                onClick={handleToggleDictation}
                title={isDictating ? 'Parar ditado por voz' : 'Ditar texto por voz (pt-BR)'} label={isDictating ? 'Parar ditado' : 'Ditar por voz'}
              >
                {isDictating ? (
                  <MicOff className="w-4 h-4 text-red-600" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </ToolbarBtn>
              <ToolbarBtn onClick={clearFormatting} title="Limpar formatação" label="Limpar formatação">
                <RemoveFormatting className="w-4 h-4" />
              </ToolbarBtn>
            </div>
          )}

        </div>
      )}

      {/* Selected Image Resize Floating Bar */}
      {canEdit && selectedImgWidth && (
        <div className="flex items-center gap-2 px-4 sm:px-6 py-1.5 bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-emerald-200 dark:border-emerald-900 text-xs shrink-0 print:hidden">
          <span className="font-medium text-emerald-800 dark:text-emerald-300">
            Largura da imagem ({selectedImgWidth}):
          </span>
          {['25%', '50%', '75%', '100%'].map((pct) => (
            <button
              key={pct}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleResizeSelectedImage(pct);
              }}
              className={`px-2 py-0.5 rounded border font-mono text-[11px] ${
                selectedImgWidth === pct
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
              }`}
            >
              {pct}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              selectedImgRef.current = null;
              setSelectedImgWidth(null);
            }}
            className="ml-auto text-slate-400 hover:text-slate-700"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Voice Audio Recording Status Strip */}
      {isRecordingAudio && (
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-2 bg-red-50 dark:bg-red-950/35 border-b border-red-200 dark:border-red-900 text-xs shrink-0 print:hidden">
          <div className="flex items-center gap-2 font-semibold text-red-700 dark:text-red-300">
            <AudioLines className="w-4 h-4" />
            <span>
              Gravando nota de áudio...{' '}
              <span className="font-mono">
                {String(Math.floor(audioSeconds / 60)).padStart(2, '0')}:
                {String(audioSeconds % 60).padStart(2, '0')} / 00:45
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={handleToggleAudioRecording}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-red-600 hover:bg-red-700 text-white font-semibold"
          >
            <Square className="w-3 h-3" />
            <span>Parar e inserir</span>
          </button>
        </div>
      )}

      {/* E2E Decrypted Session Banner */}
      {isNoteEncrypted && sessionDecryptedHtml && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-2 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-900 text-xs shrink-0 print:hidden">
          <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200 font-medium">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Descriptografada apenas nesta sessão. Alterações ficam protegidas localmente.</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleSaveAndSealEncryptedNote}
              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              Salvar criptografado
            </button>
            <button
              type="button"
              onClick={handleHideEncryptedNoteAgain}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-medium"
            >
              Ocultar novamente
            </button>
          </div>
        </div>
      )}

      {/* Reorder / Move Active Checklist Task */}
      {canEdit && activeTodoText && (
        <div className="flex flex-wrap items-center gap-2 px-4 sm:px-6 py-1.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs shrink-0 print:hidden">
          <ListChecks className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span className="text-slate-600 dark:text-slate-300 truncate max-w-[180px]">
            Tarefa: "{activeTodoText}"
          </span>
          <div className="inline-flex items-center rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                moveActiveTodoRow(-1);
              }}
              title="Subir tarefa"
              className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                moveActiveTodoRow(1);
              }}
              title="Descer tarefa"
              className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 border-l border-slate-200 dark:border-slate-800"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
          </div>
          {linkableNotes.length > 0 && (
            <>
              <ArrowRightLeft className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-1" />
              <select
                value={moveTodoTargetId}
                onChange={(e) => setMoveTodoTargetId(e.target.value)}
                className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs max-w-[180px]"
              >
                <option value="">Enviar para outra nota...</option>
                {linkableNotes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title.trim() || 'Nota sem título'}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!moveTodoTargetId}
                onMouseDown={(e) => {
                  e.preventDefault();
                  if (moveTodoTargetId) handleMoveActiveTodoToNote(moveTodoTargetId);
                }}
                className="px-2.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-semibold"
              >
                Mover
              </button>
            </>
          )}
        </div>
      )}

      {/* Callout Picker */}
      {canEdit && showCalloutBar && (
        <div className="flex flex-wrap items-center gap-2 px-4 sm:px-6 py-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs shrink-0 print:hidden">
          <span className="text-slate-500 font-medium">Inserir bloco Callout:</span>
          {[
            { v: 'info' as const, label: 'Nota (Azul)' },
            { v: 'tip' as const, label: 'Dica (Verde)' },
            { v: 'warn' as const, label: 'Alerta (Âmbar)' },
            { v: 'important' as const, label: 'Importante (Vermelho)' },
          ].map((c) => (
            <button
              key={c.v}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                insertCalloutBlock(c.v);
              }}
              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-emerald-500"
            >
              {c.label}
            </button>
          ))}
        </div>
      )}

      {/* Emoji & Symbol Picker */}
      {canEdit && showEmojiBar && (
        <div className="flex flex-wrap items-center gap-1.5 px-4 sm:px-6 py-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs shrink-0 print:hidden">
          {QUICK_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                insertEmojiText(em);
              }}
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-sm"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {/* Text Color Bar */}
      {canEdit && showTextColorBar && (
        <div className="flex flex-wrap items-center gap-2 px-4 sm:px-6 py-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs shrink-0 print:hidden">
          <span className="text-slate-500 font-medium">Cor do texto:</span>
          {TEXT_COLOR_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                applyTextColor(opt.color);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-emerald-500"
            >
              {opt.color && (
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: opt.color }} />
              )}
              <span>{opt.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Note Background Color Bar */}
      {!note.isTrashed && showBgColorBar && (
        <div className="flex flex-wrap items-center gap-2 px-4 sm:px-6 py-2 bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-xs shrink-0 print:hidden">
          <span className="text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
            <Paintbrush className="w-3.5 h-3.5 text-emerald-600" />
            <span>Cor da nota:</span>
          </span>
          {NOTE_BG_THEMES.map((theme) => {
            const active = (note.bgColor ?? null) === theme.id;
            return (
              <button
                key={theme.label}
                type="button"
                onClick={() => onUpdateNote(note.id, { bgColor: theme.id })}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-all ${
                  active
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200 font-semibold ring-1 ring-emerald-500/40'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600 shrink-0"
                  style={{ backgroundColor: theme.swatch }}
                />
                <span>{theme.label}</span>
                {active && <Check className="w-3 h-3 text-emerald-600" />}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowBgColorBar(false)}
            aria-label="Fechar seletor de cor"
            className="ml-auto p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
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
            Inserir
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

      {/* Inline Link & Link Card Popover */}
      {showLinkPopover && (
        <div className="flex flex-col gap-2 px-4 sm:px-6 py-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs shrink-0 print:hidden">
          <form onSubmit={handleAddLink} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://exemplo.com"
              autoFocus
              className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-52 focus:outline-none focus:border-emerald-600"
            />
            <input
              type="text"
              value={linkText}
              onChange={(e) => setLinkText(e.target.value)}
              placeholder="Título do link (opcional)"
              className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-40 focus:outline-none focus:border-emerald-600"
            />
            <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={linkAsCard}
                onChange={(e) => setLinkAsCard(e.target.checked)}
                className="w-3.5 h-3.5 accent-emerald-600"
              />
              <span>Cartão de link</span>
            </label>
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

      {/* Main Content + Optional Split Reference View */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Editable Document Area */}
        <div
          ref={scrollContainerRef}
          onScroll={(e) => {
            const top = e.currentTarget.scrollTop;
            setShowBackToTop(top > 240);
          }}
          className="relative flex-1 overflow-y-auto px-4 sm:px-6 py-5 print:overflow-visible print:p-0"
        >
          {/* Floating Copy Button on Code Blocks in Read Mode */}
          {!canEdit && preCopyPos && (
            <button
              type="button"
              onClick={async () => {
                const codeText = hoveredPreRef.current?.textContent || '';
                try {
                  await navigator.clipboard.writeText(codeText);
                  setPreCopied(true);
                  setTimeout(() => setPreCopied(false), 1800);
                } catch {
                  // Ignore clipboard issues
                }
              }}
              style={{ top: `${preCopyPos.top}px`, right: `${preCopyPos.right}px` }}
              className="absolute z-20 inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-medium border border-slate-600 shadow print:hidden"
            >
              <Copy className="w-3 h-3" />
              <span>{preCopied ? 'Copiado!' : 'Copiar código'}</span>
            </button>
          )}

          {/* Floating Slash "/" Command Menu */}
          {canEdit && showSlashMenu && (
            <div className="sticky top-2 z-30 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-1.5 mb-2 text-xs print:hidden">
              <div className="flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                <span>Inserir bloco (/)</span>
                <button
                  type="button"
                  onClick={() => setShowSlashMenu(false)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  Esc
                </button>
              </div>
              {visibleSlashCommands.map((cmd, idx) => (
                <button
                  key={cmd.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    executeSlashCommand(cmd.id);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 ${
                    idx === slashIndex
                      ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{cmd.label}</span>
                  <span className="text-[11px] text-slate-400">{cmd.hint}</span>
                </button>
              ))}
            </div>
          )}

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

            {/* Interactive Tags, Suggestions & Due Date Bar */}
            <div className="nv-note-meta-bar flex flex-wrap items-center gap-2 pb-4 mb-5 border-b border-slate-200 dark:border-slate-800 print:border-slate-300">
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
                    placeholder="+ etiqueta (ex: proj/web)"
                    className="text-xs text-slate-700 dark:text-slate-300 bg-transparent placeholder:text-slate-400 focus:outline-none w-28 focus:w-40 transition-all"
                  />
                </form>
              )}

              {canEdit &&
                tagSuggestions.map((sg) => (
                  <button
                    key={sg}
                    type="button"
                    onClick={() =>
                      !note.tags.includes(sg) &&
                      onUpdateNote(note.id, { tags: [...note.tags, sg] })
                    }
                    title="Sugestão automática baseada no texto"
                    className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md border border-dashed border-emerald-400/70 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 print:hidden"
                  >
                    + #{sg}
                  </button>
                ))}

              {/* Priority, Due Date, Reminder & Google Calendar Controls */}
              {!note.isTrashed && (canEdit || note.dueDate || note.reminderAt || note.priority) && (
                <div className="ml-auto flex flex-wrap items-center gap-1.5 text-xs print:hidden">
                  {canEdit ? (
                    <select
                      value={note.priority || ''}
                      onChange={(e) =>
                        onUpdateNote(note.id, {
                          priority: (e.target.value || null) as NotePriority | null,
                        })
                      }
                      aria-label="Prioridade da nota"
                      title="Definir prioridade da nota"
                      className={`px-2 py-0.5 rounded border text-[11px] focus:outline-none focus:border-emerald-600 ${
                        note.priority === 'high'
                          ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300 font-semibold'
                          : note.priority === 'medium'
                          ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300 font-medium'
                          : note.priority === 'low'
                          ? 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <option value="">Prioridade: Normal</option>
                      <option value="high">Prioridade: Alta</option>
                      <option value="medium">Prioridade: Média</option>
                      <option value="low">Prioridade: Baixa</option>
                    </select>
                  ) : (
                    note.priority && (
                      <span
                        className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                          note.priority === 'high'
                            ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                            : note.priority === 'medium'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                        }`}
                      >
                        {note.priority === 'high'
                          ? 'Alta prioridade'
                          : note.priority === 'medium'
                          ? 'Média prioridade'
                          : 'Baixa prioridade'}
                      </span>
                    )
                  )}

                  {(canEdit || note.dueDate) && (
                    <>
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
                            aria-label="Data de prazo"
                            title="Definir data de prazo"
                            className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] focus:outline-none focus:border-emerald-600"
                          />
                          {note.dueDate && (
                            <>
                              <select
                                value={note.recurrence || ''}
                                onChange={(e) =>
                                  onUpdateNote(note.id, {
                                    recurrence: (e.target.value || null) as NoteRecurrence | null,
                                  })
                                }
                                aria-label="Recorrência do prazo"
                                className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-[11px]"
                              >
                                <option value="">Sem repetir</option>
                                <option value="weekly">Semanal</option>
                                <option value="monthly">Mensal</option>
                              </select>
                              {note.recurrence && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateNote(note.id, {
                                      dueDate: shiftDueDate(note.dueDate, note.recurrence!),
                                    })
                                  }
                                  title="Avançar prazo para o próximo ciclo"
                                  className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-medium"
                                >
                                  Próximo ciclo
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateNote(note.id, { dueDate: null, recurrence: null })
                                }
                                title="Remover prazo"
                                aria-label="Remover prazo"
                                className="p-0.5 text-slate-400 hover:text-red-600"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </>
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
                            {note.recurrence === 'weekly'
                              ? ' · Semanal'
                              : note.recurrence === 'monthly'
                              ? ' · Mensal'
                              : ''}
                          </span>
                        )
                      )}
                    </>
                  )}

                  {(canEdit || note.reminderAt) && (
                    <div className="inline-flex items-center gap-1">
                      <Bell
                        className={`w-3.5 h-3.5 ${
                          note.reminderAt ? 'text-amber-500' : 'text-slate-400'
                        }`}
                      />
                      {canEdit ? (
                        <>
                          <input
                            type="datetime-local"
                            value={note.reminderAt || ''}
                            onChange={(e) => {
                              const reminderAt = e.target.value ? e.target.value : null;
                              if (
                                reminderAt &&
                                'Notification' in window &&
                                Notification.permission === 'default'
                              ) {
                                void Notification.requestPermission().catch(() => undefined);
                              }
                              onUpdateNote(note.id, { reminderAt });
                            }}
                            aria-label="Lembrete com data e hora exata"
                            title="Definir lembrete com data e hora exata"
                            className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] focus:outline-none focus:border-emerald-600"
                          />
                          {note.reminderAt && (
                            <button
                              type="button"
                              onClick={() => onUpdateNote(note.id, { reminderAt: null })}
                              title="Remover lembrete"
                              aria-label="Remover lembrete"
                              className="p-0.5 text-slate-400 hover:text-red-600"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </>
                      ) : (
                        (() => {
                          const chip = note.reminderAt
                            ? formatReminderChip(note.reminderAt)
                            : null;
                          if (!chip) return null;
                          return (
                            <span
                              className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                                chip.isDue
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                  : 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                              }`}
                            >
                              Lembrete: {chip.label}
                            </span>
                          );
                        })()
                      )}
                    </div>
                  )}

                  {!note.isLocked && (canEdit || note.dueDate || note.reminderAt) && (
                    <a
                      href={buildGoogleCalendarUrl(note)}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Criar evento no Google Agenda com o título, data/hora e resumo desta nota"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-300 text-[11px] font-medium transition-colors"
                    >
                      <CalendarPlus className="w-3 h-3 text-emerald-600" />
                      <span>Google Agenda</span>
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Sealed E2E Encrypted Unlock Screen OR Rich ContentEditable Surface */}
            {isSealedEncryptedView ? (
              <div className="my-6 p-6 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/25 max-w-md space-y-4">
                <div className="flex items-center gap-2.5">
                  <KeyRound className="w-5 h-5 text-amber-600 shrink-0" />
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Conteúdo protegido com AES-256-GCM
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {hasBiometricNotePassword(note.id)
                        ? 'Use sua biometria ou digite a senha para descriptografar localmente.'
                        : 'Digite sua senha para descriptografar localmente nesta sessão.'}
                    </p>
                  </div>
                </div>
                {hasBiometricNotePassword(note.id) && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={isUnlocking}
                      onClick={handleBiometricUnlockNote}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                    >
                      <Fingerprint className="w-4 h-4 shrink-0" />
                      <span>{isUnlocking ? 'Verificando...' : 'Desbloquear com digital / rosto'}</span>
                    </button>
                    <div className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                      ou digite sua senha abaixo
                    </div>
                  </div>
                )}
                <form onSubmit={handleUnlockEncryptedNote} className="space-y-2.5">
                  <input
                    type="password"
                    value={unlockPwInput}
                    onChange={(e) => setUnlockPwInput(e.target.value)}
                    placeholder="Senha da nota..."
                    autoFocus={!hasBiometricNotePassword(note.id)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-600"
                  />
                  {hasBiometricEnrollment() && !hasBiometricNotePassword(note.id) && (
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rememberBioOnUnlock}
                        onChange={(e) => setRememberBioOnUnlock(e.target.checked)}
                        className="w-4 h-4 accent-emerald-600"
                      />
                      <span>Lembrar na biometria deste aparelho</span>
                    </label>
                  )}
                  {unlockError && (
                    <p className="text-xs text-red-600 dark:text-red-400 font-medium">
                      {unlockError}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={isUnlocking || !unlockPwInput}
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>{isUnlocking ? 'Descriptografando...' : 'Descriptografar'}</span>
                  </button>
                </form>
              </div>
            ) : (
              <>
                <div
                  ref={editorRef}
                  contentEditable={canEdit}
                  spellCheck={spellcheck}
                  suppressContentEditableWarning
                  onInput={emitContentChange}
                  onClick={handleEditorClick}
                  onMouseMove={handleEditorMouseMove}
                  onMouseLeave={() => {
                    hoveredPreRef.current = null;
                    setPreCopyPos(null);
                  }}
                  onKeyDown={handleEditorKeyDown}
                  onPaste={handlePaste}
                  className={`notaviva-editor nv-font-${fontSize} nv-family-${editorFontFamily} nv-leading-${editorLineHeight} min-h-[360px] text-slate-800 dark:text-slate-200 print:text-slate-900`}
                />
                <NoteRichPreviews contentHtml={effectiveContentHtml} />
              </>
            )}

            {/* Backlinks Panel */}
            {backlinkNotes.length > 0 && (
              <section className="mt-10 pt-5 border-t border-slate-200 dark:border-slate-800 print:hidden">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                  Notas que mencionam esta ({backlinkNotes.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {backlinkNotes.map((bn) => (
                    <button
                      key={bn.id}
                      type="button"
                      onClick={() => onSelectNote(bn.id)}
                      className="text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500/60 bg-slate-50/70 dark:bg-slate-900/50 transition-colors"
                    >
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                        📄 {bn.title.trim() || 'Nota sem título'}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {bn.contentText || 'Sem texto'}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>

        {/* Optional Split View Reference Pane */}
        {splitReferenceNote && (
          <aside className="hidden lg:flex w-80 xl:w-96 border-l border-slate-200 dark:border-slate-800 flex-col bg-slate-50/60 dark:bg-slate-900/30 shrink-0 print:hidden">
            <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <select
                value={splitReferenceNote.id}
                onChange={(e) => setSplitNoteId(e.target.value)}
                aria-label="Nota de referência"
                className="flex-1 min-w-0 text-xs font-medium px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 truncate"
              >
                {linkableNotes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title.trim() || 'Nota sem título'}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onSelectNote(splitReferenceNote.id)}
                title="Abrir nota de referência como principal"
                className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline shrink-0"
              >
                Abrir
              </button>
              <button
                type="button"
                onClick={() => setSplitNoteId(null)}
                aria-label="Fechar painel dividido"
                className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 text-xs">
              <h4 className="font-display font-bold text-base text-slate-900 dark:text-white mb-2">
                {splitReferenceNote.title.trim() || 'Nota sem título'}
              </h4>
              <div
                className="notaviva-editor nv-font-sm text-slate-700 dark:text-slate-300"
                dangerouslySetInnerHTML={{
                  __html: sanitizeHtml(splitReferenceNote.contentHtml || '<p></p>'),
                }}
              />
            </div>
          </aside>
        )}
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

      {/* Bottom Quiet Metadata Line with Word Goal */}
      <footer className="px-4 sm:px-6 py-2.5 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2 shrink-0 print:hidden">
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

          {!simpleMode && (
            <>
              <span aria-hidden="true">·</span>

              {showWordGoalInput ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = Number(wordGoalDraft);
                    onUpdateNote(note.id, {
                      wordGoal: Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null,
                    });
                    setShowWordGoalInput(false);
                  }}
                  className="inline-flex items-center gap-1"
                >
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={wordGoalDraft}
                    onChange={(e) => setWordGoalDraft(e.target.value)}
                    placeholder="Ex: 500"
                    autoFocus
                    className="w-16 px-1.5 py-0.5 rounded border border-emerald-600 bg-white dark:bg-slate-900 text-[11px]"
                  />
                  <button type="submit" className="text-emerald-600 font-semibold">
                    OK
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowWordGoalInput(false)}
                    className="text-slate-400"
                  >
                    ×
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setWordGoalDraft(wordGoal ? String(wordGoal) : '500');
                    setShowWordGoalInput(true);
                  }}
                  title="Definir meta de palavras para esta nota"
                  className="inline-flex items-center gap-1.5 hover:text-emerald-600 dark:hover:text-emerald-400"
                >
                  <Target className="w-3 h-3" />
                  {wordGoal ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span>
                        Meta {words}/{wordGoal} ({wordGoalPct}%)
                      </span>
                      <span className="w-12 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden inline-block">
                        <span
                          className="block h-full bg-emerald-600 rounded-full"
                          style={{ width: `${wordGoalPct}%` }}
                        />
                      </span>
                    </span>
                  ) : (
                    <span>Meta</span>
                  )}
                </button>
              )}
            </>
          )}
        </div>
      </footer>

      <DrawingPadModal
        isOpen={showDrawingModal}
        onClose={() => setShowDrawingModal(false)}
        onInsertDrawing={handleInsertDrawing}
      />

      <CompareNotesModal
        isOpen={showCompareModal}
        onClose={() => setShowCompareModal(false)}
        currentNote={note}
        allNotes={allNotes}
        onOpenNote={onSelectNote}
      />

      <MindMapModal
        isOpen={showMindMapModal}
        onClose={() => setShowMindMapModal(false)}
        note={note}
        onJumpToHeading={jumpToHeading}
      />

      <SocialCountersModal
        isOpen={showSocialModal}
        onClose={() => setShowSocialModal(false)}
        note={note}
        initialSelectionText={toolSelectionSnapshot}
      />

      <TranslateNoteModal
        isOpen={showTranslateModal}
        onClose={() => setShowTranslateModal(false)}
        note={note}
        initialSelectionText={toolSelectionSnapshot}
        canInsert={canEdit}
        onInsertTranslatedText={handleInsertTranslatedText}
      />

      <OcrExtractModal
        isOpen={showOcrModal}
        onClose={() => setShowOcrModal(false)}
        onInsertTextOnly={(text) => handleInsertTranslatedText(text)}
        onInsertImageAndText={(imageDataUrl, text) => {
          if (!canEdit) return;
          const esc = (s: string) =>
            s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          const textHtml = text
            ? text
                .split(/\r?\n/)
                .filter((l) => l.trim().length > 0)
                .map((l) => `<p>${esc(l)}</p>`)
                .join('')
            : '';
          editorRef.current?.focus();
          document.execCommand(
            'insertHTML',
            false,
            `<img src="${imageDataUrl}" alt="Imagem OCR" style="width: 100%; height: auto;" />${textHtml}<p><br></p>`
          );
          emitContentChange();
        }}
      />

      <ShareNoteModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        note={note}
        notebookName={currentNotebook?.name || 'Geral'}
      />
    </main>
  );
};

function ToolbarBtn({
  onClick,
  title,
  label,
  children,
}: {
  onClick: () => void;
  title: string;
  label?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      // preventDefault no mousedown preserva a seleção do editor; a ação vai
      // no clique para arrastar a barra não disparar a ferramenta sem querer.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`rounded-md text-slate-600 hover:text-slate-950 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 transition-colors shrink-0 ${label ? 'flex min-h-9 items-center gap-2 px-2 py-1.5 text-left text-xs font-medium' : 'p-1.5'}`}
    >
      {children}
      {label && <span>{label}</span>}
    </button>
  );
}

function Divider() {
  return <div className="nv-divider w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1 shrink-0" />;
}
