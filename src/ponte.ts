// Ponte entre cadernos — Fase 4: NotaViva ligado à casa comum.
// ---------------------------------------------------------------------
// Desenho completo em ponte-cadernos/DESENHO.md (fora do app). Resumo:
// - Casa comum = projeto Firebase dedicado "ponte-cadernos" (gratuito,
//   sem cartão), segunda conexão ao lado da conexão normal do NotaViva
//   (o banco nomeado dele continua exatamente como está).
// - A chave da ponte nasce DESLIGADA neste aparelho. Desligada, o
//   NotaViva se comporta exatamente como antes desta fase.
// - Conectar a ponte é dentro do app, depois do PIN/biometria. A tela
//   de bloqueio continua só com PIN/biometria, sem Google na entrada.
// - Editar a mesma nota em dois cadernos: a edição mais recente fica na
//   nota e a outra vira cópia "#conflito" — nenhum texto se perde.
// - Exclusão definitiva só propaga com lápide (tombstone); nota que
//   simplesmente não está na casa nunca apaga nada aqui.
// - Nota com senha (AES-GCM) NÃO viaja. Se ganhar senha depois de
//   viajar, a cópia aberta sai da casa comum e dos outros cadernos.
//   O cadeado de somente-leitura (isLocked) fica só aqui; o conteúdo
//   viaja normal, como o "protected" do Aponta.
// - Limite próprio do NotaViva: o banco dele corta contentHtml em
//   250 mil caracteres. Nota maior que isso vinda da casa fica
//   SEGURADA fora daqui, com aviso no painel — nunca é cortada, e a
//   versão cortada nunca volta por cima da inteira.
// - Anexo: o código do Drive original nunca viaja (drive.file de um
//   app não abre no outro). Referência ao Drive vira aviso no texto;
//   imagem/áudio embutido (data:) viaja dentro do texto, enquanto
//   couber no limite. A cópia do arquivo entra na fase de anexos.
// - O mapa origem<->casa fica FORA das notas (localStorage próprio),
//   chaveado pelo sharedId da casa.

import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  where,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore';
import type { Note, Notebook, VaultData } from './types';
import { isNoteEncryptedHtml } from './utils/noteCrypto';
import { htmlToPlainText, sanitizeHtml } from './utils/noteHelpers';

const PONTE_APP = 'notaviva';
const PONTE_CONFIG = {
  apiKey: 'AIzaSyD3CptpYPpqsGfme8Uyf5oCChdi2oL8L_A',
  authDomain: 'ponte-cadernos.firebaseapp.com',
  projectId: 'ponte-cadernos',
  storageBucket: 'ponte-cadernos.firebasestorage.app',
  messagingSenderId: '789954540262',
  appId: '1:789954540262:web:febdd1797cd8fd44694127',
};
const PONTE_KEY = 'notaviva-ponte-v1';
// Conta dona: guardada só como impressão digital (SHA-256), sem o e-mail escrito.
const OWNER_HASH = '9d2d3d5a3a5b9ad7aabaf3b2d273c81418dc28e3da4ee28fd26d75729b10903e';
function sha256Hex(text: string): string {
  const K: number[] = [], H: number[] = [];
  let n = 2, found = 0, i = 0, j = 0;
  const frac = (x: number) => ((x - Math.floor(x)) * 4294967296) | 0;
  while (found < 64) {
    for (i = 2; i * i <= n; i++) if (n % i === 0) break;
    if (i * i > n) {
      if (found < 8) H[found] = frac(Math.pow(n, 1 / 2));
      K[found++] = frac(Math.pow(n, 1 / 3));
    }
    n++;
  }
  const bytes = Array.from(new TextEncoder().encode(text)), bits = bytes.length * 8;
  bytes.push(128);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (i = 7; i >= 0; i--) bytes.push(Math.floor(bits / Math.pow(2, i * 8)) % 256);
  const rot = (x: number, r: number) => (x >>> r) | (x << (32 - r));
  for (let o = 0; o < bytes.length; o += 64) {
    const w: number[] = [], v = H.slice();
    for (i = 0; i < 64; i++) {
      j = o + i * 4;
      w[i] = i < 16
        ? (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]
        : (w[i - 16] + (rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3)) +
           w[i - 7] + (rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
      const t1 = (v[7] + (rot(v[4], 6) ^ rot(v[4], 11) ^ rot(v[4], 25)) + ((v[4] & v[5]) ^ (~v[4] & v[6])) + K[i] + w[i]) | 0;
      const t2 = ((rot(v[0], 2) ^ rot(v[0], 13) ^ rot(v[0], 22)) + ((v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]))) | 0;
      v.pop(); v.unshift((t1 + t2) | 0); v[4] = (v[4] + t1) | 0;
    }
    for (i = 0; i < 8; i++) H[i] = (H[i] + v[i]) | 0;
  }
  return H.map((x) => ('00000000' + (x >>> 0).toString(16)).slice(-8)).join('');
}
const isOwnerEmail = (email: string | null | undefined) => sha256Hex(String(email || '').toLowerCase()) === OWNER_HASH;
const LIMITE_NOTAVIVA = 250000; // teto do contentHtml no banco do NotaViva
const LIMITE_TITULO = 300; // teto do título no banco do NotaViva

export interface PonteContext {
  getVault: () => VaultData;
  isUnlocked: () => boolean;
  toast: (msg: string) => void;
  upsertNote: (note: Note) => Promise<void>;
  removeNote: (id: string) => Promise<void>;
  upsertNotebook: (nb: Notebook) => Promise<void>;
  removeNotebook: (id: string, fallbackId: string) => Promise<void>;
  selectedNoteId: () => string | null;
  isEditing: () => boolean;
  // Inventário completo paginado do banco próprio (a tela ouve só
  // 250 notas/100 cadernos; a conferência da ponte enxerga tudo).
  fetchInventory?: () => Promise<VaultData | null>;
  ownEmail?: () => string | null;
}

type AnyDoc = Record<string, any>;

interface MapEntry {
  localId: string;
  baseRev: number;
  baseHash: string;
  localHash: string | null;
  preserved?: AnyDoc;
  appliedReminderAt?: string | null;
  appliedDueDate?: string | null;
  appliedTags?: string[];
  driveImgs?: Array<{ id: string; alt: string }>;
}

interface PonteStore {
  enabled: boolean;
  backupAt: string | null;
  dryRunAt: string | null;
  dryRun: AnyDoc | null;
  migratedAt: string | null;
  lastSyncAt: string | null;
  lastError: string;
  map: Record<string, MapEntry>;
  books: Record<string, { sharedBookId: string; baseRev: number }>;
  pendingDeletes: string[];
  heldIds: string[];
  warnings: { protegida: number; grande: number; anexos: number; grandeRecebida: number };
}

function storeDefault(): PonteStore {
  return {
    enabled: false,
    backupAt: null,
    dryRunAt: null,
    dryRun: null,
    migratedAt: null,
    lastSyncAt: null,
    lastError: '',
    map: {},
    books: {},
    pendingDeletes: [],
    heldIds: [],
    warnings: { protegida: 0, grande: 0, anexos: 0, grandeRecebida: 0 },
  };
}

let store: PonteStore = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(PONTE_KEY) || 'null');
    if (raw && typeof raw === 'object') return { ...storeDefault(), ...raw };
  } catch {
    /* segue com o padrão */
  }
  return storeDefault();
})();

function saveStore() {
  try {
    localStorage.setItem(PONTE_KEY, JSON.stringify(store));
  } catch (e) {
    console.error('Ponte: não consegui guardar o mapa da ponte:', e);
  }
}

const state = {
  backend: null as any,
  user: null as null | { uid: string; email: string; name: string; photo: string },
  configEnabled: true,
  unsubscribers: [] as Array<() => void>,
  listening: false,
  syncing: false,
  syncQueued: false,
  applying: false,
  pullPending: false,
  warnedMassDelete: false,
  warnedHeld: false,
  lastCounts: null as AnyDoc | null,
  inventoryNotes: [] as Note[],
  inventoryBooks: [] as Notebook[],
  inventoryFromCloud: false,
};

let X: PonteContext | null = null;
const panelListeners = new Set<() => void>();
function notifyPanel() {
  panelListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* painel fechado */
    }
  });
}

const nowIso = () => new Date().toISOString();
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as AnyDoc)[c]
  );
const norm = (s: unknown) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

