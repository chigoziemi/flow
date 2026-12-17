import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { HelpSearch } from "@/components/help/help-search";
import { ARTICLES } from "@/content/help";
import { WHATS_NEW } from "@/content/whats-new";
import { CATEGORIES, plainText } from "@/lib/help";
import { formatNewsDate, newsId } from "@/components/help/news-date";

export default function HelpHome() {
  const entries = ARTICLES.map((a) => ({
    slug: a.slug,
    title: a.title,
    summary: a.summary,
    category: CATEGORIES.find((c) => c.id === a.category)!.title,
    text: plainText(a.body),
  }));

  return (
    <main className="mx-auto max-w-5xl px-5 pb-16 pt-10 sm:px-8 sm:pt-14">
      <h1 className="font-serif text-4xl leading-tight sm:text-5xl">How can we help?</h1>
      <p className="mt-3 max-w-2xl text-lg text-grey">
        Short guides to every part of Flow. New here? Start with{" "}
        <Link href="/help/flow-basics" className="text-ink underline underline-offset-2">
          Flow in five minutes
        </Link>
        .
      </p>

      <HelpSearch entries={entries}>
        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {CATEGORIES.map((c) => (
            <section key={c.id} aria-labelledby={`cat-${c.id}`} className="rounded-xl border border-line bg-paper p-5 sm:p-6">
              <h2 id={`cat-${c.id}`} className="font-serif text-2xl">
                {c.title}
              </h2>
              <p className="mt-1 text-sm text-grey">{c.blurb}</p>
              <ul className="mt-4 space-y-1">
                {ARTICLES.filter((a) => a.category === c.id).map((a) => (
                  <li key={a.slug}>
                    <Link href={`/help/${a.slug}`} className="group -mx-2 flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-wash">
                      <ArrowRight size={15} className="mt-1 shrink-0 text-soft group-hover:text-ink" aria-hidden />
                      <span>{a.title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <section aria-labelledby="news-title" className="mt-12">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="news-title" className="font-serif text-2xl">
              What&apos;s new
            </h2>
            <Link href="/help/whats-new" className="text-sm text-link underline-offset-2 hover:underline">
              Everything new
            </Link>
          </div>
          <ul className="mt-4 grid gap-4 md:grid-cols-3">
            {WHATS_NEW.slice(0, 3).map((n) => (
              <li key={n.title} className="rounded-xl border border-line bg-paper p-5">
                <p className="text-xs uppercase tracking-wide text-grey">{formatNewsDate(n.date)}</p>
                <Link href={`/help/whats-new#${newsId(n.date, n.title)}`} className="mt-1 block font-medium hover:underline hover:underline-offset-2">
                  {n.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </HelpSearch>
    </main>
  );
}
