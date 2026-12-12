'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import { AuthShell } from './AuthShell';
import { PasswordInput } from './PasswordInput';

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
      {children}
      {hint && <p className="mt-1.5 text-[13px] text-mute">{hint}</p>}
    </div>
  );
}

export function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const router = useRouter();
  const signup = mode === 'signup';
  const [f, setF] = useState({ name: '', username: '', phone: '', email: '', identifier: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = signup
        ? { name: f.name, username: f.username, phone: f.phone, email: f.email, password: f.password }
        : { identifier: f.identifier, password: f.password };
      await api(`/auth/${mode}`, { method: 'POST', json: body });
      router.replace('/documents');
    } catch (err: any) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={signup ? 'Create your account' : 'Welcome back'}
      subtitle={signup ? 'Upload documents and start asking questions in a minute.' : 'Sign in to see your documents and chats.'}>
      <form onSubmit={submit} className="space-y-4">
        {signup ? (
          <>
            <Field id="name" label="Full name">
              <input id="name" required minLength={2} autoComplete="name" className="input" value={f.name} onChange={set('name')} />
            </Field>
            <Field id="username" label="Username" hint="3 to 20 letters, numbers or underscores.">
              <input id="username" required minLength={3} maxLength={20} autoComplete="username" autoCapitalize="none" className="input" value={f.username} onChange={set('username')} />
            </Field>
            <Field id="phone" label="Phone number">
              <input id="phone" type="tel" required autoComplete="tel" placeholder="+91 98765 43210" className="input" value={f.phone} onChange={set('phone')} />
            </Field>
            <Field id="email" label="Email">
              <input id="email" type="email" required autoComplete="email" className="input" value={f.email} onChange={set('email')} />
            </Field>
          </>
        ) : (
          <Field id="identifier" label="Email or username">
            <input id="identifier" required autoComplete="username" autoCapitalize="none" className="input" value={f.identifier} onChange={set('identifier')} />
          </Field>
        )}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="password" className="block text-sm font-semibold">Password</label>
            {!signup && <Link href="/forgot-password" className="text-[13px] font-semibold text-cobalt hover:underline">Forgot password?</Link>}
          </div>
          <PasswordInput id="password" value={f.password} onChange={(v) => setF((s) => ({ ...s, password: v }))}
            minLength={signup ? 10 : 1} autoComplete={signup ? 'new-password' : 'current-password'} />
          {signup && <p className="mt-1.5 text-[13px] text-mute">At least 10 characters.</p>}
        </div>
        {error && <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2.5 text-sm text-bad">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Loader2 size={16} className="animate-spin" />}
          {signup ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <p className="mt-6 text-sm text-mute">
        {signup ? 'Already have an account?' : 'New to ViralLens?'}{' '}
        <Link href={signup ? '/login' : '/signup'} className="font-semibold text-cobalt hover:underline">{signup ? 'Sign in' : 'Create an account'}</Link>
      </p>
    </AuthShell>
  );
}
