import Link from 'next/link';
import { FileText, Layers, Lock, Trash2 } from 'lucide-react';
import { Logo } from '@/components/Logo';

const points = [
  { icon: Lock, title: 'Your documents stay yours', body: 'Every file, passage and chat is tied to your account, and every database query is scoped to it and covered by tests.' },
  { icon: Layers, title: 'New version, new answers', body: 'Upload an updated file and the old one is replaced. Answers never come from a version you moved on from.' },
  { icon: FileText, title: 'Built for long PDFs and tables', body: 'Tables are read as tables, with their column headers kept attached to every row.' },
  { icon: Trash2, title: 'Delete means gone', body: 'Deleting a document removes the file, its search data and the chat answers built from it.' },
];

export default function Landing() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link href="/login" className="btn btn-sm text-ink hover:bg-white">Sign in</Link>
          <Link href="/signup" className="btn-ink btn-sm">Create account</Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-10 lg:grid-cols-[1.05fr_1fr] lg:pt-16">
          <div>
            <h1 className="max-w-xl text-[44px] font-bold leading-[1.05] tracking-tight text-ink sm:text-[58px]">
              Ask your documents. See the exact line that answers you.
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-mute">
              Upload contracts, policies, manuals and reports. Ask in plain language. Every answer points to the page and the
              passage it came from, and when your documents don’t say, ViralLens says so instead of guessing.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="btn-primary">Upload your first document</Link>
              <Link href="/login" className="btn-ghost">I have an account</Link>
            </div>
          </div>

          <div className="relative" aria-hidden="true">
            <div className="card shadow-lift p-5 sm:p-6">
              <p className="text-[13px] text-mute">You asked</p>
              <p className="mt-1 text-[17px] font-semibold">How much notice do I need to give before resigning?</p>
              <p className="answer-text mt-5">
                You must give <b>60 days</b> of written notice, sent to HR by email
                <sup className="ml-1 rounded bg-cobalt px-1.5 py-0.5 font-sans text-[11px] font-bold text-white">1</sup>
              </p>
              <div className="mt-5 rounded-xl border border-line bg-paper p-4">
                <div className="flex items-center justify-between text-[13px] font-semibold">
                  <span className="inline-flex items-center gap-1.5"><FileText size={14} /> Employee Policy.pdf</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-mute">v2 · page 1</span>
                </div>
                <p className="answer-text mt-2 !text-[15px] !leading-relaxed text-ink/80">
                  1. Notice period. <mark className="rounded-sm bg-hi px-0.5">Employees must give 60 days written notice before resigning.</mark>{' '}
                  Notice must be sent to the HR department by email.
                </p>
              </div>
            </div>
            <div className="card shadow-lift -mb-6 ml-8 mt-4 border-dashed p-4 sm:ml-16">
              <p className="text-[13px] text-mute">You asked</p>
              <p className="mt-1 text-[15px] font-semibold">What is the CEO’s salary?</p>
              <p className="mt-2 text-[15px] text-mute">I couldn’t find this in your documents, so I won’t guess.</p>
            </div>
          </div>
        </section>

        <section className="border-t border-line bg-white">
          <div className="mx-auto grid max-w-6xl gap-px px-5 py-14 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
            {points.map((p) => (
              <div key={p.title} className="py-4">
                <p.icon size={22} className="text-cobalt" />
                <h2 className="mt-3 text-[17px] font-semibold">{p.title}</h2>
                <p className="mt-1.5 text-[15px] leading-relaxed text-mute">{p.body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="mx-auto max-w-6xl px-5 py-8 text-sm text-mute">
        Questions and document text are processed by third-party AI providers to produce answers.
      </footer>
    </div>
  );
}
