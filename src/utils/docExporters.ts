import type { Note } from '../types';
import { htmlToPlainText, sanitizeHtml } from './noteHelpers';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function triggerBinaryDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

interface ParsedBlock {
  kind: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'quote' | 'pre' | 'table';
  text?: string;
  rows?: string[][];
}

function extractNoteBlocks(note: Note): ParsedBlock[] {
  const blocks: ParsedBlock[] = [];
  const doc = new DOMParser().parseFromString(sanitizeHtml(note.contentHtml || '<p></p>'), 'text/html');

  for (const node of Array.from(doc.body.children)) {
    const tag = node.tagName.toUpperCase();
    if (tag === 'H1' || tag === 'H2' || tag === 'H3') {
      const t = (node.textContent || '').trim();
      if (t) blocks.push({ kind: tag.toLowerCase() as 'h1' | 'h2' | 'h3', text: t });
    } else if (tag === 'BLOCKQUOTE') {
      const t = (node.textContent || '').trim();
      if (t) blocks.push({ kind: 'quote', text: t });
    } else if (tag === 'PRE') {
      const t = (node.textContent || '').trim();
      if (t) blocks.push({ kind: 'pre', text: t });
    } else if (tag === 'UL' || tag === 'OL') {
      node.querySelectorAll('li').forEach((li) => {
        const t = (li.textContent || '').trim();
        if (t) blocks.push({ kind: 'li', text: t });
      });
    } else if (tag === 'TABLE') {
      const rows: string[][] = [];
      node.querySelectorAll('tr').forEach((tr) => {
        const cells = Array.from(tr.querySelectorAll('th, td')).map((c) => (c.textContent || '').trim());
        if (cells.length > 0) rows.push(cells);
      });
      if (rows.length > 0) blocks.push({ kind: 'table', rows });
    } else if (node.classList.contains('nv-todo')) {
      const cb = node.querySelector<HTMLInputElement>('input[type="checkbox"]');
      const done = Boolean(cb?.hasAttribute('checked') || node.getAttribute('data-checked') === 'true');
      const t = (node.textContent || '').trim();
      if (t) blocks.push({ kind: 'li', text: `${done ? '[✓]' : '[ ]'} ${t}` });
    } else {
      const t = (node.textContent || '').trim();
      if (t) blocks.push({ kind: 'p', text: t });
    }
  }

  if (blocks.length === 0 && note.contentText.trim()) {
    for (const line of note.contentText.split(/\r?\n/)) {
      if (line.trim()) blocks.push({ kind: 'p', text: line.trim() });
    }
  }
  return blocks;
}

/**
 * Generates an OpenDocument Text (.odt) file natively in the browser via JSZip.
 */
