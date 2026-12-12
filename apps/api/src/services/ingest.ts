import { claimNextJob, cleanupOrphanChunks, finishJob, requeueRunningJobs, scope, tx } from '../db/index.js';
import { waitSearchable } from '../db/search.js';
import { config } from '../config.js';
import { UserError } from '../lib/errors.js';
import { chunkBlocks, embedText } from './chunk.js';
import { embed } from './embed.js';
import { parsePdf, parseText } from './parse.js';
import { readStored, removeFile } from './storage.js';

interface Job { _id: string; userId: string; versionId: string }

export async function processJob(job: Job): Promise<void> {
  const { userId, versionId } = job;
  const s = scope(userId);
  const version = await s.one('document_versions', { _id: versionId as any });
  const doc = version && (await s.one('documents', { _id: version.documentId }));
  if (!version || !doc) return void (await finishJob(job._id, 'done')); // document deleted while queued

  try {
    const buf = await readStored(userId, version.storageKey);
    const parsed = version.fileType === 'pdf' ? await parsePdf(buf, config.MAX_PAGES) : parseText(buf);
    const chunks = chunkBlocks(parsed.blocks);
    if (!chunks.length) throw new UserError('No readable text was found in this document.');
    const vectors = await embed(chunks.map((c) => embedText(doc.name, c)));

    // 1. Insert chunks as inactive: invisible to every query until the version is activated.
    const rows = chunks.map((c, i) => ({
      documentId: doc._id, versionId, versionNo: version.versionNo, docName: doc.name, chunkIndex: c.index,
      pageStart: c.pageStart, pageEnd: c.pageEnd, kind: c.kind, heading: c.heading, content: c.content,
      embedding: vectors[i], active: false,
    }));
    for (let i = 0; i < rows.length; i += 200) await s.insertMany('chunks', rows.slice(i, i + 200));
    await waitSearchable(userId, versionId, vectors[0]);

    // 2. Atomically swap: new chunks go live and the previous version's chunks are deleted in one transaction.
    const oldKeys = await tx(userId, async (t) => {
      const me = await t.one('document_versions', { _id: versionId as any });
      if (!me) { await t.remove('chunks', { versionId }); return [] as string[]; } // deleted while we worked
      const cur = await t.one('document_versions', { documentId: doc._id, isCurrent: true });
      if (cur && cur.versionNo > version.versionNo) { // a newer upload already won
        await t.remove('chunks', { versionId });
        await t.update('document_versions', { _id: versionId as any }, { $set: { status: 'superseded', storageKey: null, pageCount: parsed.pageCount } });
        return [version.storageKey as string];
      }
      const keys: string[] = [];
      if (cur) {
        await t.remove('chunks', { versionId: cur._id });
        await t.update('document_versions', { _id: cur._id }, { $set: { isCurrent: false, status: 'superseded', storageKey: null } });
        if (cur.storageKey) keys.push(cur.storageKey);
      }
      await t.updateMany('chunks', { versionId }, { $set: { active: true } });
      await t.update('document_versions', { _id: versionId as any }, { $set: { isCurrent: true, status: 'ready', pageCount: parsed.pageCount, error: null } });
      return keys;
    });
    for (const k of oldKeys) await removeFile(userId, k);
    await finishJob(job._id, 'done');
  } catch (e) {
    const msg = e instanceof UserError ? e.message : 'Processing failed. Try uploading the file again.';
    if (!(e instanceof UserError)) console.error('ingest failed', versionId, e);
    await s.remove('chunks', { versionId, active: false }).catch(() => {});
    await s.update('document_versions', { _id: versionId as any, isCurrent: { $ne: true } }, { $set: { status: 'failed', error: msg, storageKey: null } }).catch(() => {});
    await removeFile(userId, version.storageKey).catch(() => {});
    await finishJob(job._id, 'failed').catch(() => {});
  }
}

export function startWorker() {
  requeueRunningJobs().then(cleanupOrphanChunks).catch(() => {});
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      for (let j = await claimNextJob(); j; j = await claimNextJob()) await processJob(j);
    } catch (e) {
      console.error('worker error', e);
    } finally {
      busy = false;
    }
  }, 1500);
}
