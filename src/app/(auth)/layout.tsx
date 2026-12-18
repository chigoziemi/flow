import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh px-safe pb-safe lg:grid-cols-[1.1fr_1fr]">
      <aside className="hidden flex-col justify-between bg-nav-bg p-12 text-nav-fg lg:flex">
        <Link href="/" className="self-start rounded no-underline" aria-label="Flow home">
          <Logo />
        </Link>
        <div className="max-w-md space-y-4">
          <p className="font-serif text-4xl leading-tight">
            Every project, every owner, every deadline, <em>in one calm place.</em>
          </p>
          <p className="opacity-70">
            Boards for the way your team actually works: plan the week, track progress, and see
            what&apos;s stuck before it slows anyone down.
          </p>
        </div>
        <p className="text-sm opacity-50">Regwell Flow</p>
      </aside>
      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <Link href="/" className="mb-10 inline-block rounded no-underline lg:hidden" aria-label="Flow home">
            <Logo />
          </Link>
          <Suspense>{children}</Suspense>
        </div>
      </main>
    </div>
  );
}
