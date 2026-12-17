import type { Note, Notebook, NoteRecurrence, VaultData } from '../types';
import {
  countWords,
  formatFullDate,
  getChecklistProgress,
  htmlToMarkdown,
  sanitizeHtml,
} from './noteHelpers';

export interface NoteVersionSnapshot {
  id: string;
  savedAt: string;
  title: string;
  contentHtml: string;
  contentText: string;
  source?: 'cloud' | 'local';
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
  return Array.isArray(map[noteId])
    ? map[noteId].map((v) => ({ ...v, source: v.source || 'local' }))
    : [];
}

export function recordNoteVersion(note: Note, force = false): NoteVersionSnapshot | null {
  if (!note.id || note.isTrashed) return null;
  const map = loadAllVersionsMap();
  const existing = Array.isArray(map[note.id]) ? map[note.id] : [];
  const latest = existing[0];
  const nowMs = Date.now();

  if (latest && !force) {
    if (latest.contentHtml === note.contentHtml && latest.title === note.title) return null;
    const elapsedMs = nowMs - new Date(latest.savedAt).getTime();
    const charDelta = Math.abs((note.contentText || '').length - (latest.contentText || '').length);
    if (elapsedMs < 90_000 && charDelta < 30) return null;
  }

  const snapshot: NoteVersionSnapshot = {
    id: `ver-${nowMs}`,
    savedAt: new Date(nowMs).toISOString(),
    title: note.title,
    contentHtml: note.contentHtml,
    contentText: note.contentText,
    source: 'local',
  };

  map[note.id] = [snapshot, ...existing].slice(0, 8);
  saveAllVersionsMap(map);
  return snapshot;
}

export function clearNoteVersions(noteId: string): void {
  if (!noteId) return;
  const map = loadAllVersionsMap();
  if (!(noteId in map)) return;
  const next = { ...map };
  delete next[noteId];
  saveAllVersionsMap(next);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function safeSlug(text: string, fallback = 'nota'): string {
  return (
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\-_]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || fallback
  );
}

export async function exportNotebookZip(notebook: Notebook, notes: Note[]): Promise<void> {
  const { default: JSZip } = await import('jszip');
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
      const base = safeSlug(note.title || 'nota-sem-titulo');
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
  triggerBlobDownload(blob, `notaviva-${safeSlug(notebook.name, 'caderno')}.zip`);
}

export async function exportSelectedNotesZip(
  selectedNotes: Note[],
  notebooks: Notebook[]
): Promise<void> {
  if (selectedNotes.length === 0) return;
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const nbMap = new Map(notebooks.map((nb) => [nb.id, nb]));

  zip.file(
    'notas-selecionadas.json',
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        notes: selectedNotes,
      },
      null,
      2
    )
  );

  const mdFolder = zip.folder('markdown');
  if (mdFolder) {
    const used = new Set<string>();
    for (const note of selectedNotes) {
      const base = safeSlug(note.title || 'nota');
      let name = `${base}.md`;
      let idx = 2;
      while (used.has(name)) {
        name = `${base}-${idx}.md`;
        idx += 1;
      }
      used.add(name);
      const nbName = nbMap.get(note.notebookId)?.name || 'Geral';
      mdFolder.file(name, htmlToMarkdown(note.title || 'Sem título', note.contentHtml, note.tags, nbName));
    }
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  triggerBlobDownload(blob, `notaviva-selecao-${new Date().toISOString().slice(0, 10)}.zip`);
}

