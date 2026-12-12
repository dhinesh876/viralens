import { EMBED_DIM, config } from '../config.js';
import { UserError } from '../lib/errors.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Deterministic hashed bag-of-words vectors. Tests and offline dev only. */
function fakeEmbed(text: string): number[] {
  const v = new Array(EMBED_DIM).fill(0);
  for (const w of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    let h = 2166136261;
    for (let i = 0; i < w.length; i++) h = Math.imul(h ^ w.charCodeAt(i), 16777619);
    v[Math.abs(h) % EMBED_DIM] += 1;
  }
  const n = Math.sqrt(v.reduce((a, b) => a + b * b, 0)) || 1;
  return v.map((x) => x / n);
}

async function openai(batch: string[]): Promise<number[][]> {
  if (!config.OPENAI_API_KEY) throw new UserError('Embeddings are not configured (OPENAI_API_KEY is missing).');
  for (let attempt = 0; ; attempt++) {
    const res = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${config.OPENAI_API_KEY}` },
      body: JSON.stringify({ model: config.EMBEDDING_MODEL, input: batch, dimensions: EMBED_DIM }),
    });
    if (res.ok) {
      const j = (await res.json()) as { data: { index: number; embedding: number[] }[] };
      const out = j.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
      if (out.length !== batch.length || out.some((e) => e.length !== EMBED_DIM)) throw new Error('Unexpected embedding shape');
      return out;
    }
    if (attempt >= 4 || (res.status < 500 && res.status !== 429)) throw new Error(`Embedding API error ${res.status}`);
    await sleep(500 * 2 ** attempt);
  }
}

async function gemini(batch: string[], kind: 'doc' | 'query' = 'doc'): Promise<number[][]> {
  if (!config.GEMINI_API_KEY) throw new UserError('Embeddings are not configured (GEMINI_API_KEY is missing).');
  const model = config.GEMINI_EMBEDDING_MODEL;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:batchEmbedContents`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': config.GEMINI_API_KEY },
      body: JSON.stringify({
        requests: batch.map((text) => ({ model: `models/${model}`, content: { parts: [{ text }] }, outputDimensionality: EMBED_DIM, taskType: kind === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT' })),
      }),
    });
    if (res.ok) {
      const j = (await res.json()) as { embeddings: { values: number[] }[] };
      const out = j.embeddings.map((e) => e.values);
      if (out.length !== batch.length || out.some((e) => e.length !== EMBED_DIM)) throw new Error('Unexpected embedding shape');
      return out;
    }
    if (attempt >= 5 || (res.status < 500 && res.status !== 429)) throw new Error(`Embedding API error ${res.status}`);
    await sleep(1500 * 2 ** attempt); // free tier rate limits: back off and retry
  }
}

export async function embed(texts: string[], kind: 'doc' | 'query' = 'doc'): Promise<number[][]> {
  if (config.EMBEDDINGS_PROVIDER === 'fake') return texts.map(fakeEmbed);
  const out: number[][] = [];
  const [call, size] = config.EMBEDDINGS_PROVIDER === 'gemini' ? [(b: string[]) => gemini(b, kind), 50] as const : [openai, 64] as const;
  for (let i = 0; i < texts.length; i += size) out.push(...(await call(texts.slice(i, i + size))));
  return out;
}

export const toVectorLiteral = (v: number[]) => `[${v.join(',')}]`;
