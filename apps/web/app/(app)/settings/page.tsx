'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Loader2, LogOut } from 'lucide-react';
import { useApp } from '@/components/AppContext';
import { api, when } from '@/lib/api';

export default function Settings() {
  const { user } = useApp();
  const router = useRouter();
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function logout() { await api('/auth/logout', { method: 'POST' }); router.replace('/login'); }
  async function destroy() {
    setBusy(true); setErr('');
    try { await api('/auth/account', { method: 'DELETE' }); router.replace('/'); }
    catch (e: any) { setErr(e.message); setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-2xl px-5 py-8 sm:px-8 sm:py-12">
      <h1 className="text-3xl font-bold tracking-tight">Settings</h1>

      <section className="card mt-8 p-6">
        <h2 className="text-lg font-semibold">Account</h2>
        <dl className="mt-3 space-y-1 text-[15px]">
          {user.name && <div className="flex gap-2"><dt className="w-24 text-mute">Name</dt><dd>{user.name}</dd></div>}
          {user.username && <div className="flex gap-2"><dt className="w-24 text-mute">Username</dt><dd>{user.username}</dd></div>}
          <div className="flex gap-2"><dt className="w-24 text-mute">Email</dt><dd>{user.email}</dd></div>
          {user.phone && <div className="flex gap-2"><dt className="w-24 text-mute">Phone</dt><dd>{user.phone}</dd></div>}
          <div className="flex gap-2"><dt className="w-24 text-mute">Joined</dt><dd>{when(user.created_at)}</dd></div>
        </dl>
        <button onClick={logout} className="btn-ghost mt-5"><LogOut size={16} /> Sign out</button>
      </section>

      <section className="card mt-5 p-6">
        <h2 className="text-lg font-semibold">How your data is handled</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-mute">
          <li>Only you can see your documents, passages and chats. Every database query is scoped to your account.</li>
          <li>To answer a question, the relevant passages and your question are sent to our AI providers. Your documents are not used to build anything shared between users.</li>
          <li>Deleting a document removes the file, its search data and the answers built from it.</li>
        </ul>
      </section>

      <section className="card mt-5 border-bad/30 p-6">
        <h2 className="text-lg font-semibold text-bad">Delete account</h2>
        <p className="mt-2 text-[15px] text-mute">Permanently removes your account, every document and file, and all chats. Type your email to confirm.</p>
        <input className="input mt-4" placeholder={user.email} value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Type your email to confirm" />
        {err && <p role="alert" className="mt-3 text-sm text-bad">{err}</p>}
        <button className="btn-danger mt-4" disabled={confirm.trim().toLowerCase() !== user.email.toLowerCase() || busy} onClick={destroy}>
          {busy && <Loader2 size={15} className="animate-spin" />} Delete my account
        </button>
      </section>
    </div>
  );
}
