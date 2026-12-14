import {
  ArrowLeftRight,
  BrainCircuit,
  Check,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  Hash,
  Languages,
  Maximize2,
  Minimize2,
  Paintbrush,
  PenTool,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Note, NoteBgColor, NoteCoverColor } from '../types';
import { countWords, formatFullDate, htmlToPlainText, sanitizeHtml } from '../utils/noteHelpers';

export const NOTE_BG_THEMES: Array<{
  id: NoteBgColor | null;
  label: string;
  swatch: string;
  surfaceClass: string;
}> = [
  {
    id: null,
    label: 'Padrão',
    swatch: '#ffffff',
    surfaceClass: 'bg-white dark:bg-slate-950',
  },
  {
    id: 'cream',
    label: 'Creme',
    swatch: '#fef3c7',
    surfaceClass: 'bg-[#fef9ec] dark:bg-[#241f14]',
  },
  {
    id: 'mint',
    label: 'Menta',
    swatch: '#bbf7d0',
    surfaceClass: 'bg-[#effaf3] dark:bg-[#0f2419]',
  },
  {
    id: 'sky',
    label: 'Céu',
    swatch: '#bae6fd',
    surfaceClass: 'bg-[#f0f7ff] dark:bg-[#0f1f30]',
  },
  {
    id: 'lavender',
    label: 'Lavanda',
    swatch: '#ddd6fe',
    surfaceClass: 'bg-[#f6f2ff] dark:bg-[#1e1633]',
  },
  {
    id: 'peach',
    label: 'Pêssego',
    swatch: '#fed7aa',
    surfaceClass: 'bg-[#fff4ed] dark:bg-[#2b1810]',
  },
  {
    id: 'rose',
    label: 'Rosa',
    swatch: '#fecdd3',
    surfaceClass: 'bg-[#fff1f5] dark:bg-[#2a131c]',
  },
];

export const NOTE_COVER_THEMES: Array<{
  id: NoteCoverColor | null;
  label: string;
  swatch: string;
  bannerClass: string;
  barClass: string;
}> = [
  {
    id: null,
    label: 'Sem capa',
    swatch: 'transparent',
    bannerClass: '',
    barClass: '',
  },
  {
    id: 'emerald',
    label: 'Esmeralda',
    swatch: '#10b981',
    bannerClass: 'bg-gradient-to-r from-emerald-500/20 via-teal-500/15 to-emerald-600/10 dark:from-emerald-500/25 dark:via-teal-500/15 dark:to-emerald-950/30',
    barClass: 'bg-emerald-500',
  },
  {
    id: 'sky',
    label: 'Oceano',
    swatch: '#0ea5e9',
    bannerClass: 'bg-gradient-to-r from-sky-500/20 via-blue-500/15 to-cyan-500/10 dark:from-sky-500/25 dark:via-blue-500/15 dark:to-sky-950/30',
    barClass: 'bg-sky-500',
  },
  {
    id: 'amber',
    label: 'Âmbar',
    swatch: '#f59e0b',
    bannerClass: 'bg-gradient-to-r from-amber-500/20 via-orange-400/15 to-yellow-500/10 dark:from-amber-500/25 dark:via-orange-500/15 dark:to-amber-950/30',
    barClass: 'bg-amber-500',
  },
  {
    id: 'violet',
    label: 'Violeta',
    swatch: '#8b5cf6',
    bannerClass: 'bg-gradient-to-r from-violet-500/20 via-indigo-500/15 to-fuchsia-500/10 dark:from-violet-500/25 dark:via-indigo-500/15 dark:to-violet-950/30',
    barClass: 'bg-violet-500',
  },
  {
    id: 'rose',
    label: 'Coral',
    swatch: '#f43f5e',
    bannerClass: 'bg-gradient-to-r from-rose-500/20 via-pink-500/15 to-orange-400/10 dark:from-rose-500/25 dark:via-pink-500/15 dark:to-rose-950/30',
    barClass: 'bg-rose-500',
  },
  {
    id: 'slate',
    label: 'Grafite',
    swatch: '#64748b',
    bannerClass: 'bg-gradient-to-r from-slate-400/25 via-slate-500/15 to-slate-300/10 dark:from-slate-600/35 dark:via-slate-700/25 dark:to-slate-900/30',
    barClass: 'bg-slate-500',
  },
];

