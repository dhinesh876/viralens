import 'express-async-errors';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/index.js';
import { closeDb, connectAndPrepare, rawDb, scope } from '../src/db/index.js';
import { retrieve } from '../src/services/rag.js';
import { startWorker } from '../src/services/ingest.js';
import { config } from '../src/config.js';

const sample = (n: string) => new Uint8Array(readFileSync(new URL(`../../../samples/${n}`, import.meta.url)));
let server: Server;
let base = '';
const tag = Date.now();

async function call(cookie: string, method: string, url: string, body?: BodyInit) {
  const res = await fetch(base + url, { method, body, headers: { cookie } });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as any };
}
async function signup(email: string, extra: Record<string, string> = {}) {
  const handle = email.split('@')[0].replace(/\W/g, '').slice(-14);
  const res = await fetch(`${base}/api/auth/signup`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Test User', username: `u_${handle}`, phone: '+91 98765 43210', email, password: 'correct-horse-battery', ...extra }),
  });
  expect(res.status).toBe(201);
  const cookie = res.headers.getSetCookie()[0].split(';')[0];
  const { user } = (await res.json()) as any;
  return { cookie, id: user.id as string };
}
async function upload(cookie: string, file: string, replace?: string) {
  const fd = new FormData();
  fd.append('file', new Blob([sample(file)]), file.replace(/-v\d/, ''));
  if (replace) fd.append('replaceDocumentId', replace);
  return call(cookie, 'POST', '/api/documents', fd);
}
async function waitReady(cookie: string, id: string, version: number) {
  for (let i = 0; i < 60; i++) {
    const { json } = await call(cookie, 'GET', '/api/documents');
    const d = json.documents.find((x: any) => x.id === id);
    if (d?.current_version === version) return d;
    if (d?.status === 'failed') throw new Error(d.error);
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('timeout waiting for processing');
}

beforeAll(async () => {
  await rawDb().dropDatabase().catch(() => {});
  await connectAndPrepare();
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  startWorker();
});
afterAll(async () => { server.close(); await closeDb(); });

describe('isolation guard (app-level, since MongoDB has no row-level security)', () => {
  it('only src/db may touch raw collections', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, f.name);
        if (f.isDirectory()) { if (f.name !== 'db') walk(p); }
        else if (/\.(ts|tsx)$/.test(f.name) && /rawDb\(|\.collection\(/.test(readFileSync(p, 'utf8'))) offenders.push(p);
      }
    };
    walk(new URL('../src', import.meta.url).pathname);
    expect(offenders).toEqual([]);
  });
});

describe('accounts: profile fields, username login, password reset', () => {
  const post = (url: string, body: unknown) => fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  it('requires name, username and phone, and rejects duplicates', async () => {
    expect((await post('/api/auth/signup', { email: `x${tag}@test.dev`, password: 'correct-horse-battery' })).status).toBe(400);
    expect((await post('/api/auth/signup', { name: 'A B', username: 'ab', phone: '+91 98765 43210', email: `y${tag}@test.dev`, password: 'correct-horse-battery' })).status).toBe(400);
    const a = await signup(`dup${tag}@test.dev`, { username: `dup_${tag}` });
    expect(a.id).toBeTruthy();
    const sameUser = await post('/api/auth/signup', { name: 'Z Z', username: `dup_${tag}`, phone: '+91 98765 43210', email: `other${tag}@test.dev`, password: 'correct-horse-battery' });
    expect(sameUser.status).toBe(409);
    expect((await sameUser.json() as any).error.code).toBe('username_taken');
  });

  it('signs in with email or username', async () => {
    const byEmail = await post('/api/auth/login', { identifier: `dup${tag}@test.dev`, password: 'correct-horse-battery' });
    const byUser = await post('/api/auth/login', { identifier: `DUP_${tag}`, password: 'correct-horse-battery' });
    const bad = await post('/api/auth/login', { identifier: `dup_${tag}`, password: 'wrong-password-123' });
    expect([byEmail.status, byUser.status, bad.status]).toEqual([200, 200, 401]);
  });

  it('resets a password once, and the link then stops working', async () => {
    const email = `reset${tag}@test.dev`;
    await signup(email);
    const unknown = await (await post('/api/auth/forgot', { email: `nobody${tag}@test.dev` })).json() as any;
    expect(unknown.ok).toBe(true);
    expect(unknown.devLink).toBeUndefined(); // same reply for unknown emails, nothing to enumerate
    const f = await (await post('/api/auth/forgot', { email })).json() as any;
    expect(f.devLink).toContain('/reset-password?token=');
    const token = new URL(f.devLink).searchParams.get('token')!;
    expect((await post('/api/auth/reset', { token, password: 'short' })).status).toBe(400);
    expect((await post('/api/auth/reset', { token, password: 'brand-new-password-1' })).status).toBe(200);
    expect((await post('/api/auth/reset', { token, password: 'another-password-22' })).status).toBe(400); // single use
    expect((await post('/api/auth/login', { identifier: email, password: 'correct-horse-battery' })).status).toBe(401);
    expect((await post('/api/auth/login', { identifier: email, password: 'brand-new-password-1' })).status).toBe(200);
  });
});

