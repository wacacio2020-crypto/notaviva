import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { Note, NoteBgColor, NoteCoverColor, Notebook, NotePriority, NoteRecurrence, VaultData } from '../types';
import type { NoteVersionSnapshot } from '../utils/noteExtras';
import { sanitizeHtml } from '../utils/noteHelpers';
import { getAppThemeById } from '../utils/themes';
import {
  type AccentColorId,
  type AppThemeMode,
  type AutoLockMinutes,
  DEFAULT_PREFS,
  type EditorFontFamily,
  type EditorLineHeight,
  type ListDensity,
  type ListViewLayout,
  type SyncedUserPreferences,
  type TrashAutoEmptyDays,
} from '../utils/userPrefs';

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return new Date().toISOString();
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `id-${crypto.randomUUID().slice(0, 12)}`;
}

function sanitizeColor(raw: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : '#16a34a';
}

function sanitizeTags(tags: string[]): string[] {
  return Array.from(
    new Set(
      tags
        .filter((t) => typeof t === 'string')
        .map((t) => t.trim().slice(0, 40))
        .filter(Boolean)
    )
  ).slice(0, 20);
}

function sanitizeDueDate(val: unknown): string | null {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : null;
}

function sanitizeReminderAt(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 && trimmed.length <= 40 ? trimmed : null;
}

import type { SnippetItem } from '../utils/editorPowerTools';
import type {
  ChecklistReminderItem,
  CompletedReminderEntry,
  ReminderSettings,
} from '../utils/reminders';
import { DEFAULT_REMINDER_SETTINGS } from '../utils/reminders';
import type { SmartFolder } from '../utils/workspacePowerTools';
import type { CustomUserTemplate } from '../utils/userPrefs';

function sanitizeRecurrence(val: unknown): NoteRecurrence | null {
  return val === 'daily' ||
    val === 'weekdays' ||
    val === 'weekly' ||
    val === 'monthly' ||
    val === 'annual' ||
    val === 'after_completion'
    ? val
    : null;
}

function sanitizePriority(val: unknown): NotePriority | null {
  return val === 'high' || val === 'medium' || val === 'low' ? val : null;
}

function sanitizeWordGoal(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= 1000000
    ? Math.round(val)
    : null;
}

function sanitizeBgColor(val: unknown): NoteBgColor | null {
  return val === 'cream' ||
    val === 'mint' ||
    val === 'sky' ||
    val === 'lavender' ||
    val === 'peach' ||
    val === 'rose'
    ? val
    : null;
}

function sanitizeNoteIcon(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, 16) : null;
}

function sanitizeCoverColor(val: unknown): NoteCoverColor | null {
  return val === 'emerald' ||
    val === 'sky' ||
    val === 'amber' ||
    val === 'violet' ||
    val === 'rose' ||
    val === 'slate'
    ? val
    : null;
}

function clampSafeHtml(rawHtml: string, maxLen = 250000): string {
  const clean = sanitizeHtml(rawHtml || '<p></p>');
  if (clean.length <= maxLen) return clean;
  let cut = clean.slice(0, maxLen);
  const lastLt = cut.lastIndexOf('<');
  const lastGt = cut.lastIndexOf('>');
  if (lastLt > lastGt) {
    cut = cut.slice(0, lastLt);
  }
  const reCleaned = sanitizeHtml(cut || '<p></p>');
  return reCleaned.length <= maxLen ? reCleaned : reCleaned.slice(0, maxLen);
}

