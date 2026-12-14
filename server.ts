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

function sanitizeHtmlServer(raw: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text\/html):[\s\S]*?\2/gi, '$1=$2#$2');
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
  const reminderRaw = typeof raw.reminderAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(raw.reminderAt) ? raw.reminderAt : raw.reminderAt === null ? null : existing?.reminderAt ?? null;
  const recRaw = raw.recurrence === 'weekly' || raw.recurrence === 'monthly' ? raw.recurrence : raw.recurrence === null ? null : existing?.recurrence ?? null;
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
    parentId,
    createdAt: sanitizeString(raw.createdAt, 60, existing?.createdAt ?? now),
    updatedAt: sanitizeString(raw.updatedAt, 60, now),
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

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
