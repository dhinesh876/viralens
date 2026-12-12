'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { FileText, Loader2, Menu, MessageSquare, Plus, Settings, Trash2, X } from 'lucide-react';
import { api, type Conv } from '@/lib/api';
import { Ctx, type AppCtx } from './AppContext';
import { Logo } from './Logo';

export function Shell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [user, setUser] = useState<AppCtx['user'] | null>(null);
  const [convs, setConvs] = useState<Conv[]>([]);
  const [open, setOpen] = useState(false);

  const refreshConvs = useCallback(async () => {
    const r = await api<{ conversations: Conv[] }>('/conversations');
    setConvs(r.conversations);
  }, []);

  useEffect(() => {
    api<{ user: AppCtx['user'] }>('/auth/me')
      .then((r) => { setUser(r.user); return refreshConvs(); })
      .catch(() => router.replace('/login'));
  }, [router, refreshConvs]);

  useEffect(() => setOpen(false), [path]);

  async function newChat() {
    const r = await api<{ conversation: Conv }>('/conversations', { method: 'POST' });
    await refreshConvs();
    router.push(`/chat/${r.conversation.id}`);
  }
  async function removeChat(id: string) {
    await api(`/conversations/${id}`, { method: 'DELETE' });
    await refreshConvs();
    if (path === `/chat/${id}`) router.push('/chat');
  }

  if (!user) {
    return <div className="grid min-h-screen place-items-center text-mute"><Loader2 className="animate-spin" /></div>;
  }

  const nav = (href: string, label: string, Icon: typeof FileText) => (
    <Link href={href} className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[15px] font-medium transition-colors ${path === href ? 'bg-white text-ink shadow-sm' : 'text-mute hover:bg-white/70 hover:text-ink'}`}>
      <Icon size={17} /> {label}
    </Link>
  );

  const sidebar = (
    <div className="flex h-full flex-col gap-5 p-4">
      <div className="flex items-center justify-between px-1 pt-1"><Logo href="/documents" /><button className="lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X size={20} /></button></div>
      <nav className="space-y-1">
        {nav('/documents', 'Documents', FileText)}
        {nav('/chat', 'Ask', MessageSquare)}
      </nav>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mb-2 flex items-center justify-between px-3">
          <span className="text-[13px] font-semibold text-mute">Recent chats</span>
          <button onClick={newChat} className="grid h-7 w-7 place-items-center rounded-md text-mute hover:bg-white hover:text-ink" aria-label="New chat"><Plus size={16} /></button>
        </div>
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
          {convs.length === 0 && <li className="px-3 py-2 text-[14px] text-mute">No chats yet.</li>}
          {convs.map((c) => (
            <li key={c.id} className="group relative">
              <Link href={`/chat/${c.id}`} className={`block truncate rounded-lg py-2 pl-3 pr-9 text-[14px] ${path === `/chat/${c.id}` ? 'bg-white font-semibold text-ink shadow-sm' : 'text-mute hover:bg-white/70 hover:text-ink'}`}>
                {c.title || 'New chat'}
              </Link>
              <button onClick={() => removeChat(c.id)} aria-label={`Delete chat ${c.title ?? ''}`}
                className="absolute right-1.5 top-1.5 hidden h-7 w-7 place-items-center rounded-md text-mute hover:bg-paper hover:text-bad group-hover:grid focus:grid"><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      </div>
      <div className="border-t border-line pt-3">
        {nav('/settings', 'Settings', Settings)}
        <p className="mt-2 truncate px-3 text-[13px] text-mute">{user.email}</p>
      </div>
    </div>
  );

  return (
    <Ctx.Provider value={{ user, convs, refreshConvs }}>
      <div className="min-h-screen lg:grid lg:grid-cols-[272px_1fr]">
        <aside className="sticky top-0 hidden h-screen border-r border-line bg-[#E9EDF3] lg:block">{sidebar}</aside>
        <div className="flex items-center justify-between border-b border-line bg-white px-4 py-3 lg:hidden">
          <Logo href="/documents" />
          <button onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={22} /></button>
        </div>
        {open && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
            <aside className="absolute inset-y-0 left-0 w-[290px] bg-[#E9EDF3] shadow-xl">{sidebar}</aside>
          </div>
        )}
        <main className="min-w-0">{children}</main>
      </div>
    </Ctx.Provider>
  );
}
