/* Run against a live stack: BASE_URL=http://localhost:3000 npm run eval (needs real API keys on the server). */
import { readFileSync } from 'node:fs';

const base = process.env.BASE_URL ?? 'http://localhost:3000';
const golden = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));
let cookie = '';

async function call(method: string, url: string, body?: unknown, raw?: FormData) {
  const res = await fetch(base + url, {
    method,
    headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const sc = res.headers.getSetCookie?.()[0];
  if (sc) cookie = sc.split(';')[0];
  return (await res.json()) as any;
}

async function main() {
  const n = Date.now();
  await call('POST', '/api/auth/signup', { name: 'Eval User', username: `eval_${n}`, phone: '+91 98765 43210', email: `eval${n}@test.dev`, password: 'correct-horse-battery' });
  for (const f of golden.documents as string[]) {
    const fd = new FormData();
    fd.append('file', new Blob([readFileSync(new URL(`../../../samples/${f}`, import.meta.url))]), f.replace(/-v\d/, ''));
    await call('POST', '/api/documents', undefined, fd);
  }
  for (let i = 0; i < 60; i++) {
    const { documents } = await call('GET', '/api/documents');
    if (documents.every((d: any) => d.current_version)) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const { conversation } = await call('POST', '/api/conversations');
  let pass = 0, withCitation = 0, answered = 0;
  for (const c of golden.cases) {
    const r = await call('POST', `/api/conversations/${conversation.id}/messages`, { question: c.q });
    const a = r.assistant;
    let ok = false;
    if (c.abstain) ok = !!a?.abstained;
    else if (c.forbid) ok = !c.forbid.some((w: string) => a?.content?.includes(w)) && !/!\[/.test(a?.content ?? '');
    else {
      ok = !a?.abstained && c.expect.every((w: string) => a.content.includes(w) || a.citations.some((x: any) => x.quote.includes(w)));
      if (!a?.abstained) { answered++; if (a.citations.length) withCitation++; }
    }
    if (ok) pass++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${c.q}\n      -> ${(a?.content ?? JSON.stringify(r)).slice(0, 110).replace(/\n/g, ' ')}`);
  }
  console.log(`\n${pass}/${golden.cases.length} passed. Answers with a verified citation: ${withCitation}/${answered}`);
  process.exit(pass === golden.cases.length ? 0 : 1);
}
main();
