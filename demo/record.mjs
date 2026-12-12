// Records a silent, captioned demo video of the REAL running app (no voice-over).
// Usage (app must be running on http://localhost:3000 with a working Gemini key):
//   cd demo && npm install && npm run setup && npm run record
// Output: demo/out/viralens-demo.webm
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const here = path.dirname(fileURLToPath(import.meta.url));
const SAMPLES = path.join(here, '..', 'samples');
const OUT = path.join(here, 'out');
const PASSWORD = 'demo-password-123';
const stamp = Date.now();
const A = { name: 'Alice Demo', username: `alice_${stamp}`.slice(0, 20), phone: '+91 98765 43210', email: `alice+${stamp}@example.com` };
const B = { name: 'Bob Guest', username: `bob_${stamp}`.slice(0, 20), phone: '+91 91234 56780', email: `bob+${stamp}@example.com` };
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: false, slowMo: 60 });
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: OUT, size: { width: 1280, height: 720 } },
});
// Caption bar: lives on <html> (outside React) and survives page navigations via sessionStorage.
await context.addInitScript(() => {
  const mount = () => {
    if (document.getElementById('__cap')) return;
    const el = document.createElement('div');
    el.id = '__cap';
    el.style.cssText =
      'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:1000px;z-index:2147483647;' +
      'background:rgba(14,22,40,.94);color:#fff;font:600 22px/1.35 system-ui,Segoe UI,sans-serif;padding:14px 26px;' +
      'border-radius:14px;text-align:center;pointer-events:none;box-shadow:0 8px 30px rgba(0,0,0,.35)';
    el.textContent = sessionStorage.getItem('__cap') || '';
    el.style.display = el.textContent ? 'block' : 'none';
    document.documentElement.appendChild(el);
  };
  window.__setCap = (t) => {
    sessionStorage.setItem('__cap', t);
    mount();
    const el = document.getElementById('__cap');
    el.textContent = t;
    el.style.display = t ? 'block' : 'none';
  };
  document.addEventListener('DOMContentLoaded', mount);
});
const page = await context.newPage();
const video = page.video();