function fmtDateTime(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isFinite(d.getTime())
    ? d.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';
}
function toast(msg: string) {
  if (X) X.toast(msg);
}
const unlocked = () => !!X && X.isUnlocked();
const notes = (): Note[] => {
  if (!X) return [];
  const byId = new Map<string, Note>();
  if (state.inventoryFromCloud) state.inventoryNotes.forEach((n) => byId.set(n.id, n));
  X.getVault().notes.forEach((n) => byId.set(n.id, n));
  return [...byId.values()];
};
const notebooks = (): Notebook[] => {
  if (!X) return [];
  const byId = new Map<string, Notebook>();
  if (state.inventoryFromCloud) state.inventoryBooks.forEach((b) => byId.set(b.id, b));
  X.getVault().notebooks.forEach((b) => byId.set(b.id, b));
  return [...byId.values()];
};
async function refreshInventory() {
  if (!X?.fetchInventory) return;
  try {
    const inv = await X.fetchInventory();
    if (inv) {
      state.inventoryNotes = inv.notes;
      state.inventoryBooks = inv.notebooks;
      state.inventoryFromCloud = true;
    }
  } catch (e) {
    console.error('Ponte: inventário paginado falhou:', e);
  }
}
const noteById = (id: string) => notes().find((n) => n.id === id) || null;
const newId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

/* ---------------- hash do conteúdo (impressão digital) ----------------
 * Idêntico ao dos outros cadernos, para a mesma nota ter a mesma
 * impressão em todos (adoção sem duplicar depende disso):
 * - contentText NÃO entra: é texto derivado e cada caderno deriva do
 *   seu jeito; se entrasse, os cadernos ficariam se empurrando.
 * - entra o bookId (estável), não o nome da pasta. */
async function ponteHash(texto: string): Promise<string> {
  const data = new TextEncoder().encode(String(texto));
  if (crypto && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let out = '';
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let round = 0; round < 8; round++) {
    for (let i = 0; i < data.length; i++) {
      h1 = Math.imul(h1 ^ data[i], 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (data[i] + round), 0x85ebca6b) >>> 0;
    }
    out += (h1 ^ h2).toString(16).padStart(8, '0');
  }
  return out.slice(0, 64);
}

async function contentHash(draft: AnyDoc): Promise<string> {
  const base = {
    title: draft.title || '',
    contentHtml: draft.contentHtml || '',
    bookId: draft.bookId || null,
    tags: [...(draft.tags || [])].sort(),
    favorite: !!draft.favorite,
    pinned: !!draft.pinned,
    archived: !!draft.archived,
    trashed: !!draft.trashed,
    priority: draft.priority || null,
    status: draft.status || null,
    dueDate: draft.dueDate || null,
    reminderAt: draft.reminderAt || null,
    order: draft.order == null ? null : draft.order,
    attachments: (draft.attachments || []).map((a: AnyDoc) => a.ponteDriveId || a.nome || ''),
  };
  return ponteHash(JSON.stringify(base));
}

function slug(nome: unknown) {
  return (
    String(nome || 'geral')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'geral'
  );
}
function cleanDoc(docObj: AnyDoc): AnyDoc {
  const out: AnyDoc = {};
  Object.keys(docObj || {}).forEach((k) => {
    if (docObj[k] !== undefined) out[k] = docObj[k];
  });
  return out;
}

/* ---------------- anexos nesta fase ----------------
 * O código do Drive original nunca viaja. Referência ao Drive no
 * HTML (data-drive-id / data-drive) vira aviso no texto da nota
 * comum; o mapa local guarda as imagens para recolocar quando a
 * nota voltar editada de outro caderno. Imagem/áudio embutido
 * (data:) viaja dentro do texto. */
function placeholderHtml(nome: string, i: number, origem: string) {
  const onde =
    origem === PONTE_APP
      ? 'ficou no NotaViva (a cópia pela ponte chega na fase de anexos)'
      : 'ficou em outro caderno (a cópia pela ponte chega na fase de anexos)';
  return `<p data-ponte-anexo="${slug(nome)}-${i}">📎 Anexo "${esc(nome)}" ${onde}.</p>`;
}

function draftHtmlAndAtts(note: Note, entry: (MapEntry & { sharedId: string }) | null) {
  const div = document.createElement('div');
  div.innerHTML = note.contentHtml || '';
  const driveImgs: Array<{ id: string; alt: string }> = [];
  const metas: AnyDoc[] = [];
  const refs = div.querySelectorAll('[data-drive-id], img[data-drive]');
  refs.forEach((el) => {
    const id = el.getAttribute('data-drive-id') || el.getAttribute('data-drive') || '';
    const nome =
      el.getAttribute('data-drive-name') || el.getAttribute('alt') || el.textContent?.trim() || 'anexo';
    if (el.tagName === 'IMG' && id) driveImgs.push({ id, alt: el.getAttribute('alt') || nome });
    let idx = metas.findIndex((m) => m.nome === nome);
    if (idx < 0 && metas.length < 20) {
      metas.push({
        nome: String(nome).slice(0, 200),
        tipo: el.getAttribute('data-drive-type') || 'arquivo',
        tamanho: null,
        ponteDriveId: null,
        origem: PONTE_APP,
        fonte: 'gdrive',
        kind: el.tagName === 'IMG' ? 'img' : 'file',
      });
      idx = metas.length - 1;
    }
    const p = document.createElement('p');
    p.setAttribute('data-ponte-anexo', `${slug(nome)}-${Math.max(0, idx)}`);
    p.textContent = `📎 Anexo "${nome}" ficou no NotaViva (a cópia pela ponte chega na fase de anexos).`;
    el.replaceWith(p);
  });
  const html = div.innerHTML;
  const hasPlaceholder = html.includes('data-ponte-anexo');
  if (!metas.length && !driveImgs.length) {
    if (
      entry?.preserved &&
      Array.isArray(entry.preserved.attachments) &&
      entry.preserved.attachments.length &&
      hasPlaceholder
    ) {
      // Nota que veio de outro caderno com aviso de anexo: devolve os
      // registros como estavam, para não apagar o anexo da casa.
      return { html, metas: entry.preserved.attachments.slice(0, 20), driveImgs };
    }
    return { html: note.contentHtml || '', metas: [] as AnyDoc[], driveImgs };
  }
  return { html, metas, driveImgs };
}

/* ---------------- tradução NotaViva -> formato comum ---------------- */
function noteSkipReason(n: Note): 'protegida' | 'grande' | null {
  if (isNoteEncryptedHtml(n.contentHtml || '')) return 'protegida';
  if ((n.contentHtml || '').length > 900000) return 'grande';
  return null;
}
const isEmptyNote = (n: Note) =>
  !n.title.trim() && !(n.contentText || '').trim() && !/<img|<audio/.test(n.contentHtml || '');

async function sharedBookIdFor(book: Notebook): Promise<string> {
  const entry = store.books[book.id];
  if (entry?.sharedBookId) return entry.sharedBookId;
  const hash = await ponteHash(slug(book.name));
  return 'livro-' + hash.slice(0, 16);
}

function entryForNote(note: Note): (MapEntry & { sharedId: string }) | null {
  for (const sharedId of Object.keys(store.map)) {
    if (String(store.map[sharedId].localId) === String(note.id)) {
      return { sharedId, ...store.map[sharedId] };
    }
  }
  return null;
}

const PRIORITY_TO_COMMON: Record<string, string> = { high: 'alta', medium: 'media', low: 'baixa' };
const PRIORITY_FROM_COMMON: Record<string, Note['priority']> = {
  alta: 'high',
  media: 'medium',
  baixa: 'low',
};

