import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';
import { config } from '../config.js';
import { scope, tx } from '../db/index.js';
import { HttpError } from '../lib/errors.js';
import { requireUser, uploadLimiter } from '../middleware/auth.js';
import { deleteDocument } from '../services/documents.js';
import { readStored, removeFile, saveFile } from '../services/storage.js';

const r = Router();
r.use(requireUser);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: 1 } });
const uuid = z.string().uuid();

function detectType(name: string, buf: Buffer): 'pdf' | 'txt' | 'md' {
  const ext = path.extname(name).toLowerCase();
  if (ext === '.pdf') {
    if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new HttpError(400, 'This file is not a valid PDF.', 'bad_file');
    return 'pdf';
  }
  if (ext === '.txt' || ext === '.md') {
    if (buf.subarray(0, 4096).includes(0)) throw new HttpError(400, 'This file is not plain text.', 'bad_file');
    return ext === '.md' ? 'md' : 'txt';
  }
  throw new HttpError(400, 'Upload a PDF, TXT or MD file.', 'bad_file');
}

const cleanName = (n: string) => path.basename(n).replace(/[\u0000-\u001f<>:"/\\|?*]/g, '').trim().slice(0, 120) || 'document';

export async function listDocuments(userId: string) {
  const s = scope(userId);
  const [docs, versions, counts] = await Promise.all([
    s.find('documents', {}, { sort: { createdAt: -1 } }),
    s.find('document_versions', {}),
    s.aggregate('chunks', [{ $match: { active: true } }, { $group: { _id: '$documentId', n: { $sum: 1 } } }]),
  ]);
  const n = new Map(counts.map((c) => [c._id as string, c.n as number]));
  return docs.flatMap((d) => {
    const mine = versions.filter((v) => v.documentId === d._id).sort((a, b) => b.versionNo - a.versionNo);
    const latest = mine[0];
    if (!latest) return [];
    const cur = mine.find((v) => v.isCurrent);
    return [{
      id: d._id, name: d.name, created_at: d.createdAt, latest_version: latest.versionNo, status: latest.status,
      error: latest.error ?? null, file_type: latest.fileType, uploaded_at: latest.createdAt,
      current_version: cur?.versionNo ?? null, page_count: cur?.pageCount ?? null, chunk_count: cur ? n.get(d._id as string) ?? 0 : null,
    }];
  });
}

r.get('/', async (req, res) => {
  res.json({ documents: await listDocuments(req.userId!) });
});

r.post('/', uploadLimiter, upload.single('file'), async (req, res) => {
  const userId = req.userId!;
  const file = req.file;
  if (!file) throw new HttpError(400, 'Choose a file to upload.', 'no_file');
  const replaceId = req.body?.replaceDocumentId ? uuid.parse(req.body.replaceDocumentId) : null;
  const type = detectType(file.originalname, file.buffer);
  const hash = crypto.createHash('sha256').update(file.buffer).digest('hex');
  const key = `${crypto.randomUUID()}.${type}`;
  await saveFile(userId, key, file.buffer);

  try {
    const out = await tx(userId, async (t) => {
      let doc = replaceId ? await t.one('documents', { _id: replaceId as any }) : await t.one('documents', { name: cleanName(file.originalname) });
      if (replaceId && !doc) throw new HttpError(404, 'Document not found.', 'not_found');
      if (!doc) {
        if ((await t.count('documents')) >= config.MAX_DOCS_PER_USER) {
          throw new HttpError(400, `You can store up to ${config.MAX_DOCS_PER_USER} documents. Delete one first.`, 'quota');
        }
        doc = await t.insert('documents', { name: cleanName(file.originalname), createdAt: new Date() });
      }
      const [last] = await t.find('document_versions', { documentId: doc._id }, { sort: { versionNo: -1 }, limit: 1 });
      if (last && last.contentHash === hash && ['ready', 'processing'].includes(last.status)) {
        return { id: doc._id, unchanged: true, version: last.versionNo };
      }
      const versionNo = (last?.versionNo ?? 0) + 1;
      const v = await t.insert('document_versions', {
        documentId: doc._id, versionNo, status: 'processing', isCurrent: false, fileType: type, storageKey: key,
        contentHash: hash, pageCount: null, error: null, createdAt: new Date(),
      });
      await t.insert('jobs', { versionId: v._id, status: 'queued', attempts: 0, createdAt: new Date() });
      return { id: doc._id, unchanged: false, version: versionNo, replaced: versionNo > 1 };
    });
    if (out.unchanged) await removeFile(userId, key);
    res.status(out.unchanged ? 200 : 202).json(out);
  } catch (e: any) {
    await removeFile(userId, key).catch(() => {});
    if (e?.code === 11000) throw new HttpError(409, 'Another upload of this document is in progress. Try again in a moment.', 'conflict');
    throw e;
  }
});

r.get('/:id/file', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const s = scope(req.userId!);
  const doc = await s.one('documents', { _id: id as any });
  const v = doc && (await s.one('document_versions', { documentId: id, isCurrent: true }));
  if (!doc || !v?.storageKey) throw new HttpError(404, 'Document not found.', 'not_found');
  const buf = await readStored(req.userId!, v.storageKey);
  res.setHeader('Content-Type', v.fileType === 'pdf' ? 'application/pdf' : 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(doc.name)}`);
  res.send(buf);
});

r.get('/:id/chunks/:chunkId', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const chunkId = uuid.parse(req.params.chunkId);
  const c = await scope(req.userId!).one('chunks', { _id: chunkId as any, documentId: id, active: true });
  if (!c) throw new HttpError(404, 'This passage is no longer available.', 'not_found');
  res.json({
    chunk: { id: c._id, content: c.content, page_start: c.pageStart, page_end: c.pageEnd, heading: c.heading, kind: c.kind, doc_name: c.docName, version_no: c.versionNo },
  });
});

r.delete('/:id', async (req, res) => {
  const ok = await deleteDocument(req.userId!, uuid.parse(req.params.id));
  if (!ok) throw new HttpError(404, 'Document not found.', 'not_found');
  res.json({ ok: true });
});

export default r;
