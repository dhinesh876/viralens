import { Logo } from './Logo';

export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col px-6 py-6 sm:px-12">
        <Logo />
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-mute">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </div>
      <div className="relative hidden overflow-hidden bg-ink lg:block">
        <div className="absolute inset-0 flex flex-col justify-center px-16">
          <p className="max-w-md font-serif text-[34px] leading-tight text-white">“A wrong answer is worse than no answer.”</p>
          <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-white/60">
            ViralLens only answers from your documents, shows the passage behind every claim, and tells you when it can’t find one.
          </p>
          <div className="mt-10 max-w-md rounded-xl border border-white/10 bg-white/5 p-5 font-serif text-[16px] leading-relaxed text-white/80">
            …Employees must give <mark className="rounded-sm bg-hi px-0.5 text-ink">60 days written notice</mark> before resigning…
          </div>
        </div>
      </div>
    </div>
  );
}