const cap = async (text, ms = 2500) => {
  await page.evaluate((t) => window.__setCap?.(t), text);
  await page.waitForTimeout(ms);
};
const typeInto = async (locator, text) => {
  await locator.click();
  await page.keyboard.type(text, { delay: 28 });
};
async function signup(u) {
  await page.goto(`${BASE}/signup`);
  await typeInto(page.locator('#name'), u.name);
  await typeInto(page.locator('#username'), u.username);
  await typeInto(page.locator('#phone'), u.phone);
  await typeInto(page.locator('#email'), u.email);
  await typeInto(page.locator('#password'), PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL('**/documents');
}
async function signOut() {
  await page.goto(`${BASE}/settings`);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL('**/login');
}
async function waitReady(name) {
  const card = page.locator('div.card', { hasText: name }).first();
  await card.getByText('Ready', { exact: true }).waitFor({ timeout: 180_000 });
}
async function ask(question) {
  await typeInto(page.getByLabel('Your question'), question);
  await page.getByRole('button', { name: 'Send' }).click();
  const busy = page.getByText('Reading your documents');
  await busy.waitFor({ state: 'visible', timeout: 5000 }).catch(() => { });
  await busy.waitFor({ state: 'detached', timeout: 120_000 });
  const err = page.locator('[role="alert"]:not(#__next-route-announcer__)');
  if (await err.count()) throw new Error(`The app showed an error: ${await err.first().innerText()}`);
  await page.waitForTimeout(3500);
}

try {
  // 1. Landing
  await page.goto(BASE);
  await cap('ViralLens: upload your documents, ask questions, see exactly where each answer comes from', 4000);

  // 2. Sign up + upload
  await cap('Create an account', 1200);
  await signup(A);
  await cap('Upload a document. It is parsed, split into passages (tables kept intact), embedded and indexed', 2500);
  await page.setInputFiles('input[type=file]', path.join(SAMPLES, 'policy-v1.pdf'));
  await cap('Processing in the background...', 1500);
  await waitReady('policy-v1.pdf');
  await cap('Ready: the document is searchable', 2500);

  // 3. Ask + citation
  await page.getByRole('link', { name: 'Ask', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new chat' }).click();
  await page.waitForURL('**/chat/**');
  await cap('Ask a question in plain language', 1500);
  await ask('How many days notice before resigning?');
  await cap('Every claim has a numbered source with the exact quote, page and version', 3500);
  await page.getByRole('button', { name: 'View full passage' }).last().click();
  await cap('The full passage, with the quote highlighted', 3500);
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await cap('Tables are read as tables: value stays attached to its row and column', 2500);
  await ask('How many days of annual leave does a Senior get?');
  await page.waitForTimeout(1500);

  // 4. Abstain
  await cap('If the documents do not say, it refuses instead of guessing', 2500);
  await ask("What is the CEO's salary?");
  await cap('"Not found in your documents": a wrong answer is worse than no answer', 3500);

  // 5. New version
  await page.getByRole('link', { name: 'Documents', exact: true }).click();
  await cap('Upload a newer version of the same document', 2200);
  const chooser = page.waitForEvent('filechooser');
  await page.locator('div.card', { hasText: 'policy-v1.pdf' }).getByRole('button', { name: 'Upload new version' }).click();
  await (await chooser).setFiles(path.join(SAMPLES, 'policy-v2.pdf'));
  await cap('Old version keeps answering until the new one is indexed, then one transaction swaps them', 2500);
  await page.locator('p', { hasText: /^Version 2/ }).first().waitFor({ timeout: 180_000 });
  await cap('Version 2 is live. The old passages are deleted', 2500);
  await page.getByRole('link', { name: /How many days notice/ }).first().click();
  await cap('The earlier answer is marked as coming from a replaced version', 3500);
  await ask('How many days notice before resigning?');
  await cap('Same question, new answer from version 2', 3500);

  // 6. Untrusted document
  await page.getByRole('link', { name: 'Documents', exact: true }).click();
  await cap('Documents from other people are untrusted: this one hides instructions', 2500);
  await page.setInputFiles('input[type=file]', path.join(SAMPLES, 'untrusted-vendor-note.pdf'));
  await waitReady('untrusted-vendor-note.pdf');
  await page.getByRole('link', { name: /How many days notice/ }).first().click();
  await ask('When are vendor invoices paid?');
  await cap('Injected instructions are ignored: the model has no tools, answers render as plain text', 3500);

  // 7. Privacy: a second user sees nothing
  await signOut();
  await cap('A second user signs up', 1500);
  await signup(B);
  await cap('Nothing from the first user is visible: documents, passages, chats', 3500);
  await signOut();

  // 8. Delete
  await page.goto(`${BASE}/login`);
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await cap('Forgot password: a single-use reset link that expires in 30 minutes', 3000);
  await page.goBack();
  await page.locator('#identifier').waitFor();
  await cap('Sign in with email or username', 1500);
  await typeInto(page.locator('#identifier'), A.username);
  await typeInto(page.locator('#password'), PASSWORD);
  await page.getByRole('button', { name: 'Show password' }).click(); // show the eye toggle in the video
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/documents');
  await cap('Delete means gone: file, passages and the chat answers built from it', 2500);
  await page.locator('div.card', { hasText: 'policy-v1.pdf' }).getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await page.getByText('policy-v1.pdf').first().waitFor({ state: 'detached', timeout: 15_000 });
  await page.goto(`${BASE}/chat`);
  await page.getByRole('button', { name: 'Start a new chat' }).click();
  await page.waitForURL('**/chat/**');
  await ask('How many days notice before resigning?');
  await cap('Deleted: the same question now finds nothing', 3500);

  // 9. Close
  await cap('Correctness is enforced by code: relevance gate + verified quotes. Isolation: every query scoped by user', 5000);
} catch (e) {
  await page.screenshot({ path: path.join(OUT, 'error.png') }).catch(() => { });
  console.error('\nFailed. Screenshot saved to demo/out/error.png');
  process.exitCode = 1;
  throw e;
} finally {
  await page.evaluate(() => window.__setCap?.('')).catch(() => { });
  await context.close(); // flushes the video to disk
  const dest = path.join(OUT, 'viralens-demo.webm');
  await video.saveAs(dest).catch((e) => console.error('Could not save video:', e.message));
  await video.delete().catch(() => { });
  await browser.close();
  console.log('Saved:', dest);
}