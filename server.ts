import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import { fileURLToPath } from 'url';
import { getDesktopBundleFiles } from './desktopEngineFiles.ts';
import type { Note, Notebook, VaultData } from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const VAULT_FILE = path.join(DATA_DIR, 'vault.json');
const PORT = Number(process.env.PORT) || 3000;

const DANGEROUS_BLOCKS_RE =
  /<(script|style|iframe|object|embed|svg|math|form|base|meta|link|template|noscript|textarea|select|button)\b[\s\S]*?>[\s\S]*?<\/\1>/gi;
const DANGEROUS_VOID_TAGS_RE =
  /<\/?(script|style|iframe|object|embed|svg|math|form|base|meta|link|template|noscript|textarea|select|button|frame|frameset|applet)\b[^>]*\/?>/gi;

function decodeBasicHtmlEntities(value: string): string {
  return value
    .replace(/&#(\d+);?/g, (_, dec) => String.fromCodePoint(Number(dec) || 0))
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16) || 0))
    .replace(/&colon;/gi, ':');
}

function isSafeServerUri(rawUrl: string): boolean {
  const normalized = decodeBasicHtmlEntities(rawUrl)
    .replace(/[\u0000-\u0020\u007f]/g, '')
    .trim()
    .toLowerCase();
  if (!normalized || normalized.startsWith('#') || normalized.startsWith('/')) {
    return true;
  }
  if (/^(https?:|mailto:|tel:)/.test(normalized)) {
    return true;
  }
  if (
    /^data:(image\/(png|jpeg|jpg|gif|webp)|audio\/(mpeg|mp3|wav|ogg|webm|mp4)|video\/(mp4|webm|ogg));base64,[a-z0-9+/=]+$/i.test(
      normalized
    )
  ) {
    return true;
  }
  return false;
}

function sanitizeHtmlServer(raw: string): string {
  if (typeof raw !== 'string') return '';
  let out = raw
    .replace(DANGEROUS_BLOCKS_RE, '')
    .replace(DANGEROUS_VOID_TAGS_RE, '');

  // Strip non-checkbox <input> elements while keeping checklist checkboxes
  out = out.replace(/<input\b([^>]*)>/gi, (_full, attrs: string) => {
    if (!/\btype\s*=\s*(?:"checkbox"|'checkbox'|checkbox\b)/i.test(attrs)) {
      return '';
    }
    const isChecked = /\bchecked\b/i.test(attrs);
    return isChecked ? '<input type="checkbox" checked />' : '<input type="checkbox" />';
  });

  // Remove inline event handlers (quoted and unquoted) and unsafe attributes (srcdoc, formaction, xlink:href)
  out = out
    .replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+(?:srcdoc|formaction|xlink:href)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Validate href / src / poster / action attributes
  out = out.replace(
    /\s(href|src|poster|action)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (_full, attr: string, q1?: string, q2?: string, q3?: string) => {
      const val = q1 ?? q2 ?? q3 ?? '';
      return isSafeServerUri(val) ? ` ${attr}="${val.replace(/"/g, '&quot;')}"` : ` ${attr}="#"`;
    }
  );

  // Strip dangerous CSS url(...) / expression(...) inside style attributes
  out = out.replace(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (_full, s1?: string, s2?: string) => {
    const css = (s1 ?? s2 ?? '')
      .replace(/expression\s*\([^)]*\)/gi, '')
      .replace(/url\s*\([^)]*\)/gi, '')
      .replace(/-moz-binding\s*:[^;]+;?/gi, '')
      .trim();
    return css ? ` style="${css.replace(/"/g, '&quot;')}"` : '';
  });

  return out;
}

