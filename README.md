# ViralLens: chat with your documents

Sign up, upload PDFs, ask questions in plain language. Every answer cites the page and the exact passage it came from, and the app says
"not found" instead of guessing. Built from scratch (no RAG framework): Next.js + Tailwind, Express, **MongoDB Atlas** (Vector Search + Atlas Search), Claude or Gemini for answers.

## Run it

**Docker, with a local database.** Uses the `mongodb-atlas-local` image, which supports `$vectorSearch` and `$search`.
```bash
cp .env.example .env            # free: set GEMINI_API_KEY + JWT_SECRET. Paid: Claude + OpenAI (see the file)
docker compose up --build       # then open http://localhost:3000
```

**Docker, with cloud Atlas.** Create a free M0 cluster, allow your IP, and paste its connection string into `MONGODB_URI` in `.env`
(search indexes are created automatically on first start and take a minute to build), then:
```bash
docker compose up --build api web
```

Demo files are in `samples/`: `policy-v1.pdf` then `policy-v2.pdf` (versioning and a leave table), and `untrusted-vendor-note.pdf` (prompt injection).

## Run without Docker (local dev)

**You need:** Node 20.6 or newer (`node -v`), a MongoDB (pick A or B below), and a free Gemini key from https://aistudio.google.com/apikey.

**1. Install**
```bash
npm run setup
```

**2. Create `.env`** in the project root (`cp .env.example .env`) and set the values below. `MONGODB_URI` is required without Docker; use `SEARCH_MODE=atlas` for database option A and `SEARCH_MODE=local` for option B (see step 3). Keep comments on their own lines, not after a value.
```dotenv
LLM_PROVIDER=gemini
EMBEDDINGS_PROVIDER=gemini
GEMINI_API_KEY=your-key
# Google retires model names; change this if you get a 404
GEMINI_MODEL=gemini-3.5-flash-lite
# local only: shows the forgot-password link on screen
DEV_SHOW_RESET_LINK=true
JWT_SECRET=any-random-string-of-16-or-more-characters
MONGODB_URI=...
MONGODB_DB=viralens
SEARCH_MODE=...
WEB_ORIGIN=http://localhost:3000
```

**3. Choose a database**

**A. Cloud Atlas free tier (recommended: real Vector Search and Atlas Search).**
1. Create a free **M0** cluster at https://cloud.mongodb.com.
2. **Database Access**: add a user and password (avoid special characters, or URL-encode them).
3. **Network Access**: add your IP (or `0.0.0.0/0` for testing).
4. **Connect, Drivers**: copy the string and put it in `.env`:
   ```dotenv
   MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/
   SEARCH_MODE=atlas
   ```
5. On first start the API creates two search indexes. Wait for `search indexes ready` in the API log (1 to 2 minutes). Until then questions return "Search is still starting up".

**B. Local MongoDB Community Server (no Atlas Search; search runs inside the app).** Transactions need a replica set, so start `mongod` with one:
```bash
# macOS / Linux
mkdir -p ./data/mongo
mongod --replSet rs0 --dbpath ./data/mongo --bind_ip 127.0.0.1
# in a second terminal, once only:
mongosh --eval "rs.initiate()"
```
```bat
:: Windows (after installing MongoDB Community Server and mongosh)
mkdir C:\data\rs0
mongod --replSet rs0 --dbpath C:\data\rs0
:: in a second terminal, once only:
mongosh --eval "rs.initiate()"
```
```dotenv
MONGODB_URI=mongodb://127.0.0.1:27017/?directConnection=true
SEARCH_MODE=local
```
`SEARCH_MODE=local` uses brute-force cosine search in the app. It is fine for testing and small document sets; use Atlas for anything bigger.

**4. Start the app** in two terminals from the project root:
```bash
npm run dev:api     # wait for: API listening on :4000
npm run dev:web     # then open http://localhost:3000 (use localhost, not 127.0.0.1)
```

