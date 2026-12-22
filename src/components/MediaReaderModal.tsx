import {
  AudioLines,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  Download,
  ExternalLink,
  FileArchive,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Presentation,
  Search,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  detectMediaFormat,
  formatBytesCompact,
  getMediaFormatLabel,
  parseMediaForReader,
  parsedMediaToNoteContent,
  type ExtractedMediaImage,
  type MediaFormatKind,
  type MediaReaderTarget,
  type ParsedMediaPayload,
  type SpreadsheetSheet,
} from '../utils/documentReader';
import { sanitizeHtml } from '../utils/noteHelpers';

interface MediaReaderModalProps {
  isOpen: boolean;
  target: MediaReaderTarget | null;
  activeNoteTitle?: string | null;
  onClose: () => void;
  onChangeTarget: (nextTarget: MediaReaderTarget) => void;
  onSelectNote?: (noteId: string) => void;
  onCreateNoteFromDocument?: (payload: {
    title: string;
    contentHtml: string;
    contentText: string;
  }) => void;
  onInsertIntoCurrentNote?: (payload: {
    contentHtml: string;
    contentText: string;
  }) => void;
}

const ACCEPTED_READER_FILES =
  '.odt,.ods,.odp,.epub,.pdf,.docx,.xlsx,.csv,.md,.markdown,.txt,.log,.json,.zip,.mp4,.webm,.mov,.mp3,.wav,.ogg,.m4a,image/*,audio/*,video/*,application/pdf';

function FormatIcon({ kind }: { kind: MediaFormatKind }) {
  switch (kind) {
    case 'ods':
    case 'xlsx':
    case 'csv':
      return <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />;
    case 'odp':
      return <Presentation className="w-4 h-4 text-amber-600 shrink-0" />;
    case 'epub':
      return <BookOpen className="w-4 h-4 text-emerald-600 shrink-0" />;
    case 'video':
      return <Film className="w-4 h-4 text-sky-600 shrink-0" />;
    case 'audio':
      return <AudioLines className="w-4 h-4 text-emerald-600 shrink-0" />;
    case 'image':
      return <ImageIcon className="w-4 h-4 text-emerald-600 shrink-0" />;
    case 'zip':
      return <FileArchive className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />;
    default:
      return <FileText className="w-4 h-4 text-emerald-600 shrink-0" />;
  }
}

function highlightHtmlQuery(html: string, rawQuery: string): string {
  const q = rawQuery.trim();
  if (q.length < 2) return html;
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const qLower = q.toLowerCase();
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    const matches: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      if (
        current.nodeValue &&
        current.nodeValue.toLowerCase().includes(qLower) &&
        current.parentElement &&
        !['SCRIPT', 'STYLE', 'MARK'].includes(current.parentElement.tagName)
      ) {
        matches.push(current as Text);
      }
      current = walker.nextNode();
    }
    let count = 0;
    for (const node of matches) {
      if (count >= 120) break;
      const val = node.nodeValue || '';
      const idx = val.toLowerCase().indexOf(qLower);
      if (idx === -1) continue;
      const frag = doc.createDocumentFragment();
      let pos = 0;
      let nextIdx = idx;
      while (nextIdx !== -1 && count < 120) {
        if (nextIdx > pos) {
          frag.appendChild(doc.createTextNode(val.slice(pos, nextIdx)));
        }
        const mark = doc.createElement('mark');
        mark.className = 'bg-amber-200 dark:bg-amber-500/40 text-slate-950 dark:text-white rounded px-0.5';
        mark.textContent = val.slice(nextIdx, nextIdx + q.length);
        frag.appendChild(mark);
        count += 1;
        pos = nextIdx + q.length;
        nextIdx = val.toLowerCase().indexOf(qLower, pos);
      }
      if (pos < val.length) {
        frag.appendChild(doc.createTextNode(val.slice(pos)));
      }
      node.parentNode?.replaceChild(frag, node);
    }
    return sanitizeHtml(doc.body.innerHTML);
  } catch {
    return html;
  }
}

