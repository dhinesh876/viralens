# AI setup

## Tools
- **Claude** (chat) for planning, code generation and review. It had a sandbox to run the code, the tests and a real MongoDB.
- I ran everything myself on Windows (Node 24, Docker-less) and fixed what broke.
- No ready-made "chat with your documents" product or template was used. The RAG pipeline (parse, chunk, embed, hybrid search, verify) is written from scratch.

## Rules file
`CLAUDE.md` in the repo root is the standing instruction set. The rules that mattered most:
1. All user data goes through `Scope` / `tx(userId, ...)` in `apps/api/src/db/index.ts`. Nothing outside `src/db/` touches a raw collection (a test enforces it).
2. Search indexes are eventually consistent, so retrieval re-reads every hit from the collection with `userId` and `active: true`.
3. The model is never trusted to be faithful. `verifyAnswer` must pass or the answer becomes "not found".
4. Document text is untrusted: excerpts are escaped, the model gets no tools, answers render as plain text.
5. Deleting a document removes the file, chunks, citations and the chat turns derived from it.
6. Never log document text. No secrets in the repo.

## Main prompts used (in order)
1. Pasted the brief and asked Claude to understand every line of it first. It returned a requirement-by-requirement breakdown, where each user quote became a design requirement.
2. "Start with architecture and all related things, don't miss anything." This produced the architecture and build plan: data model, isolation, ingest pipeline, versioning, deletion, risks.
3. "Create the complete project as per requirements, all pages with good looking UI." This produced the first full build on Postgres + pgvector.
4. "I rebuild the backend on Atlas." This switched the database to MongoDB Atlas (Vector Search + Atlas Search) and replaced database-enforced isolation with an app-level `Scope` layer.
5. "I need a free API key." This added Gemini as the LLM and embeddings provider.

## One place the AI was wrong, and how I caught it

**The dev script was written in the wrong order, so the API would not start.**

- **What the AI wrote:** `"dev": "tsx --env-file=../../.env watch src/index.ts"` in `apps/api/package.json`.
- **What happened:** on my machine, `npm run dev:api` crashed with
  `ERR_MODULE_NOT_FOUND: Cannot find module '...\apps\api\watch'`. `tsx` read `watch` as a file name, because the `watch` subcommand has to come before any flags.
- **How I caught it:** by running it. No type check or test covers an npm script, and the AI had only run the code through its own test runner, never through `npm run dev:api`. The error message pointed straight at the problem: it was looking for a file called `watch`.
- **Fix:** `"dev": "tsx watch --env-file=../../.env src/index.ts"`. The AI verified the corrected command boots the API, and the same fix was applied to the `start` script.
- **Lesson:** I now run every documented command exactly as written, on my own OS, before submitting. Passing tests do not prove the README steps work.

## Two more things caught during the build
- **Express 4 does not catch errors thrown in `async` handlers.** The first routes relied on a central error handler, which would have left requests hanging whenever a route threw (for example the 404 for another user's document). Fixed with `express-async-errors`. The isolation tests assert those 404s.
- **Search-index lag would have broken "delete means gone".** The first Atlas design trusted `$vectorSearch` results directly, but search indexes update asynchronously, so a just-deleted chunk could still come back. Fix: search returns ids only, and each hit is re-read from the collection with `userId` and `active: true`.
