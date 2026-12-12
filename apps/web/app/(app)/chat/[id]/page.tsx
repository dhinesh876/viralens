'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ChevronDown, FileText, Loader2, SearchX, Send } from 'lucide-react';
import { AnswerText } from '@/components/AnswerText';
import { useApp } from '@/components/AppContext';
import { Highlighted, SourceViewer } from '@/components/SourceViewer';
import { api, ApiError, pages, type Citation, type Doc, type Msg } from '@/lib/api';

const STARTERS = ['Summarize the key points of my documents', 'What dates or deadlines are mentioned?', 'What do the tables say about totals or limits?'];

function Sources({ cits, open, onView }: { cits: Citation[]; open: number | null; onView: (c: Citation) => void }) {
  return (
    <div className="mt-5 space-y-2.5">
      <p className="text-[13px] font-semibold text-mute">Sources</p>
      {cits.map((c) => (
        <div key={c.id} id={`cit-${c.message_id}-${c.marker}`}
          className={`rounded-xl border bg-white p-4 transition-colors ${open === c.marker ? 'border-cobalt ring-2 ring-cobalt/15' : 'border-line'}`}>
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="grid h-[18px] min-w-[18px] place-items-center rounded bg-cobalt px-1 text-[11px] font-bold text-white">{c.marker}</span>
            <span className="inline-flex items-center gap-1.5 font-semibold"><FileText size={13} /> {c.doc_name}</span>
            <span className="text-mute">v{c.version_no} · {pages(c.page_start, c.page_end)}</span>
          </div>
          <p className="mt-2 font-serif text-[16px] leading-relaxed"><span className="rounded-sm bg-hi px-0.5"><Highlighted text={c.quote} quote={c.quote} /></span></p>
          {c.live && c.chunk_id ? (
            <button onClick={() => onView(c)} className="mt-2 text-[13px] font-semibold text-cobalt hover:underline">View full passage</button>
          ) : (
            <p className="mt-2 text-[13px] text-warn">This source came from a version that has since been replaced.</p>
          )}
        </div>
      ))}
    </div>
  );
}