describe('privacy, versioning and deletion', () => {
  let A: { cookie: string; id: string }; let B: { cookie: string; id: string }; let docId = '';

  it('processes an upload into searchable chunks, tables included', async () => {
    A = await signup(`a${tag}@test.dev`);
    B = await signup(`b${tag}@test.dev`);
    const up = await upload(A.cookie, 'policy-v1.pdf');
    expect(up.status).toBe(202);
    docId = up.json.id;
    await waitReady(A.cookie, docId, 1);
    const r = await retrieve(A.id, 'how many days of annual leave does a Senior get', null);
    expect(r.chunks.some((c) => c.content.includes('| Senior | 22 days |'))).toBe(true);
  });

  it("never shows one user another user's documents, chunks, files or answers", async () => {
    expect((await call(B.cookie, 'GET', '/api/documents')).json.documents).toEqual([]);
    expect((await call(B.cookie, 'GET', `/api/documents/${docId}/file`)).status).toBe(404);
    expect((await call(B.cookie, 'DELETE', `/api/documents/${docId}`)).status).toBe(404);
    expect((await retrieve(B.id, 'notice period resign days', null)).chunks).toEqual([]);
    expect(await scope(B.id).count('chunks')).toBe(0);
    expect(await scope(A.id).count('chunks')).toBeGreaterThan(0);
    // A caller cannot widen the filter: the scope's userId always wins.
    expect(await scope(B.id).find('documents', { userId: A.id })).toEqual([]);
    // Guessing another user's chunk id through the API fails too.
    const chunk = (await scope(A.id).find('chunks', {}, { limit: 1 }))[0];
    expect((await call(B.cookie, 'GET', `/api/documents/${docId}/chunks/${chunk._id}`)).status).toBe(404);
    // And B cannot open a chat against A's document.
    const conv = (await call(B.cookie, 'POST', '/api/conversations')).json.conversation;
    const ask = await call(B.cookie, 'POST', `/api/conversations/${conv.id}/messages`, JSON.stringify({ question: 'notice period', documentIds: [docId] }) as any);
    expect([404, 400]).toContain(ask.status);
  });

  it('answers only from the newest version after a re-upload', async () => {
    const before = await retrieve(A.id, 'notice period days resign', null);
    expect(before.chunks.map((c) => c.content).join(' ')).toContain('30 days written notice');
    const up = await upload(A.cookie, 'policy-v2.pdf', docId);
    expect(up.json.version).toBe(2);
    await waitReady(A.cookie, docId, 2);
    const after = await retrieve(A.id, 'notice period days resign', null);
    const text = after.chunks.map((c) => c.content).join(' ');
    expect(text).toContain('60 days');
    expect(text).not.toContain('30 days written notice');
    expect(after.chunks.every((c) => c.versionNo === 2)).toBe(true);
    expect(await scope(A.id).count('chunks', { versionNo: 1 })).toBe(0);
    expect(await scope(A.id).count('chunks', { active: false })).toBe(0);
  });

  it('treats an identical re-upload as a no-op', async () => {
    const up = await upload(A.cookie, 'policy-v2.pdf', docId);
    expect(up.json.unchanged).toBe(true);
  });

  it('rejects files that only pretend to be PDFs', async () => {
    const fd = new FormData();
    fd.append('file', new Blob(['hello, definitely not a pdf']), 'fake.pdf');
    expect((await call(A.cookie, 'POST', '/api/documents', fd)).status).toBe(400);
  });

  it('deletes everything when a document is deleted, including chat turns built from it', async () => {
    const s = scope(A.id);
    const conv = await s.insert('conversations', { title: 'x', createdAt: new Date() });
    const q = await s.insert('messages', { conversationId: conv._id, role: 'user', content: 'notice?', createdAt: new Date() });
    const a = await s.insert('messages', { conversationId: conv._id, role: 'assistant', content: '60 days [1]', replyTo: q._id, createdAt: new Date() });
    await s.insert('message_citations', { messageId: a._id, documentId: docId, chunkId: 'x', docName: 'policy.pdf', versionNo: 2, pageStart: 1, pageEnd: 1, marker: 1, quote: 'give 60 days written notice' });

    const dir = path.join(config.UPLOAD_DIR, A.id);
    expect(readdirSync(dir).length).toBeGreaterThan(0);
    expect((await call(A.cookie, 'DELETE', `/api/documents/${docId}`)).status).toBe(200);
    for (const t of ['chunks', 'document_versions', 'documents', 'jobs', 'message_citations', 'messages'] as const) {
      expect(await s.count(t), t).toBe(0);
    }
    expect(existsSync(dir) ? readdirSync(dir).length : 0).toBe(0);
    expect((await retrieve(A.id, 'annual leave senior', null)).chunks).toEqual([]);
  });

  it('deletes the whole account and its data', async () => {
    expect((await call(B.cookie, 'DELETE', '/api/auth/account')).status).toBe(200);
    expect(await rawDb().collection('users').countDocuments({ _id: B.id as any })).toBe(0);
  });
});
