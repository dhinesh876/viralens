import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { config } from '../config.js';
import { resetStore, userStore } from '../db/index.js';
import { HttpError } from '../lib/errors.js';
import { COOKIE, authLimiter, requireUser, setAuthCookie } from '../middleware/auth.js';
import { deleteAccount } from '../services/documents.js';

const r = Router();
const password = z.string().min(10, 'Use at least 10 characters.').max(200);
const signupBody = z.object({
  name: z.string().trim().min(2, 'Enter your full name.').max(80),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,20}$/, 'Username: 3 to 20 letters, numbers or underscores.'),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, 'Enter a valid phone number.')
    .refine((v) => { const n = v.replace(/\D/g, '').length; return n >= 7 && n <= 15; }, 'Enter a valid phone number.'),
  email: z.string().trim().toLowerCase().email('Enter a valid email.').max(200),
  password,
});
const DUMMY = bcrypt.hashSync('not-a-real-password', 12);
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const pub = (u: any) => ({ id: u._id, email: u.email, name: u.name ?? null, username: u.username ?? null, phone: u.phone ?? null, created_at: u.createdAt });

r.post('/signup', authLimiter, async (req, res) => {
  const b = signupBody.parse(req.body);
  const out = await userStore.create({ email: b.email, passwordHash: await bcrypt.hash(b.password, 12), name: b.name, username: b.username, phone: b.phone });
  if ('conflict' in out) {
    throw out.conflict === 'username'
      ? new HttpError(409, 'That username is taken. Choose another.', 'username_taken')
      : new HttpError(409, 'An account with this email already exists.', 'email_taken');
  }
  setAuthCookie(res, out.doc._id as string);
  res.status(201).json({ user: pub(out.doc) });
});

/** Sign in with email or username. */
r.post('/login', authLimiter, async (req, res) => {
  const { identifier, password: pw } = z.object({
    identifier: z.string().trim().toLowerCase().min(1, 'Enter your email or username.').max(200),
    password: z.string().min(1, 'Enter your password.').max(200),
  }).parse({ identifier: req.body?.identifier ?? req.body?.email, password: req.body?.password });
  const u = identifier.includes('@') ? await userStore.byEmail(identifier) : await userStore.byUsername(identifier);
  const ok = await bcrypt.compare(pw, (u?.passwordHash as string) ?? DUMMY);
  if (!u || !ok) throw new HttpError(401, 'Email, username or password is incorrect.', 'bad_credentials');
  setAuthCookie(res, u._id as unknown as string);
  res.json({ user: pub(u) });
});

/**
 * Forgot password. The reply is identical whether or not the email exists. No email provider is wired up in this version,
 * so with DEV_SHOW_RESET_LINK=true the link is logged and returned for local testing; otherwise nothing is delivered.
 */
r.post('/forgot', authLimiter, async (req, res) => {
  const { email } = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email.') }).parse(req.body);
  const u = await userStore.byEmail(email);
  let devLink: string | undefined;
  if (u) {
    const token = crypto.randomBytes(32).toString('hex');
    await resetStore.create(u._id as unknown as string, sha(token), new Date(Date.now() + 30 * 60_000));
    if (config.DEV_SHOW_RESET_LINK) {
      devLink = `${config.WEB_ORIGIN}/reset-password?token=${token}`;
      console.log(`[password reset] ${email}: ${devLink}`);
    }
  }
  res.json({ ok: true, ...(devLink ? { devLink } : {}) });
});

r.post('/reset', authLimiter, async (req, res) => {
  const { token, password: pw } = z.object({ token: z.string().min(20).max(200), password }).parse(req.body);
  const rec = await resetStore.consume(sha(token));
  if (!rec) throw new HttpError(400, 'This reset link is invalid or has expired. Request a new one.', 'bad_token');
  await userStore.setPassword(rec.userId, await bcrypt.hash(pw, 12));
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

r.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

r.get('/me', requireUser, async (req, res) => {
  const u = await userStore.byId(req.userId!);
  if (!u) throw new HttpError(401, 'Sign in to continue.', 'unauthorized');
  res.json({ user: pub(u) });
});

r.delete('/account', requireUser, async (req, res) => {
  await deleteAccount(req.userId!);
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

export default r;
