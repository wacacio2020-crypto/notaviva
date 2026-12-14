import type { Note } from '../types';

export interface ParsedSearchQuery {
  raw: string;
  positiveTerms: string[];
  excludedTerms: string[];
  requiredTags: string[];
  excludedTags: string[];
  notebookFilter: string | null;
  onlyUntagged: boolean;
  requireChecklist: boolean;
  requireImage: boolean;
  requireLink: boolean;
  requireReminder: boolean;
}

export function parseSearchQuery(rawQuery: string): ParsedSearchQuery {
  const raw = rawQuery.trim();
  const parsed: ParsedSearchQuery = {
    raw,
    positiveTerms: [],
    excludedTerms: [],
    requiredTags: [],
    excludedTags: [],
    notebookFilter: null,
    onlyUntagged: false,
    requireChecklist: false,
    requireImage: false,
    requireLink: false,
    requireReminder: false,
  };
  if (!raw) return parsed;

  // Tokenize preserving quoted phrases ("exact phrase" or -"excluded phrase")
  const tokens: string[] = [];
  const regex = /-?"[^"]+"|\S+/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(raw)) !== null) {
    tokens.push(m[0]);
  }

  for (const token of tokens) {
    const lower = token.toLowerCase();

    if (lower === 'sem:tag' || lower === 'sem:tags' || lower === 'untagged') {
      parsed.onlyUntagged = true;
      continue;
    }
    if (lower === 'has:checklist' || lower === 'tem:checklist' || lower === 'tem:tarefa') {
      parsed.requireChecklist = true;
      continue;
    }
    if (lower === 'has:image' || lower === 'tem:imagem') {
      parsed.requireImage = true;
      continue;
    }
    if (lower === 'has:link' || lower === 'tem:link') {
      parsed.requireLink = true;
      continue;
    }
    if (lower === 'has:reminder' || lower === 'tem:lembrete') {
      parsed.requireReminder = true;
      continue;
    }

    if (lower.startsWith('-tag:') || lower.startsWith('-#')) {
      const t = (lower.startsWith('-tag:') ? lower.slice(5) : lower.slice(2)).trim();
      if (t) parsed.excludedTags.push(t);
      continue;
    }

    if (lower.startsWith('tag:')) {
      const t = lower.slice(4).trim();
      if (t) parsed.requiredTags.push(t);
      continue;
    }

    if (lower.startsWith('#') && lower.length > 1) {
      parsed.requiredTags.push(lower.slice(1));
      continue;
    }

    if (lower.startsWith('caderno:') || lower.startsWith('notebook:')) {
      const nb = (lower.startsWith('caderno:') ? lower.slice(8) : lower.slice(9))
        .replace(/^"|"$/g, '')
        .trim();
      if (nb) parsed.notebookFilter = nb;
      continue;
    }

    if (lower.startsWith('-') && lower.length > 1) {
      const ex = lower.slice(1).replace(/^"|"$/g, '').trim();
      if (ex) parsed.excludedTerms.push(ex);
      continue;
    }

    const clean = lower.replace(/^"|"$/g, '').trim();
    if (clean) parsed.positiveTerms.push(clean);
  }

  return parsed;
}

export function noteMatchesParsedSearch(
  note: Note,
  notebookName: string,
  parsed: ParsedSearchQuery
): boolean {
  if (!parsed.raw) return true;

  if (parsed.onlyUntagged && note.tags.length > 0) return false;
  if (parsed.requireChecklist && !note.hasChecklist) return false;
  if (parsed.requireImage && !note.contentHtml.includes('<img')) return false;
  if (parsed.requireLink && !note.contentHtml.includes('<a ')) return false;
  if (parsed.requireReminder && !note.reminderAt) return false;

  const lowerTags = note.tags.map((t) => t.toLowerCase());

  for (const reqTag of parsed.requiredTags) {
    if (!lowerTags.some((t) => t === reqTag || t.includes(reqTag))) {
      return false;
    }
  }

  for (const exTag of parsed.excludedTags) {
    if (lowerTags.some((t) => t === exTag || t.includes(exTag))) {
      return false;
    }
  }

  if (parsed.notebookFilter) {
    if (!notebookName.toLowerCase().includes(parsed.notebookFilter)) {
      return false;
    }
  }

  const titleLower = note.title.toLowerCase();
  const textLower = note.contentText.toLowerCase();
  const nbLower = notebookName.toLowerCase();
  const tagsJoined = lowerTags.map((t) => `#${t} ${t}`).join(' ');
  const haystack = `${titleLower}\n${textLower}\n${tagsJoined}\n${nbLower}`;

  for (const ex of parsed.excludedTerms) {
    if (haystack.includes(ex)) return false;
  }

  for (const term of parsed.positiveTerms) {
    if (!haystack.includes(term)) return false;
  }

  return true;
}
