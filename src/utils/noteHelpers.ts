import DOMPurify from 'dompurify';
import type { VaultData } from '../types';

const LOCAL_STORAGE_KEY = 'notaviva_vault_v1';
const SYNC_URL_KEY = 'notaviva_sync_url_v1';

const SAFE_COLOR_RE =
  /^(transparent|#[0-9a-f]{3}|#[0-9a-f]{6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d+)\s*\))$/i;

let styleHookRegistered = false;

function ensureSafeStyleHook() {
  if (styleHookRegistered) return;
  styleHookRegistered = true;
  DOMPurify.addHook('uponSanitizeAttribute', (_node, data) => {
    if (data.attrName === 'style') {
      const safeRules: string[] = [];
      for (const rawDecl of data.attrValue.split(';')) {
        const colonIdx = rawDecl.indexOf(':');
        if (colonIdx === -1) continue;
        const prop = rawDecl.slice(0, colonIdx).trim().toLowerCase();
        const val = rawDecl.slice(colonIdx + 1).trim();
        if (prop === 'text-align' && /^(left|center|right|justify)$/i.test(val)) {
          safeRules.push(`text-align: ${val.toLowerCase()}`);
        } else if (prop === 'width' && /^(25%|50%|75%|100%|\d{2,4}px)$/i.test(val)) {
          safeRules.push(`width: ${val.toLowerCase()}`);
        } else if (
          (prop === 'background-color' || prop === 'color') &&
          SAFE_COLOR_RE.test(val)
        ) {
          safeRules.push(`${prop}: ${val.toLowerCase()}`);
        }
      }
      if (safeRules.length > 0) {
        data.attrValue = `${safeRules.join('; ')};`;
      } else {
        data.attrValue = '';
        data.keepAttr = false;
      }
    } else if (data.attrName === 'align') {
      const val = data.attrValue.toLowerCase().trim();
      if (!['left', 'center', 'right', 'justify'].includes(val)) {
        data.attrValue = '';
        data.keepAttr = false;
      }
    }
  });
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      const href = (node.getAttribute('href') || '').trim();
      const isInternalNote = node.hasAttribute('data-note-id') || href.startsWith('#nv-note:');
      const isAttachment = node.classList.contains('nv-attachment') || node.hasAttribute('download');
      const isDangerousScheme = /^(javascript|data|vbscript):/i.test(href);
      if (!isInternalNote && !isAttachment && !isDangerousScheme && href && !href.startsWith('#')) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      }
    }
  });
}

export function sanitizeHtml(dirty: string): string {
  if (!dirty) return '';
  ensureSafeStyleHook();
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: [
      'h1', 'h2', 'h3', 'h4', 'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's',
      'strike', 'del', 'mark', 'sub', 'sup', 'ul', 'ol', 'li', 'blockquote',
      'pre', 'code', 'hr', 'a', 'img', 'audio', 'video', 'source', 'div', 'span', 'input',
      'details', 'summary', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
    ],
    ALLOWED_ATTR: [
      'href', 'target', 'rel', 'download', 'src', 'alt', 'class', 'type', 'checked', 'controls',
      'playsinline', 'poster', 'data-checked', 'open', 'style', 'align', 'colspan', 'rowspan',
    ],
    ALLOWED_URI_REGEXP:
      /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp):|#nv-note:|data:(?:image\/(?:png|jpeg|jpg|gif|webp)|audio\/(?:webm|ogg|mp4|mpeg|wav)|video\/(?:mp4|webm|ogg)|application\/(?:pdf|json|zip|msword|vnd\.oasis\.opendocument\.[a-z-]+|vnd\.[^\s;,]+|octet-stream)|text\/(?:plain|csv|markdown))|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
    ALLOW_DATA_ATTR: true,
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
  });
}

