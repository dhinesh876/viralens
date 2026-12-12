import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { UserError } from '../lib/errors.js';

export type Block =
  | { kind: 'heading'; page: number; text: string }
  | { kind: 'text'; page: number; text: string }
  | { kind: 'table'; page: number; header: string[]; rows: string[][]; continued: boolean };

export interface Parsed {
  blocks: Block[];
  pageCount: number;
}

interface Item { str: string; x: number; y: number; w: number; h: number }
interface Line { y: number; size: number; cells: string[]; text: string }

const median = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);
const norm = (s: string) => s.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();

export function buildLines(items: Item[]): Line[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const groups: Item[][] = [];
  for (const it of sorted) {
    const g = groups[groups.length - 1];
    if (g && Math.abs(g[0].y - it.y) <= 2.5) g.push(it);
    else groups.push([it]);
  }
  return groups.map((g) => {
    g.sort((a, b) => a.x - b.x);
    const cells: string[] = [];
    let cur = '';
    let prevEnd = g[0].x;
    for (const it of g) {
      const gap = it.x - prevEnd;
      const colGap = Math.max(9, it.h * 0.9);
      if (cur && gap > colGap) {
        cells.push(cur.trim());
        cur = '';
      } else if (cur && gap > it.h * 0.12 && !cur.endsWith(' ') && !it.str.startsWith(' ')) cur += ' ';
      cur += it.str;
      prevEnd = it.x + it.w;
    }
    if (cur.trim()) cells.push(cur.trim());
    return { y: g[0].y, size: Math.max(...g.map((i) => i.h)), cells, text: cells.join(' ') };
  });
}

const isTabular = (l: Line) => l.cells.length >= 2 && l.cells.every((c) => c.length <= 60);

/** Group consecutive tabular lines into tables, everything else into paragraphs / headings. */
export function linesToBlocks(lines: Line[], page: number, bodySize: number, prevTable: { cols: number; header: string[] } | null) {
  const blocks: Block[] = [];
  let para: Line[] = [];
  const flushPara = () => {
    if (!para.length) return;
    const text = para.map((l) => l.text).join(' ').replace(/(\w)- (\w)/g, '$1$2').replace(/\s+/g, ' ').trim();
    if (text) blocks.push({ kind: 'text', page, text });
    para = [];
  };
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (isTabular(l)) {
      let j = i;
      while (j < lines.length && isTabular(lines[j]) && Math.abs(lines[j].cells.length - l.cells.length) <= 1) j++;
      const run = lines.slice(i, j);
      const wide = run[0].cells.length >= 3;
      if ((wide && run.length >= 2) || run.length >= 4) {
        flushPara();
        const cols = Math.max(...run.map((r) => r.cells.length));
        const rows = run.map((r) => [...r.cells, ...Array(cols - r.cells.length).fill('')]);
        const cont = !!prevTable && prevTable.cols === cols && blocks.length === 0 && i === 0;
        blocks.push(cont
          ? { kind: 'table', page, header: prevTable!.header, rows, continued: true }
          : { kind: 'table', page, header: rows[0], rows: rows.slice(1), continued: false });
        i = j;
        continue;
      }
    }
    if (l.size >= bodySize * 1.2 && l.text.length <= 120) {
      flushPara();
      blocks.push({ kind: 'heading', page, text: l.text });
    } else {
      const prev = para[para.length - 1];
      if (prev && prev.y - l.y > Math.max(prev.size, l.size) * 1.8) flushPara();
      para.push(l);
    }
    i++;
  }
  flushPara();
  return blocks;
}

export async function parsePdf(buf: Buffer, maxPages: number): Promise<Parsed> {
  let doc;
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(buf),
      useSystemFonts: true,
      isEvalSupported: false,
      disableFontFace: true,
      verbosity: 0,
    }).promise;
  } catch (e) {
    if ((e as { name?: string }).name === 'PasswordException') throw new UserError('This PDF is password-protected. Remove the password and upload it again.');
    throw new UserError('This PDF could not be read. It may be corrupted.');
  }
  if (doc.numPages > maxPages) throw new UserError(`This PDF has ${doc.numPages} pages. The limit is ${maxPages}.`);

  const pages: Line[][] = [];
  let emptyPages = 0;
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    const items: Item[] = [];
    for (const it of tc.items as any[]) {
      if (typeof it.str !== 'string' || !it.str.trim()) continue;
      items.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: Math.abs(it.height) || Math.abs(it.transform[3]) });
    }
    if (items.reduce((n, i) => n + i.str.length, 0) < 20) emptyPages++;
    pages.push(buildLines(items));
  }
  if (emptyPages > doc.numPages / 2) {
    throw new UserError('This looks like a scanned PDF (no selectable text). OCR is not supported in this version.');
  }

  // Drop running headers/footers: short lines that repeat on at least half of the pages.
  const freq = new Map<string, number>();
  for (const lines of pages) for (const k of new Set(lines.map((l) => norm(l.text)))) freq.set(k, (freq.get(k) ?? 0) + 1);
  const repeats = doc.numPages >= 3 ? new Set([...freq].filter(([k, n]) => n >= doc.numPages / 2 && k.length < 100).map(([k]) => k)) : new Set<string>();

  const blocks: Block[] = [];
  let prevTable: { cols: number; header: string[] } | null = null;
  pages.forEach((all, idx) => {
    const lines = all.filter((l) => !repeats.has(norm(l.text)));
    const body = median(lines.map((l) => l.size)) || 10;
    const b = linesToBlocks(lines, idx + 1, body, prevTable);
    const last = b[b.length - 1];
    prevTable = last?.kind === 'table' ? { cols: last.header.length, header: last.header } : null;
    blocks.push(...b);
  });
  if (blocks.reduce((n, b) => n + (b.kind === 'table' ? b.rows.length * 10 : b.text.length), 0) < 50) {
    throw new UserError('No readable text was found in this document.');
  }
  return { blocks, pageCount: doc.numPages };
}

export function parseText(buf: Buffer): Parsed {
  const text = buf.toString('utf8');
  const blocks: Block[] = [];
  for (const part of text.split(/\n\s*\n/)) {
    const t = part.trim();
    if (!t) continue;
    const m = t.match(/^#{1,6}\s+(.+)$/);
    if (m && !t.includes('\n')) blocks.push({ kind: 'heading', page: 1, text: m[1] });
    else blocks.push({ kind: 'text', page: 1, text: t });
  }
  if (!blocks.length) throw new UserError('This file is empty.');
  return { blocks, pageCount: 1 };
}
