'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { AuthShell } from '@/components/AuthShell';
import { PasswordInput } from '@/components/PasswordInput';
import { api } from '@/lib/api';

function ResetForm() {
  const token = useSearchParams().get('token') ?? '';
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw !== pw2) return setError('The two passwords do not match.');
    setBusy(true);
    setError('');
    try {
      await api('/auth/reset', { method: 'POST', json: { token, password: pw } });
      setOk(true);
    } catch (err: any) {
      setError(err.message);
    }
    setBusy(false);
  }

  if (!token) {
    return (
      <div>
        <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2.5 text-sm text-bad">This reset link is incomplete. Request a new one.</p>
        <Link href="/forgot-password" className="btn-primary mt-4 w-full">Request a new link</Link>
      </div>
    );
  }
  if (ok) {
    return (
      <div className="space-y-4">
        <div className="flex gap-3 rounded-xl bg-ok/10 p-4 text-ok"><CheckCircle2 size={20} className="mt-0.5 shrink-0" /><p className="text-[15px]">Your password has been changed.</p></div>
        <Link href="/login" className="btn-primary w-full">Sign in</Link>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="pw" className="mb-1.5 block text-sm font-semibold">New password</label>
        <PasswordInput id="pw" value={pw} onChange={setPw} minLength={10} autoComplete="new-password" />
        <p className="mt-1.5 text-[13px] text-mute">At least 10 characters.</p>
      </div>
      <div>
        <label htmlFor="pw2" className="mb-1.5 block text-sm font-semibold">Confirm new password</label>
        <PasswordInput id="pw2" value={pw2} onChange={setPw2} minLength={10} autoComplete="new-password" />
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2.5 text-sm text-bad">
          {error} {/expired|invalid/.test(error) && <Link href="/forgot-password" className="font-semibold underline">Request a new link</Link>}
        </p>
      )}
      <button className="btn-primary w-full" disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />} Change password</button>
    </form>
  );
}

export default function ResetPassword() {
  return (
    <AuthShell title="Choose a new password" subtitle="Use at least 10 characters.">
      <Suspense fallback={null}><ResetForm /></Suspense>
    </AuthShell>
  );
}
