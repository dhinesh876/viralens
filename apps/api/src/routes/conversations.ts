import { Router } from 'express';
import { z } from 'zod';
import { scope, tx } from '../db/index.js';
import { HttpError } from '../lib/errors.js';
import { chatLimiter, requireUser } from '../middleware/auth.js';
import { generate, passesGate, retrieve, standaloneQuestion } from '../services/rag.js';

const r = Router();
r.use(requireUser);
const uuid = z.string().uuid();
const ABSTAIN = "I couldn't find this in your documents, so I won't guess.";

const conv = (c: any) => ({ id: c._id, title: c.title ?? null, created_at: c.createdAt });
const msg = (m: any, citations?: any[]) => ({
  id: m._id, role: m.role, content: m.content, abstained: !!m.abstained, partial: !!m.partial, reply_to: m.replyTo ?? null,
  created_at: m.createdAt, ...(citations ? { citations } : {}),
});
const cit = (c: any, live: boolean) => ({
  id: c._id, message_id: c.messageId, document_id: c.documentId, chunk_id: c.chunkId ?? null, doc_name: c.docName,
  version_no: c.versionNo, page_start: c.pageStart, page_end: c.pageEnd, marker: c.marker, quote: c.quote, live,
});

r.get('/', async (req, res) => {
  const rows = await scope(req.userId!).find('conversations', {}, { sort: { createdAt: -1 }, limit: 100 });
  res.json({ conversations: rows.map(conv) });
});

r.post('/', async (req, res) => {
  const c = await scope(req.userId!).insert('conversations', { title: null, createdAt: new Date() });
  res.status(201).json({ conversation: conv(c) });
});

r.get('/:id', async (req, res) => {
  const s = scope(req.userId!);
  const id = uuid.parse(req.params.id);
  const c = await s.one('conversations', { _id: id as any });
  if (!c) throw new HttpError(404, 'Conversation not found.', 'not_found');
  const msgs = await s.find('messages', { conversationId: id }, { sort: { createdAt: 1 } });
  const cits = await s.find('message_citations', { messageId: { $in: msgs.map((m) => m._id as string) } }, { sort: { marker: 1 } });
  // A citation is "live" only while its chunk still exists and is active (it disappears when a version is replaced).
  const chunkIds = cits.map((x) => x.chunkId).filter(Boolean);
  const alive = new Set((await s.find('chunks', { _id: { $in: chunkIds } as any, active: true }, { projection: { _id: 1 } })).map((x) => x._id as string));
  res.json({
    conversation: { id: c._id, title: c.title ?? null },
    messages: msgs.map((m) => msg(m, cits.filter((x) => x.messageId === m._id).map((x) => cit(x, !!x.chunkId && alive.has(x.chunkId))))),
  });
});

r.delete('/:id', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const ok = await tx(req.userId!, async (t) => {
    if (!(await t.one('conversations', { _id: id as any }))) return false;
    const ids = (await t.find('messages', { conversationId: id }, { projection: { _id: 1 } })).map((m) => m._id as string);
    await t.remove('message_citations', { messageId: { $in: ids } });
    await t.remove('messages', { conversationId: id });
    await t.remove('conversations', { _id: id as any });
    return true;
  });
  if (!ok) throw new HttpError(404, 'Conversation not found.', 'not_found');
  res.json({ ok: true });
});

const Body = z.object({
  question: z.string().trim().min(2, 'Ask a longer question.').max(2000),
  documentIds: z.array(z.string().uuid()).max(50).nullish(),
});

r.post('/:id/messages', chatLimiter, async (req, res) => {
  const userId = req.userId!;
  const convId = uuid.parse(req.params.id);
  const { question, documentIds } = Body.parse(req.body);
  const docScope = documentIds?.length ? documentIds : null;
  const s = scope(userId);

  const c = await s.one('conversations', { _id: convId as any });
  if (!c) throw new HttpError(404, 'Conversation not found.', 'not_found');
  if (docScope && (await s.count('documents', { _id: { $in: docScope } as any })) !== docScope.length) {
    throw new HttpError(404, 'One of the selected documents was not found.', 'not_found');
  }
  const ready = await s.count('document_versions', { isCurrent: true, ...(docScope ? { documentId: { $in: docScope } } : {}) });
  if (!ready) throw new HttpError(409, 'No processed documents to search yet. Upload a document and wait for it to finish processing.', 'no_documents');
  const history = (await s.find('messages', { conversationId: convId }, { sort: { createdAt: -1 }, limit: 4 })).reverse()
    .map((m) => ({ role: m.role as string, content: m.content as string }));

  const query = await standaloneQuestion(history, question);
  const found = await retrieve(userId, query, docScope);
  const verified = passesGate(found.bestSim, found.keywordHit) && found.chunks.length
    ? await generate(question, history, found.chunks)
    : { answerable: false, answer: '', partial: false, citations: [] as { marker: number; chunk: (typeof found.chunks)[number]; quote: string }[] };

  const saved = await tx(userId, async (t) => {
    const now = Date.now();
    const um = await t.insert('messages', { conversationId: convId, role: 'user', content: question, abstained: false, partial: false, replyTo: null, createdAt: new Date(now) });
    const am = await t.insert('messages', {
      conversationId: convId, role: 'assistant', content: verified.answerable ? verified.answer : ABSTAIN,
      abstained: !verified.answerable, partial: verified.partial, replyTo: um._id, createdAt: new Date(now + 1),
    });
    const cits = [];
    for (const ct of verified.citations) {
      cits.push(await t.insert('message_citations', {
        messageId: am._id, documentId: ct.chunk.documentId, chunkId: ct.chunk.id, docName: ct.chunk.docName, versionNo: ct.chunk.versionNo,
        pageStart: ct.chunk.pageStart, pageEnd: ct.chunk.pageEnd, marker: ct.marker, quote: ct.quote,
      }));
    }
    if (!c.title) await t.update('conversations', { _id: convId as any }, { $set: { title: question.slice(0, 60) } });
    return { user: msg(um), assistant: msg(am, cits.map((x) => cit(x, true))) };
  });
  res.status(201).json(saved);
});

export default r;
