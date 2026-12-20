import {
  Check,
  FlipHorizontal2,
  FlipVertical2,
  Pause,
  Play,
  RotateCw,
  ShieldAlert,
  Timer,
  Undo2,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useEscapeKey } from '../hooks/useEscapeKey';

interface BlurRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ImageQuickEditorModalProps {
  isOpen: boolean;
  imageSrc: string | null;
  onClose: () => void;
  onSaveEditedImage: (newDataUrl: string) => void;
}

export const ImageQuickEditorModal: React.FC<ImageQuickEditorModalProps> = ({
  isOpen,
  imageSrc,
  onClose,
  onSaveEditedImage,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [blurMode, setBlurMode] = useState(false);
  const [blurRects, setBlurRects] = useState<BlurRect[]>([]);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEscapeKey(isOpen, onClose);

  useEffect(() => {
    if (!isOpen || !imageSrc) {
      setLoaded(false);
      return;
    }
    setRotationDeg(0);
    setFlipH(false);
    setFlipV(false);
    setBrightness(100);
    setContrast(100);
    setBlurMode(false);
    setBlurRects([]);
    setDragStart(null);
    setDragCurrent(null);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imgRef.current = img;
      setLoaded(true);
    };
    img.onerror = () => {
      setLoaded(false);
    };
    img.src = imageSrc;
  }, [isOpen, imageSrc]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!isOpen || !loaded || !canvas || !img) return;

    const swapped = rotationDeg % 180 !== 0;
    const targetW = swapped ? img.naturalHeight || img.height : img.naturalWidth || img.width;
    const targetH = swapped ? img.naturalWidth || img.width : img.naturalHeight || img.height;
    const scale = Math.min(1, 900 / Math.max(targetW, targetH, 1));
    const cw = Math.max(80, Math.round(targetW * scale));
    const ch = Math.max(80, Math.round(targetH * scale));
    canvas.width = cw;
    canvas.height = ch;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.clearRect(0, 0, cw, ch);
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
    ctx.translate(cw / 2, ch / 2);
    ctx.rotate((rotationDeg * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    const drawW = swapped ? ch : cw;
    const drawH = swapped ? cw : ch;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    // Apply blur censor regions
    const allRects = [...blurRects];
    if (dragStart && dragCurrent) {
      allRects.push({
        x: Math.min(dragStart.x, dragCurrent.x),
        y: Math.min(dragStart.y, dragCurrent.y),
        w: Math.abs(dragCurrent.x - dragStart.x),
        h: Math.abs(dragCurrent.y - dragStart.y),
      });
    }

    for (const r of allRects) {
      if (r.w < 4 || r.h < 4) continue;
      const rx = Math.round(r.x * cw);
      const ry = Math.round(r.y * ch);
      const rw = Math.round(r.w * cw);
      const rh = Math.round(r.h * ch);

      // Pixelate effect locally (works universally without CORS filter glitches)
      const off = document.createElement('canvas');
      const block = Math.max(4, Math.round(Math.min(rw, rh) / 7));
      off.width = Math.max(1, Math.round(rw / block));
      off.height = Math.max(1, Math.round(rh / block));
      const oCtx = off.getContext('2d');
      if (oCtx) {
        oCtx.drawImage(canvas, rx, ry, rw, rh, 0, 0, off.width, off.height);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(off, 0, 0, off.width, off.height, rx, ry, rw, rh);
        ctx.restore();
      }
      if (dragStart && dragCurrent && r === allRects[allRects.length - 1]) {
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2;
        ctx.strokeRect(rx, ry, rw, rh);
      }
    }
  }, [isOpen, loaded, rotationDeg, flipH, flipV, brightness, contrast, blurRects, dragStart, dragCurrent]);

  if (!isOpen || !imageSrc) return null;

  function toNormCoords(e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  }

  function handleSave() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (dataUrl.length > 180_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    onSaveEditedImage(dataUrl);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-5 bg-slate-950/75 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Editor rápido de imagem"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[90vh] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Editor Rápido de Imagem (Girar · Espelhar · Brilho · Censura/Blur)
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2 px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/45 text-xs">
          <button
            type="button"
            onClick={() => setRotationDeg((r) => (r + 90) % 360)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-emerald-500 text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Girar 90°</span>
          </button>
          <button
            type="button"
            onClick={() => setFlipH((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border whitespace-nowrap ${
              flipH
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200'
            }`}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
            <span>Espelhar H</span>
          </button>
          <button
            type="button"
            onClick={() => setFlipV((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border whitespace-nowrap ${
              flipV
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200'
            }`}
          >
            <FlipVertical2 className="w-3.5 h-3.5" />
            <span>Espelhar V</span>
          </button>
          <button
            type="button"
            onClick={() => setBlurMode((b) => !b)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium whitespace-nowrap ${
              blurMode
                ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>{blurMode ? 'Arraste na foto p/ censurar' : 'Censurar trecho'}</span>
          </button>
          {blurRects.length > 0 && (
            <button
              type="button"
              onClick={() => setBlurRects((r) => r.slice(0, -1))}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            >
              <Undo2 className="w-3 h-3" />
              <span>Desfazer blur</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4 px-5 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs">
          <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <span>Brilho ({brightness}%)</span>
            <input
              type="range"
              min={50}
              max={150}
              value={brightness}
              onChange={(e) => setBrightness(Number(e.target.value))}
              className="accent-emerald-600"
            />
          </label>
          <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <span>Contraste ({contrast}%)</span>
            <input
              type="range"
              min={50}
              max={150}
              value={contrast}
              onChange={(e) => setContrast(Number(e.target.value))}
              className="accent-emerald-600"
            />
          </label>
        </div>

        <div className="flex-1 overflow-auto p-4 bg-slate-100 dark:bg-slate-900 flex items-center justify-center">
          <canvas
            ref={canvasRef}
            onPointerDown={(e) => {
              if (!blurMode) return;
              const pt = toNormCoords(e);
              setDragStart(pt);
              setDragCurrent(pt);
            }}
            onPointerMove={(e) => {
              if (!blurMode || !dragStart) return;
              setDragCurrent(toNormCoords(e));
            }}
            onPointerUp={(e) => {
              if (!blurMode || !dragStart) return;
              const end = toNormCoords(e);
              const rect: BlurRect = {
                x: Math.min(dragStart.x, end.x),
                y: Math.min(dragStart.y, end.y),
                w: Math.abs(end.x - dragStart.x),
                h: Math.abs(end.y - dragStart.y),
              };
              if (rect.w > 0.015 && rect.h > 0.015) {
                setBlurRects((prev) => [...prev, rect]);
              }
              setDragStart(null);
              setDragCurrent(null);
            }}
            className={`max-w-full max-h-[54vh] rounded-lg shadow bg-white ${
              blurMode ? 'cursor-crosshair' : ''
            }`}
          />
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!loaded}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Aplicar alterações na nota</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export interface MiniMediaPlayerTarget {
  src: string;
  kind: 'audio' | 'video';
  label: string;
  noteId?: string;
  seekSeconds?: number;
}

interface FloatingAudioVideoPlayerProps {
  target: MiniMediaPlayerTarget | null;
  canInsertTimestamp: boolean;
  onInsertTimestamp: (mmss: string) => void;
  onSelectNote?: (noteId: string) => void;
  onClose: () => void;
}

export function formatMmSs(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export const FloatingAudioVideoPlayer: React.FC<FloatingAudioVideoPlayerProps> = ({
  target,
  canInsertTimestamp,
  onInsertTimestamp,
  onSelectNote,
  onClose,
}) => {
  const mediaRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);

  useEffect(() => {
    const el = mediaRef.current;
    if (!target || !el) return;
    if (typeof target.seekSeconds === 'number' && Number.isFinite(target.seekSeconds)) {
      el.currentTime = target.seekSeconds;
    }
    el.playbackRate = rate;
    void el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  }, [target]);

  if (!target) return null;

  function togglePlay() {
    const el = mediaRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      el.pause();
      setPlaying(false);
    }
  }

  function cycleRate() {
    const options = [1, 1.25, 1.5, 2];
    const next = options[(options.indexOf(rate) + 1) % options.length];
    setRate(next);
    if (mediaRef.current) mediaRef.current.playbackRate = next;
  }

  const stamp = formatMmSs(currentTime);

  return (
    <div className="fixed bottom-4 right-4 z-[65] w-80 sm:w-96 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-2xl p-3 space-y-2 print:hidden">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {target.kind === 'video' ? (
            <Video className="w-4 h-4 text-sky-600 shrink-0" />
          ) : (
            <Volume2 className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
            {target.label}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {target.noteId && onSelectNote && (
            <button
              type="button"
              onClick={() => onSelectNote(target.noteId!)}
              className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-medium text-slate-600 dark:text-slate-300"
            >
              Nota
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar mini-player"
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <video
        ref={mediaRef}
        src={target.src}
        playsInline
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0);
          if (typeof target.seekSeconds === 'number') {
            e.currentTarget.currentTime = target.seekSeconds;
          }
        }}
        onEnded={() => setPlaying(false)}
        className={target.kind === 'video' ? 'w-full max-h-40 rounded-lg bg-black' : 'hidden'}
      />

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Pausar' : 'Reproduzir'}
          className="w-8 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shrink-0"
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>

        <input
          type="range"
          min={0}
          max={Math.max(1, duration)}
          value={Math.min(currentTime, Math.max(1, duration))}
          onChange={(e) => {
            const val = Number(e.target.value);
            setCurrentTime(val);
            if (mediaRef.current) mediaRef.current.currentTime = val;
          }}
          className="flex-1 accent-emerald-600"
        />

        <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
          {stamp} / {formatMmSs(duration)}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
        <button
          type="button"
          onClick={cycleRate}
          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200"
        >
          {rate}x
        </button>

        {canInsertTimestamp && (
          <button
            type="button"
            onClick={() => onInsertTimestamp(stamp)}
            title="Inserir marcador de tempo clicável na nota"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/12 hover:bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold whitespace-nowrap"
          >
            <Timer className="w-3.5 h-3.5" />
            <span>Inserir carimbo [{stamp}]</span>
          </button>
        )}
      </div>
    </div>
  );
};
