import type { Block } from './parse.js';

export interface Chunk {
  index: number;
  pageStart: number;
  pageEnd: number;
  kind: 'text' | 'table';
  heading: string | null;
  content: string;
}

const MAX = 2800; // about 700 tokens
const OVERLAP = 300;
const TABLE_MAX = 3000;

const mdRow = (cells: string[]) => `| ${cells.map((c) => c.replace(/\|/g, '/')).join(' | ')} |`;
const mdHeader = (h: string[]) => `${mdRow(h)}\n${mdRow(h.map(() => '---'))}`;

function splitLong(text: string): string[] {
  if (text.length <= MAX) return [text];
  const sentences = text.split(/(?<=[.!?])\s+/);
  const out: string[] = [];
  let cur = '';
  for (const s of sentences) {
    if (cur && cur.length + s.length + 1 > MAX) {
      out.push(cur);
      cur = '';
    }
    if (s.length > MAX) {
      for (let i = 0; i < s.length; i += MAX) out.push(s.slice(i, i + MAX));
    } else cur += (cur ? ' ' : '') + s;
  }
  if (cur) out.push(cur);
  return out;
}

const tail = (s: string) => {
  if (s.length <= OVERLAP) return '';
  const t = s.slice(-OVERLAP);
  const i = t.indexOf(' ');
  return i > 0 ? t.slice(i + 1) : t;
};

export function chunkBlocks(blocks: Block[]): Chunk[] {
  const chunks: Chunk[] = [];
  let heading: string | null = null;
  let buf: string[] = [];
  let bufLen = 0;
  let pStart = 0;
  let pEnd = 0;
  let carry = '';

  const emit = (kind: 'text' | 'table', content: string, a: number, b: number) =>
    chunks.push({ index: chunks.length, pageStart: a, pageEnd: b, kind, heading, content });

  const flush = () => {
    if (!buf.length) return;
    const content = buf.join('\n\n');
    emit('text', content, pStart, pEnd);
    carry = tail(content);
    buf = [];
    bufLen = 0;
  };

  for (const b of blocks) {
    if (b.kind === 'heading') {
      flush();
      carry = '';
      heading = b.text;
      continue;
    }
    if (b.kind === 'table') {
      flush();
      carry = '';
      const head = mdHeader(b.header);
      let cur: string[] = [];
      let len = head.length;
      const out = () => {
        if (cur.length) emit('table', `${head}\n${cur.join('\n')}`, b.page, b.page);
        cur = [];
        len = head.length;
      };
      if (!b.rows.length) emit('table', head, b.page, b.page);
      for (const r of b.rows) {
        const line = mdRow(r);
        if (len + line.length > TABLE_MAX && cur.length) out();
        cur.push(line);
        len += line.length + 1;
      }
      out();
      continue;
    }
    for (const part of splitLong(b.text)) {
      if (buf.length && bufLen + part.length > MAX) flush();
      if (!buf.length) {
        pStart = b.page;
        if (carry) {
          buf.push(carry);
          bufLen += carry.length;
          carry = '';
        }
      }
      buf.push(part);
      bufLen += part.length;
      pEnd = b.page;
    }
  }
  flush();
  return chunks;
}

/** Text that gets embedded: context prefix + clean content. Stored content stays clean so quotes verify. */
export const embedText = (docName: string, c: Chunk) =>
  `${docName} | page ${c.pageStart}${c.heading ? ` | ${c.heading}` : ''}\n${c.content}`;
