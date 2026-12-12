'use client';
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Modal } from './Modal';
import { api, pages } from '@/lib/api';

interface Chunk { content: string; page_start: number; page_end: number; heading: string | null; kind: string; doc_name: string; version_no: number }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function Highlighted({ text, quote }: { text: string; quote: string }) {
  const words = quote.trim().split(/[\s|*_`#>]+/).filter(Boolean).map(esc);
  if (!words.length) return <>{text}</>;
  const m = new RegExp(words.join('[\\s|*_`#>]+'), 'i').exec(text);
  if (!m) return <>{text}</>;
  return (
    <>
      {text.slice(0, m.index)}
      <mark className="rounded-sm bg-hi px-0.5 text-ink">{m[0]}</mark>
      {text.slice(m.index + m[0].length)}
    </>
  );
}

export function SourceViewer({ docId, chunkId, quote, onClose }: { docId: string; chunkId: string; quote: string; onClose: () => void }) {
  const [chunk, setChunk] = useState<Chunk | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api<{ chunk: Chunk }>(`/documents/${docId}/chunks/${chunkId}`).then((r) => setChunk(r.chunk)).catch((e) => setErr(e.message));
  }, [docId, chunkId]);

  return (
    <Modal title={chunk ? chunk.doc_name : 'Source passage'} onClose={onClose} wide>
      {err && <p className="text-bad">{err}</p>}
      {!chunk && !err && <div className="grid place-items-center py-10 text-mute"><Loader2 className="animate-spin" /></div>}
      {chunk && (
        <>
          <p className="text-[13px] text-mute">
            Version {chunk.version_no} · {pages(chunk.page_start, chunk.page_end)}{chunk.heading ? ` · ${chunk.heading}` : ''}
          </p>
          <div className={`mt-4 whitespace-pre-wrap rounded-xl border border-line bg-paper p-5 leading-relaxed ${chunk.kind === 'table' ? 'overflow-x-auto font-mono text-[13px]' : 'font-serif text-[17px]'}`}>
            <Highlighted text={chunk.content} quote={quote} />
          </div>
        </>
      )}
    </Modal>
  );
}
