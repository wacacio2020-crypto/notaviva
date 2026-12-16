import { sanitizeHtml } from './noteHelpers';

export interface SnippetItem {
  id: string;
  name: string;
  shortcut: string;
  html: string;
}

const SNIPPETS_KEY = 'notaviva_snippets_v1';

const DEFAULT_SNIPPETS: SnippetItem[] = [
  {
    id: 'snip-reuniao',
    name: 'Ata Rápida de Reunião',
    shortcut: 'ata',
    html: '<h3>Ata de Reunião</h3><p><strong>Participantes:</strong> </p><ul><li>Decisão principal: </li><li>Próximos passos: </li></ul>',
  },
  {
    id: 'snip-checklist-viagem',
    name: 'Checklist Essencial de Viagem',
    shortcut: 'viagem',
    html: '<h3>Checklist de Viagem</h3><div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Documentos e carregadores</span></div><div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Reservas confirmadas</span></div>',
  },
  {
    id: 'snip-assinatura',
    name: 'Assinatura Profissional',
    shortcut: 'ass',
    html: '<p>Atenciosamente,<br><strong>Equipe NotaViva</strong></p>',
  },
];

export function loadSnippets(): SnippetItem[] {
  try {
    const raw = localStorage.getItem(SNIPPETS_KEY);
    if (!raw) return DEFAULT_SNIPPETS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as SnippetItem[]) : DEFAULT_SNIPPETS;
  } catch {
    return DEFAULT_SNIPPETS;
  }
}

