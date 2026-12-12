import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chunkBlocks } from '../src/services/chunk.js';
import { parsePdf } from '../src/services/parse.js';
import { type Retrieved, normalize, verifyAnswer } from '../src/services/rag.js';

const sample = (n: string) => readFileSync(new URL(`../../../samples/${n}`, import.meta.url));

const chunk = (content: string): Retrieved => ({
  id: 'c1', documentId: 'd1', docName: 'Policy.pdf', versionNo: 1, pageStart: 1, pageEnd: 1,
  heading: null, kind: 'text', content, sim: 0.9,
});

describe('table-aware chunking', () => {
  it('repeats the header row in every chunk of a long table', () => {
    const rows = Array.from({ length: 200 }, (_, i) => [`Item ${i}`, `${i * 3} units`, `$${i}.00`]);
    const chunks = chunkBlocks([{ kind: 'table', page: 1, header: ['Item', 'Qty', 'Price'], rows, continued: false }]);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.kind).toBe('table');
      expect(c.content.startsWith('| Item | Qty | Price |')).toBe(true);
    }
  });
  it('never splits a row across chunks', () => {
    const rows = Array.from({ length: 120 }, (_, i) => [`Row ${i}`, 'x'.repeat(60), 'y']);
    const all = chunkBlocks([{ kind: 'table', page: 1, header: ['A', 'B', 'C'], rows, continued: false }]);
    const lines = all.flatMap((c) => c.content.split('\n').slice(2));
    expect(lines.length).toBe(120);
    expect(lines.every((l) => l.startsWith('| Row') && l.endsWith('|'))).toBe(true);
  });
});

describe('PDF parsing', () => {
  it('turns a leave-entitlement table into a markdown table with intact rows', async () => {
    const parsed = await parsePdf(sample('policy-v1.pdf'), 100);
    const chunks = chunkBlocks(parsed.blocks);
    const table = chunks.find((c) => c.kind === 'table');
    expect(table).toBeTruthy();
    expect(table!.content).toContain('| Grade | Annual leave | Sick leave | Carry over |');
    expect(table!.content).toContain('| Senior | 22 days | 10 days | 7 days |');
  });
  it('rejects non-PDF bytes with a readable error', async () => {
    await expect(parsePdf(Buffer.from('not a pdf'), 100)).rejects.toThrow(/could not be read/);
  });
});

describe('answer verification (the model is never trusted)', () => {
  const ex = [chunk('Employees must give 30 days written notice before resigning.')];
  it('accepts an answer whose quote appears in the cited excerpt', () => {
    const v = verifyAnswer(JSON.stringify({ answerable: true, answer: 'You need 30 days notice [1].', citations: [{ marker: 1, quote: 'give 30 days written notice' }] }), ex);
    expect(v.answerable).toBe(true);
    expect(v.citations).toHaveLength(1);
  });
  it('abstains when the quote is fabricated', () => {
    const v = verifyAnswer(JSON.stringify({ answerable: true, answer: 'You need 90 days notice [1].', citations: [{ marker: 1, quote: 'give 90 days written notice' }] }), ex);
    expect(v.answerable).toBe(false);
  });
  it('abstains when the model cites an excerpt that does not exist', () => {
    const v = verifyAnswer(JSON.stringify({ answerable: true, answer: 'Ten days [3].', citations: [{ marker: 3, quote: 'anything at all here' }] }), ex);
    expect(v.answerable).toBe(false);
  });
  it('strips unverified markers and flags the answer as partial', () => {
    const v = verifyAnswer(JSON.stringify({ answerable: true, answer: 'Thirty days [1]. Also free lunch [2].', citations: [{ marker: 1, quote: 'give 30 days written notice' }, { marker: 2, quote: 'free lunch every day' }] }), ex);
    expect(v.partial).toBe(true);
    expect(v.answer).not.toContain('[2]');
  });
  it('abstains on malformed or unanswerable model output', () => {
    expect(verifyAnswer('sure, here you go!', ex).answerable).toBe(false);
    expect(verifyAnswer('{"answerable": false, "answer": "", "citations": []}', ex).answerable).toBe(false);
  });
  it('normalizes table pipes and smart quotes when matching quotes', () => {
    expect(normalize('| Senior | 22 days |')).toBe('senior 22 days');
  });
});
