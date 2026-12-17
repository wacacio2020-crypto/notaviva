import {
  AudioLines,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Paperclip,
  Search,
  Upload,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import type { Note } from '../types';
import type { MediaReaderTarget } from '../utils/documentReader';
import { isNoteEncryptedHtml } from '../utils/noteCrypto';
import { formatShortDate } from '../utils/noteHelpers';

type MediaCategory = 'all' | 'image' | 'audio' | 'video' | 'file';

interface MediaItem {
  id: string;
  kind: 'image' | 'audio' | 'video' | 'file';
  src: string;
  label: string;
  noteId: string;
  noteTitle: string;
  noteIcon?: string | null;
  updatedAt: string;
}

interface MediaGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  notes: Note[];
  onSelectNote: (noteId: string) => void;
  onOpenReader?: (target: MediaReaderTarget) => void;
  onOpenStandaloneReader?: () => void;
}

export const MediaGalleryModal: React.FC<MediaGalleryModalProps> = ({
  isOpen,
  onClose,
  notes,
  onSelectNote,
  onOpenReader,
  onOpenStandaloneReader,
}) => {
  const [category, setCategory] = useState<MediaCategory>('all');
  const [search, setSearch] = useState('');
  const [lightboxItem, setLightboxItem] = useState<MediaItem | null>(null);

  useEscapeKey(isOpen, () => {
    if (lightboxItem) {
      setLightboxItem(null);
    } else {
      onClose();
    }
  });

  const allItems = useMemo(() => {
    if (!isOpen) return [] as MediaItem[];
    const parser = new DOMParser();
    const collected: MediaItem[] = [];
    const sortedNotes = [...notes]
      .filter((n) => !n.isTrashed && !isNoteEncryptedHtml(n.contentHtml))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    for (const note of sortedNotes) {
      const html = note.contentHtml || '';
      if (
        !html.includes('<img') &&
        !html.includes('<audio') &&
        !html.includes('<video') &&
        !html.includes('nv-attachment')
      ) {
        continue;
      }

      const doc = parser.parseFromString(html, 'text/html');
      const noteTitle = note.title.trim() || 'Nota sem título';

      doc.querySelectorAll('img').forEach((img, idx) => {
        const src = (img.getAttribute('src') || '').trim();
        if (!src || (!src.startsWith('data:image/') && !/^https?:\/\//i.test(src))) return;
        const alt = (img.getAttribute('alt') || '').trim() || `Imagem ${idx + 1}`;
        collected.push({
          id: `${note.id}-img-${idx}`,
          kind: 'image',
          src,
          label: alt,
          noteId: note.id,
          noteTitle,
          noteIcon: note.icon,
          updatedAt: note.updatedAt,
        });
      });

      doc.querySelectorAll('audio').forEach((audio, idx) => {
        const src =
          (audio.getAttribute('src') || '').trim() ||
          (audio.querySelector('source')?.getAttribute('src') || '').trim();
        if (!src || (!src.startsWith('data:audio/') && !/^https?:\/\//i.test(src))) return;
        const blockCaption =
          audio.closest('.nv-audio-block')?.querySelector('p, span, strong')?.textContent?.trim() ||
          '';
        collected.push({
          id: `${note.id}-aud-${idx}`,
          kind: 'audio',
          src,
          label: blockCaption || `Áudio gravado ${idx + 1}`,
          noteId: note.id,
          noteTitle,
          noteIcon: note.icon,
          updatedAt: note.updatedAt,
        });
      });

      doc.querySelectorAll('video').forEach((video, idx) => {
        const src =
          (video.getAttribute('src') || '').trim() ||
          (video.querySelector('source')?.getAttribute('src') || '').trim();
        if (!src || (!src.startsWith('data:video/') && !/^https?:\/\//i.test(src))) return;
        collected.push({
          id: `${note.id}-vid-${idx}`,
          kind: 'video',
          src,
          label: `Vídeo ${idx + 1}`,
          noteId: note.id,
          noteTitle,
          noteIcon: note.icon,
          updatedAt: note.updatedAt,
        });
      });

      doc.querySelectorAll('a.nv-attachment').forEach((anchor, idx) => {
        const href = (anchor.getAttribute('href') || '').trim();
        if (!href) return;
        const label =
          (anchor.getAttribute('download') || '').trim() ||
          (anchor.textContent || '').trim() ||
          `Arquivo ${idx + 1}`;
        collected.push({
          id: `${note.id}-file-${idx}`,
          kind: 'file',
          src: href,
          label,
          noteId: note.id,
          noteTitle,
          noteIcon: note.icon,
          updatedAt: note.updatedAt,
        });
      });
    }

    return collected;
  }, [isOpen, notes]);

  const counts = useMemo(() => {
    let image = 0;
    let audio = 0;
    let video = 0;
    let file = 0;
    for (const item of allItems) {
      if (item.kind === 'image') image += 1;
      else if (item.kind === 'audio') audio += 1;
      else if (item.kind === 'video') video += 1;
      else file += 1;
    }
    return { all: allItems.length, image, audio, video, file };
  }, [allItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (category !== 'all' && item.kind !== category) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.noteTitle.toLowerCase().includes(q)
      );
    });
  }, [allItems, category, search]);

  if (!isOpen) return null;

  function triggerDownload(item: MediaItem) {
    const a = document.createElement('a');
    a.href = item.src;
    const safeName = item.label.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || 'arquivo';
    a.download = safeName;
    if (/^https?:\/\//i.test(item.src)) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function handleOpenInReader(item: MediaItem) {
    if (onOpenReader) {
      onOpenReader({
        label: item.label,
        src: item.src,
        noteId: item.noteId,
        noteTitle: item.noteTitle,
      });
    } else if (item.kind === 'image') {
      setLightboxItem(item);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/65 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Galeria central de mídias e anexos"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-600/12 flex items-center justify-center shrink-0">
              <FolderOpen className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                Galeria Central de Mídias & Anexos
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Imagens, áudios, vídeos e documentos (ODF, PDF, DOCX, XLSX) nas suas notas
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenStandaloneReader && (
              <button
                type="button"
                onClick={onOpenStandaloneReader}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Abrir arquivo / ODF</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar galeria de mídias"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Controls */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="inline-flex flex-wrap rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-0.5 text-xs">
            {(
              [
                { id: 'all', label: `Tudo (${counts.all})`, icon: null },
                { id: 'image', label: `Imagens (${counts.image})`, icon: ImageIcon },
                { id: 'audio', label: `Áudios (${counts.audio})`, icon: AudioLines },
                { id: 'video', label: `Vídeos (${counts.video})`, icon: Film },
                { id: 'file', label: `Documentos (${counts.file})`, icon: Paperclip },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {Icon && <Icon className="w-3.5 h-3.5" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative min-w-[210px] flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por arquivo ou nota..."
              className="w-full pl-9 pr-8 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Grid Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {filteredItems.length === 0 ? (
            <div className="py-14 text-center space-y-3 text-xs text-slate-500 dark:text-slate-400">
              <ImageIcon className="w-9 h-9 mx-auto opacity-40" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Nenhuma mídia ou anexo encontrado nas notas.
              </p>
              <p className="max-w-md mx-auto">
                Adicione fotos, áudios, vídeos ou anexos (.odt, .ods, .odp, .pdf, .docx) nas notas ou abra qualquer arquivo diretamente pelo leitor embutido.
              </p>
              {onOpenStandaloneReader && (
                <button
                  type="button"
                  onClick={onOpenStandaloneReader}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Abrir arquivo no leitor ODF & mídias</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 overflow-hidden flex flex-col justify-between"
                >
                  {item.kind === 'image' ? (
                    <button
                      type="button"
                      onClick={() => handleOpenInReader(item)}
                      className="h-40 w-full bg-slate-100 dark:bg-slate-900 overflow-hidden flex items-center justify-center group"
                      title="Abrir imagem no leitor"
                    >
                      <img
                        src={item.src}
                        alt={item.label}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                      />
                    </button>
                  ) : item.kind === 'audio' ? (
                    <div className="p-3.5 bg-slate-50 dark:bg-slate-900/80 space-y-2 border-b border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                        <AudioLines className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </div>
                      <audio controls preload="metadata" src={item.src} className="w-full h-9" />
                    </div>
                  ) : item.kind === 'video' ? (
                    <div className="bg-black border-b border-slate-100 dark:border-slate-800">
                      <video
                        controls
                        playsInline
                        preload="metadata"
                        src={item.src}
                        className="w-full h-40 object-contain"
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleOpenInReader(item)}
                      className="p-3.5 text-left bg-slate-50 dark:bg-slate-900/80 hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 transition-colors"
                      title="Abrir documento no leitor embutido"
                    >
                      <div className="w-9 h-9 rounded-lg bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                          Clique para ler no leitor embutido
                        </div>
                      </div>
                    </button>
                  )}

                  <div className="p-3 space-y-2">
                    <div className="min-w-0">
                      {(item.kind === 'image' || item.kind === 'video') && (
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate mb-0.5">
                          {item.label}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="truncate">
                          {item.noteIcon || '📝'} {item.noteTitle}
                        </span>
                        <span className="font-mono tabular-nums shrink-0">
                          {formatShortDate(item.updatedAt)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectNote(item.noteId);
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
                      >
                        <span>Nota</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenInReader(item)}
                          title="Abrir no leitor embutido"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-300 text-[11px] font-medium whitespace-nowrap"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Ler</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerDownload(item)}
                          title="Baixar mídia ou arquivo"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium whitespace-nowrap"
                        >
                          <Download className="w-3 h-3" />
                          <span>Baixar</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Lightbox Image Viewer */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/85 flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full flex flex-col items-center gap-3"
          >
            <img
              src={lightboxItem.src}
              alt={lightboxItem.label}
              className="max-h-[75vh] w-auto rounded-xl border border-white/15 shadow-2xl object-contain"
            />
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-white">
              <span className="font-semibold">{lightboxItem.label}</span>
              <span className="opacity-60">·</span>
              <button
                type="button"
                onClick={() => {
                  const target = lightboxItem.noteId;
                  setLightboxItem(null);
                  onClose();
                  onSelectNote(target);
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 font-semibold"
              >
                Abrir nota: {lightboxItem.noteTitle}
              </button>
              <button
                type="button"
                onClick={() => triggerDownload(lightboxItem)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-semibold"
              >
                Baixar imagem
              </button>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
