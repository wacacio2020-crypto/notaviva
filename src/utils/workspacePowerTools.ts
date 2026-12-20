import type { Note, Notebook } from '../types';
import { hasBiometricEnrollment } from './biometrics';
import { hasPrivacyPin } from './noteExtras';
import { isNoteEncryptedHtml } from './noteCrypto';
import { htmlToPlainText } from './noteHelpers';

// ---------- 1. SM-2 Spaced Repetition for Flashcards ----------

export interface FlashcardSm2State {
  intervalDays: number;
  repetitions: number;
  easeFactor: number;
  nextReviewAt: string; // ISO date
  lastQuality?: number;
}

const SM2_KEY = 'notaviva_flashcards_sm2_v1';

export function loadAllFlashcardSm2(): Record<string, FlashcardSm2State> {
  try {
    const raw = localStorage.getItem(SM2_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, FlashcardSm2State>;
  } catch {
    return {};
  }
}

export function getFlashcardSm2(cardId: string): FlashcardSm2State {
  const all = loadAllFlashcardSm2();
  return (
    all[cardId] ?? {
      intervalDays: 0,
      repetitions: 0,
      easeFactor: 2.5,
      nextReviewAt: new Date(0).toISOString(),
    }
  );
}

/**
 * SM-2 rating qualities:
 * 1 = Errei (reset)
 * 3 = Difícil
 * 4 = Bom
 * 5 = Fácil
 */
export function computeSm2Next(current: FlashcardSm2State, quality: 1 | 3 | 4 | 5): FlashcardSm2State {
  let { repetitions, intervalDays, easeFactor } = current;
  if (quality < 3) {
    repetitions = 0;
    intervalDays = 0;
  } else {
    if (repetitions === 0) intervalDays = 1;
    else if (repetitions === 1) intervalDays = 6;
    else intervalDays = Math.round(intervalDays * easeFactor);
    if (quality === 3) intervalDays = Math.max(1, Math.round(intervalDays * 0.8));
    if (quality === 5) intervalDays = Math.max(2, Math.round(intervalDays * 1.3));
    repetitions += 1;
  }
  easeFactor = Math.max(
    1.3,
    easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
  );
  const next = new Date();
  if (intervalDays > 0) {
    next.setDate(next.getDate() + intervalDays);
  } else {
    next.setMinutes(next.getMinutes() + 5);
  }
  return {
    intervalDays,
    repetitions,
    easeFactor: Number(easeFactor.toFixed(2)),
    nextReviewAt: next.toISOString(),
    lastQuality: quality,
  };
}

export function reviewFlashcardSm2(cardId: string, quality: 1 | 3 | 4 | 5): FlashcardSm2State {
  const all = loadAllFlashcardSm2();
  const next = computeSm2Next(
    all[cardId] ?? {
      intervalDays: 0,
      repetitions: 0,
      easeFactor: 2.5,
      nextReviewAt: new Date(0).toISOString(),
    },
    quality
  );
  all[cardId] = next;
  try {
    localStorage.setItem(SM2_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
}

export function formatSm2IntervalLabel(days: number): string {
  if (days <= 0) return 'Agora (<10m)';
  if (days === 1) return '1 dia';
  if (days < 30) return `${days} dias`;
  const months = Math.round(days / 30);
  return `${months} ${months === 1 ? 'mês' : 'meses'}`;
}

// ---------- 2. Offline Web Audio Ambient Focus Synthesizer ----------

export type AmbientSoundType = 'none' | 'rain' | 'white' | 'brown' | 'wind';

let ambientCtx: AudioContext | null = null;
let ambientSource: AudioBufferSourceNode | null = null;
let ambientGain: GainNode | null = null;
let ambientFilter: BiquadFilterNode | null = null;
let currentAmbientType: AmbientSoundType = 'none';

export function getActiveAmbientSound(): AmbientSoundType {
  return currentAmbientType;
}

export function stopAmbientSound(): void {
  try {
    ambientSource?.stop();
    ambientSource?.disconnect();
    ambientFilter?.disconnect();
    ambientGain?.disconnect();
  } catch {
    // ignore
  }
  ambientSource = null;
  ambientFilter = null;
  ambientGain = null;
  currentAmbientType = 'none';
}

export function setAmbientVolume(volume: number): void {
  if (ambientGain && ambientCtx) {
    ambientGain.gain.setTargetAtTime(Math.max(0, Math.min(0.4, volume)), ambientCtx.currentTime, 0.05);
  }
}

export function startAmbientSound(type: AmbientSoundType, volume = 0.16): void {
  stopAmbientSound();
  if (type === 'none' || typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    if (!ambientCtx || ambientCtx.state === 'closed') {
      ambientCtx = new AudioCtx();
    }
    if (ambientCtx.state === 'suspended') {
      void ambientCtx.resume();
    }
    const sampleRate = ambientCtx.sampleRate;
    const bufferSize = sampleRate * 4;
    const buffer = ambientCtx.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);

    let lastOut = 0;
    for (let i = 0; i < bufferSize; i += 1) {
      const white = Math.random() * 2 - 1;
      if (type === 'brown' || type === 'wind') {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.2;
      } else if (type === 'rain') {
        lastOut = (lastOut + 0.06 * white) / 1.06;
        data[i] = lastOut * 1.9 + (Math.random() > 0.992 ? white * 0.45 : 0);
      } else {
        data[i] = white * 0.45;
      }
    }

    const src = ambientCtx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ambientCtx.createBiquadFilter();
    filter.type = type === 'white' ? 'lowpass' : type === 'wind' ? 'bandpass' : 'lowpass';
    filter.frequency.value =
      type === 'rain' ? 1400 : type === 'brown' ? 320 : type === 'wind' ? 520 : 2800;

    const gain = ambientCtx.createGain();
    gain.gain.value = Math.max(0.01, Math.min(0.35, volume));

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ambientCtx.destination);
    src.start(0);

    ambientSource = src;
    ambientFilter = filter;
    ambientGain = gain;
    currentAmbientType = type;
  } catch {
    currentAmbientType = 'none';
  }
}

// ---------- 3. Duplicate & Similar Notes Finder ----------

export interface DuplicateCluster {
  id: string;
  similarityPct: number;
  reason: string;
  notes: Note[];
}

function tokenizeNoteForSimilarity(note: Note): Set<string> {
  const txt = `${note.title || ''} ${note.contentText || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const tokens = txt.match(/[a-z0-9]{3,}/g) || [];
  return new Set(tokens.slice(0, 120));
}

export function findDuplicateNoteClusters(notes: Note[]): DuplicateCluster[] {
  const active = notes.filter((n) => !n.isTrashed && !isNoteEncryptedHtml(n.contentHtml));
  const used = new Set<string>();
  const clusters: DuplicateCluster[] = [];

  for (let i = 0; i < active.length; i += 1) {
    const a = active[i];
    if (used.has(a.id)) continue;
    const titleA = a.title.trim().toLowerCase();
    const tokA = tokenizeNoteForSimilarity(a);
    const group: Note[] = [a];
    let bestPct = 0;
    let bestReason = 'Conteúdo semelhante';

    for (let j = i + 1; j < active.length; j += 1) {
      const b = active[j];
      if (used.has(b.id)) continue;
      const titleB = b.title.trim().toLowerCase();
      if (titleA && titleA.length >= 3 && titleA === titleB) {
        group.push(b);
        bestPct = Math.max(bestPct, 95);
        bestReason = 'Mesmo título';
        continue;
      }
      if (tokA.size < 4) continue;
      const tokB = tokenizeNoteForSimilarity(b);
      if (tokB.size < 4) continue;
      let overlap = 0;
      for (const t of tokA) if (tokB.has(t)) overlap += 1;
      const jaccard = overlap / Math.max(1, tokA.size + tokB.size - overlap);
      if (jaccard >= 0.48) {
        group.push(b);
        bestPct = Math.max(bestPct, Math.min(99, Math.round(jaccard * 100)));
        bestReason = 'Alta similaridade de palavras';
      }
    }

    if (group.length > 1) {
      group.forEach((n) => used.add(n.id));
      clusters.push({
        id: `dup-${a.id}`,
        similarityPct: bestPct || 80,
        reason: bestReason,
        notes: group,
      });
    }
  }
  return clusters;
}

// ---------- 4. Note Snooze & Smart Saved Folders & Pinned Mini-Tabs ----------

const SNOOZE_MAP_KEY = 'notaviva_note_snooze_until_v1';
const SMART_FOLDERS_KEY = 'notaviva_smart_folders_v1';
const PINNED_TABS_KEY = 'notaviva_pinned_minitabs_v1';

export function loadSnoozedNotesMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(SNOOZE_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, string>;
    const now = Date.now();
    const cleaned: Record<string, string> = {};
    for (const [id, until] of Object.entries(parsed)) {
      if (new Date(until).getTime() > now) cleaned[id] = until;
    }
    return cleaned;
  } catch {
    return {};
  }
}

export function snoozeNoteUntil(noteId: string, untilIso: string | null): Record<string, string> {
  const map = loadSnoozedNotesMap();
  if (!untilIso) delete map[noteId];
  else map[noteId] = untilIso;
  try {
    localStorage.setItem(SNOOZE_MAP_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
  return map;
}

export interface SmartFolder {
  id: string;
  name: string;
  query: string;
}

export function loadSmartFolders(): SmartFolder[] {
  try {
    const raw = localStorage.getItem(SMART_FOLDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSmartFolders(folders: SmartFolder[]): void {
  try {
    localStorage.setItem(SMART_FOLDERS_KEY, JSON.stringify(folders.slice(0, 15)));
  } catch {
    // ignore
  }
}

export function loadPinnedMiniTabs(): string[] {
  try {
    const raw = localStorage.getItem(PINNED_TABS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 3) : [];
  } catch {
    return [];
  }
}

export function savePinnedMiniTabs(ids: string[]): void {
  try {
    localStorage.setItem(PINNED_TABS_KEY, JSON.stringify(ids.slice(0, 3)));
  } catch {
    // ignore
  }
}

// ---------- 5. Daily Writing Goal & Streak + Time Tracker + Emergency Draft ----------

const STREAK_KEY = 'notaviva_daily_writing_streak_v1';
const TIME_MAP_KEY = 'notaviva_note_time_seconds_v1';
const LEGACY_DRAFT_KEY = 'notaviva_emergency_draft_v1';
const DRAFTS_MAP_KEY = 'notaviva_emergency_drafts_v2';

export interface DailyWritingTracker {
  dailyGoal: number;
  streakDays: number;
  lastGoalDate: string; // YYYY-MM-DD
  todayDate: string;
  todayWordsAdded: number;
}

function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function loadDailyWritingTracker(): DailyWritingTracker {
  const today = todayYmd();
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DailyWritingTracker;
      if (parsed.todayDate !== today) {
        return {
          dailyGoal: parsed.dailyGoal || 300,
          streakDays: parsed.streakDays || 0,
          lastGoalDate: parsed.lastGoalDate || '',
          todayDate: today,
          todayWordsAdded: 0,
        };
      }
      return parsed;
    }
  } catch {
    // ignore
  }
  return {
    dailyGoal: 300,
    streakDays: 0,
    lastGoalDate: '',
    todayDate: today,
    todayWordsAdded: 0,
  };
}

export function saveDailyWritingTracker(tracker: DailyWritingTracker): void {
  try {
    localStorage.setItem(STREAK_KEY, JSON.stringify(tracker));
  } catch {
    // ignore
  }
}

export function recordWordsWrittenDelta(deltaWords: number): DailyWritingTracker {
  const t = loadDailyWritingTracker();
  if (deltaWords <= 0) return t;
  t.todayWordsAdded += deltaWords;
  if (t.todayWordsAdded >= t.dailyGoal && t.lastGoalDate !== t.todayDate) {
    const yest = new Date();
    yest.setDate(yest.getDate() - 1);
    const yestStr = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;
    t.streakDays = t.lastGoalDate === yestStr ? t.streakDays + 1 : 1;
    t.lastGoalDate = t.todayDate;
  }
  saveDailyWritingTracker(t);
  return t;
}

export function loadNoteTimeMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(TIME_MAP_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, number>;
  } catch {
    return {};
  }
}

export function incrementNoteTimeSeconds(noteId: string, deltaSec: number): Record<string, number> {
  const map = loadNoteTimeMap();
  map[noteId] = (map[noteId] || 0) + deltaSec;
  try {
    localStorage.setItem(TIME_MAP_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
  return map;
}

export interface EmergencyDraft {
  noteId: string;
  title: string;
  contentHtml: string;
  savedAt: string;
}

function readDraftsMap(): Record<string, EmergencyDraft> {
  const map: Record<string, EmergencyDraft> = {};
  try {
    const legacyRaw = localStorage.getItem(LEGACY_DRAFT_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as EmergencyDraft;
      if (legacy?.noteId) map[legacy.noteId] = legacy;
      localStorage.removeItem(LEGACY_DRAFT_KEY);
    }
    const raw = localStorage.getItem(DRAFTS_MAP_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, EmergencyDraft>;
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (v?.noteId) map[k] = v;
        }
      }
    }
  } catch {
    // ignore
  }
  return map;
}

function writeDraftsMap(map: Record<string, EmergencyDraft>): void {
  try {
    const sorted = Object.values(map)
      .sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''))
      .slice(0, 6);
    if (sorted.length === 0) {
      localStorage.removeItem(DRAFTS_MAP_KEY);
      return;
    }
    const trimmed: Record<string, EmergencyDraft> = {};
    for (const d of sorted) trimmed[d.noteId] = d;
    localStorage.setItem(DRAFTS_MAP_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore
  }
}

export function saveEmergencyDraft(draft: EmergencyDraft): void {
  if (!draft?.noteId) return;
  const map = readDraftsMap();
  map[draft.noteId] = draft;
  writeDraftsMap(map);
}

export function loadAllEmergencyDrafts(): EmergencyDraft[] {
  return Object.values(readDraftsMap()).sort((a, b) =>
    (b.savedAt || '').localeCompare(a.savedAt || '')
  );
}

export function loadEmergencyDraft(noteId?: string): EmergencyDraft | null {
  const map = readDraftsMap();
  if (noteId) {
    return map[noteId] ?? null;
  }
  const latest = Object.values(map).sort((a, b) =>
    (b.savedAt || '').localeCompare(a.savedAt || '')
  )[0];
  return latest ?? null;
}

export function clearEmergencyDraft(noteId?: string): void {
  try {
    localStorage.removeItem(LEGACY_DRAFT_KEY);
    if (!noteId) {
      localStorage.removeItem(DRAFTS_MAP_KEY);
      return;
    }
    const map = readDraftsMap();
    if (noteId in map) {
      delete map[noteId];
      writeDraftsMap(map);
    }
  } catch {
    // ignore
  }
}

// ---------- 6. Custom Keyboard Shortcuts & UI Language Toggle ----------

export interface CustomShortcutMap {
  newNote: string; // e.g. "alt+c"
  quickCapture: string; // e.g. "alt+n"
  remindersHub: string; // e.g. "ctrl+shift+r"
  findReplace: string; // e.g. "ctrl+h"
}

const SHORTCUTS_KEY = 'notaviva_custom_shortcuts_v1';
const LAST_BACKUP_KEY = 'notaviva_last_backup_at_v1';
const LOCALE_KEY = 'notaviva_ui_locale_v1';

export function loadCustomShortcuts(): CustomShortcutMap {
  try {
    const raw = localStorage.getItem(SHORTCUTS_KEY);
    if (raw) {
      return {
        newNote: 'ctrl+shift+n',
        quickCapture: 'alt+n',
        remindersHub: 'ctrl+shift+r',
        findReplace: 'ctrl+h',
        ...JSON.parse(raw),
      };
    }
  } catch {
    // ignore
  }
  return {
    newNote: 'ctrl+shift+n',
    quickCapture: 'alt+n',
    remindersHub: 'ctrl+shift+r',
    findReplace: 'ctrl+h',
  };
}

export function saveCustomShortcuts(map: CustomShortcutMap): void {
  try {
    localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function matchesShortcutEvent(e: KeyboardEvent, combo: string): boolean {
  const parts = combo.toLowerCase().split('+').map((s) => s.trim());
  const key = parts[parts.length - 1];
  const needCtrl = parts.includes('ctrl');
  const needShift = parts.includes('shift');
  const needAlt = parts.includes('alt');
  return (
    (e.ctrlKey || e.metaKey) === needCtrl &&
    e.shiftKey === needShift &&
    e.altKey === needAlt &&
    e.key.toLowerCase() === key
  );
}

export type UiLocale = 'pt-BR' | 'en';

export function loadUiLocale(): UiLocale {
  try {
    return localStorage.getItem(LOCALE_KEY) === 'en' ? 'en' : 'pt-BR';
  } catch {
    return 'pt-BR';
  }
}

export function saveUiLocale(loc: UiLocale): void {
  try {
    localStorage.setItem(LOCALE_KEY, loc);
  } catch {
    // ignore
  }
}

export function uiText(locale: UiLocale, pt: string, en: string): string {
  return locale === 'en' ? en : pt;
}

// ---------- 7. Security Audit & 30-day Backup Alert ----------

export interface BrokenInternalLinkItem {
  sourceNote: Note;
  missingTargetId: string;
}

export interface VaultSecurityAuditReport {
  hasPin: boolean;
  hasBiometric: boolean;
  encryptedNotesCount: number;
  privateNotebooksCount: number;
  unencryptedSensitiveNotes: Note[];
  brokenLinks: BrokenInternalLinkItem[];
  emptyNotes: Note[];
  untaggedCount: number;
  daysSinceBackup: number | null;
  backupOverdue: boolean;
  score: number;
}

export function markBackupCompleted(): void {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString());
  } catch {
    // ignore
  }
}

export function getDaysSinceLastBackup(): number | null {
  try {
    const raw = localStorage.getItem(LAST_BACKUP_KEY);
    if (!raw) return null;
    const diff = Date.now() - new Date(raw).getTime();
    return Number.isFinite(diff) ? Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24))) : null;
  } catch {
    return null;
  }
}

export function isBackupOverdue(): boolean {
  const days = getDaysSinceLastBackup();
  return days === null || days >= 30;
}

export function buildVaultAuditReport(notes: Note[], notebooks: Notebook[]): VaultSecurityAuditReport {
  const hasPin = hasPrivacyPin();
  const hasBiometric = hasBiometricEnrollment();

  const activeNotes = notes.filter((n) => !n.isTrashed);
  const activeIds = new Set(activeNotes.map((n) => n.id));

  let encryptedNotesCount = 0;
  let untaggedCount = 0;
  const unencryptedSensitiveNotes: Note[] = [];
  const brokenLinks: BrokenInternalLinkItem[] = [];
  const emptyNotes: Note[] = [];
  const sensitivePattern = /\b(senha|password|token|api[_\s-]?key|chave\s+privada|cpf|cart[aã]o\s+de\s+cr[eé]dito|cvv|pin)\b/i;

  for (const n of activeNotes) {
    if (n.tags.length === 0) untaggedCount += 1;

    if (isNoteEncryptedHtml(n.contentHtml)) {
      encryptedNotesCount += 1;
      continue;
    }

    const htmlLower = (n.contentHtml || '').toLowerCase();
    const hasRichMedia =
      n.hasChecklist ||
      htmlLower.includes('<img') ||
      htmlLower.includes('<audio') ||
      htmlLower.includes('<video') ||
      htmlLower.includes('<table');
    if (!n.contentText.trim() && !hasRichMedia) {
      emptyNotes.push(n);
    }

    const text = `${n.title} ${htmlToPlainText(n.contentHtml)}`;
    if (sensitivePattern.test(text)) {
      unencryptedSensitiveNotes.push(n);
    }

    const matches = (n.contentHtml || '').matchAll(
      /data-note-id="([^"]+)"|#nv-note:([a-zA-Z0-9_-]+)/g
    );
    const seenMissingForSource = new Set<string>();
    for (const m of matches) {
      const targetId = m[1] || m[2];
      if (targetId && !activeIds.has(targetId) && !seenMissingForSource.has(targetId)) {
        seenMissingForSource.add(targetId);
        brokenLinks.push({ sourceNote: n, missingTargetId: targetId });
      }
    }
  }

  const privateNotebooksCount = notebooks.filter((nb) => nb.isPrivate).length;
  const daysSinceBackup = getDaysSinceLastBackup();
  const backupOverdue = daysSinceBackup === null || daysSinceBackup >= 30;
  let score = 40;
  if (hasPin) score += 25;
  if (hasBiometric) score += 10;
  if (!backupOverdue) score += 15;
  if (unencryptedSensitiveNotes.length === 0) score += 10;

  return {
    hasPin,
    hasBiometric,
    encryptedNotesCount,
    privateNotebooksCount,
    unencryptedSensitiveNotes: unencryptedSensitiveNotes.slice(0, 12),
    brokenLinks: brokenLinks.slice(0, 20),
    emptyNotes: emptyNotes.slice(0, 15),
    untaggedCount,
    daysSinceBackup,
    backupOverdue,
    score: Math.min(100, score),
  };
}

// ---------- 8. Executive Notebook Index & Today Activity Timeline ----------

export function buildNotebookExecutiveIndexHtml(notebook: Notebook, notes: Note[]): string {
  const items = notes
    .filter((n) => n.notebookId === notebook.id && !n.isTrashed && !n.isArchived)
    .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || b.updatedAt.localeCompare(a.updatedAt));
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const rows = items
    .map(
      (n) =>
        `<li><a href="#nv-note:${n.id}" data-note-id="${n.id}">${n.icon || '📄'} ${esc(
          n.title.trim() || 'Nota sem título'
        )}</a> <span style="opacity:0.65">(${n.dueDate ? `Prazo ${n.dueDate}` : new Date(n.updatedAt).toLocaleDateString('pt-BR')})</span></li>`
    )
    .join('');

  return `<h2>📚 Índice Executivo: ${esc(notebook.name)}</h2><p>${items.length} nota(s) ativa(s) compilada(s) automaticamente em ${new Date().toLocaleDateString('pt-BR')}.</p><ul>${rows || '<li>Nenhuma nota ainda.</li>'}</ul><p><br></p>`;
}
