export interface Notebook {
  id: string;
  name: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  id: string;
  notebookId: string;
  title: string;
  contentHtml: string;
  contentText: string;
  tags: string[];
  isFavorite: boolean;
  isPinned?: boolean;
  isTrashed: boolean;
  hasChecklist: boolean;
  orderIndex?: number;
  dueDate?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VaultData {
  notebooks: Notebook[];
  notes: Note[];
  lastSyncedAt: string;
}

export type ActiveView =
  | { type: 'all' }
  | { type: 'favorites' }
  | { type: 'tasks' }
  | { type: 'due' }
  | { type: 'trash' }
  | { type: 'notebook'; notebookId: string }
  | { type: 'tag'; tag: string };

export type SortOption = 'manual' | 'updated_desc' | 'updated_asc' | 'title_asc';
