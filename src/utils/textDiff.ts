export interface DiffSegment {
  type: 'equal' | 'add' | 'remove';
  text: string;
}

function tokenizeWordsAndSpaces(text: string): string[] {
  const normalized = (text || '').replace(/\r\n/g, '\n');
  if (!normalized) return [];
  return normalized.match(/\S+|\s+/g) || [normalized];
}

/**
 * Computes a fast word-level diff between `oldText` (snapshot) and `newText` (current note),
 * merging consecutive segments of the same type for clean rendering.
 */
export function computeWordDiff(oldText: string, newText: string): {
  segments: DiffSegment[];
  addedWords: number;
  removedWords: number;
} {
  const a = tokenizeWordsAndSpaces(oldText);
  const b = tokenizeWordsAndSpaces(newText);

  // Guard huge notes against quadratic DP memory spikes by switching to line-level diff above 900 tokens
  if (a.length * b.length > 350000) {
    return computeLineDiff(oldText, newText);
  }

  const m = a.length;
  const n = b.length;
  const dp: Int32Array[] = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    const row = dp[i];
    const nextRow = dp[i + 1];
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        row[j] = 1 + nextRow[j + 1];
      } else {
        row[j] = nextRow[j] >= row[j + 1] ? nextRow[j] : row[j + 1];
      }
    }
  }

  const raw: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ type: 'equal', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ type: 'remove', text: a[i] });
      i++;
    } else {
      raw.push({ type: 'add', text: b[j] });
      j++;
    }
  }
  while (i < m) {
    raw.push({ type: 'remove', text: a[i] });
    i++;
  }
  while (j < n) {
    raw.push({ type: 'add', text: b[j] });
    j++;
  }

  return mergeDiffSegments(raw);
}

function computeLineDiff(oldText: string, newText: string): {
  segments: DiffSegment[];
  addedWords: number;
  removedWords: number;
} {
  const a = (oldText || '').split(/\r?\n/);
  const b = (newText || '').split(/\r?\n/);
  const m = a.length;
  const n = b.length;
  const dp: Int32Array[] = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const raw: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ type: 'equal', text: `${a[i]}\n` });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ type: 'remove', text: `${a[i]}\n` });
      i++;
    } else {
      raw.push({ type: 'add', text: `${b[j]}\n` });
      j++;
    }
  }
  while (i < m) {
    raw.push({ type: 'remove', text: `${a[i]}\n` });
    i++;
  }
  while (j < n) {
    raw.push({ type: 'add', text: `${b[j]}\n` });
    j++;
  }
  return mergeDiffSegments(raw);
}

function mergeDiffSegments(raw: DiffSegment[]): {
  segments: DiffSegment[];
  addedWords: number;
  removedWords: number;
} {
  const segments: DiffSegment[] = [];
  let addedWords = 0;
  let removedWords = 0;

  for (const seg of raw) {
    if (!seg.text) continue;
    if (seg.type === 'add' && seg.text.trim()) {
      addedWords += seg.text.trim().split(/\s+/).length;
    } else if (seg.type === 'remove' && seg.text.trim()) {
      removedWords += seg.text.trim().split(/\s+/).length;
    }
    const last = segments[segments.length - 1];
    if (last && last.type === seg.type) {
      last.text += seg.text;
    } else {
      segments.push({ ...seg });
    }
  }

  return { segments, addedWords, removedWords };
}