export function subscribeToUserVault(
  uid: string,
  onUpdate: (notebooks: Notebook[], notes: Note[]) => void,
  onError: (err: Error) => void,
  onLimitWarning?: (count: number) => void
): () => void {
  const nbPath = `users/${uid}/notebooks`;
  const notesPath = `users/${uid}/notes`;

  let latestNotebooks: Notebook[] = [];
  let latestNotes: Note[] = [];
  let gotNotebooks = false;
  let gotNotes = false;
  const sanitizedNoteHtmlCache = new Map<string, { raw: string; clean: string }>();

  const emitIfReady = () => {
    if (gotNotebooks && gotNotes) {
      onUpdate(latestNotebooks, latestNotes);
    }
  };

  const nbQuery = query(
    collection(db, nbPath),
    where('ownerId', '==', uid),
    limit(300)
  );
  const notesQuery = query(
    collection(db, notesPath),
    where('ownerId', '==', uid),
    limit(1500)
  );

  const unsubNb = onSnapshot(
    nbQuery,
    (snapshot) => {
      latestNotebooks = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          name: String(data.name || 'Caderno'),
          color: sanitizeColor(String(data.color || '#16a34a')),
          icon: typeof data.icon === 'string' ? data.icon.slice(0, 16) : '',
          isPinned: Boolean(data.isPinned),
          isPrivate: Boolean(data.isPrivate),
          parentId: typeof data.parentId === 'string' && data.parentId && data.parentId !== (data.id || d.id)
            ? data.parentId
            : null,
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      gotNotebooks = true;
      emitIfReady();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, nbPath);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );

  const unsubNotes = onSnapshot(
    notesQuery,
    (snapshot) => {
      const seenDocIds = new Set<string>();
      latestNotes = snapshot.docs.map((d) => {
        const data = d.data();
        const noteId = String(data.id || d.id);
        seenDocIds.add(noteId);
        const rawHtml = String(data.contentHtml || '<p></p>');
        const cached = sanitizedNoteHtmlCache.get(noteId);
        let html: string;
        if (cached && cached.raw === rawHtml) {
          html = cached.clean;
        } else {
          html = sanitizeHtml(rawHtml);
          if (sanitizedNoteHtmlCache.size >= 2000) {
            sanitizedNoteHtmlCache.clear();
          }
          sanitizedNoteHtmlCache.set(noteId, { raw: rawHtml, clean: html });
        }
        return {
          id: noteId,
          notebookId: String(data.notebookId || ''),
          title: String(data.title ?? ''),
          contentHtml: html,
          contentText: String(data.contentText ?? ''),
          tags: Array.isArray(data.tags) ? sanitizeTags(data.tags) : [],
          isFavorite: Boolean(data.isFavorite),
          isPinned: Boolean(data.isPinned),
          isArchived: Boolean(data.isArchived),
          isLocked: Boolean(data.isLocked),
          isTrashed: Boolean(data.isTrashed),
          hasChecklist: Boolean(data.hasChecklist),
          orderIndex: typeof data.orderIndex === 'number' ? data.orderIndex : undefined,
          dueDate: sanitizeDueDate(data.dueDate),
          reminderAt: sanitizeReminderAt(data.reminderAt),
          recurrence: sanitizeRecurrence(data.recurrence),
          priority: sanitizePriority(data.priority),
          wordGoal: sanitizeWordGoal(data.wordGoal),
          bgColor: sanitizeBgColor(data.bgColor),
          icon: sanitizeNoteIcon(data.icon),
          coverColor: sanitizeCoverColor(data.coverColor),
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      for (const cachedId of sanitizedNoteHtmlCache.keys()) {
        if (!seenDocIds.has(cachedId)) {
          sanitizedNoteHtmlCache.delete(cachedId);
        }
      }
      if (snapshot.size >= 1500) {
        onLimitWarning?.(snapshot.size);
      }
      gotNotes = true;
      emitIfReady();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, notesPath);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );

  return () => {
    unsubNb();
    unsubNotes();
  };
}

export async function createFirestoreNotebook(uid: string, nb: Notebook): Promise<void> {
  const safeId = sanitizeId(nb.id);
  const path = `users/${uid}/notebooks/${safeId}`;
  const rawParent = nb.parentId ? sanitizeId(nb.parentId) : null;
  const safeParent = rawParent && rawParent !== safeId ? rawParent : null;
  try {
    await setDoc(doc(db, path), {
      id: safeId,
      ownerId: uid,
      name: (nb.name.trim() || 'Novo Caderno').slice(0, 100),
      color: sanitizeColor(nb.color),
      icon: (nb.icon || '').slice(0, 16),
      isPinned: Boolean(nb.isPinned),
      isPrivate: Boolean(nb.isPrivate),
      parentId: safeParent,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFirestoreNotebook(
  uid: string,
  id: string,
  name: string,
  color: string,
  icon = '',
  isPinned = false,
  parentId: string | null = null,
  isPrivate = false
): Promise<void> {
  const safeId = sanitizeId(id);
  const path = `users/${uid}/notebooks/${safeId}`;
  const rawParent = parentId ? sanitizeId(parentId) : null;
  const safeParent = rawParent && rawParent !== safeId ? rawParent : null;
  try {
    await updateDoc(doc(db, path), {
      name: (name.trim() || 'Caderno').slice(0, 100),
      color: sanitizeColor(color),
      icon: icon.slice(0, 16),
      isPinned: Boolean(isPinned),
      isPrivate: Boolean(isPrivate),
      parentId: safeParent,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFirestoreNotebook(
  uid: string,
  id: string,
  affectedNotes: Note[],
  fallbackNotebookId: string,
  childNotebookIds: string[] = []
): Promise<void> {
  const safeId = sanitizeId(id);
  const safeFallbackId = sanitizeId(fallbackNotebookId);
  const path = `users/${uid}/notebooks/${safeId}`;
  try {
    type BatchOp = (b: ReturnType<typeof writeBatch>) => void;
    const ops: BatchOp[] = [];
    for (const note of affectedNotes) {
      const noteRef = doc(db, `users/${uid}/notes/${sanitizeId(note.id)}`);
      ops.push((b) =>
        b.update(noteRef, {
          notebookId: safeFallbackId,
          updatedAt: serverTimestamp(),
        })
      );
    }
    for (const childId of childNotebookIds) {
      const safeChildId = sanitizeId(childId);
      if (safeChildId !== safeId) {
        ops.push((b) =>
          b.update(doc(db, `users/${uid}/notebooks/${safeChildId}`), {
            parentId: null,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }
    ops.push((b) => b.delete(doc(db, path)));

    for (let i = 0; i < ops.length; i += 250) {
      const batch = writeBatch(db);
      for (const applyOp of ops.slice(i, i + 250)) {
        applyOp(batch);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createFirestoreNote(uid: string, note: Note): Promise<void> {
  const safeId = sanitizeId(note.id);
  const path = `users/${uid}/notes/${safeId}`;
  const cleanHtml = clampSafeHtml(note.contentHtml || '<p></p>', 250000);
  try {
    await setDoc(doc(db, path), {
      id: safeId,
      ownerId: uid,
      notebookId: sanitizeId(note.notebookId),
      title: (note.title || '').slice(0, 300),
      contentHtml: cleanHtml,
      contentText: (note.contentText || '').slice(0, 150000),
      tags: sanitizeTags(note.tags),
      isFavorite: Boolean(note.isFavorite),
      isPinned: Boolean(note.isPinned),
      isArchived: Boolean(note.isArchived),
      isLocked: Boolean(note.isLocked),
      isTrashed: Boolean(note.isTrashed),
      hasChecklist: cleanHtml.includes('type="checkbox"') || cleanHtml.includes("type='checkbox'"),
      orderIndex: typeof note.orderIndex === 'number' ? note.orderIndex : Date.now(),
      dueDate: sanitizeDueDate(note.dueDate),
      reminderAt: sanitizeReminderAt(note.reminderAt),
      recurrence: sanitizeRecurrence(note.recurrence),
      priority: sanitizePriority(note.priority),
      wordGoal: sanitizeWordGoal(note.wordGoal),
      bgColor: sanitizeBgColor(note.bgColor),
      icon: sanitizeNoteIcon(note.icon),
      coverColor: sanitizeCoverColor(note.coverColor),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFirestoreNote(uid: string, note: Note): Promise<void> {
  const safeId = sanitizeId(note.id);
  const path = `users/${uid}/notes/${safeId}`;
  const cleanHtml = clampSafeHtml(note.contentHtml || '<p></p>', 250000);
  try {
    const payload: Record<string, unknown> = {
      notebookId: sanitizeId(note.notebookId),
      title: (note.title || '').slice(0, 300),
      contentHtml: cleanHtml,
      contentText: (note.contentText || '').slice(0, 150000),
      tags: sanitizeTags(note.tags),
      isFavorite: Boolean(note.isFavorite),
      isPinned: Boolean(note.isPinned),
      isArchived: Boolean(note.isArchived),
      isLocked: Boolean(note.isLocked),
      isTrashed: Boolean(note.isTrashed),
      hasChecklist: cleanHtml.includes('type="checkbox"') || cleanHtml.includes("type='checkbox'"),
      dueDate: sanitizeDueDate(note.dueDate),
      reminderAt: sanitizeReminderAt(note.reminderAt),
      recurrence: sanitizeRecurrence(note.recurrence),
      priority: sanitizePriority(note.priority),
      wordGoal: sanitizeWordGoal(note.wordGoal),
      bgColor: sanitizeBgColor(note.bgColor),
      icon: sanitizeNoteIcon(note.icon),
      coverColor: sanitizeCoverColor(note.coverColor),
      updatedAt: serverTimestamp(),
    };
    if (typeof note.orderIndex === 'number') {
      payload.orderIndex = note.orderIndex;
    }
    await updateDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function batchUpdateFirestoreNotes(
  uid: string,
  noteIds: string[],
  patch: Partial<
    Pick<
      Note,
      | 'notebookId'
      | 'isFavorite'
      | 'isPinned'
      | 'isArchived'
      | 'isLocked'
      | 'isTrashed'
      | 'priority'
      | 'dueDate'
      | 'reminderAt'
      | 'recurrence'
    >
  >
): Promise<void> {
  if (noteIds.length === 0) return;
  const notesPath = `users/${uid}/notes`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.notebookId !== undefined) payload.notebookId = sanitizeId(patch.notebookId);
  if (patch.isFavorite !== undefined) payload.isFavorite = Boolean(patch.isFavorite);
  if (patch.isPinned !== undefined) payload.isPinned = Boolean(patch.isPinned);
  if (patch.isArchived !== undefined) payload.isArchived = Boolean(patch.isArchived);
  if (patch.isLocked !== undefined) payload.isLocked = Boolean(patch.isLocked);
  if (patch.isTrashed !== undefined) payload.isTrashed = Boolean(patch.isTrashed);
  if (patch.priority !== undefined) payload.priority = sanitizePriority(patch.priority);
  if (patch.dueDate !== undefined) payload.dueDate = sanitizeDueDate(patch.dueDate);
  if (patch.reminderAt !== undefined) payload.reminderAt = sanitizeReminderAt(patch.reminderAt);
  if (patch.recurrence !== undefined) payload.recurrence = sanitizeRecurrence(patch.recurrence);

  try {
    for (let i = 0; i < noteIds.length; i += 250) {
      const batch = writeBatch(db);
      for (const id of noteIds.slice(i, i + 250)) {
        batch.update(doc(db, `${notesPath}/${sanitizeId(id)}`), payload);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, notesPath);
  }
}

export async function batchUpdateFirestoreTags(
  uid: string,
  updates: Array<{ id: string; tags: string[] }>
): Promise<void> {
  if (updates.length === 0) return;
  const notesPath = `users/${uid}/notes`;
  try {
    for (let i = 0; i < updates.length; i += 250) {
      const batch = writeBatch(db);
      for (const item of updates.slice(i, i + 250)) {
        batch.update(doc(db, `${notesPath}/${sanitizeId(item.id)}`), {
          tags: sanitizeTags(item.tags),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, notesPath);
  }
}

export async function reorderFirestoreNotes(
  uid: string,
  updates: Array<{ id: string; orderIndex: number }>
): Promise<void> {
  if (updates.length === 0) return;
  const notesPath = `users/${uid}/notes`;
  try {
    const batch = writeBatch(db);
    for (const item of updates.slice(0, 250)) {
      const ref = doc(db, `${notesPath}/${sanitizeId(item.id)}`);
      batch.update(ref, {
        orderIndex: item.orderIndex,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, notesPath);
  }
}

export async function deleteFirestoreNoteForever(uid: string, id: string): Promise<void> {
  const safeId = sanitizeId(id);
  const path = `users/${uid}/notes/${safeId}`;
  const versionsPath = `${path}/versions`;
  try {
    const batch = writeBatch(db);
    try {
      const verSnap = await getDocs(
        query(collection(db, versionsPath), where('ownerId', '==', uid), limit(25))
      );
      for (const verDoc of verSnap.docs) {
        batch.delete(verDoc.ref);
      }
    } catch {
      // Proceed with note deletion even if versions query fails or is empty
    }
    batch.delete(doc(db, path));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function isFirestoreNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code: unknown }).code) : '';
  if (code === 'not-found' || code === 'firestore/not-found') return true;
  const message = 'message' in error ? String((error as { message: unknown }).message) : '';
  return message.includes('No document to update');
}

async function upsertSingletonDoc(
  path: string,
  docId: string,
  uid: string,
  data: Record<string, unknown>
): Promise<void> {
  const ref = doc(db, path);
  try {
    await updateDoc(ref, {
      ...data,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (!isFirestoreNotFoundError(error)) {
      throw error;
    }
    await setDoc(ref, {
      id: docId,
      ownerId: uid,
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
}

export async function emptyTrashFirestoreNotes(uid: string, trashedNoteIds: string[]): Promise<void> {
  if (trashedNoteIds.length === 0) return;
  const notesPath = `users/${uid}/notes`;
  const uniqueIds = Array.from(new Set(trashedNoteIds.map((id) => sanitizeId(id))));
  try {
    for (let i = 0; i < uniqueIds.length; i += 10) {
      const chunk = uniqueIds.slice(i, i + 10);
      const versionRefsPerNote = await Promise.all(
        chunk.map(async (safeId) => {
          try {
            const verSnap = await getDocs(
              query(
                collection(db, `${notesPath}/${safeId}/versions`),
                where('ownerId', '==', uid),
                limit(25)
              )
            );
            return verSnap.docs.map((d) => d.ref);
          } catch {
            return [];
          }
        })
      );
      const batch = writeBatch(db);
      for (let idx = 0; idx < chunk.length; idx += 1) {
        const safeId = chunk[idx];
        for (const verRef of versionRefsPerNote[idx]) {
          batch.delete(verRef);
        }
        batch.delete(doc(db, `${notesPath}/${safeId}`));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, notesPath);
  }
}

export async function migrateLocalVaultToFirestore(uid: string, localVault: VaultData): Promise<void> {
  const nbPath = `users/${uid}/notebooks`;
  const notesPath = `users/${uid}/notes`;

  const notebooksToMigrate = localVault.notebooks.slice(0, 50);
  const notesToMigrate = localVault.notes.slice(0, 200);

  if (notebooksToMigrate.length === 0 && notesToMigrate.length === 0) return;

  try {
    const validNbIds = new Set(notebooksToMigrate.map((nb) => sanitizeId(nb.id)));
    const nbBatch = writeBatch(db);
    for (const nb of notebooksToMigrate) {
      const safeNbId = sanitizeId(nb.id);
      const rawParent = nb.parentId ? sanitizeId(nb.parentId) : null;
      const safeParent =
        rawParent && rawParent !== safeNbId && validNbIds.has(rawParent) ? rawParent : null;
      nbBatch.set(doc(db, `${nbPath}/${safeNbId}`), {
        id: safeNbId,
        ownerId: uid,
        name: (nb.name.trim() || 'Caderno').slice(0, 100),
        color: sanitizeColor(nb.color),
        icon: (nb.icon || '').slice(0, 16),
        isPinned: Boolean(nb.isPinned),
        isPrivate: Boolean(nb.isPrivate),
        parentId: safeParent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await nbBatch.commit();

    if (notesToMigrate.length > 0) {
      const fallbackNbId = sanitizeId(notebooksToMigrate[0].id);
      const notesBatch = writeBatch(db);
      for (const note of notesToMigrate) {
        const safeNoteId = sanitizeId(note.id);
        const candidateNb = sanitizeId(note.notebookId);
        const finalNbId = validNbIds.has(candidateNb) ? candidateNb : fallbackNbId;
        const cleanHtml = clampSafeHtml(note.contentHtml || '<p></p>', 250000);
        notesBatch.set(doc(db, `${notesPath}/${safeNoteId}`), {
          id: safeNoteId,
          ownerId: uid,
          notebookId: finalNbId,
          title: (note.title || '').slice(0, 300),
          contentHtml: cleanHtml,
          contentText: (note.contentText || '').slice(0, 150000),
          tags: sanitizeTags(note.tags),
          isFavorite: Boolean(note.isFavorite),
          isPinned: Boolean(note.isPinned),
          isArchived: Boolean(note.isArchived),
          isLocked: Boolean(note.isLocked),
          isTrashed: Boolean(note.isTrashed),
          hasChecklist: cleanHtml.includes('type="checkbox"') || cleanHtml.includes("type='checkbox'"),
          orderIndex: typeof note.orderIndex === 'number' ? note.orderIndex : Date.now(),
          dueDate: sanitizeDueDate(note.dueDate),
          reminderAt: sanitizeReminderAt(note.reminderAt),
          recurrence: sanitizeRecurrence(note.recurrence),
          priority: sanitizePriority(note.priority),
          wordGoal: sanitizeWordGoal(note.wordGoal),
          bgColor: sanitizeBgColor(note.bgColor),
          icon: sanitizeNoteIcon(note.icon),
          coverColor: sanitizeCoverColor(note.coverColor),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await notesBatch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, notesPath);
  }
}

export function subscribeToFirestoreSecurityPin(
  uid: string,
  onUpdate: (pinHash: string | null) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/security/pin`;
  const ref = doc(db, path);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const data = snap.data();
      const raw = typeof data?.pinHash === 'string' ? data.pinHash : '';
      onUpdate(/^[a-f0-9]{64}$/.test(raw) ? raw : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );
}

export async function saveFirestoreSecurityPin(uid: string, pinHash: string): Promise<void> {
  if (!/^[a-f0-9]{64}$/.test(pinHash)) {
    throw new Error('Hash de PIN inválido.');
  }
  const path = `users/${uid}/security/pin`;
  try {
    await upsertSingletonDoc(path, 'pin', uid, { pinHash });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteFirestoreSecurityPin(uid: string): Promise<void> {
  const path = `users/${uid}/security/pin`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const VALID_THEME_MODES = new Set<AppThemeMode>(['light', 'dark', 'sepia', 'contrast']);
const VALID_ACCENT_COLORS = new Set<AccentColorId>(['emerald', 'blue', 'violet', 'amber', 'slate']);
const VALID_DENSITIES = new Set<ListDensity>(['detailed', 'compact']);
const VALID_LAYOUTS = new Set<ListViewLayout>(['list', 'grid', 'kanban']);
const VALID_AUTO_LOCK = new Set<AutoLockMinutes>([0, 1, 2, 5, 10, 15, 30, 60]);
const VALID_TRASH_DAYS = new Set<TrashAutoEmptyDays>([0, 7, 15, 30]);
const VALID_FONTS = new Set<EditorFontFamily>(['sans', 'serif', 'mono']);
const VALID_LEADINGS = new Set<EditorLineHeight>(['compact', 'normal', 'relaxed']);

function sanitizeSyncedSettings(raw: Record<string, unknown>): SyncedUserPreferences {
  const themeMode =
    typeof raw.themeMode === 'string' && VALID_THEME_MODES.has(raw.themeMode as AppThemeMode)
      ? (raw.themeMode as AppThemeMode)
      : DEFAULT_PREFS.themeMode;
  const accentColor =
    typeof raw.accentColor === 'string' && VALID_ACCENT_COLORS.has(raw.accentColor as AccentColorId)
      ? (raw.accentColor as AccentColorId)
      : DEFAULT_PREFS.accentColor;
  const listDensity =
    typeof raw.listDensity === 'string' && VALID_DENSITIES.has(raw.listDensity as ListDensity)
      ? (raw.listDensity as ListDensity)
      : DEFAULT_PREFS.listDensity;
  const viewLayout =
    typeof raw.viewLayout === 'string' && VALID_LAYOUTS.has(raw.viewLayout as ListViewLayout)
      ? (raw.viewLayout as ListViewLayout)
      : DEFAULT_PREFS.viewLayout;
  const autoLockMinutes =
    typeof raw.autoLockMinutes === 'number' &&
    VALID_AUTO_LOCK.has(raw.autoLockMinutes as AutoLockMinutes)
      ? (raw.autoLockMinutes as AutoLockMinutes)
      : DEFAULT_PREFS.autoLockMinutes;
  const trashAutoEmptyDays =
    typeof raw.trashAutoEmptyDays === 'number' &&
    VALID_TRASH_DAYS.has(raw.trashAutoEmptyDays as TrashAutoEmptyDays)
      ? (raw.trashAutoEmptyDays as TrashAutoEmptyDays)
      : DEFAULT_PREFS.trashAutoEmptyDays;
  const editorFontFamily =
    typeof raw.editorFontFamily === 'string' && VALID_FONTS.has(raw.editorFontFamily as EditorFontFamily)
      ? (raw.editorFontFamily as EditorFontFamily)
      : DEFAULT_PREFS.editorFontFamily;
  const editorLineHeight =
    typeof raw.editorLineHeight === 'string' && VALID_LEADINGS.has(raw.editorLineHeight as EditorLineHeight)
      ? (raw.editorLineHeight as EditorLineHeight)
      : DEFAULT_PREFS.editorLineHeight;
  const colorTheme =
    typeof raw.colorTheme === 'string' && getAppThemeById(raw.colorTheme)
      ? raw.colorTheme
      : null;

  return {
    themeMode,
    accentColor,
    colorTheme,
    listDensity,
    privacyBlur: typeof raw.privacyBlur === 'boolean' ? raw.privacyBlur : DEFAULT_PREFS.privacyBlur,
    autoPrivacyCurtain:
      typeof raw.autoPrivacyCurtain === 'boolean'
        ? raw.autoPrivacyCurtain
        : DEFAULT_PREFS.autoPrivacyCurtain,
    viewLayout,
    simpleMode: typeof raw.simpleMode === 'boolean' ? raw.simpleMode : DEFAULT_PREFS.simpleMode,
    compactToolbar:
      typeof raw.compactToolbar === 'boolean' ? raw.compactToolbar : DEFAULT_PREFS.compactToolbar,
    autoLockMinutes,
    trashAutoEmptyDays,
    protectTrashWithPin:
      typeof raw.protectTrashWithPin === 'boolean'
        ? raw.protectTrashWithPin
        : DEFAULT_PREFS.protectTrashWithPin,
    editorFontFamily,
    editorLineHeight,
    spellcheck: typeof raw.spellcheck === 'boolean' ? raw.spellcheck : DEFAULT_PREFS.spellcheck,
    typewriterScroll:
      typeof raw.typewriterScroll === 'boolean'
        ? raw.typewriterScroll
        : DEFAULT_PREFS.typewriterScroll,
    printIncludeMeta:
      typeof raw.printIncludeMeta === 'boolean'
        ? raw.printIncludeMeta
        : DEFAULT_PREFS.printIncludeMeta,
    printHideDoneChecklist:
      typeof raw.printHideDoneChecklist === 'boolean'
        ? raw.printHideDoneChecklist
        : DEFAULT_PREFS.printHideDoneChecklist,
    notificationsEnabled:
      typeof raw.notificationsEnabled === 'boolean'
        ? raw.notificationsEnabled
        : DEFAULT_PREFS.notificationsEnabled,
  };
}

export function subscribeToFirestoreUserSettings(
  uid: string,
  onUpdate: (settings: SyncedUserPreferences | null) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/preferences/settings`;
  const ref = doc(db, path);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(sanitizeSyncedSettings(snap.data() as Record<string, unknown>));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );
}

export async function saveFirestoreUserSettings(
  uid: string,
  prefs: SyncedUserPreferences
): Promise<void> {
  const path = `users/${uid}/preferences/settings`;
  const clean = sanitizeSyncedSettings(prefs as unknown as Record<string, unknown>);
  try {
    await upsertSingletonDoc(path, 'settings', uid, clean as unknown as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listFirestoreNoteVersions(
  uid: string,
  noteId: string
): Promise<NoteVersionSnapshot[]> {
  const safeNoteId = sanitizeId(noteId);
  const path = `users/${uid}/notes/${safeNoteId}/versions`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(15));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const html = sanitizeHtml(String(data.contentHtml || '<p></p>'));
        return {
          id: String(data.id || d.id),
          title: String(data.title ?? ''),
          contentHtml: html,
          contentText: String(data.contentText ?? ''),
          savedAt: typeof data.savedAt === 'string' && data.savedAt
            ? data.savedAt
            : timestampToIso(data.createdAt),
          source: 'cloud' as const,
        };
      })
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
      .slice(0, 12);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

export async function saveFirestoreNoteVersion(
  uid: string,
  note: Pick<Note, 'id' | 'title' | 'contentHtml' | 'contentText'>,
  snapshot?: NoteVersionSnapshot
): Promise<NoteVersionSnapshot> {
  const safeNoteId = sanitizeId(note.id);
  const savedAt = snapshot?.savedAt || new Date().toISOString();
  const safeVersionId = sanitizeId(snapshot?.id || `ver-${Date.now()}`);
  const path = `users/${uid}/notes/${safeNoteId}/versions/${safeVersionId}`;
  const cleanHtml = clampSafeHtml(note.contentHtml || '<p></p>', 250000);
  const cleanTitle = (note.title || '').slice(0, 300);
  const cleanText = (note.contentText || '').slice(0, 150000);
  try {
    await setDoc(doc(db, path), {
      id: safeVersionId,
      ownerId: uid,
      noteId: safeNoteId,
      title: cleanTitle,
      contentHtml: cleanHtml,
      contentText: cleanText,
      savedAt: savedAt.slice(0, 40),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return {
    id: safeVersionId,
    title: cleanTitle,
    contentHtml: cleanHtml,
    contentText: cleanText,
    savedAt,
    source: 'cloud',
  };
}

export async function deleteFirestoreNoteVersion(
  uid: string,
  noteId: string,
  versionId: string
): Promise<void> {
  const safeNoteId = sanitizeId(noteId);
  const safeVersionId = sanitizeId(versionId);
  const path = `users/${uid}/notes/${safeNoteId}/versions/${safeVersionId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface SyncedWorkspaceState {
  reminderSettings: ReminderSettings;
  smartFolders: SmartFolder[];
  checklistReminders: ChecklistReminderItem[];
  completedHistory: CompletedReminderEntry[];
  snippets: SnippetItem[];
  customTemplates: CustomUserTemplate[];
}

function sanitizeReminderSettings(raw: unknown): ReminderSettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const tone =
    src.soundTone === 'chime' || src.soundTone === 'bell' || src.soundTone === 'soft'
      ? src.soundTone
      : DEFAULT_REMINDER_SETTINGS.soundTone;
  const hhmm = (v: unknown, fb: string) =>
    typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : fb;
  return {
    soundEnabled:
      typeof src.soundEnabled === 'boolean'
        ? src.soundEnabled
        : DEFAULT_REMINDER_SETTINGS.soundEnabled,
    soundTone: tone,
    speakAlert:
      typeof src.speakAlert === 'boolean'
        ? src.speakAlert
        : DEFAULT_REMINDER_SETTINGS.speakAlert,
    quietHoursEnabled:
      typeof src.quietHoursEnabled === 'boolean'
        ? src.quietHoursEnabled
        : DEFAULT_REMINDER_SETTINGS.quietHoursEnabled,
    quietStart: hhmm(src.quietStart, DEFAULT_REMINDER_SETTINGS.quietStart),
    quietEnd: hhmm(src.quietEnd, DEFAULT_REMINDER_SETTINGS.quietEnd),
    pauseNonCriticalDuringPomodoro:
      typeof src.pauseNonCriticalDuringPomodoro === 'boolean'
        ? src.pauseNonCriticalDuringPomodoro
        : DEFAULT_REMINDER_SETTINGS.pauseNonCriticalDuringPomodoro,
    clearOnArchive:
      typeof src.clearOnArchive === 'boolean'
        ? src.clearOnArchive
        : DEFAULT_REMINDER_SETTINGS.clearOnArchive,
    morningDigestEnabled:
      typeof src.morningDigestEnabled === 'boolean'
        ? src.morningDigestEnabled
        : DEFAULT_REMINDER_SETTINGS.morningDigestEnabled,
  };
}

function sanitizeWorkspaceStatePayload(raw: Partial<SyncedWorkspaceState>): SyncedWorkspaceState {
  const smartFolders: SmartFolder[] = Array.isArray(raw.smartFolders)
    ? raw.smartFolders
        .filter((f): f is SmartFolder => Boolean(f && typeof f === 'object'))
        .slice(0, 15)
        .map((f) => ({
          id: sanitizeId(String(f.id || crypto.randomUUID())),
          name: String(f.name || 'Pasta').slice(0, 80),
          query: String(f.query || '').slice(0, 200),
        }))
    : [];

  const checklistReminders: ChecklistReminderItem[] = Array.isArray(raw.checklistReminders)
    ? raw.checklistReminders
        .filter((c): c is ChecklistReminderItem => Boolean(c && typeof c === 'object'))
        .slice(0, 100)
        .map((c) => ({
          id: sanitizeId(String(c.id || crypto.randomUUID())),
          noteId: sanitizeId(String(c.noteId || 'note')),
          noteTitle: String(c.noteTitle || '').slice(0, 160),
          taskText: String(c.taskText || 'Tarefa').slice(0, 240),
          reminderAt: String(c.reminderAt || '').slice(0, 40),
          done: Boolean(c.done),
        }))
    : [];

  const completedHistory: CompletedReminderEntry[] = Array.isArray(raw.completedHistory)
    ? raw.completedHistory
        .filter((h): h is CompletedReminderEntry => Boolean(h && typeof h === 'object'))
        .slice(0, 80)
        .map((h) => ({
          id: sanitizeId(String(h.id || crypto.randomUUID())),
          noteId: sanitizeId(String(h.noteId || 'note')),
          noteTitle: String(h.noteTitle || '').slice(0, 160),
          completedAt: String(h.completedAt || '').slice(0, 40),
          reminderAt: String(h.reminderAt || '').slice(0, 40),
          snoozeCount: Number.isFinite(h.snoozeCount) ? Math.max(0, Math.round(h.snoozeCount)) : 0,
        }))
    : [];

  const snippets: SnippetItem[] = Array.isArray(raw.snippets)
    ? raw.snippets
        .filter((s): s is SnippetItem => Boolean(s && typeof s === 'object'))
        .slice(0, 40)
        .map((s) => ({
          id: sanitizeId(String(s.id || crypto.randomUUID())),
          name: String(s.name || 'Snippet').slice(0, 80),
          shortcut: String(s.shortcut || '').slice(0, 32),
          html: clampSafeHtml(String(s.html || '<p></p>'), 8000),
        }))
    : [];

  const customTemplates: CustomUserTemplate[] = Array.isArray(raw.customTemplates)
    ? raw.customTemplates
        .filter((t): t is CustomUserTemplate => Boolean(t && typeof t === 'object'))
        .slice(0, 15)
        .map((t) => {
          const cleanHtml = clampSafeHtml(String(t.contentHtml || '<p></p>'), 30000);
          return {
            id: sanitizeId(String(t.id || crypto.randomUUID())),
            label: String(t.label || 'Modelo').slice(0, 80),
            description: String(t.description || '').slice(0, 160),
            defaultTitle: String(t.defaultTitle || '').slice(0, 160),
            tags: Array.isArray(t.tags) ? sanitizeTags(t.tags) : [],
            hasChecklist:
              typeof t.hasChecklist === 'boolean'
                ? t.hasChecklist
                : cleanHtml.includes('type="checkbox"') || cleanHtml.includes("type='checkbox'"),
            contentHtml: cleanHtml,
          };
        })
    : [];

  return {
    reminderSettings: sanitizeReminderSettings(raw.reminderSettings),
    smartFolders,
    checklistReminders,
    completedHistory,
    snippets,
    customTemplates,
  };
}

export function subscribeToFirestoreWorkspaceState(
  uid: string,
  onUpdate: (state: SyncedWorkspaceState | null) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/workspace/state`;
  const ref = doc(db, path);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(sanitizeWorkspaceStatePayload(snap.data() as Partial<SyncedWorkspaceState>));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );
}

export async function saveFirestoreWorkspaceState(
  uid: string,
  state: SyncedWorkspaceState
): Promise<void> {
  const path = `users/${uid}/workspace/state`;
  const clean = sanitizeWorkspaceStatePayload(state);
  try {
    await upsertSingletonDoc(path, 'state', uid, clean as unknown as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

