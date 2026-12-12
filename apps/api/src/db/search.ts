import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { rawDb, TEXT_INDEX, VECTOR_INDEX } from './index.js';

export interface ChunkDoc {
  _id: string; userId: string; documentId: string; versionId: string; versionNo: number; docName: string;
  chunkIndex: number; pageStart: number; pageEnd: number; kind: 'text' | 'table'; heading: string | null;
  content: string; embedding: number[]; active: boolean; sim?: number;
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

const STOP = new Set('the a an and or of to in on for with is are was were be been what which who whom how many much do does did can could should would about from this that these those it its by at as into than then there their they you your i we our me my not no if so'.split(' '));
const tokens = (q: string) => [...new Set((q.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).filter((t) => !STOP.has(t)))];

/**
 * Candidate generation. Atlas mode asks Atlas Vector Search and Atlas Search for ids, then ALWAYS re-reads the chunks
 * from the collection with userId + active:true. Search indexes update asynchronously, so a deleted or superseded
 * chunk can still show up in an index for a moment; hydration makes that impossible to surface.
 */
export async function candidates(userId: string, vec: number[], query: string, docIds: string[] | null, limit = 20) {
  const chunks = rawDb().collection<any>('chunks');
  const docFilter = docIds ? { documentId: { $in: docIds } } : {};

  if (config.SEARCH_MODE === 'local') {
    const all = (await chunks.find({ userId, active: true, ...docFilter }).toArray()) as ChunkDoc[];
    for (const c of all) c.sim = cosine(vec, c.embedding);
    const byVec = [...all].sort((a, b) => b.sim! - a.sim!).slice(0, limit);
    const toks = tokens(query);
    const score = (c: ChunkDoc) => { const t = c.content.toLowerCase(); return toks.reduce((n, k) => n + (t.includes(k) ? 1 : 0), 0); };
    const byKw = all.map((c) => [c, score(c)] as const).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([c]) => c);
    return { vec: byVec, kw: byKw };
  }

  let vecIds: string[] = [];
  let kwIds: string[] = [];
  try {
    vecIds = (await chunks.aggregate([
      { $vectorSearch: { index: VECTOR_INDEX, path: 'embedding', queryVector: vec, numCandidates: 200, limit, filter: { userId, active: true, ...docFilter } } },
      { $project: { _id: 1 } },
    ]).toArray()).map((d) => d._id);
    kwIds = (await chunks.aggregate([
      { $search: { index: TEXT_INDEX, compound: {
        must: [{ text: { query, path: 'content' } }],
        filter: [{ equals: { path: 'userId', value: userId } }, { equals: { path: 'active', value: true } },
          ...(docIds ? [{ in: { path: 'documentId', value: docIds } }] : [])],
      } } },
      { $limit: limit }, { $project: { _id: 1 } },
    ]).toArray()).map((d) => d._id);
  } catch (e: any) {
    if (/index/i.test(e.message ?? '')) throw new HttpError(503, 'Search is still starting up. Try again in a minute.', 'search_unavailable');
    throw e;
  }
  const ids = [...new Set([...vecIds, ...kwIds])];
  const docs = (await chunks.find({ _id: { $in: ids }, userId, active: true }).toArray()) as unknown as ChunkDoc[];
  const byId = new Map(docs.map((d) => [d._id, d]));
  for (const d of docs) d.sim = cosine(vec, d.embedding);
  const pick = (list: string[]) => list.map((i) => byId.get(i)).filter((d): d is ChunkDoc => !!d);
  return { vec: pick(vecIds), kw: pick(kwIds) };
}

/** Atlas only: wait until a freshly inserted version is visible to the vector index, so the swap never exposes a gap. */
export async function waitSearchable(userId: string, versionId: string, vec: number[], timeoutMs = 90_000) {
  if (config.SEARCH_MODE !== 'atlas') return;
  const chunks = rawDb().collection<any>('chunks');
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const hit = await chunks.aggregate([
        { $vectorSearch: { index: VECTOR_INDEX, path: 'embedding', queryVector: vec, numCandidates: 50, limit: 1, filter: { userId, versionId } } },
        { $project: { _id: 1 } },
      ]).toArray();
      if (hit.length) return;
    } catch { /* index still building */ }
    await new Promise((r) => setTimeout(r, 2000));
  }
  console.warn('version not yet visible in the vector index; activating anyway', versionId);
}