export function buildStyledNoteHtmlDocument(note: Note, notebookName: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const title = esc(note.title || 'Nota sem título');
  const tagsHtml =
    note.tags.length > 0
      ? `<div class="meta-tags">${note.tags.map((t) => `<span>#${esc(t)}</span>`).join(' ')}</div>`
      : '';
  const dueHtml = note.dueDate ? `<span>Prazo: ${esc(note.dueDate)}</span>` : '';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title}</title>
  <style>
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:780px;margin:2.5rem auto;padding:0 1.5rem;line-height:1.7;color:#0f172a;background:#fff}
    header{border-bottom:1px solid #e2e8f0;padding-bottom:1rem;margin-bottom:1.5rem}
    h1.doc-title{font-size:1.85rem;margin:0 0 .45rem 0;line-height:1.2}
    .doc-meta{font-size:.82rem;color:#64748b;display:flex;flex-wrap:wrap;gap:.75rem}
    .meta-tags span{background:#f1f5f9;border:1px solid #e2e8f0;padding:1px 7px;border-radius:5px;font-size:.78rem;color:#334155}
    blockquote{border:1px solid #cbd5e1;background:#f8fafc;padding:.6rem 1rem;border-radius:8px;font-style:italic;margin:1rem 0}
    pre{background:#0f172a;color:#e2e8f0;padding:1rem;border-radius:8px;overflow:auto}
    code{background:#f1f5f9;padding:2px 5px;border-radius:4px;font-size:.88em}
    pre code{background:transparent;padding:0}
    table{width:100%;border-collapse:collapse;margin:1rem 0}
    th,td{border:1px solid #cbd5e1;padding:.5rem .7rem;text-align:left}
    th{background:#f1f5f9}
    img{max-width:100%;border-radius:8px}
    .nv-callout{padding:.75rem 1rem;margin:1rem 0;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc}
    .nv-callout-info{border-color:#93c5fd;background:#eff6ff}
    .nv-callout-tip{border-color:#6ee7b7;background:#ecfdf5}
    .nv-callout-warn{border-color:#fcd34d;background:#fffbeb}
    .nv-callout-important{border-color:#fca5a5;background:#fef2f2}
    .nv-todo{display:flex;align-items:flex-start;gap:.5rem;margin:.35rem 0}
    .nv-todo[data-checked="true"] .nv-todo-text{text-decoration:line-through;opacity:.6}
    details{border:1px solid #cbd5e1;border-radius:8px;padding:.6rem .9rem;margin:.85rem 0}
    summary{font-weight:600;cursor:pointer}
  </style>
</head>
<body>
  <header>
    <h1 class="doc-title">${title}</h1>
    <div class="doc-meta">
      <span>Caderno: ${esc(notebookName)}</span>
      <span>Atualizada: ${esc(formatFullDate(note.updatedAt))}</span>
      ${dueHtml}
    </div>
    ${tagsHtml}
  </header>
  <article>${sanitizeHtml(note.contentHtml)}</article>
</body>
</html>`;
}

export function exportStyledNoteHtml(note: Note, notebookName: string): void {
  const htmlDoc = buildStyledNoteHtmlDocument(note, notebookName);
  const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
  triggerBlobDownload(blob, `${safeSlug(note.title || 'nota')}.html`);
}

export async function buildNoteCardPngBlob(
  note: Note,
  notebookName: string
): Promise<Blob | null> {
  const width = 920;
  const padX = 56;
  const maxTextW = width - padX * 2;
  const title = note.title.trim() || 'Nota sem título';
  const bodyLinesRaw = (note.contentText || 'Nota sem conteúdo')
    .replace(/\r\n/g, '\n')
    .split('\n');

  const tempCanvas = document.createElement('canvas');
  const tempCtx = tempCanvas.getContext('2d');
  if (!tempCtx) return null;

  const wrapParagraph = (text: string, font: string, maxLines = 45): string[] => {
    tempCtx.font = font;
    if (!text.trim()) return [''];
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (tempCtx.measureText(candidate).width > maxTextW && current) {
        lines.push(current);
        current = w;
        if (lines.length >= maxLines) break;
      } else {
        current = candidate;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    return lines;
  };

  const titleLines = wrapParagraph(title, 'bold 30px system-ui, sans-serif', 3);
  const bodyLines: string[] = [];
  for (const para of bodyLinesRaw) {
    if (bodyLines.length >= 34) break;
    const wrapped = wrapParagraph(para, '17px system-ui, sans-serif', 34 - bodyLines.length);
    bodyLines.push(...wrapped);
  }
  if (bodyLines.length >= 34) {
    bodyLines[bodyLines.length - 1] = `${bodyLines[bodyLines.length - 1].slice(0, 60)}...`;
  }

  const height = Math.max(420, 150 + titleLines.length * 40 + bodyLines.length * 28 + 90);
  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);

  // Clean card background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, width - 32, height - 32);

  // Notebook & date kicker
  ctx.fillStyle = '#059669';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(`NotaViva · ${notebookName}`, padX, 58);

  // Title
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 30px system-ui, sans-serif';
  let y = 102;
  for (const line of titleLines) {
    ctx.fillText(line, padX, y);
    y += 40;
  }

  // Divider
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, y + 4);
  ctx.lineTo(width - padX, y + 4);
  ctx.stroke();
  y += 36;

  // Body lines
  ctx.fillStyle = '#334155';
  ctx.font = '17px system-ui, sans-serif';
  for (const line of bodyLines) {
    if (line) ctx.fillText(line, padX, y);
    y += 28;
  }

  // Footer
  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px monospace';
  const tagsLine = note.tags.length > 0 ? note.tags.map((t) => `#${t}`).join(' ') : '';
  ctx.fillText(
    `${formatFullDate(note.updatedAt)}${tagsLine ? ` · ${tagsLine}` : ''}`,
    padX,
    height - 38
  );

  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
}

export async function exportNoteAsPng(note: Note, notebookName: string): Promise<void> {
  const blob = await buildNoteCardPngBlob(note, notebookName);
  if (blob) {
    triggerBlobDownload(blob, `${safeSlug(note.title || 'nota')}.png`);
  }
}

export function shiftDueDate(dueDate: string | null | undefined, recurrence: NoteRecurrence): string {
  const base =
    dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate)
      ? new Date(`${dueDate}T12:00:00`)
      : new Date();
  if (recurrence === 'daily' || recurrence === 'after_completion') {
    base.setDate(base.getDate() + 1);
  } else if (recurrence === 'weekdays') {
    base.setDate(base.getDate() + 1);
    while (base.getDay() === 0 || base.getDay() === 6) {
      base.setDate(base.getDate() + 1);
    }
  } else if (recurrence === 'weekly') {
    base.setDate(base.getDate() + 7);
  } else if (recurrence === 'monthly') {
    base.setMonth(base.getMonth() + 1);
  } else if (recurrence === 'annual') {
    base.setFullYear(base.getFullYear() + 1);
  }
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(
    base.getDate()
  ).padStart(2, '0')}`;
}

export function getDaysSince(isoDate: string): number {
  const ms = Date.now() - new Date(isoDate).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 0;
  return Math.floor(ms / 86_400_000);
}

export function importedHtmlToCleanBody(rawHtml: string): {
  title: string;
  html: string;
  hasChecklist: boolean;
} {
  const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
  const docTitle = (doc.querySelector('title')?.textContent || '').trim();
  const article = doc.querySelector('article') || doc.body;
  const cleanHtml = sanitizeHtml(article?.innerHTML || '<p></p>');
  const hasChecklist =
    cleanHtml.includes('type="checkbox"') || cleanHtml.includes("type='checkbox'");
  return {
    title: docTitle,
    html: cleanHtml,
    hasChecklist,
  };
}

export function suggestTagsForNote(note: Note, allExistingTags: string[]): string[] {
  const existingSet = new Set(note.tags.map((t) => t.toLowerCase()));
  const haystack = `${note.title} ${note.contentText}`.toLowerCase();
  const suggestions: string[] = [];
  for (const tag of allExistingTags) {
    const clean = tag.trim().toLowerCase();
    if (!clean || existingSet.has(clean)) continue;
    const baseSegment = clean.includes('/') ? clean.split('/').pop() || clean : clean;
    if (baseSegment.length >= 3 && haystack.includes(baseSegment)) {
      suggestions.push(tag);
      if (suggestions.length >= 4) break;
    }
  }
  return suggestions;
}

export interface VaultStatsSummary {
  totalActive: number;
  archivedCount: number;
  trashedCount: number;
  favoritesCount: number;
  totalWords: number;
  checklistDone: number;
  checklistTotal: number;
  byNotebook: Array<{ id: string; name: string; color: string; icon?: string; count: number; words: number }>;
}

export function computeVaultStats(vault: VaultData): VaultStatsSummary {
  const active = vault.notes.filter((n) => !n.isTrashed && !n.isArchived);
  const archivedCount = vault.notes.filter((n) => !n.isTrashed && n.isArchived).length;
  const trashedCount = vault.notes.filter((n) => n.isTrashed).length;
  const favoritesCount = active.filter((n) => n.isFavorite).length;

  let totalWords = 0;
  let checklistDone = 0;
  let checklistTotal = 0;

  for (const n of active) {
    totalWords += countWords(n.contentText);
    if (n.hasChecklist) {
      const p = getChecklistProgress(n.contentHtml);
      if (p) {
        checklistDone += p.done;
        checklistTotal += p.total;
      }
    }
  }

  const byNotebook = vault.notebooks
    .map((nb) => {
      const nbNotes = active.filter((n) => n.notebookId === nb.id);
      return {
        id: nb.id,
        name: nb.name,
        color: nb.color,
        icon: nb.icon,
        count: nbNotes.length,
        words: nbNotes.reduce((acc, n) => acc + countWords(n.contentText), 0),
      };
    })
    .sort((a, b) => b.count - a.count);

  return {
    totalActive: active.length,
    archivedCount,
    trashedCount,
    favoritesCount,
    totalWords,
    checklistDone,
    checklistTotal,
    byNotebook,
  };
}

export function isValidPinHash(val: unknown): val is string {
  return typeof val === 'string' && /^[a-f0-9]{64}$/.test(val);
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
  throw new Error('Navegador sem suporte a criptografia WebCrypto para gerar hash do PIN.');
}

const PIN_ATTEMPTS_KEY = 'notaviva_pin_attempts_v1';
export const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_BASE_MS = 30_000;

export interface PinLockoutState {
  failedCount: number;
  lockedUntil: number;
  remainingSeconds: number;
  remainingAttempts: number;
}

export function getPinLockoutState(): PinLockoutState {
  try {
    const raw = localStorage.getItem(PIN_ATTEMPTS_KEY);
    if (!raw) {
      return { failedCount: 0, lockedUntil: 0, remainingSeconds: 0, remainingAttempts: MAX_PIN_ATTEMPTS };
    }
    const parsed = JSON.parse(raw) as { failedCount?: number; lockedUntil?: number };
    const failedCount = typeof parsed.failedCount === 'number' && parsed.failedCount > 0 ? parsed.failedCount : 0;
    const lockedUntil = typeof parsed.lockedUntil === 'number' && parsed.lockedUntil > 0 ? parsed.lockedUntil : 0;
    const now = Date.now();
    const remainingMs = Math.max(0, lockedUntil - now);
    const remainingSeconds = remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
    const cycleFailures = failedCount % MAX_PIN_ATTEMPTS;
    const remainingAttempts = remainingSeconds > 0 ? 0 : MAX_PIN_ATTEMPTS - cycleFailures;
    return { failedCount, lockedUntil, remainingSeconds, remainingAttempts };
  } catch {
    return { failedCount: 0, lockedUntil: 0, remainingSeconds: 0, remainingAttempts: MAX_PIN_ATTEMPTS };
  }
}

export function recordFailedPinAttempt(): PinLockoutState {
  const prev = getPinLockoutState();
  const nextCount = prev.failedCount + 1;
  let lockedUntil = 0;
  if (nextCount % MAX_PIN_ATTEMPTS === 0) {
    const multiplier = Math.min(4, Math.max(1, Math.floor(nextCount / MAX_PIN_ATTEMPTS)));
    lockedUntil = Date.now() + PIN_LOCKOUT_BASE_MS * multiplier;
  }
  try {
    localStorage.setItem(PIN_ATTEMPTS_KEY, JSON.stringify({ failedCount: nextCount, lockedUntil }));
  } catch {
    // Ignore storage errors
  }
  return getPinLockoutState();
}

export function resetPinLockout(): void {
  try {
    localStorage.removeItem(PIN_ATTEMPTS_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getStoredPinHash(): string | null {
  try {
    const raw = localStorage.getItem(PIN_STORAGE_KEY);
    return raw && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function setStoredPinHash(hash: string): void {
  if (!isValidPinHash(hash)) return;
  try {
    localStorage.setItem(PIN_STORAGE_KEY, hash);
  } catch {
    // Ignore storage errors
  }
}

export function hasPrivacyPin(): boolean {
  return Boolean(getStoredPinHash());
}

export async function savePrivacyPin(pin: string): Promise<string> {
  const hashed = await hashPin(pin);
  localStorage.setItem(PIN_STORAGE_KEY, hashed);
  resetPinLockout();
  return hashed;
}

export function clearPrivacyPin(): void {
  try {
    localStorage.removeItem(PIN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  resetPinLockout();
}

export async function verifyPrivacyPin(pin: string): Promise<boolean> {
  const res = await verifyPrivacyPinWithGuard(pin);
  return res.ok;
}

export async function verifyPrivacyPinWithGuard(pin: string): Promise<{
  ok: boolean;
  remainingAttempts: number;
  remainingSeconds: number;
}> {
  const state = getPinLockoutState();
  if (state.remainingSeconds > 0) {
    return {
      ok: false,
      remainingAttempts: 0,
      remainingSeconds: state.remainingSeconds,
    };
  }
  try {
    const stored = getStoredPinHash();
    if (!stored) {
      resetPinLockout();
      return { ok: true, remainingAttempts: MAX_PIN_ATTEMPTS, remainingSeconds: 0 };
    }
    const hashed = await hashPin(pin);
    if (hashed === stored) {
      resetPinLockout();
      return { ok: true, remainingAttempts: MAX_PIN_ATTEMPTS, remainingSeconds: 0 };
    }
    const after = recordFailedPinAttempt();
    return {
      ok: false,
      remainingAttempts: after.remainingAttempts,
      remainingSeconds: after.remainingSeconds,
    };
  } catch {
    const after = recordFailedPinAttempt();
    return {
      ok: false,
      remainingAttempts: after.remainingAttempts,
      remainingSeconds: after.remainingSeconds,
    };
  }
}