export default function Chat() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { refreshConvs } = useApp();
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [scope, setScope] = useState<string[]>([]);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [text, setText] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<{ msg: string; code?: string } | null>(null);
  const [view, setView] = useState<Citation | null>(null);
  const [flash, setFlash] = useState<{ msg: string; n: number } | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const [c, d] = await Promise.all([api<{ messages: Msg[] }>(`/conversations/${id}`), api<{ documents: Doc[] }>('/documents')]);
      setMsgs(c.messages);
      setDocs(d.documents.filter((x) => x.current_version));
    } catch { router.replace('/chat'); }
  }, [id, router]);
  useEffect(() => { setMsgs(null); load(); }, [load]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs, pending]);

  async function send(q: string) {
    const question = q.trim();
    if (question.length < 2 || pending) return;
    setError(null);
    setPending(question);
    setText('');
    try {
      const r = await api<{ user: Msg; assistant: Msg }>(`/conversations/${id}/messages`, { method: 'POST', json: { question, documentIds: scope.length ? scope : null } });
      setMsgs((m) => [...(m ?? []), r.user, r.assistant]);
      refreshConvs();
    } catch (e) {
      setText(question);
      setError({ msg: (e as ApiError).message, code: (e as ApiError).code });
    } finally { setPending(null); }
  }

  const jump = (m: Msg, n: number) => {
    setFlash({ msg: m.id, n });
    document.getElementById(`cit-${m.id}-${n}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const scopeLabel = scope.length === 0 ? 'All documents' : scope.length === 1 ? docs.find((d) => d.id === scope[0])?.name ?? '1 document' : `${scope.length} documents`;

  return (
    <div className="flex h-[calc(100vh-57px)] flex-col lg:h-screen">
      <div className="relative z-10 flex items-center justify-between gap-3 border-b border-line bg-white/80 px-5 py-3 backdrop-blur sm:px-8">
        <div className="relative">
          <button onClick={() => setScopeOpen((o) => !o)} className="btn-ghost btn-sm max-w-[240px]" aria-expanded={scopeOpen}>
            <FileText size={14} /> <span className="truncate">Searching: {scopeLabel}</span> <ChevronDown size={14} />
          </button>
          {scopeOpen && (
            <div className="card absolute left-0 top-11 w-72 p-2 shadow-lift">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] hover:bg-paper">
                <input type="checkbox" checked={scope.length === 0} onChange={() => setScope([])} className="accent-[#2447F5]" /> All documents
              </label>
              <div className="my-1 max-h-60 overflow-y-auto">
                {docs.map((d) => (
                  <label key={d.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] hover:bg-paper">
                    <input type="checkbox" className="accent-[#2447F5]" checked={scope.includes(d.id)}
                      onChange={(e) => setScope((s) => (e.target.checked ? [...s, d.id] : s.filter((x) => x !== d.id)))} />
                    <span className="truncate">{d.name}</span>
                  </label>
                ))}
                {docs.length === 0 && <p className="px-3 py-2 text-[14px] text-mute">No ready documents.</p>}
              </div>
            </div>
          )}
        </div>
        <Link href="/documents" className="text-[13px] font-semibold text-cobalt hover:underline">Manage documents</Link>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-8 sm:px-8" onClick={() => scopeOpen && setScopeOpen(false)}>
        <div className="mx-auto max-w-3xl space-y-8">
          {msgs === null && <div className="grid place-items-center py-20 text-mute"><Loader2 className="animate-spin" /></div>}
          {msgs?.length === 0 && !pending && (
            <div className="py-10 text-center">
              <h1 className="text-2xl font-bold tracking-tight">What would you like to know?</h1>
              <p className="mt-2 text-mute">Ask about anything in your documents. Try one of these:</p>
              <div className="mt-6 flex flex-col items-center gap-2.5">
                {STARTERS.map((s) => <button key={s} onClick={() => send(s)} className="btn-ghost max-w-full">{s}</button>)}
              </div>
            </div>
          )}
          {msgs?.map((m) =>
            m.role === 'user' ? (
              <div key={m.id} className="flex justify-end">
                <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-ink px-4 py-3 text-[15px] text-white">{m.content}</p>
              </div>
            ) : m.abstained ? (
              <div key={m.id} className="flex gap-3 rounded-2xl border border-dashed border-mute/40 bg-white/60 px-5 py-4">
                <SearchX size={20} className="mt-0.5 shrink-0 text-mute" />
                <div>
                  <p className="font-semibold">Not found in your documents</p>
                  <p className="mt-1 text-[15px] text-mute">I won’t guess. Try rephrasing, choose a different document, or check that the file with the answer has finished processing.</p>
                </div>
              </div>
            ) : (
              <div key={m.id} className="card p-5 sm:p-6">
                <AnswerText text={m.content} onMarker={(n) => jump(m, n)} />
                {m.partial && (
                  <p className="mt-4 flex items-start gap-2 rounded-lg bg-warn/10 px-3 py-2 text-[13px] text-warn">
                    <AlertTriangle size={15} className="mt-0.5 shrink-0" /> Some statements couldn’t be matched to a passage and were left without a source. Check them against the documents.
                  </p>
                )}
                {m.citations && m.citations.length > 0 && <Sources cits={m.citations} open={flash?.msg === m.id ? flash.n : null} onView={setView} />}
              </div>
            ),
          )}
          {pending && (
            <>
              <div className="flex justify-end"><p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-ink px-4 py-3 text-[15px] text-white">{pending}</p></div>
              <div className="flex items-center gap-3 text-[15px] text-mute" role="status">
                <span className="flex gap-1"><i className="dot h-1.5 w-1.5 rounded-full bg-cobalt" /><i className="dot h-1.5 w-1.5 rounded-full bg-cobalt" /><i className="dot h-1.5 w-1.5 rounded-full bg-cobalt" /></span>
                Reading your documents…
              </div>
            </>
          )}
          <div ref={end} />
        </div>
      </div>

      <div className="border-t border-line bg-white/80 px-5 py-4 backdrop-blur sm:px-8">
        <div className="mx-auto max-w-3xl">
          {error && (
            <p role="alert" className="mb-3 rounded-lg bg-bad/10 px-3 py-2.5 text-sm text-bad">
              {error.msg} {error.code === 'no_documents' && <Link href="/documents" className="font-semibold underline">Go to documents</Link>}
            </p>
          )}
          <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex items-end gap-2">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={2000} aria-label="Your question"
              placeholder="Ask a question about your documents"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }}
              className="input max-h-40 min-h-[46px] resize-none" />
            <button className="btn-primary h-[46px] shrink-0" disabled={!!pending || text.trim().length < 2} aria-label="Send">
              {pending ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
            </button>
          </form>
          <p className="mt-2 text-center text-[12px] text-mute">Answers use only your documents. Check important details against the cited passage.</p>
        </div>
      </div>

      {view && view.chunk_id && <SourceViewer docId={view.document_id} chunkId={view.chunk_id} quote={view.quote} onClose={() => setView(null)} />}
    </div>
  );
}
