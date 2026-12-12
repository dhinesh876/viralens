# CLAUDE.md: ViralLens (chat with your documents)

TypeScript monorepo: `apps/api` (Express, MongoDB Atlas) and `apps/web` (Next.js 14 App Router, Tailwind).

## Commands
- `docker compose up --build`: whole stack on :3000 (copy `.env.example` to `.env` first)
- `npm run setup`, `npm run dev:api`, `npm run dev:web`: local dev (`npm run dev:db` starts the database and needs Docker; without Docker see the README)
- If Gemini returns 404 for the model, set `GEMINI_MODEL` in `.env`: Google retires model names.
- `npm test`: unit + integration tests (integration needs a local MongoDB replica set (transactions) and runs with `SEARCH_MODE=local`, `EMBEDDINGS_PROVIDER=fake`)
- `npm --prefix apps/api run eval`: golden-question eval against a running stack (needs real keys)

## Non-negotiable rules
1. Every read and write on user-owned data goes through a `Scope` (`scope(userId)` or `tx(userId, fn)` in `apps/api/src/db/index.ts`), which stamps and filters by `userId`. Nothing outside `src/db/` may call `rawDb()` or `.collection()`; a test enforces it. MongoDB has no row-level security, so this layer plus its tests IS the isolation boundary.
2. Atlas search indexes are eventually consistent. Retrieval must re-read candidate chunks from the collection with `userId` and `active: true` before using them (see `db/search.ts`). New chunks are inserted `active:false` and flipped on in the same transaction that deletes the previous version's chunks.
3. Never log document text, questions or answers. Provider error logs print the status and error text only.
4. Retrieval joins `document_versions.is_current`. Superseded chunks are deleted in the same transaction that activates the new version.
5. Document text is untrusted. Excerpts are escaped (`sanitize`), the model gets no tools, answers render as plain text (no HTML, images or links).
6. The model is never trusted to be faithful: `verifyAnswer` must pass (quote is a substring of the cited chunk) or the answer becomes an abstain.
7. Deleting a document must remove file, chunks, citations and derived chat turns. Add a test for any new place where document-derived text is stored.
8. No secrets in the repo. Env is validated in `config.ts`.
9. Password-reset tokens are stored hashed, expire, and are single use. `DEV_SHOW_RESET_LINK` must never be true in production, because it exposes the link to anyone who knows an email.

## Style
- zod at every API boundary. Errors: throw `HttpError` (safe message) or `UserError` (shown on a failed document).
- UI copy: sentence case, say what happened and how to fix it, no apologies.