async function buildDraft(note: Note) {
  const entry = entryForNote(note);
  const preserved = entry?.preserved || {};
  const book =
    notebooks().find((b) => b.id === note.notebookId) ||
    notebooks()[0] ||
    ({ id: 'geral', name: 'Geral', color: '#16a34a' } as Notebook);
  const { html, metas, driveImgs } = draftHtmlAndAtts(note, entry);

  // Lembrete: a data viaja, mas só o caderno de origem apita. Se o
  // lembrete veio de outro caderno e aqui ninguém mexeu, ele volta
  // como estava (preservado), sem apitar aqui.
  let reminderAt: string | null = note.reminderAt || null;
  let reminderOriginApp: string | null = reminderAt ? PONTE_APP : null;
  if (
    preserved.reminderOriginApp &&
    preserved.reminderOriginApp !== PONTE_APP &&
    entry &&
    reminderAt === (entry.appliedReminderAt || null)
  ) {
    reminderAt = preserved.reminderAt || null;
    reminderOriginApp = preserved.reminderOriginApp;
  }
  // Vencimento: aqui é só a data; se veio com hora de outro caderno e
  // ninguém mexeu, devolve o valor inteiro preservado.
  let dueDate: string | null = note.dueDate || null;
  if (
    preserved.dueDate &&
    entry &&
    dueDate === (entry.appliedDueDate || null) &&
    String(preserved.dueDate).slice(0, 10) === dueDate
  ) {
    dueDate = preserved.dueDate;
  }
  // Etiquetas: o banco daqui guarda até 20; se vieram mais da casa e
  // ninguém mexeu, devolve a lista inteira preservada.
  let tags = [...new Set((note.tags || []).map((t) => String(t).replace(/^#/, '')))].slice(0, 50);
  if (
    Array.isArray(preserved.tags) &&
    preserved.tags.length > tags.length &&
    entry &&
    JSON.stringify([...tags].sort()) === JSON.stringify([...(entry.appliedTags || [])].sort())
  ) {
    tags = preserved.tags.slice(0, 50);
  }

  const draft: AnyDoc = {
    sharedId: entry ? entry.sharedId : `${PONTE_APP}:${note.id}`,
    schemaVersion: 1,
    title: String(note.title || '').slice(0, 500),
    contentHtml: html,
    contentText: htmlToPlainText(html).slice(0, 300000),
    bookId: await sharedBookIdFor(book),
    bookName: String(book.name || 'Geral').slice(0, 120),
    tags,
    favorite: !!note.isFavorite,
    pinned: !!note.isPinned,
    archived: !!note.isArchived,
    trashed: !!note.isTrashed,
    trashedAt: note.isTrashed ? preserved.trashedAt || note.updatedAt : null,
    priority: note.priority ? PRIORITY_TO_COMMON[note.priority] || null : null,
    status: preserved.status || null,
    dueDate,
    reminderAt,
    reminderOriginApp,
    order: typeof note.orderIndex === 'number' ? note.orderIndex : null,
    createdAt: note.createdAt || note.updatedAt || nowIso(),
    editedAt: note.updatedAt || nowIso(),
    rev: 1,
    updatedByApp: PONTE_APP,
    contentHash: '',
    attachments: metas,
    origins: { notaviva: String(note.id) },
    conflictOf: null,
    conflictReason: null,
  };
  draft.contentHash = await contentHash(draft);
  return { draft, entry, driveImgs };
}

/* ---------------- lógica de decisão na casa (transação) ----------------
 * A mesma das fases anteriores. tx = { getNote, getTombstone,
 * setNote, deleteNote, setTombstone, getBook, setBook }.
 * Todas as leituras acontecem antes das gravações. */
interface TxApi {
  getNote: (id: string) => Promise<AnyDoc | null>;
  getTombstone: (id: string) => Promise<AnyDoc | null>;
  getBook: (id: string) => Promise<AnyDoc | null>;
  setNote: (docObj: AnyDoc) => void;
  deleteNote: (id: string) => void;
  setTombstone: (docObj: AnyDoc) => void;
  setBook: (docObj: AnyDoc) => void;
}

async function txConflictCopy(tx: TxApi, loser: AnyDoc, reason: string) {
  const copyId =
    String(loser.sharedId).slice(0, 170) + '--conflito-' + String(loser.contentHash || '').slice(0, 8);
  const existing = await tx.getNote(copyId);
  if (existing) return existing;
  const tags = [...new Set([...(loser.tags || []), 'conflito'])].slice(0, 50);
  if (!tags.includes('conflito')) tags[tags.length - 1] = 'conflito';
  const copy: AnyDoc = {
    ...loser,
    sharedId: copyId,
    title: (String(loser.title || 'Sem título').slice(0, 470) + ' (cópia de conflito)').slice(0, 500),
    tags,
    rev: 1,
    conflictOf: loser.sharedId,
    conflictReason: reason,
    origins: {},
  };
  copy.contentHash = await contentHash(copy);
  tx.setNote(copy);
  return copy;
}

async function txPutNote(tx: TxApi, draft: AnyDoc, baseRev: number) {
  const tomb = await tx.getTombstone(draft.sharedId);
  const existing = await tx.getNote(draft.sharedId);
  if (tomb) {
    if (draft.contentHash === tomb.lastHash)
      return { status: 'bloqueada-por-lapide', main: null, copy: null, winner: null as string | null };
    const copy = await txConflictCopy(tx, draft, 'exclusao');
    return { status: 'bloqueada-por-lapide-com-copia', main: null, copy, winner: null as string | null };
  }
  if (!existing) {
    const docObj = { ...draft, rev: 1 };
    tx.setNote(docObj);
    return { status: 'criada', main: docObj, copy: null, winner: null as string | null };
  }
  if (existing.contentHash === draft.contentHash) {
    const origins = { ...(existing.origins || {}), ...(draft.origins || {}) };
    if (JSON.stringify(origins) !== JSON.stringify(existing.origins || {})) {
      tx.setNote({ ...existing, origins }); // só metadado, mesma revisão
    }
    return { status: 'sem-mudanca', main: { ...existing, origins }, copy: null, winner: null as string | null };
  }
  if (baseRev === existing.rev) {
    const docObj = {
      ...draft,
      rev: existing.rev + 1,
      origins: { ...(existing.origins || {}), ...(draft.origins || {}) },
    };
    tx.setNote(docObj);
    return { status: 'atualizada', main: docObj, copy: null, winner: null as string | null };
  }
  // Edição simultânea: a mais recente fica, a outra vira cópia.
  const incomingWins =
    draft.editedAt > existing.editedAt ||
    (draft.editedAt === existing.editedAt && draft.contentHash > existing.contentHash);
  if (incomingWins) {
    const copy = await txConflictCopy(tx, existing, 'edicao');
    const docObj = {
      ...draft,
      rev: existing.rev + 1,
      origins: { ...(existing.origins || {}), ...(draft.origins || {}) },
    };
    tx.setNote(docObj);
    return { status: 'conflito', main: docObj, copy, winner: PONTE_APP as string | null };
  }
  const copy = await txConflictCopy(tx, draft, 'edicao');
  return { status: 'conflito', main: existing, copy, winner: (existing.updatedByApp || null) as string | null };
}

async function txDeleteNote(tx: TxApi, sharedId: string, opts: AnyDoc = {}) {
  const tomb = await tx.getTombstone(sharedId);
  if (tomb) return { status: 'ja-excluida', copy: null };
  const existing = await tx.getNote(sharedId);
  let copy = null;
  // Editou em outro caderno ao mesmo tempo: o texto vira cópia antes
  // de excluir. Exceção: nota que ganhou senha — a cópia aberta tem
  // que sair da casa, sem deixar cópia aberta para trás.
  if (existing && !opts.semCopia && opts.baseRev !== existing.rev && existing.contentHash !== opts.lastHash) {
    copy = await txConflictCopy(tx, existing, 'exclusao');
  }
  const rev = (existing ? existing.rev : opts.baseRev || 0) + 1;
  tx.setTombstone({
    sharedId,
    rev,
    deletedAt: opts.deletedAt || nowIso(),
    deletedByApp: PONTE_APP,
    lastHash: existing ? existing.contentHash : opts.lastHash || null,
    reason: opts.reason || null,
  });
  if (existing) tx.deleteNote(sharedId);
  return { status: 'excluida', copy };
}

async function txPutBook(tx: TxApi, book: AnyDoc, baseRev: number) {
  const existing = await tx.getBook(book.sharedBookId);
  if (!existing) {
    const docObj = { ...book, rev: 1 };
    tx.setBook(docObj);
    return { status: 'criado', main: docObj };
  }
  const same =
    existing.name === book.name &&
    (existing.color || null) === (book.color || null) &&
    !!existing.deleted === !!book.deleted &&
    (existing.order == null ? null : existing.order) === (book.order == null ? null : book.order);
  if (same) return { status: 'sem-mudanca', main: existing };
  if (baseRev === existing.rev || String(book.editedAt || '') >= String(existing.editedAt || '')) {
    const docObj = { ...book, rev: existing.rev + 1 };
    tx.setBook(docObj);
    return { status: 'atualizado', main: docObj };
  }
  return { status: 'conflito', main: existing };
}

/* ---------------- backend: casa comum de verdade ---------------- */
function realBackend() {
  let fb: { auth: ReturnType<typeof getAuth>; db: Firestore } | null = null;
  function load() {
    if (!fb) {
      const app =
        getApps().find((a) => a.name === 'ponte') || initializeApp(PONTE_CONFIG, 'ponte');
      fb = { auth: getAuth(app), db: getFirestore(app) };
    }
    return fb;
  }
  function refs() {
    const f = load();
    const base = ['users', state.user!.uid] as const;
    return {
      db: f.db,
      notes: collection(f.db, ...base, 'sharedNotes'),
      books: collection(f.db, ...base, 'sharedBooks'),
      tombstones: collection(f.db, ...base, 'tombstones'),
      config: doc(f.db, ...base, 'ponteConfig', 'main'),
    };
  }
  return {
    init: () => true,
    onAuth(cb: (u: User | null) => void) {
      const f = load();
      return onAuthStateChanged(f.auth, cb);
    },
    async signIn() {
      const f = load();
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(f.auth, provider);
      return cred.user;
    },
    async signOut() {
      await signOut(load().auth);
    },
    listen(col: string, cb: (docs: any) => void, errCb: (e: any) => void) {
      const r = refs();
      if (col === 'config') {
        return onSnapshot(r.config, (snap) => cb(snap.exists() ? snap.data() : null), errCb);
      }
      const colRef = (r as AnyDoc)[col];
      return onSnapshot(
        colRef,
        (snap: any) => cb(snap.docs.map((d: any) => ({ id: d.id, ...d.data() }))),
        errCb
      );
    },
    async transact(fn: (tx: TxApi) => Promise<any>) {
      const r = refs();
      return runTransaction(r.db, async (tx) => {
        const api: TxApi = {
          getNote: async (id) => {
            const s = await tx.get(doc(r.notes, id) as DocumentReference);
            return s.exists() ? { sharedId: s.id, ...s.data() } : null;
          },
          getTombstone: async (id) => {
            const s = await tx.get(doc(r.tombstones, id) as DocumentReference);
            return s.exists() ? { sharedId: s.id, ...s.data() } : null;
          },
          getBook: async (id) => {
            const s = await tx.get(doc(r.books, id) as DocumentReference);
            return s.exists() ? { sharedBookId: s.id, ...s.data() } : null;
          },
          setNote: (docObj) => tx.set(doc(r.notes, docObj.sharedId), cleanDoc(docObj)),
          deleteNote: (id) => tx.delete(doc(r.notes, id)),
          setTombstone: (docObj) => tx.set(doc(r.tombstones, docObj.sharedId), cleanDoc(docObj)),
          setBook: (docObj) => tx.set(doc(r.books, docObj.sharedBookId), cleanDoc(docObj)),
        };
        return fn(api);
      });
    },
    async findByHash(hash: string) {
      const r = refs();
      const snap = await getDocs(query(r.notes, where('contentHash', '==', hash), limit(5)));
      return snap.docs.map((d) => ({ sharedId: d.id, ...d.data() }));
    },
    async setConfig(enabled: boolean) {
      await setDoc(refs().config, { enabled: !!enabled, editedAt: nowIso() });
    },
    async getAll(col: string) {
      const r = refs();
      const snap = await getDocs((r as AnyDoc)[col]);
      return snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
    },
  };
}

function backend() {
  if (!state.backend) {
    // Ponto de injeção só para teste isolado (casa em memória).
    state.backend = (window as AnyDoc).__PONTE_TEST_BACKEND__ || realBackend();
  }
  return state.backend;
}

function errorText(e: any): string {
  const code = e && e.code ? String(e.code) : '';
  if (code.includes('permission-denied'))
    return 'A casa comum recusou o acesso. Confira se a ponte está conectada com o seu e-mail Google.';
  if (code.includes('unauthorized-domain'))
    return 'Este endereço ainda não está autorizado na casa comum (Authentication › Domínios autorizados do projeto ponte-cadernos).';
  if (code.includes('unavailable') || code.includes('network'))
    return 'Sem conexão com a casa comum agora. As notas ficam neste aparelho e a ponte tenta de novo quando a internet voltar.';
  if (code.includes('invalid-argument'))
    return 'A casa comum recusou uma nota (grande demais ou campo fora do formato). Ela continua só neste caderno.';
  if (code.includes('popup-closed') || code.includes('cancelled'))
    return 'A janela do Google foi fechada antes de conectar a ponte.';
  if (code.includes('popup-blocked'))
    return 'O navegador bloqueou a janela do Google. Permita janelas para este site e tente de novo.';
  if (code.includes('resource-exhausted'))
    return 'A cota gratuita da casa comum acabou por hoje. A ponte pausa e volta amanhã; nada se perde.';
  return 'Não foi possível falar com a casa comum agora. Nada foi apagado; tente de novo em instantes.';
}

/* ---------------- conectar / desconectar (só dentro, depois do PIN) ---------------- */
let authStarted = false;
function startAuthWatch() {
  if (authStarted) return;
  authStarted = true;
  backend().onAuth(async (user: any) => {
    if (user) {
      if (!isOwnerEmail(user.email)) {
        try {
          await backend().signOut();
        } catch {
          /* segue desconectado */
        }
        state.user = null;
        toast('⚠️ A ponte só aceita a sua conta Google. Desconectei a conta diferente sem sincronizar nada.');
        notifyPanel();
        return;
      }
      state.user = {
        uid: user.uid,
        email: user.email,
        name: user.displayName || '',
        photo: user.photoURL || '',
      };
    } else {
      state.user = null;
      stopListeners();
    }
    notifyPanel();
    maybeStart();
  });
}

async function connect() {
  if (!unlocked()) {
    toast('Desbloqueie o NotaViva com o PIN primeiro.');
    return;
  }
  startAuthWatch();
  try {
    await backend().signIn();
    toast('🌉 Ponte conectada com a sua conta Google.');
  } catch (e) {
    console.error('Ponte: conectar falhou:', e);
    toast('⚠️ ' + errorText(e));
  }
  notifyPanel();
}

async function disconnect() {
  stopListeners();
  try {
    await backend().signOut();
  } catch {
    /* já desconectado */
  }
  state.user = null;
  toast('Ponte desconectada neste aparelho. Nada foi apagado.');
  notifyPanel();
}

/* ---------------- aplicar o que vem da casa ---------------- */
async function localBookIdFor(
  sharedBookId: string | null,
  bookName: string,
  docObj?: AnyDoc
): Promise<string> {
  const books = notebooks();
  if (sharedBookId) {
    for (const id of Object.keys(store.books)) {
      if (store.books[id].sharedBookId === sharedBookId && books.some((b) => b.id === id)) {
        return id;
      }
    }
    const byName = books.find((b) => norm(b.name) === norm(bookName) && !store.books[b.id]);
    if (byName) {
      store.books[byName.id] = { sharedBookId, baseRev: 0 };
      saveStore();
      return byName.id;
    }
    const book: Notebook = {
      id: newId('nb'),
      name: String(bookName || 'Sem nome').slice(0, 100),
      color: docObj?.color && /^#[0-9a-fA-F]{6}$/.test(docObj.color) ? docObj.color : '#16a34a',
      icon: '',
      isPinned: false,
      parentId: null,
      createdAt: nowIso(),
      updatedAt: docObj?.editedAt || nowIso(),
    };
    state.applying = true;
    try {
      await X!.upsertNotebook(book);
    } finally {
      state.applying = false;
    }
    store.books[book.id] = { sharedBookId, baseRev: 0 };
    saveStore();
    return book.id;
  }
  const byName = books.find((b) => norm(b.name) === norm(bookName));
  return byName ? byName.id : books[0]?.id || 'geral';
}

// Nota que não cabe no NotaViva fica segurada fora, sem cortar nada.
function heldReason(docObj: AnyDoc): boolean {
  return (
    String(docObj.contentHtml || '').length > LIMITE_NOTAVIVA ||
    String(docObj.title || '').length > LIMITE_TITULO
  );
}

async function applyRemoteNote(docObj: AnyDoc, localId: string) {
  const sharedId = docObj.sharedId || docObj.id;
  const entry = store.map[sharedId] || ({} as MapEntry);
  const existing = noteById(localId);
  const originOther = docObj.reminderOriginApp && docObj.reminderOriginApp !== PONTE_APP;
  const bookId = await localBookIdFor(docObj.bookId || null, docObj.bookName || 'Geral', docObj);

  // Anexos: os nossos voltam de verdade (imagem do Drive); os de
  // outro caderno ficam como aviso no texto. Imagem embutida/link
  // viram imagem/link de verdade.
  const metas: AnyDoc[] = Array.isArray(docObj.attachments) ? docObj.attachments : [];
  const driveImgs = Array.isArray(entry.driveImgs) ? entry.driveImgs : [];
  const div = document.createElement('div');
  div.innerHTML = docObj.contentHtml || '';
  div.querySelectorAll('[data-ponte-anexo]').forEach((el, i) => {
    const meta = metas[i];
    if (driveImgs.length) {
      const img =
        driveImgs.find((d) => slug(d.alt) === slug(meta ? meta.nome : '')) || driveImgs[0];
      if (img) {
        const im = document.createElement('img');
        im.setAttribute('data-drive', img.id);
        im.setAttribute('alt', img.alt || '');
        el.replaceWith(im);
        return;
      }
    }
    if (meta?.fonte === 'inline' && typeof meta.dados === 'string' && meta.dados.startsWith('data:image/')) {
      const im = document.createElement('img');
      im.setAttribute('src', meta.dados);
      im.setAttribute('alt', meta.nome || '');
      el.replaceWith(im);
    } else if (meta?.fonte === 'url' && typeof meta.url === 'string' && /^https:\/\//i.test(meta.url)) {
      const p = document.createElement('p');
      const a = document.createElement('a');
      a.setAttribute('href', meta.url);
      a.textContent = '📎 ' + (meta.nome || 'Mídia vinculada');
      p.appendChild(a);
      el.replaceWith(p);
    }
    // senão, o aviso fica visível no texto
  });
  const html = sanitizeHtml(div.innerHTML);
  const appliedTags = (Array.isArray(docObj.tags) ? docObj.tags : [])
    .map((t: unknown) => String(t).trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 20);
  const note: Note = {
    id: String(localId),
    notebookId: bookId,
    title: String(docObj.title || '').slice(0, LIMITE_TITULO),
    contentHtml: html,
    contentText: htmlToPlainText(html),
    tags: appliedTags,
    isFavorite: !!docObj.favorite,
    isPinned: !!docObj.pinned,
    isArchived: !!docObj.archived,
    isLocked: existing ? !!existing.isLocked : false,
    isTrashed: !!docObj.trashed,
    hasChecklist: html.includes('type="checkbox"') || html.includes("type='checkbox'"),
    orderIndex:
      typeof docObj.order === 'number'
        ? docObj.order
        : typeof existing?.orderIndex === 'number'
          ? existing.orderIndex
          : Date.now(),
    dueDate: docObj.dueDate ? String(docObj.dueDate).slice(0, 10) : null,
    reminderAt: originOther || !docObj.reminderAt ? null : docObj.reminderAt,
    recurrence: existing?.recurrence ?? null,
    priority: docObj.priority ? PRIORITY_FROM_COMMON[docObj.priority] || null : null,
    wordGoal: existing?.wordGoal ?? null,
    bgColor: existing?.bgColor ?? null,
    createdAt: docObj.createdAt || existing?.createdAt || nowIso(),
    updatedAt: docObj.editedAt || nowIso(),
  };
  // Registra o mapa ANTES de gravar: se uma sincronização rodar no
  // meio, ela reconhece a nota como vinda da casa e não a reenvia
  // como nota nova (era o que duplicava em cascata).
  store.map[sharedId] = {
    localId: String(localId),
    baseRev: docObj.rev,
    baseHash: docObj.contentHash,
    localHash: docObj.contentHash,
    preserved: {
      reminderAt: docObj.reminderAt || null,
      reminderOriginApp: docObj.reminderOriginApp || null,
      attachments: metas,
      status: docObj.status || null,
      dueDate: docObj.dueDate || null,
      tags: Array.isArray(docObj.tags) ? docObj.tags : [],
      trashedAt: docObj.trashedAt || null,
    },
    appliedReminderAt: originOther ? null : docObj.reminderAt || null,
    appliedDueDate: note.dueDate,
    appliedTags,
    driveImgs,
  };
  saveStore();
  state.applying = true;
  try {
    await X!.upsertNote(note);
  } catch (e) {
    delete store.map[sharedId];
    saveStore();
    throw e;
  } finally {
    state.applying = false;
  }
  state.inventoryNotes = [
    ...state.inventoryNotes.filter((n) => n.id !== note.id),
    note,
  ];
  store.map[sharedId] = {
    localId: String(localId),
    baseRev: docObj.rev,
    baseHash: docObj.contentHash,
    localHash: null,
    preserved: {
      reminderAt: docObj.reminderAt || null,
      reminderOriginApp: docObj.reminderOriginApp || null,
      attachments: metas,
      status: docObj.status || null,
      dueDate: docObj.dueDate || null,
      tags: Array.isArray(docObj.tags) ? docObj.tags : [],
      trashedAt: docObj.trashedAt || null,
    },
    appliedReminderAt: originOther ? null : docObj.reminderAt || null,
    appliedDueDate: note.dueDate,
    appliedTags,
    driveImgs,
  };
  store.heldIds = store.heldIds.filter((id) => id !== sharedId);
  // Hash do que ficou AQUI (após a limpeza de HTML): se nada mudar
  // localmente, o envio reconhece e não ecoa de volta.
  if (!noteSkipReason(note)) {
    try {
      const built = await buildDraft(note);
      store.map[sharedId].localHash = built.draft.contentHash;
      if (built.driveImgs.length) store.map[sharedId].driveImgs = built.driveImgs;
    } catch {
      /* hash local é só otimização anti-eco */
    }
  }
  saveStore();
}

async function removeLocalNote(sharedId: string) {
  const entry = store.map[sharedId];
  const localId = entry ? String(entry.localId) : null;
  if (localId && noteById(localId)) {
    state.applying = true;
    try {
      await X!.removeNote(localId);
    } finally {
      state.applying = false;
    }
  }
  if (localId) state.inventoryNotes = state.inventoryNotes.filter((n) => n.id !== localId);
  delete store.map[sharedId];
  store.pendingDeletes = store.pendingDeletes.filter((id) => id !== sharedId);
  store.heldIds = store.heldIds.filter((id) => id !== sharedId);
  saveStore();
}

async function onRemoteNotesInner(docs: AnyDoc[]) {
  if (!store.enabled || !unlocked()) return;
  let changed = false;
  let heldNow = 0;
  for (const docObj of docs) {
    const sharedId = docObj.sharedId || docObj.id;
    if (store.pendingDeletes.includes(sharedId)) continue;
    if (heldReason(docObj)) {
      // Grande demais para o NotaViva: fica segurada fora, inteira
      // na casa e nos outros cadernos. Se encolher, entra depois.
      if (!store.heldIds.includes(sharedId)) store.heldIds.push(sharedId);
      heldNow++;
      continue;
    }
    store.heldIds = store.heldIds.filter((id) => id !== sharedId);
    const entry = store.map[sharedId];
    const originId = docObj.origins?.notaviva ? String(docObj.origins.notaviva) : null;
    let localId: string | null = entry
      ? String(entry.localId)
      : originId && noteById(originId)
        ? originId
        : null;
    if (!localId) {
      // Nota idêntica já existe aqui: adota em vez de duplicar.
      let adopted: Note | null = null;
      for (const cand of notes()) {
        if (cand.title !== docObj.title || noteSkipReason(cand)) continue;
        if (Object.values(store.map).some((e) => String(e.localId) === String(cand.id))) continue;
        const builtCand = await buildDraft(cand);
        if (builtCand.draft.contentHash === docObj.contentHash) {
          adopted = cand;
          break;
        }
      }
      if (adopted) {
        store.map[sharedId] = {
          localId: String(adopted.id),
          baseRev: docObj.rev,
          baseHash: docObj.contentHash,
          localHash: docObj.contentHash,
          preserved: {
            reminderAt: docObj.reminderAt || null,
            reminderOriginApp: docObj.reminderOriginApp || null,
            attachments: Array.isArray(docObj.attachments) ? docObj.attachments : [],
            status: docObj.status || null,
            dueDate: docObj.dueDate || null,
            tags: Array.isArray(docObj.tags) ? docObj.tags : [],
            trashedAt: docObj.trashedAt || null,
          },
          appliedReminderAt: adopted.reminderAt || null,
          appliedDueDate: adopted.dueDate || null,
          appliedTags: adopted.tags || [],
          driveImgs: [],
        };
        saveStore();
        try {
          await backend().transact(async (tx: TxApi) => {
            const existing = await tx.getNote(sharedId);
            if (existing && !existing.origins?.notaviva) {
              tx.setNote({
                ...existing,
                origins: { ...(existing.origins || {}), notaviva: String(adopted!.id) },
              });
            }
          });
        } catch (e) {
          console.error('Ponte: registrar origem da nota adotada falhou:', e);
        }
        continue;
      }
      localId = originId && !noteById(originId) ? originId : newId('note');
      await applyRemoteNote(docObj, localId);
      changed = true;
      continue;
    }
    const local = noteById(localId);
    if (!local) continue;
    if (entry && entry.baseRev === docObj.rev && entry.baseHash === docObj.contentHash) continue;
    if (noteSkipReason(local)) continue; // senha manda: o envio resolve com lápide
    const built = await buildDraft(local);
    if (built.draft.contentHash === docObj.contentHash) {
      store.map[sharedId] = {
        ...(entry || ({} as MapEntry)),
        localId,
        baseRev: docObj.rev,
        baseHash: docObj.contentHash,
        localHash: built.draft.contentHash,
      };
      saveStore();
      continue;
    }
    // Mudou aqui desde a última sincronização E mudou na casa: não
    // sobrescreve — o envio resolve e preserva cópia de conflito.
    if (
      entry &&
      built.draft.contentHash !== entry.baseHash &&
      built.draft.contentHash !== entry.localHash &&
      docObj.rev !== entry.baseRev
    ) {
      scheduleSync('conflito');
      continue;
    }
    if (X!.selectedNoteId() === localId && X!.isEditing()) {
      state.pullPending = true;
      scheduleSync('editor-aberto');
      continue;
    }
    await applyRemoteNote(docObj, localId);
    changed = true;
  }
  store.warnings.grandeRecebida = store.heldIds.length;
  saveStore();
  if (heldNow && !state.warnedHeld) {
    state.warnedHeld = true;
    toast(
      `🌉 ${heldNow} nota(s) grande(s) demais para o NotaViva ficou(aram) segurada(s) fora daqui, inteira(s) nos outros cadernos — nada foi cortado.`
    );
  }
  if (!heldNow) state.warnedHeld = false;
  if (changed) notifyPanel();
}

async function onRemoteBooksInner(docs: AnyDoc[]) {
  if (!store.enabled || !unlocked()) return;
  let changed = false;
  for (const docObj of docs) {
    const sharedBookId = docObj.sharedBookId || docObj.id;
    let localId: string | null = null;
    for (const id of Object.keys(store.books)) {
      if (store.books[id].sharedBookId === sharedBookId) localId = id;
    }
    if (docObj.deleted) {
      const book = localId ? notebooks().find((b) => b.id === localId) : null;
      if (book && notebooks().length > 1) {
        const fallback = notebooks().find((b) => b.id !== localId);
        if (fallback) {
          state.applying = true;
          try {
            await X!.removeNotebook(localId!, fallback.id);
          } finally {
            state.applying = false;
          }
          changed = true;
        }
      }
      if (localId) delete store.books[localId];
      saveStore();
      continue;
    }
    if (!localId) {
      const byName = notebooks().find(
        (b) => norm(b.name) === norm(docObj.name) && !store.books[b.id]
      );
      if (byName) {
        localId = byName.id;
      } else {
        const book: Notebook = {
          id: newId('nb'),
          name: String(docObj.name || 'Sem nome').slice(0, 100),
          color:
            docObj.color && /^#[0-9a-fA-F]{6}$/.test(docObj.color) ? docObj.color : '#16a34a',
          icon: '',
          isPinned: false,
          parentId: null,
          createdAt: nowIso(),
          updatedAt: docObj.editedAt || nowIso(),
        };
        state.applying = true;
        try {
          await X!.upsertNotebook(book);
        } finally {
          state.applying = false;
        }
        localId = book.id;
        changed = true;
      }
    } else {
      const book = notebooks().find((b) => b.id === localId);
      const localNewer = book && String(book.updatedAt || '') > String(docObj.editedAt || '');
      if (
        book &&
        !localNewer &&
        (book.name !== docObj.name || (docObj.color && book.color !== docObj.color))
      ) {
        state.applying = true;
        try {
          await X!.upsertNotebook({
            ...book,
            name: String(docObj.name || book.name).slice(0, 100),
            color:
              docObj.color && /^#[0-9a-fA-F]{6}$/.test(docObj.color) ? docObj.color : book.color,
            updatedAt: docObj.editedAt || nowIso(),
          });
        } finally {
          state.applying = false;
        }
        changed = true;
      }
    }
    store.books[localId] = { sharedBookId, baseRev: docObj.rev };
    saveStore();
  }
  if (changed) notifyPanel();
}

async function onRemoteTombstonesInner(docs: AnyDoc[]) {
  if (!store.enabled || !unlocked()) return;
  let changed = false;
  for (const docObj of docs) {
    const sharedId = docObj.sharedId || docObj.id;
    const entry = store.map[sharedId];
    if (!entry) continue;
    const local = noteById(String(entry.localId));
    if (!local) {
      delete store.map[sharedId];
      saveStore();
      continue;
    }
    if (!noteSkipReason(local)) {
      const built = await buildDraft(local);
      if (
        built.draft.contentHash !== entry.baseHash &&
        built.draft.contentHash !== entry.localHash &&
        built.draft.contentHash !== docObj.lastHash
      ) {
        // Editou aqui sem saber da exclusão: o envio preserva o texto
        // como cópia de conflito e só então a nota sai daqui.
        scheduleSync('lapide');
        continue;
      }
    }
    await removeLocalNote(sharedId);
    changed = true;
    toast('🌉 Uma nota excluída em outro caderno também saiu daqui.');
  }
  if (changed) notifyPanel();
}

// Aplicar o que vem da casa é serializado: ouvinte e leitura
// completa ao mesmo tempo geravam dois ids locais para a mesma
// nota e duplicavam na casa.
let remoteQueue: Promise<void> = Promise.resolve();
function queueRemote(fn: () => Promise<void>): Promise<void> {
  remoteQueue = remoteQueue.then(fn, fn);
  return remoteQueue;
}
const onRemoteNotes = (docs: AnyDoc[]) => queueRemote(() => onRemoteNotesInner(docs));
const onRemoteBooks = (docs: AnyDoc[]) => queueRemote(() => onRemoteBooksInner(docs));
const onRemoteTombstones = (docs: AnyDoc[]) =>
  queueRemote(() => onRemoteTombstonesInner(docs));

/* ---------------- enviar o que mudou aqui ---------------- */
const canSync = () => store.enabled && !!state.user && unlocked() && state.configEnabled;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSync(reason: string) {
  if (!store.enabled) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncNow(reason).catch(() => {});
  }, 1200);
}

async function pushBooks(counts: AnyDoc) {
  const be = backend();
  const books = notebooks();
  for (const book of books) {
    const sharedBookId = await sharedBookIdFor(book);
    const entry = store.books[book.id];
    const docObj = {
      sharedBookId,
      name: String(book.name || 'Sem nome').slice(0, 120),
      color: book.color || null,
      order: books.indexOf(book),
      rev: 1,
      deleted: false,
      editedAt: book.updatedAt || book.createdAt || nowIso(),
      updatedByApp: PONTE_APP,
    };
    const result = await be.transact((tx: TxApi) => txPutBook(tx, docObj, entry ? entry.baseRev : 0));
    store.books[book.id] = { sharedBookId: result.main.sharedBookId, baseRev: result.main.rev };
    if (result.status === 'criado' || result.status === 'atualizado') counts.cadernos++;
    if (result.status === 'conflito' && result.main.name !== book.name) {
      state.applying = true;
      try {
        await X!.upsertNotebook({
          ...book,
          name: String(result.main.name).slice(0, 100),
          updatedAt: result.main.editedAt || nowIso(),
        });
      } finally {
        state.applying = false;
      }
    }
  }
  // Caderno que sumiu daqui: marca excluído na casa (nota nenhuma some).
  for (const localId of Object.keys(store.books)) {
    if (notebooks().some((b) => b.id === localId)) continue;
    const entry = store.books[localId];
    const docObj = {
      sharedBookId: entry.sharedBookId,
      name: 'Caderno excluído',
      color: null,
      order: null,
      rev: 1,
      deleted: true,
      editedAt: nowIso(),
      updatedByApp: PONTE_APP,
    };
    await be.transact((tx: TxApi) => txPutBook(tx, docObj, entry.baseRev));
    delete store.books[localId];
    counts.cadernos++;
  }
  saveStore();
}

async function pushNote(note: Note, counts: AnyDoc, forceDeletes: boolean) {
  const be = backend();
  const entry = entryForNote(note);
  const skip = noteSkipReason(note);
  if (skip) {
    counts[skip]++;
    if (entry && skip === 'protegida') {
      // Ganhou senha depois de viajar: a cópia aberta sai da casa.
      await be.transact((tx: TxApi) =>
        txDeleteNote(tx, entry.sharedId, {
          baseRev: entry.baseRev,
          lastHash: entry.baseHash,
          reason: 'protegida',
          semCopia: true,
        })
      );
      delete store.map[entry.sharedId];
      saveStore();
      counts.saiuPorProtecao++;
    }
    return;
  }
  if (!entry && isEmptyNote(note)) return; // nota vazia recém-criada não viaja
  const built = await buildDraft(note);
  const draft = built.draft;
  if (draft.attachments.length) counts.anexos += draft.attachments.length;
  if (entry && (entry.baseHash === draft.contentHash || entry.localHash === draft.contentHash)) {
    counts.iguais++;
    return;
  }
  if (!entry) {
    // Migração: nota idêntica já trazida por outro caderno não duplica.
    const iguais = await be.findByHash(draft.contentHash);
    const adotavel = iguais.find(
      (d: AnyDoc) =>
        d.title === draft.title &&
        !(d.origins?.notaviva && String(d.origins.notaviva) !== String(note.id)) &&
        !store.map[d.sharedId || d.id]
    );
    if (adotavel) {
      const sharedId = adotavel.sharedId || adotavel.id;
      const main = await be.transact(async (tx: TxApi) => {
        const existing = await tx.getNote(sharedId);
        if (!existing) return null;
        const origins = { ...(existing.origins || {}), notaviva: String(note.id) };
        tx.setNote({ ...existing, origins });
        return { ...existing, origins };
      });
      if (main) {
        store.map[sharedId] = {
          localId: String(note.id),
          baseRev: main.rev,
          baseHash: draft.contentHash,
          localHash: draft.contentHash,
          preserved: {
            reminderAt: main.reminderAt || null,
            reminderOriginApp: main.reminderOriginApp || null,
            attachments: Array.isArray(main.attachments) ? main.attachments : [],
            status: main.status || null,
            dueDate: main.dueDate || null,
            tags: Array.isArray(main.tags) ? main.tags : [],
            trashedAt: main.trashedAt || null,
          },
          appliedReminderAt: note.reminderAt || null,
          appliedDueDate: note.dueDate || null,
          appliedTags: note.tags || [],
          driveImgs: built.driveImgs,
        };
        saveStore();
        counts.adotadas++;
        return;
      }
    }
  }
  // Se a nota foi adotada da casa enquanto o envio preparava, não
  // cria uma segunda cópia com id próprio.
  const entryNow = entryForNote(note);
  if (entryNow && entryNow.sharedId !== draft.sharedId) {
    counts.adotadas++;
    return;
  }
  const result = await be.transact((tx: TxApi) => txPutNote(tx, draft, entry ? entry.baseRev : 0));
  if (result.status === 'bloqueada-por-lapide' || result.status === 'bloqueada-por-lapide-com-copia') {
    await removeLocalNote(draft.sharedId);
    counts.excluidas++;
    if (result.copy) counts.conflitos++;
    return;
  }
  const main = result.main;
  if (result.status === 'conflito') {
    counts.conflitos++;
    if (result.winner !== PONTE_APP) {
      // A edição do outro caderno venceu: aplica aqui (a nossa está
      // na cópia), se couber no NotaViva.
      if (heldReason(main)) {
        if (!store.heldIds.includes(main.sharedId)) store.heldIds.push(main.sharedId);
        saveStore();
        return;
      }
      store.map[main.sharedId] = {
        ...(store.map[main.sharedId] || ({} as MapEntry)),
        localId: String(note.id),
        driveImgs: built.driveImgs,
      };
      await applyRemoteNote(main, note.id);
      return;
    }
  }
  store.map[main.sharedId] = {
    localId: String(note.id),
    baseRev: main.rev,
    baseHash: main.contentHash,
    localHash: draft.contentHash,
    preserved: {
      reminderAt: main.reminderAt || null,
      reminderOriginApp: main.reminderOriginApp || null,
      attachments: Array.isArray(main.attachments) ? main.attachments : [],
      status: main.status || null,
      dueDate: main.dueDate || null,
      tags: Array.isArray(main.tags) ? main.tags : [],
      trashedAt: main.trashedAt || null,
    },
    appliedReminderAt: note.reminderAt || null,
    appliedDueDate: note.dueDate || null,
    appliedTags: note.tags || [],
    driveImgs: built.driveImgs,
  };
  saveStore();
  if (result.status === 'criada') counts.criadas++;
  else if (result.status === 'atualizada' || result.status === 'conflito') counts.atualizadas++;
  else counts.iguais++;
}

async function pushMissingDeletes(counts: AnyDoc, forceDeletes: boolean) {
  const be = backend();
  const missing = Object.keys(store.map).filter(
    (sharedId) => !noteById(String(store.map[sharedId].localId))
  );
  for (const sharedId of missing) {
    if (store.pendingDeletes.includes(sharedId) && !forceDeletes) continue;
    const entry = store.map[sharedId];
    const result = await be.transact((tx: TxApi) =>
      txDeleteNote(tx, sharedId, { baseRev: entry.baseRev, lastHash: entry.baseHash })
    );
    if (result.copy) counts.conflitos++;
    delete store.map[sharedId];
    counts.excluidas++;
  }
  if (forceDeletes) store.pendingDeletes = [];
  saveStore();
}

// Guarda: sumiço em massa pode ser falha de leitura, não exclusão.
function guardMassDelete(forceDeletes: boolean): number {
  const deletable = Object.keys(store.map).filter(
    (sharedId) => !noteById(String(store.map[sharedId].localId))
  );
  const mapped = Object.keys(store.map).length;
  if (!forceDeletes && deletable.length > Math.max(5, Math.ceil(mapped / 2))) {
    store.pendingDeletes = deletable;
    saveStore();
    if (!state.warnedMassDelete) {
      state.warnedMassDelete = true;
      toast(
        `⚠️ Muitas notas sumiram de uma vez aqui (${deletable.length}). Por segurança, a ponte NÃO excluiu nada nos outros cadernos. Confira no painel da ponte.`
      );
    }
    return deletable.length;
  }
  state.warnedMassDelete = false;
  if (!deletable.length) {
    store.pendingDeletes = [];
    saveStore();
  }
  return 0;
}

async function syncNow(reason: string, forceDeletes = false): Promise<AnyDoc | null> {
  if (!canSync()) return null;
  if (state.syncing || state.applying) {
    state.syncQueued = true;
    scheduleSync('fila-aplicando');
    return null;
  }
  state.syncing = true;
  const counts: AnyDoc = {
    criadas: 0,
    atualizadas: 0,
    adotadas: 0,
    iguais: 0,
    excluidas: 0,
    conflitos: 0,
    protegida: 0,
    grande: 0,
    anexos: 0,
    cadernos: 0,
    saiuPorProtecao: 0,
    pendentesExclusao: 0,
    erros: 0,
  };
  try {
    await refreshInventory();
    counts.pendentesExclusao = guardMassDelete(!!forceDeletes);
    await pushBooks(counts);
    for (const note of [...notes()]) {
      try {
        await pushNote(note, counts, !!forceDeletes);
      } catch (e) {
        counts.erros++;
        console.error('Ponte: erro ao enviar nota:', e);
        store.lastError = errorText(e);
      }
    }
    await pushMissingDeletes(counts, !!forceDeletes);
    store.lastSyncAt = nowIso();
    if (!counts.erros) store.lastError = '';
    store.warnings = {
      protegida: counts.protegida,
      grande: counts.grande,
      anexos: counts.anexos,
      grandeRecebida: store.heldIds.length,
    };
    saveStore();
    state.lastCounts = counts;
    if (counts.conflitos) {
      toast(
        '🌉 Edição ao mesmo tempo em dois cadernos: a mais recente ficou na nota e a outra virou cópia com etiqueta #conflito. Nenhum texto se perdeu.'
      );
    }
    if (counts.saiuPorProtecao) {
      toast('🔐 Nota que ganhou senha saiu da ponte: a cópia aberta foi retirada da casa comum.');
    }
    if (counts.erros) toast('⚠️ ' + store.lastError);
    notifyPanel();
    return counts;
  } catch (e) {
    console.error('Ponte: sincronização falhou:', e);
    store.lastError = errorText(e);
    saveStore();
    toast('⚠️ ' + store.lastError);
    notifyPanel();
    return counts;
  } finally {
    state.syncing = false;
    if (state.syncQueued) {
      state.syncQueued = false;
      scheduleSync('fila');
    }
  }
}

/* ---------------- ouvintes da casa ---------------- */
function startListeners() {
  if (state.listening || !state.user) return;
  const be = backend();
  const onErr = (e: any) => {
    console.error('Ponte: erro ao ouvir a casa comum:', e);
    store.lastError = errorText(e);
    saveStore();
    notifyPanel();
  };
  state.unsubscribers = [
    be.listen('books', (docs: AnyDoc[]) => onRemoteBooks(docs).catch(onErr), onErr),
    be.listen('notes', (docs: AnyDoc[]) => onRemoteNotes(docs).catch(onErr), onErr),
    be.listen('tombstones', (docs: AnyDoc[]) => onRemoteTombstones(docs).catch(onErr), onErr),
    be.listen(
      'config',
      (cfg: AnyDoc | null) => {
        const enabled = !cfg || cfg.enabled !== false;
        if (enabled !== state.configEnabled) {
          state.configEnabled = enabled;
          toast(
            enabled
              ? '🌉 Ponte retomada em todos os cadernos.'
              : '🌉 Ponte pausada em todos os cadernos (interruptor geral). Nada foi apagado.'
          );
          notifyPanel();
          if (enabled) scheduleSync('retomada');
        }
      },
      onErr
    ),
  ];
  state.listening = true;
}

function stopListeners() {
  state.unsubscribers.forEach((u) => {
    try {
      u();
    } catch {
      /* já parado */
    }
  });
  state.unsubscribers = [];
  state.listening = false;
}

async function pullAll() {
  if (!store.enabled || !state.user || !unlocked()) return;
  const be = backend();
  if (!be.getAll) return;
  state.pullPending = false;
  await onRemoteBooks(await be.getAll('books'));
  await onRemoteNotes(await be.getAll('notes'));
  await onRemoteTombstones(await be.getAll('tombstones'));
}

function maybeStart() {
  if (!store.enabled || !unlocked()) return;
  startAuthWatch();
  if (state.user) {
    startListeners();
    scheduleSync('abertura');
  }
}

/* ---------------- ensaio sem gravar (dry-run) ---------------- */
async function dryRun() {
  await refreshInventory();
  const all = notes();
  const report: AnyDoc = {
    total: all.length,
    viajam: 0,
    protegida: 0,
    grande: 0,
    cadernos: notebooks().length,
    anexos: 0,
    titulosRepetidos: 0,
  };
  const titles: Record<string, number> = {};
  all.forEach((n) => {
    const skip = noteSkipReason(n);
    if (skip) report[skip]++;
    else if (!isEmptyNote(n) || entryForNote(n)) report.viajam++;
    if (/data-drive(-id)?=/.test(n.contentHtml || '')) report.anexos++;
    const t = String(n.title || '').trim().toLowerCase();
    if (t) titles[t] = (titles[t] || 0) + 1;
  });
  report.titulosRepetidos = Object.values(titles).filter((c) => c > 1).length;
  store.dryRun = report;
  store.dryRunAt = nowIso();
  saveStore();
  notifyPanel();
  return report;
}

/* ---------------- ligar / desligar ---------------- */
async function enable(skipConfirm = false) {
  if (!unlocked()) {
    toast('Desbloqueie o NotaViva com o PIN primeiro.');
    return;
  }
  if (!state.user) {
    toast('Conecte a ponte com o seu Google primeiro (botão no painel).');
    return;
  }
  const own = X?.ownEmail ? X.ownEmail() : null;
  if (own && !isOwnerEmail(own)) {
    toast('⚠️ O NotaViva está conectado com outra conta. A ponte só liga com a sua conta Google nos dois lados, para não misturar notas.');
    return;
  }
  if (!store.backupAt) {
    toast('Faça o backup primeiro (botão no painel). Sem backup conferido, a ponte não migra.');
    return;
  }
  if (!store.dryRunAt) {
    toast('Faça o ensaio sem gravar primeiro, para ver o que vai viajar.');
    return;
  }
  if (!skipConfirm) {
    const ok = window.confirm(
      'Ligar a ponte neste aparelho?\n\n' +
        'As notas sem senha do NotaViva vão para a casa comum e passam a conversar com os outros cadernos. ' +
        'Nada é apagado aqui. Nota com senha fica fora. Desligar depois é um toque e não apaga nada.'
    );
    if (!ok) return;
  }
  store.enabled = true;
  if (!store.migratedAt) store.migratedAt = nowIso();
  saveStore();
  startListeners();
  notifyPanel();
  // Primeiro recebe/adota o que já está na casa, depois envia:
  // nota idêntica não duplica na migração.
  await pullAll().catch(() => {});
  const counts = await syncNow('migracao');
  await pullAll().catch(() => {});
  if (counts) {
    toast(
      `🌉 Ponte ligada: ${counts.criadas + counts.atualizadas} nota(s) enviada(s), ` +
        `${counts.adotadas} já estava(m) na casa, ${counts.protegida} com senha ficou(aram) fora.`
    );
  }
  notifyPanel();
}

function disable() {
  store.enabled = false;
  saveStore();
  stopListeners();
  toast('Ponte desligada neste aparelho. Nada foi apagado; religar alcança o que mudou no meio-tempo.');
  notifyPanel();
}

/* ---------------- painel (estado para o React) ---------------- */
function statusText(): string {
  if (!store.enabled) return 'Desligada neste aparelho — o NotaViva está como sempre foi.';
  if (!state.user) return 'Ligada, mas sem conectar com o Google neste aparelho.';
  if (!state.configEnabled) return 'Pausada pelo interruptor geral (vale para todos os cadernos).';
  const parts = [`Ligada e conectada (${state.user.email}).`];
  if (store.lastSyncAt) parts.push(`Última sincronização: ${fmtDateTime(store.lastSyncAt)}.`);
  const w = store.warnings || ({} as PonteStore['warnings']);
  if (w.protegida) parts.push(`${w.protegida} nota(s) com senha fora da ponte.`);
  if (w.grande) parts.push(`${w.grande} nota(s) grande(s) demais fora da ponte.`);
  if (store.heldIds.length)
    parts.push(
      `${store.heldIds.length} nota(s) grande(s) demais para o NotaViva segurada(s) fora daqui, inteira(s) nos outros cadernos.`
    );
  if (store.pendingDeletes.length)
    parts.push(`${store.pendingDeletes.length} exclusão(ões) aguardando a sua confirmação.`);
  if (store.lastError) parts.push(`Último aviso: ${store.lastError}`);
  return parts.join(' ');
}

export interface PonteSnapshot {
  enabled: boolean;
  userEmail: string | null;
  configEnabled: boolean;
  backupAt: string | null;
  dryRunAt: string | null;
  dryRun: AnyDoc | null;
  pendingDeletes: number;
  status: string;
}

function snapshot(): PonteSnapshot {
  return {
    enabled: store.enabled,
    userEmail: state.user ? state.user.email : null,
    configEnabled: state.configEnabled,
    backupAt: store.backupAt,
    dryRunAt: store.dryRunAt,
    dryRun: store.dryRun,
    pendingDeletes: store.pendingDeletes.length,
    status: statusText(),
  };
}

export const Ponte = {
  init(ctx: PonteContext) {
    X = ctx;
    (window as AnyDoc).NotaVivaPonte = Ponte; // superfície pequena para teste e diagnóstico
    startAuthWatch();
    maybeStart();
    setInterval(() => {
      if (store.enabled && state.user && unlocked() && !state.applying) {
        if (state.pullPending) pullAll().catch(() => {});
        scheduleSync('rotina');
      }
    }, 20000);
  },
  notifyLockChange() {
    if (!unlocked()) stopListeners();
    else maybeStart();
  },
  notifyVaultChanged() {
    if (store.enabled && !state.applying) scheduleSync('edicao');
  },
  subscribe(fn: () => void) {
    panelListeners.add(fn);
    return () => {
      panelListeners.delete(fn);
    };
  },
  snapshot,
  fmtDateTime,
  connect,
  disconnect,
  dryRun,
  enable,
  disable,
  async syncNowManual() {
    await pullAll().catch(() => {});
    const counts = await syncNow('manual');
    if (counts) toast('🌉 Ponte sincronizada.');
    notifyPanel();
  },
  async confirmPendingDeletes(skipConfirm = false) {
    const ok = skipConfirm
      ? true
      : window.confirm(
          'Confirmar que essas notas foram excluídas de verdade aqui? Elas sairão também dos outros cadernos.'
        );
    if (ok) await syncNow('exclusoes-confirmadas', true);
    notifyPanel();
  },
  async toggleGeneralPause() {
    try {
      await backend().setConfig(!state.configEnabled);
      toast(
        state.configEnabled
          ? 'Ponte pausada em todos os cadernos.'
          : 'Ponte retomada em todos os cadernos.'
      );
    } catch (e) {
      toast('⚠️ ' + errorText(e));
    }
    notifyPanel();
  },
  async backupVault(): Promise<VaultData> {
    await refreshInventory();
    return {
      notebooks: notebooks(),
      notes: notes(),
      lastSyncedAt: nowIso(),
    };
  },
  markBackupDone() {
    store.backupAt = nowIso();
    saveStore();
    notifyPanel();
  },
  // superfícies de teste/diagnóstico
  syncNow: () => syncNow('teste'),
  pullAll,
  store: () => JSON.parse(JSON.stringify(store)),
  _tx: { putNote: txPutNote, deleteNote: txDeleteNote, putBook: txPutBook },
  _hash: contentHash,
};