function createInitialVault(): VaultData {
  const now = new Date().toISOString();
  const earlier = new Date(Date.now() - 1000 * 60 * 42).toISOString();
  const yesterday = new Date(Date.now() - 1000 * 60 * 60 * 22).toISOString();

  const nbPersonal: Notebook = {
    id: 'nb-pessoal',
    name: 'Pessoal',
    color: '#16a34a',
    createdAt: yesterday,
    updatedAt: yesterday,
  };
  const nbWork: Notebook = {
    id: 'nb-projetos',
    name: 'Projetos & Trabalho',
    color: '#0284c7',
    createdAt: yesterday,
    updatedAt: yesterday,
  };
  const nbRefs: Notebook = {
    id: 'nb-referencias',
    name: 'Referências',
    color: '#d97706',
    createdAt: yesterday,
    updatedAt: yesterday,
  };

  const notes: Note[] = [
    {
      id: 'note-boas-vindas',
      notebookId: nbPersonal.id,
      title: 'Guia Rápido: NotaViva na Web e no Desktop Nativo',
      contentHtml:
        '<h2>Suas notas com total independência</h2>' +
        '<p>O <strong>NotaViva</strong> funciona de forma autônoma em duas frentes que se conversam quando você quiser:</p>' +
        '<ul>' +
        '<li><strong>Aplicativo Web:</strong> Editor completo com cadernos, etiquetas, busca instantânea e armazenamento offline-first no navegador com sincronização local no servidor.</li>' +
        '<li><strong>Aplicativo Desktop Nativo (Motor Próprio):</strong> Construído em <strong>Qt6 (C++ nativo) + SQLite</strong>, sem nenhum navegador embutido (zero Chromium, zero WebView).</li>' +
        '</ul>' +
        '<h3>Próximos passos</h3>' +
        '<div class="nv-todo" data-checked="true"><input type="checkbox" checked /> <span class="nv-todo-text">Explorar os cadernos e criar sua primeira anotação</span></div>' +
        '<div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Baixar o pacote Desktop Nativo + Script de Instalador (.exe / Linux / macOS)</span></div>' +
        '<div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Testar a exportação em Markdown ou Backup completo (.zip)</span></div>' +
        '<blockquote>Dica: use os botões da barra superior para formatar títulos, listas de tarefas, citações e blocos de código.</blockquote>',
      contentText:
        'Suas notas com total independência. O NotaViva funciona de forma autônoma na Web e no Desktop Nativo com motor próprio Qt6 + SQLite.',
      tags: ['guia', 'desktop', 'produtividade'],
      isFavorite: true,
      isPinned: true,
      isTrashed: false,
      hasChecklist: true,
      createdAt: yesterday,
      updatedAt: now,
    },
    {
      id: 'note-arquitetura',
      notebookId: nbWork.id,
      title: 'Planejamento Semanal & Entregas',
      contentHtml:
        '<h2>Foco da Semana</h2>' +
        '<p>Organize prioridades de trabalho com listas interativas e etiquetas por contexto.</p>' +
        '<div class="nv-todo" data-checked="true"><input type="checkbox" checked /> <span class="nv-todo-text">Revisar arquitetura do banco local SQLite</span></div>' +
        '<div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Consolidar atas de reunião no caderno Projetos</span></div>' +
        '<div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Exportar cópia de segurança mensal do cofre</span></div>' +
        '<pre><code>// Exemplo de comando de sincronização local\nPOST /api/sync { notebooks, notes }</code></pre>',
      contentText:
        'Foco da Semana. Organize prioridades de trabalho com listas interativas e etiquetas por contexto.',
      tags: ['trabalho', 'planejamento'],
      isFavorite: false,
      isPinned: false,
      isTrashed: false,
      hasChecklist: true,
      createdAt: yesterday,
      updatedAt: earlier,
    },
    {
      id: 'note-atalhos',
      notebookId: nbRefs.id,
      title: 'Atalhos e Recursos do Editor',
      contentHtml:
        '<h2>Produtividade no teclado</h2>' +
        '<ul>' +
        '<li><code>Ctrl + B</code> — Negrito</li>' +
        '<li><code>Ctrl + I</code> — Itálico</li>' +
        '<li><code>Ctrl + U</code> — Sublinhado</li>' +
        '<li><code>Ctrl + K</code> — Busca rápida entre notas</li>' +
        '</ul>' +
        '<p>Você também pode exportar qualquer nota individualmente em <strong>Markdown (.md)</strong> ou <strong>HTML</strong> no canto superior direito do editor.</p>',
      contentText:
        'Produtividade no teclado. Ctrl+B negrito, Ctrl+I itálico, Ctrl+U sublinhado, Ctrl+K busca rápida.',
      tags: ['atalhos', 'referencia'],
      isFavorite: false,
      isPinned: false,
      isTrashed: false,
      hasChecklist: false,
      createdAt: yesterday,
      updatedAt: yesterday,
    },
  ];

  return {
    notebooks: [nbPersonal, nbWork, nbRefs],
    notes,
    lastSyncedAt: now,
  };
}

