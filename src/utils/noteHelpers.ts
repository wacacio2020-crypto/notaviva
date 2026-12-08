import DOMPurify from 'dompurify';
import type { VaultData } from '../types';

const LOCAL_STORAGE_KEY = 'notaviva_vault_v1';
const SYNC_URL_KEY = 'notaviva_sync_url_v1';

let styleHookRegistered = false;

function ensureSafeStyleHook() {
  if (styleHookRegistered) return;
  styleHookRegistered = true;
  DOMPurify.addHook('uponSanitizeAttribute', (_node, data) => {
    if (data.attrName === 'style') {
      const match = data.attrValue.match(/text-align\s*:\s*(left|center|right|justify)/i);
      if (match) {
        data.attrValue = `text-align: ${match[1].toLowerCase()};`;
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
}

export function sanitizeHtml(dirty: string): string {
  if (!dirty) return '';
  ensureSafeStyleHook();
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: [
      'h1', 'h2', 'h3', 'h4', 'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's',
      'strike', 'del', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'hr',
      'a', 'img', 'div', 'span', 'input',
    ],
    ALLOWED_ATTR: [
      'href', 'target', 'rel', 'src', 'alt', 'class', 'type', 'checked', 'data-checked',
      'style', 'align',
    ],
    ALLOW_DATA_ATTR: true,
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
  });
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
