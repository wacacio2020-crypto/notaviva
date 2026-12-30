import type { Note } from '../types';
import { isNoteEncryptedHtml } from './noteCrypto';

export interface DeleteAllPartition {
  /** Notas fora da lixeira que vão para a lixeira. */
  deletableIds: string[];
  /** Notas fora da lixeira que ficam (protegidas e não desbloqueadas). */
  protectedIds: string[];
  /** Notas que já estão na lixeira (não são tocadas). */
  alreadyTrashedCount: number;
  /** Total de notas fora da lixeira. */
  activeCount: number;
}

/**
 * Uma nota é protegida (fica fora da exclusão em massa) quando está
 * trancada para edição, criptografada com senha, ou num caderno privado
 * que não foi desbloqueado nesta sessão.
 */
export function isNoteProtectedFromDeleteAll(
  note: Note,
  privateNotebookIds: ReadonlySet<string>,
  unlockedPrivateNotebooks: readonly string[]
): boolean {
  if (note.isLocked) return true;
  if (isNoteEncryptedHtml(note.contentHtml)) return true;
  if (
    privateNotebookIds.has(note.notebookId) &&
    !unlockedPrivateNotebooks.includes(note.notebookId)
  ) {
    return true;
  }
  return false;
}

export function partitionDeleteAllNotes(
  notes: readonly Note[],
  privateNotebookIds: ReadonlySet<string>,
  unlockedPrivateNotebooks: readonly string[]
): DeleteAllPartition {
  const deletableIds: string[] = [];
  const protectedIds: string[] = [];
  let alreadyTrashedCount = 0;
  for (const note of notes) {
    if (note.isTrashed) {
      alreadyTrashedCount += 1;
      continue;
    }
    if (isNoteProtectedFromDeleteAll(note, privateNotebookIds, unlockedPrivateNotebooks)) {
      protectedIds.push(note.id);
    } else {
      deletableIds.push(note.id);
    }
  }
  return {
    deletableIds,
    protectedIds,
    alreadyTrashedCount,
    activeCount: deletableIds.length + protectedIds.length,
  };
}
