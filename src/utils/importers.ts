import JSZip from 'jszip';
import type { Note, Notebook, VaultData } from '../types';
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
