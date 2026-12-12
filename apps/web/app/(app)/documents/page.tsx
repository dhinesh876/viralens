'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileText, Loader2, MessageSquare, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { api, when, type Doc } from '@/lib/api';

function Status({ d }: { d: Doc }) {
  if (d.status === 'processing')
    return <span className="inline-flex items-center gap-1.5 rounded-full bg-cobalt-soft px-2.5 py-1 text-[13px] font-semibold text-cobalt"><Loader2 size={13} className="animate-spin" /> Processing</span>;
  if (d.status === 'failed')
    return <span className="inline-flex items-center gap-1.5 rounded-full bg-bad/10 px-2.5 py-1 text-[13px] font-semibold text-bad"><AlertTriangle size={13} /> Failed</span>;
  return <span className="inline-flex items-center gap-1.5 rounded-full bg-ok/10 px-2.5 py-1 text-[13px] font-semibold text-ok"><CheckCircle2 size={13} /> Ready</span>;
}

export default function Documents() {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [drag, setDrag] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [del, setDel] = useState<Doc | null>(null);
  const [deleting, setDeleting] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const replaceFor = useRef<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ documents: Doc[] }>('/documents');
    setDocs(r.documents);
  }, []);
  useEffect(() => { load().catch(() => {}); }, [load]);
  const processing = docs?.some((d) => d.status === 'processing');
  useEffect(() => {
    if (!processing) return;
    const t = setInterval(() => load().catch(() => {}), 2000);
    return () => clearInterval(t);
  }, [processing, load]);

  async function send(files: FileList | File[], replaceId?: string | null) {
    setUploading(true);
    setMsg(null);
    for (const f of Array.from(files)) {
      const fd = new FormData();
      fd.append('file', f);
      if (replaceId) fd.append('replaceDocumentId', replaceId);
      try {
        const r = await api<{ unchanged: boolean; version: number }>('/documents', { method: 'POST', body: fd });
        setMsg(r.unchanged
          ? { kind: 'ok', text: `${f.name} is already up to date.` }
          : { kind: 'ok', text: r.version > 1 ? `Uploaded ${f.name} as version ${r.version}. Answers keep using the old version until this one is ready.` : `Uploaded ${f.name}. Processing it now.` });
      } catch (e: any) {
        setMsg({ kind: 'err', text: `${f.name}: ${e.message}` });
      }
    }
    setUploading(false);
    await load();
  }

  async function confirmDelete() {
    if (!del) return;
    setDeleting(true);
    try { await api(`/documents/${del.id}`, { method: 'DELETE' }); setDel(null); await load(); }
    catch (e: any) { setMsg({ kind: 'err', text: e.message }); setDel(null); }
    setDeleting(false);
  }

  const readyCount = docs?.filter((d) => d.current_version).length ?? 0;

  return (
    <div className="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Documents</h1>
          <p className="mt-1.5 max-w-xl text-mute">Upload PDF, TXT or MD files. Uploading a file with the same name makes a new version and replaces the old one.</p>
        </div>
        {readyCount > 0 && <Link href="/chat" className="btn-primary"><MessageSquare size={16} /> Ask a question</Link>}
      </div>

      <input ref={pick} type="file" accept=".pdf,.txt,.md" multiple hidden
        onChange={(e) => { if (e.target.files?.length) send(e.target.files, replaceFor.current); e.target.value = ''; replaceFor.current = null; }} />

      <button
        onClick={() => { replaceFor.current = null; pick.current?.click(); }}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) send(e.dataTransfer.files); }}
        className={`mt-8 flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${drag ? 'border-cobalt bg-cobalt-soft' : 'border-line bg-white hover:border-cobalt/50'}`}>
        {uploading ? <Loader2 className="animate-spin text-cobalt" size={28} /> : <UploadCloud className="text-cobalt" size={28} />}
        <span className="text-[16px] font-semibold">{uploading ? 'Uploading…' : 'Drop files here or choose files'}</span>
        <span className="text-sm text-mute">PDF, TXT or MD, up to 20 MB each. Scanned PDFs without selectable text are not supported yet.</span>
      </button>

      {msg && (
        <p role="status" className={`mt-4 rounded-lg px-4 py-3 text-sm ${msg.kind === 'ok' ? 'bg-ok/10 text-ok' : 'bg-bad/10 text-bad'}`}>{msg.text}</p>
      )}

      <div className="mt-8 space-y-3">
        {docs === null && <div className="card h-24 animate-pulse bg-white/60" />}
        {docs?.length === 0 && (
          <div className="card px-6 py-12 text-center">
            <FileText size={30} className="mx-auto text-mute" />
            <p className="mt-3 font-semibold">No documents yet</p>
            <p className="mt-1 text-sm text-mute">Upload your first document to start asking questions.</p>
          </div>
        )}
        {docs?.map((d) => (
          <div key={d.id} className="card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-paper"><FileText size={19} className="text-ink" /></div>
                <div className="min-w-0">
                  <p className="truncate text-[16px] font-semibold">{d.name}</p>
                  <p className="mt-0.5 text-[13px] text-mute">
                    {d.current_version ? `Version ${d.current_version}` : `Version ${d.latest_version}`}
                    {d.page_count ? ` · ${d.page_count} ${d.page_count === 1 ? 'page' : 'pages'}` : ''}
                    {d.chunk_count ? ` · ${d.chunk_count} passages` : ''} · uploaded {when(d.uploaded_at)}
                  </p>
                </div>
              </div>
              <Status d={d} />
            </div>
            {d.status === 'processing' && d.current_version && (
              <p className="mt-3 rounded-lg bg-cobalt-soft px-3 py-2 text-[13px] text-cobalt">Answers still use version {d.current_version} until version {d.latest_version} is ready.</p>
            )}
            {d.status === 'failed' && (
              <p className="mt-3 rounded-lg bg-bad/10 px-3 py-2 text-[13px] text-bad">
                {d.error}{d.current_version ? ` Answers still use version ${d.current_version}.` : ''}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="btn-ghost btn-sm" onClick={() => { replaceFor.current = d.id; pick.current?.click(); }}><RefreshCw size={14} /> Upload new version</button>
              {d.current_version && <a className="btn-ghost btn-sm" href={`/api/documents/${d.id}/file`}><Download size={14} /> Download</a>}
              <button className="btn-ghost btn-sm text-bad hover:bg-bad/5" onClick={() => setDel(d)}><Trash2 size={14} /> Delete</button>
            </div>
          </div>
        ))}
      </div>

      {del && (
        <Modal title="Delete this document?" onClose={() => setDel(null)}>
          <p className="text-[15px]"><b>{del.name}</b> will be permanently removed:</p>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[15px] text-mute">
            <li>The uploaded file and every version of it</li>
            <li>All search data created from it</li>
            <li>Chat answers that used it, along with the questions that prompted them</li>
          </ul>
          <p className="mt-3 text-sm text-mute">This can’t be undone.</p>
          <div className="mt-6 flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setDel(null)}>Cancel</button>
            <button className="btn-danger" onClick={confirmDelete} disabled={deleting}>{deleting && <Loader2 size={15} className="animate-spin" />} Delete permanently</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
