'use client';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { FileSearch, Loader2, MessageSquare } from 'lucide-react';
import { useApp } from '@/components/AppContext';
import { api, when, type Conv, type Doc } from '@/lib/api';

export default function ChatHome() {
  const router = useRouter();
  const { convs, refreshConvs } = useApp();
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api<{ documents: Doc[] }>('/documents').then((r) => setDocs(r.documents)).catch(() => setDocs([])); }, []);
  const ready = docs?.filter((d) => d.current_version).length ?? 0;

  async function start() {
    setBusy(true);
    const r = await api<{ conversation: Conv }>('/conversations', { method: 'POST' });
    await refreshConvs();
    router.push(`/chat/${r.conversation.id}`);
  }

  return (
    <div className="mx-auto max-w-2xl px-5 py-14 sm:py-20">
      <div className="grid h-14 w-14 place-items-center rounded-2xl bg-ink"><FileSearch className="text-hi" size={26} /></div>
      <h1 className="mt-6 text-3xl font-bold tracking-tight">Ask your documents</h1>
      <p className="mt-2 text-mute">Answers come only from what you’ve uploaded, with the passage shown next to every claim.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <button className="btn-primary" onClick={start} disabled={busy || docs === null || ready === 0}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <MessageSquare size={16} />} Start a new chat
        </button>
        {docs !== null && ready === 0 && <Link className="btn-ghost" href="/documents">Upload a document first</Link>}
      </div>
      {convs.length > 0 && (
        <div className="mt-12">
          <h2 className="text-[15px] font-semibold">Pick up where you left off</h2>
          <ul className="card mt-3 divide-y divide-line">
            {convs.slice(0, 6).map((c) => (
              <li key={c.id}>
                <Link href={`/chat/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-paper">
                  <span className="truncate text-[15px]">{c.title || 'New chat'}</span>
                  <span className="shrink-0 text-[13px] text-mute">{when(c.created_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
