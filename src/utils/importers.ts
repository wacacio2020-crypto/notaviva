import type { Note, NoteBgColor, Notebook, VaultData } from '../types';
import { htmlToPlainText, importedTextToHtml, sanitizeHtml } from './noteHelpers';

function parseEvernoteTimestamp(raw: string | null | undefined): string {
  if (!raw) return new Date().toISOString();
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z?$/);
  if (!m) return new Date().toISOString();
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.000Z`;
}

function cleanEvernoteEnmlToHtml(enmlRaw: string): { html: string; hasChecklist: boolean } {
  let raw = enmlRaw || '';
  const bodyMatch = raw.match(/<en-note[^>]*>([\s\S]*?)<\/en-note>/i);
  if (bodyMatch) {
    raw = bodyMatch[1];
  }
  raw = raw.replace(
    /<en-todo\b([^>]*)\/?>/gi,
    (_full, attrs: string) => {
      const checked = /checked\s*=\s*["']?true["']?/i.test(attrs);
      return `<input type="checkbox"${checked ? ' checked="checked"' : ''} /> `;
    }
  );
  raw = raw.replace(/<\/?en-media[^>]*>/gi, '');
  const cleanHtml = sanitizeHtml(raw || '<p></p>');
  const hasChecklist =
    cleanHtml.includes('type="checkbox"') || cleanHtml.includes("type='checkbox'");
  return { html: cleanHtml, hasChecklist };
}

export async function parseEvernoteEnexFile(file: File): Promise<VaultData> {
  const xmlText = await file.text();
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'text/xml');
  const noteNodes = Array.from(doc.querySelectorAll('en-export > note, note'));

  const now = new Date().toISOString();
  const nbName = file.name.replace(/\.enex$/i, '').trim() || 'Importado Evernote';
  const notebookId = `nb-enex-${crypto.randomUUID().slice(0, 8)}`;
  const notebooks: Notebook[] = [
    {
      id: notebookId,
      name: nbName.slice(0, 100),
      color: '#16a34a',
      icon: '🐘',
      isPinned: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const notes: Note[] = noteNodes.slice(0, 200).map((node, idx) => {
    const title = (node.querySelector('title')?.textContent || 'Nota Evernote').trim().slice(0, 300);
    const createdAt = parseEvernoteTimestamp(node.querySelector('created')?.textContent);
    const updatedAt = parseEvernoteTimestamp(node.querySelector('updated')?.textContent);
    const rawTags = Array.from(node.querySelectorAll('tag'))
      .map((t) => (t.textContent || '').trim().slice(0, 40))
      .filter(Boolean);
    const contentRaw = node.querySelector('content')?.textContent || '<p></p>';
    const { html, hasChecklist } = cleanEvernoteEnmlToHtml(contentRaw);

    return {
      id: `note-${crypto.randomUUID()}`,
      notebookId,
      title,
      contentHtml: html,
      contentText: htmlToPlainText(html).slice(0, 150_000),
      tags: Array.from(new Set(['evernote', ...rawTags])).slice(0, 20),
      isFavorite: false,
      isPinned: false,
      isTrashed: false,
      hasChecklist,
      orderIndex: idx * 10,
      createdAt,
      updatedAt,
    };
  });

  return { notebooks, notes, lastSyncedAt: now };
}

function stripNotionIdSuffix(rawName: string): string {
  // Notion appends a space + 32 hex chars to exported file/folder names
  return rawName.replace(/\s+[0-9a-f]{32}$/i, '').trim();
}

function csvToHtmlTable(csvRaw: string): string {
  const lines = csvRaw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0)
    .slice(0, 120);
  if (lines.length === 0) return '<p></p>';

  const parseLine = (line: string) => {
    const cells: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  };

  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const rows = lines.map(parseLine);
  const header = rows[0] || [];
  const body = rows.slice(1);

  return sanitizeHtml(
    `<table><thead><tr>${header
      .map((h) => `<th>${esc(h)}</th>`)
      .join('')}</tr></thead><tbody>${body
      .map((r) => `<tr>${header.map((_, idx) => `<td>${esc(r[idx] || '')}</td>`).join('')}</tr>`)
      .join('')}</tbody></table>`
  );
}

function extractInlineHashtagsAndYamlTags(md: string): string[] {
  const tags: string[] = [];
  if (md.startsWith('---\n')) {
    const end = md.indexOf('\n---\n', 4);
    if (end !== -1) {
      const yaml = md.slice(4, end);
      const inlineList = yaml.match(/tags:\s*\[([^\]]+)\]/i);
      if (inlineList) {
        for (const item of inlineList[1].split(',')) {
          const clean = item.replace(/["'#]/g, '').trim();
          if (clean) tags.push(clean);
        }
      }
      const bulletMatches = yaml.matchAll(/^\s*-\s+([a-zA-Z0-9_\-/À-ÿ]+)\s*$/gm);
      for (const m of bulletMatches) {
        if (m[1]) tags.push(m[1]);
      }
    }
  }
  const bodyTags = md.matchAll(/(?:^|\s)#([a-zA-ZÀ-ÿ][a-zA-Z0-9_\-/]{1,30})/g);
  for (const m of bodyTags) {
    if (m[1]) tags.push(m[1]);
  }
  return Array.from(new Set(tags.map((t) => t.slice(0, 40)))).slice(0, 15);
}

export async function parseMarkdownOrNotionZip(
  file: File,
  source: 'obsidian' | 'notion'
): Promise<VaultData> {
  const now = new Date().toISOString();
  const buffer = await file.arrayBuffer();
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buffer);

  const notebookMap = new Map<string, Notebook>();
  const notes: Note[] = [];
  const entries = Object.values(zip.files).filter(
    (entry) =>
      !entry.dir &&
      /\.(md|markdown|txt|html|htm|csv)$/i.test(entry.name) &&
      !entry.name.startsWith('__MACOSX')
  );

  const defaultNbId = `nb-${source}-${crypto.randomUUID().slice(0, 8)}`;
  const colors = ['#16a34a', '#0284c7', '#7c3aed', '#d97706'];

  function ensureNotebook(folderRaw: string): string {
    const cleaned =
      source === 'notion' ? stripNotionIdSuffix(folderRaw) : folderRaw.trim();
    const key = cleaned || (source === 'notion' ? 'Notion Importado' : 'Obsidian Vault');
    const existing = notebookMap.get(key);
    if (existing) return existing.id;
    const id =
      notebookMap.size === 0 ? defaultNbId : `nb-${source}-${crypto.randomUUID().slice(0, 8)}`;
    notebookMap.set(key, {
      id,
      name: key.slice(0, 100),
      color: colors[notebookMap.size % colors.length],
      icon: source === 'obsidian' ? '🔮' : '📋',
      isPinned: false,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  }

  for (let i = 0; i < Math.min(entries.length, 200); i++) {
    const entry = entries[i];
    const parts = entry.name.split('/').filter(Boolean);
    const filename = parts[parts.length - 1] || 'Nota';
    const folderName = parts.length > 1 ? parts[parts.length - 2] : '';
    const notebookId = ensureNotebook(folderName);

    const baseTitle = filename.replace(/\.(md|markdown|txt|html|htm|csv)$/i, '');
    const title = (source === 'notion' ? stripNotionIdSuffix(baseTitle) : baseTitle).slice(0, 300) || 'Nota importada';
    const rawContent = await entry.async('string');

    let html = '<p></p>';
    let hasChecklist = false;
    let extraTags: string[] = [source];

    if (/\.csv$/i.test(filename)) {
      html = csvToHtmlTable(rawContent);
      extraTags.push('tabela');
    } else if (/\.(html|htm)$/i.test(filename)) {
      const parser = new DOMParser();
      const doc = parser.parseFromString(rawContent, 'text/html');
      html = sanitizeHtml(doc.body?.innerHTML || rawContent);
      hasChecklist = html.includes('type="checkbox"') || html.includes("type='checkbox'");
    } else {
      const isMd = /\.(md|markdown)$/i.test(filename);
      const converted = importedTextToHtml(rawContent, isMd);
      html = converted.html;
      hasChecklist = converted.hasChecklist;
      extraTags = Array.from(new Set([source, ...extractInlineHashtagsAndYamlTags(rawContent)]));
    }

    notes.push({
      id: `note-${crypto.randomUUID()}`,
      notebookId,
      title,
      contentHtml: html,
      contentText: htmlToPlainText(html).slice(0, 150_000),
      tags: extraTags.slice(0, 20),
      isFavorite: false,
      isPinned: false,
      isTrashed: false,
      hasChecklist,
      orderIndex: i * 10,
      createdAt: now,
      updatedAt: now,
    });
  }

  // Resolve Obsidian [[WikiLinks]] across imported notes
  if (source === 'obsidian' && notes.length > 1) {
    const titleToId = new Map(notes.map((n) => [n.title.toLowerCase(), n.id]));
    for (const note of notes) {
      if (!note.contentHtml.includes('[[')) continue;
      note.contentHtml = sanitizeHtml(
        note.contentHtml.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (full, target: string, alias?: string) => {
          const foundId = titleToId.get(target.trim().toLowerCase());
          if (!foundId) return full;
          const label = (alias || target).trim().replace(/</g, '&lt;').replace(/>/g, '&gt;');
          return `<a href="#nv-note:${foundId}" data-note-id="${foundId}">📄 ${label}</a>`;
        })
      );
      note.contentText = htmlToPlainText(note.contentHtml).slice(0, 150_000);
    }
  }

  if (notebookMap.size === 0) {
    ensureNotebook('');
  }

  return {
    notebooks: Array.from(notebookMap.values()),
    notes,
    lastSyncedAt: now,
  };
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function mapKeepColorToBg(colorRaw: unknown): NoteBgColor | null {
  if (typeof colorRaw !== 'string') return null;
  const upper = colorRaw.trim().toUpperCase();
  if (upper === 'YELLOW' || upper === 'ORANGE') return 'cream';
  if (upper === 'BROWN') return 'peach';
  if (upper === 'GREEN' || upper === 'TEAL') return 'mint';
  if (upper === 'BLUE' || upper === 'CERULEAN' || upper === 'DARKBLUE') return 'sky';
  if (upper === 'PURPLE') return 'lavender';
  if (upper === 'PINK' || upper === 'RED') return 'rose';
  return null;
}

function parseUsecTimestamp(usec: unknown, fallback: string): string {
  const num = typeof usec === 'number' ? usec : Number(usec);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  const ms = num > 1e14 ? Math.floor(num / 1000) : Math.floor(num);
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? fallback : d.toISOString();
}

const WHATSAPP_LINE_RE =
  /^(?:\[?(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})[, ]+(\d{1,2}:\d{2}(?::\d{2})?(?:\s?[APap][Mm])?)\]?(?:\s*-\s*|\s+))(.*)$/;

export function isWhatsAppChatText(rawText: string): boolean {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 30);

  let matchedMessages = 0;
  for (const line of lines) {
    const m = line.match(WHATSAPP_LINE_RE);
    if (!m) continue;
    const rest = m[3] || '';
    if (rest.includes(': ')) {
      matchedMessages += 1;
    }
  }
  return matchedMessages >= 2 || (lines.length === 1 && matchedMessages === 1);
}

export function parseWhatsAppChatText(
  rawText: string,
  filename: string,
  notebookId: string,
  orderIndex = 0
): Note {
  const now = new Date().toISOString();
  const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const rawLines = normalized.split('\n');

  interface WaEntry {
    timestamp: string;
    sender: string | null;
    bodyLines: string[];
  }

  const entries: WaEntry[] = [];
  for (const line of rawLines.slice(0, 1500)) {
    const cleanedLine = line.replace(/\u200e|\u202a|\u202c/g, '');
    const m = cleanedLine.match(WHATSAPP_LINE_RE);
    if (m) {
      const timestamp = `${m[1]} ${m[2]}`.trim();
      const rest = m[3] || '';
      const colonIdx = rest.indexOf(': ');
      if (colonIdx > 0 && colonIdx <= 60) {
        entries.push({
          timestamp,
          sender: rest.slice(0, colonIdx).trim(),
          bodyLines: [rest.slice(colonIdx + 2)],
        });
      } else {
        entries.push({
          timestamp,
          sender: null,
          bodyLines: [rest],
        });
      }
    } else if (entries.length > 0 && cleanedLine.trim()) {
      entries[entries.length - 1].bodyLines.push(cleanedLine);
    }
  }

  const htmlChunks: string[] = [];
  let charBudget = 0;
  for (const item of entries) {
    const bodyHtml = item.bodyLines.map((l) => escapeHtmlText(l)).join('<br />');
    const chunk = item.sender
      ? `<p><strong>${escapeHtmlText(item.sender)}</strong> <em>(${escapeHtmlText(
          item.timestamp
        )})</em><br />${bodyHtml}</p>`
      : `<blockquote><em>${escapeHtmlText(item.timestamp)}</em> — ${bodyHtml}</blockquote>`;
    if (charBudget + chunk.length > 220_000) break;
    htmlChunks.push(chunk);
    charBudget += chunk.length;
  }

  const cleanHtml = sanitizeHtml(
    htmlChunks.length > 0 ? htmlChunks.join('') : `<p>${escapeHtmlText(normalized.slice(0, 80_000))}</p>`
  ).slice(0, 240_000);

  const cleanBaseName = filename
    .replace(/\.(txt|text)$/i, '')
    .replace(/^Conversa do WhatsApp com\s+/i, '')
    .replace(/^WhatsApp Chat with\s+/i, '')
    .trim();

  const title = `WhatsApp — ${cleanBaseName || 'Conversa'}`.slice(0, 300);

  return {
    id: `note-${crypto.randomUUID()}`,
    notebookId,
    title,
    contentHtml: cleanHtml,
    contentText: htmlToPlainText(cleanHtml).slice(0, 150_000),
    tags: ['whatsapp'],
    isFavorite: false,
    isPinned: false,
    isTrashed: false,
    hasChecklist: false,
    orderIndex,
    createdAt: now,
    updatedAt: now,
  };
}

function isGoogleKeepPayload(obj: unknown): obj is Record<string, unknown> {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const r = obj as Record<string, unknown>;
  return (
    'textContent' in r ||
    'listContent' in r ||
    'userEditedTimestampUsec' in r ||
    'createdTimestampUsec' in r ||
    ('title' in r && ('isPinned' in r || 'isTrashed' in r || 'isArchived' in r || 'color' in r))
  );
}

export function parseGoogleKeepJsonNote(
  rawObj: unknown,
  fallbackTitle: string,
  notebookId: string,
  orderIndex = 0
): Note | null {
  if (!isGoogleKeepPayload(rawObj)) return null;
  const now = new Date().toISOString();
  const title =
    (typeof rawObj.title === 'string' ? rawObj.title.trim() : '') ||
    fallbackTitle.replace(/\.json$/i, '').trim() ||
    'Nota do Google Keep';

  const listItems = Array.isArray(rawObj.listContent) ? rawObj.listContent : [];
  let html = '';
  let hasChecklist = false;

  if (listItems.length > 0) {
    hasChecklist = true;
    html = listItems
      .slice(0, 400)
      .map((item) => {
        const rec = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        const checked = Boolean(rec.isChecked);
        const itemText = typeof rec.text === 'string' ? rec.text : '';
        return `<div class="nv-todo" data-checked="${checked ? 'true' : 'false'}"><input type="checkbox"${
          checked ? ' checked="checked"' : ''
        } /> <span class="nv-todo-text">${escapeHtmlText(itemText)}</span></div>`;
      })
      .join('');
  } else if (typeof rawObj.textContentHtml === 'string' && rawObj.textContentHtml.trim()) {
    html = rawObj.textContentHtml;
  } else {
    const txt = typeof rawObj.textContent === 'string' ? rawObj.textContent : '';
    html = importedTextToHtml(txt, false).html;
  }

  const sanitized = sanitizeHtml(html || '<p></p>').slice(0, 240_000);
  const rawLabels = Array.isArray(rawObj.labels) ? rawObj.labels : [];
  const labelTags = rawLabels
    .map((l) =>
      l && typeof l === 'object' && typeof (l as Record<string, unknown>).name === 'string'
        ? String((l as Record<string, unknown>).name).trim().toLowerCase().slice(0, 40)
        : ''
    )
    .filter(Boolean);

  const createdAt = parseUsecTimestamp(rawObj.createdTimestampUsec, now);
  const updatedAt = parseUsecTimestamp(rawObj.userEditedTimestampUsec, createdAt);

  return {
    id: `note-${crypto.randomUUID()}`,
    notebookId,
    title: title.slice(0, 300),
    contentHtml: sanitized,
    contentText: htmlToPlainText(sanitized).slice(0, 150_000),
    tags: Array.from(new Set(['google-keep', ...labelTags])).slice(0, 20),
    isFavorite: Boolean(rawObj.isPinned),
    isPinned: Boolean(rawObj.isPinned),
    isArchived: Boolean(rawObj.isArchived),
    isTrashed: Boolean(rawObj.isTrashed),
    hasChecklist,
    bgColor: mapKeepColorToBg(rawObj.color),
    orderIndex,
    createdAt,
    updatedAt,
  };
}

function parseGoogleKeepHtmlEntry(
  htmlRaw: string,
  filename: string,
  notebookId: string,
  orderIndex = 0
): Note | null {
  const doc = new DOMParser().parseFromString(htmlRaw, 'text/html');
  const titleEl = doc.querySelector('.title') || doc.querySelector('title');
  const contentEl = doc.querySelector('.content');
  const listItems = Array.from(doc.querySelectorAll('ul.list > li, .listitem'));
  const labelEls = Array.from(doc.querySelectorAll('.labels .label, .chip'));
  const now = new Date().toISOString();

  let bodyHtml = '';
  let hasChecklist = false;
  if (listItems.length > 0) {
    hasChecklist = true;
    bodyHtml = listItems
      .map((li) => {
        const checked = li.classList.contains('checked');
        const text = (li.querySelector('.text')?.textContent || li.textContent || '').trim();
        return `<div class="nv-todo" data-checked="${checked ? 'true' : 'false'}"><input type="checkbox"${
          checked ? ' checked="checked"' : ''
        } /> <span class="nv-todo-text">${escapeHtmlText(text)}</span></div>`;
      })
      .join('');
  } else if (contentEl) {
    bodyHtml = contentEl.innerHTML || '<p></p>';
  } else {
    bodyHtml = doc.body?.innerHTML || '<p></p>';
  }

  const sanitized = sanitizeHtml(bodyHtml).slice(0, 240_000);
  const title = (
    titleEl?.textContent?.trim() ||
    filename.replace(/\.html?$/i, '').trim() ||
    'Nota do Google Keep'
  ).slice(0, 300);

  const tags = Array.from(
    new Set([
      'google-keep',
      ...labelEls
        .map((el) => (el.textContent || '').trim().toLowerCase().slice(0, 40))
        .filter(Boolean),
    ])
  ).slice(0, 20);

  return {
    id: `note-${crypto.randomUUID()}`,
    notebookId,
    title,
    contentHtml: sanitized,
    contentText: htmlToPlainText(sanitized).slice(0, 150_000),
    tags,
    isFavorite: Boolean(doc.querySelector('.pinned')),
    isPinned: Boolean(doc.querySelector('.pinned')),
    isArchived: Boolean(doc.querySelector('.archived')),
    isTrashed: Boolean(doc.querySelector('.trashed')),
    hasChecklist,
    orderIndex,
    createdAt: now,
    updatedAt: now,
  };
}

export async function parseGoogleKeepFiles(files: File[]): Promise<VaultData> {
  const now = new Date().toISOString();
  const notebookId = `nb-keep-${crypto.randomUUID().slice(0, 8)}`;
  const notebooks: Notebook[] = [
    {
      id: notebookId,
      name: 'Google Keep',
      color: '#d97706',
      icon: '💡',
      isPinned: false,
      createdAt: now,
      updatedAt: now,
    },
  ];
  const notes: Note[] = [];

  for (const file of files.slice(0, 250)) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.json')) {
      try {
        const parsed = JSON.parse(await file.text()) as unknown;
        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of items) {
          if (notes.length >= 250) break;
          const note = parseGoogleKeepJsonNote(item, file.name, notebookId, notes.length * 10);
          if (note) notes.push(note);
        }
      } catch {
        // Ignore malformed JSON file
      }
    } else if (/\.html?$/i.test(lower)) {
      const note = parseGoogleKeepHtmlEntry(
        await file.text(),
        file.name,
        notebookId,
        notes.length * 10
      );
      if (note) notes.push(note);
    }
  }

  return { notebooks, notes, lastSyncedAt: now };
}

export async function parseGoogleKeepTakeoutZip(file: File): Promise<VaultData> {
  const now = new Date().toISOString();
  const buffer = await file.arrayBuffer();
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buffer);
  const notebookId = `nb-keep-${crypto.randomUUID().slice(0, 8)}`;
  const notebooks: Notebook[] = [
    {
      id: notebookId,
      name: 'Google Keep',
      color: '#d97706',
      icon: '💡',
      isPinned: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const allEntries = Object.values(zip.files).filter(
    (entry) => !entry.dir && !entry.name.startsWith('__MACOSX')
  );
  const jsonEntries = allEntries.filter((e) => /\.json$/i.test(e.name));
  const htmlEntries = allEntries.filter(
    (e) => /\.html?$/i.test(e.name) && !/index\.html?$/i.test(e.name)
  );

  const notes: Note[] = [];
  for (const entry of jsonEntries.slice(0, 250)) {
    try {
      const parsed = JSON.parse(await entry.async('string')) as unknown;
      const items = Array.isArray(parsed) ? parsed : [parsed];
      const base = entry.name.split('/').pop() || 'Keep';
      for (const item of items) {
        if (notes.length >= 250) break;
        const note = parseGoogleKeepJsonNote(item, base, notebookId, notes.length * 10);
        if (note) notes.push(note);
      }
    } catch {
      // Skip non-Keep JSON
    }
  }

  if (notes.length === 0) {
    for (const entry of htmlEntries.slice(0, 250)) {
      const base = entry.name.split('/').pop() || 'Keep';
      const note = parseGoogleKeepHtmlEntry(
        await entry.async('string'),
        base,
        notebookId,
        notes.length * 10
      );
      if (note) notes.push(note);
    }
  }

  return { notebooks, notes, lastSyncedAt: now };
}

export async function parseUniversalImportFiles(filesInput: FileList | File[]): Promise<VaultData> {
  const files = Array.from(filesInput);
  const now = new Date().toISOString();
  const allNotebooks: Notebook[] = [];
  const allNotes: Note[] = [];
  const fallbackNbId = `nb-imp-${crypto.randomUUID().slice(0, 8)}`;
  let needsFallbackNotebook = false;

  const ensureFallbackNotebook = () => {
    needsFallbackNotebook = true;
    return fallbackNbId;
  };

  for (const file of files.slice(0, 250)) {
    const lower = file.name.toLowerCase();

    if (lower.endsWith('.enex')) {
      const parsed = await parseEvernoteEnexFile(file);
      allNotebooks.push(...parsed.notebooks);
      allNotes.push(...parsed.notes);
      continue;
    }

    if (lower.endsWith('.zip') || file.type.includes('zip')) {
      const buffer = await file.arrayBuffer();
      const { default: JSZip } = await import('jszip');
      const zip = await JSZip.loadAsync(buffer);
      const vaultEntry = zip.file('vault.json') || zip.file(/(?:^|\/)vault\.json$/i)[0] || null;
      if (vaultEntry) {
        try {
          const parsedVault = JSON.parse(await vaultEntry.async('string')) as VaultData;
          if (Array.isArray(parsedVault.notebooks) && Array.isArray(parsedVault.notes)) {
            allNotebooks.push(...parsedVault.notebooks);
            allNotes.push(...parsedVault.notes);
            continue;
          }
        } catch {
          // Fall through to other zip handlers
        }
      }

      const zipNames = Object.keys(zip.files);
      const looksLikeKeep = zipNames.some(
        (n) => /takeout\/keep\//i.test(n) || (/\.json$/i.test(n) && !n.endsWith('package.json'))
      );
      if (looksLikeKeep) {
        const keepVault = await parseGoogleKeepTakeoutZip(file);
        if (keepVault.notes.length > 0) {
          allNotebooks.push(...keepVault.notebooks);
          allNotes.push(...keepVault.notes);
          continue;
        }
      }

      const looksLikeNotion = zipNames.some((n) => /\s+[0-9a-f]{32}(\/|\.)/i.test(n));
      const mdVault = await parseMarkdownOrNotionZip(file, looksLikeNotion ? 'notion' : 'obsidian');
      allNotebooks.push(...mdVault.notebooks);
      allNotes.push(...mdVault.notes);
      continue;
    }

    if (lower.endsWith('.json') || file.type.includes('json')) {
      try {
        const parsed = JSON.parse(await file.text()) as unknown;
        if (
          parsed &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          Array.isArray((parsed as VaultData).notebooks) &&
          Array.isArray((parsed as VaultData).notes)
        ) {
          const v = parsed as VaultData;
          allNotebooks.push(...v.notebooks);
          allNotes.push(...v.notes);
          continue;
        }
        const keepNbId = ensureFallbackNotebook();
        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of items) {
          const keepNote = parseGoogleKeepJsonNote(item, file.name, keepNbId, allNotes.length * 10);
          if (keepNote) allNotes.push(keepNote);
        }
        continue;
      } catch {
        // Treat invalid JSON as plain text fallback below
      }
    }

    const rawText = await file.text();
    const targetNbId = ensureFallbackNotebook();

    if (/\.csv$/i.test(lower)) {
      const html = csvToHtmlTable(rawText);
      allNotes.push({
        id: `note-${crypto.randomUUID()}`,
        notebookId: targetNbId,
        title: file.name.replace(/\.csv$/i, '').slice(0, 300) || 'Tabela CSV',
        contentHtml: html,
        contentText: htmlToPlainText(html).slice(0, 150_000),
        tags: ['tabela', 'csv'],
        isFavorite: false,
        isPinned: false,
        isTrashed: false,
        hasChecklist: false,
        orderIndex: allNotes.length * 10,
        createdAt: now,
        updatedAt: now,
      });
    } else if (/\.(html|htm)$/i.test(lower)) {
      const doc = new DOMParser().parseFromString(rawText, 'text/html');
      if (doc.querySelector('.content') && (doc.querySelector('.labels') || doc.querySelector('.heading'))) {
        const keepHtmlNote = parseGoogleKeepHtmlEntry(
          rawText,
          file.name,
          targetNbId,
          allNotes.length * 10
        );
        if (keepHtmlNote) allNotes.push(keepHtmlNote);
      } else {
        const cleanHtml = sanitizeHtml(doc.body?.innerHTML || rawText || '<p></p>').slice(0, 240_000);
        const docTitle =
          doc.querySelector('title')?.textContent?.trim() ||
          file.name.replace(/\.(html|htm)$/i, '') ||
          'Nota HTML';
        allNotes.push({
          id: `note-${crypto.randomUUID()}`,
          notebookId: targetNbId,
          title: docTitle.slice(0, 300),
          contentHtml: cleanHtml,
          contentText: htmlToPlainText(cleanHtml).slice(0, 150_000),
          tags: ['importada'],
          isFavorite: false,
          isPinned: false,
          isTrashed: false,
          hasChecklist:
            cleanHtml.includes('type="checkbox"') || cleanHtml.includes("type='checkbox'"),
          orderIndex: allNotes.length * 10,
          createdAt: now,
          updatedAt: now,
        });
      }
    } else if (isWhatsAppChatText(rawText)) {
      allNotes.push(parseWhatsAppChatText(rawText, file.name, targetNbId, allNotes.length * 10));
    } else {
      const isMd = /\.(md|markdown)$/i.test(lower);
      const { html, hasChecklist } = importedTextToHtml(rawText, isMd);
      const extraTags = isMd ? extractInlineHashtagsAndYamlTags(rawText) : [];
      allNotes.push({
        id: `note-${crypto.randomUUID()}`,
        notebookId: targetNbId,
        title: file.name.replace(/\.(txt|md|markdown)$/i, '').slice(0, 300) || 'Nota importada',
        contentHtml: html.slice(0, 240_000),
        contentText: htmlToPlainText(html).slice(0, 150_000),
        tags: extraTags.length > 0 ? extraTags : ['importada'],
        isFavorite: false,
        isPinned: false,
        isTrashed: false,
        hasChecklist,
        orderIndex: allNotes.length * 10,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  if (needsFallbackNotebook) {
    allNotebooks.unshift({
      id: fallbackNbId,
      name: 'Importadas',
      color: '#16a34a',
      icon: '📥',
      isPinned: false,
      createdAt: now,
      updatedAt: now,
    });
  }

  return {
    notebooks: allNotebooks,
    notes: allNotes,
    lastSyncedAt: now,
  };
}