function readVault(): VaultData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(VAULT_FILE)) {
      const initial = createInitialVault();
      writeVaultAtomic(initial);
      return initial;
    }
    const raw = fs.readFileSync(VAULT_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as VaultData;
    if (!Array.isArray(parsed.notebooks) || !Array.isArray(parsed.notes)) {
      throw new Error('Invalid vault structure');
    }
    return parsed;
  } catch {
    const initial = createInitialVault();
    writeVaultAtomic(initial);
    return initial;
  }
}

function writeVaultAtomic(vault: VaultData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = path.join(DATA_DIR, `vault.${crypto.randomUUID()}.tmp`);
  fs.writeFileSync(tmpFile, JSON.stringify(vault, null, 2), 'utf-8');
  fs.renameSync(tmpFile, VAULT_FILE);
}

function sanitizeString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.slice(0, maxLen);
}

const VALID_SERVER_RECURRENCES = new Set([
  'daily',
  'weekdays',
  'weekly',
  'monthly',
  'annual',
  'after_completion',
]);

function normalizeNoteInput(raw: Record<string, unknown>, existing?: Note): Note {
  const now = new Date().toISOString();
  const contentHtml = sanitizeHtmlServer(sanitizeString(raw.contentHtml, 500_000, existing?.contentHtml ?? '<p></p>'));
  const contentText = sanitizeString(raw.contentText, 250_000, existing?.contentText ?? '');
  const rawTags = Array.isArray(raw.tags) ? raw.tags : existing?.tags ?? [];
  const tags = rawTags
    .filter((t): t is string => typeof t === 'string')
    .map((t) => t.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 20);

  const dueRaw = typeof raw.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dueDate) ? raw.dueDate : raw.dueDate === null ? null : existing?.dueDate ?? null;
  const reminderRaw =
    typeof raw.reminderAt === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/.test(
      raw.reminderAt
    )
      ? raw.reminderAt
      : raw.reminderAt === null
      ? null
      : existing?.reminderAt ?? null;
  const recRaw =
    typeof raw.recurrence === 'string' && VALID_SERVER_RECURRENCES.has(raw.recurrence)
      ? (raw.recurrence as Note['recurrence'])
      : raw.recurrence === null
      ? null
      : existing?.recurrence ?? null;
  const prioRaw = raw.priority === 'high' || raw.priority === 'medium' || raw.priority === 'low' ? raw.priority : raw.priority === null ? null : existing?.priority ?? null;
  const wordGoalRaw = typeof raw.wordGoal === 'number' && Number.isFinite(raw.wordGoal) && raw.wordGoal >= 0 ? Math.round(raw.wordGoal) : raw.wordGoal === null ? null : existing?.wordGoal ?? null;
  const bgRaw =
    raw.bgColor === 'cream' ||
    raw.bgColor === 'mint' ||
    raw.bgColor === 'sky' ||
    raw.bgColor === 'lavender' ||
    raw.bgColor === 'peach' ||
    raw.bgColor === 'rose'
      ? raw.bgColor
      : raw.bgColor === null
      ? null
      : existing?.bgColor ?? null;

  const coverRaw =
    raw.coverColor === 'emerald' ||
    raw.coverColor === 'sky' ||
    raw.coverColor === 'amber' ||
    raw.coverColor === 'violet' ||
    raw.coverColor === 'rose' ||
    raw.coverColor === 'slate'
      ? raw.coverColor
      : raw.coverColor === null
      ? null
      : existing?.coverColor ?? null;
  const iconRaw =
    typeof raw.icon === 'string'
      ? raw.icon.trim().slice(0, 16) || null
      : raw.icon === null
      ? null
      : existing?.icon ?? null;

  return {
    id: sanitizeString(raw.id, 100, existing?.id ?? crypto.randomUUID()),
    notebookId: sanitizeString(raw.notebookId, 100, existing?.notebookId ?? 'nb-pessoal'),
    title: sanitizeString(raw.title, 300, existing?.title ?? 'Nota sem título'),
    contentHtml,
    contentText,
    tags: Array.from(new Set(tags)),
    isFavorite: typeof raw.isFavorite === 'boolean' ? raw.isFavorite : existing?.isFavorite ?? false,
    isPinned: typeof raw.isPinned === 'boolean' ? raw.isPinned : existing?.isPinned ?? false,
    isArchived: typeof raw.isArchived === 'boolean' ? raw.isArchived : existing?.isArchived ?? false,
    isLocked: typeof raw.isLocked === 'boolean' ? raw.isLocked : existing?.isLocked ?? false,
    isTrashed: typeof raw.isTrashed === 'boolean' ? raw.isTrashed : existing?.isTrashed ?? false,
    hasChecklist: contentHtml.includes('type="checkbox"') || contentHtml.includes("type='checkbox'"),
    orderIndex: typeof raw.orderIndex === 'number' && Number.isFinite(raw.orderIndex) ? raw.orderIndex : existing?.orderIndex,
    dueDate: dueRaw,
    reminderAt: reminderRaw,
    recurrence: recRaw,
    priority: prioRaw,
    wordGoal: wordGoalRaw,
    bgColor: bgRaw,
    icon: iconRaw,
    coverColor: coverRaw,
    createdAt: sanitizeString(raw.createdAt, 60, existing?.createdAt ?? now),
    updatedAt: sanitizeString(raw.updatedAt, 60, now),
  };
}

