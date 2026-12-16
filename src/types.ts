export interface Notebook {
  id: string;
  name: string;
  color: string;
  icon?: string;
  isPinned?: boolean;
  isPrivate?: boolean;
  parentId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type NotePriority = 'high' | 'medium' | 'low';
export type NoteRecurrence =
  | 'daily'
  | 'weekdays'
  | 'weekly'
  | 'monthly'
  | 'annual'
  | 'after_completion';
export type NoteBgColor = 'cream' | 'mint' | 'sky' | 'lavender' | 'peach' | 'rose';
export type NoteCoverColor = 'emerald' | 'sky' | 'amber' | 'violet' | 'rose' | 'slate';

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
  bgColor?: NoteBgColor | null;
  icon?: string | null;
  coverColor?: NoteCoverColor | null;
  createdAt: string;
  updatedAt: string;
}

export interface VaultData {
  notebooks: Notebook[];
  notes: Note[];
  lastSyncedAt: string;
}

export type ActiveView =
  | { type: 'inbox' }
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
