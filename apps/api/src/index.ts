import 'express-async-errors';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import multer from 'multer';
import { ZodError } from 'zod';
import { config } from './config.js';
import { connectAndPrepare, pingDb } from './db/index.js';
import { HttpError } from './lib/errors.js';
import { originCheck } from './middleware/auth.js';
import auth from './routes/auth.js';
import conversations from './routes/conversations.js';
import documents from './routes/documents.js';
import { startWorker } from './services/ingest.js';

export const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet());
app.use(cookieParser());
app.use(express.json({ limit: '100kb' }));
app.use(originCheck);

app.get('/api/health', async (_req, res) => {
  await pingDb();
  res.json({ ok: true });
});
app.use('/api/auth', auth);
app.use('/api/documents', documents);
app.use('/api/conversations', conversations);

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) return void res.status(400).json({ error: { code: 'invalid', message: err.issues[0]?.message ?? 'Invalid request.' } });
  if (err instanceof HttpError) return void res.status(err.status).json({ error: { code: err.code, message: err.message } });
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? `That file is larger than ${config.MAX_UPLOAD_MB} MB.` : 'Upload failed.';
    return void res.status(400).json({ error: { code: 'upload', message: msg } });
  }
  console.error(err);
  res.status(500).json({ error: { code: 'server', message: 'Something went wrong on our side. Try again.' } });
});

async function main() {
  for (let i = 0; ; i++) {
    try { await connectAndPrepare(); break; } catch (e) { if (i > 20) throw e; await new Promise((r) => setTimeout(r, 1500)); }
  }
  startWorker();
  app.listen(config.PORT, () => console.log(`API listening on :${config.PORT}`));
}
if (process.env.VITEST === undefined) main().catch((e) => { console.error(e); process.exit(1); });
