'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, Loader2, MailCheck } from 'lucide-react';
import { AuthShell } from '@/components/AuthShell';
import { api } from '@/lib/api';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ devLink?: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      setDone(await api<{ devLink?: string }>('/auth/forgot', { method: 'POST', json: { email } }));
    } catch (err: any) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <AuthShell title="Forgot your password?" subtitle="Enter your account email and we’ll create a reset link that works for 30 minutes.">
      {done ? (
        <div className="space-y-4">
          <div className="flex gap-3 rounded-xl bg-ok/10 p-4 text-ok">
            <MailCheck size={20} className="mt-0.5 shrink-0" />
            <p className="text-[15px]">If an account exists for <b>{email}</b>, a reset link has been created.</p>
          </div>
          {done.devLink ? (
            <div className="rounded-xl border border-line bg-white p-4 text-[14px]">
              <p className="font-semibold">Local testing</p>
              <p className="mt-1 text-mute">Email sending isn’t set up in this version, so here is your link:</p>
              <a href={done.devLink} className="mt-2 block break-all font-semibold text-cobalt hover:underline">Open the reset page</a>
            </div>
          ) : (
            <p className="text-[14px] text-mute">Email delivery isn’t configured in this version, so no message is sent.</p>
          )}
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-semibold">Email</label>
            <input id="email" type="email" required autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {error && <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2.5 text-sm text-bad">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />} Create reset link</button>
        </form>
      )}
      <Link href="/login" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-cobalt hover:underline"><ArrowLeft size={15} /> Back to sign in</Link>
    </AuthShell>
  );
}
