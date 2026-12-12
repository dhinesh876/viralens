import crypto from 'node:crypto';
import {
  MongoClient, type ClientSession, type Collection, type Db, type Document, type Filter, type FindOptions,
  type UpdateFilter, type UpdateOptions,
} from 'mongodb';
import { config } from '../config.js';

const client = new MongoClient(config.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
let database: Db | null = null;
/** Raw database handle. Only src/db/* may call this; a test enforces it. */
export const rawDb = (): Db => (database ??= client.db(config.MONGODB_DB));
export const newId = () => crypto.randomUUID();
export const closeDb = () => client.close();

export interface Row { _id: string; [k: string]: any }

export const USER_COLLECTIONS = [
  'documents', 'document_versions', 'chunks', 'jobs', 'conversations', 'messages', 'message_citations',
] as const;
export type UserCollection = (typeof USER_COLLECTIONS)[number];

/**
 * Every read and write on user-owned data goes through a Scope. The userId filter is applied last, so a caller cannot
 * override it, and inserts always stamp it. This is the app-level isolation boundary (MongoDB has no row-level security).
 */
export class Scope {
  constructor(readonly userId: string, readonly session?: ClientSession) {}
  private c(name: UserCollection): Collection<Row> { return rawDb().collection(name); }
  private f(filter: Filter<Row> = {}): Filter<Row> { return { ...filter, userId: this.userId }; }

  find(name: UserCollection, filter: Filter<Row> = {}, opts: FindOptions = {}) {
    return this.c(name).find(this.f(filter), { ...opts, session: this.session }).toArray();
  }
  one(name: UserCollection, filter: Filter<Row>, opts: FindOptions = {}) {
    return this.c(name).findOne(this.f(filter), { ...opts, session: this.session });
  }
  count(name: UserCollection, filter: Filter<Row> = {}) {
    return this.c(name).countDocuments(this.f(filter), { session: this.session });
  }
  async insert(name: UserCollection, doc: Omit<Row, '_id'> & { _id?: string }) {
    const d: Row = { _id: newId(), ...doc, userId: this.userId };
    await this.c(name).insertOne(d, { session: this.session });
    return d;
  }
  async insertMany(name: UserCollection, docs: Omit<Row, '_id'>[]) {
    if (!docs.length) return;
    await this.c(name).insertMany(docs.map((d) => ({ _id: newId(), ...d, userId: this.userId })), { session: this.session });
  }
  update(name: UserCollection, filter: Filter<Row>, update: UpdateFilter<Row>, opts: UpdateOptions = {}) {
    return this.c(name).updateOne(this.f(filter), update, { ...opts, session: this.session });
  }
  updateMany(name: UserCollection, filter: Filter<Row>, update: UpdateFilter<Row>) {
    return this.c(name).updateMany(this.f(filter), update, { session: this.session });
  }
  async remove(name: UserCollection, filter: Filter<Row>): Promise<number> {
    return (await this.c(name).deleteMany(this.f(filter), { session: this.session })).deletedCount;
  }
  aggregate(name: UserCollection, pipeline: Document[]) {
    return this.c(name).aggregate<any>([{ $match: { userId: this.userId } }, ...pipeline], { session: this.session }).toArray();
  }
}

export const scope = (userId: string) => new Scope(userId);

/** Run fn in a multi-document transaction scoped to one user. Retries transient conflicts. */
export async function tx<T>(userId: string, fn: (s: Scope) => Promise<T>): Promise<T> {
  const session = client.startSession();
  try {
    let out!: T;
    await session.withTransaction(async () => { out = await fn(new Scope(userId, session)); });
    return out;
  } finally {
    await session.endSession();
  }
}

// ---- users (not user-scoped: they are the tenants) ----
const users = () => rawDb().collection<any>('users');
const resets = () => rawDb().collection<any>('password_resets');
export interface NewUser { email: string; passwordHash: string; name: string; username: string; phone: string }
export const userStore = {
  byEmail: (email: string) => users().findOne({ email }),
  byUsername: (username: string) => users().findOne({ username }),
  byId: (id: string) => users().findOne({ _id: id as any }),
  async create(u: NewUser): Promise<{ doc: any } | { conflict: 'email' | 'username' }> {
    const doc = { _id: newId(), ...u, createdAt: new Date() };
    try { await users().insertOne(doc); } catch (e: any) {
      if (e.code === 11000) return { conflict: e.keyPattern?.username ? 'username' : 'email' };
      throw e;
    }
    return { doc };
  },
  setPassword: (id: string, passwordHash: string) => users().updateOne({ _id: id as any }, { $set: { passwordHash } }),
  async remove(id: string) {
    await resets().deleteMany({ userId: id });
    await users().deleteOne({ _id: id as any });
  },
};
/** Password-reset tokens are stored hashed (the id is sha256 of the token) and expire. One live token per user. */
export const resetStore = {
  async create(userId: string, tokenHash: string, expiresAt: Date) {
    await resets().deleteMany({ userId });
    await resets().insertOne({ _id: tokenHash, userId, expiresAt });
  },
  async consume(tokenHash: string): Promise<{ userId: string } | null> {
    return (await resets().findOneAndDelete({ _id: tokenHash, expiresAt: { $gt: new Date() } })) as any;
  },
};

// ---- job queue (cross-user claim; processing itself is user-scoped) ----
export async function claimNextJob(): Promise<{ _id: string; userId: string; versionId: string } | null> {
  const r = await rawDb().collection('jobs').findOneAndUpdate(
    { status: 'queued' }, { $set: { status: 'running' }, $inc: { attempts: 1 } },
    { sort: { createdAt: 1 }, returnDocument: 'after' });
  return r as any;
}
export const finishJob = (id: string, status: 'done' | 'failed') =>
  rawDb().collection('jobs').updateOne({ _id: id as any }, { $set: { status } });
export const requeueRunningJobs = () => rawDb().collection('jobs').updateMany({ status: 'running' }, { $set: { status: 'queued' } });
/** Inactive chunks belong to versions still being processed; anything else is debris from a crash. */
export async function cleanupOrphanChunks() {
  const live = await rawDb().collection('document_versions').find({ status: 'processing' }, { projection: { _id: 1 } }).toArray();
  await rawDb().collection('chunks').deleteMany({ active: false, versionId: { $nin: live.map((v) => v._id as any) } });
}

// ---- indexes ----
export async function ensureIndexes() {
  const d = rawDb();
  await d.collection('users').createIndex({ email: 1 }, { unique: true });
  await d.collection('users').createIndex({ username: 1 }, { unique: true, partialFilterExpression: { username: { $type: 'string' } } });
  await d.collection('password_resets').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await d.collection('documents').createIndex({ userId: 1, name: 1 }, { unique: true });
  await d.collection('document_versions').createIndex({ documentId: 1, versionNo: 1 }, { unique: true });
  await d.collection('document_versions').createIndex({ documentId: 1 }, { unique: true, partialFilterExpression: { isCurrent: true }, name: 'one_current_version' });
  await d.collection('document_versions').createIndex({ userId: 1, documentId: 1 });
  await d.collection('chunks').createIndex({ userId: 1, active: 1, documentId: 1 });
  await d.collection('chunks').createIndex({ versionId: 1 });
  await d.collection('chunks').createIndex({ documentId: 1 });
  await d.collection('jobs').createIndex({ status: 1, createdAt: 1 });
  await d.collection('conversations').createIndex({ userId: 1, createdAt: -1 });
  await d.collection('messages').createIndex({ conversationId: 1, createdAt: 1 });
  await d.collection('message_citations').createIndex({ messageId: 1 });
  await d.collection('message_citations').createIndex({ documentId: 1 });
  if (config.SEARCH_MODE === 'atlas') await ensureSearchIndexes();
}

export const VECTOR_INDEX = 'chunks_vec';
export const TEXT_INDEX = 'chunks_text';

async function ensureSearchIndexes() {
  const chunks = rawDb().collection('chunks');
  await chunks.insertOne({ _id: '__init__' as any, active: false, userId: '__init__' }).catch(() => {});
  await chunks.deleteOne({ _id: '__init__' as any });
  const have = new Set((await chunks.listSearchIndexes().toArray()).map((i) => i.name));
  if (!have.has(VECTOR_INDEX)) {
    await chunks.createSearchIndex({
      name: VECTOR_INDEX, type: 'vectorSearch',
      definition: { fields: [
        { type: 'vector', path: 'embedding', numDimensions: 1536, similarity: 'cosine' },
        { type: 'filter', path: 'userId' }, { type: 'filter', path: 'active' },
        { type: 'filter', path: 'documentId' }, { type: 'filter', path: 'versionId' },
      ] },
    });
  }
  if (!have.has(TEXT_INDEX)) {
    await chunks.createSearchIndex({
      name: TEXT_INDEX,
      definition: { mappings: { dynamic: false, fields: {
        content: { type: 'string' }, userId: { type: 'token' }, documentId: { type: 'token' }, active: { type: 'boolean' },
      } } },
    });
  }
  // Index builds are asynchronous: report when they are queryable, but do not block startup.
  void (async () => {
    for (let i = 0; i < 90; i++) {
      const st = await chunks.listSearchIndexes().toArray();
      if (st.length >= 2 && st.every((x: any) => x.queryable)) { console.log('search indexes ready'); return; }
      await new Promise((r) => setTimeout(r, 2000));
    }
    console.warn('search indexes are still building; retrieval will retry');
  })();
}

export async function connectAndPrepare() {
  await client.connect();
  await ensureIndexes();
}
export const pingDb = () => rawDb().command({ ping: 1 });
