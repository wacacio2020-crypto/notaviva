import type JSZip from 'jszip';
import { sanitizeHtml } from './noteHelpers';

export type MediaFormatKind =
  | 'odt'
  | 'ods'
  | 'odp'
  | 'docx'
  | 'xlsx'
  | 'epub'
  | 'pdf'
  | 'csv'
  | 'markdown'
  | 'json'
  | 'text'
  | 'image'
  | 'audio'
  | 'video'
  | 'zip'
  | 'unknown';

export interface MediaReaderTarget {
  label: string;
  src: string;
  mimeType?: string;
  sizeBytes?: number;
  noteId?: string;
  noteTitle?: string;
  file?: File;
}

export interface SpreadsheetSheet {
  name: string;
  rows: string[][];
}

export interface PresentationSlide {
  index: number;
  title: string;
  html: string;
  notesText?: string;
}

export interface ExtractedMediaImage {
  name: string;
  dataUrl: string;
}

export interface EpubChapter {
  index: number;
  title: string;
  html: string;
}

export interface ZipEntrySummary {
  path: string;
  size: number;
}

export type ParsedMediaPayload =
  | { kind: 'odt'; html: string; plainText: string; extractedImages?: ExtractedMediaImage[] }
  | { kind: 'ods'; sheets: SpreadsheetSheet[]; plainText: string }
  | { kind: 'odp'; slides: PresentationSlide[]; plainText: string; extractedImages?: ExtractedMediaImage[] }
  | { kind: 'docx'; html: string; plainText: string; extractedImages?: ExtractedMediaImage[] }
  | { kind: 'xlsx'; sheets: SpreadsheetSheet[]; plainText: string }
  | { kind: 'epub'; chapters: EpubChapter[]; plainText: string; extractedImages?: ExtractedMediaImage[] }
  | { kind: 'pdf'; objectUrl: string; isTempBlob: boolean }
  | { kind: 'csv'; sheets: SpreadsheetSheet[]; plainText: string }
  | { kind: 'markdown'; html: string; plainText: string }
  | { kind: 'json'; formatted: string; plainText: string }
  | { kind: 'text'; text: string; plainText: string }
  | { kind: 'image'; src: string }
  | { kind: 'audio'; src: string }
  | { kind: 'video'; src: string }
  | { kind: 'zip'; entries: ZipEntrySummary[]; totalCount: number }
  | { kind: 'unknown'; reason: string };

const MEDIA_FORMAT_LABELS: Record<MediaFormatKind, string> = {
  odt: 'Documento ODF (.odt)',
  ods: 'Planilha ODF (.ods)',
  odp: 'Apresentação ODF (.odp)',
  docx: 'Documento Word (.docx)',
  xlsx: 'Planilha Excel (.xlsx)',
  epub: 'Livro Digital (.epub)',
  pdf: 'Documento PDF',
  csv: 'Tabela CSV',
  markdown: 'Markdown (.md)',
  json: 'Dados JSON',
  text: 'Texto Simples',
  image: 'Imagem',
  audio: 'Áudio',
  video: 'Vídeo',
  zip: 'Pacote ZIP',
  unknown: 'Arquivo',
};

export function getMediaFormatLabel(kind: MediaFormatKind): string {
  return MEDIA_FORMAT_LABELS[kind];
}

export function detectMediaFormat(label: string, srcOrMime = ''): MediaFormatKind {
  const name = label.trim().toLowerCase();
  const hint = srcOrMime.trim().toLowerCase();

  if (name.endsWith('.odt') || hint.includes('opendocument.text')) return 'odt';
  if (name.endsWith('.ods') || hint.includes('opendocument.spreadsheet')) return 'ods';
  if (name.endsWith('.odp') || hint.includes('opendocument.presentation')) return 'odp';
  if (name.endsWith('.docx') || hint.includes('wordprocessingml.document')) return 'docx';
  if (name.endsWith('.xlsx') || hint.includes('spreadsheetml.sheet')) return 'xlsx';
  if (name.endsWith('.epub') || hint.includes('epub+zip')) return 'epub';
  if (name.endsWith('.pdf') || hint.startsWith('data:application/pdf') || hint === 'application/pdf') {
    return 'pdf';
  }
  if (name.endsWith('.csv') || hint.startsWith('data:text/csv') || hint === 'text/csv') return 'csv';
  if (name.endsWith('.md') || name.endsWith('.markdown') || hint.startsWith('data:text/markdown')) {
    return 'markdown';
  }
  if (name.endsWith('.json') || hint.startsWith('data:application/json') || hint === 'application/json') {
    return 'json';
  }
  if (
    name.endsWith('.txt') ||
    name.endsWith('.log') ||
    hint.startsWith('data:text/plain') ||
    hint === 'text/plain'
  ) {
    return 'text';
  }
  if (
    /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(name) ||
    hint.startsWith('data:image/') ||
    hint.startsWith('image/')
  ) {
    return 'image';
  }
  if (
    /\.(mp3|wav|ogg|m4a|flac|aac|opus)$/i.test(name) ||
    hint.startsWith('data:audio/') ||
    hint.startsWith('audio/')
  ) {
    return 'audio';
  }
  if (
    /\.(mp4|webm|mov|ogv|mkv|m4v)$/i.test(name) ||
    hint.startsWith('data:video/') ||
    hint.startsWith('video/')
  ) {
    return 'video';
  }
  if (name.endsWith('.zip') || hint.startsWith('data:application/zip') || hint === 'application/zip') {
    return 'zip';
  }
  return 'unknown';
}