export const NOTE_ICON_PRESETS = ['📝', '💡', '🚀', '📌', '✅', '📅', '📚', '💼', '🏠', '🎯', '🔥', '💰', '❤️', '🛠️'];

export function getNoteBgSurfaceClass(bgColor?: NoteBgColor | null): string {
  const found = NOTE_BG_THEMES.find((t) => t.id === (bgColor ?? null));
  return found ? found.surfaceClass : 'bg-white dark:bg-slate-950';
}

export function getNoteBgSwatch(bgColor?: NoteBgColor | null): string | null {
  if (!bgColor) return null;
  return NOTE_BG_THEMES.find((t) => t.id === bgColor)?.swatch || null;
}

export function getNoteCoverTheme(coverColor?: NoteCoverColor | null) {
  if (!coverColor) return null;
  return NOTE_COVER_THEMES.find((t) => t.id === coverColor) || null;
}

/* -------------------------------------------------------------------------- */
/* 1. Freehand Drawing Pad Modal                                              */
/* -------------------------------------------------------------------------- */

interface DrawingPadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertDrawing: (pngDataUrl: string) => void;
}

const PEN_COLORS = ['#0f172a', '#059669', '#0284c7', '#dc2626', '#d97706', '#7c3aed'];

export const DrawingPadModal: React.FC<DrawingPadModalProps> = ({
  isOpen,
  onClose,
  onInsertDrawing,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const undoStackRef = useRef<ImageData[]>([]);

  const [penColor, setPenColor] = useState('#0f172a');
  const [brushSize, setBrushSize] = useState(4);
  const [isEraser, setIsEraser] = useState(false);
  const [hasStrokes, setHasStrokes] = useState(false);

  const resetCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    undoStackRef.current = [];
    setHasStrokes(false);
  };

  useEffect(() => {
    if (!isOpen) return;
    const timer = requestAnimationFrame(() => resetCanvas());
    return () => cancelAnimationFrame(timer);
  }, [isOpen]);

  if (!isOpen) return null;

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    undoStackRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (undoStackRef.current.length > 25) undoStackRef.current.shift();

    const pt = getCoords(e);
    drawingRef.current = true;
    lastPointRef.current = pt;

    ctx.beginPath();
    ctx.arc(pt.x, pt.y, (isEraser ? brushSize * 2 : brushSize) / 2, 0, Math.PI * 2);
    ctx.fillStyle = isEraser ? '#ffffff' : penColor;
    ctx.fill();
    setHasStrokes(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPointRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const pt = getCoords(e);

    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.strokeStyle = isEraser ? '#ffffff' : penColor;
    ctx.lineWidth = isEraser ? brushSize * 2.5 : brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const prev = undoStackRef.current.pop();
    if (prev) {
      ctx.putImageData(prev, 0, 0);
    }
  };

  const handleInsert = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    onInsertDrawing(dataUrl);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Desenhar à mão"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <PenTool className="w-4 h-4 text-emerald-600" />
            <span>Desenho à Mão Livre</span>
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

        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            {PEN_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setIsEraser(false);
                  setPenColor(c);
                }}
                aria-label={`Cor ${c}`}
                className={`w-6 h-6 rounded-full border-2 transition-transform ${
                  !isEraser && penColor === c
                    ? 'border-emerald-500 scale-110'
                    : 'border-white dark:border-slate-800'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>

          <div className="w-px h-5 bg-slate-200 dark:bg-slate-700" />

          <div className="flex items-center gap-1">
            {[2, 4, 8, 12].map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setBrushSize(sz)}
                className={`px-2 py-1 rounded border font-mono text-[11px] ${
                  brushSize === sz
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {sz}px
              </button>
            ))}
          </div>

          <div className="w-px h-5 bg-slate-200 dark:bg-slate-700" />

          <button
            type="button"
            onClick={() => setIsEraser((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border font-medium ${
              isEraser
                ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>Borracha</span>
          </button>

          <button
            type="button"
            onClick={handleUndo}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Desfazer</span>
          </button>

          <button
            type="button"
            onClick={resetCanvas}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Limpar</span>
          </button>
        </div>

        <div className="p-4 bg-slate-100 dark:bg-slate-900 flex items-center justify-center overflow-auto">
          <canvas
            ref={canvasRef}
            width={760}
            height={420}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="w-full max-w-[760px] aspect-[760/420] bg-white rounded-xl border border-slate-300 dark:border-slate-700 shadow-sm touch-none cursor-crosshair"
          />
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Funciona com mouse, dedo ou caneta stylus.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!hasStrokes}
              onClick={handleInsert}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-semibold"
            >
              Inserir desenho na nota
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Compare Notes Modal                                                     */
/* -------------------------------------------------------------------------- */

interface CompareNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentNote: Note;
  allNotes: Note[];
  onOpenNote: (noteId: string) => void;
}

function splitCleanLines(html: string): string[] {
  const doc = new DOMParser().parseFromString(html || '', 'text/html');
  const blocks = Array.from(doc.body.querySelectorAll('p, h1, h2, h3, h4, li, blockquote, pre, .nv-todo'));
  if (blocks.length > 0) {
    return blocks
      .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
  }
  return htmlToPlainText(html)
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export const CompareNotesModal: React.FC<CompareNotesModalProps> = ({
  isOpen,
  onClose,
  currentNote,
  allNotes,
  onOpenNote,
}) => {
  const candidateNotes = useMemo(
    () => allNotes.filter((n) => n.id !== currentNote.id && !n.isTrashed && !n.isLocked),
    [allNotes, currentNote.id]
  );
  const [targetId, setTargetId] = useState<string>('');
  const [onlyDiffs, setOnlyDiffs] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (!targetId || !candidateNotes.some((n) => n.id === targetId)) {
      setTargetId(candidateNotes[0]?.id || '');
    }
  }, [isOpen, candidateNotes, targetId]);

  const targetNote = useMemo(
    () => candidateNotes.find((n) => n.id === targetId) || null,
    [candidateNotes, targetId]
  );

  const comparison = useMemo(() => {
    if (!targetNote) return null;
    const leftLines = splitCleanLines(currentNote.contentHtml);
    const rightLines = splitCleanLines(targetNote.contentHtml);
    const leftSet = new Set(leftLines);
    const rightSet = new Set(rightLines);

    const rows: Array<{
      side: 'same' | 'left' | 'right';
      text: string;
    }> = [];

    leftLines.forEach((line) => {
      if (rightSet.has(line)) {
        if (!onlyDiffs) rows.push({ side: 'same', text: line });
      } else {
        rows.push({ side: 'left', text: line });
      }
    });

    rightLines.forEach((line) => {
      if (!leftSet.has(line)) {
        rows.push({ side: 'right', text: line });
      }
    });

    return {
      leftWords: countWords(currentNote.contentText),
      rightWords: countWords(targetNote.contentText),
      leftOnlyCount: leftLines.filter((l) => !rightSet.has(l)).length,
      rightOnlyCount: rightLines.filter((l) => !leftSet.has(l)).length,
      rows,
    };
  }, [currentNote, targetNote, onlyDiffs]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Comparar com outra nota"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <ArrowLeftRight className="w-4 h-4 text-emerald-600" />
            <span>Comparar Notas Lado a Lado</span>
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

        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Comparar com:</span>
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 max-w-xs"
            >
              {candidateNotes.length === 0 ? (
                <option value="">Nenhuma outra nota disponível</option>
              ) : (
                candidateNotes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title.trim() || 'Nota sem título'}
                  </option>
                ))
              )}
            </select>
            {targetNote && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenNote(targetNote.id);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-emerald-700 dark:text-emerald-400 font-medium"
              >
                <span>Abrir esta nota</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>

          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={onlyDiffs}
              onChange={(e) => setOnlyDiffs(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
            <span>Mostrar resumo apenas das diferenças</span>
          </label>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!targetNote || !comparison ? (
            <div className="text-center py-12 text-xs text-slate-500 dark:text-slate-400">
              Crie ou selecione outra nota não bloqueada para comparar lado a lado.
            </div>
          ) : onlyDiffs ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-3 text-xs mb-3">
                <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-300 font-medium">
                  Exclusivos na nota atual: {comparison.leftOnlyCount}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300 font-medium">
                  Exclusivos em &ldquo;{targetNote.title.trim() || 'Nota sem título'}&rdquo;: {comparison.rightOnlyCount}
                </span>
              </div>
              {comparison.rows.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  As duas notas possuem exatamente as mesmas linhas de texto!
                </p>
              ) : (
                comparison.rows.map((row, i) => (
                  <div
                    key={i}
                    className={`px-3 py-2 rounded-lg text-xs border ${
                      row.side === 'left'
                        ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900 text-amber-950 dark:text-amber-100'
                        : row.side === 'right'
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900 text-emerald-950 dark:text-emerald-100'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span className="font-mono font-bold mr-2">
                      {row.side === 'left' ? '− Atual:' : row.side === 'right' ? '+ Outra:' : '='}
                    </span>
                    {row.text}
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    Nota atual: {currentNote.title.trim() || 'Nota sem título'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {comparison.leftWords} palavras · {formatFullDate(currentNote.updatedAt)}
                  </div>
                </div>
                <div
                  className="p-4 notaviva-editor nv-font-sm text-slate-800 dark:text-slate-200 max-h-[55vh] overflow-y-auto"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeHtml(currentNote.contentHtml || '<p></p>'),
                  }}
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    Comparada: {targetNote.title.trim() || 'Nota sem título'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {comparison.rightWords} palavras · {formatFullDate(targetNote.updatedAt)}
                  </div>
                </div>
                <div
                  className="p-4 notaviva-editor nv-font-sm text-slate-800 dark:text-slate-200 max-h-[55vh] overflow-y-auto"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeHtml(targetNote.contentHtml || '<p></p>'),
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. Mind Map of Headings Modal                                              */
/* -------------------------------------------------------------------------- */

interface MindMapNode {
  id: string;
  label: string;
  level: 1 | 2 | 3;
  occurrence: number;
  subItems: string[];
}

function extractMindMapTree(html: string): MindMapNode[] {
  if (!html) return [];
  const doc = new DOMParser().parseFromString(sanitizeHtml(html), 'text/html');
  const nodes: MindMapNode[] = [];
  const headings = Array.from(doc.querySelectorAll('h1, h2, h3'));

  headings.forEach((h, idx) => {
    const label = (h.textContent || '').trim();
    if (!label) return;
    const level: 1 | 2 | 3 = h.tagName === 'H1' ? 1 : h.tagName === 'H2' ? 2 : 3;
    const subItems: string[] = [];

    let cursor = h.nextElementSibling;
    while (cursor && !/^H[1-3]$/.test(cursor.tagName)) {
      if (cursor.tagName === 'UL' || cursor.tagName === 'OL') {
        cursor.querySelectorAll('li').forEach((li) => {
          const t = (li.textContent || '').trim();
          if (t && subItems.length < 6) subItems.push(t.slice(0, 80));
        });
      } else if (cursor.classList.contains('nv-todo')) {
        const t = (cursor.textContent || '').trim();
        if (t && subItems.length < 6) subItems.push(t.slice(0, 80));
      }
      cursor = cursor.nextElementSibling;
    }

    nodes.push({
      id: `mm-${idx}`,
      label,
      level,
      occurrence: idx,
      subItems,
    });
  });

  return nodes;
}

const BRANCH_COLORS = [
  'border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200',
  'border-sky-400 bg-sky-50/70 dark:bg-sky-950/35 text-sky-900 dark:text-sky-200',
  'border-violet-400 bg-violet-50/70 dark:bg-violet-950/35 text-violet-900 dark:text-violet-200',
  'border-amber-400 bg-amber-50/70 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200',
  'border-rose-400 bg-rose-50/70 dark:bg-rose-950/35 text-rose-900 dark:text-rose-200',
];

interface MindMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  note: Note;
  onJumpToHeading: (occurrence: number) => void;
}

export const MindMapModal: React.FC<MindMapModalProps> = ({
  isOpen,
  onClose,
  note,
  onJumpToHeading,
}) => {
  const nodes = useMemo(() => extractMindMapTree(note.contentHtml), [note.contentHtml]);

  if (!isOpen) return null;

  const rootTitle = note.title.trim() || 'Nota sem título';

  const handleDownloadSvg = () => {
    const lineH = 44;
    const height = Math.max(240, nodes.length * lineH + 100);
    const width = 760;
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const rootY = Math.round(height / 2);

    const branches = nodes
      .map((node, i) => {
        const y = 50 + i * lineH;
        const x = node.level === 1 ? 300 : node.level === 2 ? 340 : 380;
        return `
          <path d="M 210 ${rootY} C 255 ${rootY}, 255 ${y}, ${x} ${y}" fill="none" stroke="#10b981" stroke-width="2"/>
          <rect x="${x}" y="${y - 14}" width="340" height="28" rx="8" fill="#ecfdf5" stroke="#10b981"/>
          <text x="${x + 12}" y="${y + 5}" font-family="sans-serif" font-size="13" fill="#064e3b">${esc(
            node.label.slice(0, 42)
          )}</text>
        `;
      })
      .join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="20" y="${rootY - 22}" width="190" height="44" rx="12" fill="#059669"/>
      <text x="115" y="${rootY + 5}" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="14" fill="#ffffff">${esc(
        rootTitle.slice(0, 24)
      )}</text>
      ${branches}
    </svg>`;

    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${rootTitle.toLowerCase().replace(/[^a-z0-9]+/gi, '-') || 'mapa-mental'}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mapa mental dos títulos"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <BrainCircuit className="w-4 h-4 text-emerald-600" />
            <span>Mapa Mental dos Títulos</span>
          </div>
          <div className="flex items-center gap-2">
            {nodes.length > 0 && (
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar SVG</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-slate-50/70 dark:bg-slate-900/40">
          {nodes.length === 0 ? (
            <div className="text-center py-12 space-y-2 text-xs text-slate-500 dark:text-slate-400">
              <BrainCircuit className="w-9 h-9 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Nenhum título (H1, H2 ou H3) encontrado nesta nota.
              </p>
              <p>
                Adicione títulos H1, H2 ou H3 e listas na sua nota para montar o mapa mental automaticamente.
              </p>
            </div>
          ) : (
            <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
              {/* Root Node */}
              <div className="shrink-0 px-5 py-3.5 rounded-2xl bg-emerald-600 text-white shadow-lg max-w-[220px]">
                <div className="text-[10px] uppercase tracking-wider opacity-80 font-semibold">
                  Tema Central
                </div>
                <div className="font-display font-bold text-sm leading-snug mt-0.5">
                  {rootTitle}
                </div>
              </div>

              {/* Branches */}
              <div className="flex-1 space-y-3 border-l-2 border-emerald-400/50 pl-5 w-full">
                {nodes.map((node, idx) => {
                  const tone = BRANCH_COLORS[idx % BRANCH_COLORS.length];
                  const indent = node.level === 1 ? 'ml-0' : node.level === 2 ? 'ml-4' : 'ml-8';
                  return (
                    <div key={node.id} className={indent}>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onJumpToHeading(node.occurrence);
                        }}
                        className={`w-full text-left px-4 py-2.5 rounded-xl border-l-4 border shadow-xs hover:shadow-md transition-all ${tone}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs sm:text-sm">{node.label}</span>
                          <span className="text-[10px] font-mono opacity-65 shrink-0">
                            H{node.level}
                          </span>
                        </div>
                        {node.subItems.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {node.subItems.map((sub, sIdx) => (
                              <span
                                key={sIdx}
                                className="text-[11px] px-2 py-0.5 rounded-md bg-white/75 dark:bg-slate-950/60 border border-black/5 dark:border-white/10"
                              >
                                • {sub}
                              </span>
                            ))}
                          </div>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. Social Media Character Counters Modal                                   */
/* -------------------------------------------------------------------------- */

interface SocialCountersModalProps {
  isOpen: boolean;
  onClose: () => void;
  note: Note;
  initialSelectionText?: string;
}

const SOCIAL_LIMITS = [
  { name: 'X / Twitter', limit: 280 },
  { name: 'Threads', limit: 500 },
  { name: 'Instagram (legenda)', limit: 2200 },
  { name: 'LinkedIn (post)', limit: 3000 },
  { name: 'WhatsApp', limit: 4096 },
];

export const SocialCountersModal: React.FC<SocialCountersModalProps> = ({
  isOpen,
  onClose,
  note,
  initialSelectionText = '',
}) => {
  const [draft, setDraft] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDraft(initialSelectionText.trim() || note.contentText || '');
    setCopied(false);
  }, [isOpen, initialSelectionText, note.contentText]);

  if (!isOpen) return null;

  const charCount = draft.length;
  const wordCount = countWords(draft);
  const lineCount = draft ? draft.split(/\r?\n/).length : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Contadores para redes sociais"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <Hash className="w-4 h-4 text-emerald-600" />
            <span>Contadores para Redes Sociais</span>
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

        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Texto analisado (você pode ajustar aqui para testar):</span>
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                {charCount} car. · {wordCount} pal. · {lineCount} linhas
              </span>
            </div>
            <textarea
              rows={5}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="space-y-2.5">
            {SOCIAL_LIMITS.map((net) => {
              const pct = Math.min(100, Math.round((charCount / net.limit) * 100));
              const over = charCount > net.limit;
              const remaining = net.limit - charCount;
              return (
                <div
                  key={net.name}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {net.name}
                    </span>
                    <span
                      className={`font-mono font-semibold ${
                        over
                          ? 'text-red-600 dark:text-red-400'
                          : remaining <= 30
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {charCount}/{net.limit} ({over ? `${Math.abs(remaining)} acima` : `restam ${remaining}`})
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        over ? 'bg-red-500' : remaining <= 30 ? 'bg-amber-500' : 'bg-emerald-600'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(draft);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                } catch {
                  // Ignore clipboard restrictions
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copiado!' : 'Copiar texto'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. Translate Snippet / Note Modal                                          */
/* -------------------------------------------------------------------------- */

interface TranslateNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  note: Note;
  initialSelectionText?: string;
  canInsert: boolean;
  onInsertTranslatedText: (text: string) => void;
}

const LANG_OPTIONS = [
  { code: 'pt', label: 'Português' },
  { code: 'en', label: 'Inglês' },
  { code: 'es', label: 'Espanhol' },
  { code: 'fr', label: 'Francês' },
  { code: 'de', label: 'Alemão' },
  { code: 'it', label: 'Italiano' },
];

export const TranslateNoteModal: React.FC<TranslateNoteModalProps> = ({
  isOpen,
  onClose,
  note,
  initialSelectionText = '',
  canInsert,
  onInsertTranslatedText,
}) => {
  const [sourceText, setSourceText] = useState('');
  const [fromLang, setFromLang] = useState('pt');
  const [toLang, setToLang] = useState('en');
  const [result, setResult] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSourceText(initialSelectionText.trim() || (note.contentText || '').slice(0, 1400));
    setResult('');
    setErrorMsg(null);
    setCopied(false);
  }, [isOpen, initialSelectionText, note.contentText]);

  if (!isOpen) return null;

  const handleTranslate = async () => {
    const clean = sourceText.trim();
    if (!clean) return;
    if (fromLang === toLang) {
      setResult(clean);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      // Split into <= 450 char chunks for reliable free public API calls
      const chunks: string[] = [];
      let cursor = 0;
      while (cursor < clean.length && chunks.length < 4) {
        chunks.push(clean.slice(cursor, cursor + 450));
        cursor += 450;
      }

      const translatedParts: string[] = [];
      for (const chunk of chunks) {
        const res = await fetch(
          `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
            chunk
          )}&langpair=${encodeURIComponent(`${fromLang}|${toLang}`)}`
        );
        if (!res.ok) throw new Error('Falha ao consultar serviço de tradução');
        const data = (await res.json()) as {
          responseData?: { translatedText?: string };
        };
        const txt = data.responseData?.translatedText || '';
        translatedParts.push(txt);
      }
      setResult(translatedParts.join(' ').trim());
    } catch {
      setErrorMsg(
        'Não foi possível traduzir agora. Verifique sua conexão com a internet e tente novamente.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Traduzir trecho ou nota"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <Languages className="w-4 h-4 text-emerald-600" />
            <span>Traduzir Trecho ou Nota</span>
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

        <div className="p-5 space-y-3 overflow-y-auto text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={fromLang}
              onChange={(e) => setFromLang(e.target.value)}
              aria-label="Idioma de origem"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              {LANG_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>
                  De: {l.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setFromLang(toLang);
                setToLang(fromLang);
              }}
              title="Inverter idiomas"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </button>
            <select
              value={toLang}
              onChange={(e) => setToLang(e.target.value)}
              aria-label="Idioma de destino"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              {LANG_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>
                  Para: {l.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={loading || !sourceText.trim()}
              onClick={handleTranslate}
              className="ml-auto px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold"
            >
              {loading ? 'Traduzindo...' : 'Traduzir agora'}
            </button>
          </div>

          <textarea
            rows={4}
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            placeholder="Cole ou edite o trecho que deseja traduzir..."
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
          />

          {errorMsg && (
            <p className="text-red-600 dark:text-red-400 font-medium">{errorMsg}</p>
          )}

          {result && (
            <div className="space-y-2 pt-2">
              <div className="font-semibold text-slate-700 dark:text-slate-300">Tradução:</div>
              <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 text-sm text-slate-900 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                {result}
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(result);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    } catch {
                      // Ignore clipboard restrictions
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-medium hover:border-emerald-500"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copiado!' : 'Copiar tradução'}</span>
                </button>
                {canInsert && (
                  <button
                    type="button"
                    onClick={() => {
                      onInsertTranslatedText(result);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Inserir na nota</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 6. Floating Sticky Note Window                                             */
/* -------------------------------------------------------------------------- */

interface FloatingNoteWindowProps {
  note: Note | null;
  onClose: () => void;
  onOpenNote: (noteId: string) => void;
}

export const FloatingNoteWindow: React.FC<FloatingNoteWindowProps> = ({
  note,
  onClose,
  onOpenNote,
}) => {
  const [minimized, setMinimized] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  useEffect(() => {
    setMinimized(false);
    setPos({ x: 0, y: 0 });
  }, [note?.id]);

  if (!note) return null;

  const surfaceClass = getNoteBgSurfaceClass(note.bgColor);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setPos({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  return (
    <aside
      aria-label="Janela flutuante da nota"
      style={{ transform: `translate3d(${pos.x}px, ${pos.y}px, 0)` }}
      className={`fixed bottom-4 right-4 z-40 w-[min(92vw,370px)] rounded-2xl border border-slate-300 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col print:hidden ${surfaceClass}`}
    >
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-900 text-white cursor-move select-none"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Paintbrush className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="text-xs font-semibold truncate">
            {note.title.trim() || 'Nota flutuante'}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onOpenNote(note.id)}
            title="Abrir no editor principal"
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMinimized((v) => !v)}
            title={minimized ? 'Expandir' : 'Minimizar'}
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
          >
            {minimized ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Fechar janela flutuante"
            className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!minimized && (
        <div className="p-3.5 max-h-64 overflow-y-auto">
          {note.isLocked ? (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              Nota travada. Abra no editor para visualizar ou destravar.
            </p>
          ) : (
            <div
              className="notaviva-editor nv-font-sm text-slate-800 dark:text-slate-100"
              dangerouslySetInnerHTML={{
                __html: sanitizeHtml(note.contentHtml || '<p>Sem conteúdo</p>'),
              }}
            />
          )}
        </div>
      )}
    </aside>
  );
};
