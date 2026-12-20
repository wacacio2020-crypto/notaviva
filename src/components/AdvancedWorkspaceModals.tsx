import {
  BookOpen,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Columns3,
  FileText,
  Hash,
  KeyRound,
  Moon,
  Network,
  NotebookPen,
  Pause,
  Play,
  Plus,
  Presentation,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import type { ActiveView, Note, Notebook } from '../types';
import { sanitizeHtml } from '../utils/noteHelpers';

/* -------------------------------------------------------------------------- */
/* 1. Command Palette Modal (Ctrl+Shift+P)                                    */
/* -------------------------------------------------------------------------- */

export interface QuickCommandItem {
  id: string;
  label: string;
  hint: string;
  run: () => void;
}

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  notes: Note[];
  notebooks: Notebook[];
  commands: QuickCommandItem[];
  onSelectNote: (id: string) => void;
  onSelectView: (view: ActiveView) => void;
}

type PaletteScope = 'all' | 'commands' | 'notebooks' | 'tags' | 'notes';

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  notes,
  notebooks,
  commands,
  onSelectNote,
  onSelectView,
}) => {
  const [query, setQuery] = useState('');
  const [manualScope, setManualScope] = useState<PaletteScope>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setManualScope('all');
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  const effectiveScope: PaletteScope = useMemo(() => {
    const trimmed = query.trim();
    if (trimmed.startsWith('>')) return 'commands';
    if (trimmed.startsWith('@')) return 'notebooks';
    if (trimmed.startsWith('#')) return 'tags';
    return manualScope;
  }, [manualScope, query]);

  const cleanQuery = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (trimmed.startsWith('>') || trimmed.startsWith('@') || trimmed.startsWith('#')) {
      return trimmed.slice(1).trim();
    }
    return trimmed;
  }, [query]);

  const uniqueTags = useMemo(() => {
    if (!isOpen) return [];
    const counts = new Map<string, number>();
    for (const n of notes) {
      if (n.isTrashed) continue;
      for (const t of n.tags) {
        const clean = t.trim();
        if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [isOpen, notes]);

  const entries = useMemo(() => {
    if (!isOpen) return [];
    const q = cleanQuery;
    const list: Array<{
      key: string;
      kind: 'command' | 'notebook' | 'tag' | 'note';
      title: string;
      subtitle: string;
      action: () => void;
    }> = [];

    if (effectiveScope === 'all' || effectiveScope === 'commands') {
      for (const cmd of commands) {
        if (!q || cmd.label.toLowerCase().includes(q) || cmd.hint.toLowerCase().includes(q)) {
          list.push({
            key: `cmd-${cmd.id}`,
            kind: 'command',
            title: cmd.label,
            subtitle: cmd.hint,
            action: () => {
              onClose();
              cmd.run();
            },
          });
        }
      }
    }

    if (effectiveScope === 'all' || effectiveScope === 'notebooks') {
      for (const nb of notebooks) {
        if (!q || nb.name.toLowerCase().includes(q)) {
          list.push({
            key: `nb-${nb.id}`,
            kind: 'notebook',
            title: `${nb.icon ? `${nb.icon} ` : ''}${nb.name}`,
            subtitle: 'Abrir caderno',
            action: () => {
              onSelectView({ type: 'notebook', notebookId: nb.id });
              onClose();
            },
          });
        }
      }
    }

    if (effectiveScope === 'tags' || (effectiveScope === 'all' && q.length > 0)) {
      for (const [tag, count] of uniqueTags) {
        if (!q || tag.toLowerCase().includes(q)) {
          list.push({
            key: `tag-${tag}`,
            kind: 'tag',
            title: `#${tag}`,
            subtitle: `${count} ${count === 1 ? 'nota' : 'notas'}`,
            action: () => {
              onSelectView({ type: 'tag', tag });
              onClose();
            },
          });
        }
      }
    }

    if (effectiveScope === 'all' || effectiveScope === 'notes') {
      const activeNotes = notes
        .filter((n) => !n.isTrashed)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      for (const n of activeNotes) {
        const title = n.title.trim() || 'Nota sem título';
        const match =
          !q ||
          title.toLowerCase().includes(q) ||
          n.contentText.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q));
        if (match) {
          list.push({
            key: `note-${n.id}`,
            kind: 'note',
            title: `${n.icon ? `${n.icon} ` : ''}${title}`,
            subtitle: n.tags.length > 0 ? `#${n.tags.slice(0, 3).join(' #')}` : 'Abrir nota',
            action: () => {
              onSelectNote(n.id);
              onClose();
            },
          });
        }
      }
    }

    return list.slice(0, 40);
  }, [cleanQuery, commands, effectiveScope, isOpen, notebooks, notes, onClose, onSelectNote, onSelectView, uniqueTags]);

  if (!isOpen) return null;

  const safeIndex = entries.length > 0 ? Math.min(activeIndex, entries.length - 1) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] p-4 bg-slate-950/60"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Paleta de Comandos"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[75vh]"
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-emerald-600 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => (entries.length ? (i + 1) % entries.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) =>
                  entries.length ? (i - 1 + entries.length) % entries.length : 0
                );
              } else if (e.key === 'Enter' && entries[safeIndex]) {
                e.preventDefault();
                entries[safeIndex].action();
              }
            }}
            placeholder="Digite comando (>), caderno (@), #etiqueta ou nome da nota..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-400"
          >
            Esc
          </button>
        </div>

        <div className="flex items-center gap-1 px-3 py-1.5 border-b border-slate-100 dark:border-slate-900 bg-slate-50/70 dark:bg-slate-900/50 overflow-x-auto">
          {(
            [
              { id: 'all', label: 'Tudo' },
              { id: 'commands', label: '> Comandos' },
              { id: 'notebooks', label: '@ Cadernos' },
              { id: 'tags', label: '# Etiquetas' },
              { id: 'notes', label: 'Notas' },
            ] as const
          ).map((tab) => {
            const active = effectiveScope === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setManualScope(tab.id);
                  setActiveIndex(0);
                  if (query.startsWith('>') || query.startsWith('@') || query.startsWith('#')) {
                    setQuery(query.slice(1).trimStart());
                  }
                  inputRef.current?.focus();
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-xs border border-slate-200 dark:border-slate-700'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-1.5 divide-y divide-slate-100/70 dark:divide-slate-900/70">
          {entries.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Nenhum comando, caderno ou nota encontrado.
            </div>
          ) : (
            entries.map((entry, idx) => (
              <button
                key={entry.key}
                type="button"
                onClick={entry.action}
                className={`w-full text-left px-3 py-2.5 rounded-lg flex items-center justify-between gap-3 transition-colors ${
                  idx === safeIndex
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {entry.kind === 'command' ? (
                    <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : entry.kind === 'notebook' ? (
                    <BookOpen className="w-4 h-4 text-sky-500 shrink-0" />
                  ) : entry.kind === 'tag' ? (
                    <Hash className="w-4 h-4 text-violet-500 shrink-0" />
                  ) : (
                    <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <span className="text-xs font-semibold truncate">{entry.title}</span>
                </div>
                <span className="text-[11px] text-slate-400 truncate max-w-[180px] shrink-0 tabular-nums">
                  {entry.subtitle}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Presentation / Slides Mode Modal                                        */
/* -------------------------------------------------------------------------- */

interface PresentationModalProps {
  note: Note | null;
  onClose: () => void;
}

export const PresentationModal: React.FC<PresentationModalProps> = ({ note, onClose }) => {
  const [slideIdx, setSlideIdx] = useState(0);
  const [darkSlides, setDarkSlides] = useState(true);
  const [fontScale, setFontScale] = useState<number>(1);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(true);
  const [showSlideMap, setShowSlideMap] = useState(false);

  const slides = useMemo(() => {
    if (!note) return [];
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const coverHtml = `<h1>${esc(note.title.trim() || 'Nota sem título')}</h1>${
      note.tags.length > 0
        ? `<p style="opacity:0.7">#${note.tags.map(esc).join(' · #')}</p>`
        : ''
    }`;

    const parser = new DOMParser();
    const doc = parser.parseFromString(sanitizeHtml(note.contentHtml || '<p></p>'), 'text/html');
    const children = Array.from(doc.body.children);

    const chunks: string[] = [];
    let currentChunk = '';
    for (const el of children) {
      const tag = el.tagName.toUpperCase();
      if (tag === 'HR') {
        if (currentChunk.trim()) {
          chunks.push(currentChunk);
          currentChunk = '';
        }
        continue;
      }
      if ((tag === 'H1' || tag === 'H2') && currentChunk.trim()) {
        chunks.push(currentChunk);
        currentChunk = el.outerHTML;
        continue;
      }
      currentChunk += el.outerHTML;
    }
    if (currentChunk.trim()) chunks.push(currentChunk);

    return chunks.length > 0 ? [coverHtml, ...chunks] : [coverHtml];
  }, [note]);

  useEffect(() => {
    setSlideIdx(0);
    setElapsedSeconds(0);
    setTimerRunning(true);
  }, [note?.id]);

  useEffect(() => {
    if (!note || !timerRunning) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [note, timerRunning]);

  useEffect(() => {
    if (!note) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        setSlideIdx((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setSlideIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setSlideIdx(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setSlideIdx(Math.max(0, slides.length - 1));
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [note, onClose, slides.length]);

  if (!note) return null;

  const safeSlide = Math.min(slideIdx, Math.max(0, slides.length - 1));
  const progressPct = slides.length > 1 ? Math.round(((safeSlide + 1) / slides.length) * 100) : 100;
  const mins = String(Math.floor(elapsedSeconds / 60)).padStart(2, '0');
  const secs = String(elapsedSeconds % 60).padStart(2, '0');

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col transition-colors ${
        darkSlides ? 'bg-slate-950 text-slate-100 dark' : 'bg-white text-slate-900'
      }`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 min-h-14 py-2 border-b border-slate-500/20 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Presentation className="w-4 h-4 text-emerald-500 shrink-0" />
          <span className="text-xs font-semibold truncate">
            {note.title.trim() || 'Apresentação'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-500/10 text-xs font-mono tabular-nums">
            <span>
              {mins}:{secs}
            </span>
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              title={timerRunning ? 'Pausar cronômetro' : 'Retomar cronômetro'}
              className="p-0.5 rounded hover:bg-slate-500/20"
            >
              {timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={() => setElapsedSeconds(0)}
              title="Zerar cronômetro"
              className="p-0.5 rounded hover:bg-slate-500/20"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>

          <div className="hidden sm:inline-flex items-center rounded-lg border border-slate-500/25 overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => setFontScale((s) => Math.max(0.8, +(s - 0.15).toFixed(2)))}
              title="Diminuir fonte do slide"
              className="px-2 py-1 hover:bg-slate-500/15"
            >
              A-
            </button>
            <button
              type="button"
              onClick={() => setFontScale((s) => Math.min(1.45, +(s + 0.15).toFixed(2)))}
              title="Aumentar fonte do slide"
              className="px-2 py-1 hover:bg-slate-500/15 border-l border-slate-500/25"
            >
              A+
            </button>
          </div>

          {slides.length > 1 && (
            <button
              type="button"
              onClick={() => setShowSlideMap((v) => !v)}
              className="px-2 py-1 rounded-lg hover:bg-slate-500/15 text-xs font-mono tabular-nums opacity-85 whitespace-nowrap"
              title="Abrir seletor de slides"
            >
              Slide {safeSlide + 1} / {slides.length}
            </button>
          )}

          <button
            type="button"
            onClick={() => setDarkSlides((d) => !d)}
            title="Alternar tema dos slides"
            className="p-2 rounded-lg hover:bg-slate-500/15"
          >
            {darkSlides ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Sair da apresentação"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-500/15 hover:bg-slate-500/25 text-xs font-semibold whitespace-nowrap"
          >
            <X className="w-4 h-4" />
            <span>Sair</span>
          </button>
        </div>
      </header>

      {showSlideMap && slides.length > 1 && (
        <div className="px-4 sm:px-6 py-2 border-b border-slate-500/20 flex items-center gap-1.5 overflow-x-auto bg-slate-500/5 shrink-0">
          {slides.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setSlideIdx(idx)}
              className={`px-2.5 py-1 rounded-md text-xs font-mono tabular-nums whitespace-nowrap transition-colors ${
                idx === safeSlide
                  ? 'bg-emerald-600 text-white font-semibold'
                  : 'bg-slate-500/15 hover:bg-slate-500/25 opacity-80'
              }`}
            >
              {idx === 0 ? 'Capa' : `Slide ${idx + 1}`}
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 overflow-y-auto flex items-center justify-center p-6 sm:p-12">
        <div
          className="w-full max-w-4xl notaviva-editor nv-font-lg origin-center transition-transform"
          style={{ fontSize: `${Math.round(fontScale * 100)}%` }}
          dangerouslySetInnerHTML={{ __html: slides[safeSlide] || '' }}
        />
      </div>

      <footer className="px-4 sm:px-6 py-3 border-t border-slate-500/20 flex items-center justify-between gap-4 shrink-0">
        <button
          type="button"
          disabled={safeSlide === 0}
          onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-500/30 disabled:opacity-35 text-xs font-semibold whitespace-nowrap"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Anterior</span>
        </button>

        <div className="flex-1 max-w-md h-1.5 rounded-full bg-slate-500/20 overflow-hidden">
          <div
            className="h-full bg-emerald-500 transition-all"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <button
          type="button"
          disabled={safeSlide >= slides.length - 1}
          onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-35 text-white text-xs font-semibold whitespace-nowrap"
        >
          <span>Próximo</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </footer>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. Knowledge Graph Modal                                                   */
/* -------------------------------------------------------------------------- */

interface KnowledgeGraphModalProps {
  isOpen: boolean;
  onClose: () => void;
  notes: Note[];
  notebooks: Notebook[];
  selectedNoteId: string | null;
  onSelectNote: (id: string) => void;
}

export const KnowledgeGraphModal: React.FC<KnowledgeGraphModalProps> = ({
  isOpen,
  onClose,
  notes,
  notebooks,
  selectedNoteId,
  onSelectNote,
}) => {
  const [showTagEdges, setShowTagEdges] = useState(true);
  const [filterText, setFilterText] = useState('');
  const [zoom, setZoom] = useState(1);

  const graph = useMemo(() => {
    if (!isOpen) {
      return {
        W: 720,
        H: 480,
        nodes: [] as Array<{ id: string; title: string; color: string; x: number; y: number }>,
        nodeIndex: new Map<string, { id: string; title: string; color: string; x: number; y: number }>(),
        edges: [] as Array<{ from: string; to: string; kind: 'link' | 'tag' }>,
      };
    }

    const active = notes.filter((n) => !n.isTrashed && !n.isArchived).slice(0, 60);
    const q = filterText.trim().toLowerCase();
    const visible = q
      ? active.filter(
          (n) =>
            n.title.toLowerCase().includes(q) ||
            n.tags.some((t) => t.toLowerCase().includes(q))
        )
      : active;

    const nbColorMap = new Map(notebooks.map((nb) => [nb.id, nb.color || '#10b981']));
    const W = 720;
    const H = 480;
    const cx = W / 2;
    const cy = H / 2;
    const radius = Math.min(W, H) * 0.37;

    const nodes = visible.map((n, idx) => {
      const angle = (idx / Math.max(1, visible.length)) * Math.PI * 2 - Math.PI / 2;
      const ringFactor = visible.length > 20 && idx % 2 === 1 ? 0.68 : 1;
      return {
        id: n.id,
        title: n.title.trim() || 'Sem título',
        color: nbColorMap.get(n.notebookId) || '#10b981',
        x: cx + Math.cos(angle) * radius * ringFactor,
        y: cy + Math.sin(angle) * radius * ringFactor,
      };
    });

    const nodeIndex = new Map(nodes.map((nd) => [nd.id, nd]));
    const edges: Array<{ from: string; to: string; kind: 'link' | 'tag' }> = [];

    for (const n of visible) {
      const linkMatches = n.contentHtml.matchAll(/data-note-id="([^"]+)"|#nv-note:([a-zA-Z0-9_-]+)/g);
      for (const m of linkMatches) {
        const targetId = m[1] || m[2];
        if (targetId && targetId !== n.id && nodeIndex.has(targetId)) {
          edges.push({ from: n.id, to: targetId, kind: 'link' });
        }
      }
    }

    if (showTagEdges) {
      const tagSets = visible.map((n) => new Set(n.tags));
      for (let i = 0; i < visible.length; i++) {
        const tagsA = tagSets[i];
        if (tagsA.size === 0) continue;
        for (let j = i + 1; j < visible.length; j++) {
          const tagsB = tagSets[j];
          if (tagsB.size === 0) continue;
          let shared = false;
          for (const t of tagsA) {
            if (tagsB.has(t)) {
              shared = true;
              break;
            }
          }
          if (shared) {
            edges.push({ from: visible[i].id, to: visible[j].id, kind: 'tag' });
          }
        }
      }
    }

    return { W, H, nodes, nodeIndex, edges };
  }, [filterText, isOpen, notebooks, notes, showTagEdges]);

  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Grafo de Conhecimento"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Network className="w-4 h-4 text-emerald-600" />
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Grafo de Conhecimento ({graph.nodes.length} notas · {graph.edges.length} conexões)
            </h2>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filtrar nós ou #tag..."
              className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
            />
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showTagEdges}
                onChange={(e) => setShowTagEdges(e.target.checked)}
                className="accent-emerald-600"
              />
              <span>Conectar por #etiqueta</span>
            </label>
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Diminuir zoom"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.15).toFixed(2)))}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Aumentar zoom"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar grafo"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-50 dark:bg-slate-900/50 flex items-center justify-center p-2">
          <svg
            viewBox={`0 0 ${graph.W} ${graph.H}`}
            style={{ transform: `scale(${zoom})`, transformOrigin: 'center' }}
            className="w-full max-w-[760px] h-auto transition-transform"
          >
            {graph.edges.map((edge, idx) => {
              const a = graph.nodeIndex.get(edge.from);
              const b = graph.nodeIndex.get(edge.to);
              if (!a || !b) return null;
              return (
                <line
                  key={`${edge.from}-${edge.to}-${idx}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={edge.kind === 'link' ? '#10b981' : '#94a3b8'}
                  strokeWidth={edge.kind === 'link' ? 2 : 1}
                  strokeDasharray={edge.kind === 'tag' ? '4 4' : undefined}
                  strokeOpacity={edge.kind === 'link' ? 0.75 : 0.35}
                />
              );
            })}

            {graph.nodes.map((nd) => {
              const isSelected = nd.id === selectedNoteId;
              return (
                <g
                  key={nd.id}
                  onClick={() => {
                    onSelectNote(nd.id);
                    onClose();
                  }}
                  className="cursor-pointer"
                >
                  <circle
                    cx={nd.x}
                    cy={nd.y}
                    r={isSelected ? 10 : 7}
                    fill={nd.color}
                    stroke={isSelected ? '#ffffff' : 'transparent'}
                    strokeWidth={2}
                  />
                  <text
                    x={nd.x}
                    y={nd.y + 18}
                    textAnchor="middle"
                    className="fill-slate-700 dark:fill-slate-300 text-[10px] font-medium select-none"
                  >
                    {nd.title.slice(0, 20)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="px-5 py-2.5 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>Clique em qualquer nó para abrir a nota diretamente.</span>
          <span className="flex items-center gap-3">
            <span className="text-emerald-600 font-semibold">— Link interno entre notas</span>
            <span>--- Mesma etiqueta</span>
          </span>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. Per-Note End-to-End Encryption Modal                                    */
/* -------------------------------------------------------------------------- */

interface EncryptNoteModalProps {
  isOpen: boolean;
  mode: 'encrypt' | 'remove';
  noteTitle: string;
  biometricsAvailable?: boolean;
  onClose: () => void;
  onConfirm: (password: string, enableBiometrics: boolean) => Promise<void>;
}

export const EncryptNoteModal: React.FC<EncryptNoteModalProps> = ({
  isOpen,
  mode,
  noteTitle,
  biometricsAvailable = false,
  onClose,
  onConfirm,
}) => {
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [rememberBio, setRememberBio] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPassword('');
      setConfirmPw('');
      setRememberBio(biometricsAvailable);
      setError(null);
      setBusy(false);
    }
  }, [isOpen, biometricsAvailable]);

  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 4) {
      setError('Digite uma senha com pelo menos 4 caracteres.');
      return;
    }
    if (mode === 'encrypt' && password !== confirmPw) {
      setError('As duas senhas não coincidem.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm(password, mode === 'encrypt' && biometricsAvailable && rememberBio);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha na operação.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Criptografia de Nota"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-600" />
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {mode === 'encrypt' ? 'Criptografar nota (AES-256)' : 'Remover criptografia da nota'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
            {mode === 'encrypt'
              ? `O conteúdo de "${noteTitle || 'Nota sem título'}" será cifrado localmente no seu dispositivo com AES-256-GCM antes de salvar. Guarde sua senha com segurança — ela não fica armazenada em lugar nenhum.`
              : `Digite a senha atual para descriptografar permanentemente "${noteTitle || 'Nota sem título'}".`}
          </p>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Senha
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              placeholder="Mínimo 4 caracteres"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-600"
            />
          </div>

          {mode === 'encrypt' && (
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Confirmar senha
              </label>
              <input
                type="password"
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                placeholder="Repita a senha"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-600"
              />
            </div>
          )}

          {mode === 'encrypt' && biometricsAvailable && (
            <label className="flex items-center gap-2 pt-1 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={rememberBio}
                onChange={(e) => setRememberBio(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              <span>Permitir abrir com digital/rosto neste aparelho</span>
            </label>
          )}

          {error && <p className="text-red-600 dark:text-red-400 font-medium">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-900"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold"
            >
              {busy
                ? 'Processando...'
                : mode === 'encrypt'
                ? 'Criptografar agora'
                : 'Descriptografar nota'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// Re-export icons unused check guard (ensuring clean tree shaking / TS)
export const _ModalIcons = {
  CalendarPlus,
  Columns3,
  NotebookPen,
  Plus,
  Upload,
};
