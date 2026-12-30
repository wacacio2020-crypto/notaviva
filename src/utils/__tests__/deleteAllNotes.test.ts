import { describe, expect, it } from 'vitest';
import type { Note } from '../../types';
import { partitionDeleteAllNotes } from '../deleteAllNotes';

function note(partial: Partial<Note>): Note {
  return {
    id: 'n1',
    notebookId: 'nb1',
    title: 't',
    contentHtml: '<p>x</p>',
    contentText: 'x',
    tags: [],
    isFavorite: false,
    isTrashed: false,
    hasChecklist: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

describe('partitionDeleteAllNotes', () => {
  it('manda as comuns para a lixeira e mantém protegidas fora', () => {
    const notes = [
      note({ id: 'comum' }),
      note({ id: 'arquivada', isArchived: true }),
      note({ id: 'trancada', isLocked: true }),
      note({ id: 'com-senha', contentHtml: '<div data-nv-enc="v1">segredo</div>' }),
      note({ id: 'privada', notebookId: 'nb-priv' }),
      note({ id: 'ja-lixeira', isTrashed: true }),
    ];
    const p = partitionDeleteAllNotes(notes, new Set(['nb-priv']), []);
    expect(p.deletableIds).toEqual(['comum', 'arquivada']);
    expect(p.protectedIds).toEqual(['trancada', 'com-senha', 'privada']);
    expect(p.alreadyTrashedCount).toBe(1);
    expect(p.activeCount).toBe(5);
  });

  it('caderno privado desbloqueado entra na exclusão', () => {
    const notes = [note({ id: 'privada', notebookId: 'nb-priv' })];
    const p = partitionDeleteAllNotes(notes, new Set(['nb-priv']), ['nb-priv']);
    expect(p.deletableIds).toEqual(['privada']);
    expect(p.protectedIds).toEqual([]);
  });

  it('zerado: nada para excluir', () => {
    const p = partitionDeleteAllNotes([], new Set(), []);
    expect(p.deletableIds).toEqual([]);
    expect(p.activeCount).toBe(0);
  });
});