export const MediaReaderModal: React.FC<MediaReaderModalProps> = ({
  isOpen,
  target,
  activeNoteTitle,
  onClose,
  onChangeTarget,
  onSelectNote,
  onCreateNoteFromDocument,
  onInsertIntoCurrentNote,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedMediaPayload | null>(null);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);
  const [activeTab, setActiveTab] = useState<'document' | 'images'>('document');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [imageZoom, setImageZoom] = useState<number>(100);
  const [isDragOver, setIsDragOver] = useState(false);
  const localFileInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const tempBlobUrlsRef = useRef<string[]>([]);

  const detectedKind: MediaFormatKind = useMemo(() => {
    if (!target) return 'unknown';
    return detectMediaFormat(target.label, target.mimeType || target.src);
  }, [target]);

  const highlightedDocHtml = useMemo(() => {
    if (!parsed || (parsed.kind !== 'odt' && parsed.kind !== 'docx' && parsed.kind !== 'markdown')) {
      return '';
    }
    return highlightHtmlQuery(parsed.html, searchQuery);
  }, [parsed, searchQuery]);

  const highlightedChapterHtml = useMemo(() => {
    if (!parsed || parsed.kind !== 'epub' || parsed.chapters.length === 0) return '';
    const safeIdx = Math.min(activeChapterIdx, Math.max(0, parsed.chapters.length - 1));
    return highlightHtmlQuery(parsed.chapters[safeIdx]?.html || '', searchQuery);
  }, [parsed, activeChapterIdx, searchQuery]);

  const highlightedSlideHtml = useMemo(() => {
    if (!parsed || parsed.kind !== 'odp' || parsed.slides.length === 0) return '';
    const safeIdx = Math.min(activeSlideIdx, Math.max(0, parsed.slides.length - 1));
    return highlightHtmlQuery(parsed.slides[safeIdx]?.html || '', searchQuery);
  }, [parsed, activeSlideIdx, searchQuery]);

  useEffect(() => {
    return () => {
      for (const u of tempBlobUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
      tempBlobUrlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowSearch(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
        return;
      }
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (showSearch) {
          setShowSearch(false);
          setSearchQuery('');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose, showSearch]);

  useEffect(() => {
    if (!isOpen || !target) {
      setParsed(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setParsed(null);
    setActiveSheetIdx(0);
    setActiveSlideIdx(0);
    setActiveChapterIdx(0);
    setActiveTab('document');
    setSearchQuery('');
    setShowSearch(false);
    setImageZoom(100);

    parseMediaForReader(target)
      .then((res) => {
        if (cancelled) {
          if (res.kind === 'pdf' && res.isTempBlob) URL.revokeObjectURL(res.objectUrl);
          return;
        }
        if (res.kind === 'pdf' && res.isTempBlob) {
          tempBlobUrlsRef.current.push(res.objectUrl);
        }
        setParsed(res);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? `Não foi possível ler este arquivo (${err.message}).`
            : 'Não foi possível decodificar este arquivo no leitor embutido.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, target]);

  if (!isOpen) return null;

  const extractedImages: ExtractedMediaImage[] =
    parsed && 'extractedImages' in parsed && Array.isArray(parsed.extractedImages)
      ? parsed.extractedImages
      : [];

  const canSearchCurrent = Boolean(
    parsed &&
      ['odt', 'docx', 'markdown', 'ods', 'xlsx', 'csv', 'odp', 'epub', 'json', 'text', 'zip'].includes(
        parsed.kind
      )
  );

  function openLocalFile(file: File) {
    const objectUrl = URL.createObjectURL(file);
    tempBlobUrlsRef.current.push(objectUrl);
    onChangeTarget({
      label: file.name,
      src: objectUrl,
      mimeType: file.type || undefined,
      sizeBytes: file.size,
      file,
    });
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) openLocalFile(file);
  }

  function handleDownload() {
    if (!target?.src) return;
    const a = document.createElement('a');
    a.href = target.src;
    a.download = target.label.replace(/[\\/:*?"<>|]/g, '_').slice(0, 96) || 'arquivo';
    if (/^https?:\/\//i.test(target.src)) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  const convertibleNote =
    target && parsed ? parsedMediaToNoteContent(target.label, parsed) : null;

  function renderSpreadsheet(sheets: SpreadsheetSheet[]) {
    if (sheets.length === 0) {
      return (
        <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
          Esta planilha não contém abas ou dados legíveis.
        </div>
      );
    }
    const safeIdx = Math.min(activeSheetIdx, sheets.length - 1);
    const activeSheet = sheets[safeIdx];
    const q = searchQuery.trim().toLowerCase();
    const indexedRows = activeSheet.rows.map((row, idx) => ({ row, idx }));
    const visibleRows =
      q.length >= 2
        ? indexedRows.filter(
            ({ row, idx }) => idx === 0 || row.some((c) => c.toLowerCase().includes(q))
          )
        : indexedRows;

    return (
      <div className="flex flex-col h-full min-h-0">
        {sheets.length > 1 && (
          <div className="flex items-center gap-1 pb-3 mb-3 border-b border-slate-200 dark:border-slate-800 overflow-x-auto shrink-0">
            {sheets.map((s, idx) => (
              <button
                key={`${s.name}-${idx}`}
                type="button"
                onClick={() => setActiveSheetIdx(idx)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  idx === safeIdx
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
        )}

        {activeSheet.rows.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            Aba "{activeSheet.name}" sem células preenchidas.
          </div>
        ) : (
          <div className="flex-1 overflow-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-950">
            <table className="w-full border-collapse text-xs">
              <tbody>
                {visibleRows.map(({ row, idx: rIdx }) => (
                  <tr
                    key={rIdx}
                    className={
                      rIdx === 0
                        ? 'bg-slate-100 dark:bg-slate-900 font-semibold text-slate-900 dark:text-white sticky top-0'
                        : 'border-t border-slate-100 dark:border-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-900/40'
                    }
                  >
                    <td className="px-2.5 py-2 text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 select-none w-10 text-right">
                      {rIdx + 1}
                    </td>
                    {row.map((cell, cIdx) => {
                      const highlighted = q.length >= 2 && cell.toLowerCase().includes(q);
                      return (
                        <td
                          key={cIdx}
                          className={`px-3 py-2 border-r border-slate-100 dark:border-slate-800/80 text-slate-800 dark:text-slate-200 tabular-nums max-w-[260px] break-words align-top ${
                            highlighted ? 'bg-amber-100/70 dark:bg-amber-900/35 font-medium' : ''
                          }`}
                        >
                          {cell || <span className="text-slate-300 dark:text-slate-700">·</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 backdrop-blur-[2px] ${
        isFullscreen ? 'p-0' : 'p-2.5 sm:p-5'
      }`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={target ? `Leitor embutido: ${target.label}` : 'Leitor embutido de mídias e ODF'}
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) openLocalFile(f);
        }}
        className={`relative bg-white dark:bg-slate-950 border shadow-2xl overflow-hidden flex flex-col transition-all ${
          isFullscreen
            ? 'w-screen h-screen rounded-none'
            : 'w-full max-w-5xl h-[90vh] rounded-2xl'
        } ${
          isDragOver
            ? 'border-emerald-500 ring-2 ring-emerald-500/30'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0">
              <FormatIcon kind={detectedKind} />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                {target ? target.label : 'Leitor Embutido de Mídias & ODF'}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  {target
                    ? getMediaFormatLabel(detectedKind)
                    : 'ODT · ODS · ODP · EPUB · PDF · DOCX · XLSX · Áudio · Vídeo'}
                </span>
                {target?.sizeBytes ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatBytesCompact(target.sizeBytes)}
                    </span>
                  </>
                ) : null}
                {target?.noteTitle ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-[200px]">Nota: {target.noteTitle}</span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <input
              ref={localFileInputRef}
              type="file"
              accept={ACCEPTED_READER_FILES}
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => localFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-slate-700 dark:text-slate-200 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-600" />
              <span>Abrir arquivo</span>
            </button>

            {canSearchCurrent && (
              <button
                type="button"
                onClick={() => {
                  setShowSearch((prev) => {
                    const next = !prev;
                    if (next) window.setTimeout(() => searchInputRef.current?.focus(), 40);
                    else setSearchQuery('');
                    return next;
                  });
                }}
                title="Buscar dentro do documento (Ctrl+F)"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  showSearch
                    ? 'border-emerald-500 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
                <span>Buscar</span>
              </button>
            )}

            {target?.noteId && onSelectNote && (
              <button
                type="button"
                onClick={() => {
                  const id = target.noteId!;
                  onClose();
                  onSelectNote(id);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-slate-700 dark:text-slate-200 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Ir para nota</span>
              </button>
            )}

            {convertibleNote && onInsertIntoCurrentNote && activeNoteTitle !== undefined && (
              <button
                type="button"
                onClick={() => {
                  onInsertIntoCurrentNote({
                    contentHtml: convertibleNote.contentHtml,
                    contentText: convertibleNote.contentText,
                  });
                  onClose();
                }}
                title={
                  activeNoteTitle
                    ? `Inserir este conteúdo ao final da nota "${activeNoteTitle}"`
                    : 'Inserir conteúdo na nota atualmente aberta'
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <CornerDownRight className="w-3.5 h-3.5" />
                <span>Inserir na nota atual</span>
              </button>
            )}

            {convertibleNote && onCreateNoteFromDocument && (
              <button
                type="button"
                onClick={() => {
                  onCreateNoteFromDocument(convertibleNote);
                  onClose();
                }}
                title="Transformar o conteúdo deste documento em uma nova nota editável"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Criar nota</span>
              </button>
            )}

            {target?.src && (
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              title={isFullscreen ? 'Restaurar tamanho' : 'Tela cheia'}
              aria-label={isFullscreen ? 'Sair da tela cheia' : 'Expandir leitor em tela cheia'}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar leitor de mídias"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Optional In-Document Search & Tabs Bar */}
        {(showSearch || extractedImages.length > 0) && !loading && !error && parsed && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 shrink-0">
            {extractedImages.length > 0 ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('document')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                    activeTab === 'document'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Documento
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('images')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap tabular-nums ${
                    activeTab === 'images'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Imagens ({extractedImages.length})</span>
                </button>
              </div>
            ) : (
              <div />
            )}

            {showSearch && (
              <div className="flex items-center gap-1.5 flex-1 max-w-sm">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar termo no documento..."
                    className="w-full pl-8 pr-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="px-2 py-1 rounded-md text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    Limpar
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Viewer Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-slate-50/70 dark:bg-slate-900/35">
          {!target ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-600/12 flex items-center justify-center text-emerald-600">
                <FolderOpen className="w-6 h-6" />
              </div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Leitor embutido de documentos e mídias
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Arraste qualquer arquivo para cá ou clique abaixo para ler direto no navegador: ODF (.odt, .ods, .odp), Livros (.epub), PDF, Word (.docx), Excel (.xlsx), CSV, Markdown, JSON, Áudio, Vídeo e Imagens.
              </p>
              <button
                type="button"
                onClick={() => localFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
              >
                <Upload className="w-4 h-4" />
                <span>Selecionar arquivo do dispositivo</span>
              </button>
            </div>
          ) : loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="w-6 h-6 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
              <span>Decodificando {target.label}...</span>
            </div>
          ) : error ? (
            <div className="max-w-lg mx-auto my-12 p-5 rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-950 text-center space-y-3">
              <p className="text-sm font-semibold text-red-700 dark:text-red-300">{error}</p>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar arquivo original</span>
              </button>
            </div>
          ) : activeTab === 'images' && extractedImages.length > 0 ? (
            <div className="max-w-5xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {extractedImages.map((img, idx) => (
                <div
                  key={`${img.name}-${idx}`}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 flex flex-col gap-2.5"
                >
                  <div className="h-44 rounded-lg bg-slate-100 dark:bg-slate-900 flex items-center justify-center overflow-hidden">
                    <img
                      src={img.dataUrl}
                      alt={img.name}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                      {img.name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {onInsertIntoCurrentNote && activeNoteTitle !== undefined && (
                        <button
                          type="button"
                          onClick={() => {
                            onInsertIntoCurrentNote({
                              contentHtml: `<p><img src="${img.dataUrl}" alt="${img.name}" /></p>`,
                              contentText: img.name,
                            });
                            onClose();
                          }}
                          className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold whitespace-nowrap"
                        >
                          Inserir
                        </button>
                      )}
                      <a
                        href={img.dataUrl}
                        download={img.name}
                        className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-emerald-600"
                        title="Baixar imagem"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : parsed?.kind === 'odt' || parsed?.kind === 'docx' || parsed?.kind === 'markdown' ? (
            <article className="max-w-3xl mx-auto bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-10 shadow-xs">
              <div
                className="notaviva-editor text-sm sm:text-[15px] leading-relaxed text-slate-900 dark:text-slate-100"
                dangerouslySetInnerHTML={{ __html: highlightedDocHtml }}
              />
            </article>
          ) : parsed?.kind === 'epub' ? (
            (() => {
              const safeChIdx = Math.min(activeChapterIdx, Math.max(0, parsed.chapters.length - 1));
              const chapter = parsed.chapters[safeChIdx];
              const q = searchQuery.trim().toLowerCase();
              const matchingChapters =
                q.length >= 2
                  ? parsed.chapters.filter(
                      (c) =>
                        c.title.toLowerCase().includes(q) || c.html.toLowerCase().includes(q)
                    )
                  : parsed.chapters;
              return (
                <div className="max-w-4xl mx-auto space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5">
                    <button
                      type="button"
                      disabled={safeChIdx === 0}
                      onClick={() => setActiveChapterIdx((i) => Math.max(0, i - 1))}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Anterior</span>
                    </button>
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums truncate max-w-md">
                      Cap. {safeChIdx + 1} de {parsed.chapters.length} · {chapter.title}
                    </span>
                    <button
                      type="button"
                      disabled={safeChIdx >= parsed.chapters.length - 1}
                      onClick={() =>
                        setActiveChapterIdx((i) => Math.min(parsed.chapters.length - 1, i + 1))
                      }
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
                    >
                      <span>Próximo</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {q.length >= 2 && matchingChapters.length > 0 && (
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-300 px-1">
                      Encontrado em {matchingChapters.length} capítulo(s) — clique nos botões abaixo para navegar.
                    </div>
                  )}

                  <article className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-10 shadow-xs">
                    <div
                      className="notaviva-editor text-sm sm:text-[15px] leading-relaxed text-slate-900 dark:text-slate-100"
                      dangerouslySetInnerHTML={{
                        __html: highlightedChapterHtml,
                      }}
                    />
                  </article>

                  {parsed.chapters.length > 1 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      {parsed.chapters.map((c, idx) => {
                        const hit =
                          q.length >= 2 &&
                          (c.title.toLowerCase().includes(q) || c.html.toLowerCase().includes(q));
                        return (
                          <button
                            key={c.index}
                            type="button"
                            onClick={() => setActiveChapterIdx(idx)}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-medium tabular-nums whitespace-nowrap shrink-0 transition-colors ${
                              idx === safeChIdx
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : hit
                                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 text-amber-800 dark:text-amber-200'
                                  : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-emerald-500'
                            }`}
                          >
                            {idx + 1}. {c.title.slice(0, 34)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()
          ) : parsed?.kind === 'ods' || parsed?.kind === 'xlsx' || parsed?.kind === 'csv' ? (
            renderSpreadsheet(parsed.sheets)
          ) : parsed?.kind === 'odp' ? (
            parsed.slides.length === 0 ? (
              <div className="py-14 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhum slide encontrado nesta apresentação ODP.
              </div>
            ) : (
              (() => {
                const safeSlideIdx = Math.min(activeSlideIdx, parsed.slides.length - 1);
                const slide = parsed.slides[safeSlideIdx];
                return (
                  <div className="max-w-4xl mx-auto space-y-4">
                    <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5">
                      <button
                        type="button"
                        disabled={safeSlideIdx === 0}
                        onClick={() => setActiveSlideIdx((i) => Math.max(0, i - 1))}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Anterior</span>
                      </button>
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                        Slide {safeSlideIdx + 1} de {parsed.slides.length} · {slide.title}
                      </span>
                      <button
                        type="button"
                        disabled={safeSlideIdx >= parsed.slides.length - 1}
                        onClick={() =>
                          setActiveSlideIdx((i) => Math.min(parsed.slides.length - 1, i + 1))
                        }
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
                      >
                        <span>Próximo</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-10 min-h-[340px] flex flex-col justify-center">
                      <div
                        className="notaviva-editor text-base leading-relaxed text-slate-900 dark:text-slate-100"
                        dangerouslySetInnerHTML={{ __html: highlightedSlideHtml }}
                      />
                    </div>

                    {slide.notesText && (
                      <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          Anotações do apresentador:{' '}
                        </span>
                        {slide.notesText}
                      </div>
                    )}

                    {parsed.slides.length > 1 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                        {parsed.slides.map((s, idx) => (
                          <button
                            key={s.index}
                            type="button"
                            onClick={() => setActiveSlideIdx(idx)}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-medium tabular-nums whitespace-nowrap shrink-0 transition-colors ${
                              idx === safeSlideIdx
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-emerald-500'
                            }`}
                          >
                            {idx + 1}. {s.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()
            )
          ) : parsed?.kind === 'pdf' ? (
            <div className="h-full flex flex-col gap-2">
              <iframe
                src={parsed.objectUrl}
                title={target.label}
                className="w-full flex-1 min-h-[66vh] rounded-xl border border-slate-200 dark:border-slate-800 bg-white"
              />
              <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                Caso seu navegador bloqueie a visualização PDF embutida, clique em <strong>Baixar</strong> no topo acima.
              </p>
            </div>
          ) : parsed?.kind === 'json' ? (
            <pre className="max-w-4xl mx-auto p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto leading-relaxed">
              {parsed.formatted}
            </pre>
          ) : parsed?.kind === 'text' ? (
            <pre className="max-w-4xl mx-auto p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-sm whitespace-pre-wrap break-words text-slate-800 dark:text-slate-200 leading-relaxed font-sans">
              {parsed.text}
            </pre>
          ) : parsed?.kind === 'image' ? (
            <div className="flex flex-col items-center gap-3">
              <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs">
                <button
                  type="button"
                  onClick={() => setImageZoom((z) => Math.max(50, z - 25))}
                  aria-label="Diminuir zoom"
                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                  {imageZoom}%
                </span>
                <button
                  type="button"
                  onClick={() => setImageZoom((z) => Math.min(250, z + 25))}
                  aria-label="Aumentar zoom"
                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="w-full overflow-auto flex justify-center p-2">
                <img
                  src={parsed.src}
                  alt={target.label}
                  referrerPolicy="no-referrer"
                  style={{ width: `${imageZoom}%`, maxWidth: 'none' }}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 object-contain max-h-[72vh]"
                />
              </div>
            </div>
          ) : parsed?.kind === 'audio' ? (
            <div className="max-w-md mx-auto my-12 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-600/12 text-emerald-600 flex items-center justify-center mx-auto">
                <AudioLines className="w-6 h-6" />
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {target.label}
              </div>
              <audio controls preload="metadata" src={parsed.src} className="w-full" />
            </div>
          ) : parsed?.kind === 'video' ? (
            <div className="max-w-4xl mx-auto flex flex-col items-center gap-3">
              <video
                controls
                playsInline
                preload="metadata"
                src={parsed.src}
                className="w-full max-h-[72vh] rounded-xl bg-black border border-slate-800"
              />
            </div>
          ) : parsed?.kind === 'zip' ? (
            <div className="max-w-3xl mx-auto bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                Conteúdo do pacote ZIP ({parsed.totalCount} arquivo(s))
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[60vh] overflow-y-auto">
                {parsed.entries.map((entry) => (
                  <div
                    key={entry.path}
                    className="flex items-center justify-between gap-3 px-4 py-2 text-xs"
                  >
                    <span className="font-mono text-slate-800 dark:text-slate-200 truncate">
                      {entry.path}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {formatBytesCompact(entry.size)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : parsed?.kind === 'unknown' ? (
            <div className="max-w-md mx-auto my-12 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-center space-y-3">
              <FileText className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {target.label}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{parsed.reason}</p>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar arquivo</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