export async function exportNoteAsOdt(note: Note, notebookName: string): Promise<void> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });

  const title = note.title.trim() || 'Nota sem título';
  const blocks = extractNoteBlocks(note);

  const bodyXml: string[] = [
    `<text:h text:style-name="Heading_20_1" text:outline-level="1">${escapeXml(title)}</text:h>`,
    `<text:p text:style-name="Meta_20_Style">${escapeXml(
      `Caderno: ${notebookName} · Atualizada em ${new Date(note.updatedAt).toLocaleString('pt-BR')}`
    )}</text:p>`,
  ];

  for (const b of blocks) {
    if (b.kind === 'h1' && b.text) {
      bodyXml.push(`<text:h text:style-name="Heading_20_1" text:outline-level="1">${escapeXml(b.text)}</text:h>`);
    } else if (b.kind === 'h2' && b.text) {
      bodyXml.push(`<text:h text:style-name="Heading_20_2" text:outline-level="2">${escapeXml(b.text)}</text:h>`);
    } else if (b.kind === 'h3' && b.text) {
      bodyXml.push(`<text:h text:style-name="Heading_20_3" text:outline-level="3">${escapeXml(b.text)}</text:h>`);
    } else if (b.kind === 'li' && b.text) {
      bodyXml.push(`<text:p text:style-name="Standard">• ${escapeXml(b.text)}</text:p>`);
    } else if (b.kind === 'quote' && b.text) {
      bodyXml.push(`<text:p text:style-name="Quote_20_Style">“${escapeXml(b.text)}”</text:p>`);
    } else if (b.kind === 'pre' && b.text) {
      bodyXml.push(`<text:p text:style-name="Code_20_Style">${escapeXml(b.text)}</text:p>`);
    } else if (b.kind === 'table' && b.rows) {
      const colCount = Math.max(...b.rows.map((r) => r.length), 1);
      const cols = `<table:table-column table:number-columns-repeated="${colCount}"/>`;
      const rowsXml = b.rows
        .map(
          (row) =>
            `<table:table-row>${row
              .map((cell) => `<table:table-cell><text:p>${escapeXml(cell)}</text:p></table:table-cell>`)
              .join('')}</table:table-row>`
        )
        .join('');
      bodyXml.push(`<table:table>${cols}${rowsXml}</table:table>`);
    } else if (b.text) {
      bodyXml.push(`<text:p text:style-name="Standard">${escapeXml(b.text)}</text:p>`);
    }
  }

  const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
  office:version="1.2">
  <office:automatic-styles>
    <style:style style:name="Standard" style:family="paragraph">
      <style:paragraph-properties fo:margin-bottom="0.22cm"/>
      <style:text-properties fo:font-size="11pt"/>
    </style:style>
    <style:style style:name="Meta_20_Style" style:family="paragraph">
      <style:paragraph-properties fo:margin-bottom="0.4cm"/>
      <style:text-properties fo:font-size="9pt" fo:color="#64748b"/>
    </style:style>
    <style:style style:name="Heading_20_1" style:family="paragraph">
      <style:paragraph-properties fo:margin-top="0.35cm" fo:margin-bottom="0.18cm"/>
      <style:text-properties fo:font-size="18pt" fo:font-weight="bold"/>
    </style:style>
    <style:style style:name="Heading_20_2" style:family="paragraph">
      <style:paragraph-properties fo:margin-top="0.28cm" fo:margin-bottom="0.14cm"/>
      <style:text-properties fo:font-size="14pt" fo:font-weight="bold"/>
    </style:style>
    <style:style style:name="Heading_20_3" style:family="paragraph">
      <style:paragraph-properties fo:margin-top="0.2cm" fo:margin-bottom="0.1cm"/>
      <style:text-properties fo:font-size="12pt" fo:font-weight="bold"/>
    </style:style>
    <style:style style:name="Quote_20_Style" style:family="paragraph">
      <style:paragraph-properties fo:margin-left="0.8cm" fo:margin-bottom="0.22cm"/>
      <style:text-properties fo:font-style="italic" fo:color="#475569"/>
    </style:style>
    <style:style style:name="Code_20_Style" style:family="paragraph">
      <style:paragraph-properties fo:background-color="#f1f5f9" fo:padding="0.2cm" fo:margin-bottom="0.22cm"/>
      <style:text-properties fo:font-family="monospace" fo:font-size="9.5pt"/>
    </style:style>
  </office:automatic-styles>
  <office:body>
    <office:text>
      ${bodyXml.join('\n      ')}
    </office:text>
  </office:body>
</office:document-content>`;

  const manifestXml = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`;

  zip.file('content.xml', contentXml);
  zip.folder('META-INF')?.file('manifest.xml', manifestXml);

  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.oasis.opendocument.text' });
  const safeName = (title || 'nota').replace(/[^a-z0-9\-_]+/gi, '-').toLowerCase();
  triggerBinaryDownload(`${safeName}.odt`, blob);
}

/**
 * Generates a Microsoft Word OOXML (.docx) file natively in the browser via JSZip.
 */
