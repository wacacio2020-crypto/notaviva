export interface Notebook {
  id: string;
  name: string;
  color: string;
  icon?: string;
  isPinned?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type NotePriority = 'high' | 'medium' | 'low';
export type NoteRecurrence = 'weekly' | 'monthly';

export interface Note {
  id: string;
  notebookId: string;
  title: string;
  contentHtml: string;
  contentText: string;
  tags: string[];
  isFavorite: boolean;
  isPinned?: boolean;
  isArchived?: boolean;
  isLocked?: boolean;
  isTrashed: boolean;
  hasChecklist: boolean;
  orderIndex?: number;
  dueDate?: string | null;
  reminderAt?: string | null;
  recurrence?: NoteRecurrence | null;
  priority?: NotePriority | null;
  wordGoal?: number | null;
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
  | { type: 'alltasks' }
  | { type: 'due' }
  | { type: 'reminders' }
  | { type: 'recent' }
  | { type: 'archived' }
  | { type: 'trash' }
  | { type: 'notebook'; notebookId: string }
  | { type: 'tag'; tag: string };

export type SortOption =
  | 'manual'
  | 'updated_desc'
  | 'updated_asc'
  | 'created_desc'
  | 'length_desc'
  | 'title_asc';