**5. Try it:** sign up, upload `samples/policy-v1.pdf`, wait for **Ready**, ask "How many days notice before resigning?", then upload `policy-v2.pdf` with **Upload new version** and ask again.

**Tests** (`npm test`) need database option B running (a replica set on `localhost:27017`; transactions require one). They use a fake embedder and `SEARCH_MODE=local`, so no keys are needed.
**Eval:** `npm --prefix apps/api run eval` against a running stack with real keys.

**Troubleshooting**
- `Invalid environment: MONGODB_URI`: it is empty. It must be set when you run without Docker.
- `Server selection timed out`: Atlas is blocking your IP (Network Access), or `mongod` is not running.
- `Authentication failed`: wrong Atlas user or password, or special characters not URL-encoded.
- `Cross-origin request blocked`: you opened `127.0.0.1`. Use `localhost`.
- `free Gemini quota is used up`: wait a minute and retry.
- `no longer available to new users` (404 from Gemini): set `GEMINI_MODEL` in `.env` to a current model name and restart the API.

## What the app does
Pages: landing, sign up, sign in, documents (upload, status, new version, download, delete), ask (chats, document scope picker, citations,
source viewer), settings (sign out, data handling, delete account).

## How it works

```
Browser -> Next.js (same-origin /api proxy) -> Express -> MongoDB Atlas
                                                  |-> worker: parse -> chunk -> embed -> activate version
                                                  |-> embeddings API, LLM API (Gemini or Claude)
```

**Ingest.** Uploads are validated (magic bytes, size, page cap) and stored under a random name. A MongoDB-backed queue (atomic `findOneAndUpdate` claim)
feeds a worker that parses the PDF with `pdfjs-dist`, rebuilds lines from text positions, detects tables, chunks, embeds, and activates the version.
Tables become markdown chunks that are never split mid-row, with the header row repeated in every chunk; a table continuing on the next page inherits
the previous header. Scanned or password-protected PDFs fail with a clear message instead of silently producing nothing.

**Versions.** Re-uploading the same filename (or "Upload new version") makes version N+1. New chunks are inserted as `active:false` (invisible to every query),
the worker waits until Atlas has indexed them, then **one multi-document transaction** flips them live and deletes the previous version's chunks.
The old version keeps answering until that moment. Identical content is a no-op. A failed new version leaves the old one in place.

**Ask.** The question is embedded; Atlas Vector Search and Atlas Search (keyword) both run, pre-filtered by `userId` and `active`, and are merged with
reciprocal rank fusion. Search returns ids only: every candidate is **re-read from the collection** with `userId` and `active:true`, because search indexes
are eventually consistent and could otherwise return a chunk that was just deleted. A relevance gate abstains before calling the model when evidence is weak.
Otherwise the model gets numbered, delimited excerpts and must return JSON with an answer, markers and a verbatim quote per marker. The server verifies every quote is
a substring of the cited chunk. Unmatched citations are stripped; an answer left with no verified citation becomes "not found".

**Privacy.** MongoDB has no row-level security, so isolation lives in one place: every read and write on user data goes through a `Scope` that stamps and filters
by `userId` (applied last, so callers cannot override it). A test fails the build if any code outside `src/db/` touches a raw collection, and tests cover cross-user
access to documents, files, chunks, citations and chats. Also: no shared caches, random file names, 404 (not 403) for other users' IDs, no document text in logs.

**Delete.** In one transaction: chunks and embeddings, version rows, jobs, citations, and the chat turns that cited the document; then the stored files.
Account deletion removes everything.

## Decisions and trade-offs