export function saveSnippets(items: SnippetItem[]): void {
  try {
    localStorage.setItem(SNIPPETS_KEY, JSON.stringify(items.slice(0, 60)));
  } catch {
    // Ignore storage issues
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Converts pasted TSV (Excel / LibreOffice Calc) into clean editable HTML table.
 */
export function parseTabularTextToHtml(rawText: string): string | null {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2 || lines.length > 150) return null;

  const hasTabs = lines.every((l) => l.includes('\t'));
  if (!hasTabs) return null;

  const rows = lines.map((l) => l.split('\t').slice(0, 20));
  const maxCols = Math.max(...rows.map((r) => r.length));
  if (maxCols < 2) return null;

  const head = rows[0];
  const thead = `<thead><tr>${Array.from({ length: maxCols }, (_, i) => `<th>${escapeHtml((head[i] || '').trim())}</th>`).join('')}</tr></thead>`;
  const tbody = `<tbody>${rows
    .slice(1)
    .map(
      (r) =>
        `<tr>${Array.from({ length: maxCols }, (_, i) => `<td>${escapeHtml((r[i] || '').trim()) || '<br>'}</td>`).join('')}</tr>`
    )
    .join('')}</tbody>`;

  return sanitizeHtml(`<table>${thead}${tbody}</table><p><br></p>`);
}

function parsePtBrNumber(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/[R$€%\s]/g, '')
    .replace(/\.(?=\d{3}(?:[,\s]|$))/g, '')
    .replace(',', '.');
  if (!cleaned || !/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function computeTableColumnStats(
  table: HTMLTableElement,
  colIdx: number
): { count: number; sum: number; avg: number } | null {
  const rows = Array.from(table.querySelectorAll('tbody tr'));
  const targetRows = rows.length > 0 ? rows : Array.from(table.querySelectorAll('tr')).slice(1);
  const nums: number[] = [];
  for (const tr of targetRows) {
    const cell = tr.children[colIdx];
    if (!cell) continue;
    const val = parsePtBrNumber(cell.textContent || '');
    if (val !== null) nums.push(val);
  }
  if (nums.length === 0) return null;
  const sum = nums.reduce((a, b) => a + b, 0);
  return { count: nums.length, sum, avg: sum / nums.length };
}

export function sortTableRowsByColumn(
  table: HTMLTableElement,
  colIdx: number,
  dir: 'asc' | 'desc'
): void {
  const tbody = table.querySelector('tbody');
  const rows = tbody
    ? Array.from(tbody.querySelectorAll('tr'))
    : Array.from(table.querySelectorAll('tr')).slice(1);
  if (rows.length < 2) return;

  const sorted = [...rows].sort((a, b) => {
    const ta = (a.children[colIdx]?.textContent || '').trim();
    const tb = (b.children[colIdx]?.textContent || '').trim();
    const na = parsePtBrNumber(ta);
    const nb = parsePtBrNumber(tb);
    let cmp = 0;
    if (na !== null && nb !== null) {
      cmp = na - nb;
    } else {
      cmp = ta.localeCompare(tb, 'pt-BR', { numeric: true, sensitivity: 'base' });
    }
    return dir === 'asc' ? cmp : -cmp;
  });

  const parent = tbody || table;
  for (const row of sorted) {
    parent.appendChild(row);
  }
}

export function filterTableRows(table: HTMLTableElement, query: string): number {
  const tbody = table.querySelector('tbody');
  const rows = tbody
    ? Array.from(tbody.querySelectorAll('tr'))
    : Array.from(table.querySelectorAll('tr')).slice(1);
  const needle = query.trim().toLowerCase();
  let visible = 0;
  for (const row of rows) {
    const match = !needle || (row.textContent || '').toLowerCase().includes(needle);
    (row as HTMLElement).style.display = match ? '' : 'none';
    if (match) visible += 1;
  }
  return visible;
}

export function tableElementToCsv(table: HTMLTableElement): string {
  const rows = Array.from(table.querySelectorAll('tr'));
  return rows
    .map((tr) =>
      Array.from(tr.children)
        .map((cell) => `"${(cell.textContent || '').trim().replace(/"/g, '""')}"`)
        .join(';')
    )
    .join('\r\n');
}

export function convertTableToListHtml(table: HTMLTableElement): string {
  const headers = Array.from(table.querySelectorAll('thead th, tr:first-child th, tr:first-child td')).map(
    (c) => (c.textContent || '').trim()
  );
  const tbodyRows = Array.from(table.querySelectorAll('tbody tr'));
  const dataRows = tbodyRows.length > 0 ? tbodyRows : Array.from(table.querySelectorAll('tr')).slice(1);
  const items = dataRows
    .map((tr) => {
      const cells = Array.from(tr.children).map((c, idx) => {
        const txt = (c.textContent || '').trim();
        const hdr = headers[idx];
        return hdr && txt ? `<strong>${escapeHtml(hdr)}:</strong> ${escapeHtml(txt)}` : escapeHtml(txt);
      });
      return `<li>${cells.filter(Boolean).join(' · ')}</li>`;
    })
    .filter((li) => li !== '<li></li>')
    .join('');
  return sanitizeHtml(`<ul>${items || '<li>Item</li>'}</ul><p><br></p>`);
}

export function convertListToTableHtml(listEl: HTMLUListElement | HTMLOListElement): string {
  const items = Array.from(listEl.children).filter((c) => c.tagName === 'LI');
  if (items.length === 0) return '';
  const parsedRows = items.map((li) => {
    const raw = (li.textContent || '').trim();
    if (raw.includes('·') || raw.includes('|') || raw.includes(':')) {
      const sep = raw.includes('|') ? '|' : raw.includes('·') ? '·' : ':';
      return raw.split(sep).map((s) => s.trim());
    }
    return [raw];
  });
  const cols = Math.min(6, Math.max(2, ...parsedRows.map((r) => r.length)));
  const ths = Array.from({ length: cols }, (_, i) => `<th>Coluna ${i + 1}</th>`).join('');
  const trs = parsedRows
    .map(
      (r) =>
        `<tr>${Array.from({ length: cols }, (_, i) => `<td>${escapeHtml(r[i] || '') || '<br>'}</td>`).join('')}</tr>`
    )
    .join('');
  return sanitizeHtml(`<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table><p><br></p>`);
}

export function generateChartFromTableDataUrl(
  table: HTMLTableElement,
  kind: 'bar' | 'line' | 'pie',
  labelColIdx = 0,
  valueColIdx = 1
): string | null {
  const tbodyRows = Array.from(table.querySelectorAll('tbody tr'));
  const dataRows = tbodyRows.length > 0 ? tbodyRows : Array.from(table.querySelectorAll('tr')).slice(1);
  const points: Array<{ label: string; value: number }> = [];
  for (const tr of dataRows.slice(0, 16)) {
    const label = (tr.children[labelColIdx]?.textContent || '').trim() || `Item ${points.length + 1}`;
    const rawVal = (tr.children[valueColIdx]?.textContent || '').trim();
    const num = parsePtBrNumber(rawVal);
    if (num !== null) points.push({ label: label.slice(0, 16), value: num });
  }
  if (points.length === 0) return null;

  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 380;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const palette = ['#059669', '#0284c7', '#d97706', '#e11d48', '#7c3aed', '#0d9488', '#ea580c'];
  const headerCell = table.querySelectorAll('tr:first-child th, tr:first-child td')[valueColIdx];
  const chartTitle = (headerCell?.textContent || 'Gráfico da Tabela').trim();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText(chartTitle, 28, 34);

  if (kind === 'pie') {
    const positivePts = points.filter((p) => p.value > 0);
    const total = positivePts.reduce((acc, p) => acc + p.value, 0) || 1;
    const cx = 230;
    const cy = 205;
    const radius = 125;
    let startAngle = -Math.PI / 2;

    positivePts.forEach((p, idx) => {
      const slice = (p.value / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, startAngle, startAngle + slice);
      ctx.closePath();
      ctx.fillStyle = palette[idx % palette.length];
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      startAngle += slice;
    });

    positivePts.slice(0, 9).forEach((p, idx) => {
      const ly = 72 + idx * 28;
      ctx.fillStyle = palette[idx % palette.length];
      ctx.fillRect(420, ly - 11, 14, 14);
      ctx.fillStyle = '#334155';
      ctx.font = '13px system-ui, sans-serif';
      const pct = Math.round((p.value / total) * 100);
      ctx.fillText(`${p.label}: ${p.value.toLocaleString('pt-BR')} (${pct}%)`, 444, ly);
    });
  } else {
    const padL = 62;
    const padR = 28;
    const padT = 56;
    const padB = 56;
    const plotW = canvas.width - padL - padR;
    const plotH = canvas.height - padT - padB;
    const maxVal = Math.max(1, ...points.map((p) => p.value)) * 1.1;

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g += 1) {
      const gy = padT + (plotH * g) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(canvas.width - padR, gy);
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.font = '11px system-ui, sans-serif';
      const vLabel = ((maxVal * (4 - g)) / 4).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
      ctx.fillText(vLabel, 10, gy + 4);
    }

    const slotW = plotW / points.length;
    if (kind === 'bar') {
      points.forEach((p, idx) => {
        const barW = Math.min(54, slotW * 0.62);
        const bx = padL + idx * slotW + (slotW - barW) / 2;
        const bh = Math.max(2, (Math.max(0, p.value) / maxVal) * plotH);
        const by = padT + plotH - bh;
        ctx.fillStyle = palette[idx % palette.length];
        ctx.fillRect(bx, by, barW, bh);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.fillText(p.value.toLocaleString('pt-BR', { maximumFractionDigits: 1 }), bx, by - 6);
        ctx.fillStyle = '#475569';
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillText(p.label.slice(0, 10), bx, padT + plotH + 18);
      });
    } else {
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 3;
      ctx.beginPath();
      points.forEach((p, idx) => {
        const px = padL + idx * slotW + slotW / 2;
        const py = padT + plotH - (Math.max(0, p.value) / maxVal) * plotH;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      points.forEach((p, idx) => {
        const px = padL + idx * slotW + slotW / 2;
        const py = padT + plotH - (Math.max(0, p.value) / maxVal) * plotH;
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fillStyle = '#059669';
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.fillText(p.value.toLocaleString('pt-BR', { maximumFractionDigits: 1 }), px - 10, py - 10);
        ctx.fillStyle = '#475569';
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillText(p.label.slice(0, 10), px - 18, padT + plotH + 18);
      });
    }
  }

  return canvas.toDataURL('image/png');
}

/**
 * Cleans artificial mid-sentence PDF / web copy-paste line breaks while keeping paragraphs intact.
 */
export function cleanMessyPdfWebText(rawText: string): string {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ');
  const rawParagraphs = normalized.split(/\n{2,}/);
  const cleanedParagraphs = rawParagraphs.map((block) => {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const out: string[] = [];
    for (const line of lines) {
      const isListOrHeading = /^([-*•]|\d+[.)]|#+\s)/.test(line);
      if (isListOrHeading || out.length === 0) {
        out.push(line);
      } else {
        const prev = out[out.length - 1];
        if (prev.endsWith('-')) {
          out[out.length - 1] = prev.slice(0, -1) + line;
        } else {
          out[out.length - 1] = `${prev} ${line}`;
        }
      }
    }
    return out.join('\n');
  });
  return cleanedParagraphs.filter(Boolean).join('\n\n');
}

/**
 * Safe recursive-descent math parser for inline `=expr` calculator (NO eval or Function).
 */
export function safeEvaluateMathExpression(expr: string): number | null {
  const clean = expr
    .trim()
    .replace(/,/g, '.')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\s+/g, '');
  if (!clean || !/^[0-9+\-*/().%^]+$/.test(clean) || clean.length > 80) return null;

  let pos = 0;

  function parseExpression(): number {
    let val = parseTerm();
    while (pos < clean.length) {
      const op = clean[pos];
      if (op === '+' || op === '-') {
        pos += 1;
        const rhs = parseTerm();
        val = op === '+' ? val + rhs : val - rhs;
      } else {
        break;
      }
    }
    return val;
  }

  function parseTerm(): number {
    let val = parsePower();
    while (pos < clean.length) {
      const op = clean[pos];
      if (op === '*' || op === '/' || op === '%') {
        pos += 1;
        const rhs = parsePower();
        if (op === '*') val *= rhs;
        else if (op === '/') {
          if (rhs === 0) throw new Error('div0');
          val /= rhs;
        } else {
          val %= rhs;
        }
      } else {
        break;
      }
    }
    return val;
  }

  function parsePower(): number {
    let val = parseFactor();
    if (clean[pos] === '^') {
      pos += 1;
      val = Math.pow(val, parsePower());
    }
    return val;
  }

  function parseFactor(): number {
    if (clean[pos] === '+') {
      pos += 1;
      return parseFactor();
    }
    if (clean[pos] === '-') {
      pos += 1;
      return -parseFactor();
    }
    if (clean[pos] === '(') {
      pos += 1;
      const inner = parseExpression();
      if (clean[pos] !== ')') throw new Error('paren');
      pos += 1;
      return inner;
    }
    const start = pos;
    let dots = 0;
    while (pos < clean.length && (/[0-9]/.test(clean[pos]) || clean[pos] === '.')) {
      if (clean[pos] === '.') dots += 1;
      if (dots > 1) throw new Error('num');
      pos += 1;
    }
    if (start === pos) throw new Error('nan');
    return Number(clean.slice(start, pos));
  }

  try {
    const result = parseExpression();
    if (pos !== clean.length || !Number.isFinite(result)) return null;
    return result;
  } catch {
    return null;
  }
}

export function tryEvaluateTrailingEquation(
  textBeforeCaret: string
): { matchStart: number; expr: string; formatted: string } | null {
  const m = textBeforeCaret.match(/=([0-9+\-*/().%^\s,×÷]{2,64})$/);
  if (!m) return null;
  const val = safeEvaluateMathExpression(m[1]);
  if (val === null) return null;
  const formatted = Number.isInteger(val)
    ? val.toLocaleString('pt-BR')
    : val.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
  return {
    matchStart: textBeforeCaret.length - m[0].length,
    expr: m[1].trim(),
    formatted,
  };
}

export function transformTextCase(text: string, mode: 'upper' | 'lower' | 'title'): string {
  if (mode === 'upper') return text.toUpperCase();
  if (mode === 'lower') return text.toLowerCase();
  return text.toLowerCase().replace(/(^|\s)([a-zà-öø-ÿ])/g, (_, sp, ch: string) => sp + ch.toUpperCase());
}

export function toggleHeadingAutoNumbering(container: HTMLElement): boolean {
  const headings = Array.from(container.querySelectorAll('h1, h2, h3'));
  if (headings.length === 0) return false;

  const alreadyNumbered = headings.some((h) => /^\d+(?:\.\d+)*\.\s/.test((h.textContent || '').trim()));
  let c1 = 0;
  let c2 = 0;
  let c3 = 0;

  for (const h of headings) {
    const stripped = (h.textContent || '').replace(/^\d+(?:\.\d+)*\.\s+/, '').trim();
    if (!stripped) continue;
    if (alreadyNumbered) {
      h.textContent = stripped;
    } else {
      if (h.tagName === 'H1') {
        c1 += 1;
        c2 = 0;
        c3 = 0;
        h.textContent = `${c1}. ${stripped}`;
      } else if (h.tagName === 'H2') {
        if (c1 === 0) c1 = 1;
        c2 += 1;
        c3 = 0;
        h.textContent = `${c1}.${c2}. ${stripped}`;
      } else {
        if (c1 === 0) c1 = 1;
        if (c2 === 0) c2 = 1;
        c3 += 1;
        h.textContent = `${c1}.${c2}.${c3}. ${stripped}`;
      }
    }
  }
  return !alreadyNumbered;
}

export interface ClarityReport {
  words: number;
  sentences: number;
  avgWordsPerSentence: number;
  longSentences: string[];
  score: number;
  summary: string;
}

export function analyzeTextClarity(plainText: string): ClarityReport {
  const clean = plainText.replace(/\s+/g, ' ').trim();
  if (!clean) {
    return {
      words: 0,
      sentences: 0,
      avgWordsPerSentence: 0,
      longSentences: [],
      score: 100,
      summary: 'Escreva algum texto para analisar clareza e legibilidade.',
    };
  }
  const sentences = clean
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const words = clean.split(/\s+/).filter(Boolean).length;
  const countS = Math.max(1, sentences.length);
  const avg = Math.round((words / countS) * 10) / 10;
  const longSentences = sentences.filter((s) => s.split(/\s+/).length >= 26).slice(0, 5);
  const penalty = Math.min(45, Math.max(0, (avg - 15) * 2) + longSentences.length * 8);
  const score = Math.max(25, Math.min(100, Math.round(100 - penalty)));
  const summary =
    score >= 80
      ? 'Texto claro, objetivo e de leitura rápida.'
      : score >= 60
        ? 'Boa legibilidade, mas alguns períodos podem ser divididos.'
        : 'Frases muito longas — considere quebrar em tópicos ou períodos menores.';

  return { words, sentences: countS, avgWordsPerSentence: avg, longSentences, score, summary };
}

export function buildTimezoneHtmlBlock(now = new Date()): string {
  const zones = [
    { city: 'São Paulo (BRT)', tz: 'America/Sao_Paulo' },
    { city: 'Lisboa / Londres', tz: 'Europe/Lisbon' },
    { city: 'Nova York (EST/EDT)', tz: 'America/New_York' },
    { city: 'UTC Global', tz: 'UTC' },
    { city: 'Tóquio (JST)', tz: 'Asia/Tokyo' },
  ];
  const rows = zones
    .map((z) => {
      const formatted = new Intl.DateTimeFormat('pt-BR', {
        timeZone: z.tz,
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(now);
      return `<tr><td><strong>${z.city}</strong></td><td>${formatted}</td></tr>`;
    })
    .join('');
  return sanitizeHtml(
    `<p><strong>🌐 Conversor de Fusos Horários</strong></p><table><thead><tr><th>Localidade</th><th>Data / Hora</th></tr></thead><tbody>${rows}</tbody></table><p><br></p>`
  );
}

export function buildSpecialTemplateHtml(kind: 'swot' | 'eisenhower' | 'habitos' | 'orcamento'): string {
  if (kind === 'swot') {
    return sanitizeHtml(
      '<h3>Análise SWOT</h3><table><thead><tr><th>Forças (Strengths)</th><th>Fraquezas (Weaknesses)</th></tr></thead><tbody><tr><td><ul><li>Ponto forte 1</li></ul></td><td><ul><li>Ponto fraco 1</li></ul></td></tr><tr><th>Oportunidades</th><th>Ameaças</th></tr><tr><td><ul><li>Oportunidade 1</li></ul></td><td><ul><li>Risco 1</li></ul></td></tr></tbody></table><p><br></p>'
    );
  }
  if (kind === 'eisenhower') {
    return sanitizeHtml(
      '<h3>Matriz de Eisenhower</h3><table><thead><tr><th>Urgente + Importante (Fazer agora)</th><th>Importante + Não Urgente (Agendar)</th></tr></thead><tbody><tr><td><ul><li>Prioridade máxima</li></ul></td><td><ul><li>Planejamento semanal</li></ul></td></tr><tr><th>Urgente + Delegável (Delegar)</th><th>Não Urgente (Eliminar)</th></tr><tr><td><ul><li>Rotinas operacionais</li></ul></td><td><ul><li>Distrações</li></ul></td></tr></tbody></table><p><br></p>'
    );
  }
  if (kind === 'habitos') {
    return sanitizeHtml(
      '<h3>Rastreador Semanal de Hábitos</h3><table><thead><tr><th>Hábito</th><th>Seg</th><th>Ter</th><th>Qua</th><th>Qui</th><th>Sex</th><th>Sáb</th><th>Dom</th></tr></thead><tbody><tr><td>Leitura / Estudo</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td></tr><tr><td>Exercício físico</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td></tr><tr><td>Hidratação / Sono</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td></tr></tbody></table><p><br></p>'
    );
  }
  return sanitizeHtml(
    '<h3>Orçamento Rápido</h3><table><thead><tr><th>Categoria / Item</th><th>Previsto (R$)</th><th>Realizado (R$)</th></tr></thead><tbody><tr><td>Moradia / Fixos</td><td>2500</td><td>2500</td></tr><tr><td>Alimentação</td><td>900</td><td>820</td></tr><tr><td>Reserva / Investimento</td><td>600</td><td>600</td></tr></tbody></table><p><br></p>'
  );
}

export function generateStrongPassword(length = 16): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?';
  const arr = new Uint32Array(length);
  crypto.getRandomValues(arr);
  return Array.from(arr, (v) => charset[v % charset.length]).join('');
}

let typewriterCtx: AudioContext | null = null;
export function playTypewriterKeyClick(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!typewriterCtx || typewriterCtx.state === 'closed') {
      typewriterCtx = new AudioCtx();
    }
    const ctx = typewriterCtx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160 + Math.random() * 40, now);
    gain.gain.setValueAtTime(0.03, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.03);
  } catch {
    // Ignore audio errors
  }
}
