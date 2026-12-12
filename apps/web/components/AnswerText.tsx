'use client';
import { Fragment } from 'react';

/** Plain-text renderer: paragraphs, "- " bullets and [n] citation chips. No HTML, no markdown links, no images (nothing to exfiltrate through). */
export function AnswerText({ text, onMarker }: { text: string; onMarker?: (n: number) => void }) {
  const inline = (s: string) =>
    s.split(/(\[\d+\])/g).map((part, i) => {
      const m = part.match(/^\[(\d+)\]$/);
      if (!m) return <Fragment key={i}>{part}</Fragment>;
      return (
        <button key={i} onClick={() => onMarker?.(Number(m[1]))} aria-label={`Source ${m[1]}`}
          className="mx-0.5 inline-grid h-[18px] min-w-[18px] -translate-y-0.5 place-items-center rounded bg-cobalt px-1 align-baseline font-sans text-[11px] font-bold text-white hover:bg-cobalt-dark">
          {m[1]}
        </button>
      );
    });
  return (
    <div className="answer-text space-y-3 text-ink">
      {text.split(/\n{2,}/).map((block, i) => {
        const lines = block.split('\n');
        if (lines.every((l) => /^\s*[-•]\s+/.test(l))) {
          return <ul key={i} className="list-disc space-y-1 pl-6">{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-•]\s+/, ''))}</li>)}</ul>;
        }
        return <p key={i} className="whitespace-pre-wrap">{inline(block)}</p>;
      })}
    </div>
  );
}