export function formatBytesCompact(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function dataUrlToBytes(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  if (!dataUrl.startsWith('data:')) return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(5, commaIdx);
  const mime = header.split(';')[0] || 'application/octet-stream';
  const payload = dataUrl.slice(commaIdx + 1);
  if (header.includes(';base64')) {
    return { mime, bytes: base64ToUint8Array(payload) };
  }
  const decoded = decodeURIComponent(payload);
  return { mime, bytes: new TextEncoder().encode(decoded) };
}

async function resolveTargetBuffer(target: MediaReaderTarget): Promise<ArrayBuffer> {
  if (target.file) {
    return target.file.arrayBuffer();
  }
  const parsedData = dataUrlToBytes(target.src);
  if (parsedData) {
    return parsedData.bytes.buffer.slice(
      parsedData.bytes.byteOffset,
      parsedData.bytes.byteOffset + parsedData.bytes.byteLength
    ) as ArrayBuffer;
  }
  const res = await fetch(target.src);
  return res.arrayBuffer();
}

async function resolveTargetText(target: MediaReaderTarget): Promise<string> {
  const buf = await resolveTargetBuffer(target);
  return new TextDecoder('utf-8', { fatal: false }).decode(buf);
}

function localName(el: Element): string {
  return el.localName || el.tagName.split(':').pop() || el.tagName;
}

function getAttr(el: Element, localAttr: string): string | null {
  for (let i = 0; i < el.attributes.length; i += 1) {
    const a = el.attributes[i];
    const aLocal = a.localName || a.name.split(':').pop() || a.name;
    if (aLocal === localAttr) return a.value;
  }
  return null;
}

interface OdfTextStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
}

function parseOdfStyles(docs: Document[]): Map<string, OdfTextStyle> {
  const map = new Map<string, OdfTextStyle>();
  for (const doc of docs) {
    const styleNodes = doc.getElementsByTagName('*');
    for (let i = 0; i < styleNodes.length; i += 1) {
      const node = styleNodes[i];
      if (localName(node) !== 'style') continue;
      const styleName = getAttr(node, 'name');
      if (!styleName) continue;
      const st: OdfTextStyle = {};
      const children = Array.from(node.children);
      for (const child of children) {
        if (localName(child) === 'text-properties') {
          const fw = getAttr(child, 'font-weight');
          const fs = getAttr(child, 'font-style');
          const ul = getAttr(child, 'text-underline-style');
          const lt = getAttr(child, 'text-line-through-style');
          const col = getAttr(child, 'color');
          if (fw === 'bold' || fw === '700' || fw === '800' || fw === '600') st.bold = true;
          if (fs === 'italic' || fs === 'oblique') st.italic = true;
          if (ul && ul !== 'none') st.underline = true;
          if (lt && lt !== 'none') st.strike = true;
          if (col && /^#[0-9a-f]{3,6}$/i.test(col)) st.color = col;
        }
      }
      if (st.bold || st.italic || st.underline || st.strike || st.color) {
        map.set(styleName, st);
      }
    }
  }
  return map;
}

function wrapWithOdfStyle(innerHtml: string, style?: OdfTextStyle): string {
  if (!style || !innerHtml) return innerHtml;
  let out = innerHtml;
  if (style.bold) out = `<strong>${out}</strong>`;
  if (style.italic) out = `<em>${out}</em>`;
  if (style.underline) out = `<u>${out}</u>`;
  if (style.strike) out = `<s>${out}</s>`;
  return out;
}

async function loadZipImagesMap(zip: JSZip): Promise<Map<string, string>> {
  const imageMap = new Map<string, string>();
  const extToMime: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
  };
  const entries = Object.values(zip.files).filter((f) => !f.dir);
  for (const entry of entries) {
    if (imageMap.size >= 24) break;
    const ext = entry.name.split('.').pop()?.toLowerCase() || '';
    const mime = extToMime[ext];
    if (!mime) continue;
    try {
      const b64 = await entry.async('base64');
      if (b64.length > 420_000) continue;
      imageMap.set(entry.name, `data:${mime};base64,${b64}`);
    } catch {
      // skip corrupt zip image entry
    }
  }
  return imageMap;
}

function imagesMapToList(map: Map<string, string>): ExtractedMediaImage[] {
  return Array.from(map.entries()).map(([path, dataUrl]) => ({
    name: path.split('/').pop() || path,
    dataUrl,
  }));
}

