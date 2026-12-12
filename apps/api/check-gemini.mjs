// Run from apps/api:  node --env-file=../../.env check-gemini.mjs
const key = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
if (!key) { console.log('GEMINI_API_KEY is empty in .env'); process.exit(1); }
const base = 'https://generativelanguage.googleapis.com/v1beta';
const post = async (label, url, body) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) });
  const t = await r.text();
  console.log(`\n[${label}] HTTP ${r.status}\n${t.slice(0, 400)}`);
};
const contents = [{ role: 'user', parts: [{ text: 'Reply with the word: hello' }] }];
console.log('model:', model);
await post('1 plain', `${base}/models/${model}:generateContent`, { contents });
await post('2 with thinkingConfig + json', `${base}/models/${model}:generateContent`, {
  contents, generationConfig: { temperature: 0, maxOutputTokens: 50, thinkingConfig: { thinkingBudget: 0 }, responseMimeType: 'application/json' },
});
const list = await (await fetch(`${base}/models?pageSize=100`, { headers: { 'x-goog-api-key': key } })).json();
console.log('\nModels your key can call generateContent on:');
for (const m of list.models ?? []) if ((m.supportedGenerationMethods ?? []).includes('generateContent') && /flash/i.test(m.name)) console.log(' ', m.name.replace('models/', ''));
