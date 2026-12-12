export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export async function api<T = any>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const headers: Record<string, string> = {};
  let body = init?.body;
  if (init?.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(init.json);
  }
  const res = await fetch(`/api${path}`, { ...init, body, headers: { ...headers, ...(init?.headers as object) }, credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error?.code ?? 'error', data?.error?.message ?? 'Something went wrong. Try again.');
  return data as T;
}

export interface Doc {
  id: string; name: string; created_at: string;
  latest_version: number; status: 'processing' | 'ready' | 'failed' | 'superseded';
  error: string | null; file_type: string; uploaded_at: string;
  current_version: number | null; page_count: number | null; chunk_count: number | null;
}
export interface Citation {
  id: string; message_id: string; document_id: string; chunk_id: string | null; doc_name: string; version_no: number;
  page_start: number; page_end: number; marker: number; quote: string; live: boolean;
}
export interface Msg {
  id: string; role: 'user' | 'assistant'; content: string; abstained?: boolean; partial?: boolean;
  created_at: string; citations?: Citation[];
}
export interface Conv { id: string; title: string | null; created_at: string }

export const pages = (a: number, b: number) => (a === b ? `page ${a}` : `pages ${a}–${b}`);
export const when = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