function renderOdfInline(
  node: Node,
  styles: Map<string, OdfTextStyle>,
  images: Map<string, string>
): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeHtml(node.textContent || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as Element;
  const tag = localName(el);

  if (tag === 'line-break') return '<br />';
  if (tag === 'tab') return '&nbsp;&nbsp;&nbsp;&nbsp;';
  if (tag === 's') {
    const count = Math.min(16, Math.max(1, Number(getAttr(el, 'c') || '1') || 1));
    return '&nbsp;'.repeat(count);
  }
  if (tag === 'image') {
    const href = (getAttr(el, 'href') || '').replace(/^\.\//, '');
    const dataSrc = images.get(href);
    if (dataSrc) {
      return `<img src="${dataSrc}" alt="Imagem do documento" style="max-width: 100%; height: auto;" />`;
    }
    return '';
  }

  const inner = Array.from(el.childNodes)
    .map((child) => renderOdfInline(child, styles, images))
    .join('');

  if (tag === 'a') {
    const href = getAttr(el, 'href') || '';
    if (/^https?:\/\//i.test(href) || /^mailto:/i.test(href)) {
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${inner || escapeHtml(href)}</a>`;
    }
    return inner;
  }

  if (tag === 'span') {
    const styleName = getAttr(el, 'style-name');
    return wrapWithOdfStyle(inner, styleName ? styles.get(styleName) : undefined);
  }

  return inner;
}

function renderOdfBlock(
  el: Element,
  styles: Map<string, OdfTextStyle>,
  images: Map<string, string>
): string {
  const tag = localName(el);

  if (tag === 'h') {
    const level = Math.min(4, Math.max(1, Number(getAttr(el, 'outline-level') || '1') || 1));
    const inner = Array.from(el.childNodes)
      .map((child) => renderOdfInline(child, styles, images))
      .join('');
    if (!inner.trim()) return '';
    return `<h${level}>${inner}</h${level}>`;
  }

  if (tag === 'p') {
    const styleName = getAttr(el, 'style-name');
    const rawInner = Array.from(el.childNodes)
      .map((child) => renderOdfInline(child, styles, images))
      .join('');
    const inner = wrapWithOdfStyle(rawInner, styleName ? styles.get(styleName) : undefined);
    if (!inner.trim()) return '<p><br /></p>';
    return `<p>${inner}</p>`;
  }

  if (tag === 'list') {
    const items = Array.from(el.children)
      .filter((c) => localName(c) === 'list-item')
      .map((li) => {
        const inner = Array.from(li.children)
          .map((child) => {
            const cTag = localName(child);
            if (cTag === 'p' || cTag === 'h') {
              return Array.from(child.childNodes)
                .map((n) => renderOdfInline(n, styles, images))
                .join('');
            }
            return renderOdfBlock(child, styles, images);
          })
          .join(' ');
        return `<li>${inner}</li>`;
      })
      .join('');
    return items ? `<ul>${items}</ul>` : '';
  }

  if (tag === 'table') {
    const rows = Array.from(el.children)
      .filter((c) => localName(c) === 'table-row' || localName(c) === 'table-header-rows')
      .flatMap((c) => (localName(c) === 'table-header-rows' ? Array.from(c.children) : [c]))
      .filter((r) => localName(r) === 'table-row');

    if (rows.length === 0) return '';
    const htmlRows = rows
      .map((row, rowIdx) => {
        const cellTag = rowIdx === 0 ? 'th' : 'td';
        const cells = Array.from(row.children)
          .filter((c) => localName(c) === 'table-cell')
          .map((cell) => {
            const content = Array.from(cell.children)
              .map((child) => renderOdfBlock(child, styles, images))
              .join('') || escapeHtml(cell.textContent || '');
            return `<${cellTag}>${content}</${cellTag}>`;
          })
          .join('');
        return `<tr>${cells}</tr>`;
      })
      .join('');
    return `<table><tbody>${htmlRows}</tbody></table>`;
  }

  if (tag === 'frame' || tag === 'text-box' || tag === 'section') {
    return Array.from(el.children)
      .map((child) => {
        const cTag = localName(child);
        if (cTag === 'image') {
          return `<p>${renderOdfInline(child, styles, images)}</p>`;
        }
        return renderOdfBlock(child, styles, images);
      })
      .join('');
  }

  return Array.from(el.children)
    .map((child) => renderOdfBlock(child, styles, images))
    .join('');
}

function htmlToTextQuick(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
}

async function parseOdtBuffer(buf: ArrayBuffer): Promise<ParsedMediaPayload> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buf);
  const contentXml = await zip.file('content.xml')?.async('string');
  if (!contentXml) {
    return { kind: 'unknown', reason: 'content.xml não encontrado dentro do arquivo .odt.' };
  }
  const stylesXml = await zip.file('styles.xml')?.async('string');
  const parser = new DOMParser();
  const contentDoc = parser.parseFromString(contentXml, 'application/xml');
  const styleDocs = [contentDoc];
  if (stylesXml) {
    styleDocs.push(parser.parseFromString(stylesXml, 'application/xml'));
  }

  const styles = parseOdfStyles(styleDocs);
  const images = await loadZipImagesMap(zip);

  const textBody = Array.from(contentDoc.getElementsByTagName('*')).find(
    (el) => localName(el) === 'text' && el.parentElement && localName(el.parentElement) === 'body'
  );
  if (!textBody) {
    return { kind: 'unknown', reason: 'Corpo de texto não encontrado no documento .odt.' };
  }

  const rawHtml = Array.from(textBody.children)
    .map((child) => renderOdfBlock(child, styles, images))
    .join('');
  const cleanHtml = sanitizeHtml(rawHtml || '<p>(Documento vazio)</p>');
  const extractedImages = imagesMapToList(images);
  return {
    kind: 'odt',
    html: cleanHtml,
    plainText: htmlToTextQuick(cleanHtml),
    extractedImages: extractedImages.length > 0 ? extractedImages : undefined,
  };
}

function normalizeGridRows(rawRows: string[][]): string[][] {
  let maxCol = 0;
  for (const row of rawRows) {
    let lastNonEmpty = -1;
    for (let c = row.length - 1; c >= 0; c -= 1) {
      if (row[c] !== '') {
        lastNonEmpty = c;
        break;
      }
    }
    if (lastNonEmpty + 1 > maxCol) maxCol = lastNonEmpty + 1;
  }
  const width = Math.max(1, Math.min(60, maxCol));
  const trimmed = rawRows
    .map((row) => {
      const next = row.slice(0, width);
      while (next.length < width) next.push('');
      return next;
    });
  while (trimmed.length > 0 && trimmed[trimmed.length - 1].every((v) => v === '')) {
    trimmed.pop();
  }
  return trimmed;
}

async function parseOdsBuffer(buf: ArrayBuffer): Promise<ParsedMediaPayload> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buf);
  const contentXml = await zip.file('content.xml')?.async('string');
  if (!contentXml) {
    return { kind: 'unknown', reason: 'content.xml não encontrado dentro da planilha .ods.' };
  }
  const doc = new DOMParser().parseFromString(contentXml, 'application/xml');
  const spreadsheetEl = Array.from(doc.getElementsByTagName('*')).find(
    (el) => localName(el) === 'spreadsheet' && el.parentElement && localName(el.parentElement) === 'body'
  );
  if (!spreadsheetEl) {
    return { kind: 'unknown', reason: 'Dados de planilha não encontrados no arquivo .ods.' };
  }

  const tables = Array.from(spreadsheetEl.children).filter((c) => localName(c) === 'table');
  const sheets: SpreadsheetSheet[] = tables.map((tbl, idx) => {
    const name = getAttr(tbl, 'name') || `Planilha ${idx + 1}`;
    const rowNodes = Array.from(tbl.children)
      .filter((c) => localName(c) === 'table-row' || localName(c) === 'table-header-rows')
      .flatMap((c) => (localName(c) === 'table-header-rows' ? Array.from(c.children) : [c]))
      .filter((r) => localName(r) === 'table-row')
      .slice(0, 600);

    const parsedRows: string[][] = [];
    for (const rNode of rowNodes) {
      const rowRepeat = Math.min(20, Math.max(1, Number(getAttr(rNode, 'number-rows-repeated') || '1') || 1));
      const cells: string[] = [];
      for (const cellNode of Array.from(rNode.children)) {
        const cTag = localName(cellNode);
        if (cTag !== 'table-cell' && cTag !== 'covered-table-cell') continue;
        const colRepeat = Math.min(
          40,
          Math.max(1, Number(getAttr(cellNode, 'number-columns-repeated') || '1') || 1)
        );
        const pTexts = Array.from(cellNode.children)
          .filter((p) => localName(p) === 'p')
          .map((p) => (p.textContent || '').trim())
          .filter(Boolean);
        const val = pTexts.length > 0 ? pTexts.join(' ') : (cellNode.textContent || '').trim();
        // Avoid expanding huge empty trailing column blocks
        const capRepeat = val === '' && cells.length > 24 ? 1 : colRepeat;
        for (let k = 0; k < capRepeat && cells.length < 60; k += 1) {
          cells.push(val);
        }
      }
      if (cells.every((c) => c === '') && rowRepeat > 3) {
        continue;
      }
      for (let r = 0; r < rowRepeat && parsedRows.length < 600; r += 1) {
        parsedRows.push([...cells]);
      }
    }

    return { name, rows: normalizeGridRows(parsedRows) };
  });

  const plainText = sheets
    .map((s) => `${s.name}\n${s.rows.map((r) => r.join(' | ')).join('\n')}`)
    .join('\n\n')
    .trim();

  return { kind: 'ods', sheets, plainText };
}

async function parseOdpBuffer(buf: ArrayBuffer): Promise<ParsedMediaPayload> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buf);
  const contentXml = await zip.file('content.xml')?.async('string');
  if (!contentXml) {
    return { kind: 'unknown', reason: 'content.xml não encontrado dentro da apresentação .odp.' };
  }
  const stylesXml = await zip.file('styles.xml')?.async('string');
  const parser = new DOMParser();
  const contentDoc = parser.parseFromString(contentXml, 'application/xml');
  const styleDocs = [contentDoc];
  if (stylesXml) styleDocs.push(parser.parseFromString(stylesXml, 'application/xml'));

  const styles = parseOdfStyles(styleDocs);
  const images = await loadZipImagesMap(zip);

  const presEl = Array.from(contentDoc.getElementsByTagName('*')).find(
    (el) => localName(el) === 'presentation' && el.parentElement && localName(el.parentElement) === 'body'
  );
  if (!presEl) {
    return { kind: 'unknown', reason: 'Slides não encontrados no arquivo .odp.' };
  }

  const pageNodes = Array.from(presEl.children).filter((c) => localName(c) === 'page');
  const slides: PresentationSlide[] = pageNodes.map((page, idx) => {
    const rawName = getAttr(page, 'name') || `Slide ${idx + 1}`;
    const bodyChildren = Array.from(page.children).filter(
      (c) => localName(c) !== 'notes'
    );
    const notesNode = Array.from(page.children).find((c) => localName(c) === 'notes');
    const slideRawHtml = bodyChildren.map((child) => renderOdfBlock(child, styles, images)).join('');
    const slideCleanHtml = sanitizeHtml(slideRawHtml || '<p>(Slide sem texto)</p>');
    const notesText = notesNode ? (notesNode.textContent || '').replace(/\s+/g, ' ').trim() : undefined;

    return {
      index: idx + 1,
      title: rawName,
      html: slideCleanHtml,
      notesText: notesText || undefined,
    };
  });

  const plainText = slides
    .map((s) => `${s.title}\n${htmlToTextQuick(s.html)}${s.notesText ? `\nNotas: ${s.notesText}` : ''}`)
    .join('\n\n');

  const extractedImages = imagesMapToList(images);
  return {
    kind: 'odp',
    slides,
    plainText,
    extractedImages: extractedImages.length > 0 ? extractedImages : undefined,
  };
}

function renderDocxParagraph(pEl: Element): string {
  const pPr = Array.from(pEl.children).find((c) => localName(c) === 'pPr');
  let headingLevel = 0;
  let isListItem = false;
  if (pPr) {
    const pStyle = Array.from(pPr.children).find((c) => localName(c) === 'pStyle');
    const styleVal = (pStyle ? getAttr(pStyle, 'val') : '') || '';
    if (/heading\s*1|title|titulo1|título\s*1/i.test(styleVal)) headingLevel = 1;
    else if (/heading\s*2|subtitle|titulo2|título\s*2/i.test(styleVal)) headingLevel = 2;
    else if (/heading\s*3|titulo3|título\s*3/i.test(styleVal)) headingLevel = 3;
    if (Array.from(pPr.children).some((c) => localName(c) === 'numPr')) {
      isListItem = true;
    }
  }

  const runsHtml = Array.from(pEl.children)
    .filter((c) => localName(c) === 'r' || localName(c) === 'hyperlink')
    .map((node) => {
      if (localName(node) === 'hyperlink') {
        const inner = Array.from(node.children)
          .filter((r) => localName(r) === 'r')
          .map((r) => renderDocxRun(r))
          .join('');
        return inner;
      }
      return renderDocxRun(node);
    })
    .join('');

  if (isListItem) return `<li>${runsHtml}</li>`;
  if (headingLevel > 0) return `<h${headingLevel}>${runsHtml}</h${headingLevel}>`;
  if (!runsHtml.trim()) return '<p><br /></p>';
  return `<p>${runsHtml}</p>`;
}

function renderDocxRun(rEl: Element): string {
  const rPr = Array.from(rEl.children).find((c) => localName(c) === 'rPr');
  let bold = false;
  let italic = false;
  let underline = false;
  let strike = false;
  if (rPr) {
    for (const prop of Array.from(rPr.children)) {
      const pn = localName(prop);
      const val = getAttr(prop, 'val');
      if (pn === 'b' && val !== '0' && val !== 'false') bold = true;
      if (pn === 'i' && val !== '0' && val !== 'false') italic = true;
      if (pn === 'u' && val !== 'none') underline = true;
      if (pn === 'strike' && val !== '0' && val !== 'false') strike = true;
    }
  }
  const inner = Array.from(rEl.children)
    .map((child) => {
      const cn = localName(child);
      if (cn === 't') return escapeHtml(child.textContent || '');
      if (cn === 'br') return '<br />';
      if (cn === 'tab') return '&nbsp;&nbsp;&nbsp;&nbsp;';
      return '';
    })
    .join('');
  return wrapWithOdfStyle(inner, { bold, italic, underline, strike });
}

async function parseDocxBuffer(buf: ArrayBuffer): Promise<ParsedMediaPayload> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buf);
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) {
    return { kind: 'unknown', reason: 'word/document.xml não encontrado no arquivo .docx.' };
  }
  const xml = new DOMParser().parseFromString(docXml, 'application/xml');
  const body = Array.from(xml.getElementsByTagName('*')).find((el) => localName(el) === 'body');
  if (!body) {
    return { kind: 'unknown', reason: 'Corpo do documento .docx não encontrado.' };
  }

  const blocks: string[] = [];
  let pendingListItems: string[] = [];
  const flushList = () => {
    if (pendingListItems.length > 0) {
      blocks.push(`<ul>${pendingListItems.join('')}</ul>`);
      pendingListItems = [];
    }
  };

  for (const child of Array.from(body.children)) {
    const tag = localName(child);
    if (tag === 'p') {
      const rendered = renderDocxParagraph(child);
      if (rendered.startsWith('<li>')) {
        pendingListItems.push(rendered);
      } else {
        flushList();
        blocks.push(rendered);
      }
    } else if (tag === 'tbl') {
      flushList();
      const rows = Array.from(child.children).filter((c) => localName(c) === 'tr');
      const tableRowsHtml = rows
        .map((tr, rIdx) => {
          const cellTag = rIdx === 0 ? 'th' : 'td';
          const cells = Array.from(tr.children)
            .filter((c) => localName(c) === 'tc')
            .map((tc) => {
              const pHtml = Array.from(tc.children)
                .filter((p) => localName(p) === 'p')
                .map((p) => renderDocxParagraph(p))
                .join('');
              return `<${cellTag}>${pHtml || ''}</${cellTag}>`;
            })
            .join('');
          return `<tr>${cells}</tr>`;
        })
        .join('');
      if (tableRowsHtml) blocks.push(`<table><tbody>${tableRowsHtml}</tbody></table>`);
    }
  }
  flushList();

  const images = await loadZipImagesMap(zip);
  const extractedImages = imagesMapToList(images);

  const cleanHtml = sanitizeHtml(blocks.join('') || '<p>(Documento Word vazio)</p>');
  return {
    kind: 'docx',
    html: cleanHtml,
    plainText: htmlToTextQuick(cleanHtml),
    extractedImages: extractedImages.length > 0 ? extractedImages : undefined,
  };
}

function resolveZipRelativePath(baseFilePath: string, relativeRef: string): string {
  const cleanRef = decodeURIComponent(relativeRef.split('#')[0].split('?')[0]).trim();
  if (!cleanRef) return '';
  if (cleanRef.startsWith('/')) return cleanRef.replace(/^\/+/, '');
  const baseParts = baseFilePath.split('/');
  baseParts.pop();
  const stack = [...baseParts];
  for (const part of cleanRef.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (stack.length > 0) stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join('/');
}

async function parseEpubBuffer(buf: ArrayBuffer): Promise<ParsedMediaPayload> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buf);
  const parser = new DOMParser();

  let opfPath = '';
  const containerXml = await zip.file('META-INF/container.xml')?.async('string');
  if (containerXml) {
    const cDoc = parser.parseFromString(containerXml, 'application/xml');
    const rf = Array.from(cDoc.getElementsByTagName('*')).find((el) => localName(el) === 'rootfile');
    opfPath = (rf ? getAttr(rf, 'full-path') : '') || '';
  }
  if (!opfPath || !zip.file(opfPath)) {
    const foundOpf = Object.keys(zip.files).find((k) => /\.opf$/i.test(k));
    if (!foundOpf) {
      return { kind: 'unknown', reason: 'Arquivo .opf não encontrado dentro do pacote EPUB.' };
    }
    opfPath = foundOpf;
  }

  const opfXml = await zip.file(opfPath)?.async('string');
  if (!opfXml) {
    return { kind: 'unknown', reason: 'Não foi possível ler o manifesto .opf deste EPUB.' };
  }
  const opfDoc = parser.parseFromString(opfXml, 'application/xml');
  const images = await loadZipImagesMap(zip);
  const extractedImages = imagesMapToList(images);

  const manifestById = new Map<string, { href: string; mediaType: string }>();
  const allItems = Array.from(opfDoc.getElementsByTagName('*')).filter((el) => localName(el) === 'item');
  for (const item of allItems) {
    const id = getAttr(item, 'id');
    const href = getAttr(item, 'href');
    const mediaType = getAttr(item, 'media-type') || '';
    if (id && href) {
      manifestById.set(id, {
        href: resolveZipRelativePath(opfPath, href),
        mediaType,
      });
    }
  }

  const spineRefs = Array.from(opfDoc.getElementsByTagName('*'))
    .filter((el) => localName(el) === 'itemref')
    .map((el) => getAttr(el, 'idref') || '')
    .filter(Boolean);

  const chapterPaths: string[] = [];
  for (const idref of spineRefs) {
    const entry = manifestById.get(idref);
    if (entry && /html|xhtml/i.test(entry.mediaType || entry.href)) {
      chapterPaths.push(entry.href);
    }
  }
  if (chapterPaths.length === 0) {
    for (const entry of manifestById.values()) {
      if (/\.(xhtml|html|htm)$/i.test(entry.href)) {
        chapterPaths.push(entry.href);
      }
    }
  }
  if (chapterPaths.length === 0) {
    return { kind: 'unknown', reason: 'Nenhum capítulo legível encontrado neste livro EPUB.' };
  }

  const chapters: EpubChapter[] = [];
  for (let i = 0; i < Math.min(45, chapterPaths.length); i += 1) {
    const path = chapterPaths[i];
    const rawHtml = await zip.file(path)?.async('string');
    if (!rawHtml) continue;
    const chDoc = parser.parseFromString(rawHtml, 'text/html');
    const body = chDoc.body;
    if (!body) continue;

    // Resolve embedded zip images inside chapter DOM
    const imgs = Array.from(body.querySelectorAll('img'));
    for (const img of imgs) {
      const src = img.getAttribute('src') || '';
      if (!src || src.startsWith('data:')) continue;
      const resolved = resolveZipRelativePath(path, src);
      const dataUrl =
        images.get(resolved) ||
        Array.from(images.entries()).find(([k]) => k.endsWith('/' + resolved.split('/').pop()))?.[1];
      if (dataUrl) {
        img.setAttribute('src', dataUrl);
      } else {
        img.remove();
      }
    }

    const headingEl = body.querySelector('h1, h2, h3');
    const titleFromHead = chDoc.querySelector('title')?.textContent?.trim();
    const chTitle =
      (headingEl?.textContent || '').replace(/\s+/g, ' ').trim() ||
      (titleFromHead && titleFromHead.length < 80 ? titleFromHead : '') ||
      `Capítulo ${chapters.length + 1}`;
    const cleanHtml = sanitizeHtml(body.innerHTML);
    if (!cleanHtml.trim() && !body.textContent?.trim()) continue;
    chapters.push({
      index: chapters.length + 1,
      title: chTitle,
      html: cleanHtml || '<p><br /></p>',
    });
  }

  if (chapters.length === 0) {
    return { kind: 'unknown', reason: 'Capítulos vazios ou formato DRM não suportado neste EPUB.' };
  }

  const plainText = chapters
    .map((c) => `${c.title}\n${htmlToTextQuick(c.html)}`)
    .join('\n\n')
    .trim();

  return {
    kind: 'epub',
    chapters,
    plainText,
    extractedImages: extractedImages.length > 0 ? extractedImages : undefined,
  };
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

async function parseXlsxBuffer(buf: ArrayBuffer): Promise<ParsedMediaPayload> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buf);
  const parser = new DOMParser();

  const sharedStrings: string[] = [];
  const ssXml = await zip.file('xl/sharedStrings.xml')?.async('string');
  if (ssXml) {
    const ssDoc = parser.parseFromString(ssXml, 'application/xml');
    const siNodes = Array.from(ssDoc.getElementsByTagName('*')).filter((el) => localName(el) === 'si');
    for (const si of siNodes) {
      const tNodes = Array.from(si.getElementsByTagName('*')).filter((el) => localName(el) === 't');
      sharedStrings.push(tNodes.map((t) => t.textContent || '').join(''));
    }
  }

  const sheetNames: string[] = [];
  const wbXml = await zip.file('xl/workbook.xml')?.async('string');
  if (wbXml) {
    const wbDoc = parser.parseFromString(wbXml, 'application/xml');
    const sNodes = Array.from(wbDoc.getElementsByTagName('*')).filter((el) => localName(el) === 'sheet');
    for (const sn of sNodes) {
      const name = getAttr(sn, 'name');
      if (name) sheetNames.push(name);
    }
  }

  const sheetFiles = Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (sheetFiles.length === 0) {
    return { kind: 'unknown', reason: 'Planilhas não encontradas dentro do arquivo .xlsx.' };
  }

  const sheets: SpreadsheetSheet[] = [];
  for (let idx = 0; idx < sheetFiles.length; idx += 1) {
    const sXml = await zip.file(sheetFiles[idx])?.async('string');
    if (!sXml) continue;
    const sDoc = parser.parseFromString(sXml, 'application/xml');
    const rowNodes = Array.from(sDoc.getElementsByTagName('*'))
      .filter((el) => localName(el) === 'row')
      .slice(0, 600);
    const rows: string[][] = [];
    for (const rNode of rowNodes) {
      const rowValues: string[] = [];
      const cells = Array.from(rNode.children).filter((c) => localName(c) === 'c');
      let fallbackCol = 0;
      for (const cNode of cells) {
        const ref = getAttr(cNode, 'r');
        const colIdx = ref ? colRefToIndex(ref) : fallbackCol;
        fallbackCol = colIdx + 1;
        if (colIdx >= 60) continue;
        while (rowValues.length <= colIdx) rowValues.push('');

        const type = getAttr(cNode, 't') || '';
        let val = '';
        if (type === 'inlineStr') {
          val = Array.from(cNode.getElementsByTagName('*'))
            .filter((n) => localName(n) === 't')
            .map((t) => t.textContent || '')
            .join('');
        } else {
          const vNode = Array.from(cNode.children).find((n) => localName(n) === 'v');
          const rawVal = vNode?.textContent || '';
          if (type === 's') {
            val = sharedStrings[Number(rawVal)] ?? rawVal;
          } else if (type === 'b') {
            val = rawVal === '1' ? 'Verdadeiro' : 'Falso';
          } else {
            val = rawVal;
          }
        }
        rowValues[colIdx] = val;
      }
      rows.push(rowValues);
    }

    sheets.push({
      name: sheetNames[idx] || `Planilha ${idx + 1}`,
      rows: normalizeGridRows(rows),
    });
  }

  const plainText = sheets
    .map((s) => `${s.name}\n${s.rows.map((r) => r.join(' | ')).join('\n')}`)
    .join('\n\n')
    .trim();

  return { kind: 'xlsx', sheets, plainText };
}

function parseCsvText(rawText: string): SpreadsheetSheet[] {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n').filter((l) => l.length > 0).slice(0, 600);
  if (lines.length === 0) return [{ name: 'CSV', rows: [] }];

  const sample = lines[0];
  const commaCount = (sample.match(/,/g) || []).length;
  const semiCount = (sample.match(/;/g) || []).length;
  const tabCount = (sample.match(/\t/g) || []).length;
  const delim = tabCount > commaCount && tabCount > semiCount ? '\t' : semiCount > commaCount ? ';' : ',';

  const rows = lines.map((line) => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delim && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  });

  return [{ name: 'Dados CSV', rows: normalizeGridRows(rows) }];
}

function markdownToSimpleHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inCode = false;
  let codeBuf: string[] = [];

  const fmtInline = (txt: string) =>
    escapeHtml(txt)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (inCode) {
        html.push(`<pre>${escapeHtml(codeBuf.join('\n'))}</pre>`);
        codeBuf = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }
    const trimmed = line.trim();
    if (!trimmed) {
      html.push('<p><br /></p>');
    } else if (/^###\s+/.test(trimmed)) {
      html.push(`<h3>${fmtInline(trimmed.replace(/^###\s+/, ''))}</h3>`);
    } else if (/^##\s+/.test(trimmed)) {
      html.push(`<h2>${fmtInline(trimmed.replace(/^##\s+/, ''))}</h2>`);
    } else if (/^#\s+/.test(trimmed)) {
      html.push(`<h1>${fmtInline(trimmed.replace(/^#\s+/, ''))}</h1>`);
    } else if (/^>\s+/.test(trimmed)) {
      html.push(`<blockquote>${fmtInline(trimmed.replace(/^>\s+/, ''))}</blockquote>`);
    } else if (/^[-*]\s+/.test(trimmed)) {
      html.push(`<ul><li>${fmtInline(trimmed.replace(/^[-*]\s+/, ''))}</li></ul>`);
    } else {
      html.push(`<p>${fmtInline(line)}</p>`);
    }
  }
  if (inCode && codeBuf.length > 0) {
    html.push(`<pre>${escapeHtml(codeBuf.join('\n'))}</pre>`);
  }
  return sanitizeHtml(html.join(''));
}

export async function parseMediaForReader(target: MediaReaderTarget): Promise<ParsedMediaPayload> {
  const kind = detectMediaFormat(target.label, target.mimeType || target.src);

  if (kind === 'image') return { kind: 'image', src: target.src };
  if (kind === 'audio') return { kind: 'audio', src: target.src };
  if (kind === 'video') return { kind: 'video', src: target.src };

  if (kind === 'pdf') {
    if (target.file) {
      return { kind: 'pdf', objectUrl: URL.createObjectURL(target.file), isTempBlob: true };
    }
    const parsedData = dataUrlToBytes(target.src);
    if (parsedData) {
      const ab = parsedData.bytes.buffer.slice(
        parsedData.bytes.byteOffset,
        parsedData.bytes.byteOffset + parsedData.bytes.byteLength
      ) as ArrayBuffer;
      const blob = new Blob([ab], { type: 'application/pdf' });
      return { kind: 'pdf', objectUrl: URL.createObjectURL(blob), isTempBlob: true };
    }
    return { kind: 'pdf', objectUrl: target.src, isTempBlob: false };
  }

  if (kind === 'odt') {
    const buf = await resolveTargetBuffer(target);
    return parseOdtBuffer(buf);
  }
  if (kind === 'ods') {
    const buf = await resolveTargetBuffer(target);
    return parseOdsBuffer(buf);
  }
  if (kind === 'odp') {
    const buf = await resolveTargetBuffer(target);
    return parseOdpBuffer(buf);
  }
  if (kind === 'docx') {
    const buf = await resolveTargetBuffer(target);
    return parseDocxBuffer(buf);
  }
  if (kind === 'xlsx') {
    const buf = await resolveTargetBuffer(target);
    return parseXlsxBuffer(buf);
  }
  if (kind === 'epub') {
    const buf = await resolveTargetBuffer(target);
    return parseEpubBuffer(buf);
  }
  if (kind === 'csv') {
    const txt = await resolveTargetText(target);
    return { kind: 'csv', sheets: parseCsvText(txt), plainText: txt };
  }
  if (kind === 'markdown') {
    const txt = await resolveTargetText(target);
    return { kind: 'markdown', html: markdownToSimpleHtml(txt), plainText: txt };
  }
  if (kind === 'json') {
    const txt = await resolveTargetText(target);
    try {
      const formatted = JSON.stringify(JSON.parse(txt), null, 2);
      return { kind: 'json', formatted, plainText: formatted };
    } catch {
      return { kind: 'json', formatted: txt, plainText: txt };
    }
  }
  if (kind === 'text') {
    const txt = await resolveTargetText(target);
    return { kind: 'text', text: txt, plainText: txt };
  }
  if (kind === 'zip') {
    const buf = await resolveTargetBuffer(target);
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(buf);
    const allEntries = Object.values(zip.files).filter((f) => !f.dir);
    const entries: ZipEntrySummary[] = await Promise.all(
      allEntries.slice(0, 150).map(async (f) => {
        const raw = (f as JSZip.JSZipObject & { _data?: { uncompressedSize?: number } })._data;
        const size = typeof raw?.uncompressedSize === 'number' ? raw.uncompressedSize : 0;
        return { path: f.name, size };
      })
    );
    return { kind: 'zip', entries, totalCount: allEntries.length };
  }

  return {
    kind: 'unknown',
    reason: 'Formato sem leitor embutido direto. Use o botão Baixar para abrir no aplicativo nativo.',
  };
}

function sheetToHtml(sheet: SpreadsheetSheet): string {
  if (sheet.rows.length === 0) return '<p>(Planilha vazia)</p>';
  const rowsHtml = sheet.rows
    .slice(0, 200)
    .map((row, rIdx) => {
      const cellTag = rIdx === 0 ? 'th' : 'td';
      const cells = row.map((v) => `<${cellTag}>${escapeHtml(v)}</${cellTag}>`).join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');
  return `<h3>${escapeHtml(sheet.name)}</h3><table><tbody>${rowsHtml}</tbody></table>`;
}

export function sheetToNoteHtml(sheet: SpreadsheetSheet): string {
  return sheetToHtml(sheet);
}

export function parsedMediaToNoteContent(
  label: string,
  payload: ParsedMediaPayload
): { title: string; contentHtml: string; contentText: string } | null {
  const cleanTitle = label.replace(/\.[^/.]+$/, '').trim() || 'Documento importado';

  if (payload.kind === 'odt' || payload.kind === 'docx' || payload.kind === 'markdown') {
    return {
      title: cleanTitle,
      contentHtml: sanitizeHtml(payload.html),
      contentText: payload.plainText,
    };
  }
  if (payload.kind === 'ods' || payload.kind === 'xlsx' || payload.kind === 'csv') {
    const html = payload.sheets.map(sheetToHtml).join('');
    return {
      title: cleanTitle,
      contentHtml: sanitizeHtml(html),
      contentText: payload.plainText,
    };
  }
  if (payload.kind === 'odp') {
    const html = payload.slides
      .map(
        (s) =>
          `<h2>${escapeHtml(s.title)}</h2>${s.html}${
            s.notesText ? `<blockquote><strong>Notas:</strong> ${escapeHtml(s.notesText)}</blockquote>` : ''
          }<hr />`
      )
      .join('');
    return {
      title: cleanTitle,
      contentHtml: sanitizeHtml(html),
      contentText: payload.plainText,
    };
  }
  if (payload.kind === 'epub') {
    const html = payload.chapters
      .slice(0, 20)
      .map((c) => `<h2>${escapeHtml(c.title)}</h2>${c.html}<hr />`)
      .join('');
    return {
      title: cleanTitle,
      contentHtml: sanitizeHtml(html),
      contentText: payload.plainText,
    };
  }
  if (payload.kind === 'json') {
    const html = sanitizeHtml(`<pre>${escapeHtml(payload.formatted.slice(0, 120_000))}</pre>`);
    return { title: cleanTitle, contentHtml: html, contentText: payload.plainText };
  }
  if (payload.kind === 'text') {
    const html = sanitizeHtml(
      payload.text
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((l) => (l.trim() ? `<p>${escapeHtml(l)}</p>` : '<p><br /></p>'))
        .join('')
    );
    return { title: cleanTitle, contentHtml: html, contentText: payload.plainText };
  }
  return null;
}
