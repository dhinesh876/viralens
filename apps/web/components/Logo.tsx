import Link from 'next/link';

export function Logo({ href = '/', light = false }: { href?: string; light?: boolean }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5" aria-label="ViralLens home">
      <span className="relative grid h-8 w-8 place-items-center rounded-[10px] bg-ink">
        <span className="absolute left-[7px] right-[7px] top-[11px] h-[5px] rounded-sm bg-hi" />
        <span className="absolute left-[7px] right-[12px] top-[19px] h-[2px] rounded-sm bg-white/70" />
        <span className="absolute left-[7px] right-[9px] top-[24px] h-[2px] rounded-sm bg-white/40" />
      </span>
      <span className={`text-[19px] font-bold tracking-tight ${light ? 'text-white' : 'text-ink'}`}>ViralLens</span>
    </Link>
  );
}