export function getChecklistProgress(html: string): { done: number; total: number } | null {
  if (!html) return null;
  const matches = html.match(/<input\b[^>]*type=["']?checkbox["']?[^>]*>/gi);
  if (!matches || matches.length === 0) return null;
  let done = 0;
  for (const tag of matches) {
    if (/\bchecked\b/i.test(tag)) {
      done += 1;
    }
  }
  return { done, total: matches.length };
}

export interface DueDateBadge {
  label: string;
  tone: 'overdue' | 'today' | 'soon' | 'future';
}

export function getDueDateStatus(dueDate?: string | null): DueDateBadge | null {
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return null;
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;

  const [y, m, d] = dueDate.split('-').map(Number);
  const dueMs = new Date(y, m - 1, d).getTime();
  const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.round((dueMs - todayMs) / 86_400_000);

  if (dueDate < todayStr) {
    return {
      label: diffDays === -1 ? 'Ontem (atrasada)' : `Atrasada (${Math.abs(diffDays)}d)`,
      tone: 'overdue',
    };
  }
  if (diffDays === 0) return { label: 'Hoje', tone: 'today' };
  if (diffDays === 1) return { label: 'Amanhã', tone: 'soon' };

  const formatted = new Date(y, m - 1, d)
    .toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
    .replace('.', '');
  return { label: formatted, tone: diffDays <= 3 ? 'soon' : 'future' };
}

export interface NoteHeadingItem {
  level: 1 | 2 | 3;
  text: string;
  occurrence: number;
}

export function extractNoteHeadings(html: string): NoteHeadingItem[] {
  if (!html || !/<h[1-3]\b/i.test(html)) return [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(sanitizeHtml(html), 'text/html');
  const els = doc.querySelectorAll('h1, h2, h3');
  const items: NoteHeadingItem[] = [];
  els.forEach((el, idx) => {
    const text = (el.textContent || '').trim();
    if (!text) return;
    const lvl = el.tagName === 'H1' ? 1 : el.tagName === 'H2' ? 2 : 3;
    items.push({ level: lvl, text, occurrence: idx });
  });
  return items;
}

export function importedTextToHtml(raw: string, isMarkdown: boolean): { html: string; hasChecklist: boolean } {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let body = raw.replace(/\r\n/g, '\n');

  // Strip YAML frontmatter if present in exported .md files
  if (isMarkdown && body.startsWith('---\n')) {
    const endIdx = body.indexOf('\n---\n', 4);
    if (endIdx !== -1) {
      body = body.slice(endIdx + 5).trimStart();
    }
  }

  let hasChecklist = false;
  const lines = body.split('\n');
  const out: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (isMarkdown) {
      const todoMatch = trimmed.match(/^-\s*\[([ xX])\]\s+(.*)$/);
      if (todoMatch) {
        hasChecklist = true;
        const checked = todoMatch[1].toLowerCase() === 'x';
        out.push(
          `<div class="nv-todo" data-checked="${checked ? 'true' : 'false'}"><input type="checkbox"${
            checked ? ' checked="checked"' : ''
          } /> <span class="nv-todo-text">${esc(todoMatch[2])}</span></div>`
        );
        continue;
      }
      if (trimmed.startsWith('### ')) {
        out.push(`<h3>${esc(trimmed.slice(4))}</h3>`);
        continue;
      }
      if (trimmed.startsWith('## ')) {
        out.push(`<h2>${esc(trimmed.slice(3))}</h2>`);
        continue;
      }
      if (trimmed.startsWith('# ')) {
        out.push(`<h1>${esc(trimmed.slice(2))}</h1>`);
        continue;
      }
      if (trimmed === '---') {
        out.push('<hr />');
        continue;
      }
      if (trimmed.startsWith('> ')) {
        out.push(`<blockquote>${esc(trimmed.slice(2))}</blockquote>`);
        continue;
      }
      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        out.push(`<ul><li>${esc(trimmed.slice(2))}</li></ul>`);
        continue;
      }
    }
    out.push(`<p>${esc(line)}</p>`);
  }

  const html = sanitizeHtml(out.join('') || '<p></p>');
  return { html, hasChecklist };
}

export function htmlToPlainText(html: string): string {
  if (!html) return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
}

export function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

export function readingTimeMinutes(words: number): number {
  if (words === 0) return 0;
  return Math.max(1, Math.ceil(words / 200));
}

export function formatShortDate(iso: string): string {
  try {
    const date = new Date(iso);
    const now = new Date();
    const isSameDay =
      date.getDate() === now.getDate() &&
      date.getMonth() === now.getMonth() &&
      date.getFullYear() === now.getFullYear();

    if (isSameDay) {
      return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
  } catch {
    return '';
  }
}

export function formatFullDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function htmlToMarkdown(
  title: string,
  html: string,
  tags: string[],
  notebookName: string
): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(sanitizeHtml(html), 'text/html');

  function walk(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent || '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'div' && el.classList.contains('nv-todo')) {
      const cb = el.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
      const checked = cb?.checked || el.getAttribute('data-checked') === 'true';
      const label = el.querySelector('.nv-todo-text')?.textContent?.trim() || el.textContent?.trim() || '';
      return `- [${checked ? 'x' : ' '}] ${label}\n`;
    }

    const childrenText = Array.from(el.childNodes).map(walk).join('');

    switch (tag) {
      case 'h1':
        return `# ${childrenText.trim()}\n\n`;
      case 'h2':
        return `## ${childrenText.trim()}\n\n`;
      case 'h3':
        return `### ${childrenText.trim()}\n\n`;
      case 'p':
        return `${childrenText.trim()}\n\n`;
      case 'br':
        return '\n';
      case 'strong':
      case 'b':
        return `**${childrenText}**`;
      case 'em':
      case 'i':
        return `*${childrenText}*`;
      case 's':
      case 'strike':
      case 'del':
        return `~~${childrenText}~~`;
      case 'code':
        if (el.parentElement?.tagName.toLowerCase() === 'pre') {
          return childrenText;
        }
        return `\`${childrenText}\``;
      case 'pre':
        return `\`\`\`\n${childrenText.trim()}\n\`\`\`\n\n`;
      case 'blockquote':
        return (
          childrenText
            .trim()
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n') + '\n\n'
        );
      case 'ul':
        return (
          Array.from(el.children)
            .map((li) => `- ${walk(li).trim()}`)
            .join('\n') + '\n\n'
        );
      case 'ol':
        return (
          Array.from(el.children)
            .map((li, i) => `${i + 1}. ${walk(li).trim()}`)
            .join('\n') + '\n\n'
        );
      case 'li':
        return childrenText;
      case 'hr':
        return '---\n\n';
      case 'a': {
        const href = el.getAttribute('href') || '';
        return `[${childrenText}](${href})`;
      }
      case 'img': {
        const src = el.getAttribute('src') || '';
        const alt = el.getAttribute('alt') || 'imagem';
        return `![${alt}](${src})\n\n`;
      }
      case 'table': {
        const rows = Array.from(el.querySelectorAll('tr'));
        if (rows.length === 0) return '';
        const mdRows = rows.map((tr) => {
          const cells = Array.from(tr.children).map((cell) =>
            walk(cell).replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|')
          );
          return `| ${cells.join(' | ')} |`;
        });
        const firstCellsCount = Math.max(1, rows[0].children.length);
        const separator = `| ${Array(firstCellsCount).fill('---').join(' | ')} |`;
        return `${[mdRows[0], separator, ...mdRows.slice(1)].join('\n')}\n\n`;
      }
      default:
        return childrenText;
    }
  }

  const bodyMd = walk(doc.body).replace(/\n{3,}/g, '\n\n').trim();
  const frontmatter = [
    '---',
    `titulo: "${title.replace(/"/g, '\\"')}"`,
    `caderno: "${notebookName.replace(/"/g, '\\"')}"`,
    `etiquetas: [${tags.map((t) => `"${t}"`).join(', ')}]`,
    '---',
    '',
  ].join('\n');

  return `${frontmatter}# ${title}\n\n${bodyMd}\n`;
}