function normalizeNotebookInput(raw: Record<string, unknown>, existing?: Notebook): Notebook {
  const now = new Date().toISOString();
  const id = sanitizeString(raw.id, 100, existing?.id ?? `nb-${crypto.randomUUID().slice(0, 8)}`);
  const colorRaw = sanitizeString(raw.color, 20, existing?.color ?? '#16a34a');
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(colorRaw) ? colorRaw : '#16a34a';
  let parentId: string | null = existing?.parentId ?? null;
  if (raw.parentId === null || raw.parentId === '') {
    parentId = null;
  } else if (typeof raw.parentId === 'string' && raw.parentId.trim()) {
    const candidate = raw.parentId.trim().slice(0, 100);
    parentId = candidate !== id ? candidate : null;
  }
  return {
    id,
    name: sanitizeString(raw.name, 100, existing?.name ?? 'Novo Caderno').trim() || 'Novo Caderno',
    color: safeColor,
    icon: sanitizeString(raw.icon, 16, existing?.icon ?? ''),
    isPinned: typeof raw.isPinned === 'boolean' ? raw.isPinned : existing?.isPinned ?? false,
    isPrivate: typeof raw.isPrivate === 'boolean' ? raw.isPrivate : existing?.isPrivate ?? false,
    parentId,
    createdAt: sanitizeString(raw.createdAt, 60, existing?.createdAt ?? now),
    updatedAt: sanitizeString(raw.updatedAt, 60, now),
  };
}

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 180;
const apiRateHits = new Map<string, number[]>();