export async function exportNoteAsDocx(note: Note, notebookName: string): Promise<void> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const title = note.title.trim() || 'Nota sem título';
  const blocks = extractNoteBlocks(note);

  const makePara = (text: string, sizeHalfPts = 22, bold = false, italic = false, color?: string) => `
    <w:p>
      <w:r>
        <w:rPr>
          ${bold ? '<w:b/>' : ''}
          ${italic ? '<w:i/>' : ''}
          ${color ? `<w:color w:val="${color}"/>` : ''}
          <w:sz w:val="${sizeHalfPts}"/>
        </w:rPr>
        <w:t xml:space="preserve">${escapeXml(text)}</w:t>
      </w:r>
    </w:p>`;

  const parts: string[] = [
    makePara(title, 36, true),
    makePara(`Caderno: ${notebookName} · Atualizada em ${new Date(note.updatedAt).toLocaleString('pt-BR')}`, 18, false, false, '64748B'),
  ];

  for (const b of blocks) {
    if (b.kind === 'h1' && b.text) parts.push(makePara(b.text, 32, true));
    else if (b.kind === 'h2' && b.text) parts.push(makePara(b.text, 28, true));
    else if (b.kind === 'h3' && b.text) parts.push(makePara(b.text, 24, true));
    else if (b.kind === 'li' && b.text) parts.push(makePara(`• ${b.text}`, 22));
    else if (b.kind === 'quote' && b.text) parts.push(makePara(`“${b.text}”`, 22, false, true, '475569'));
    else if (b.kind === 'pre' && b.text) parts.push(makePara(b.text, 19, false, false, '334155'));
    else if (b.kind === 'table' && b.rows) {
      const trs = b.rows
        .map(
          (row) =>
            `<w:tr>${row
              .map(
                (cell) =>
                  `<w:tc><w:p><w:r><w:t xml:space="preserve">${escapeXml(cell)}</w:t></w:r></w:p></w:tc>`
              )
              .join('')}</w:tr>`
        )
        .join('');
      parts.push(`<w:tbl>${trs}</w:tbl>`);
    } else if (b.text) {
      parts.push(makePara(b.text, 22));
    }
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${parts.join('\n')}
    <w:sectPr/>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  zip.file('[Content_Types].xml', contentTypesXml);
  zip.folder('_rels')?.file('.rels', relsXml);
  zip.folder('word')?.file('document.xml', documentXml);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const safeName = (title || 'nota').replace(/[^a-z0-9\-_]+/gi, '-').toLowerCase();
  triggerBinaryDownload(`${safeName}.docx`, blob);
}

/**
 * Exports all tables found inside a note (or the lines of the note) to CSV.
 */
export function exportNoteTablesAsCsv(note: Note): void {
  const doc = new DOMParser().parseFromString(sanitizeHtml(note.contentHtml || ''), 'text/html');
  const tables = Array.from(doc.querySelectorAll('table'));
  const csvLines: string[] = [];

  const escCsv = (val: string) => {
    const clean = val.replace(/\r?\n/g, ' ').trim();
    if (clean.includes(',') || clean.includes('"') || clean.includes(';')) {
      return `"${clean.replace(/"/g, '""')}"`;
    }
    return clean;
  };

  if (tables.length > 0) {
    tables.forEach((t, idx) => {
      if (idx > 0) csvLines.push('');
      t.querySelectorAll('tr').forEach((tr) => {
        const row = Array.from(tr.querySelectorAll('th, td')).map((c) => escCsv(c.textContent || ''));
        csvLines.push(row.join(','));
      });
    });
  } else {
    const plain = htmlToPlainText(note.contentHtml || '');
    for (const line of plain.split(/\r?\n/)) {
      if (line.trim()) csvLines.push(escCsv(line));
    }
  }

  const blob = new Blob([`\uFEFF${csvLines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const safeName = (note.title.trim() || 'tabela').replace(/[^a-z0-9\-_]+/gi, '-').toLowerCase();
  triggerBinaryDownload(`${safeName}.csv`, blob);
}
