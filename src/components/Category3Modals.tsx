import {
  Check,
  Copy,
  Download,
  FileImage,
  FileText,
  ImagePlus,
  Loader2,
  MessageCircle,
  ScanText,
  Share2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import type { Note } from '../types';
import { buildNoteCardPngBlob, exportNoteAsPng } from '../utils/noteExtras';

async function compressImageForNote(blob: Blob): Promise<string> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    });

    const maxDim = 1080;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas indisponível');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let quality = 0.82;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length > 175_000 && quality > 0.35) {
      quality -= 0.12;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    if (dataUrl.length > 180_000) {
      const smallCanvas = document.createElement('canvas');
      smallCanvas.width = Math.max(1, Math.round(targetW * 0.65));
      smallCanvas.height = Math.max(1, Math.round(targetH * 0.65));
      const sCtx = smallCanvas.getContext('2d');
      if (sCtx) {
        sCtx.fillStyle = '#ffffff';
        sCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
        sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
        dataUrl = smallCanvas.toDataURL('image/jpeg', 0.65);
      }
    }

    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const OcrExtractModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onInsertTextOnly: (text: string) => void;
  onInsertImageAndText: (imageDataUrl: string, text: string) => void;
}> = ({ isOpen, onClose, onInsertTextOnly, onInsertImageAndText }) => {
  const [lang, setLang] = useState<'por+eng' | 'por' | 'eng'>('por+eng');
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const runOcrOnImage = useCallback(
    async (imageSource: string, ocrLang: 'por+eng' | 'por' | 'eng') => {
      setIsRunning(true);
      setProgress(0);
      setErrorMsg(null);
      setStatusLabel('Preparando leitor de texto...');

      let worker: { recognize: (src: string) => Promise<{ data?: { text?: string } }>; terminate: () => Promise<unknown> } | null = null;
      try {
        const { createWorker } = await import('tesseract.js');
        worker = await createWorker(ocrLang, undefined, {
          logger: (m) => {
            if (typeof m.progress === 'number') {
              setProgress(Math.max(5, Math.min(100, Math.round(m.progress * 100))));
            }
            if (m.status === 'recognizing text') {
              setStatusLabel('Lendo texto da imagem...');
            } else if (m.status === 'loading language traineddata') {
              setStatusLabel('Baixando idioma (primeira vez)...');
            }
          },
        });
        const result = await worker.recognize(imageSource);
        const text = (result?.data?.text || '').trim();
        setExtractedText(text);
        setProgress(100);
        setStatusLabel(
          text
            ? 'Texto extraído! Você pode editar abaixo antes de inserir.'
            : 'Nenhum texto legível foi encontrado na imagem.'
        );
      } catch {
        setErrorMsg(
          'Não foi possível executar o reconhecimento de texto nesta imagem. Verifique sua conexão na primeira execução ou tente uma foto mais nítida.'
        );
        setStatusLabel(null);
      } finally {
        if (worker) {
          try {
            await worker.terminate();
          } catch {
            // Ignore cleanup errors
          }
        }
        setIsRunning(false);
      }
    },
    []
  );

  const handleImageBlob = useCallback(
    async (blob: Blob) => {
      setErrorMsg(null);
      setExtractedText('');
      try {
        const compressed = await compressImageForNote(blob);
        setPreviewDataUrl(compressed);
        void runOcrOnImage(compressed, lang);
      } catch {
        setErrorMsg('Arquivo de imagem inválido ou corrompido.');
      }
    },
    [lang, runOcrOnImage]
  );

  useEffect(() => {
    if (!isOpen) return;
    const onWindowPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleImageBlob(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [isOpen, handleImageBlob]);

  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  async function handleCopyText() {
    if (!extractedText.trim()) return;
    try {
      await navigator.clipboard.writeText(extractedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-ocr-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <ScanText className="w-4 h-4 text-emerald-600" />
            <h2 id="modal-ocr-title">Ler Texto de Imagem / Print (OCR)</h2>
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

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
              <span>Idioma do texto:</span>
              <select
                value={lang}
                disabled={isRunning}
                onChange={(e) => {
                  const nextLang = e.target.value as 'por+eng' | 'por' | 'eng';
                  setLang(nextLang);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="por+eng">Português + Inglês</option>
                <option value="por">Somente Português</option>
                <option value="eng">Somente Inglês</option>
              </select>
            </label>

            <div className="flex items-center gap-2">
              {previewDataUrl && !isRunning && (
                <button
                  type="button"
                  onClick={() => void runOcrOnImage(previewDataUrl, lang)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 font-semibold"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Reprocessar</span>
                </button>
              )}
              <button
                type="button"
                disabled={isRunning}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{previewDataUrl ? 'Trocar imagem' : 'Selecionar imagem'}</span>
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleImageBlob(file);
              }}
            />
          </div>

          {!previewDataUrl ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const file = e.dataTransfer.files?.[0];
                if (file && file.type.startsWith('image/')) {
                  void handleImageBlob(file);
                }
              }}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
              }}
              className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors space-y-2 ${
                dragActive
                  ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40'
                  : 'border-slate-300 dark:border-slate-700 hover:border-emerald-500 bg-slate-50/70 dark:bg-slate-900/50'
              }`}
            >
              <FileImage className="w-8 h-8 text-emerald-600 mx-auto" />
              <p className="font-semibold text-sm text-slate-800 dark:text-slate-200">
                Clique para escolher uma foto, arraste aqui ou pressione <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono text-[11px]">Ctrl+V</kbd>
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                Ideal para prints de tela, comprovantes, quadros brancos, livros ou documentos. Todo o processamento acontece localmente no seu aparelho.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-2">
                <img
                  src={previewDataUrl}
                  alt="Pré-visualização para OCR"
                  className="w-full max-h-64 object-contain rounded"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Texto reconhecido
                  </span>
                  {extractedText.trim() && (
                    <button
                      type="button"
                      onClick={handleCopyText}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {isRunning && (
                  <div className="space-y-1.5 py-2">
                    <div className="flex items-center justify-between text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{statusLabel || 'Processando...'}</span>
                      </span>
                      <span className="font-mono tabular-nums">{progress}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-200"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                )}

                {!isRunning && statusLabel && !errorMsg && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    {statusLabel}
                  </p>
                )}

                {errorMsg && (
                  <p className="text-[11px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 p-2 rounded border border-red-200 dark:border-red-900">
                    {errorMsg}
                  </p>
                )}

                <textarea
                  value={extractedText}
                  onChange={(e) => setExtractedText(e.target.value)}
                  rows={9}
                  placeholder={
                    isRunning
                      ? 'Extraindo texto...'
                      : 'O texto extraído da imagem aparecerá aqui para você revisar.'
                  }
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs leading-relaxed focus:outline-none focus:border-emerald-600 resize-y"
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 shrink-0 text-xs">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
          >
            Fechar
          </button>
          <button
            type="button"
            disabled={!extractedText.trim() || isRunning}
            onClick={() => {
              onInsertTextOnly(extractedText.trim());
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold disabled:opacity-45"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Inserir apenas texto</span>
          </button>
          {previewDataUrl && (
            <button
              type="button"
              disabled={isRunning}
              onClick={() => {
                onInsertImageAndText(previewDataUrl, extractedText.trim());
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white font-semibold"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Inserir imagem + texto</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const ShareNoteModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  note: Note;
  notebookName: string;
}> = ({ isOpen, onClose, note, notebookName }) => {
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isBusyPng, setIsBusyPng] = useState(false);

  const shareSummary = useMemo(() => {
    const title = note.title.trim() || 'Nota sem título';
    const tagsStr = note.tags.length > 0 ? `\nTags: ${note.tags.map((t) => `#${t}`).join(' ')}` : '';
    const body = (note.contentText || '').trim();
    return `${title}\nCaderno: ${notebookName}${tagsStr}\n\n${body}`.trim();
  }, [note, notebookName]);

  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  const hasWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareSummary.slice(0, 3500))}`;

  async function handleCopySummary() {
    try {
      await navigator.clipboard.writeText(shareSummary);
      setCopied(true);
      setFeedback('Resumo copiado para a área de transferência.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback('Não foi possível copiar automaticamente.');
    }
  }

  async function handleShareText() {
    if (!hasWebShare) return;
    setFeedback(null);
    try {
      await navigator.share({
        title: note.title.trim() || 'Nota do NotaViva',
        text: shareSummary,
      });
      setFeedback('Nota compartilhada.');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setFeedback('Compartilhamento de texto não suportado neste navegador.');
      }
    }
  }

  async function handleSharePngCard() {
    setIsBusyPng(true);
    setFeedback(null);
    try {
      const blob = await buildNoteCardPngBlob(note, notebookName);
      if (!blob) {
        setFeedback('Não foi possível gerar a imagem do cartão.');
        return;
      }
      const filename = `${(note.title.trim() || 'nota').replace(/[^a-z0-9\-_]+/gi, '-').slice(0, 40) || 'nota'}.png`;
      const file = new File([blob], filename, { type: 'image/png' });
      if (
        hasWebShare &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: note.title.trim() || 'Nota do NotaViva',
          files: [file],
        });
        setFeedback('Cartão PNG compartilhado!');
      } else {
        await exportNoteAsPng(note, notebookName);
        setFeedback(
          'Seu navegador não suporta compartilhar arquivos direto — cartão PNG baixado para você enviar!'
        );
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        await exportNoteAsPng(note, notebookName);
        setFeedback('Cartão PNG baixado!');
      }
    } finally {
      setIsBusyPng(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-share-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
            <Share2 className="w-4 h-4 text-emerald-600" />
            <h2 id="modal-share-title">Compartilhar Nota</h2>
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

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              Prévia do texto compartilhado
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 dark:text-slate-300 max-h-40 overflow-y-auto leading-relaxed">
              {shareSummary}
            </pre>
          </div>

          <div className="grid grid-cols-1 gap-2">
            {hasWebShare && (
              <button
                type="button"
                onClick={handleShareText}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                <Share2 className="w-4 h-4" />
                <span>Compartilhar Texto pelo Sistema</span>
              </button>
            )}

            <button
              type="button"
              disabled={isBusyPng}
              onClick={handleSharePngCard}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-emerald-500 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 font-semibold disabled:opacity-50"
            >
              <FileImage className="w-4 h-4" />
              <span>
                {isBusyPng ? 'Gerando cartão PNG...' : 'Compartilhar como Cartão Visual (PNG)'}
              </span>
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-slate-800 dark:text-slate-100 font-semibold"
            >
              <MessageCircle className="w-4 h-4 text-emerald-600" />
              <span>Enviar pelo WhatsApp</span>
            </a>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopySummary}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copiado!' : 'Copiar resumo'}</span>
              </button>
              <button
                type="button"
                onClick={() => void exportNoteAsPng(note, notebookName)}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar PNG</span>
              </button>
            </div>
          </div>

          {feedback && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 text-center">
              {feedback}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
