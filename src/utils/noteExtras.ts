import JSZip from 'jszip';
import type { Note, Notebook } from '../types';
import { htmlToMarkdown } from './noteHelpers';

export interface NoteVersionSnapshot {
  id: string;
  savedAt: string;
  title: string;
  contentHtml: string;
  contentText: string;
}

const VERSIONS_STORAGE_KEY = 'notaviva_versions_v1';
const PIN_STORAGE_KEY = 'notaviva_pin_hash_v1';

function loadAllVersionsMap(): Record<string, NoteVersionSnapshot[]> {
  try {
    const raw = localStorage.getItem(VERSIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, NoteVersionSnapshot[]>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveAllVersionsMap(map: Record<string, NoteVersionSnapshot[]>): void {
  try {
    localStorage.setItem(VERSIONS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Prune older entries if quota is tight
    try {
      const keys = Object.keys(map);
      if (keys.length > 10) {
        const trimmed: Record<string, NoteVersionSnapshot[]> = {};
        for (const k of keys.slice(-10)) {
          trimmed[k] = map[k].slice(0, 3);
        }
        localStorage.setItem(VERSIONS_STORAGE_KEY, JSON.stringify(trimmed));
      }
    } catch {
      // Ignore storage errors
    }
  }
}

export function loadNoteVersions(noteId: string): NoteVersionSnapshot[] {
  const map = loadAllVersionsMap();
  return Array.isArray(map[noteId]) ? map[noteId] : [];
}

export function recordNoteVersion(note: Note): void {
  if (!note.id || note.isTrashed) return;
  const map = loadAllVersionsMap();
  const existing = Array.isArray(map[note.id]) ? map[note.id] : [];
  const latest = existing[0];
  const nowMs = Date.now();

  if (latest) {
    if (latest.contentHtml === note.contentHtml && latest.title === note.title) return;
    const elapsedMs = nowMs - new Date(latest.savedAt).getTime();
    const charDelta = Math.abs((note.contentText || '').length - (latest.contentText || '').length);
    if (elapsedMs < 90_000 && charDelta < 30) return;
  }

  const snapshot: NoteVersionSnapshot = {
    id: `ver-${nowMs}`,
    savedAt: new Date(nowMs).toISOString(),
    title: note.title,
    contentHtml: note.contentHtml,
    contentText: note.contentText,
  };

  map[note.id] = [snapshot, ...existing].slice(0, 6);
  saveAllVersionsMap(map);
}

export async function exportNotebookZip(notebook: Notebook, notes: Note[]): Promise<void> {
  const zip = new JSZip();
  const nbNotes = notes.filter((n) => n.notebookId === notebook.id && !n.isTrashed);

  zip.file(
    'caderno.json',
    JSON.stringify(
      {
        notebook,
        notes: nbNotes,
        exportedAt: new Date().toISOString(),
      },
      null,
      2
    )
  );

  const mdFolder = zip.folder('notas-markdown');
  if (mdFolder) {
    const usedNames = new Set<string>();
    for (const note of nbNotes) {
      const base = (note.title || 'nota-sem-titulo')
        .toLowerCase()
        .replace(/[^a-z0-9\-_]+/gi, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'nota';
      let candidate = `${base}.md`;
      let counter = 2;
      while (usedNames.has(candidate)) {
        candidate = `${base}-${counter}.md`;
        counter += 1;
      }
      usedNames.add(candidate);
      mdFolder.file(
        candidate,
        htmlToMarkdown(note.title || 'Nota sem título', note.contentHtml, note.tags, notebook.name)
      );
    }
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const safeName =
    notebook.name
      .toLowerCase()
      .replace(/[^a-z0-9\-_]+/gi, '-')
      .replace(/^-+|-+$/g, '') || 'caderno';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `notaviva-${safeName}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function hashPin(pin: string): Promise<string> {
  const normalized = `nv-pin:${pin.trim()}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(normalized);
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return btoa(normalized);
}

export function hasPrivacyPin(): boolean {
  try {
    return Boolean(localStorage.getItem(PIN_STORAGE_KEY));
  } catch {
    return false;
  }
}

export async function savePrivacyPin(pin: string): Promise<void> {
  const hashed = await hashPin(pin);
  localStorage.setItem(PIN_STORAGE_KEY, hashed);
}

export function clearPrivacyPin(): void {
  try {
    localStorage.removeItem(PIN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function verifyPrivacyPin(pin: string): Promise<boolean> {
  try {
    const stored = localStorage.getItem(PIN_STORAGE_KEY);
    if (!stored) return true;
    const hashed = await hashPin(pin);
    return hashed === stored;
  } catch {
    return false;
  }
}
