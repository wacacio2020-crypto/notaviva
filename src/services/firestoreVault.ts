import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  startAfter,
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
import type {
  Note,
  NoteBgColor,
  Notebook,
  NoteCoverColor,
  NotePriority,
  NoteRecurrence,
  VaultData,
} from '../types';
import type { SnippetItem } from '../utils/editorPowerTools';
import type { NoteVersionSnapshot } from '../utils/noteExtras';
import { sanitizeHtml } from '../utils/noteHelpers';
import type {
  ChecklistReminderItem,
  CompletedReminderEntry,
  ReminderSettings,
} from '../utils/reminders';
import type { CustomUserTemplate, SyncedUserPreferences } from '../utils/userPrefs';
import type { SmartFolder } from '../utils/workspacePowerTools';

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

function clampSafeHtml(html: string, maxLen = 250000): string {
  const clean = sanitizeHtml(html || '<p></p>');
  return clean.length <= maxLen ? clean : clean.slice(0, maxLen);
}

async function upsertSingletonDoc(
  path: string,
  id: string,
  uid: string,
  fields: Record<string, unknown>
): Promise<void> {
  const ref = doc(db, path);
  try {
    await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'not-found') {
      await setDoc(ref, {
        id,
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }
    throw err;
  }
}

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

function sanitizeIcon(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim().slice(0, 16);
  return trimmed.length > 0 ? trimmed : null;
}

export function subscribeToUserVault(
  uid: string,
  onUpdate: (notebooks: Notebook[], notes: Note[]) => void,
  onError: (err: Error) => void,
  onLimitReached?: (limitCount: number) => void
): () => void {
  const nbPath = `users/${uid}/notebooks`;
  const notesPath = `users/${uid}/notes`;

  let latestNotebooks: Notebook[] = [];
  let latestNotes: Note[] = [];
  let gotNotebooks = false;
  let gotNotes = false;

  const emitIfReady = () => {
    if (gotNotebooks && gotNotes) {
      onUpdate(latestNotebooks, latestNotes);
    }
  };

  const nbQuery = query(
    collection(db, nbPath),
    where('ownerId', '==', uid),
    limit(100)
  );
  const notesQuery = query(
    collection(db, notesPath),
    where('ownerId', '==', uid),
    limit(250)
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
      latestNotes = snapshot.docs.map((d) => {
        const data = d.data();
        const html = sanitizeHtml(String(data.contentHtml || '<p></p>'));
        return {
          id: String(data.id || d.id),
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
          icon: sanitizeIcon(data.icon),
          coverColor: sanitizeCoverColor(data.coverColor),
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      if (snapshot.docs.length >= 250 && onLimitReached) {
        onLimitReached(250);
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
  isPrivate?: boolean
): Promise<void> {
  const safeId = sanitizeId(id);
  const path = `users/${uid}/notebooks/${safeId}`;
  const rawParent = parentId ? sanitizeId(parentId) : null;
  const safeParent = rawParent && rawParent !== safeId ? rawParent : null;
  try {
    const payload: Record<string, unknown> = {
      name: (name.trim() || 'Caderno').slice(0, 100),
      color: sanitizeColor(color),
      icon: icon.slice(0, 16),
      isPinned: Boolean(isPinned),
      parentId: safeParent,
      updatedAt: serverTimestamp(),
    };
    if (isPrivate !== undefined) {
      payload.isPrivate = Boolean(isPrivate);
    }
    await updateDoc(doc(db, path), payload);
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
    const batch = writeBatch(db);
    for (const note of affectedNotes) {
      const noteRef = doc(db, `users/${uid}/notes/${sanitizeId(note.id)}`);
      batch.update(noteRef, {
        notebookId: safeFallbackId,
        updatedAt: serverTimestamp(),
      });
    }
    for (const childId of childNotebookIds) {
      const safeChildId = sanitizeId(childId);
      if (safeChildId !== safeId) {
        batch.update(doc(db, `users/${uid}/notebooks/${safeChildId}`), {
          parentId: null,
          updatedAt: serverTimestamp(),
        });
      }
    }
    batch.delete(doc(db, path));
    await batch.commit();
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
      icon: sanitizeIcon(note.icon),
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
      icon: sanitizeIcon(note.icon),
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
      | 'reminderAt'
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
  if (patch.priority !== undefined) {
    payload.priority =
      patch.priority === 'high' || patch.priority === 'medium' || patch.priority === 'low'
        ? patch.priority
        : null;
  }
  if (patch.reminderAt !== undefined) payload.reminderAt = sanitizeReminderAt(patch.reminderAt);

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

async function deleteNoteVersionsSubcollection(uid: string, safeNoteId: string): Promise<void> {
  const versPath = `users/${uid}/notes/${safeNoteId}/versions`;
  try {
    const snap = await getDocs(
      query(collection(db, versPath), where('ownerId', '==', uid), limit(100))
    );
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch {
    // Best-effort cleanup of version snapshots
  }
}

export async function deleteFirestoreNoteForever(uid: string, id: string): Promise<void> {
  const safeId = sanitizeId(id);
  const path = `users/${uid}/notes/${safeId}`;
  try {
    await deleteNoteVersionsSubcollection(uid, safeId);
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function emptyTrashFirestoreNotes(uid: string, trashedNoteIds: string[]): Promise<void> {
  if (trashedNoteIds.length === 0) return;
  const notesPath = `users/${uid}/notes`;
  try {
    for (let i = 0; i < trashedNoteIds.length; i += 10) {
      await Promise.all(
        trashedNoteIds
          .slice(i, i + 10)
          .map((rawId) => deleteNoteVersionsSubcollection(uid, sanitizeId(rawId)))
      );
    }
    for (let i = 0; i < trashedNoteIds.length; i += 250) {
      const batch = writeBatch(db);
      for (const id of trashedNoteIds.slice(i, i + 250)) {
        batch.delete(doc(db, `${notesPath}/${sanitizeId(id)}`));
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
        const cleanHtml = sanitizeHtml(note.contentHtml || '<p></p>').slice(0, 250000);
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

export async function listFirestoreNoteVersions(
  uid: string,
  noteId: string
): Promise<NoteVersionSnapshot[]> {
  const safeNoteId = sanitizeId(noteId);
  const versPath = `users/${uid}/notes/${safeNoteId}/versions`;
  try {
    const q = query(
      collection(db, versPath),
      where('ownerId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          savedAt: typeof data.savedAt === 'string' ? data.savedAt : timestampToIso(data.createdAt),
          title: String(data.title ?? ''),
          contentHtml: sanitizeHtml(String(data.contentHtml || '<p></p>')),
          contentText: String(data.contentText ?? ''),
          source: 'cloud' as const,
        };
      })
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, versPath);
    return [];
  }
}

export async function saveFirestoreNoteVersion(
  uid: string,
  note: Note,
  snapshot: NoteVersionSnapshot
): Promise<void> {
  const safeNoteId = sanitizeId(note.id);
  const safeVerId = sanitizeId(snapshot.id || `ver-${crypto.randomUUID().slice(0, 12)}`);
  const path = `users/${uid}/notes/${safeNoteId}/versions/${safeVerId}`;
  const cleanHtml = clampSafeHtml(snapshot.contentHtml || '<p></p>', 250000);
  try {
    await setDoc(doc(db, path), {
      id: safeVerId,
      ownerId: uid,
      noteId: safeNoteId,
      title: (snapshot.title || '').slice(0, 300),
      contentHtml: cleanHtml,
      contentText: (snapshot.contentText || '').slice(0, 150000),
      savedAt: (snapshot.savedAt || new Date().toISOString()).slice(0, 40),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeToFirestoreUserSettings(
  uid: string,
  onUpdate: (settings: SyncedUserPreferences | null) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/preferences/settings`;
  return onSnapshot(
    doc(db, path),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const d = snap.data();
      onUpdate({
        themeMode:
          d.themeMode === 'light' ||
          d.themeMode === 'dark' ||
          d.themeMode === 'sepia' ||
          d.themeMode === 'contrast'
            ? d.themeMode
            : 'dark',
        accentColor:
          d.accentColor === 'emerald' ||
          d.accentColor === 'blue' ||
          d.accentColor === 'violet' ||
          d.accentColor === 'amber' ||
          d.accentColor === 'slate'
            ? d.accentColor
            : 'emerald',
        colorTheme: typeof d.colorTheme === 'string' && d.colorTheme ? d.colorTheme : null,
        listDensity: d.listDensity === 'compact' ? 'compact' : 'detailed',
        privacyBlur: Boolean(d.privacyBlur),
        autoPrivacyCurtain: Boolean(d.autoPrivacyCurtain),
        viewLayout:
          d.viewLayout === 'grid' || d.viewLayout === 'kanban' ? d.viewLayout : 'list',
        simpleMode: Boolean(d.simpleMode),
        compactToolbar: Boolean(d.compactToolbar),
        autoLockMinutes: [0, 1, 5, 15, 30].includes(Number(d.autoLockMinutes))
          ? (Number(d.autoLockMinutes) as SyncedUserPreferences['autoLockMinutes'])
          : 1,
        trashAutoEmptyDays: [0, 7, 15, 30].includes(Number(d.trashAutoEmptyDays))
          ? (Number(d.trashAutoEmptyDays) as SyncedUserPreferences['trashAutoEmptyDays'])
          : 0,
        protectTrashWithPin: Boolean(d.protectTrashWithPin),
        editorFontFamily:
          d.editorFontFamily === 'serif' || d.editorFontFamily === 'mono'
            ? d.editorFontFamily
            : 'sans',
        editorLineHeight:
          d.editorLineHeight === 'compact' || d.editorLineHeight === 'relaxed'
            ? d.editorLineHeight
            : 'normal',
        spellcheck: d.spellcheck !== false,
        typewriterScroll: Boolean(d.typewriterScroll),
        printIncludeMeta: d.printIncludeMeta !== false,
        printHideDoneChecklist: Boolean(d.printHideDoneChecklist),
        notificationsEnabled: Boolean(d.notificationsEnabled),
      });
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
  settings: SyncedUserPreferences
): Promise<void> {
  const path = `users/${uid}/preferences/settings`;
  try {
    await upsertSingletonDoc(path, 'settings', uid, {
      themeMode: settings.themeMode,
      accentColor: settings.accentColor,
      colorTheme:
        typeof settings.colorTheme === 'string' && /^[a-z0-9-]{1,32}$/.test(settings.colorTheme)
          ? settings.colorTheme
          : null,
      listDensity: settings.listDensity,
      privacyBlur: Boolean(settings.privacyBlur),
      autoPrivacyCurtain: Boolean(settings.autoPrivacyCurtain),
      viewLayout: settings.viewLayout,
      simpleMode: Boolean(settings.simpleMode),
      compactToolbar: Boolean(settings.compactToolbar),
      autoLockMinutes: settings.autoLockMinutes,
      trashAutoEmptyDays: settings.trashAutoEmptyDays ?? 0,
      protectTrashWithPin: Boolean(settings.protectTrashWithPin),
      editorFontFamily: settings.editorFontFamily,
      editorLineHeight: settings.editorLineHeight,
      spellcheck: Boolean(settings.spellcheck),
      typewriterScroll: Boolean(settings.typewriterScroll),
      printIncludeMeta: Boolean(settings.printIncludeMeta),
      printHideDoneChecklist: Boolean(settings.printHideDoneChecklist),
      notificationsEnabled: Boolean(settings.notificationsEnabled),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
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

export function subscribeToFirestoreWorkspaceState(
  uid: string,
  onUpdate: (state: SyncedWorkspaceState | null) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/workspace/state`;
  return onSnapshot(
    doc(db, path),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const d = snap.data();
      if (!d.reminderSettings || typeof d.reminderSettings !== 'object') {
        onUpdate(null);
        return;
      }
      onUpdate({
        reminderSettings: d.reminderSettings as ReminderSettings,
        smartFolders: Array.isArray(d.smartFolders) ? (d.smartFolders as SmartFolder[]) : [],
        checklistReminders: Array.isArray(d.checklistReminders)
          ? (d.checklistReminders as ChecklistReminderItem[])
          : [],
        completedHistory: Array.isArray(d.completedHistory)
          ? (d.completedHistory as CompletedReminderEntry[])
          : [],
        snippets: Array.isArray(d.snippets) ? (d.snippets as SnippetItem[]) : [],
        customTemplates: Array.isArray(d.customTemplates)
          ? (d.customTemplates as CustomUserTemplate[])
          : [],
      });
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
  try {
    await upsertSingletonDoc(path, 'state', uid, {
      reminderSettings: state.reminderSettings,
      smartFolders: state.smartFolders.slice(0, 15),
      checklistReminders: state.checklistReminders.slice(0, 100),
      completedHistory: state.completedHistory.slice(0, 80),
      snippets: state.snippets.slice(0, 40),
      customTemplates: state.customTemplates.slice(0, 15),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Inventário completo paginado (a tela ouve só 250 notas/100
 * cadernos). Usado pela ponte entre cadernos para conferir tudo
 * sem duplicar nem achar que nota fora da tela foi excluída.
 */
export async function fetchAllUserVault(uid: string): Promise<VaultData> {
  async function fetchAll(path: string): Promise<Array<{ id: string; data: any }>> {
    const out: Array<{ id: string; data: any }> = [];
    let cursor: any = null;
    for (;;) {
      const base = [collection(db, path), where('ownerId', '==', uid)];
      const q = cursor
        ? query(base[0] as any, base[1] as any, startAfter(cursor), limit(250))
        : query(base[0] as any, base[1] as any, limit(250));
      const snap = await getDocs(q);
      snap.docs.forEach((d) => out.push({ id: d.id, data: d.data() }));
      if (snap.docs.length < 250) break;
      cursor = snap.docs[snap.docs.length - 1];
    }
    return out;
  }
  const [nbDocs, noteDocs] = await Promise.all([
    fetchAll(`users/${uid}/notebooks`),
    fetchAll(`users/${uid}/notes`),
  ]);
  const notebooks: Notebook[] = nbDocs.map(({ id, data }) => ({
    id: String(data.id || id),
    name: String(data.name || 'Caderno'),
    color: sanitizeColor(String(data.color || '#16a34a')),
    icon: typeof data.icon === 'string' ? data.icon.slice(0, 16) : '',
    isPinned: Boolean(data.isPinned),
    parentId:
      typeof data.parentId === 'string' && data.parentId && data.parentId !== (data.id || id)
        ? data.parentId
        : null,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  }));
  const notes: Note[] = noteDocs.map(({ id, data }) => {
    const html = sanitizeHtml(String(data.contentHtml || '<p></p>'));
    return {
      id: String(data.id || id),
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
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
    };
  });
  return { notebooks, notes, lastSyncedAt: new Date().toISOString() };
}
