import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe('Gemini provider wiring (mocked HTTP)', () => {
  it('embeds in 1536 dimensions through batchEmbedContents', async () => {
    process.env.EMBEDDINGS_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'test-key';
    const calls: any[] = [];
    vi.stubGlobal('fetch', async (url: string, init: any) => {
      calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
      const n = JSON.parse(init.body).requests.length;
      return new Response(JSON.stringify({ embeddings: Array.from({ length: n }, () => ({ values: new Array(1536).fill(0.1) })) }), { status: 200 });
    });
    const { embed } = await import('../src/services/embed.js');
    const out = await embed(['a', 'b', 'c']);
    expect(out).toHaveLength(3);
    expect(out[0]).toHaveLength(1536);
    expect(calls[0].url).toContain('gemini-embedding-001:batchEmbedContents');
    expect(calls[0].body.requests[0].outputDimensionality).toBe(1536);
    expect(calls[0].headers['x-goog-api-key']).toBe('test-key');
  });

  it('retries on 429 and then succeeds', async () => {
    process.env.EMBEDDINGS_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'test-key';
    let n = 0;
    vi.stubGlobal('fetch', async () => (++n === 1
      ? new Response('{}', { status: 429 })
      : new Response(JSON.stringify({ embeddings: [{ values: new Array(1536).fill(0) }] }), { status: 200 })));
    const { embed } = await import('../src/services/embed.js');
    expect(await embed(['x'])).toHaveLength(1);
    expect(n).toBe(2);
  });
});
