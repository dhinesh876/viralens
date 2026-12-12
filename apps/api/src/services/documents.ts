import { tx, userStore } from '../db/index.js';
import { removeFile, removeUserDir } from './storage.js';

/** Hard delete: file, chunks, embeddings, versions, jobs, and every chat turn that was derived from the document. */
export async function deleteDocument(userId: string, documentId: string): Promise<boolean> {
  const keys = await tx(userId, async (t) => {
    if (!(await t.one('documents', { _id: documentId as any }))) return null;
    const versions = await t.find('document_versions', { documentId });
    const cited = await t.find('message_citations', { documentId }, { projection: { messageId: 1 } });
    const msgIds = [...new Set(cited.map((c) => c.messageId as string))];
    const answers = msgIds.length ? await t.find('messages', { _id: { $in: msgIds } as any }, { projection: { replyTo: 1 } }) : [];
    const ids = [...msgIds, ...answers.map((m) => m.replyTo).filter(Boolean)];
    if (ids.length) {
      await t.remove('message_citations', { messageId: { $in: ids } });
      await t.remove('messages', { _id: { $in: ids } as any });
    }
    await t.remove('message_citations', { documentId });
    await t.remove('chunks', { documentId });
    await t.remove('jobs', { versionId: { $in: versions.map((v) => v._id) } });
    await t.remove('document_versions', { documentId });
    await t.remove('documents', { _id: documentId as any });
    return versions.map((v) => v.storageKey as string | null).filter(Boolean) as string[];
  });
  if (!keys) return false;
  for (const key of keys) await removeFile(userId, key);
  return true;
}

export async function deleteAccount(userId: string): Promise<void> {
  await tx(userId, async (t) => {
    for (const n of ['message_citations', 'messages', 'conversations', 'chunks', 'jobs', 'document_versions', 'documents'] as const) {
      await t.remove(n, {});
    }
  });
  await userStore.remove(userId);
  await removeUserDir(userId);
}
