import type { Note, NotePriority } from '../types';
import { formatLocalDateStr } from './reminders';

export interface ParsedSearchQuery {
  raw: string;
  positiveTerms: string[];
  excludedTerms: string[];
  requiredTags: string[];
  excludedTags: string[];
  notebookFilter: string | null;
  priorityFilter: NotePriority | null;
  onlyUntagged: boolean;
  onlyFavorite: boolean;
  onlyPinned: boolean;
  onlyLocked: boolean;
  onlyOverdue: boolean;
  onlyDueToday: boolean;
  updatedScope: 'today' | '7d' | null;
  requireChecklist: boolean;
  requireImage: boolean;
  requireLink: boolean;
  requireReminder: boolean;
  requireAudio: boolean;
  requireVideo: boolean;
  requireTable: boolean;
  requireCode: boolean;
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
    priorityFilter: null,
    onlyUntagged: false,
    onlyFavorite: false,
    onlyPinned: false,
    onlyLocked: false,
    onlyOverdue: false,
    onlyDueToday: false,
    updatedScope: null,
    requireChecklist: false,
    requireImage: false,
    requireLink: false,
    requireReminder: false,
    requireAudio: false,
    requireVideo: false,
    requireTable: false,
    requireCode: false,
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
    if (lower === 'has:audio' || lower === 'tem:audio' || lower === 'tem:áudio') {
      parsed.requireAudio = true;
      continue;
    }
    if (lower === 'has:video' || lower === 'tem:video' || lower === 'tem:vídeo') {
      parsed.requireVideo = true;
      continue;
    }
    if (lower === 'has:table' || lower === 'tem:tabela') {
      parsed.requireTable = true;
      continue;
    }
    if (lower === 'has:code' || lower === 'tem:codigo' || lower === 'tem:código') {
      parsed.requireCode = true;
      continue;
    }
    if (
      lower === 'is:favorite' ||
      lower === 'is:star' ||
      lower === 'favorita' ||
      lower === 'favoritas' ||
      lower === 'favorito'
    ) {
      parsed.onlyFavorite = true;
      continue;
    }
    if (lower === 'is:pinned' || lower === 'fixada' || lower === 'fixadas') {
      parsed.onlyPinned = true;
      continue;
    }
    if (
      lower === 'is:locked' ||
      lower === 'cifrada' ||
      lower === 'protegida' ||
      lower === 'criptografada'
    ) {
      parsed.onlyLocked = true;
      continue;
    }
    if (lower === 'is:overdue' || lower === 'atrasada' || lower === 'atrasadas') {
      parsed.onlyOverdue = true;
      continue;
    }
    if (lower === 'prazo:hoje' || lower === 'due:today') {
      parsed.onlyDueToday = true;
      continue;
    }
    if (lower === 'atualizada:hoje' || lower === 'updated:today' || lower === 'hoje') {
      parsed.updatedScope = 'today';
      continue;
    }
    if (lower === 'atualizada:7d' || lower === 'updated:7d') {
      parsed.updatedScope = '7d';
      continue;
    }
    if (lower.startsWith('prioridade:') || lower.startsWith('priority:')) {
      const pVal = (
        lower.startsWith('prioridade:') ? lower.slice(11) : lower.slice(9)
      ).trim();
      if (pVal === 'alta' || pVal === 'high') parsed.priorityFilter = 'high';
      else if (pVal === 'media' || pVal === 'média' || pVal === 'medium') {
        parsed.priorityFilter = 'medium';
      } else if (pVal === 'baixa' || pVal === 'low') parsed.priorityFilter = 'low';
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
  if (parsed.onlyFavorite && !note.isFavorite) return false;
  if (parsed.onlyPinned && !note.isPinned) return false;
  if (
    parsed.onlyLocked &&
    !note.isLocked &&
    !note.contentHtml.includes('NV_ENC_V1:')
  ) {
    return false;
  }
  if (parsed.priorityFilter && note.priority !== parsed.priorityFilter) return false;

  const htmlLower = note.contentHtml.toLowerCase();
  if (parsed.requireChecklist && !note.hasChecklist) return false;
  if (parsed.requireImage && !htmlLower.includes('<img')) return false;
  if (parsed.requireLink && !htmlLower.includes('<a ')) return false;
  if (parsed.requireReminder && !note.reminderAt) return false;
  if (
    parsed.requireAudio &&
    !htmlLower.includes('<audio') &&
    !htmlLower.includes('nv-audio')
  ) {
    return false;
  }
  if (
    parsed.requireVideo &&
    !htmlLower.includes('<video') &&
    !htmlLower.includes('nv-video')
  ) {
    return false;
  }
  if (parsed.requireTable && !htmlLower.includes('<table')) return false;
  if (
    parsed.requireCode &&
    !htmlLower.includes('<pre') &&
    !htmlLower.includes('<code')
  ) {
    return false;
  }

  const todayKey = formatLocalDateStr(new Date());
  const nowMs = Date.now();
  if (parsed.onlyOverdue) {
    const reminderOverdue = Boolean(
      note.reminderAt && new Date(note.reminderAt).getTime() < nowMs
    );
    const dueOverdue = Boolean(note.dueDate && note.dueDate < todayKey);
    if (!reminderOverdue && !dueOverdue) return false;
  }

  if (parsed.onlyDueToday) {
    const dueMatches = note.dueDate === todayKey;
    const reminderMatches = Boolean(
      note.reminderAt && formatLocalDateStr(new Date(note.reminderAt)) === todayKey
    );
    if (!dueMatches && !reminderMatches) return false;
  }

  if (parsed.updatedScope === 'today') {
    if (formatLocalDateStr(new Date(note.updatedAt)) !== todayKey) return false;
  } else if (parsed.updatedScope === '7d') {
    if (nowMs - new Date(note.updatedAt).getTime() > 7 * 24 * 60 * 60 * 1000) {
      return false;
    }
  }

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