function apiGuard(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const now = Date.now();
  const ip = req.ip || 'unknown';
  const recent = (apiRateHits.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    res.status(429).json({ error: 'Muitas requisições ao servidor de sincronização. Aguarde um minuto.' });
    return;
  }
  recent.push(now);
  apiRateHits.set(ip, recent);
  if (apiRateHits.size > 1000) {
    for (const [k, list] of apiRateHits.entries()) {
      if (list.every((ts) => now - ts >= RATE_WINDOW_MS)) {
        apiRateHits.delete(k);
      }
    }
  }

  const requiredToken = (process.env.NOTAVIVA_SYNC_TOKEN || '').trim();
  if (requiredToken) {
    const authHeader = req.get('authorization') || '';
    const presented = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const presentedBuf = Buffer.from(presented, 'utf8');
    const expectedBuf = Buffer.from(requiredToken, 'utf8');
    const valid =
      presentedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(presentedBuf, expectedBuf);
    if (!valid) {
      res.status(401).json({ error: 'Token de sincronização inválido ou ausente.' });
      return;
    }
  }

  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      authProtected: Boolean((process.env.NOTAVIVA_SYNC_TOKEN || '').trim()),
      time: new Date().toISOString(),
    });
  });

  app.use('/api', apiGuard);

  app.get('/api/vault', (_req, res) => {
    const vault = readVault();
    res.json(vault);
  });

  app.post('/api/sync', (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Corpo da requisição inválido.' });
      return;
    }

    const current = readVault();
    const nbMap = new Map<string, Notebook>(current.notebooks.map((nb) => [nb.id, nb]));
    const noteMap = new Map<string, Note>(current.notes.map((n) => [n.id, n]));

    if (Array.isArray(body.notebooks)) {
      for (const rawNb of body.notebooks) {
        if (!rawNb || typeof rawNb !== 'object') continue;
        const candidate = normalizeNotebookInput(rawNb as Record<string, unknown>);
        const existing = nbMap.get(candidate.id);
        if (!existing || candidate.updatedAt >= existing.updatedAt) {
          nbMap.set(candidate.id, candidate);
        }
      }
    }

    if (Array.isArray(body.notes)) {
      for (const rawNote of body.notes) {
        if (!rawNote || typeof rawNote !== 'object') continue;
        const candidate = normalizeNoteInput(rawNote as Record<string, unknown>);
        const existing = noteMap.get(candidate.id);
        if (!existing || candidate.updatedAt >= existing.updatedAt) {
          noteMap.set(candidate.id, candidate);
        }
      }
    }

    const now = new Date().toISOString();
    const merged: VaultData = {
      notebooks: Array.from(nbMap.values()),
      notes: Array.from(noteMap.values()),
      lastSyncedAt: now,
    };
    writeVaultAtomic(merged);
    res.json(merged);
  });

  app.post('/api/notebooks', (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Dados do caderno inválidos.' });
      return;
    }
    const vault = readVault();
    const nb = normalizeNotebookInput(body);
    vault.notebooks.push(nb);
    vault.lastSyncedAt = new Date().toISOString();
    writeVaultAtomic(vault);
    res.status(201).json(nb);
  });

  app.put('/api/notebooks/:id', (req, res) => {
    const id = req.params.id;
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Dados do caderno inválidos.' });
      return;
    }
    const vault = readVault();
    const idx = vault.notebooks.findIndex((nb) => nb.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Caderno não encontrado.' });
      return;
    }
    const updated = normalizeNotebookInput({ ...body, id, updatedAt: new Date().toISOString() }, vault.notebooks[idx]);
    vault.notebooks[idx] = updated;
    vault.lastSyncedAt = new Date().toISOString();
    writeVaultAtomic(vault);
    res.json(updated);
  });

  app.delete('/api/notebooks/:id', (req, res) => {
    const id = req.params.id;
    const vault = readVault();
    if (vault.notebooks.length <= 1) {
      res.status(400).json({ error: 'Mantenha pelo menos um caderno ativo.' });
      return;
    }
    const remaining = vault.notebooks.filter((nb) => nb.id !== id);
    if (remaining.length === vault.notebooks.length) {
      res.status(404).json({ error: 'Caderno não encontrado.' });
      return;
    }
    const fallbackId = remaining[0].id;
    const now = new Date().toISOString();
    vault.notebooks = remaining.map((nb) =>
      nb.parentId === id ? { ...nb, parentId: null, updatedAt: now } : nb
    );
    vault.notes = vault.notes.map((n) =>
      n.notebookId === id ? { ...n, notebookId: fallbackId, updatedAt: now } : n
    );
    vault.lastSyncedAt = now;
    writeVaultAtomic(vault);
    res.json({ ok: true, fallbackNotebookId: fallbackId });
  });

  app.post('/api/notes', (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Dados da nota inválidos.' });
      return;
    }
    const vault = readVault();
    const note = normalizeNoteInput({ ...body, updatedAt: new Date().toISOString() });
    if (!vault.notebooks.some((nb) => nb.id === note.notebookId)) {
      note.notebookId = vault.notebooks[0]?.id ?? 'nb-pessoal';
    }
    vault.notes.unshift(note);
    vault.lastSyncedAt = new Date().toISOString();
    writeVaultAtomic(vault);
    res.status(201).json(note);
  });

  app.post('/api/notes/reorder', (req, res) => {
    const body = req.body as { updates?: Array<{ id?: unknown; orderIndex?: unknown }> } | undefined;
    if (!body || !Array.isArray(body.updates)) {
      res.status(400).json({ error: 'Lista de ordenação inválida.' });
      return;
    }
    const orderMap = new Map<string, number>();
    for (const item of body.updates) {
      if (item && typeof item.id === 'string' && typeof item.orderIndex === 'number' && Number.isFinite(item.orderIndex)) {
        orderMap.set(item.id, item.orderIndex);
      }
    }
    const vault = readVault();
    const now = new Date().toISOString();
    vault.notes = vault.notes.map((n) => {
      const nextOrder = orderMap.get(n.id);
      return nextOrder !== undefined ? { ...n, orderIndex: nextOrder } : n;
    });
    vault.lastSyncedAt = now;
    writeVaultAtomic(vault);
    res.json({ ok: true });
  });

  app.put('/api/notes/:id', (req, res) => {
    const id = req.params.id;
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Dados da nota inválidos.' });
      return;
    }
    const vault = readVault();
    const idx = vault.notes.findIndex((n) => n.id === id);
    if (idx === -1) {
      const created = normalizeNoteInput({ ...body, id, updatedAt: new Date().toISOString() });
      vault.notes.unshift(created);
      vault.lastSyncedAt = new Date().toISOString();
      writeVaultAtomic(vault);
      res.json(created);
      return;
    }
    const updated = normalizeNoteInput({ ...body, id, updatedAt: new Date().toISOString() }, vault.notes[idx]);
    vault.notes[idx] = updated;
    vault.lastSyncedAt = new Date().toISOString();
    writeVaultAtomic(vault);
    res.json(updated);
  });

  app.delete('/api/notes/:id', (req, res) => {
    const id = req.params.id;
    const vault = readVault();
    const nextNotes = vault.notes.filter((n) => n.id !== id);
    if (nextNotes.length === vault.notes.length) {
      res.status(404).json({ error: 'Nota não encontrada.' });
      return;
    }
    vault.notes = nextNotes;
    vault.lastSyncedAt = new Date().toISOString();
    writeVaultAtomic(vault);
    res.json({ ok: true });
  });

  app.get('/api/desktop-bundle.zip', async (req, res) => {
    try {
      const protocol = req.headers['x-forwarded-proto'] === 'https' ? 'https' : req.protocol || 'http';
      const host = req.get('host') || `localhost:${PORT}`;
      const originUrl = `${protocol}://${host}`;

      const zip = new JSZip();
      const folder = zip.folder('NotaViva-Desktop-Nativo');
      if (!folder) {
        res.status(500).json({ error: 'Falha ao criar arquivo compactado.' });
        return;
      }

      const files = getDesktopBundleFiles(originUrl);
      for (const file of files) {
        folder.file(file.path, file.content);
      }

      const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="NotaViva-Desktop-Nativo.zip"');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Não foi possível gerar o pacote desktop.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NotaViva server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