export function loadLocalVault(): VaultData | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VaultData;
    if (!Array.isArray(parsed.notebooks) || !Array.isArray(parsed.notes)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalVault(vault: VaultData): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(vault));
  } catch {
    // Ignore quota errors in restricted storage modes
  }
}

export function loadSyncServerUrl(): string {
  try {
    return localStorage.getItem(SYNC_URL_KEY) || '';
  } catch {
    return '';
  }
}

export function saveSyncServerUrl(url: string): void {
  try {
    localStorage.setItem(SYNC_URL_KEY, url.trim().replace(/\/+$/, ''));
  } catch {
    // Ignore storage errors
  }
}

export function createDefaultLocalVault(): VaultData {
  const now = new Date().toISOString();
  return {
    notebooks: [
      {
        id: 'nb-pessoal',
        name: 'Pessoal',
        color: '#16a34a',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'nb-projetos',
        name: 'Projetos & Trabalho',
        color: '#0284c7',
        createdAt: now,
        updatedAt: now,
      },
    ],
    notes: [
      {
        id: 'note-boas-vindas',
        notebookId: 'nb-pessoal',
        title: 'Bem-vindo ao NotaViva (Web + Firestore + Desktop)',
        contentHtml:
          '<h2>Suas anotações sincronizadas na nuvem e offline</h2>' +
          '<p>Entre com sua conta Google na barra lateral para salvar e sincronizar seus cadernos automaticamente no <strong>Cloud Firestore</strong>.</p>' +
          '<div class="nv-todo" data-checked="true"><input type="checkbox" checked /> <span class="nv-todo-text">Criar cadernos e notas ricas com checklists</span></div>' +
          '<div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Conectar sua conta Google para sincronização no Firestore</span></div>' +
          '<div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Publicar o build estático (dist/) no Netlify</span></div>',
        contentText:
          'Suas anotações sincronizadas na nuvem e offline. Entre com sua conta Google na barra lateral para salvar no Cloud Firestore.',
        tags: ['guia', 'firestore', 'netlify'],
        isFavorite: true,
        isPinned: true,
        isTrashed: false,
        hasChecklist: true,
        orderIndex: 0,
        createdAt: now,
        updatedAt: now,
      },
    ],
    lastSyncedAt: now,
  };
}
