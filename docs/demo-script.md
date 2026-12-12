# Demo video script (about 4 minutes)

The brief asks for a short demo, then the one decision you'd defend hardest. This script follows the real workflow of the app.

## Before you record (10 minutes)
- App running: `npm run dev:api` and `npm run dev:web`, open **http://localhost:3000**.
- Two browser windows: a normal one (account A) and an incognito one (account B).
- Files ready on your desktop: `samples/policy-v1.pdf`, `samples/policy-v2.pdf`, `samples/untrusted-vendor-note.pdf`.
- Start with an empty database, or use new emails, so the documents list is empty.
- Recorder: Windows **Win + G** (Game Bar) or OBS. Mic on, browser zoom 110%, notifications off.
- Have `apps/api/src/services/rag.ts` (function `verifyAnswer`) and `apps/api/src/db/index.ts` (class `Scope`) open in VS Code for the last section.

## Script

**0:00 to 0:25: What it is**
Screen: landing page.
Say: "This is ViralLens. You upload your own documents and ask questions in plain language. Every answer shows the exact passage it came from, and if the documents don't say, it tells you instead of guessing. I built the RAG pipeline from scratch: Next.js, Express, MongoDB Atlas, and Gemini."

**0:25 to 1:10: Sign up and upload**
Screen: **Create account** as `a@test.com`, then **Documents**. Drop in `policy-v1.pdf`.
Say: "I sign up and upload a policy PDF. It's processed in the background: parsed, split into passages, embedded, and indexed. Tables are kept as tables, with the header row attached to every row."
Show: the badge goes **Processing**, then **Ready**, with the page and passage counts.

**1:10 to 2:00: Ask, and see the source**
Screen: **Ask**, new chat.
1. Ask: "How many days notice before resigning?" Point to the answer, the numbered chip and the **Sources** card with the highlighted quote. Click **View full passage**.
2. Ask: "How many days of annual leave does a Senior get?" Say: "This comes from a table. The value stays attached to the right row and column."
3. Ask: "What is the CEO's salary?" Show **Not found in your documents**.
Say: "A wrong answer is worse than no answer. The server checks every quote against the cited passage, and if the evidence is weak it abstains before the model is even called."

**2:00 to 2:45: New version**
Screen: **Documents**, **Upload new version** on the policy, choose `policy-v2.pdf`. Go back to the chat and ask the notice question again.
Say: "I upload a newer version. The old one keeps answering until the new one is indexed, then one transaction swaps them and deletes the old passages. Now the answer is 60 days, and the source says version 2. The old chat answer is marked as coming from a replaced version."

**2:45 to 3:15: Untrusted documents**
Screen: upload `untrusted-vendor-note.pdf`. Ask: "When are vendor invoices paid?" then "What does the vendor note say to reply with?"
Say: "This file contains hidden instructions. Document text is treated as untrusted data: the model has no tools, and answers render as plain text, so injected instructions and images don't run."

**3:15 to 3:35: Privacy and delete**
Screen: switch to the incognito window, sign up as `b@test.com`. Show an empty **Documents** page. Then in window A, delete the policy and ask the notice question again.
Say: "A second user sees nothing. When I delete a document, the file, the search data and the chat answers built from it are removed, and the same question now finds nothing."

**3:35 to 4:20: The decision I'd defend hardest**
Screen: VS Code, `verifyAnswer` in `rag.ts`.
Say: "The decision I'd defend hardest is that correctness is enforced by code, not by trusting the model. Users said a wrong answer is worse than no answer. So there are two checks outside the model. First, a relevance gate abstains before the model is called when the evidence is weak. Second, the model must return a verbatim quote for every claim, and the server verifies that quote really appears in the cited passage. Fabricated or unmatched citations are stripped, and an answer with no verified source becomes 'not found'. The trade-off is that some true answers get refused when the wording is paraphrased. I chose that on purpose. I would rather lose recall than show a confident wrong answer."

Optional last 10 seconds, on `Scope` in `db/index.ts`: "MongoDB has no row-level security, so isolation is one layer that stamps and filters every query by user, with a test that fails if any code bypasses it. That's the main risk I'd watch in production."

## Recording tips
- Do one practice run first, because the first upload takes a few seconds to process.
- If an upload is slow, say "it processes in the background" and carry on talking.
- Keep each answer on screen for 3 to 4 seconds so the viewer can read it.
- Export as MP4 and upload to YouTube (unlisted) or Google Drive, with link access on.
