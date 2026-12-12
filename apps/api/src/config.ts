import { z } from 'zod';

const bool = z.string().default('false').transform((v) => v === 'true');
const schema = z.object({
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().min(1),
  MONGODB_DB: z.string().default('viralens'),
  /** atlas: $vectorSearch + $search indexes. local: brute-force cosine in the app (tests, small corpora). */
  SEARCH_MODE: z.enum(['atlas', 'local']).default('atlas'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  ANTHROPIC_API_KEY: z.string().default(''),
  ANTHROPIC_MODEL: z.string().default('claude-sonnet-5-5'),
  EMBEDDINGS_PROVIDER: z.enum(['openai', 'gemini', 'fake']).default('openai'),
  LLM_PROVIDER: z.enum(['anthropic', 'gemini']).default('anthropic'),
  GEMINI_API_KEY: z.string().default(''),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GEMINI_EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
  OPENAI_API_KEY: z.string().default(''),
  EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  MAX_UPLOAD_MB: z.coerce.number().default(20),
  MAX_PAGES: z.coerce.number().default(300),
  MAX_DOCS_PER_USER: z.coerce.number().default(50),
  MIN_SIMILARITY: z.coerce.number().default(0.28),
  UPLOAD_DIR: z.string().default('./data/uploads'),
  COOKIE_SECURE: bool,
  /** Local testing only: no email provider is wired up, so show/log the reset link instead of mailing it. */
  DEV_SHOW_RESET_LINK: bool,
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}
export const config = parsed.data;
export const EMBED_DIM = 1536;