| Decision | Why | Cost |
|---|---|---|
| MongoDB Atlas (Vector Search + Search) | One managed store with transactions, vector and keyword search; free tier for a deployed demo | No row-level security: isolation is enforced by app code and tests, which is weaker than a database-enforced policy |
| Re-read search hits from the collection | Search indexes lag; this makes deleted or superseded chunks impossible to surface | One extra query per question |
| Abstain before the LLM; verify quotes after | "Wrong is worse than nothing" enforced in code, not by prompt | Some true answers are refused when evidence is weak or quotes are paraphrased |
| Replace-in-place versions (old chunks deleted) | Users can't have answers from the old one | No version history or rollback |
| Delete removes chat turns that used the doc | An answer is information taken from the doc | Chats lose some turns |
| Plain-text answers, no markdown, images or links | Closes the markdown-image exfiltration channel from injected text | Less rich formatting |
| Heuristic table detection | Works offline, fast, testable | See risks |
| Local disk for files, Mongo job queue | One-command run, no Redis or S3 to explain | Swap behind `storage.ts` for production |
| `SEARCH_MODE=local` (brute-force cosine) | Lets tests and small setups run on plain MongoDB | Does not scale; Atlas mode is the default |

## The decision I'd defend hardest
Correctness is enforced by code, not by trusting the model. Users said a wrong answer is worse than no answer, so two checks sit outside the model:
a relevance gate abstains before the model is even called when the evidence is weak, and every claim must carry a verbatim quote that the server verifies is
really in the cited passage. Unmatched citations are stripped, and an answer with no verified source becomes "not found". The cost is that some true answers are
refused when the wording is paraphrased. I chose that on purpose: I would rather lose recall than show a confident wrong answer.

## Accounts
Sign up collects full name, username (unique), phone and email. Sign in works with email or username. Passwords have a show/hide toggle.
**Forgot password:** a single-use token (stored hashed, 30-minute expiry) is created and the reset page sets a new password. No email provider is wired up, so
with `DEV_SHOW_RESET_LINK=true` the link is shown on screen and logged for local testing; with it off, nothing is delivered. A real deployment needs an email service (see below).

## Not built, and why
OCR for scans (clear error instead; vision OCR is the next step), OAuth, teams and sharing (the brief says private), email delivery for password reset and email verification
(needs an email provider), streaming (verification needs the full answer first), reranker models (measure first), DOCX, virus scanning (parse limits and
timeouts only), per-user encryption keys.

## Biggest risks
1. **Wrong answers that look right**, especially from a mis-parsed table. The gate and quote check reduce this; they cannot catch a verbatim quote from the wrong column.
2. **Isolation is app-enforced.** One query that bypasses `Scope` leaks data. The guard test and CLAUDE.md rule reduce this; the database would not stop it.
3. **Table extraction is heuristic.** Borderless, merged-cell or rotated tables degrade quietly. Next step: send low-confidence table pages to a vision model.
4. **Prompt injection** is mitigated (delimiting, no tools, plain-text rendering), not solved.
5. **Third-party processing.** Questions and passage text go to the embedding and LLM providers. Settings tells users.
6. **Deletion is complete in the app**, but Atlas backups, oplog and provider logs can retain data for a while.
7. **Search index lag** means a new document is briefly not searchable; the worker waits for it before activating, but a very slow index build would delay "Ready".
8. **Cost and abuse.** Rate limits and per-user quotas exist; there is no spend cap.
9. **Fixed top-k** can miss answers spread across many pages.

## AI setup
`CLAUDE.md`, and `docs/ai-notes.md` (including where the AI was wrong and how it was caught).

## Free and paid model setups
Default in `.env.example` is **Gemini** (free tier, one key) for both embeddings and answers. Claude + OpenAI embeddings is the paid alternative
(`LLM_PROVIDER=anthropic`, `EMBEDDINGS_PROVIDER=openai`). Embedding models score similarity on different scales, so the abstain threshold `MIN_SIMILARITY` (default 0.28) should be
tuned for your provider: set it in `.env` and check the effect with `npm --prefix apps/api run eval`. Gemini scores unrelated text higher than OpenAI does,
so a higher value (for example 0.5) may suit it better. The quote check still protects you if the gate is too loose.
Free tiers have rate limits; the embedder and the answer call retry with backoff on 429.